const assert = require('node:assert/strict');
const test = require('node:test');
const { createGameSocket, createLoopback, createRoomHost } = require('../src/peer/transport.cjs');

const request = (socket, event, ...args) => new Promise((resolve, reject) => {
  socket.timeout(1000).emit(event, ...args, (error, result) => error ? reject(error) : resolve(result));
});

test('peer room sends private hands, restores a guest seat, and disconnects guests when the host closes', async t => {
  const host = createRoomHost();
  t.after(() => host.close());
  const users = Array.from({ length: 4 }, (_, index) => ({ id: `user-${index}`, displayName: `玩家${index + 1}` }));
  const connect = (user, owner = false) => {
    const [client, server] = createLoopback();
    host.attach(server, user, owner);
    return createGameSocket(client);
  };
  const [owner, ...guests] = users.map((user, index) => connect(user, index === 0));
  const created = await request(owner, 'create-room', {});
  assert.equal(created.success, true);
  for (const guest of guests) {
    assert.equal((await request(guest, 'join-room', created.roomId, {})).success, true);
  }

  const hands = [owner, ...guests].map(socket => new Promise(resolve => socket.on('deal-cards', resolve)));
  for (const socket of [owner, ...guests]) socket.emit('player-ready', true);
  const dealt = await Promise.all(hands);
  assert.deepEqual(dealt.map(hand => hand.length), [25, 25, 25, 25]);
  assert.equal(new Set(dealt.flatMap(hand => hand.map(card => card.id))).size, 100);

  guests[2].disconnect();
  const reconnected = connect(users[3]);
  const restored = new Promise(resolve => reconnected.on('hand-sorted', resolve));
  const joined = await request(reconnected, 'join-room', created.roomId, {});
  assert.equal(joined.rejoined, true);
  assert.deepEqual(await restored, dealt[3]);

  host.close();
  assert.ok([owner, ...guests.slice(0, 2), reconnected].every(socket => !socket.connected));
});
