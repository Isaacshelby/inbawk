import {
  Card,
  PlayerRanking,
  Rank,
  Suit,
  TrickPlay,
  TrickResolution,
} from './types';

export const SUITS: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

export const RANKS: Rank[] = [
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
  'A',
];

export const SUIT_LABELS: Record<Suit, string> = {
  spades: 'Spades',
  hearts: 'Hearts',
  diamonds: 'Diamonds',
  clubs: 'Clubs',
};

export const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

export const ACE_OF_SPADES_ID = 'spades-A';

export function rankValue(rank: Rank): number {
  switch (rank) {
    case '2':
      return 2;
    case '3':
      return 3;
    case '4':
      return 4;
    case '5':
      return 5;
    case '6':
      return 6;
    case '7':
      return 7;
    case '8':
      return 8;
    case '9':
      return 9;
    case '10':
      return 10;
    case 'J':
      return 11;
    case 'Q':
      return 12;
    case 'K':
      return 13;
    case 'A':
      return 14;
  }
}

export function createStandardDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
      });
    }
  }
  return deck;
}

export function shuffleCards(cards: Card[]): Card[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sortHand(hand: Card[], mode: 'suit' | 'rank' = 'suit'): Card[] {
  const suitOrder: Record<Suit, number> = {
    spades: 0,
    hearts: 1,
    clubs: 2,
    diamonds: 3,
  };
  return [...hand].sort((a, b) => {
    if (mode === 'rank') {
      const rDiff = rankValue(b.rank) - rankValue(a.rank);
      if (rDiff !== 0) return rDiff;
      return suitOrder[a.suit] - suitOrder[b.suit];
    }
    if (a.suit !== b.suit) {
      return suitOrder[a.suit] - suitOrder[b.suit];
    }
    return rankValue(b.rank) - rankValue(a.rank);
  });
}

export interface DealResult {
  hands: Card[][];
  asideCards: Card[];
  cardsPerPlayer: number;
  aceOfSpadesSeatIndex: number;
}

/**
 * Deals a standard 52-card deck equally among 3 to 8 players.
 * Remaining cards are kept aside unused.
 * Guarantees Ace of Spades is always dealt to one of the players.
 */
export function dealDeckEqually(playerCount: number): DealResult {
  if (playerCount < 3 || playerCount > 8) {
    throw new Error('Player count must be between 3 and 8.');
  }

  const deck = shuffleCards(createStandardDeck());
  const cardsPerPlayer = Math.floor(deck.length / playerCount);
  const dealtTotal = cardsPerPlayer * playerCount;

  const aceIndex = deck.findIndex((c) => c.id === ACE_OF_SPADES_ID);
  if (aceIndex >= dealtTotal) {
    const swapIdx = Math.floor(Math.random() * dealtTotal);
    [deck[aceIndex], deck[swapIdx]] = [deck[swapIdx], deck[aceIndex]];
  }

  const hands: Card[][] = [];
  let aceOfSpadesSeatIndex = 0;

  for (let p = 0; p < playerCount; p++) {
    const slice = deck.slice(p * cardsPerPlayer, (p + 1) * cardsPerPlayer);
    const sorted = sortHand(slice, 'suit');
    if (sorted.some((c) => c.id === ACE_OF_SPADES_ID)) {
      aceOfSpadesSeatIndex = p;
    }
    hands.push(sorted);
  }

  const asideCards = deck.slice(dealtTotal);

  return {
    hands,
    asideCards,
    cardsPerPlayer,
    aceOfSpadesSeatIndex,
  };
}

/**
 * Computes legal card IDs for a player's turn:
 * - Opening play: ONLY Ace of Spades is legal for the player who holds it.
 * - Leading: any card in hand.
 * - Following: must match leadSuit if holding any card of leadSuit; otherwise VOID -> any card in hand.
 */
export function getLegalCardIds(
  hand: Card[],
  isPlayersTurn: boolean,
  isOpeningAceOfSpades: boolean,
  currentTrick: TrickPlay[]
): string[] {
  if (!isPlayersTurn || hand.length === 0) {
    return [];
  }

  if (isOpeningAceOfSpades) {
    const ace = hand.find((c) => c.id === ACE_OF_SPADES_ID);
    return ace ? [ace.id] : [];
  }

  if (currentTrick.length === 0) {
    return hand.map((c) => c.id);
  }

  const leadSuit = currentTrick[0].card.suit;
  const matchingSuitCards = hand.filter((c) => c.suit === leadSuit);

  if (matchingSuitCards.length > 0) {
    return matchingSuitCards.map((c) => c.id);
  }

  return hand.map((c) => c.id);
}

/**
 * Checks whether `cards` form a valid consecutive same-suit run of 3+ cards
 * (Ace-high ordering: A > K > Q > J > 10 > ... > 2; no pairs or three-of-a-kind).
 */
export function isValidRunSet(cards: Card[]): boolean {
  if (cards.length < 3) {
    return false;
  }
  const suit = cards[0].suit;
  if (!cards.every((c) => c.suit === suit)) {
    return false;
  }
  const values = cards.map((c) => rankValue(c.rank)).sort((a, b) => b - a);
  for (let i = 1; i < values.length; i++) {
    if (values[i - 1] - values[i] !== 1) {
      return false;
    }
  }
  return true;
}

/**
 * Returns maximal consecutive runs of 3+ cards of the same suit ("sets", e.g. A-K-Q-J)
 * in `hand` whenever the player is VOID in the current trick's lead suit (Round 2+ only).
 * Each returned run is sorted highest-rank first. Three-of-a-kind / four-of-a-kind are excluded.
 */
export function getVoidSets(
  hand: Card[],
  currentTrick: TrickPlay[],
  roundNumber = 2
): Card[][] {
  if (roundNumber <= 1 || currentTrick.length === 0 || hand.length < 3) {
    return [];
  }
  const leadSuit = currentTrick[0].card.suit;
  if (hand.some((c) => c.suit === leadSuit)) {
    return [];
  }

  const bySuit = new Map<Suit, Card[]>();
  for (const card of hand) {
    const bucket = bySuit.get(card.suit) ?? [];
    bucket.push(card);
    bySuit.set(card.suit, bucket);
  }

  const suitOrder: Record<Suit, number> = {
    spades: 0,
    hearts: 1,
    clubs: 2,
    diamonds: 3,
  };

  const runs: Card[][] = [];
  for (const cards of bySuit.values()) {
    if (cards.length < 3) continue;
    const sorted = [...cards].sort((a, b) => rankValue(b.rank) - rankValue(a.rank));

    let currentRun: Card[] = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const prevVal = rankValue(currentRun[currentRun.length - 1].rank);
      const currVal = rankValue(sorted[i].rank);
      if (prevVal - currVal === 1) {
        currentRun.push(sorted[i]);
      } else if (prevVal !== currVal) {
        if (currentRun.length >= 3) {
          runs.push(currentRun);
        }
        currentRun = [sorted[i]];
      }
    }
    if (currentRun.length >= 3) {
      runs.push(currentRun);
    }
  }

  runs.sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    const highDiff = rankValue(b[0].rank) - rankValue(a[0].rank);
    if (highDiff !== 0) return highDiff;
    return suitOrder[a[0].suit] - suitOrder[b[0].suit];
  });
  return runs;
}

