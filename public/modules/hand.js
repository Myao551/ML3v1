import { gameState } from './game-state.js';
import { byId, elements, notify, escapeHtml, getSuitName } from './dom.js';
/** @typedef {import('../../src/game/cards').Card} Card */

export function updateActionButton() {
  const count = gameState.selectedCards.length;
  byId('selection-count').textContent = gameState.isExchanging ? `已选 ${count} / 8 张底牌` : `已选 ${count} 张`;
  const canPlay = gameState.currentState === 'playing' && gameState.currentPlayer === gameState.seat && !gameState.roundResolving;
  elements.hintBtn.classList.toggle('hidden', !canPlay);
  elements.hintBtn.disabled = !gameState.socket?.connected || !canPlay || !!gameState.hintRequest;
  elements.playBtn.classList.toggle('hidden', !gameState.isExchanging && !canPlay);
  elements.playBtn.disabled = !gameState.socket?.connected || (gameState.isExchanging ? count !== 8 : !canPlay || count === 0);
}

export function renderHand() {
  const scrollLeft = elements.myHand.scrollLeft;
  elements.myHand.innerHTML = '';
  // Reserve a complete last card and fan the others up to a readable minimum.
  const count = gameState.hand.length;
  elements.myHand.style.setProperty('--gaps', String(Math.max(1, count - 1)));
  elements.myHand.style.setProperty('--row-gaps', String(Math.max(0, Math.ceil(count / 2) - 1)));
  elements.myCardCount.textContent = String(gameState.hand.length);

  const selectedIds = new Set(gameState.selectedCards.map(card => card.id));
  gameState.hand.forEach((card, index) => {
    const cardEl = createCardElement(card, index);
    cardEl.classList.toggle('selected', selectedIds.has(card.id));
    cardEl.setAttribute('aria-pressed', String(selectedIds.has(card.id)));
    elements.myHand.appendChild(cardEl);
  });
  elements.myHand.scrollLeft = scrollLeft;
  updateActionButton();
}

// 创建牌元素
/** @param {string} suit */
export function getSuitSymbol(suit) {
  /** @type {Record<string, string>} */
  const symbols = { hearts: '\u2665', diamonds: '\u2666', clubs: '\u2663', spades: '\u2660' };
  return symbols[suit] || '';
}

/** @param {Card} card */
export function getCardColorClass(card) {
  return card.suit === 'hearts' || card.suit === 'diamonds' || card.rank === 'big' ? 'red' : 'black';
}

/** @param {Card} card @param {number} [index] */
export function createCardElement(card, index) {
  const cardEl = document.createElement('button');
  cardEl.type = 'button';
  cardEl.setAttribute('aria-pressed', 'false');
  cardEl.setAttribute('aria-label', card.suit === 'joker'
    ? (card.rank === 'big' ? '大王' : '小王')
    : `${getSuitName(card.suit)} ${card.rank}`);
  cardEl.className = `card ${card.suit} ${getCardColorClass(card)}`;
  cardEl.dataset.cardId = card.id;
  if (index !== undefined) cardEl.dataset.index = String(index);

  if (card.suit === 'joker') {
    const isBigJoker = card.rank === 'big';
    cardEl.classList.add('joker', isBigJoker ? 'big-joker' : 'small-joker');
    cardEl.innerHTML = `
      <span class="joker-crown">${isBigJoker ? '\u2605' : '\u25c6'}</span>
      <span class="joker-letter">${isBigJoker ? '\u5927\u738b' : '\u5c0f\u738b'}</span>
      <span class="joker-name">${isBigJoker ? '\u5927\u738b' : '\u5c0f\u738b'}</span>
    `;
  } else {
    const suitSymbol = getSuitSymbol(card.suit);
    cardEl.innerHTML = `
      <span class="corner top"><b>${escapeHtml(card.rank)}</b><span>${suitSymbol}</span></span>
      <span class="rank">${escapeHtml(card.rank)}</span>
      <span class="suit">${suitSymbol}</span>
      <span class="corner bottom"><b>${escapeHtml(card.rank)}</b><span>${suitSymbol}</span></span>
    `;
  }

  if (card.isTrump || isClientTrumpCard(card)) {
    cardEl.classList.add('trump');
  }

  cardEl.addEventListener('click', () => toggleCardSelection(card, cardEl));

  return cardEl;
}

