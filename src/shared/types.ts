export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

export type Rank =
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K'
  | 'A';

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export type GamePhase =
  | 'LOBBY'
  | 'ACE_OF_SPADES_START'
  | 'PLAYING'
  | 'TRICK_RESOLVED'
  | 'BLIND_PICK'
  | 'GAME_OVER';

export interface TrickPlay {
  playerId: string;
  seatIndex: number;
  card: Card;
}

export interface TrickResolution {
  roundNumber: number;
  outcome: 'CLEARED' | 'PICKUP';
  takerId: string;
  takerName: string;
  takerSeatIndex: number;
  triggerPlayerId: string | null;
  triggerPlayerName: string | null;
  triggerCard: Card | null;
  highestLeadRank: Rank;
  cardCount: number;
  plays: TrickPlay[];
}

export interface BlindPickInfo {
  pickerId: string;
  pickerName: string;
  targetId: string;
  targetName: string;
  targetCardCount: number;
  selectedIndex?: number | null;
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatarId: number;
  seatIndex: number;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  cardCount: number;
  pickupsCount: number;
  finished: boolean;
  finishPosition: number | null;
  hasAceOfSpadesHidden: boolean;
}

export interface PlayerRanking {
  playerId: string;
  name: string;
  avatarId: number;
  isBot: boolean;
  cardsRemaining: number;
  pickupsCount: number;
  finishPosition: number | null;
  rank: number;
}

export interface ClientGameState {
  roomCode: string;
  phase: GamePhase;
  maxPlayers: number;
  players: PublicPlayer[];
  myPlayerId: string;
  mySeatIndex: number;
  myHand: Card[];
  legalCardIds: string[];
  currentTurnPlayerId: string | null;
  currentTurnSeatIndex: number | null;
  startingPlayerId: string | null;
  leadSuit: Suit | null;
  currentTrick: TrickPlay[];
  lastResolution: TrickResolution | null;
  blindPick: BlindPickInfo | null;
  roundNumber: number;
  asideCardCount: number;
  discardedCardCount: number;
  rankings: PlayerRanking[];
  statusMessage: string;
}

export type ClientMessage =
  | { type: 'room:create'; playerName: string; avatarId: number; maxPlayers: number }
  | { type: 'room:create_bot_match'; playerName: string; avatarId: number; maxPlayers: number }
  | { type: 'room:join'; roomCode: string; playerName: string; avatarId: number; playerToken?: string }
  | { type: 'room:reconnect'; roomCode: string; playerToken: string }
  | { type: 'room:update_settings'; maxPlayers: number }
  | { type: 'room:add_bot'; count?: number }
  | { type: 'room:remove_bot'; playerId: string }
  | { type: 'room:replace_disconnected_with_bot'; playerId: string }
  | { type: 'room:start_game' }
  | { type: 'room:leave' }
  | { type: 'game:play_card'; cardId: string }
  | { type: 'game:play_set'; cardIds: string[] }
  | { type: 'game:pick_blind_card'; cardIndex: number }
  | { type: 'game:play_again' };

export type ServerMessage =
  | { type: 'session:assigned'; playerToken: string; playerId: string; roomCode: string }
  | { type: 'state:sync'; state: ClientGameState }
  | { type: 'room:left' }
  | { type: 'error'; message: string };
