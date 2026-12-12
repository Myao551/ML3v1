import type { Card } from './game/cards';
import type { RoomSnapshot, GameState } from './game/types';

export type Payloads = {
  'room-update': RoomSnapshot;
  'deal-cards': Card[];
  'hand-sorted': Card[];
  'bid-update': Pick<RoomSnapshot, 'currentBid' | 'currentBidder' | 'bidHistory' | 'hasValidBid' | 'state' | 'dealer'>;
  'game-started': Pick<RoomSnapshot, 'currentBidder' | 'currentBid' | 'hasValidBid'> & {teamScore: number; bottomCardCount: number};
  'show-bottom-cards': Card[];
  'bottom-to-dealer': {dealer: number};
  'exchange-cards': {bottomCards: Card[]; hand: Card[]};
  'trump-chosen': {trumpSuit: string | null; isNoTrump: boolean; dealer: number};
  'waiting-trump': {dealer: number};
  'choose-trump-request': void;
  'game-start': Pick<RoomSnapshot, 'currentPlayer' | 'trumpSuit' | 'isNoTrump'>;
  'cards-played': {player: number; cards: Card[]; cardCount: number; nextPlayer: number | null};
  'invalid-play': string;
  'invalid-bid': string;
  'round-end': {winner: number; totalScore: number; score: number; scoringCards: Card[]; isLastRound: boolean; plays: GameState['currentRound']};
  'next-turn': {currentPlayer: number};
  'koudi': {player: number; multiplier: number; score: number; bottomCards: Card[]};
  'early-finish-available': {teamScore: number; targetScore: number; votes: number; total: number};
  'early-finish-vote-update': {voters: number[]; votes: number; total: number};
  'game-end': {result: 'dealer-won' | 'dealer-lost'; dealer: number | null; reason: string; teamScore: number; targetScore: number; settlement: ReturnType<typeof import('./game/settlement').calculateSettlement>};
  'all-pass-loser': {loser: number; loserName: string; trumpCount: number; trumpValues: number[]};
  'chat-message': {player: string; message: string};
  'player-left': {playerId: string};
  'turn-clock': Pick<RoomSnapshot, 'state' | 'deadline'> & {player?: number; automatic?: boolean};
  'automated-action': {player: number; state: GameState['state']};
  'session-replaced': void;
  'auth-expired': void;
};

export type Emit = <K extends keyof Payloads>(
  target: string, event: K, payload: Payloads[K]
) => void;
