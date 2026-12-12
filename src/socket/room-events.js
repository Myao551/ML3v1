// @ts-check

const { randomUUID } = require('node:crypto');
const {
  createRoom,
  normalizeSettlementSettings
} = require('../game/rooms');
const { getRoomState, removeWaitingPlayers } = require('../game/room-state');

/** @typedef {import('../game/types').Room} Room */
/** @typedef {import('../game/types').Player} Player */
/** @typedef {(result: {success: true, roomId: string, playerId: string, sessionId: string, rejoined?: boolean} | {success: false, error: string, activeRoomId?: string}) => void} JoinReply */
/** @typedef {import('socket.io').Server} SocketServer */
/** @typedef {import('socket.io').Socket} Socket */
/** @typedef {Socket & { roomId?: string | null; playerId?: string | null; sessionId?: string | null }} GameSocket */

/**
 * @typedef {{
 *   io: SocketServer;
 *   socket: GameSocket;
 *   rooms: Map<string, Room>;
 *   clock: import('../game/types').Clock;
 *   startGame(room: Room): void;
 *   scheduleTurn(room: Room): void;
 * }} RoomLifecycleDeps
 */

/**
 * @param {GameSocket} socket
 * @param {Room} room
 * @param {Player} player
 * @param {import('../game/types').Clock} clock
 */
function attachSocketToPlayer(socket, room, player, clock) {
  if (player.disconnectTimer) {
    clock.clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
  }

  const previous = socket.nsp?.sockets.get(player.id);
  if (previous && previous.id !== socket.id) {
    previous.leave(room.id);
    /** @type {GameSocket} */ (previous).roomId = null;
    previous.emit('session-replaced');
    previous.disconnect(true);
  }
  clock.clearTimeout(room.cleanupTimer);
  room.cleanupTimer = null;
  player.id = socket.id;
  player.disconnected = false;
  socket.join(room.id);
  socket.roomId = room.id;
  socket.playerId = socket.id;
  socket.sessionId = player.sessionId;
}

/**
 * @param {GameSocket} socket
 * @param {Room} room
 * @param {Player} player
 */
function sendPrivateState(socket, room, player) {
  if (room.state !== 'waiting') socket.emit('hand-sorted', player.hand);
  if (player.seat !== room.dealer) return;
  if (room.state === 'exchanging') {
    socket.emit('exchange-cards', { bottomCards: room.bottomCards, hand: player.hand });
  } else if (room.state === 'choosing-trump') {
    socket.emit('choose-trump-request');
  }
}

/**
 * @param {RoomLifecycleDeps} deps
 */
