import express from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  BlindPickInfo,
  Card,
  ClientGameState,
  ClientMessage,
  GamePhase,
  PublicPlayer,
  ServerMessage,
  Suit,
  TrickPlay,
  TrickResolution,
} from './src/shared/types';
import {
  ACE_OF_SPADES_ID,
  SUIT_LABELS,
  SUIT_SYMBOLS,
  chooseBotCards,
  computeRankings,
  dealDeckEqually,
  extractRoomCode,
  getLegalCardIds,
  getVoidSets,
  resolveTrick,
  sortHand,
  validatePlayCards,
} from './src/shared/gameEngine';

interface ServerPlayer {
  id: string;
  token: string;
  name: string;
  avatarId: number;
  seatIndex: number;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  ws: WebSocket | null;
  hand: Card[];
  pickupsCount: number;
  finished: boolean;
  finishPosition: number | null;
}

interface ServerRoom {
  code: string;
  maxPlayers: number;
  phase: GamePhase;
  players: ServerPlayer[];
  asideCards: Card[];
  discardedCards: Card[];
  currentTurnIndex: number | null;
  startingPlayerId: string | null;
  trickLeaderSeatIndex: number | null;
  trickParticipantIds: string[];
  currentTrick: TrickPlay[];
  lastResolution: TrickResolution | null;
  blindPick: BlindPickInfo | null;
  roundNumber: number;
  nextFinishOrder: number;
  suitLeadCounts: Record<Suit, number>;
  voidSuitsByPlayer: Record<string, Suit[]>;
  resolutionTimer: NodeJS.Timeout | null;
  botTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
  lobbyDisconnectTimers: Map<string, NodeJS.Timeout>;
}

interface SocketMeta {
  roomCode: string | null;
  playerId: string | null;
  isAlive: boolean;
}

const BOT_NAMES = [
  'Clara',
  'Julian',
  'Evelyn',
  'Marcus',
  'Nadia',
  'Arthur',
  'Beatrice',
  'Victor',
];

const ROOM_CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rooms = new Map<string, ServerRoom>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function generateRoomCode(): string {
  let code = '';
  do {
    code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
    }
  } while (rooms.has(code));
  return code;
}

function sanitizeName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned || 'Player';
}

function sendToSocket(ws: WebSocket | null, msg: ServerMessage): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function clearRoomTimers(room: ServerRoom): void {
  if (room.resolutionTimer) {
    clearTimeout(room.resolutionTimer);
    room.resolutionTimer = null;
  }
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.cleanupTimer) {
    clearTimeout(room.cleanupTimer);
    room.cleanupTimer = null;
  }
  for (const timer of room.lobbyDisconnectTimers.values()) {
    clearTimeout(timer);
  }
  room.lobbyDisconnectTimers.clear();
}

function clearLobbyDisconnectTimer(room: ServerRoom, playerId: string): void {
  const existingTimer = room.lobbyDisconnectTimers.get(playerId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    room.lobbyDisconnectTimers.delete(playerId);
  }
}

function scheduleCleanupIfEmpty(room: ServerRoom): void {
  const hasConnectedHuman = room.players.some((p) => !p.isBot && p.connected);
  if (hasConnectedHuman) {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
    return;
  }

  if (!room.cleanupTimer) {
    room.cleanupTimer = setTimeout(() => {
      const stillEmpty = !room.players.some((p) => !p.isBot && p.connected);
      if (stillEmpty) {
        clearRoomTimers(room);
        rooms.delete(room.code);
      }
    }, 10 * 60 * 1000);
  }
}

function findNextActiveSeat(room: ServerRoom, fromSeat: number): number | null {
  const total = room.players.length;
  for (let offset = 1; offset <= total; offset++) {
    const idx = (fromSeat + offset) % total;
    const p = room.players[idx];
    if (p && !p.finished && p.hand.length > 0) {
      return idx;
    }
  }
  return null;
}

function findNextParticipantSeat(room: ServerRoom, fromSeat: number): number | null {
  const total = room.players.length;
  const participantSet = new Set(room.trickParticipantIds);
  const playedSet = new Set(room.currentTrick.map((t) => t.playerId));
  for (let offset = 1; offset <= total; offset++) {
    const idx = (fromSeat + offset) % total;
    const p = room.players[idx];
    if (p && participantSet.has(p.id) && !playedSet.has(p.id)) {
      return idx;
    }
  }
  return null;
}