/**
 * Validates either a single legal card play or a 3+ consecutive same-suit set when void (Round 2+ only).
 */
export function validatePlayCards(
  hand: Card[],
  cardIds: string[],
  isPlayersTurn: boolean,
  isOpeningAceOfSpades: boolean,
  currentTrick: TrickPlay[],
  roundNumber = 2
): { valid: boolean; error?: string } {
  if (!isPlayersTurn || hand.length === 0) {
    return { valid: false, error: 'It is not your turn.' };
  }

  if (cardIds.length === 0) {
    return { valid: false, error: 'Select at least one card to play.' };
  }

  const uniqueIds = new Set(cardIds);
  if (uniqueIds.size !== cardIds.length) {
    return { valid: false, error: 'Duplicate cards cannot be played.' };
  }

  if (cardIds.length === 1) {
    const legalIds = getLegalCardIds(hand, isPlayersTurn, isOpeningAceOfSpades, currentTrick);
    if (!legalIds.includes(cardIds[0])) {
      if (isOpeningAceOfSpades) {
        return { valid: false, error: 'You must play the Ace of Spades (♠A) to start the game.' };
      }
      return { valid: false, error: 'You must follow the lead suit if you hold one.' };
    }
    return { valid: true };
  }

  if (isOpeningAceOfSpades || roundNumber <= 1) {
    return { valid: false, error: 'Sets cannot be played on the first round.' };
  }

  if (currentTrick.length === 0) {
    return { valid: false, error: 'Sets can only be given when void in the lead suit.' };
  }

  const leadSuit = currentTrick[0].card.suit;
  if (hand.some((c) => c.suit === leadSuit)) {
    return { valid: false, error: 'You must follow the lead suit if you hold one.' };
  }

  if (cardIds.length < 3) {
    return { valid: false, error: 'A set must contain 3 or more consecutive cards of the same suit.' };
  }

  const selectedCards: Card[] = [];
  for (const id of cardIds) {
    const found = hand.find((c) => c.id === id);
    if (!found) {
      return { valid: false, error: 'Card not found in hand.' };
    }
    selectedCards.push(found);
  }

  const firstSuit = selectedCards[0].suit;
  if (!selectedCards.every((c) => c.suit === firstSuit)) {
    return {
      valid: false,
      error: 'All cards in a set must be the same suit (e.g. A, K, Q, J of one suit).',
    };
  }

  if (!isValidRunSet(selectedCards)) {
    return {
      valid: false,
      error: 'A set must be consecutive cards of the same suit (e.g. A, K, Q, J).',
    };
  }

  return { valid: true };
}

