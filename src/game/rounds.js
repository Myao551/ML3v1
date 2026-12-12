const { getCardScore } = require('./cards');
const { analyzePlay, doesPlayBeat, getBottomMultiplier } = require('./play-rules');
const { calculateSettlement } = require('./settlement');
const { getRoomState, resetRoomForNextGame } = require('./room-state');
/** @typedef {import('./types').Room} Room */

/**
 * @param {import('../events').Emit} emit
 * @param {import('./types').Clock} clock
 * @param {(room: Room) => void} scheduleTurn
 */
function createRounds(emit, clock, scheduleTurn) {
  /** @param {Room} room */
  function finishRound(room) {
    if (room.state !== 'playing' || room.currentRound.length !== 4) return;
    const firstPlay = room.currentRound[0];
    const leadAnalysis = analyzePlay(firstPlay.cards, room.trumpSuit, room.isNoTrump);
    let winner = 0;
    for (let i = 1; i < 4; i++) {
      if (doesPlayBeat(room.currentRound[i], room.currentRound[winner], leadAnalysis, room.trumpSuit, room.isNoTrump)) {
        winner = i;
      }
    }

    let roundScore = 0;
    for (const play of room.currentRound) {
      for (const card of play.cards) {
        roundScore += getCardScore(card);
      }
    }

    const winnerPlayer = room.currentRound[winner].player;
    const winnerIsDealer = room.players[winnerPlayer].isDealer;

    if (!winnerIsDealer) {
      room.scores.team += roundScore;
      const scoreCards = room.currentRound.flatMap(play => play.cards).filter(card => getCardScore(card) > 0);
      room.scoringCards.push(...scoreCards);
    }

    room.roundScores.push({
      winner: winnerPlayer,
      score: roundScore,
      isDealerWin: winnerIsDealer
    });

    const isLastRound = room.players.every(p => p.hand.length === 0);
    const winnerAnalysis = analyzePlay(room.currentRound[winner].cards, room.trumpSuit, room.isNoTrump);

    if (isLastRound && !winnerIsDealer && winnerAnalysis.suit === 'trump') {
      const multiplier = getBottomMultiplier(winnerAnalysis);
      const bottomScore = room.bottomCards.reduce((sum, c) => sum + getCardScore(c), 0) * multiplier;
      room.scores.team += bottomScore;
      const bottomScoreCards = room.bottomCards.filter(card => getCardScore(card) > 0);
      for (let i = 0; i < multiplier; i++) {
        room.scoringCards.push(...bottomScoreCards);
      }

      emit(room.id, 'koudi', {
        player: winnerPlayer,
        multiplier: multiplier,
        bottomCards: room.bottomCards,
        score: bottomScore
      });
    }

    if (!isLastRound && room.scores.team >= room.dealerScore && !room.earlyFinishOffered) {
      room.earlyFinishOffered = true;
      room.earlyFinishVotes = new Set();
      emit(room.id, 'early-finish-available', {
        teamScore: room.scores.team,
        targetScore: room.dealerScore,
        votes: 0,
        total: room.players.length
      });
    }

    emit(room.id, 'round-end', {
      winner: winnerPlayer,
      score: roundScore,
      totalScore: room.scores.team,
      scoringCards: room.scoringCards,
      plays: room.currentRound,
      isLastRound: isLastRound
    });

    room.currentRound = [];
    room.roundResolving = false;

    if (isLastRound) {
      endGame(room);
    } else {
      room.currentPlayer = winnerPlayer;
      emit(room.id, 'next-turn', { currentPlayer: winnerPlayer });
      scheduleTurn(room);
    }
  }

  /** @param {Room} room */
  function endGame(room, reason = 'normal') {
    room.state = 'ended';
    const finalScore = room.scores.team;
    const targetScore = room.dealerScore;

    const result = finalScore >= targetScore ? 'dealer-lost' : 'dealer-won';
    const settlement = calculateSettlement(room, result, finalScore);
    room.nextBidder = room.dealer === null ? 0 : (result === 'dealer-won' ? room.dealer : (room.dealer + 1) % room.players.length);

    emit(room.id, 'game-end', {
      result,
      teamScore: finalScore,
      targetScore,
      dealer: room.dealer,
      settlement,
      reason
    });

    resetRoomForNextGame(room, clock);
    emit(room.id, 'room-update', getRoomState(room));
  }

  return { finishRound, endGame };
}

module.exports = { createRounds };