function buildStatusMessage(room: ServerRoom, viewer: ServerPlayer): string {
  if (room.phase === 'LOBBY') {
    const missing = room.maxPlayers - room.players.length;
    if (missing > 0) {
      return `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'} to join`;
    }
    return 'All seats filled — host can start the deal';
  }

  if (room.phase === 'ACE_OF_SPADES_START') {
    const starter = room.players.find((p) => p.seatIndex === room.currentTurnIndex);
    if (starter?.id === viewer.id) {
      return 'You hold the Ace of Spades — slide ♠A up to start';
    }
    return `Waiting for ${starter?.name ?? 'starting player'} to play the Ace of Spades (♠A)`;
  }

  if (room.phase === 'BLIND_PICK' && room.blindPick) {
    if (room.blindPick.pickerId === viewer.id) {
      return `You played the higher card with 1 card left — pick 1 hidden card from ${room.blindPick.targetName}`;
    }
    if (room.blindPick.targetId === viewer.id) {
      return `${room.blindPick.pickerName} played the higher card with 1 card left and is picking 1 of your cards`;
    }
    return `${room.blindPick.pickerName} must pick 1 hidden card from ${room.blindPick.targetName}`;
  }

  if (room.phase === 'TRICK_RESOLVED' && room.lastResolution) {
    const res = room.lastResolution;
    if (res.outcome === 'PICKUP') {
      const takerLabel = res.takerId === viewer.id ? 'You' : res.takerName;
      const triggerLabel =
        res.triggerPlayerId === viewer.id ? 'You' : (res.triggerPlayerName ?? 'A void player');
      return `${triggerLabel} played off-suit — ${takerLabel} must pick up all ${res.cardCount} cards and play again`;
    }
    const leaderLabel = res.takerId === viewer.id ? 'You lead' : `${res.takerName} leads`;
    return `Round ${res.roundNumber} cleared (${res.highestLeadRank} high) — ${leaderLabel} next`;
  }

  if (room.phase === 'GAME_OVER') {
    const rankings = computeRankings(room.players);
    if (rankings.length === 0) return 'Game finished';
    const winner = rankings[0];
    const last = rankings[rankings.length - 1];
    return `Match Complete — ${winner.name} finished 1st · ${last.name} left holding ${last.cardsRemaining} ${last.cardsRemaining === 1 ? 'card' : 'cards'}`;
  }

  const currentPlayer =
    room.currentTurnIndex !== null ? room.players[room.currentTurnIndex] : null;
  if (!currentPlayer) return 'Playing';

  const leadSuit = room.currentTrick[0]?.card.suit ?? null;
  if (currentPlayer.id === viewer.id) {
    if (!leadSuit) {
      return 'Your turn — lead any card from your hand';
    }
    const hasLeadSuit = viewer.hand.some((c) => c.suit === leadSuit);
    if (hasLeadSuit) {
      return `Your turn — follow ${SUIT_SYMBOLS[leadSuit]} ${SUIT_LABELS[leadSuit]}`;
    }
    const hasVoidSet =
      getVoidSets(viewer.hand, room.currentTrick, room.roundNumber).length > 0;
    if (room.roundNumber === 1 && room.currentTrick[0]?.card.id === ACE_OF_SPADES_ID) {
      return 'Your turn — void in ♠ Spades, play any card safely (no pickup in Round 1)';
    }
    return hasVoidSet
      ? `Your turn — void in ${SUIT_SYMBOLS[leadSuit]} ${SUIT_LABELS[leadSuit]}, play any card or give a same-suit set`
      : `Your turn — void in ${SUIT_SYMBOLS[leadSuit]} ${SUIT_LABELS[leadSuit]}, play any card to force a pickup`;
  }

  return `${currentPlayer.name}'s turn`;
}

function buildClientState(room: ServerRoom, viewer: ServerPlayer): ClientGameState {
  const isOpeningAce = room.phase === 'ACE_OF_SPADES_START';
  const isMyTurn =
    (room.phase === 'ACE_OF_SPADES_START' || room.phase === 'PLAYING') &&
    room.currentTurnIndex === viewer.seatIndex;

  const legalCardIds = getLegalCardIds(
    viewer.hand,
    isMyTurn,
    isOpeningAce,
    room.currentTrick
  );

  const aceAlreadyPlayed =
    room.phase !== 'LOBBY' && room.phase !== 'ACE_OF_SPADES_START';

  const publicPlayers: PublicPlayer[] = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    avatarId: p.avatarId,
    seatIndex: p.seatIndex,
    isHost: p.isHost,
    isBot: p.isBot,
    connected: p.isBot ? true : p.connected,
    cardCount: p.hand.length,
    pickupsCount: p.pickupsCount,
    finished: p.finished,
    finishPosition: p.finishPosition,
    hasAceOfSpadesHidden: aceAlreadyPlayed && p.id === room.startingPlayerId,
  }));

  const currentTurnPlayer =
    room.currentTurnIndex !== null ? room.players[room.currentTurnIndex] ?? null : null;

  return {
    roomCode: room.code,
    phase: room.phase,
    maxPlayers: room.maxPlayers,
    players: publicPlayers,
    myPlayerId: viewer.id,
    mySeatIndex: viewer.seatIndex,
    myHand: viewer.hand,
    legalCardIds,
    currentTurnPlayerId: currentTurnPlayer ? currentTurnPlayer.id : null,
    currentTurnSeatIndex: room.currentTurnIndex,
    startingPlayerId: room.startingPlayerId,
    leadSuit: room.currentTrick[0]?.card.suit ?? null,
    currentTrick: room.currentTrick,
    lastResolution: room.lastResolution,
    blindPick: room.blindPick,
    roundNumber: room.roundNumber,
    asideCardCount: room.asideCards.length,
    discardedCardCount: room.discardedCards.length,
    rankings: room.phase === 'GAME_OVER' ? computeRankings(room.players) : [],
    statusMessage: buildStatusMessage(room, viewer),
  };
}

