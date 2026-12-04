const { createGameRuntime } = require('../game/runtime.cjs');

const MAX_PACKET_LENGTH = 64 * 1024;

function readPacket(text) {
  if (typeof text !== 'string' || text.length > MAX_PACKET_LENGTH) return null;
  try { return JSON.parse(text); } catch { return null; }
}

// The host's own seat uses the same asynchronous, serialized messages as guests.
function createLoopback() {
  const listeners = [new Set(), new Set()];
  const closeListeners = [new Set(), new Set()];
  let closed = false;
  return listeners.map((ownListeners, index) => ({
    send(packet) {
      if (closed) return false;
      const text = JSON.stringify(packet);
      queueMicrotask(() => {
        if (!closed) listeners[1 - index].forEach(listener => listener(readPacket(text)));
      });
      return true;
    },
    onMessage(listener) {
      ownListeners.add(listener);
      return () => ownListeners.delete(listener);
    },
    onClose(listener) { closeListeners[index].add(listener); },
    close() {
      if (closed) return;
      closed = true;
      for (const callbacks of closeListeners) callbacks.forEach(listener => listener());
    }
  }));
}

function createRoomHost() {
  const rooms = new Map();
  const sockets = new Map();
  let connect;
  const io = {
    on(event, handler) { if (event === 'connection') connect = handler; },
    to(target) {
      return {
        emit(event, ...args) {
          for (const socket of sockets.values()) {
            if (socket.memberships.has(target)) socket.emit(event, ...args);
          }
        }
      };
    }
  };
  createGameRuntime(io, rooms);

  return {
    get roomId() { return rooms.keys().next().value; },
    attach(link, user, owner = false) {
      const id = crypto.randomUUID();
      const handlers = new Map();
      const memberships = new Set([id]);
      const socket = {
        id,
        data: { user },
        nsp: { sockets },
        memberships,
        on(event, handler) { handlers.set(event, handler); },
        emit(event, ...args) { link.send({ kind: 'event', event, args }); },
        join(roomId) { memberships.add(roomId); },
        leave(roomId) { memberships.delete(roomId); },
        disconnect() { link.close(); }
      };
      sockets.set(id, socket);
      connect(socket);
      link.onMessage(packet => {
        if (packet?.kind !== 'event' || !Array.isArray(packet.args) || packet.args.length > 3) return;
        const { event, request } = packet;
        if (event === 'disconnect' || (event === 'create-room' && (!owner || rooms.size))) return;
        const handler = handlers.get(event);
        if (!handler) return;
        const args = [...packet.args];
        if (Number.isSafeInteger(request)) {
          args.push(result => link.send({ kind: 'ack', request, result }));
        }
        handler(...args);
      });
      link.onClose(() => {
        sockets.delete(id);
        handlers.get('disconnect')?.();
      });
    },
    close() {
      for (const room of rooms.values()) {
        clearTimeout(room.turnTimer);
        clearTimeout(room.roundTimer);
        clearTimeout(room.cleanupTimer);
        for (const player of room.players) clearTimeout(player.disconnectTimer);
      }
      rooms.clear();
      for (const socket of sockets.values()) socket.disconnect();
    }
  };
}

function createGameSocket(link) {
  const listeners = new Map();
  const pending = new Map();
  let sequence = 0;
  let connected = true;

  function emit(wait, event, ...args) {
    const callback = typeof args.at(-1) === 'function' ? args.pop() : null;
    const request = callback ? ++sequence : undefined;
    if (callback) {
      const timer = setTimeout(() => {
        pending.delete(request);
        if (wait) callback(new Error('未收到牌桌确认'));
        else callback(undefined);
      }, wait || 10000);
      pending.set(request, { callback, timer, wait });
    }
    link.send({ kind: 'event', event, args, request });
  }

  link.onMessage(packet => {
    if (packet?.kind === 'event' && Array.isArray(packet.args)) {
      listeners.get(packet.event)?.(...packet.args);
    }
    if (packet?.kind !== 'ack') return;
    const entry = pending.get(packet.request);
    if (!entry) return;
    pending.delete(packet.request);
    clearTimeout(entry.timer);
    if (entry.wait) entry.callback(null, packet.result);
    else entry.callback(packet.result);
  });
  link.onClose(() => {
    connected = false;
    for (const { timer } of pending.values()) clearTimeout(timer);
    pending.clear();
    listeners.get('disconnect')?.();
  });

  return {
    get connected() { return connected; },
    on(event, listener) { listeners.set(event, listener); },
    removeAllListeners() { listeners.clear(); },
    disconnect() { link.close(); },
    emit: emit.bind(null, 0),
    timeout(wait) { return { emit: emit.bind(null, wait) }; }
  };
}

module.exports = { createLoopback, createRoomHost, createGameSocket, readPacket };
