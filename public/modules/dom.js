import { gameState } from './game-state.js';

/** @param {string} id */
export function byId(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node;
}

/** @param {ParentNode} parent @param {string} selector */
export function child(parent, selector) {
  const node = parent.querySelector(selector);
  if (!node) throw new Error(`Missing ${selector}`);
  return node;
}

// DOM元素
export const elements = {
  homeScreen: byId('home-screen'),
  gameScreen: byId('game-screen'),
  createRoomBtn: /** @type {HTMLButtonElement} */ (byId('create-room-btn')),
  quickJoinBtn: /** @type {HTMLButtonElement} */ (byId('quick-join-btn')),
  hintBtn: /** @type {HTMLButtonElement} */ (byId('hint-btn')),
  joinRoomBtn: /** @type {HTMLButtonElement} */ (byId('join-room-btn')),
  joinRoomPanel: byId('join-room-panel'),
  roomIdInput: /** @type {HTMLInputElement} */ (byId('room-id')),
  confirmJoinBtn: /** @type {HTMLButtonElement} */ (byId('confirm-join-btn')),
  rulesModal: byId('rules-modal'),
  showRulesBtn: /** @type {HTMLButtonElement} */ (byId('show-rules')),
  closeRulesBtn: /** @type {HTMLButtonElement} */ (child(document, '#rules-modal .close-btn')),
  roomIdDisplay: byId('room-id-display'),
  copyLinkBtn: /** @type {HTMLButtonElement} */ (byId('copy-link-btn')),
  leaveRoomBtn: /** @type {HTMLButtonElement} */ (byId('leave-room-btn')),
  resultLeaveBtn: /** @type {HTMLButtonElement} */ (byId('result-leave-btn')),
  leaveRoomModal: byId('leave-room-modal'),
  leaveRoomMessage: byId('leave-room-message'),
  cancelLeaveBtn: /** @type {HTMLButtonElement} */ (byId('cancel-leave-btn')),
  confirmLeaveBtn: /** @type {HTMLButtonElement} */ (byId('confirm-leave-btn')),
  toggleHistoryBtn: /** @type {HTMLButtonElement} */ (byId('toggle-history-btn')),
  toggleChatBtn: /** @type {HTMLButtonElement} */ (byId('toggle-chat-btn')),
  gameStatus: byId('game-status'),
  trumpDisplay: byId('trump-display'),
  countdownDisplay: byId('countdown-display'),
  readyBtn: /** @type {HTMLButtonElement} */ (byId('ready-btn')),
  playBtn: /** @type {HTMLButtonElement} */ (byId('play-btn')),
  myHand: byId('my-hand'),
  myName: byId('my-name'),
  myCardCount: byId('my-card-count'),
  myStatus: byId('my-status'),
  bidPanel: byId('bid-panel'),
  bidButtons: /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('.bid-btn')),
  passBtn: /** @type {HTMLButtonElement} */ (byId('pass-btn')),
  trumpPanel: byId('trump-panel'),
  suitButtons: /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('.suit-btn')),
  bottomCardsPanel: byId('bottom-cards-panel'),
  bottomCardsDisplay: byId('bottom-cards'),
  confirmExchangeBtn: /** @type {HTMLButtonElement} */ (byId('confirm-exchange-btn')),
  bidHistory: byId('bid-history'),
  bidList: byId('bid-list'),
  playedCardsArea: byId('played-cards'),
  scorePanel: byId('score-panel'),
  teamScore: byId('team-score'),
  targetScore: byId('target-score'),
  scoringCardsPanel: byId('scoring-cards-panel'),
  settlementDisplay: byId('settlement-display'),
  baseScoreInput: /** @type {HTMLInputElement} */ (byId('base-score-input')),
  levelScoreInput: /** @type {HTMLInputElement} */ (byId('level-score-input')),
  tableBottomDeck: byId('table-bottom-deck'),
  chatBox: byId('chat-box'),
  chatInput: /** @type {HTMLInputElement} */ (byId('chat-input')),
  sendBtn: /** @type {HTMLButtonElement} */ (byId('send-btn')),
  chatMessages: byId('chat-messages'),
  resultModal: byId('result-modal'),
  resultTitle: byId('result-title'),
  resultContent: byId('result-content'),
  nextGameBtn: /** @type {HTMLButtonElement} */ (byId('next-game-btn')),
  playHistory: byId('play-history'),
  playHistoryList: byId('play-history-list'),
  earlyFinishPanel: byId('early-finish-panel'),
  earlyFinishText: byId('early-finish-text'),
  earlyFinishBtn: /** @type {HTMLButtonElement} */ (byId('early-finish-btn'))
};

/** @param {string} message */
export function notify(message) {
  const toast = byId('game-notice');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(gameState.noticeTimer);
  gameState.noticeTimer = setTimeout(() => toast.classList.add('hidden'), 4000);
}

/** @param {string} text */
export function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/** @param {string} suit */
export function getSuitName(suit) {
  /** @type {Record<string, string>} */
  const names = {
    spades: '\u9ed1\u6843',
    hearts: '\u7ea2\u6843',
    clubs: '\u6885\u82b1',
    diamonds: '\u65b9\u7247'
  };
  return names[suit] || suit;
}
