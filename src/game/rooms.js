// @ts-check

/** @returns {import('./types').GameState} */
function createGameState(firstBidder = 0) {
  return {
    turnTimer: null,
    roundTimer: null,
    turnKey: null,
    deadline: null,
    state: 'waiting',
    deck: [],
    bottomCards: [],
    currentBidder: firstBidder,
    currentBid: 100,
    dealer: null,
    trumpSuit: null,
    isNoTrump: false,
    currentPlayer: firstBidder,
    currentRound: [],
    roundResolving: false,
    roundWinner: null,
    scores: { team: 0 },
    scoringCards: [],
    dealerScore: 0,
    roundScores: [],
    bidHistory: [],
    passedBidders: new Set(),
    hasValidBid: false,
    earlyFinishVotes: new Set(),
    earlyFinishOffered: false,
    lastWinner: null
  };
}

/** @param {string} roomId @returns {import('./types').Room} */
function createRoom(roomId) {
  return {
    ...createGameState(),
    id: roomId,
    players: [],
    settlementSettings: { baseScore: 1, levelScore: 1 },
    cleanupTimer: null,
    gameNumber: 1,
    nextBidder: 0
  };
}

/**
 * @param {unknown} settings
 * @returns {{ baseScore: number; levelScore: number }}
 */
function normalizeSettlementSettings(settings) {
  const input = /** @type {{ baseScore?: unknown; levelScore?: unknown } | null | undefined} */ (settings);
  const baseScore = Number(input?.baseScore);
  const levelScore = Number(input?.levelScore);
  return {
    baseScore: Number.isFinite(baseScore) && baseScore >= 0 ? Math.floor(baseScore) : 1,
    levelScore: Number.isFinite(levelScore) && levelScore >= 0 ? Math.floor(levelScore) : 1
  };
}

module.exports = {
  createGameState,
  createRoom,
  normalizeSettlementSettings
};
