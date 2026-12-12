import type { Payloads } from './events';
import type { Card } from './game/cards';
import type { RoomSnapshot, GameState } from './game/types';
import type { Socket } from 'socket.io-client';

export type User = { id: string; username: string; displayName: string };
export type RoomListing = Pick<RoomSnapshot, 'id' | 'state'> & {
  host: string; playerCount: number; capacity: number; baseScore: number; levelScore: number;
  rejoinable: boolean; joinable: boolean;
};
export type LobbyCallbacks = {
  onAuthenticated(user: User): void;
  onAuthLost(): void;
  onJoin(roomId: string): void;
};
export type ClientState = {
  socket: GameSocket | null;
  sessionId: string | null;
  playerName: string;
  roomId: string | null;
  playerId: string | null;
  seat: number;
  hand: Card[];
  selectedCards: Card[];
  currentState: GameState['state'];
  players: RoomSnapshot['players'];
  currentPlayer: number;
  currentBidder: number;
  roundResolving: boolean;
  isDealer: boolean;
  trumpSuit: string | null;
  isNoTrump: boolean;
  bottomCards: Card[];
  isExchanging: boolean;
  playHistory: GameState['currentRound'];
  currentRound: GameState['currentRound'];
  joiningRoom: boolean;
  hintRequest: { key: string } | null;
  leavingRoom: boolean;
  playHistoryVisible: boolean;
  chatVisible: boolean;
  scoringCards: Card[];
  countdownTimer: ReturnType<typeof setInterval> | null;
  countdownKey: string | null;
  noticeTimer?: ReturnType<typeof setTimeout>;
  bottomAnimationTimer?: ReturnType<typeof setTimeout>;
};

type Reply<T> = (result: ({success: true; error?: never} & T) | {success: false; error: string}) => void;
export type Joined = Reply<{roomId: string; sessionId: string; playerId: string}>;
type Identity = {name: string; sessionId: string | null};
type Actions = {
  'create-room': (data: Identity & {settlementSettings: RoomSnapshot['settlementSettings']}, ack: Joined) => void;
  'join-room': (roomId: string, data: Identity, ack: Joined) => void;
  'quick-join': (ack: Joined) => void;
  'rejoin-room': (data: {roomId: string; sessionId: string}, ack: Joined) => void;
  'leave-room': (data: {roomId: string}, ack: Reply<{}>) => void;
  'player-ready': (ready: boolean) => void;
  'place-bid': (bid: number | 'pass') => void;
  'finish-exchange': (cards: string[]) => void;
  'choose-trump': (suit: string | null, noTrump: boolean) => void;
  'suggest-play': (ack: Reply<{cardIds: string[]}>) => void;
  'play-cards': (cards: string[]) => void;
  'vote-end-game': () => void;
  'chat-message': (message: string) => void;
};
export type GameSocket = Socket<{[K in keyof Payloads]: (data: Payloads[K]) => void}, Actions>;
declare global {
  function io(): GameSocket;
  interface Window {
    accountLobby?: import('../public/account-lobby').AccountLobby;
  }
}