/** @param {Card} card @param {HTMLButtonElement} cardEl */
function toggleCardSelection(card, cardEl) {
  const cardId = card.id || cardEl.dataset.cardId;
  const index = gameState.selectedCards.findIndex(c => c.id === cardId);

  if (index === -1) {
    gameState.selectedCards.push(card);
    cardEl.classList.add('selected');
  } else {
    gameState.selectedCards.splice(index, 1);
    cardEl.classList.remove('selected');
  }

  cardEl.setAttribute('aria-pressed', String(cardEl.classList.contains('selected')));
  updateActionButton();
}

function hintStateKey() {
  return JSON.stringify([gameState.roomId, gameState.currentState, gameState.currentPlayer,
    gameState.roundResolving, gameState.hand.map(card => card.id), gameState.currentRound,
    gameState.selectedCards.map(card => card.id)]);
}

export function suggestPlay() {
  const socket = gameState.socket;
  if (!socket?.connected || gameState.hintRequest || gameState.currentState !== 'playing' ||
      gameState.currentPlayer !== gameState.seat || gameState.roundResolving) return;
  const request = { key: hintStateKey() };
  gameState.hintRequest = request;
  updateActionButton();
  socket.timeout(5000).emit('suggest-play', (error, response) => {
    if (gameState.socket !== socket || gameState.hintRequest !== request) return;
    gameState.hintRequest = null;
    updateActionButton();
    // Ignore delayed replies after a turn, hand, room or manual selection changed.
    if (request.key !== hintStateKey()) return;
    if (error || !response?.success) { notify(error ? '提示超时，请重试' : response?.error || '提示暂不可用'); return; }
    const ids = new Set(response.cardIds);
    if (!ids.size || ![...ids].every(id => gameState.hand.some(card => card.id === id))) return;
    gameState.selectedCards = gameState.hand.filter(card => ids.has(card.id));
    renderHand();
  });
}

function playCards() {
  if (gameState.selectedCards.length === 0) return;

  // 验证出牌规则
  const validation = validatePlay(gameState.selectedCards);
  if (!validation.valid) {
    notify(validation.message || '出牌无效');
    return;
  }

  if (gameState.currentState !== 'playing' || gameState.currentPlayer !== gameState.seat) return;
  gameState.socket?.emit('play-cards', gameState.selectedCards.map(card => card.id));
}

// 验证出牌规则
/** @param {Card} card */
export function isClientTrumpCard(card) {
  return card.suit === 'joker' || card.rank === '2' || card.rank === '7' || (!gameState.isNoTrump && card.suit === gameState.trumpSuit);
}

/** @param {Card[]} cards */
export function validatePlay(cards) {
  if (gameState.currentRound.length && cards.length !== gameState.currentRound[0].cards.length) {
    return { valid: false, message: `本轮必须出 ${gameState.currentRound[0].cards.length} 张牌` };
  }
  // Authoritative rules are applied on the server; do not duplicate them here.
  return { valid: true };
}

export function handlePlayBtnClick() {
  const action = elements.playBtn.dataset.action || 'play';
  if (action === 'exchange') {
    confirmExchangeSelection();
    return;
  }
  playCards();
}

/** @param {'play' | 'exchange'} action */
export function configurePlayButton(action) {
  elements.playBtn.dataset.action = action;
  elements.playBtn.textContent = action === 'exchange' ? '\u786e\u5b9a\u5e95\u724c' : '\u51fa\u724c';
}

function confirmExchangeSelection() {
  const selectedCards = gameState.selectedCards;
  if (selectedCards.length !== 8) {
    notify(`\u8bf7\u9009\u62e9 8 \u5f20\u724c\u4f5c\u4e3a\u5e95\u724c\uff0c\u5f53\u524d\u9009\u62e9\u4e86 ${selectedCards.length} \u5f20\u3002`);
    return;
  }

  gameState.socket?.emit('finish-exchange', selectedCards.map(card => card.id));
}