function broadcastRoomState(room: ServerRoom): void {
  for (const player of room.players) {
    if (!player.isBot && player.ws) {
      sendToSocket(player.ws, {
        type: 'state:sync',
        state: buildClientState(room, player),
      });
    }
  }
}

function scheduleBotTurnIfNeeded(room: ServerRoom): void {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }

  if (room.phase === 'BLIND_PICK' && room.blindPick) {
    const picker = room.players.find((p) => p.id === room.blindPick!.pickerId);
    if (!picker || !picker.isBot) return;

    const targetCount = room.blindPick.targetCardCount;
    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (room.phase !== 'BLIND_PICK' || !room.blindPick) return;
      const randomIndex = Math.floor(Math.random() * targetCount);
      executePickBlindCard(room, picker, randomIndex);
    }, 900);
    return;
  }

  if (room.phase !== 'ACE_OF_SPADES_START' && room.phase !== 'PLAYING') {
    return;
  }
  if (room.currentTurnIndex === null) return;

  const activePlayer = room.players[room.currentTurnIndex];
  if (!activePlayer || !activePlayer.isBot) return;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (room.phase !== 'ACE_OF_SPADES_START' && room.phase !== 'PLAYING') return;
    if (room.currentTurnIndex !== activePlayer.seatIndex) return;

    const nextSeatIndex = findNextActiveSeat(room, activePlayer.seatIndex);
    const nextPlayer =
      nextSeatIndex !== null ? room.players[nextSeatIndex] : undefined;
    const nextPlayerVoidSuits = nextPlayer
      ? room.voidSuitsByPlayer[nextPlayer.id] ?? []
      : [];

    const chosenCards = chooseBotCards(
      activePlayer.hand,
      room.phase === 'ACE_OF_SPADES_START',
      room.currentTrick,
      {
        suitLeadCounts: room.suitLeadCounts,
        nextPlayerVoidSuits,
      },
      room.roundNumber
    );
    executePlayCards(
      room,
      activePlayer,
      chosenCards.map((c) => c.id)
    );
  }, 850);
}

function startNewDeal(room: ServerRoom): void {
  if (room.resolutionTimer) {
    clearTimeout(room.resolutionTimer);
    room.resolutionTimer = null;
  }
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }

  const deal = dealDeckEqually(room.players.length);

  room.players.forEach((p, idx) => {
    p.seatIndex = idx;
    p.hand = deal.hands[idx];
    p.pickupsCount = 0;
    p.finished = false;
    p.finishPosition = null;
  });

  room.asideCards = deal.asideCards;
  room.discardedCards = [];
  room.currentTrick = [];
  room.lastResolution = null;
  room.blindPick = null;
  room.roundNumber = 1;
  room.nextFinishOrder = 1;
  room.suitLeadCounts = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  room.voidSuitsByPlayer = {};
  room.phase = 'ACE_OF_SPADES_START';
  room.currentTurnIndex = deal.aceOfSpadesSeatIndex;
  room.trickLeaderSeatIndex = deal.aceOfSpadesSeatIndex;
  room.trickParticipantIds = room.players.map((p) => p.id);
  room.startingPlayerId = room.players[deal.aceOfSpadesSeatIndex].id;

  broadcastRoomState(room);
  scheduleBotTurnIfNeeded(room);
}

