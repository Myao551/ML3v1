/** @typedef {import('./types').Room} Room */

/** @type {Record<string, number>} */
const durations = { bidding: 20000, 'choosing-trump': 20000, playing: 30000 };

/**
 * @param {Map<string, Room>} rooms
 * @param {import('./types').Clock} clock
 * @param {import('../events').Emit} emit
 * @param {(room: Room, index: number) => void} automate
 * @param {(room: Room) => void} finishRound
 */
function createTimers(rooms, clock, emit, automate, finishRound) {
  // One authoritative timer per turn; stale callbacks cannot act on another game.
  /** @param {Room} room */
  function scheduleTurn(room) {
    clock.clearTimeout(room.turnTimer);
    room.turnTimer = null;
    const index = room.state === 'bidding' ? room.currentBidder : room.state === 'playing' ? room.currentPlayer : room.dealer;
    const player = index === null ? undefined : room.players[index];
    // Manual burial has no deadline; an absent dealer still needs takeover.
    const automaticExchange = room.state === 'exchanging' && player?.disconnected;
    const duration = durations[room.state];
    if (index === null || !player || (!duration && !automaticExchange) || room.roundResolving) {
      room.deadline = null;
      room.turnKey = null;
      emit(room.id, 'turn-clock', { deadline: null, state: room.state });
      return;
    }
    const key = [room.gameNumber, room.state, index, room.bidHistory.length, room.roundScores.length, room.currentRound.length].join(':');
    const proposed = clock.now() + (player.disconnected ? 2000 : duration);
    room.deadline = room.turnKey === key && room.deadline ? Math.min(room.deadline, proposed) : proposed;
    room.turnKey = key;
    emit(room.id, 'turn-clock', { deadline: room.deadline, state: room.state, player: index, automatic: !!player.disconnected });
    const timer = clock.setTimeout(() => {
      if (room.turnTimer !== timer || rooms.get(room.id) !== room || room.turnKey !== key || room.roundResolving) return;
      emit(room.id, 'automated-action', { player: index, state: room.state });
      automate(room, index);
    }, Math.max(0, room.deadline - clock.now()));
    room.turnTimer = timer;
  }

  /** @param {Room} room */
  function scheduleRoundEnd(room) {
    room.roundResolving = true;
    scheduleTurn(room);
    const game = room.gameNumber;
    const timer = clock.setTimeout(() => {
      if (rooms.get(room.id) !== room || room.roundTimer !== timer || room.gameNumber !== game) return;
      room.roundTimer = null;
      if (room.state === 'playing' && room.roundResolving && room.currentRound.length === 4) finishRound(room);
    }, 1000);
    room.roundTimer = timer;
  }

  return { scheduleTurn, scheduleRoundEnd };
}

module.exports = { createTimers };