function registerRoomLifecycleEvents({ io, socket, rooms, clock, startGame, scheduleTurn }) {
  // Identity comes only from the authenticated handshake, never from room payloads.
  const user = socket.data?.user;
  /** @param {string} [exceptRoom] */
  function otherRoom(exceptRoom) {
    for (const room of rooms.values()) {
      if (room.id !== exceptRoom && room.players.some(player => player.sessionId === user?.id && !player.leftRoom)) return room;
    }
  }
  /** @param {Room} room */
  function deleteRoom(room) {
    clock.clearTimeout(room.cleanupTimer);
    clock.clearTimeout(room.turnTimer);
    clock.clearTimeout(room.roundTimer);
    room.players.forEach((player) => clock.clearTimeout(player.disconnectTimer));
    rooms.delete(room.id);
  }

  /** @param {Room} room */
  function scheduleEmptyRoomCleanup(room) {
    if (!room.players.every((player) => player.disconnected)) return;
    clock.clearTimeout(room.cleanupTimer);
    room.cleanupTimer = clock.setTimeout(() => {
      if (rooms.get(room.id) === room && room.players.every((player) => player.disconnected)) deleteRoom(room);
    }, 10 * 60 * 1000);
  }

  /** @param {Room} room @param {string} sessionId @param {string} name @param {JoinReply} callback */
  function addPlayer(room, sessionId, name, callback) {
    /** @type {Player} */
    const player = {
      id: socket.id, sessionId, name, seat: room.players.length, hand: [],
      isReady: false, isDealer: false, settlementScore: 0, disconnected: false, disconnectTimer: null
    };
    room.players.push(player);
    attachSocketToPlayer(socket, room, player, clock);
    callback({ success: true, roomId: room.id, playerId: socket.id, sessionId });
    io.to(room.id).emit('room-update', getRoomState(room));
  }

  // The acknowledgement establishes the new socket identity before the snapshot.
  /** @param {Room} room @param {Player} player @param {JoinReply} callback */
  function restorePlayer(room, player, callback, rejoined = false) {
    attachSocketToPlayer(socket, room, player, clock);
    callback({ success: true, roomId: room.id, playerId: socket.id, sessionId: player.sessionId,
      ...(rejoined ? { rejoined: true } : {}) });
    io.to(room.id).emit('room-update', getRoomState(room));
    sendPrivateState(socket, room, player);
    scheduleTurn(room);
  }

  socket.on('create-room', (playerPayload, callback = () => {}) => {
    if (typeof callback !== 'function') return;
    if (!user) { callback({ success: false, error: '请先登录' }); return; }
    if (socket.roomId) { callback({ success: false, error: '已在房间中，请先离开当前房间' }); return; }
    const active = otherRoom();
    if (active) { callback({ success: false, error: `请先返回房间 ${active.id} 并退出`, activeRoomId: active.id }); return; }
    const playerName = user.displayName;
    const sessionId = user.id;

    let roomId;
    do { roomId = randomUUID().slice(0, 8); } while (rooms.has(roomId));
    const room = createRoom(roomId);
    room.settlementSettings = normalizeSettlementSettings(
      /** @type {{ settlementSettings?: unknown } | null | undefined} */ (playerPayload)?.settlementSettings
    );

    rooms.set(roomId, room);
    addPlayer(room, sessionId, playerName, callback);
  });

  /** @param {string} roomId @param {unknown} playerPayload @param {JoinReply} callback */
  function joinRoom(roomId, playerPayload, callback = () => {}) {
    if (typeof callback !== 'function') return;
    if (!user) { callback({ success: false, error: '请先登录' }); return; }
    if (socket.roomId && socket.roomId !== roomId) { callback({ success: false, error: '已在房间中，请先离开当前房间' }); return; }
    const active = otherRoom(roomId);
    if (active) { callback({ success: false, error: `请先返回房间 ${active.id} 并退出`, activeRoomId: active.id }); return; }
    const playerName = user.displayName;
    const sessionId = user.id;
    const room = rooms.get(String(roomId || ''));

    if (!room) {
      callback({ success: false, error: '房间不存在或已结束' });
      return;
    }

    if (!playerName) {
      callback({ success: false, error: '请输入昵称' });
      return;
    }

    const existingPlayer = room.players.find((player) => player.sessionId === sessionId);
    if (existingPlayer?.leftRoom) {
      callback({ success: false, error: '你已退出本局，请等本局结束后再加入此房间' });
      return;
    }
    if (existingPlayer) {
      existingPlayer.name = playerName;
      restorePlayer(room, existingPlayer, callback, true);
      return;
    }

    const duplicateName = room.players.some((player) => player.name.trim().toLowerCase() === playerName.toLowerCase());
    if (duplicateName) {
      callback({ success: false, error: '昵称已被使用' });
      return;
    }

    if (room.players.length >= 4) {
      callback({ success: false, error: '房间已满' });
      return;
    }

    if (room.state !== 'waiting') {
      callback({ success: false, error: '游戏已经开始，无法加入' });
      return;
    }

    addPlayer(room, sessionId, playerName, callback);
  }
  socket.on('join-room', joinRoom);

  socket.on('quick-join', (callback = () => {}) => {
    if (typeof callback !== 'function') return;
    if (!user) { callback({ success: false, error: '请先登录' }); return; }
    let room;
    for (const candidate of rooms.values()) {
      const seat = candidate.players.find((player) => player.sessionId === user.id);
      if (seat && !seat.leftRoom) { room = candidate; break; }
      if (seat || candidate.state !== 'waiting' || candidate.players.length >= 4) continue;
      if (!room || candidate.players.length > room.players.length) room = candidate;
    }
    if (!room) { callback({ success: false, error: '暂无可加入的房间，可以先创建一桌' }); return; }
    joinRoom(room.id, null, callback);
  });

  socket.on('rejoin-room', (data, callback = () => {}) => {
    if (typeof callback !== 'function') return;
    if (!user) { callback({ success: false }); return; }
    if (socket.roomId && socket.roomId !== data?.roomId) { callback({ success: false }); return; }
    const roomId = data?.roomId;
    const sessionId = user.id;
    const room = rooms.get(roomId);

    if (!room || otherRoom(roomId)) {
      callback({ success: false });
      return;
    }

    const player = room.players.find((candidate) => candidate.sessionId === sessionId);
    if (!player || player.leftRoom) {
      callback({ success: false });
      return;
    }

    restorePlayer(room, player, callback);
  });

  socket.on('leave-room', (data, callback = () => {}) => {
    if (typeof callback !== 'function') return;
    if (!socket.roomId) { callback({ success: true }); return; }
    if (socket.roomId !== data?.roomId) {
      callback({ success: false, error: '房间已变更，请重试' });
      return;
    }
    const room = rooms.get(socket.roomId);
    const player = room?.players.find((candidate) => candidate.id === socket.id);
    socket.leave(socket.roomId);
    socket.roomId = null;
    socket.playerId = null;
    socket.sessionId = null;

    if (room && player) {
      clock.clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
      if (room.state === 'waiting') {
        removeWaitingPlayers(room, (candidate) => candidate === player, clock);
      } else {
        player.leftRoom = true;
        player.disconnected = true;
        player.isReady = false;
        // Private game events must never reach this socket in its next room.
        player.id = `left-${randomUUID()}`;
      }
      if (room.players.every((candidate) => candidate.leftRoom)) {
        deleteRoom(room);
      } else {
        scheduleTurn(room);
        scheduleEmptyRoomCleanup(room);
        io.to(room.id).emit('player-left', { playerId: socket.id });
        io.to(room.id).emit('room-update', getRoomState(room));
      }
    }
    callback({ success: true });
  });

  socket.on('player-ready', (isReady) => {
    if (typeof isReady !== 'boolean') return;
    if (!socket.roomId) return;

    const room = rooms.get(socket.roomId);
    if (!room || room.state !== 'waiting') return;

    const player = room.players.find((candidate) => candidate.id === socket.id);
    if (!player) return;

    player.isReady = isReady;
    if (room.players.length === 4 && room.players.every((candidate) => candidate.isReady && !candidate.disconnected)) {
      startGame(room);
    } else {
      io.to(room.id).emit('room-update', getRoomState(room));
    }
  });

  socket.on('chat-message', (message) => {
    if (!socket.roomId) return;

    const room = rooms.get(socket.roomId);
    if (!room) return;

    const player = room.players.find((candidate) => candidate.id === socket.id);
    if (!player || clock.now() - (player.lastChatAt || 0) < 500 || typeof message !== 'string') return;
    player.lastChatAt = clock.now();
    const cleanMessage = message.trim().slice(0, 300);
    if (player && cleanMessage) {
      io.to(room.id).emit('chat-message', {
        player: player.name,
        message: cleanMessage
      });
    }
  });

  socket.on('disconnect', () => {
    if (!socket.roomId) return;

    const room = rooms.get(socket.roomId);
    if (!room) return;

    const playerIndex = room.players.findIndex((candidate) => candidate.id === socket.id);
    if (playerIndex === -1) return;

    const player = room.players[playerIndex];
    player.disconnected = true;
    player.disconnectedAt = clock.now();
    scheduleTurn(room);
    scheduleEmptyRoomCleanup(room);
    io.to(room.id).emit('room-update', getRoomState(room));

    const removeDisconnected = () => {
      const currentRoom = rooms.get(room.id);
      if (!currentRoom) return;

      const currentIndex = currentRoom.players.findIndex(
        (candidate) => candidate.sessionId === player.sessionId && candidate.disconnected
      );
      if (currentIndex === -1) return;

      if (currentRoom.state !== 'waiting') {
        player.disconnectTimer = clock.setTimeout(removeDisconnected, 60000);
        return;
      }

      removeWaitingPlayers(currentRoom, (candidate) => candidate === currentRoom.players[currentIndex], clock);

      if (currentRoom.players.length === 0) {
        deleteRoom(currentRoom);
        return;
      }

      io.to(currentRoom.id).emit('player-left', { playerId: socket.id });
      io.to(currentRoom.id).emit('room-update', getRoomState(currentRoom));
    };
    player.disconnectTimer = clock.setTimeout(removeDisconnected, 60000);
  });
}

module.exports = {
  attachSocketToPlayer,
  registerRoomLifecycleEvents,
  sendPrivateState
};