/**
 * Resolves a trick according to the exact rules:
 * - Identify the player who played the highest-ranked card of the lead suit.
 * - On Round 1 (opened with Ace of Spades), void players may play any card without
 *   causing a pickup: the trick always resolves as 'CLEARED' and the ♠A player leads next.
 * - From Round 2 onward, if a void player played an off-suit card (`play.card.suit !== leadSuit`),
 *   outcome is 'PICKUP': the highest lead-suit player must take ALL played cards
 *   into their hand and lead the next round.
 * - If everyone followed the lead suit, outcome is 'CLEARED': all played cards
 *   are cleared/discarded out of play, and the highest lead-suit player leads next.
 */
export function resolveTrick(
  trick: TrickPlay[],
  roundNumber: number,
  playerNamesById: Record<string, string>
): TrickResolution {
  if (trick.length === 0) {
    throw new Error('Cannot resolve an empty trick.');
  }

  const leadSuit = trick[0].card.suit;
  const leadSuitPlays = trick.filter((p) => p.card.suit === leadSuit);
  const isFirstRoundAceTrick =
    roundNumber === 1 && trick[0].card.id === ACE_OF_SPADES_ID;
  const offSuitPlay = isFirstRoundAceTrick
    ? null
    : (trick.find((p) => p.card.suit !== leadSuit) ?? null);

  let highestLeadPlay = leadSuitPlays[0];
  for (const play of leadSuitPlays) {
    if (rankValue(play.card.rank) > rankValue(highestLeadPlay.card.rank)) {
      highestLeadPlay = play;
    }
  }

  const outcome = offSuitPlay ? 'PICKUP' : 'CLEARED';

  return {
    roundNumber,
    outcome,
    takerId: highestLeadPlay.playerId,
    takerName: playerNamesById[highestLeadPlay.playerId] ?? 'Player',
    takerSeatIndex: highestLeadPlay.seatIndex,
    triggerPlayerId: offSuitPlay ? offSuitPlay.playerId : null,
    triggerPlayerName: offSuitPlay
      ? (playerNamesById[offSuitPlay.playerId] ?? 'Player')
      : null,
    triggerCard: offSuitPlay ? offSuitPlay.card : null,
    highestLeadRank: highestLeadPlay.card.rank,
    cardCount: trick.length,
    plays: [...trick],
  };
}

