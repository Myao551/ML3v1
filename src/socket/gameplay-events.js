/**
 * Resolve the seat from the active connection for every action. A reconnect
 * replaces the socket ID and a waiting-room departure can change seat numbers.
 * @param {import('socket.io').Socket & {roomId?: string | null}} socket
 * @param {Map<string, import('../game/types').Room>} rooms
 * @param {ReturnType<import('../game/game').createGame>} game
 */
function registerGameplayEvents(socket, rooms, game) {
  function actor() {
    const room = socket.roomId && rooms.get(socket.roomId);
    if (!room) return;
    const index = room.players.findIndex(player => player.id === socket.id);
    if (index >= 0) return { room, index };
  }

  /** @param {(room: import('../game/types').Room, index: number) => string | void} action */
  function run(action, errorEvent = 'invalid-play') {
    const current = actor();
    if (!current) return;
    const error = action(current.room, current.index);
    if (error) socket.emit(errorEvent, error);
  }

  socket.on('place-bid', bid => run((room, index) => game.placeBid(room, index, bid), 'invalid-bid'));
  socket.on('finish-exchange', cards => run((room, index) => game.finishExchange(room, index, cards)));
  socket.on('choose-trump', (suit, noTrump) => run((room, index) => game.chooseTrump(room, index, suit, noTrump)));
  socket.on('play-cards', cards => run((room, index) => game.playCards(room, index, cards)));
  socket.on('vote-end-game', () => run(game.voteEndGame));
  socket.on('suggest-play', callback => {
    if (typeof callback !== 'function') return;
    const current = actor();
    callback(current ? game.suggestPlay(current.room, current.index) : { success: false, error: '当前不是你的出牌回合' });
  });
}

module.exports = { registerGameplayEvents };
