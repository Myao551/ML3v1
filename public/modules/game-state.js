

// 游戏状态
/** @returns {import('../../src/client').ClientState} */
export function createInitialGameState() {
  return {
    socket: null,
    roomId: null,
    playerId: null,
    sessionId: null,
    playerName: '',
    seat: 0,
    hand: [],
    selectedCards: [],
    currentState: 'waiting',
    players: [],
    currentPlayer: 0,
    isDealer: false,
    trumpSuit: null,
    isNoTrump: false,
    bottomCards: [],
    isExchanging: false,
    playHistory: [],
    currentRound: [],
    currentBidder: 0,
    roundResolving: false,
    joiningRoom: false,
    hintRequest: null,
    leavingRoom: false,
    playHistoryVisible: false,
    chatVisible: !window.matchMedia?.('(max-width: 768px), (max-width: 1100px) and (max-height: 600px)')?.matches,
    scoringCards: [],
    countdownTimer: null,
    countdownKey: null
  };
}
export const gameState = createInitialGameState();