function executePickBlindCard(
  room: ServerRoom,
  picker: ServerPlayer,
  cardIndex: number
): string | null {
  if (room.phase !== 'BLIND_PICK' || !room.blindPick) {
    return 'No blind card pick is currently active.';
  }
  if (room.blindPick.pickerId !== picker.id) {
    return 'It is not your turn to pick a card.';
  }

  const target = room.players.find((p) => p.id === room.blindPick!.targetId);
  if (!target || target.hand.length === 0) {
    return 'Target player has no cards left to pick.';
  }

  if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= target.hand.length) {
    return 'Invalid card selection.';
  }

  const [drawnCard] = target.hand.splice(cardIndex, 1);
  picker.hand = sortHand([...picker.hand, drawnCard], 'suit');
  picker.pickupsCount += 1;
  room.blindPick = null;

  // Check if taking this card emptied the target player's hand
  if (target.hand.length === 0 && !target.finished) {
    target.finished = true;
    target.finishPosition = room.nextFinishOrder++;
  }

  const activePlayers = room.players.filter((p) => !p.finished && p.hand.length > 0);
  if (activePlayers.length <= 1) {
    room.phase = 'GAME_OVER';
    room.currentTurnIndex = null;
    broadcastRoomState(room);
    return null;
  }

  room.roundNumber += 1;
  room.phase = 'PLAYING';
  room.trickLeaderSeatIndex = picker.seatIndex;
  room.currentTurnIndex = picker.seatIndex;
  room.trickParticipantIds = activePlayers.map((p) => p.id);
  broadcastRoomState(room);
  scheduleBotTurnIfNeeded(room);
  return null;
}

function executePlayCards(
  room: ServerRoom,
  player: ServerPlayer,
  cardIds: string[]
): string | null {
  if (room.phase !== 'ACE_OF_SPADES_START' && room.phase !== 'PLAYING') {
    return 'No card can be played right now.';
  }

  if (room.currentTurnIndex !== player.seatIndex || !room.trickParticipantIds.includes(player.id)) {
    return 'It is not your turn.';
  }

  const isOpeningAce = room.phase === 'ACE_OF_SPADES_START';
  const validation = validatePlayCards(
    player.hand,
    cardIds,
    true,
    isOpeningAce,
    room.currentTrick,
    room.roundNumber
  );
  if (!validation.valid) {
    return validation.error ?? 'Invalid card play.';
  }

  const playedCards: Card[] = [];
  for (const id of cardIds) {
    const idx = player.hand.findIndex((c) => c.id === id);
    if (idx === -1) {
      player.hand = sortHand([...player.hand, ...playedCards], 'suit');
      return 'Card not found in hand.';
    }
    const [card] = player.hand.splice(idx, 1);
    playedCards.push(card);
  }

  const wasTrickEmpty = room.currentTrick.length === 0;
  let isVoidPlay = false;

  if (wasTrickEmpty) {
    room.suitLeadCounts[playedCards[0].suit] =
      (room.suitLeadCounts[playedCards[0].suit] ?? 0) + 1;
  } else {
    const leadSuit = room.currentTrick[0].card.suit;
    if (playedCards.some((c) => c.suit !== leadSuit)) {
      isVoidPlay = true;
      const existingVoids = room.voidSuitsByPlayer[player.id] ?? [];
      if (!existingVoids.includes(leadSuit)) {
        room.voidSuitsByPlayer[player.id] = [...existingVoids, leadSuit];
      }
    }
  }

  for (const card of playedCards) {
    room.currentTrick.push({
      playerId: player.id,
      seatIndex: player.seatIndex,
      card,
    });
  }

  if (isOpeningAce) {
    room.phase = 'PLAYING';
    room.startingPlayerId = player.id;
    room.trickLeaderSeatIndex = player.seatIndex;
  }

  // On Round 1 (opened with Ace of Spades), void players may play any card or set without ending
  // the trick early or forcing a pickup; otherwise a void play ends the trick immediately.
  const isFirstRoundAceTrick =
    room.roundNumber === 1 && room.currentTrick[0]?.card.id === ACE_OF_SPADES_ID;
  const playedPlayerCount = new Set(room.currentTrick.map((p) => p.playerId)).size;
  const trickComplete =
    (!isFirstRoundAceTrick && isVoidPlay) ||
    playedPlayerCount === room.trickParticipantIds.length;

  if (trickComplete) {
    const namesById: Record<string, string> = {};
    room.players.forEach((p) => {
      namesById[p.id] = p.name;
    });

    const resolution = resolveTrick(room.currentTrick, room.roundNumber, namesById);
    room.lastResolution = resolution;
    room.phase = 'TRICK_RESOLVED';
    room.currentTurnIndex = null;
    broadcastRoomState(room);

    room.resolutionTimer = setTimeout(() => {
      room.resolutionTimer = null;
      const trickCards = room.currentTrick.map((t) => t.card);
      const taker = room.players.find((p) => p.id === resolution.takerId);

      if (resolution.outcome === 'PICKUP' && taker) {
        taker.hand = sortHand([...taker.hand, ...trickCards], 'suit');
        taker.pickupsCount += trickCards.length;
      } else {
        room.discardedCards.push(...trickCards);
      }

      // Special 2-player endgame rule:
      // When 2 players remain, if the player who had 1 card played the higher card in a cleared trick,
      // they cannot finish yet — they must blindly pick 1 hidden card from the other player.
      if (
        room.trickParticipantIds.length === 2 &&
        resolution.outcome === 'CLEARED' &&
        taker &&
        taker.hand.length === 0
      ) {
        const otherId = room.trickParticipantIds.find((id) => id !== taker.id);
        const otherPlayer = room.players.find((p) => p.id === otherId);

        if (otherPlayer && otherPlayer.hand.length > 0) {
          room.currentTrick = [];
          room.phase = 'BLIND_PICK';
          room.currentTurnIndex = taker.seatIndex;
          room.blindPick = {
            pickerId: taker.id,
            pickerName: taker.name,
            targetId: otherPlayer.id,
            targetName: otherPlayer.name,
            targetCardCount: otherPlayer.hand.length,
          };
          broadcastRoomState(room);
          scheduleBotTurnIfNeeded(room);
          return;
        }
      }

      // Mark any players who now have 0 cards as finished in order played
      for (const play of room.currentTrick) {
        const p = room.players.find((pl) => pl.id === play.playerId);
        if (p && !p.finished && p.hand.length === 0) {
          p.finished = true;
          p.finishPosition = room.nextFinishOrder++;
        }
      }

      room.currentTrick = [];

      // Continue until all players except the last 1 player have finished their cards
      const activePlayers = room.players.filter((p) => !p.finished && p.hand.length > 0);
      if (activePlayers.length <= 1) {
        room.phase = 'GAME_OVER';
        room.currentTurnIndex = null;
        broadcastRoomState(room);
        return;
      }

      let nextLeaderSeat: number | null = null;
      if (taker && !taker.finished && taker.hand.length > 0) {
        nextLeaderSeat = taker.seatIndex;
      } else {
        nextLeaderSeat = findNextActiveSeat(
          room,
          taker ? taker.seatIndex : resolution.takerSeatIndex
        );
      }

      room.roundNumber += 1;
      room.phase = 'PLAYING';
      room.trickLeaderSeatIndex = nextLeaderSeat;
      room.currentTurnIndex = nextLeaderSeat;
      room.trickParticipantIds = activePlayers.map((p) => p.id);
      broadcastRoomState(room);
      scheduleBotTurnIfNeeded(room);
    }, 2000);

    return null;
  }

  // Advance clockwise to the next active trick participant
  room.currentTurnIndex = findNextParticipantSeat(room, player.seatIndex);
  broadcastRoomState(room);
  scheduleBotTurnIfNeeded(room);
  return null;
}