/**
 * Ranks players by finish order (1st player to empty their hand = Rank #1),
 * with the final remaining player ranked last.
 */
export function computeRankings(
  players: Array<{
    id: string;
    name: string;
    avatarId: number;
    isBot: boolean;
    hand: Card[];
    pickupsCount: number;
    finishPosition: number | null;
  }>
): PlayerRanking[] {
  const sorted = [...players].sort((a, b) => {
    const aFinished = a.finishPosition !== null;
    const bFinished = b.finishPosition !== null;
    if (aFinished && bFinished) {
      return (a.finishPosition as number) - (b.finishPosition as number);
    }
    if (aFinished) return -1;
    if (bFinished) return 1;
    if (a.hand.length !== b.hand.length) {
      return a.hand.length - b.hand.length;
    }
    return a.pickupsCount - b.pickupsCount;
  });

  return sorted.map((player, index) => ({
    playerId: player.id,
    name: player.name,
    avatarId: player.avatarId,
    isBot: player.isBot,
    cardsRemaining: player.hand.length,
    pickupsCount: player.pickupsCount,
    finishPosition: player.finishPosition,
    rank: index + 1,
  }));
}

export interface BotPlayContext {
  suitLeadCounts: Record<Suit, number>;
  nextPlayerVoidSuits: Suit[];
}

/**
 * Selects a legal card for a bot following the exact table rules and strategy:
 * 1. Opening Ace of Spades: must play A♠.
 * 2. Leading a trick (currentTrick.length === 0):
 *    - Remember any suits the next player is known to be VOID in and do NOT play those suits
 *      (unless forced because all remaining cards are in void suits).
 *    - If leading a suit for the first time (suitLeadCounts[suit] === 0), play the highest card in that suit.
 *    - If leading a suit for the second+ time (suitLeadCounts[suit] >= 1), play the lowest card in that suit.
 * 3. Following a lead suit:
 *    - When the suit is played for the first time (suitLeadCounts[leadSuit] <= 1), play the highest card in that suit.
 *    - When the suit is played for the second+ time (suitLeadCounts[leadSuit] >= 2), play a card in that suit
 *      strictly lower than the player before (previous play in currentTrick); if none is lower, play the lowest card in that suit.
 * 4. Void in lead suit:
 *    - Play the highest-ranked card owned in hand.
 */
export function chooseBotCard(
  hand: Card[],
  isOpeningAceOfSpades: boolean,
  currentTrick: TrickPlay[],
  context: BotPlayContext = {
    suitLeadCounts: { spades: 0, hearts: 0, diamonds: 0, clubs: 0 },
    nextPlayerVoidSuits: [],
  }
): Card {
  const legalIds = getLegalCardIds(hand, true, isOpeningAceOfSpades, currentTrick);
  const legalCards = hand.filter((c) => legalIds.includes(c.id));

  if (legalCards.length === 0) {
    throw new Error('Bot has no legal cards to play.');
  }

  if (legalCards.length === 1) {
    return legalCards[0];
  }

  const voidSet = new Set<Suit>(context.nextPlayerVoidSuits);

  // Case A: Bot is leading the round
  if (currentTrick.length === 0) {
    const safeCards = legalCards.filter((c) => !voidSet.has(c.suit));
    const candidatePool = safeCards.length > 0 ? safeCards : legalCards;

    const freshSuitCards = candidatePool.filter(
      (c) => (context.suitLeadCounts[c.suit] ?? 0) === 0
    );
    if (freshSuitCards.length > 0) {
      return [...freshSuitCards].sort(
        (a, b) => rankValue(b.rank) - rankValue(a.rank)
      )[0];
    }

    return [...candidatePool].sort(
      (a, b) => rankValue(a.rank) - rankValue(b.rank)
    )[0];
  }

  const leadSuit = currentTrick[0].card.suit;
  const followingLeadSuit = hand.some((c) => c.suit === leadSuit);

  // Case B: Bot is VOID in leadSuit -> play the highest-ranked card owned
  if (!followingLeadSuit) {
    return [...legalCards].sort(
      (a, b) => rankValue(b.rank) - rankValue(a.rank)
    )[0];
  }

  // Case C: Bot has cards in leadSuit
  const timesLeadSuitPlayed = context.suitLeadCounts[leadSuit] ?? 1;

  // 1st time this suit is played -> play highest card in the suit
  if (timesLeadSuitPlayed <= 1) {
    return [...legalCards].sort(
      (a, b) => rankValue(b.rank) - rankValue(a.rank)
    )[0];
  }

  // 2nd+ time this suit is played -> play lower than the player before
  const previousPlay = currentTrick[currentTrick.length - 1];
  const prevRankVal = rankValue(previousPlay.card.rank);

  const lowerThanPrev = legalCards
    .filter((c) => rankValue(c.rank) < prevRankVal)
    .sort((a, b) => rankValue(b.rank) - rankValue(a.rank));

  if (lowerThanPrev.length > 0) {
    return lowerThanPrev[0];
  }

  return [...legalCards].sort(
    (a, b) => rankValue(a.rank) - rankValue(b.rank)
  )[0];
}

