// @ts-check
const { createGameState } = require('./rooms');
const { systemClock } = require('./clock');
/** @typedef {import('./types').Room} Room */

/**
 * @param {Room} room
 */
function getRoomState(room) {
  return {
    id: room.id,
    state: room.state,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      seat: player.seat,
      isReady: player.isReady,
      isDealer: player.isDealer,
      settlementScore: player.settlementScore || 0,
      disconnected: !!player.disconnected,
      leftRoom: !!player.leftRoom,
      cardCount: player.hand.length
    })),
    settlementSettings: room.settlementSettings,
    scores: room.scores,
    scoringCards: room.scoringCards,
    currentBid: room.currentBid,
    currentBidder: room.currentBidder,
    bidHistory: room.bidHistory,
    hasValidBid: room.hasValidBid,
    dealerScore: room.dealerScore,
    dealer: room.dealer,
    trumpSuit: room.trumpSuit,
    isNoTrump: room.isNoTrump,
    currentPlayer: room.currentPlayer,
    currentRoundLength: room.currentRound.length,
    currentRound: room.currentRound,
    roundResolving: room.roundResolving,
    deadline: room.deadline || null,
    earlyFinishOffered: room.earlyFinishOffered,
    earlyFinishVoters: [...room.earlyFinishVotes],
    gameNumber: room.gameNumber
  };
}

/**
 * @param {Room} room
 */
function resetRoomForNextGame(room, clock = systemClock) {
  clock.clearTimeout(room.turnTimer);
  clock.clearTimeout(room.roundTimer);
  room.gameNumber += 1;
  removeWaitingPlayers(room, (player) => !!player.leftRoom, clock);
  room.players.forEach((player) => {
    player.isDealer = false;
    player.isReady = false;
    player.hand = [];
  });
  Object.assign(room, createGameState(room.nextBidder));
}

/**
 * Remove seats only between games, preserving the next bidder by identity.
 * @param {Room} room
 * @param {(player: import('./types').Player) => boolean} shouldRemove
 */
function removeWaitingPlayers(room, shouldRemove, clock = systemClock) {
  const previous = room.players;
  const start = (room.nextBidder || 0) % (previous.length || 1);
  room.players = previous.filter((player) => {
    if (!shouldRemove(player)) return true;
    clock.clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
    return false;
  });
  let nextPlayer;
  for (let offset = 0; offset < previous.length; offset += 1) {
    const candidate = previous[(start + offset) % previous.length];
    if (room.players.includes(candidate)) { nextPlayer = candidate; break; }
  }
  room.players.forEach((player, seat) => { player.seat = seat; });
  room.nextBidder = nextPlayer ? room.players.indexOf(nextPlayer) : 0;
  room.currentBidder = room.nextBidder;
  room.currentPlayer = room.nextBidder;
}

module.exports = {
  getRoomState,
  removeWaitingPlayers,
  resetRoomForNextGame
};