function handleSocketLeave(ws: WebSocket, intentionalLeave: boolean): void {
  const meta = socketMeta.get(ws);
  if (!meta || !meta.roomCode || !meta.playerId) return;

  const room = rooms.get(meta.roomCode);
  if (!room) {
    meta.roomCode = null;
    meta.playerId = null;
    return;
  }

  const playerIdx = room.players.findIndex((p) => p.id === meta.playerId);
  if (playerIdx === -1) return;

  const player = room.players[playerIdx];

  if (room.phase === 'LOBBY') {
    if (intentionalLeave) {
      clearLobbyDisconnectTimer(room, player.id);
      const wasHost = player.isHost;
      room.players.splice(playerIdx, 1);
      room.players.forEach((p, idx) => {
        p.seatIndex = idx;
      });
      if (wasHost) {
        const nextHuman = room.players.find((p) => !p.isBot);
        if (nextHuman) {
          nextHuman.isHost = true;
        }
      }
      if (!room.players.some((p) => !p.isBot)) {
        clearRoomTimers(room);
        rooms.delete(room.code);
      } else {
        broadcastRoomState(room);
      }
    } else {
      // Keep the room and player alive on temporary disconnects (e.g. switching apps to share invite code)
      player.connected = false;
      player.ws = null;
      broadcastRoomState(room);
      scheduleCleanupIfEmpty(room);

      clearLobbyDisconnectTimer(room, player.id);
      const timer = setTimeout(() => {
        room.lobbyDisconnectTimers.delete(player.id);
        if (room.phase !== 'LOBBY' || player.connected) return;

        // Only expire a disconnected player if another human is connected and waiting
        const otherConnectedHuman = room.players.some(
          (p) => !p.isBot && p.connected && p.id !== player.id
        );
        if (!otherConnectedHuman) return;

        const idx = room.players.findIndex((p) => p.id === player.id);
        if (idx === -1) return;
        const wasHost = player.isHost;
        room.players.splice(idx, 1);
        room.players.forEach((p, i) => {
          p.seatIndex = i;
        });
        if (wasHost) {
          const nextHuman = room.players.find((p) => !p.isBot);
          if (nextHuman) {
            nextHuman.isHost = true;
          }
        }
        broadcastRoomState(room);
      }, 3 * 60 * 1000);
      room.lobbyDisconnectTimers.set(player.id, timer);
    }
  } else {
    player.connected = false;
    player.ws = null;
    if (player.isHost) {
      const anotherConnectedHuman = room.players.find(
        (p) => !p.isBot && p.connected && p.id !== player.id
      );
      if (anotherConnectedHuman) {
        player.isHost = false;
        anotherConnectedHuman.isHost = true;
      }
    }
    broadcastRoomState(room);
    scheduleCleanupIfEmpty(room);
  }

  if (intentionalLeave) {
    meta.roomCode = null;
    meta.playerId = null;
    sendToSocket(ws, { type: 'room:left' });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    socketMeta.set(ws, { roomCode: null, playerId: null, isAlive: true });

    ws.on('pong', () => {
      const meta = socketMeta.get(ws);
      if (meta) meta.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientMessage;
      } catch {
        sendToSocket(ws, { type: 'error', message: 'Invalid message payload.' });
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;

      switch (msg.type) {
        case 'room:create': {
          const maxPlayers = Math.min(8, Math.max(3, Math.floor(msg.maxPlayers || 4)));
          const code = generateRoomCode();
          const playerId = crypto.randomUUID();
          const playerToken = crypto.randomUUID();
          const host: ServerPlayer = {
            id: playerId,
            token: playerToken,
            name: sanitizeName(msg.playerName),
            avatarId: Math.abs(Math.floor(msg.avatarId || 0)) % 8,
            seatIndex: 0,
            isHost: true,
            isBot: false,
            connected: true,
            ws,
            hand: [],
            pickupsCount: 0,
            finished: false,
            finishPosition: null,
          };

          const room: ServerRoom = {
            code,
            maxPlayers,
            phase: 'LOBBY',
            players: [host],
            asideCards: [],
            discardedCards: [],
            currentTurnIndex: null,
            startingPlayerId: null,
            trickLeaderSeatIndex: null,
            trickParticipantIds: [],
            currentTrick: [],
            lastResolution: null,
            blindPick: null,
            roundNumber: 0,
            nextFinishOrder: 1,
            suitLeadCounts: { spades: 0, hearts: 0, diamonds: 0, clubs: 0 },
            voidSuitsByPlayer: {},
            resolutionTimer: null,
            botTimer: null,
            cleanupTimer: null,
            lobbyDisconnectTimers: new Map(),
          };

          rooms.set(code, room);
          meta.roomCode = code;
          meta.playerId = playerId;

          sendToSocket(ws, {
            type: 'session:assigned',
            playerToken,
            playerId,
            roomCode: code,
          });
          broadcastRoomState(room);
          break;
        }

        case 'room:create_bot_match': {
          const maxPlayers = Math.min(8, Math.max(3, Math.floor(msg.maxPlayers || 4)));
          const code = generateRoomCode();
          const playerId = crypto.randomUUID();
          const playerToken = crypto.randomUUID();
          const host: ServerPlayer = {
            id: playerId,
            token: playerToken,
            name: sanitizeName(msg.playerName),
            avatarId: Math.abs(Math.floor(msg.avatarId || 0)) % 8,
            seatIndex: 0,
            isHost: true,
            isBot: false,
            connected: true,
            ws,
            hand: [],
            pickupsCount: 0,
            finished: false,
            finishPosition: null,
          };

          const players: ServerPlayer[] = [host];
          const usedNames = new Set([host.name]);
          const usedAvatars = new Set([host.avatarId]);

          for (let i = 1; i < maxPlayers; i++) {
            const botName =
              BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Bot ${i + 1}`;
            usedNames.add(botName);

            let botAvatar = i % 8;
            for (let a = 0; a < 8; a++) {
              if (!usedAvatars.has(a)) {
                botAvatar = a;
                break;
              }
            }
            usedAvatars.add(botAvatar);

            players.push({
              id: crypto.randomUUID(),
              token: crypto.randomUUID(),
              name: botName,
              avatarId: botAvatar,
              seatIndex: i,
              isHost: false,
              isBot: true,
              connected: true,
              ws: null,
              hand: [],
              pickupsCount: 0,
              finished: false,
              finishPosition: null,
            });
          }

          const room: ServerRoom = {
            code,
            maxPlayers,
            phase: 'LOBBY',
            players,
            asideCards: [],
            discardedCards: [],
            currentTurnIndex: null,
            startingPlayerId: null,
            trickLeaderSeatIndex: null,
            trickParticipantIds: [],
            currentTrick: [],
            lastResolution: null,
            blindPick: null,
            roundNumber: 0,
            nextFinishOrder: 1,
            suitLeadCounts: { spades: 0, hearts: 0, diamonds: 0, clubs: 0 },
            voidSuitsByPlayer: {},
            resolutionTimer: null,
            botTimer: null,
            cleanupTimer: null,
            lobbyDisconnectTimers: new Map(),
          };

          rooms.set(code, room);
          meta.roomCode = code;
          meta.playerId = playerId;

          sendToSocket(ws, {
            type: 'session:assigned',
            playerToken,
            playerId,
            roomCode: code,
          });
          startNewDeal(room);
          break;
        }

        case 'room:join': {
          const code = extractRoomCode(msg.roomCode || '');
          const room = code ? rooms.get(code) : undefined;
          if (!room) {
            sendToSocket(ws, {
              type: 'error',
              message: code
                ? `Room "${code}" was not found. Check the invite code or make sure the host table is still open.`
                : 'Please enter a valid invite code.',
            });
            return;
          }

          if (msg.playerToken) {
            const existing = room.players.find((p) => p.token === msg.playerToken);
            if (existing) {
              clearLobbyDisconnectTimer(room, existing.id);
              existing.ws = ws;
              existing.connected = true;
              existing.isBot = false;
              meta.roomCode = code;
              meta.playerId = existing.id;
              scheduleCleanupIfEmpty(room);
              sendToSocket(ws, {
                type: 'session:assigned',
                playerToken: existing.token,
                playerId: existing.id,
                roomCode: code,
              });
              broadcastRoomState(room);
              return;
            }
          }

          if (room.phase !== 'LOBBY') {
            sendToSocket(ws, {
              type: 'error',
              message: 'This game has already started.',
            });
            return;
          }

          if (room.players.length >= room.maxPlayers) {
            sendToSocket(ws, {
              type: 'error',
              message: `Room ${code} is already full (${room.maxPlayers} players).`,
            });
            return;
          }

          const playerId = crypto.randomUUID();
          const playerToken = crypto.randomUUID();
          const newPlayer: ServerPlayer = {
            id: playerId,
            token: playerToken,
            name: sanitizeName(msg.playerName),
            avatarId: Math.abs(Math.floor(msg.avatarId || 0)) % 8,
            seatIndex: room.players.length,
            isHost: false,
            isBot: false,
            connected: true,
            ws,
            hand: [],
            pickupsCount: 0,
            finished: false,
            finishPosition: null,
          };

          room.players.push(newPlayer);
          meta.roomCode = code;
          meta.playerId = playerId;
          scheduleCleanupIfEmpty(room);

          sendToSocket(ws, {
            type: 'session:assigned',
            playerToken,
            playerId,
            roomCode: code,
          });
          broadcastRoomState(room);
          break;
        }

        case 'room:reconnect': {
          const code = extractRoomCode(msg.roomCode || '');
          const room = code ? rooms.get(code) : undefined;
          if (!room) {
            sendToSocket(ws, { type: 'room:left' });
            return;
          }
          const existing = room.players.find((p) => p.token === msg.playerToken);
          if (!existing) {
            sendToSocket(ws, { type: 'room:left' });
            return;
          }

          clearLobbyDisconnectTimer(room, existing.id);
          existing.ws = ws;
          existing.connected = true;
          meta.roomCode = code;
          meta.playerId = existing.id;
          scheduleCleanupIfEmpty(room);

          sendToSocket(ws, {
            type: 'session:assigned',
            playerToken: existing.token,
            playerId: existing.id,
            roomCode: code,
          });
          broadcastRoomState(room);
          break;
        }

        case 'room:update_settings': {
          if (!meta.roomCode || !meta.playerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.phase !== 'LOBBY') return;
          const requester = room.players.find((p) => p.id === meta.playerId);
          if (!requester?.isHost) return;

          const nextMax = Math.min(8, Math.max(3, Math.floor(msg.maxPlayers)));
          if (room.players.length > nextMax) {
            while (room.players.length > nextMax) {
              const lastBotIndex = [...room.players]
                .reverse()
                .findIndex((p) => p.isBot);
              if (lastBotIndex === -1) break;
              const actualIdx = room.players.length - 1 - lastBotIndex;
              room.players.splice(actualIdx, 1);
            }
          }

          if (room.players.length > nextMax) {
            sendToSocket(ws, {
              type: 'error',
              message: `Cannot reduce table below ${room.players.length} seated human players.`,
            });
            return;
          }

          room.players.forEach((p, idx) => {
            p.seatIndex = idx;
          });
          room.maxPlayers = nextMax;
          broadcastRoomState(room);
          break;
        }

        case 'room:add_bot': {
          if (!meta.roomCode || !meta.playerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.phase !== 'LOBBY') return;
          const requester = room.players.find((p) => p.id === meta.playerId);
          if (!requester?.isHost) return;

          if (room.players.length >= room.maxPlayers) {
            sendToSocket(ws, { type: 'error', message: 'All seats are already filled.' });
            return;
          }

          const usedNames = new Set(room.players.map((p) => p.name));
          const botName =
            BOT_NAMES.find((n) => !usedNames.has(n)) ??
            `Bot ${room.players.length + 1}`;
          const usedAvatars = new Set(room.players.map((p) => p.avatarId));
          let avatarId = room.players.length % 8;
          for (let i = 0; i < 8; i++) {
            if (!usedAvatars.has(i)) {
              avatarId = i;
              break;
            }
          }

          const botPlayer: ServerPlayer = {
            id: crypto.randomUUID(),
            token: crypto.randomUUID(),
            name: botName,
            avatarId,
            seatIndex: room.players.length,
            isHost: false,
            isBot: true,
            connected: true,
            ws: null,
            hand: [],
            pickupsCount: 0,
            finished: false,
            finishPosition: null,
          };

          room.players.push(botPlayer);
          broadcastRoomState(room);
          break;
        }

        case 'room:remove_bot': {
          if (!meta.roomCode || !meta.playerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.phase !== 'LOBBY') return;
          const requester = room.players.find((p) => p.id === meta.playerId);
          if (!requester?.isHost) return;

          const idx = room.players.findIndex(
            (p) => p.id === msg.playerId && p.isBot
          );
          if (idx === -1) return;
          room.players.splice(idx, 1);
          room.players.forEach((p, i) => {
            p.seatIndex = i;
          });
          broadcastRoomState(room);
          break;
        }

        case 'room:replace_disconnected_with_bot': {
          if (!meta.roomCode || !meta.playerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const requester = room.players.find((p) => p.id === meta.playerId);
          if (!requester?.isHost) return;

          const target = room.players.find(
            (p) => p.id === msg.playerId && !p.isBot && !p.connected
          );
          if (!target) return;

          target.isBot = true;
          target.connected = true;
          target.ws = null;
          broadcastRoomState(room);
          scheduleBotTurnIfNeeded(room);
          break;
        }

        case 'room:start_game': {
          if (!meta.roomCode || !meta.playerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.phase !== 'LOBBY') return;
          const requester = room.players.find((p) => p.id === meta.playerId);
          if (!requester?.isHost) {
            sendToSocket(ws, { type: 'error', message: 'Only the host can start the game.' });
            return;
          }
          if (room.players.length < room.maxPlayers) {
            sendToSocket(ws, {
              type: 'error',
              message: `Need ${room.maxPlayers} players seated before starting (${room.players.length}/${room.maxPlayers}).`,
            });
            return;
          }

          startNewDeal(room);
          break;
        }

        case 'game:play_card': {
          if (!meta.roomCode || !meta.playerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const player = room.players.find((p) => p.id === meta.playerId);
          if (!player) return;

          const errorMsg = executePlayCards(room, player, [msg.cardId]);
          if (errorMsg) {
            sendToSocket(ws, { type: 'error', message: errorMsg });
          }
          break;
        }

        case 'game:play_set': {
          if (!meta.roomCode || !meta.playerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const player = room.players.find((p) => p.id === meta.playerId);
          if (!player) return;

          const cardIds = Array.isArray(msg.cardIds) ? msg.cardIds : [];
          const errorMsg = executePlayCards(room, player, cardIds);
          if (errorMsg) {
            sendToSocket(ws, { type: 'error', message: errorMsg });
          }
          break;
        }

        case 'game:pick_blind_card': {
          if (!meta.roomCode || !meta.playerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const player = room.players.find((p) => p.id === meta.playerId);
          if (!player) return;

          const errorMsg = executePickBlindCard(room, player, msg.cardIndex);
          if (errorMsg) {
            sendToSocket(ws, { type: 'error', message: errorMsg });
          }
          break;
        }

        case 'game:play_again': {
          if (!meta.roomCode || !meta.playerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.phase !== 'GAME_OVER') return;
          const requester = room.players.find((p) => p.id === meta.playerId);
          if (!requester) return;

          startNewDeal(room);
          break;
        }

        case 'room:leave': {
          handleSocketLeave(ws, true);
          break;
        }
      }
    });

    ws.on('close', () => {
      handleSocketLeave(ws, false);
    });
  });

  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      const meta = socketMeta.get(ws);
      if (!meta) return;
      if (!meta.isAlive) {
        ws.terminate();
        return;
      }
      meta.isAlive = false;
      ws.ping();
    });
  }, 25000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Inbawk server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
