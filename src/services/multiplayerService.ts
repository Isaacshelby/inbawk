import type { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import {
  ACE_OF_SPADES_ID,
  chooseBotCards,
  dealDeckEqually,
  extractRoomCode,
  generateSixDigitRoomCode,
  resolveTrick,
  sortHand,
  validatePlayCards,
} from '../shared/gameEngine';
import type {
  BlindPickInfo,
  Card,
  GamePhase,
  Suit,
  TrickPlay,
  TrickResolution,
} from '../shared/types';
import {
  db,
  handleFirestoreError,
  isPermissionDeniedError,
  OperationType,
} from '../lib/firebase';

export const BOT_NAMES = [
  'Clara',
  'Julian',
  'Evelyn',
  'Marcus',
  'Nadia',
  'Arthur',
  'Beatrice',
  'Victor',
];

export interface FirestoreUserProfile {
  uid: string;
  displayName: string;
  email: string | null;
  avatarId: number;
  activeRoomCode: string;
  updatedAt: Timestamp | null;
}

export interface FirestoreRoomPlayer {
  id: string;
  name: string;
  avatarId: number;
  seatIndex: number;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  lastSeenAt: number;
  cardCount: number;
  pickupsCount: number;
  finished: boolean;
  finishPosition: number | null;
  hasAceOfSpadesHidden: boolean;
}

export interface FirestoreRoomDoc {
  roomCode: string;
  hostId: string;
  maxPlayers: number;
  phase: GamePhase;
  playerIds: string[];
  players: FirestoreRoomPlayer[];
  asideCardCount: number;
  discardedCardCount: number;
  currentTurnPlayerId: string | null;
  currentTurnSeatIndex: number | null;
  startingPlayerId: string | null;
  trickLeaderSeatIndex: number | null;
  trickParticipantIds: string[];
  currentTrick: TrickPlay[];
  lastResolution: TrickResolution | null;
  blindPick: BlindPickInfo | null;
  pendingPickups: Record<string, Card[]>;
  roundNumber: number;
  nextFinishOrder: number;
  suitLeadCounts: Record<Suit, number>;
  voidSuitsByPlayer: Record<string, Suit[]>;
  stateVersion: number;
  resolutionDueAt: number | null;
  replacedHandFromId: string | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FirestoreHandDoc {
  playerId: string;
  cards: Card[];
  updatedAt: Timestamp | null;
}

export function sanitizeDisplayName(raw: string, fallback = 'Player'): string {
  const cleaned = (raw || '').trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned || fallback;
}

export function isBotPlayerId(id: string): boolean {
  return id.startsWith('bot_');
}

function makeBotId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `bot_${Date.now().toString(36)}_${rand}`;
}

function normalizeAvatarId(val: number): number {
  const n = Math.floor(Number.isFinite(val) ? val : 0);
  return ((n % 8) + 8) % 8;
}

function findNextActiveSeat(
  players: FirestoreRoomPlayer[],
  fromSeat: number
): number | null {
  const total = players.length;
  for (let offset = 1; offset <= total; offset++) {
    const idx = (fromSeat + offset) % total;
    const p = players[idx];
    if (p && !p.finished && p.cardCount > 0) {
      return idx;
    }
  }
  return null;
}

function findNextParticipantSeat(
  players: FirestoreRoomPlayer[],
  participantIds: string[],
  currentTrick: TrickPlay[],
  fromSeat: number
): number | null {
  const total = players.length;
  const participantSet = new Set(participantIds);
  const playedSet = new Set(currentTrick.map((t) => t.playerId));
  for (let offset = 1; offset <= total; offset++) {
    const idx = (fromSeat + offset) % total;
    const p = players[idx];
    if (p && participantSet.has(p.id) && !playedSet.has(p.id)) {
      return idx;
    }
  }
  return null;
}

function pickNextBotIdentity(existingPlayers: FirestoreRoomPlayer[]): {
  name: string;
  avatarId: number;
} {
  const usedNames = new Set(existingPlayers.map((p) => p.name));
  const name =
    BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Bot ${existingPlayers.length + 1}`;
  const usedAvatars = new Set(existingPlayers.map((p) => p.avatarId));
  let avatarId = existingPlayers.length % 8;
  for (let i = 0; i < 8; i++) {
    if (!usedAvatars.has(i)) {
      avatarId = i;
      break;
    }
  }
  return { name, avatarId };
}

function wrapFriendlyError(error: unknown, op: OperationType, path: string): never {
  if (isPermissionDeniedError(error)) {
    handleFirestoreError(error, op, path);
  }
  throw error;
}

// ---------------------------------------------------------------------------
// User Profile & Session Pointer
// ---------------------------------------------------------------------------
export async function ensureUserProfile(user: User): Promise<FirestoreUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as FirestoreUserProfile;
      return {
        uid: data.uid,
        displayName: sanitizeDisplayName(data.displayName, user.displayName || 'Player'),
        email: data.email ?? user.email ?? null,
        avatarId: normalizeAvatarId(data.avatarId ?? 0),
        activeRoomCode: data.activeRoomCode || '',
        updatedAt: data.updatedAt ?? null,
      };
    }

    const defaultName = sanitizeDisplayName(
      user.displayName || user.email?.split('@')[0] || 'Player'
    );
    const created: Record<string, unknown> = {
      uid: user.uid,
      displayName: defaultName,
      email: user.email ? user.email.slice(0, 128) : null,
      avatarId: 0,
      activeRoomCode: '',
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, created);
    return {
      uid: user.uid,
      displayName: defaultName,
      email: user.email ?? null,
      avatarId: 0,
      activeRoomCode: '',
      updatedAt: null,
    };
  } catch (error) {
    wrapFriendlyError(error, OperationType.WRITE, path);
  }
}

export async function updateUserSession(
  uid: string,
  updates: { activeRoomCode?: string; displayName?: string; avatarId?: number }
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.activeRoomCode !== undefined) {
    const cleaned = updates.activeRoomCode
      ? extractRoomCode(updates.activeRoomCode)
      : '';
    payload.activeRoomCode = /^[0-9]{6}$/.test(cleaned) ? cleaned : '';
  }
  if (updates.displayName !== undefined) {
    payload.displayName = sanitizeDisplayName(updates.displayName);
  }
  if (updates.avatarId !== undefined) {
    payload.avatarId = normalizeAvatarId(updates.avatarId);
  }
  try {
    await updateDoc(ref, payload);
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Room Creation, Joining, Leaving & Presence
// ---------------------------------------------------------------------------
export async function createRoomInFirestore(params: {
  user: User;
  playerName: string;
  avatarId: number;
  maxPlayers: number;
  startWithBots: boolean;
}): Promise<string> {
  const { user, startWithBots } = params;
  const maxPlayers = Math.min(8, Math.max(3, Math.floor(params.maxPlayers || 4)));
  const safeName = sanitizeDisplayName(params.playerName, user.displayName || 'Player');
  const safeAvatar = normalizeAvatarId(params.avatarId);

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateSixDigitRoomCode();
    const roomRef = doc(db, 'rooms', code);
    try {
      const created = await runTransaction(db, async (tx) => {
        const existingSnap = await tx.get(roomRef);
        if (existingSnap.exists()) {
          return false;
        }

        const nowMs = Date.now();
        const hostPlayer: FirestoreRoomPlayer = {
          id: user.uid,
          name: safeName,
          avatarId: safeAvatar,
          seatIndex: 0,
          isHost: true,
          isBot: false,
          connected: true,
          lastSeenAt: nowMs,
          cardCount: 0,
          pickupsCount: 0,
          finished: false,
          finishPosition: null,
          hasAceOfSpadesHidden: false,
        };

        const players: FirestoreRoomPlayer[] = [hostPlayer];
        if (startWithBots) {
          for (let i = 1; i < maxPlayers; i++) {
            const identity = pickNextBotIdentity(players);
            players.push({
              id: makeBotId(),
              name: identity.name,
              avatarId: identity.avatarId,
              seatIndex: i,
              isHost: false,
              isBot: true,
              connected: true,
              lastSeenAt: nowMs,
              cardCount: 0,
              pickupsCount: 0,
              finished: false,
              finishPosition: null,
              hasAceOfSpadesHidden: false,
            });
          }
        }

        const playerIds = players.map((p) => p.id);

        if (startWithBots) {
          const deal = dealDeckEqually(players.length);
          players.forEach((p, idx) => {
            p.cardCount = deal.hands[idx].length;
            const handRef = doc(db, 'rooms', code, 'hands', p.id);
            tx.set(handRef, {
              playerId: p.id,
              cards: deal.hands[idx],
              updatedAt: serverTimestamp(),
            });
          });

          const starter = players[deal.aceOfSpadesSeatIndex];
          tx.set(roomRef, {
            roomCode: code,
            hostId: user.uid,
            maxPlayers,
            phase: 'ACE_OF_SPADES_START' satisfies GamePhase,
            playerIds,
            players,
            asideCardCount: deal.asideCards.length,
            discardedCardCount: 0,
            currentTurnPlayerId: starter.id,
            currentTurnSeatIndex: starter.seatIndex,
            startingPlayerId: starter.id,
            trickLeaderSeatIndex: starter.seatIndex,
            trickParticipantIds: playerIds,
            currentTrick: [],
            lastResolution: null,
            blindPick: null,
            pendingPickups: {},
            roundNumber: 1,
            nextFinishOrder: 1,
            suitLeadCounts: { spades: 0, hearts: 0, diamonds: 0, clubs: 0 },
            voidSuitsByPlayer: {},
            stateVersion: 1,
            resolutionDueAt: null,
            replacedHandFromId: null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(roomRef, {
            roomCode: code,
            hostId: user.uid,
            maxPlayers,
            phase: 'LOBBY' satisfies GamePhase,
            playerIds,
            players,
            asideCardCount: 0,
            discardedCardCount: 0,
            currentTurnPlayerId: null,
            currentTurnSeatIndex: null,
            startingPlayerId: null,
            trickLeaderSeatIndex: null,
            trickParticipantIds: [],
            currentTrick: [],
            lastResolution: null,
            blindPick: null,
            pendingPickups: {},
            roundNumber: 0,
            nextFinishOrder: 1,
            suitLeadCounts: { spades: 0, hearts: 0, diamonds: 0, clubs: 0 },
            voidSuitsByPlayer: {},
            stateVersion: 1,
            resolutionDueAt: null,
            replacedHandFromId: null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const userRef = doc(db, 'users', user.uid);
        tx.set(
          userRef,
          {
            uid: user.uid,
            displayName: safeName,
            email: user.email ? user.email.slice(0, 128) : null,
            avatarId: safeAvatar,
            activeRoomCode: code,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        return true;
      });

      if (created) {
        return code;
      }
    } catch (error) {
      lastError = error;
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.CREATE, `rooms/${code}`);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to generate a unique 6-digit room code. Please try again.');
}

export async function joinRoomInFirestore(params: {
  user: User;
  roomCode: string;
  playerName: string;
  avatarId: number;
}): Promise<string> {
  const code = extractRoomCode(params.roomCode);
  if (!/^[0-9]{6}$/.test(code)) {
    throw new Error('Please enter a valid 6-digit room code.');
  }

  const safeName = sanitizeDisplayName(
    params.playerName,
    params.user.displayName || 'Player'
  );
  const safeAvatar = normalizeAvatarId(params.avatarId);
  const roomRef = doc(db, 'rooms', code);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error(
          `Room "${code}" was not found. Check the 6-digit invite code or ask the host to create a room.`
        );
      }
      const room = snap.data() as FirestoreRoomDoc;
      const nowMs = Date.now();

      // Reconnecting player already seated in this room
      const existingIdx = room.players.findIndex((p) => p.id === params.user.uid);
      if (existingIdx !== -1) {
        const nextPlayers = room.players.map((p, idx) =>
          idx === existingIdx
            ? {
                ...p,
                connected: true,
                lastSeenAt: nowMs,
                name: safeName || p.name,
                avatarId: safeAvatar,
              }
            : p
        );
        tx.update(roomRef, {
          players: nextPlayers,
          updatedAt: serverTimestamp(),
        });
        tx.set(
          doc(db, 'users', params.user.uid),
          {
            uid: params.user.uid,
            displayName: safeName,
            email: params.user.email ? params.user.email.slice(0, 128) : null,
            avatarId: safeAvatar,
            activeRoomCode: code,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        return;
      }

      if (room.phase !== 'LOBBY') {
        throw new Error('This game has already started.');
      }

      if (room.players.length >= room.maxPlayers) {
        throw new Error(`Room ${code} is already full (${room.maxPlayers} players).`);
      }

      const newPlayer: FirestoreRoomPlayer = {
        id: params.user.uid,
        name: safeName,
        avatarId: safeAvatar,
        seatIndex: room.players.length,
        isHost: false,
        isBot: false,
        connected: true,
        lastSeenAt: nowMs,
        cardCount: 0,
        pickupsCount: 0,
        finished: false,
        finishPosition: null,
        hasAceOfSpadesHidden: false,
      };

      const nextPlayers = [...room.players, newPlayer];
      const nextPlayerIds = [...room.playerIds, params.user.uid];

      tx.update(roomRef, {
        players: nextPlayers,
        playerIds: nextPlayerIds,
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'users', params.user.uid),
        {
          uid: params.user.uid,
          displayName: safeName,
          email: params.user.email ? params.user.email.slice(0, 128) : null,
          avatarId: safeAvatar,
          activeRoomCode: code,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });

    return code;
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function updatePresenceInRoom(params: {
  uid: string;
  roomCode: string;
  connected: boolean;
}): Promise<void> {
  const { uid, roomCode, connected } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      const idx = room.players.findIndex((p) => p.id === uid);
      if (idx === -1) return;
      const target = room.players[idx];
      if (target.connected === connected && connected === true) {
        // Skip redundant online write to conserve Firestore quota
        return;
      }
      const nextPlayers = room.players.map((p, i) =>
        i === idx ? { ...p, connected, lastSeenAt: Date.now() } : p
      );
      tx.update(roomRef, {
        players: nextPlayers,
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Non-fatal background presence update
  }
}

export async function leaveRoomInFirestore(params: {
  uid: string;
  roomCode: string;
}): Promise<void> {
  const { uid, roomCode } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    let deleteBotHands: string[] = [];
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        return;
      }
      const room = snap.data() as FirestoreRoomDoc;
      const idx = room.players.findIndex((p) => p.id === uid);
      if (idx === -1) return;

      if (room.phase === 'LOBBY') {
        const remaining = room.players.filter((p) => p.id !== uid);
        const remainingHumans = remaining.filter((p) => !p.isBot);

        if (remainingHumans.length === 0) {
          if (room.hostId === uid && room.players.length === 1) {
            tx.delete(roomRef);
          } else {
            deleteBotHands = remaining.map((p) => p.id);
            const nextHost = remaining[0];
            if (nextHost) {
              tx.update(roomRef, {
                players: remaining.map((p, i) => ({
                  ...p,
                  seatIndex: i,
                  isHost: i === 0,
                })),
                playerIds: remaining.map((p) => p.id),
                hostId: nextHost.id,
                stateVersion: room.stateVersion + 1,
                updatedAt: serverTimestamp(),
              });
            }
          }
        } else {
          const nextHostId =
            room.hostId === uid ? remainingHumans[0].id : room.hostId;
          const nextPlayers = remaining.map((p, i) => ({
            ...p,
            seatIndex: i,
            isHost: p.id === nextHostId,
          }));
          tx.update(roomRef, {
            players: nextPlayers,
            playerIds: nextPlayers.map((p) => p.id),
            hostId: nextHostId,
            stateVersion: room.stateVersion + 1,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const nextPlayers = room.players.map((p) =>
          p.id === uid ? { ...p, connected: false, lastSeenAt: Date.now() } : p
        );
        tx.update(roomRef, {
          players: nextPlayers,
          updatedAt: serverTimestamp(),
        });
      }
    });

    for (const botId of deleteBotHands) {
      try {
        await deleteDoc(doc(db, 'rooms', roomCode, 'hands', botId));
      } catch {
        // Ignore cleanup failure
      }
    }

    await updateUserSession(uid, { activeRoomCode: '' });
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

// ---------------------------------------------------------------------------
// Lobby Configuration (Host Only)
// ---------------------------------------------------------------------------
export async function updateRoomSettingsInFirestore(params: {
  uid: string;
  roomCode: string;
  maxPlayers: number;
}): Promise<void> {
  const { uid, roomCode } = params;
  const nextMax = Math.min(8, Math.max(3, Math.floor(params.maxPlayers)));
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.phase !== 'LOBBY' || room.hostId !== uid) return;

      const nextPlayers = [...room.players];
      while (nextPlayers.length > nextMax) {
        const revIdx = [...nextPlayers].reverse().findIndex((p) => p.isBot);
        if (revIdx === -1) break;
        nextPlayers.splice(nextPlayers.length - 1 - revIdx, 1);
      }
      if (nextPlayers.length > nextMax) {
        throw new Error(
          `Cannot reduce table below ${nextPlayers.length} seated human players.`
        );
      }
      const reindexed = nextPlayers.map((p, i) => ({ ...p, seatIndex: i }));
      tx.update(roomRef, {
        maxPlayers: nextMax,
        players: reindexed,
        playerIds: reindexed.map((p) => p.id),
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function addBotInFirestore(params: {
  uid: string;
  roomCode: string;
  count?: number;
}): Promise<void> {
  const { uid, roomCode, count = 1 } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.phase !== 'LOBBY' || room.hostId !== uid) return;

      const nextPlayers = [...room.players];
      const available = Math.max(0, room.maxPlayers - nextPlayers.length);
      const toAdd = Math.min(available, Math.max(1, count));
      if (toAdd === 0) {
        throw new Error('All seats are already filled.');
      }

      const nowMs = Date.now();
      for (let i = 0; i < toAdd; i++) {
        const identity = pickNextBotIdentity(nextPlayers);
        nextPlayers.push({
          id: makeBotId(),
          name: identity.name,
          avatarId: identity.avatarId,
          seatIndex: nextPlayers.length,
          isHost: false,
          isBot: true,
          connected: true,
          lastSeenAt: nowMs,
          cardCount: 0,
          pickupsCount: 0,
          finished: false,
          finishPosition: null,
          hasAceOfSpadesHidden: false,
        });
      }

      tx.update(roomRef, {
        players: nextPlayers,
        playerIds: nextPlayers.map((p) => p.id),
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function removeBotInFirestore(params: {
  uid: string;
  roomCode: string;
  botId: string;
}): Promise<void> {
  const { uid, roomCode, botId } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.phase !== 'LOBBY' || room.hostId !== uid) return;

      const remaining = room.players
        .filter((p) => !(p.id === botId && p.isBot))
        .map((p, i) => ({ ...p, seatIndex: i }));
      if (remaining.length === room.players.length) return;

      tx.update(roomRef, {
        players: remaining,
        playerIds: remaining.map((p) => p.id),
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

// ---------------------------------------------------------------------------
// Dealing & Play Again
// ---------------------------------------------------------------------------
export async function startNewDealInFirestore(params: {
  uid: string;
  roomCode: string;
  isPlayAgain: boolean;
}): Promise<void> {
  const { uid, roomCode, isPlayAgain } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;

      if (!isPlayAgain) {
        if (room.phase !== 'LOBBY') return;
        if (room.hostId !== uid) {
          throw new Error('Only the host can start the game.');
        }
        if (room.players.length < room.maxPlayers) {
          throw new Error(
            `Need ${room.maxPlayers} players seated before starting (${room.players.length}/${room.maxPlayers}).`
          );
        }
      } else {
        if (room.phase !== 'GAME_OVER') return;
        if (!room.playerIds.includes(uid)) return;
      }

      const deal = dealDeckEqually(room.players.length);
      const nextPlayers: FirestoreRoomPlayer[] = room.players.map((p, idx) => ({
        ...p,
        seatIndex: idx,
        cardCount: deal.hands[idx].length,
        pickupsCount: 0,
        finished: false,
        finishPosition: null,
        hasAceOfSpadesHidden: false,
      }));

      for (let i = 0; i < nextPlayers.length; i++) {
        const handRef = doc(db, 'rooms', roomCode, 'hands', nextPlayers[i].id);
        tx.set(handRef, {
          playerId: nextPlayers[i].id,
          cards: deal.hands[i],
          updatedAt: serverTimestamp(),
        });
      }

      const starter = nextPlayers[deal.aceOfSpadesSeatIndex];
      tx.update(roomRef, {
        phase: 'ACE_OF_SPADES_START' satisfies GamePhase,
        players: nextPlayers,
        asideCardCount: deal.asideCards.length,
        discardedCardCount: 0,
        currentTurnPlayerId: starter.id,
        currentTurnSeatIndex: starter.seatIndex,
        startingPlayerId: starter.id,
        trickLeaderSeatIndex: starter.seatIndex,
        trickParticipantIds: nextPlayers.map((p) => p.id),
        currentTrick: [],
        lastResolution: null,
        blindPick: null,
        pendingPickups: {},
        roundNumber: 1,
        nextFinishOrder: 1,
        suitLeadCounts: { spades: 0, hearts: 0, diamonds: 0, clubs: 0 },
        voidSuitsByPlayer: {},
        resolutionDueAt: null,
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

// ---------------------------------------------------------------------------
// Turn-Based Card Play (Atomic Transaction + Strict Turn Ownership)
// ---------------------------------------------------------------------------
export async function playCardsInFirestore(params: {
  roomCode: string;
  actorId: string;
  cardIds: string[];
}): Promise<void> {
  const { roomCode, actorId, cardIds } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  const handRef = doc(db, 'rooms', roomCode, 'hands', actorId);

  try {
    await runTransaction(db, async (tx) => {
      const [roomSnap, handSnap] = await Promise.all([
        tx.get(roomRef),
        tx.get(handRef),
      ]);
      if (!roomSnap.exists()) {
        throw new Error('Room no longer exists.');
      }
      const room = roomSnap.data() as FirestoreRoomDoc;

      if (room.phase !== 'ACE_OF_SPADES_START' && room.phase !== 'PLAYING') {
        throw new Error('No card can be played right now.');
      }
      if (
        room.currentTurnPlayerId !== actorId ||
        !room.trickParticipantIds.includes(actorId)
      ) {
        throw new Error('It is not your turn.');
      }

      const storedCards = handSnap.exists()
        ? ((handSnap.data() as FirestoreHandDoc).cards ?? [])
        : [];
      const pendingCards = room.pendingPickups?.[actorId] ?? [];
      const mergedHand =
        pendingCards.length > 0
          ? sortHand([...storedCards, ...pendingCards], 'suit')
          : [...storedCards];

      const isOpeningAce = room.phase === 'ACE_OF_SPADES_START';
      const validation = validatePlayCards(
        mergedHand,
        cardIds,
        true,
        isOpeningAce,
        room.currentTrick,
        room.roundNumber
      );
      if (!validation.valid) {
        throw new Error(validation.error ?? 'Invalid card play.');
      }

      const nextHand = [...mergedHand];
      const playedCards: Card[] = [];
      for (const id of cardIds) {
        const idx = nextHand.findIndex((c) => c.id === id);
        if (idx === -1) {
          throw new Error('Card not found in hand.');
        }
        const [card] = nextHand.splice(idx, 1);
        playedCards.push(card);
      }

      const actor = room.players.find((p) => p.id === actorId);
      if (!actor) {
        throw new Error('Player is not seated in this room.');
      }

      const wasTrickEmpty = room.currentTrick.length === 0;
      let isVoidPlay = false;
      const nextSuitLeadCounts = { ...room.suitLeadCounts };
      const nextVoidSuitsByPlayer = { ...room.voidSuitsByPlayer };

      if (wasTrickEmpty) {
        const leadSuit = playedCards[0].suit;
        nextSuitLeadCounts[leadSuit] = (nextSuitLeadCounts[leadSuit] ?? 0) + 1;
      } else {
        const leadSuit = room.currentTrick[0].card.suit;
        if (playedCards.some((c) => c.suit !== leadSuit)) {
          isVoidPlay = true;
          const existingVoids = nextVoidSuitsByPlayer[actorId] ?? [];
          if (!existingVoids.includes(leadSuit)) {
            nextVoidSuitsByPlayer[actorId] = [...existingVoids, leadSuit];
          }
        }
      }

      const nextTrick: TrickPlay[] = [
        ...room.currentTrick,
        ...playedCards.map((card) => ({
          playerId: actorId,
          seatIndex: actor.seatIndex,
          card,
        })),
      ];

      const nextPendingPickups = { ...room.pendingPickups };
      if (pendingCards.length > 0) {
        delete nextPendingPickups[actorId];
      }

      const nextPlayers = room.players.map((p) => {
        if (p.id === actorId) {
          return {
            ...p,
            cardCount: nextHand.length,
            hasAceOfSpadesHidden: isOpeningAce ? true : p.hasAceOfSpadesHidden,
          };
        }
        return p;
      });

      const isFirstRoundAceTrick =
        room.roundNumber === 1 && nextTrick[0]?.card.id === ACE_OF_SPADES_ID;
      const playedPlayerCount = new Set(nextTrick.map((p) => p.playerId)).size;
      const trickComplete =
        (!isFirstRoundAceTrick && isVoidPlay) ||
        playedPlayerCount === room.trickParticipantIds.length;

      tx.set(handRef, {
        playerId: actorId,
        cards: nextHand,
        updatedAt: serverTimestamp(),
      });

      if (trickComplete) {
        const namesById: Record<string, string> = {};
        nextPlayers.forEach((p) => {
          namesById[p.id] = p.name;
        });
        const resolution = resolveTrick(nextTrick, room.roundNumber, namesById);

        tx.update(roomRef, {
          phase: 'TRICK_RESOLVED' satisfies GamePhase,
          players: nextPlayers,
          currentTrick: nextTrick,
          lastResolution: resolution,
          startingPlayerId: isOpeningAce ? actorId : room.startingPlayerId,
          trickLeaderSeatIndex: isOpeningAce
            ? actor.seatIndex
            : room.trickLeaderSeatIndex,
          currentTurnPlayerId: null,
          currentTurnSeatIndex: null,
          suitLeadCounts: nextSuitLeadCounts,
          voidSuitsByPlayer: nextVoidSuitsByPlayer,
          pendingPickups: nextPendingPickups,
          resolutionDueAt: Date.now() + 1900,
          stateVersion: room.stateVersion + 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        const nextSeat = findNextParticipantSeat(
          nextPlayers,
          room.trickParticipantIds,
          nextTrick,
          actor.seatIndex
        );
        const nextPlayer =
          nextSeat !== null
            ? nextPlayers.find((p) => p.seatIndex === nextSeat) ?? null
            : null;

        tx.update(roomRef, {
          phase: 'PLAYING' satisfies GamePhase,
          players: nextPlayers,
          currentTrick: nextTrick,
          startingPlayerId: isOpeningAce ? actorId : room.startingPlayerId,
          trickLeaderSeatIndex: isOpeningAce
            ? actor.seatIndex
            : room.trickLeaderSeatIndex,
          currentTurnPlayerId: nextPlayer ? nextPlayer.id : null,
          currentTurnSeatIndex: nextPlayer ? nextPlayer.seatIndex : null,
          suitLeadCounts: nextSuitLeadCounts,
          voidSuitsByPlayer: nextVoidSuitsByPlayer,
          pendingPickups: nextPendingPickups,
          resolutionDueAt: null,
          stateVersion: room.stateVersion + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function playBotTurnIfNeeded(params: {
  room: FirestoreRoomDoc;
}): Promise<void> {
  const { room } = params;
  if (
    (room.phase !== 'ACE_OF_SPADES_START' && room.phase !== 'PLAYING') ||
    !room.currentTurnPlayerId ||
    !isBotPlayerId(room.currentTurnPlayerId)
  ) {
    return;
  }

  const botId = room.currentTurnPlayerId;
  const handSnap = await getDoc(doc(db, 'rooms', room.roomCode, 'hands', botId));
  const storedCards = handSnap.exists()
    ? ((handSnap.data() as FirestoreHandDoc).cards ?? [])
    : [];
  const pendingCards = room.pendingPickups?.[botId] ?? [];
  const botHand =
    pendingCards.length > 0
      ? sortHand([...storedCards, ...pendingCards], 'suit')
      : [...storedCards];

  if (botHand.length === 0) return;

  const botSeat =
    room.players.find((p) => p.id === botId)?.seatIndex ?? room.currentTurnSeatIndex ?? 0;
  const nextSeat = findNextActiveSeat(room.players, botSeat);
  const nextPlayer =
    nextSeat !== null ? room.players.find((p) => p.seatIndex === nextSeat) : undefined;
  const nextVoidSuits = nextPlayer
    ? room.voidSuitsByPlayer?.[nextPlayer.id] ?? []
    : [];

  const chosen = chooseBotCards(
    botHand,
    room.phase === 'ACE_OF_SPADES_START',
    room.currentTrick,
    {
      suitLeadCounts: room.suitLeadCounts,
      nextPlayerVoidSuits: nextVoidSuits,
    },
    room.roundNumber
  );

  await playCardsInFirestore({
    roomCode: room.roomCode,
    actorId: botId,
    cardIds: chosen.map((c) => c.id),
  });
}

// ---------------------------------------------------------------------------
// Trick Resolution Finalizer (Idempotent via phase === 'TRICK_RESOLVED' guard)
// ---------------------------------------------------------------------------
export async function finalizeResolvedTrickInFirestore(params: {
  roomCode: string;
}): Promise<void> {
  const { roomCode } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.phase !== 'TRICK_RESOLVED' || !room.lastResolution) return;

      const resolution = room.lastResolution;
      const trickCards = room.currentTrick.map((t) => t.card);
      const nextPendingPickups = { ...room.pendingPickups };
      let nextDiscardedCount = room.discardedCardCount;
      let nextPlayers = room.players.map((p) => ({ ...p }));

      if (resolution.outcome === 'PICKUP') {
        const existingPending = nextPendingPickups[resolution.takerId] ?? [];
        nextPendingPickups[resolution.takerId] = [
          ...existingPending,
          ...trickCards,
        ];
        nextPlayers = nextPlayers.map((p) =>
          p.id === resolution.takerId
            ? {
                ...p,
                cardCount: p.cardCount + trickCards.length,
                pickupsCount: p.pickupsCount + trickCards.length,
              }
            : p
        );
      } else {
        nextDiscardedCount += trickCards.length;
      }

      const taker = nextPlayers.find((p) => p.id === resolution.takerId);

      // Final 2-player rule: if taker has 0 cards in a cleared trick while 2 players remain,
      // taker must blindly pick 1 hidden card from the other player.
      if (
        room.trickParticipantIds.length === 2 &&
        resolution.outcome === 'CLEARED' &&
        taker &&
        taker.cardCount === 0
      ) {
        const otherId = room.trickParticipantIds.find((id) => id !== taker.id);
        const otherPlayer = nextPlayers.find((p) => p.id === otherId);

        if (otherPlayer && otherPlayer.cardCount > 0) {
          tx.update(roomRef, {
            phase: 'BLIND_PICK' satisfies GamePhase,
            players: nextPlayers,
            discardedCardCount: nextDiscardedCount,
            currentTrick: [],
            currentTurnPlayerId: taker.id,
            currentTurnSeatIndex: taker.seatIndex,
            blindPick: {
              pickerId: taker.id,
              pickerName: taker.name,
              targetId: otherPlayer.id,
              targetName: otherPlayer.name,
              targetCardCount: otherPlayer.cardCount,
              selectedIndex: null,
            },
            pendingPickups: nextPendingPickups,
            resolutionDueAt: null,
            stateVersion: room.stateVersion + 1,
            updatedAt: serverTimestamp(),
          });
          return;
        }
      }

      // Mark players who emptied their hands in play order
      let nextFinishOrder = room.nextFinishOrder;
      for (const play of room.currentTrick) {
        const pIdx = nextPlayers.findIndex((p) => p.id === play.playerId);
        if (pIdx !== -1 && !nextPlayers[pIdx].finished && nextPlayers[pIdx].cardCount === 0) {
          nextPlayers[pIdx] = {
            ...nextPlayers[pIdx],
            finished: true,
            finishPosition: nextFinishOrder++,
          };
        }
      }

      const activePlayers = nextPlayers.filter((p) => !p.finished && p.cardCount > 0);
      if (activePlayers.length <= 1) {
        tx.update(roomRef, {
          phase: 'GAME_OVER' satisfies GamePhase,
          players: nextPlayers,
          discardedCardCount: nextDiscardedCount,
          currentTrick: [],
          currentTurnPlayerId: null,
          currentTurnSeatIndex: null,
          nextFinishOrder,
          pendingPickups: nextPendingPickups,
          resolutionDueAt: null,
          stateVersion: room.stateVersion + 1,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      let nextLeaderSeat: number | null = null;
      const updatedTaker = nextPlayers.find((p) => p.id === resolution.takerId);
      if (updatedTaker && !updatedTaker.finished && updatedTaker.cardCount > 0) {
        nextLeaderSeat = updatedTaker.seatIndex;
      } else {
        nextLeaderSeat = findNextActiveSeat(
          nextPlayers,
          updatedTaker ? updatedTaker.seatIndex : resolution.takerSeatIndex
        );
      }

      const nextLeader =
        nextLeaderSeat !== null
          ? nextPlayers.find((p) => p.seatIndex === nextLeaderSeat) ?? activePlayers[0]
          : activePlayers[0];

      tx.update(roomRef, {
        phase: 'PLAYING' satisfies GamePhase,
        players: nextPlayers,
        discardedCardCount: nextDiscardedCount,
        currentTrick: [],
        roundNumber: room.roundNumber + 1,
        nextFinishOrder,
        trickLeaderSeatIndex: nextLeader.seatIndex,
        currentTurnPlayerId: nextLeader.id,
        currentTurnSeatIndex: nextLeader.seatIndex,
        trickParticipantIds: activePlayers.map((p) => p.id),
        pendingPickups: nextPendingPickups,
        resolutionDueAt: null,
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    // Contention between multiple clients finishing the same round is harmless
    if (isPermissionDeniedError(error)) {
      console.warn('Skipped trick finalization:', error);
    }
  }
}

// ---------------------------------------------------------------------------
// Pending Pickup Hand Absorption (Zero cross-user hand peeking)
// ---------------------------------------------------------------------------
export async function absorbPendingPickupsInFirestore(params: {
  roomCode: string;
  targetId: string;
}): Promise<void> {
  const { roomCode, targetId } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  const handRef = doc(db, 'rooms', roomCode, 'hands', targetId);
  try {
    await runTransaction(db, async (tx) => {
      const [roomSnap, handSnap] = await Promise.all([
        tx.get(roomRef),
        tx.get(handRef),
      ]);
      if (!roomSnap.exists()) return;
      const room = roomSnap.data() as FirestoreRoomDoc;
      const pending = room.pendingPickups?.[targetId];
      if (!pending || pending.length === 0) return;

      const existingCards = handSnap.exists()
        ? ((handSnap.data() as FirestoreHandDoc).cards ?? [])
        : [];
      const existingIds = new Set(existingCards.map((c) => c.id));
      const newOnes = pending.filter((c) => !existingIds.has(c.id));
      const nextCards = sortHand([...existingCards, ...newOnes], 'suit');

      const nextPending = { ...room.pendingPickups };
      delete nextPending[targetId];

      const nextPlayers = room.players.map((p) =>
        p.id === targetId ? { ...p, cardCount: nextCards.length } : p
      );

      tx.set(handRef, {
        playerId: targetId,
        cards: nextCards,
        updatedAt: serverTimestamp(),
      });
      tx.update(roomRef, {
        pendingPickups: nextPending,
        players: nextPlayers,
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      console.warn('Could not absorb pending pickup yet:', error);
    }
  }
}

// ---------------------------------------------------------------------------
// Privacy-Preserving 2-Player Blind Pick
// ---------------------------------------------------------------------------
export async function selectBlindPickIndexInFirestore(params: {
  roomCode: string;
  pickerId: string;
  cardIndex: number;
}): Promise<void> {
  const { roomCode, pickerId, cardIndex } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.phase !== 'BLIND_PICK' || !room.blindPick) return;
      if (room.blindPick.pickerId !== pickerId) {
        throw new Error('Only the designated player can pick a hidden card.');
      }
      if (room.blindPick.selectedIndex !== null && room.blindPick.selectedIndex !== undefined) {
        return;
      }

      const safeIdx = Math.max(
        0,
        Math.min(room.blindPick.targetCardCount - 1, Math.floor(cardIndex))
      );

      tx.update(roomRef, {
        blindPick: {
          ...room.blindPick,
          selectedIndex: safeIdx,
        },
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

export async function completeBlindPickInFirestore(params: {
  roomCode: string;
  cardIndexOverride?: number;
}): Promise<void> {
  const { roomCode, cardIndexOverride } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.phase !== 'BLIND_PICK' || !room.blindPick) return;

      const { pickerId, targetId, selectedIndex } = room.blindPick;
      const chosenIdx =
        cardIndexOverride !== undefined
          ? cardIndexOverride
          : selectedIndex !== null && selectedIndex !== undefined
            ? selectedIndex
            : null;
      if (chosenIdx === null) return;

      const targetHandRef = doc(db, 'rooms', roomCode, 'hands', targetId);
      const targetHandSnap = await tx.get(targetHandRef);
      const storedTargetCards = targetHandSnap.exists()
        ? ((targetHandSnap.data() as FirestoreHandDoc).cards ?? [])
        : [];
      const targetPending = room.pendingPickups?.[targetId] ?? [];
      const targetHand =
        targetPending.length > 0
          ? sortHand([...storedTargetCards, ...targetPending], 'suit')
          : [...storedTargetCards];

      if (targetHand.length === 0) return;

      const safeIdx = Math.max(0, Math.min(targetHand.length - 1, chosenIdx));
      const [pickedCard] = targetHand.splice(safeIdx, 1);

      const nextPendingPickups = { ...room.pendingPickups };
      delete nextPendingPickups[targetId];
      nextPendingPickups[pickerId] = [
        ...(nextPendingPickups[pickerId] ?? []),
        pickedCard,
      ];

      const nextPlayers = room.players.map((p) => {
        if (p.id === targetId) {
          return { ...p, cardCount: targetHand.length };
        }
        if (p.id === pickerId) {
          return { ...p, cardCount: p.cardCount + 1, pickupsCount: p.pickupsCount + 1 };
        }
        return p;
      });

      const targetPlayer = nextPlayers.find((p) => p.id === targetId);
      const pickerPlayer = nextPlayers.find((p) => p.id === pickerId);

      tx.set(targetHandRef, {
        playerId: targetId,
        cards: targetHand,
        updatedAt: serverTimestamp(),
      });

      if (targetPlayer && targetPlayer.cardCount === 0) {
        const finalPlayers = nextPlayers.map((p) =>
          p.id === targetId
            ? { ...p, finished: true, finishPosition: room.nextFinishOrder }
            : p
        );
        tx.update(roomRef, {
          phase: 'GAME_OVER' satisfies GamePhase,
          players: finalPlayers,
          blindPick: null,
          currentTrick: [],
          currentTurnPlayerId: null,
          currentTurnSeatIndex: null,
          pendingPickups: nextPendingPickups,
          stateVersion: room.stateVersion + 1,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const activePlayers = nextPlayers.filter((p) => !p.finished && p.cardCount > 0);
      tx.update(roomRef, {
        phase: 'PLAYING' satisfies GamePhase,
        players: nextPlayers,
        blindPick: null,
        currentTrick: [],
        roundNumber: room.roundNumber + 1,
        trickLeaderSeatIndex: pickerPlayer?.seatIndex ?? 0,
        currentTurnPlayerId: pickerId,
        currentTurnSeatIndex: pickerPlayer?.seatIndex ?? 0,
        trickParticipantIds: activePlayers.map((p) => p.id),
        pendingPickups: nextPendingPickups,
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}

// ---------------------------------------------------------------------------
// Replace Disconnected Human With Bot (Two-Step Private Hand Transfer)
// ---------------------------------------------------------------------------
export async function replaceDisconnectedWithBotInFirestore(params: {
  uid: string;
  roomCode: string;
  targetPlayerId: string;
}): Promise<void> {
  const { uid, roomCode, targetPlayerId } = params;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    // Step 1: Authorize host read of disconnected player's hand via replacedHandFromId
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.hostId !== uid) return;
      const target = room.players.find(
        (p) => p.id === targetPlayerId && !p.isBot && !p.connected
      );
      if (!target) return;
      tx.update(roomRef, {
        replacedHandFromId: targetPlayerId,
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });

    // Step 2: Copy disconnected hand to fresh bot_* doc and swap seat atomically
    const oldHandSnap = await getDoc(
      doc(db, 'rooms', roomCode, 'hands', targetPlayerId)
    );
    const oldCards = oldHandSnap.exists()
      ? ((oldHandSnap.data() as FirestoreHandDoc).cards ?? [])
      : [];

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.hostId !== uid) return;
      const target = room.players.find(
        (p) => p.id === targetPlayerId && !p.isBot && !p.connected
      );
      if (!target) return;

      const botId = makeBotId();
      const pendingOld = room.pendingPickups?.[targetPlayerId] ?? [];
      const transferredCards = sortHand([...oldCards, ...pendingOld], 'suit');

      const nextPending = { ...room.pendingPickups };
      delete nextPending[targetPlayerId];

      const nextPlayers = room.players.map((p) =>
        p.id === targetPlayerId
          ? {
              ...p,
              id: botId,
              isBot: true,
              connected: true,
              cardCount: transferredCards.length,
            }
          : p
      );

      const nextPlayerIds = room.playerIds.map((id) =>
        id === targetPlayerId ? botId : id
      );
      const nextParticipants = room.trickParticipantIds.map((id) =>
        id === targetPlayerId ? botId : id
      );
      const nextBlindPick = room.blindPick
        ? {
            ...room.blindPick,
            pickerId:
              room.blindPick.pickerId === targetPlayerId
                ? botId
                : room.blindPick.pickerId,
            targetId:
              room.blindPick.targetId === targetPlayerId
                ? botId
                : room.blindPick.targetId,
          }
        : null;

      tx.set(doc(db, 'rooms', roomCode, 'hands', botId), {
        playerId: botId,
        cards: transferredCards,
        updatedAt: serverTimestamp(),
      });

      tx.update(roomRef, {
        players: nextPlayers,
        playerIds: nextPlayerIds,
        trickParticipantIds: nextParticipants,
        currentTurnPlayerId:
          room.currentTurnPlayerId === targetPlayerId
            ? botId
            : room.currentTurnPlayerId,
        startingPlayerId:
          room.startingPlayerId === targetPlayerId
            ? botId
            : room.startingPlayerId,
        blindPick: nextBlindPick,
        pendingPickups: nextPending,
        replacedHandFromId: null,
        stateVersion: room.stateVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    wrapFriendlyError(error, OperationType.UPDATE, `rooms/${roomCode}`);
  }
}
