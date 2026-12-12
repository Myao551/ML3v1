import type { Card } from './cards';

export interface Clock {
  now(): number;
  setTimeout(callback: () => void, delay: number): NodeJS.Timeout;
  clearTimeout(timer: NodeJS.Timeout | null | undefined): void;
}

export interface Player {
  id: string;
  sessionId: string;
  name: string;
  seat: number;
  hand: Card[];
  isReady: boolean;
  isDealer: boolean;
  settlementScore: number;
  disconnected: boolean;
  disconnectedAt?: number;
  disconnectTimer: NodeJS.Timeout | null;
  leftRoom?: boolean;
  lastChatAt?: number;
}

export interface GameState {
  state: 'waiting' | 'bidding' | 'exchanging' | 'choosing-trump' | 'playing' | 'ended';
  deck: Card[];
  bottomCards: Card[];
  currentBidder: number;
  currentBid: number;
  dealer: number | null;
  trumpSuit: string | null;
  isNoTrump: boolean;
  currentPlayer: number;
  currentRound: { player: number; cards: Card[]; isDealer: boolean }[];
  roundResolving: boolean;
  roundWinner: number | null;
  lastWinner: number | null;
  scores: { team: number };
  scoringCards: Card[];
  dealerScore: number;
  roundScores: { winner: number; score: number; isDealerWin: boolean }[];
  bidHistory: { player: string; bid: number | 'pass' }[];
  passedBidders: Set<number>;
  hasValidBid: boolean;
  earlyFinishVotes: Set<number>;
  earlyFinishOffered: boolean;
  turnTimer: NodeJS.Timeout | null;
  roundTimer: NodeJS.Timeout | null;
  turnKey: string | null;
  deadline: number | null;
}

export interface Room extends GameState {
  id: string;
  players: Player[];
  settlementSettings: { baseScore: number; levelScore: number };
  gameNumber: number;
  nextBidder: number;
  cleanupTimer: NodeJS.Timeout | null;
}

export type RoomSnapshot = ReturnType<typeof import('./room-state').getRoomState>;
