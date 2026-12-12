import { createInitialGameState, gameState } from './game-state.js';
import { child, elements, notify } from './dom.js';
import { clearCountdown } from './countdown.js';
import { applyChatVisibility } from './chat.js';
import { updateActionButton, configurePlayButton } from './hand.js';
import { clearSeatDisplay, renderScoringCards } from './table.js';
import { bindGameEvents } from './socket-client.js';

/** @param {boolean} isBusy */
function setJoinBusy(isBusy) {
  gameState.joiningRoom = isBusy;
  elements.createRoomBtn.disabled = isBusy;
  elements.quickJoinBtn.disabled = isBusy;
  elements.joinRoomBtn.disabled = isBusy;
  elements.confirmJoinBtn.disabled = isBusy;
}

function getSettlementSettingsFromInputs() {
  return {
    baseScore: Number(elements.baseScoreInput.value) || 0,
    levelScore: Number(elements.levelScoreInput.value) || 0
  };
}

// 连接服务器
export function connectSocket() {
  if (gameState.socket?.connected) return gameState.socket;
  if (gameState.socket) {
    gameState.socket.removeAllListeners();
    gameState.socket.disconnect();
  }

  const socket = io();
  gameState.socket = socket;

  socket.on('connect', () => {
    console.log('Connected to server');
    if (gameState.roomId && gameState.sessionId) {
      socket.emit('rejoin-room', {
        roomId: gameState.roomId,
        sessionId: gameState.sessionId
      }, (response) => {
        if (response?.success) {
          gameState.playerId = response.playerId;
        } else {
          returnToLobby();
          notify('房间已结束，请重新创建或加入');
        }
      });
    }
  });

  bindGameEvents(socket);

  socket.on('disconnect', () => {
    elements.gameStatus.textContent = '连接中断，正在重连…';
    gameState.hintRequest = null;
    updateActionButton();
    elements.playBtn.disabled = true;
    clearCountdown();
  });
  socket.on('session-replaced', () => {
    returnToLobby({ clearLastRoom: false });
    notify('此座位已在其他窗口登录，请重新加入');
  });
  socket.on('auth-expired', () => window.accountLobby?.expire());

  socket.on('connect_error' , (error) => {
    if (error.message === 'AUTH_REQUIRED') { window.accountLobby?.expire(); return; }
    console.error('Connection error:', error);
    setJoinBusy(false);
    notify('连接服务器失败，请刷新页面重试');
  });
  return socket;
}

export function createRoom() { requestSeat('create-room'); }
export function joinRoom() { requestSeat('join-room'); }
export function quickJoinRoom() { requestSeat('quick-join'); }

/** @param {'create-room' | 'join-room' | 'quick-join'} action */
function requestSeat(action) {
  if (gameState.joiningRoom) return;
  const user = window.accountLobby?.user;
  if (!user) return notify('请先登录');
  const roomId = elements.roomIdInput.value.trim();
  if (action === 'join-room' && !roomId) return notify('请输入房间号');

  setJoinBusy(true);
  const socket = connectSocket();
  const identity = { name: user.displayName, sessionId: user.id };
  /** @param {Error | null} error @param {Parameters<import('../../src/client').Joined>[0]} response */
  function onResult(error, response) {
    if (socket !== gameState.socket || window.accountLobby?.user !== user) return;
    setJoinBusy(false);
    if (error || !response?.success) {
      const timeout = { 'create-room': '创建房间超时，请重试或刷新大厅', 'join-room': '加入房间超时，请重试', 'quick-join': '入座超时，请重试' };
      notify(error ? timeout[action] : response?.error || '入座失败，请重试');
      if (action !== 'join-room') window.accountLobby?.loadRooms();
      return;
    }
    gameState.playerName = identity.name;
    gameState.roomId = response.roomId;
    gameState.playerId = response.playerId;
    gameState.sessionId = response.sessionId;
    enterGame();
  }

  const request = socket.timeout(10000);
  if (action === 'quick-join') request.emit(action, onResult);
  else if (action === 'join-room') request.emit(action, roomId, identity, onResult);
  else request.emit(action, { ...identity, settlementSettings: getSettlementSettingsFromInputs() }, onResult);
}

function enterGame() {
  if (!gameState.roomId) return;
  window.accountLobby?.stop();
  [elements.homeScreen, elements.gameScreen].forEach(screen => {
    screen.classList.remove('active');
  });
  elements.gameScreen.classList.add('active');
  elements.roomIdDisplay.textContent = `房间：${gameState.roomId}`;
  elements.myName.textContent = gameState.playerName;
  localStorage.setItem('sanda1-player-name', gameState.playerName);
  localStorage.setItem('sanda1-last-room', gameState.roomId);

  const url = new URL(window.location.href);
  url.searchParams.set('room', gameState.roomId);
  window.history.pushState({}, '', url);
}