/**
 * Selects 1 card (or a 3+ consecutive same-suit set when void from Round 2+) for a bot turn.
 */
export function chooseBotCards(
  hand: Card[],
  isOpeningAceOfSpades: boolean,
  currentTrick: TrickPlay[],
  context: BotPlayContext = {
    suitLeadCounts: { spades: 0, hearts: 0, diamonds: 0, clubs: 0 },
    nextPlayerVoidSuits: [],
  },
  roundNumber = 2
): Card[] {
  if (!isOpeningAceOfSpades && roundNumber > 1 && currentTrick.length > 0) {
    const voidSets = getVoidSets(hand, currentTrick, roundNumber);
    if (voidSets.length > 0) {
      return voidSets[0];
    }
  }
  return [chooseBotCard(hand, isOpeningAceOfSpades, currentTrick, context)];
}

export function generateSixDigitRoomCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Extracts a normalized room code from raw input, invite text, or full invite URLs.
 */
export function extractRoomCode(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  try {
    if (
      trimmed.includes('://') ||
      trimmed.includes('room=') ||
      trimmed.includes('code=') ||
      trimmed.includes('/room/')
    ) {
      const urlLike = trimmed.includes('://')
        ? trimmed
        : `https://inbawk.local/${trimmed.replace(/^\/+/, '')}`;
      const parsed = new URL(urlLike);
      const fromQuery =
        parsed.searchParams.get('room') || parsed.searchParams.get('code');
      if (fromQuery) {
        return fromQuery.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
      }
      const pathMatch = parsed.pathname.match(/\/room\/([a-zA-Z0-9]+)/i);
      if (pathMatch?.[1]) {
        return pathMatch[1].toUpperCase().slice(0, 8);
      }
    }
  } catch {
    // Fall back to alphanumeric cleanup below
  }

  const digitsMatch = trimmed.match(/\b(\d{6})\b/);
  if (digitsMatch && trimmed.length > 6) {
    return digitsMatch[1];
  }

  const embeddedMatch = trimmed.match(/\b([A-HJ-NP-Z2-9]{6})\b/i);
  if (embeddedMatch && trimmed.length > 8) {
    return embeddedMatch[1].toUpperCase();
  }

  return trimmed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
}

/**
 * Builds the player-facing table status message from room state and viewer hand.
 */
