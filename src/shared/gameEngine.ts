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
 * Resolves a trick according to the exact rules:
 * - Identify the player who played the highest-ranked card of the lead suit.
 * - If a void player played an off-suit card (`play.card.suit !== leadSuit`),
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
  const offSuitPlay = trick.find((p) => p.card.suit !== leadSuit) ?? null;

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
 * Ranks players by fewest cards remaining in hand.
 * The winner is the player with 0 cards left!
 */
export function computeRankings(
  players: Array<{
    id: string;
    name: string;
    avatarId: number;
    isBot: boolean;
    hand: Card[];
    pickupsCount: number;
  }>
): PlayerRanking[] {
  const sorted = [...players].sort((a, b) => {
    if (a.hand.length !== b.hand.length) {
      return a.hand.length - b.hand.length;
    }
    return a.pickupsCount - b.pickupsCount;
  });

  let currentRank = 1;
  return sorted.map((player, index) => {
    if (index > 0 && player.hand.length > sorted[index - 1].hand.length) {
      currentRank = index + 1;
    }
    return {
      playerId: player.id,
      name: player.name,
      avatarId: player.avatarId,
      isBot: player.isBot,
      cardsRemaining: player.hand.length,
      pickupsCount: player.pickupsCount,
      rank: currentRank,
    };
  });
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
