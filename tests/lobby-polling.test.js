const test = require('node:test');
const assert = require('node:assert/strict');
const { loadBrowser } = require('./browser-modules');
const vm = require('node:vm');

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const nodes = new Map();
  const window = { addEventListener() {} };
  const document = {
    hidden: false, querySelectorAll: () => [], addEventListener() {},
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, { value: '', classList: { contains: () => true }, addEventListener() {} });
      return nodes.get(id);
    }
  };
  const { AccountLobby } = loadBrowser(vm.createContext({
    window, document, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams, AbortController, AbortSignal
  }), 'account-lobby.js');
  const lobby = new AccountLobby({});
  lobby.user = { id: 'test' };
  const requests = [], renders = [];
  lobby.api = (url, body, signal) => new Promise(resolve => requests.push({
    url, signal, finish(id) { resolve({ total: 1, rooms: [{ id }], pageSize: 20 }); }
  }));
  lobby.renderRooms = rooms => renders.push(rooms[0].id);
  lobby.showLobby();
  return { lobby, requests, renders };
}

test('a slow room list request renders before polling resumes', async t => {
  const { lobby, requests, renders } = setup(t);
  t.mock.timers.tick(6000);
  assert.equal(requests.length, 1);
  requests[0].finish('first');
  await new Promise(setImmediate);
  assert.deepEqual(renders, ['first']);
  assert.equal(lobby.$('refresh-rooms-btn').disabled, false);
  t.mock.timers.tick(5000);
  assert.equal(requests.length, 2);
  lobby.stop();
  requests[1].finish('late');
  await new Promise(setImmediate);
  t.mock.timers.tick(10000);
  assert.equal(requests.length, 2);
  assert.deepEqual(renders, ['first']);
});

test('changing the filter cancels the previous request and ignores late responses', async t => {
  const { lobby, requests, renders } = setup(t);
  lobby.$('room-search').value = 'new';
  const current = lobby.loadRooms();
  assert.ok(requests[0].signal.aborted);
  requests[1].finish('new');
  await current;
  requests[0].finish('old');
  await new Promise(setImmediate);
  assert.deepEqual(renders, ['new']);
});