export function buildStatusMessage(params: {
  phase: import('./types').GamePhase;
  maxPlayers: number;
  players: Array<{
    id: string;
    name: string;
    avatarId: number;
    isBot: boolean;
    seatIndex: number;
    handCount: number;
    pickupsCount: number;
    finishPosition: number | null;
  }>;
  viewerId: string;
  viewerHand: Card[];
  currentTurnSeatIndex: number | null;
  currentTrick: TrickPlay[];
  lastResolution: TrickResolution | null;
  blindPick: import('./types').BlindPickInfo | null;
  roundNumber: number;
}): string {
  const {
    phase,
    maxPlayers,
    players,
    viewerId,
    viewerHand,
    currentTurnSeatIndex,
    currentTrick,
    lastResolution,
    blindPick,
    roundNumber,
  } = params;

  if (phase === 'LOBBY') {
    const missing = maxPlayers - players.length;
    if (missing > 0) {
      return `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'} to join`;
    }
    return 'All seats filled — host can start the deal';
  }

  if (phase === 'ACE_OF_SPADES_START') {
    const starter = players.find((p) => p.seatIndex === currentTurnSeatIndex);
    if (starter?.id === viewerId) {
      return 'You hold the Ace of Spades — slide ♠A up to start';
    }
    return `Waiting for ${starter?.name ?? 'starting player'} to play the Ace of Spades (♠A)`;
  }

  if (phase === 'BLIND_PICK' && blindPick) {
    if (blindPick.pickerId === viewerId) {
      return `You played the higher card with 1 card left — pick 1 hidden card from ${blindPick.targetName}`;
    }
    if (blindPick.targetId === viewerId) {
      return `${blindPick.pickerName} played the higher card with 1 card left and is picking 1 of your cards`;
    }
    return `${blindPick.pickerName} must pick 1 hidden card from ${blindPick.targetName}`;
  }

  if (phase === 'TRICK_RESOLVED' && lastResolution) {
    if (lastResolution.outcome === 'PICKUP') {
      const takerLabel =
        lastResolution.takerId === viewerId ? 'You' : lastResolution.takerName;
      const triggerLabel =
        lastResolution.triggerPlayerId === viewerId
          ? 'You'
          : (lastResolution.triggerPlayerName ?? 'A void player');
      return `${triggerLabel} played off-suit — ${takerLabel} must pick up all ${lastResolution.cardCount} cards and play again`;
    }
    const leaderLabel =
      lastResolution.takerId === viewerId
        ? 'You lead'
        : `${lastResolution.takerName} leads`;
    return `Round ${lastResolution.roundNumber} cleared (${lastResolution.highestLeadRank} high) — ${leaderLabel} next`;
  }

  if (phase === 'GAME_OVER') {
    const ranked = [...players].sort((a, b) => {
      const aFin = a.finishPosition !== null;
      const bFin = b.finishPosition !== null;
      if (aFin && bFin) return (a.finishPosition as number) - (b.finishPosition as number);
      if (aFin) return -1;
      if (bFin) return 1;
      if (a.handCount !== b.handCount) return a.handCount - b.handCount;
      return a.pickupsCount - b.pickupsCount;
    });
    if (ranked.length === 0) return 'Game finished';
    const winner = ranked[0];
    const last = ranked[ranked.length - 1];
    return `Match Complete — ${winner.name} finished 1st · ${last.name} left holding ${last.handCount} ${last.handCount === 1 ? 'card' : 'cards'}`;
  }

  const currentPlayer =
    currentTurnSeatIndex !== null
      ? players.find((p) => p.seatIndex === currentTurnSeatIndex) ?? null
      : null;
  if (!currentPlayer) return 'Playing';

  const leadSuit = currentTrick[0]?.card.suit ?? null;
  if (currentPlayer.id === viewerId) {
    if (!leadSuit) {
      return 'Your turn — lead any card from your hand';
    }
    const hasLeadSuit = viewerHand.some((c) => c.suit === leadSuit);
    if (hasLeadSuit) {
      return `Your turn — follow ${SUIT_SYMBOLS[leadSuit]} ${SUIT_LABELS[leadSuit]}`;
    }
    const hasVoidSet = getVoidSets(viewerHand, currentTrick, roundNumber).length > 0;
    if (roundNumber === 1 && currentTrick[0]?.card.id === ACE_OF_SPADES_ID) {
      return 'Your turn — void in ♠ Spades, play any card safely (no pickup in Round 1)';
    }
    return hasVoidSet
      ? `Your turn — void in ${SUIT_SYMBOLS[leadSuit]} ${SUIT_LABELS[leadSuit]}, play any card or give a same-suit set`
      : `Your turn — void in ${SUIT_SYMBOLS[leadSuit]} ${SUIT_LABELS[leadSuit]}, play any card to force a pickup`;
  }

  return `${currentPlayer.name}'s turn`;
}
