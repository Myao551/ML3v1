const { createGame } = require('../game/game');
const { systemClock } = require('../game/clock');
const { registerGameplayEvents } = require('./gameplay-events');
const { registerRoomLifecycleEvents } = require('./room-events');

/** @param {import('socket.io').Server} io */
function registerGameServer(io, clock = systemClock) {
  /** @type {Map<string, import('../game/types').Room>} */
  const rooms = new Map();
  const game = createGame(rooms, (target, event, data) => {
    if (data === undefined) io.to(target).emit(event);
    else io.to(target).emit(event, data);
  }, clock);

  io.on('connection', socket => {
    registerRoomLifecycleEvents({ io, socket, rooms, clock, startGame: game.startGame, scheduleTurn: game.scheduleTurn });
    registerGameplayEvents(socket, rooms, game);
  });
  return { rooms, game };
}

module.exports = { registerGameServer };
