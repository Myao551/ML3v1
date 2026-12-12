import { gameState } from './game-state.js';
import { child, elements } from './dom.js';
import { clearCountdown } from './countdown.js';
import { addChatMessage } from './chat.js';
import { updateActionButton, renderHand, createCardElement, configurePlayButton } from './hand.js';
import { getSeatElement } from './table.js';
/** @typedef {import('../../src/game/types').RoomSnapshot} RoomSnapshot */
/** @typedef {import('../../src/game/cards').Card} Card */
/** @typedef {import('../../src/events').Payloads} Payloads */

// 叫分
/** @param {number | 'pass'} bid */
export function placeBid(bid) {
  gameState.socket?.emit('place-bid', bid);
  elements.bidPanel.classList.add('hidden');
}

// 更新叫分按钮
/** @param {number} currentBid */
function updateBidButtons(currentBid) {
  elements.bidButtons.forEach(btn => {
    const bid = Number(btn.dataset.bid);
    btn.disabled = bid >= currentBid;
  });
}

// 更新叫分显示
/** @param {number} bidderIndex */
export function updateCurrentBidder(bidderIndex, silent = false) {
  const currentPlayer = gameState.players[bidderIndex];
  if (currentPlayer && currentPlayer.id === gameState.playerId) {
    elements.bidPanel.classList.remove('hidden');
    if (!silent) addChatMessage('系统', '轮到你了，请叫分！');
  } else {
    elements.bidPanel.classList.add('hidden');
  }

  // 高亮显示当前叫分者
  document.querySelectorAll('.player-seat').forEach(seat => seat.classList.remove('active'));
  const seatEl = getSeatElement(bidderIndex);
  if (seatEl) seatEl.classList.add('active');
}

/** @param {RoomSnapshot["bidHistory"]} history */
export function renderBidHistory(history) {
  elements.bidList.innerHTML = '';
  for (const bid of history) {
    const li = document.createElement('li');
    li.textContent = `${bid.player}: ${bid.bid === 'pass' ? '不叫' : bid.bid}`;
    elements.bidList.appendChild(li);
  }
}

/** @param {Payloads['bid-update']} data */
export function updateBidDisplay(data, silent = false) {
  elements.targetScore.textContent = String(data.currentBid);
  updateBidButtons(data.hasValidBid ? data.currentBid : 105);
  gameState.currentBidder = data.currentBidder;

  renderBidHistory(data.bidHistory);

  // 检查是否轮到自己（只有在叫分阶段才显示叫分面板）
  if (data.state === 'bidding') {
    updateCurrentBidder(data.currentBidder, silent);
  } else {
    // 其他阶段隐藏叫分面板
    elements.bidPanel.classList.add('hidden');
  }
}

// 选择主牌
/** @param {string | null} suit @param {boolean} isNoTrump */
export function chooseTrump(suit, isNoTrump) {
  gameState.socket?.emit('choose-trump', suit, isNoTrump);
  elements.trumpPanel.classList.add('hidden');
}

// 更新主牌显示
/** @param {string | null} suit @param {boolean} isNoTrump */
export function updateTrumpDisplay(suit, isNoTrump) {
  elements.trumpDisplay.classList.remove('hidden');
  elements.trumpDisplay.dataset.suit = isNoTrump ? 'notrump' : suit || '';
  if (isNoTrump) {
    elements.trumpDisplay.textContent = '无主';
  } else {
    if (!suit) return;
    /** @type {Record<string, {symbol: string; name: string; color: string}>} */
    const suitInfo = {
      spades: { symbol: '\u2660', name: '\u9ed1\u6843', color: '#111827' },
      hearts: { symbol: '\u2665', name: '\u7ea2\u6843', color: '#dc2626' },
      clubs: { symbol: '\u2663', name: '\u6885\u82b1', color: '#166534' },
      diamonds: { symbol: '\u2666', name: '\u65b9\u7247', color: '#d97706' }
    };
    const info = suitInfo[suit];
    if (!info) return;
    elements.trumpDisplay.innerHTML = `<span class="trump-symbol">${info.symbol}</span><span>\u4e3b\u724c\uff1a${info.name}</span>`;
  }
}

/** @param {Card[]} cards */
export function showBottomCards(cards) {
  elements.bottomCardsDisplay.innerHTML = '';
  cards.forEach(card => {
    const cardEl = createCardElement(card);
    cardEl.classList.add('bottom-preview-card');
    cardEl.disabled = true;
    elements.bottomCardsDisplay.appendChild(cardEl);
  });
  child(elements.bottomCardsPanel, 'h3').textContent = '\u5e95\u724c\uff08\u67e5\u770b\uff09';
  elements.bottomCardsPanel.classList.remove('hidden');
}

/** @param {Card[]} cards */
function sortClientHand(cards) {
  /** @type {Record<string, number>} */
  const rankOrder = { big: 100, small: 99, '2': 97, '7': 98, A: 14, K: 13, Q: 12, J: 11, '10': 10, '9': 9, '8': 8, '6': 6, '5': 5, '4': 4, '3': 3 };
  /** @type {Record<string, number>} */
  const suitOrder = { spades: 4, hearts: 3, clubs: 2, diamonds: 1, joker: 5 };

  return [...cards].sort((a, b) => {
    if (a.rank === 'big') return -1;
    if (b.rank === 'big') return 1;
    if (a.rank === 'small') return -1;
    if (b.rank === 'small') return 1;

    const aIsConstantTrump = a.rank === '7' || a.rank === '2';
    const bIsConstantTrump = b.rank === '7' || b.rank === '2';
    if (aIsConstantTrump && !bIsConstantTrump) return -1;
    if (!aIsConstantTrump && bIsConstantTrump) return 1;
    if (aIsConstantTrump && bIsConstantTrump) {
      if (a.rank !== b.rank) return (rankOrder[b.rank] || 0) - (rankOrder[a.rank] || 0);
      return (suitOrder[b.suit] || 0) - (suitOrder[a.suit] || 0);
    }

    if (a.suit !== b.suit) return (suitOrder[b.suit] || 0) - (suitOrder[a.suit] || 0);
    return (rankOrder[b.rank] || 0) - (rankOrder[a.rank] || 0);
  });
}

/** @param {Payloads['exchange-cards']} payload */
export function showExchangePanel(payload) {
  clearCountdown();

  gameState.isExchanging = true;
  gameState.bottomCards = [];
  gameState.selectedCards = [];
  gameState.hand = sortClientHand(payload.hand);
  renderHand();

  addChatMessage('\u7cfb\u7edf', '\u5e95\u724c\u5df2\u52a0\u5165\u4f60\u7684\u624b\u724c\uff0c\u8bf7\u9009\u62e9 8 \u5f20\u4f5c\u4e3a\u65b0\u5e95\u724c\u3002');

  configurePlayButton('exchange');
  updateActionButton();
}
