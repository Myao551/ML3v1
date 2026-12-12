import { AccountLobby } from './account-lobby.js';
import { gameState } from './modules/game-state.js';
import { byId, elements } from './modules/dom.js';
import { toggleChatBox, applyChatVisibility, sendChatMessage } from './modules/chat.js';
import { renderHand, suggestPlay, handlePlayBtnClick, configurePlayButton } from './modules/hand.js';
import { togglePlayHistory, clearSeatPlayPiles, renderScoringCards } from './modules/table.js';
import { placeBid, chooseTrump } from './modules/bidding.js';
import { voteEndGame } from './modules/settlement.js';
import { createRoom, joinRoom, quickJoinRoom, requestLeaveRoom, cancelLeaveRoom, leaveRoom, returnToLobby, toggleReady, copyInviteLink } from './modules/session.js';

// 初始化
function init() {
  // 检查URL参数
  const urlParams = new URLSearchParams(window.location.search);
  const roomIdFromUrl = urlParams.get('room');

  if (roomIdFromUrl) {
    elements.roomIdInput.value = roomIdFromUrl;
    elements.joinRoomPanel.classList.remove('hidden');
    elements.joinRoomBtn.setAttribute('aria-expanded', 'true');
  }

  // 事件监听
  elements.createRoomBtn.addEventListener('click', createRoom);
  elements.quickJoinBtn.addEventListener('click', quickJoinRoom);
  elements.hintBtn.addEventListener('click', suggestPlay);
  elements.joinRoomBtn.addEventListener('click', () => {
    elements.joinRoomPanel.classList.toggle('hidden');
    const expanded = !elements.joinRoomPanel.classList.contains('hidden');
    elements.joinRoomBtn.setAttribute('aria-expanded', String(expanded));
    if (expanded) elements.roomIdInput.focus();
  });
  elements.confirmJoinBtn.addEventListener('click', joinRoom);
  elements.showRulesBtn.addEventListener('click', (e) => {
    e.preventDefault();
    elements.rulesModal.classList.remove('hidden');
    elements.closeRulesBtn.focus();
  });
  elements.closeRulesBtn.addEventListener('click', () => {
    elements.rulesModal.classList.add('hidden');
    elements.showRulesBtn.focus();
  });
  elements.readyBtn.addEventListener('click', toggleReady);
  elements.playBtn.addEventListener('click', handlePlayBtnClick);
  elements.passBtn.addEventListener('click', () => placeBid('pass'));
  elements.copyLinkBtn.addEventListener('click', copyInviteLink);
  elements.leaveRoomBtn.addEventListener('click', requestLeaveRoom);
  elements.resultLeaveBtn.addEventListener('click', requestLeaveRoom);
  elements.cancelLeaveBtn.addEventListener('click', cancelLeaveRoom);
  elements.confirmLeaveBtn.addEventListener('click', leaveRoom);
  elements.leaveRoomModal.addEventListener('click', event => {
    if (event.target === elements.leaveRoomModal) cancelLeaveRoom();
  });
  elements.leaveRoomModal.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancelLeaveRoom();
    if (event.key === 'Tab') {
      event.preventDefault();
      if (!gameState.leavingRoom) {
        (document.activeElement === elements.cancelLeaveBtn ? elements.confirmLeaveBtn : elements.cancelLeaveBtn).focus();
      }
    }
  });
  elements.toggleHistoryBtn.addEventListener('click', togglePlayHistory);
  elements.toggleChatBtn.addEventListener('click', toggleChatBox);
  applyChatVisibility();
  window.matchMedia?.('(max-width: 768px), (max-width: 1100px) and (max-height: 600px)').addEventListener('change', event => {
    if (event.matches) { gameState.chatVisible = false; applyChatVisibility(); }
  });
  elements.sendBtn.addEventListener('click', sendChatMessage);
  elements.earlyFinishBtn.addEventListener('click', voteEndGame);
  byId('clear-selection-btn').addEventListener('click', () => { gameState.selectedCards = []; renderHand(); });
  elements.chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendChatMessage();
  });
  elements.nextGameBtn.addEventListener('click', () => {
    elements.resultModal.classList.add('hidden');
    elements.readyBtn.classList.remove('hidden');
    elements.readyBtn.textContent = '准备';
    elements.readyBtn.disabled = false;
    elements.settlementDisplay.classList.remove('hidden');
    gameState.scoringCards = [];
    renderScoringCards([]);
    clearSeatPlayPiles();
    elements.tableBottomDeck.classList.add('hidden');
    // 恢复出牌按钮的事件绑定
    configurePlayButton('play');
  });

  // 叫分按钮
  elements.bidButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const bid = Number(btn.dataset.bid);
      placeBid(bid);
    });
  });

  // 主牌选择按钮
  elements.suitButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const suit = btn.dataset.suit || '';
      chooseTrump(suit === 'notrump' ? null : suit, suit === 'notrump');
    });
  });

  // 关闭模态框
  window.addEventListener('click', (e) => {
    if (e.target === elements.rulesModal) {
      elements.rulesModal.classList.add('hidden');
      elements.showRulesBtn.focus();
    }
  });
  elements.rulesModal.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      elements.rulesModal.classList.add('hidden');
      elements.showRulesBtn.focus();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      elements.closeRulesBtn.focus();
    }
  });

  window.accountLobby = new AccountLobby({
    onAuthenticated(user) {
      gameState.playerName = user.displayName;
      gameState.sessionId = user.id;
      const invitedRoom = new URLSearchParams(window.location.search).get('room');
      if (invitedRoom) { elements.roomIdInput.value = invitedRoom; joinRoom(); }
    },
    onJoin(roomId) { elements.roomIdInput.value = roomId; joinRoom(); },
    onAuthLost() { returnToLobby(); }
  });
  window.accountLobby.start();
}

document.addEventListener('DOMContentLoaded', init);