export function requestLeaveRoom() {
  if (!gameState.roomId || gameState.leavingRoom) return;
  elements.leaveRoomMessage.textContent = gameState.currentState === 'waiting'
    ? '退出后将返回大厅并释放座位。若本局已开始，将由系统托管至本局结束。'
    : '本局尚未结束，退出后将由系统托管至本局结束并结算，随后释放座位。本局结束前不能重新加入此房间。';
  elements.leaveRoomModal.classList.remove('hidden');
  elements.cancelLeaveBtn.focus();
}

export function cancelLeaveRoom() {
  if (gameState.leavingRoom) return;
  elements.leaveRoomModal.classList.add('hidden');
  (elements.resultModal.classList.contains('hidden') ? elements.leaveRoomBtn : elements.resultLeaveBtn).focus();
}

/** @param {boolean} busy */
function setLeaveBusy(busy) {
  gameState.leavingRoom = busy;
  elements.confirmLeaveBtn.disabled = busy;
  elements.cancelLeaveBtn.disabled = busy;
  child(elements.confirmLeaveBtn, 'span').textContent = busy ? '正在退出…' : '退出房间';
}

export function leaveRoom() {
  if (!gameState.roomId || gameState.leavingRoom) return;
  const socket = gameState.socket;
  const roomId = gameState.roomId;
  if (!socket?.connected) {
    notify('连接中断，请等待重连后再退出房间');
    return;
  }
  setLeaveBusy(true);
  socket.timeout(5000).emit('leave-room', { roomId }, (error, response) => {
    if (gameState.socket !== socket || gameState.roomId !== roomId) return;
    setLeaveBusy(false);
    if (error || !response?.success) {
      notify(error ? '未收到退出确认，请重试' : response?.error || '退出失败，请重试');
      elements.confirmLeaveBtn.focus();
      return;
    }
    returnToLobby();
    notify('已退出房间');
  });
}

export function returnToLobby({ clearLastRoom = true } = {}) {
  clearCountdown();
  clearTimeout(gameState.noticeTimer);
  clearTimeout(gameState.bottomAnimationTimer);
  const { socket, sessionId, playerName, roomId } = gameState;
  Object.assign(gameState, createInitialGameState(), { sessionId, playerName });
  socket?.removeAllListeners();
  socket?.disconnect();
  if (clearLastRoom && localStorage.getItem('sanda1-last-room') === roomId) {
    localStorage.removeItem('sanda1-last-room');
  }
  const url = new URL(window.location.href);
  url.searchParams.delete('room');
  window.history.replaceState({}, '', url);
  setJoinBusy(false);
  setLeaveBusy(false);
  elements.gameScreen.classList.remove('active');
  elements.homeScreen.classList.add('active');
  elements.gameScreen.dataset.state = 'waiting';
  elements.roomIdInput.value = '';
  elements.chatInput.value = '';
  elements.joinRoomBtn.setAttribute('aria-expanded', 'false');
  elements.toggleHistoryBtn.setAttribute('aria-expanded', 'false');
  elements.toggleHistoryBtn.classList.remove('active');
  applyChatVisibility();
  for (const panel of [elements.joinRoomPanel, elements.resultModal, elements.leaveRoomModal,
    elements.bidPanel, elements.trumpPanel, elements.bottomCardsPanel, elements.bidHistory,
    elements.scorePanel, elements.trumpDisplay, elements.tableBottomDeck, elements.earlyFinishPanel,
    elements.playHistory]) panel.classList.add('hidden');
  for (const panel of [elements.myHand, elements.bottomCardsDisplay, elements.playedCardsArea,
    elements.bidList, elements.playHistoryList, elements.chatMessages, elements.resultContent]) panel.innerHTML = '';
  for (let seat = 0; seat < 4; seat += 1) clearSeatDisplay(seat);
  document.querySelectorAll('.player-seat').forEach(seat => seat.classList.remove('active'));
  elements.readyBtn.textContent = '准备';
  elements.readyBtn.disabled = false;
  elements.readyBtn.classList.remove('hidden');
  elements.teamScore.textContent = '0';
  elements.targetScore.textContent = '100';
  renderScoringCards([]);
  configurePlayButton('play');
  updateActionButton();
  window.accountLobby?.showLobby();
}

export function toggleReady() {
  const isReady = elements.readyBtn.textContent === '准备';
  gameState.socket?.emit('player-ready', isReady);
  elements.readyBtn.disabled = true;
  setTimeout(() => {
    elements.readyBtn.disabled = false;
  }, 1000);
}

export function copyInviteLink() {
  if (!gameState.roomId) return;
  const url = new URL(window.location.href);
  url.searchParams.set('room', gameState.roomId);
  navigator.clipboard.writeText(url.toString()).then(() => {
    child(elements.copyLinkBtn, 'span').textContent = '已复制';
    setTimeout(() => {
      child(elements.copyLinkBtn, 'span').textContent = '邀请好友';
    }, 2000);
  }).catch(() => notify(`复制失败，房间号：${gameState.roomId}`));
}
