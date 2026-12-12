import { gameState } from './game-state.js';
import { child, elements, escapeHtml } from './dom.js';
import { addChatMessage } from './chat.js';
import { updateActionButton, getSuitSymbol, getCardColorClass, isClientTrumpCard } from './hand.js';
/** @typedef {import('../../src/game/types').RoomSnapshot} RoomSnapshot */
/** @typedef {import('../../src/game/cards').Card} Card */

/** @param {number} seatIndex */
export function getSeatElement(seatIndex) {
  const relativeSeat = (seatIndex - gameState.seat + 4) % 4;
  const seatSelectors = ['.player-seat.bottom', '.player-seat.right', '.player-seat.top', '.player-seat.left'];
  return /** @type {HTMLElement | null} */ (document.querySelector(seatSelectors[relativeSeat]));
}

/** @param {number} seatIndex @param {RoomSnapshot["players"][number]} player */
export function updateSeatDisplay(seatIndex, player) {
  const seatEl = getSeatElement(seatIndex);

  if (seatEl) {
    child(seatEl, '.player-name').textContent = player.name;
    child(seatEl, '.player-avatar').textContent = (player.name[0] || '?').toUpperCase();
    child(seatEl, '.player-cards').textContent = String(player.cardCount ?? 0);
    updatePlayerScoreBadge(seatEl, player.settlementScore || 0);

    seatEl.classList.toggle('disconnected', !!player.disconnected);
    if (player.disconnected) {
      child(seatEl, '.player-status').textContent = player.leftRoom ? '已退出 · 托管' : '离线 · 托管';
    } else if (player.isReady) {
      child(seatEl, '.player-status').textContent = '已准备';
    } else if (player.isDealer) {
      child(seatEl, '.player-status').textContent = '庄家';
      seatEl.classList.add('dealer');
    } else {
      child(seatEl, '.player-status').textContent = '';
      seatEl.classList.remove('dealer');
    }

    seatEl.classList.toggle('dealer', !!player.isDealer);
    updateDealerBadge(seatEl, !!player.isDealer);
    seatEl.dataset.playerId = player.id;
  }
}

/** @param {number} seatIndex */
export function clearSeatDisplay(seatIndex) {
  const seatEl = getSeatElement(seatIndex);

  if (seatEl) {
    child(seatEl, '.player-name').textContent = '等待中';
    child(seatEl, '.player-avatar').textContent = '?';
    child(seatEl, '.player-cards').textContent = '0';
    child(seatEl, '.seat-play-pile').innerHTML = '';
    child(seatEl, '.player-status').textContent = '';
    seatEl.classList.remove('dealer');
    updateDealerBadge(seatEl, false);
    updatePlayerScoreBadge(seatEl, 0);
    seatEl.classList.remove('disconnected');
    delete seatEl.dataset.playerId;
  }
}

/** @param {Element} seatEl @param {boolean} isDealer */
function updateDealerBadge(seatEl, isDealer) {
  let badge = seatEl.querySelector('.dealer-badge');
  if (isDealer && !badge) {
    badge = document.createElement('div');
    badge.className = 'dealer-badge';
    badge.textContent = '\u5e84';
    seatEl.appendChild(badge);
  } else if (!isDealer && badge) {
    badge.remove();
  }
}

/** @param {Element} seatEl @param {number} score */
function updatePlayerScoreBadge(seatEl, score) {
  let scoreEl = seatEl.querySelector('.player-score-badge');
  if (!scoreEl) {
    scoreEl = document.createElement('div');
    scoreEl.className = 'player-score-badge';
    const cardsEl = seatEl.querySelector('.player-cards');
    if (cardsEl) {
      seatEl.insertBefore(scoreEl, cardsEl);
    } else {
      seatEl.appendChild(scoreEl);
    }
  }

  scoreEl.textContent = formatSignedScore(score);
  scoreEl.classList.toggle('positive', score > 0);
  scoreEl.classList.toggle('negative', score < 0);
}

/** @param {number} score */
function formatSignedScore(score) {
  const value = Number(score) || 0;
  return value > 0 ? `+${value}` : `${value}`;
}

/** @param {number} playerIndex @param {Card[]} cards */
export function showPlayedCards(playerIndex, cards, recordHistory = true) {
  const playerName = gameState.players[playerIndex]?.name || '玩家';

  // 显示在桌面中央
  const playContainer = document.createElement('div');
  playContainer.className = 'play-container';
  playContainer.innerHTML = `<span class="player-label">${escapeHtml(playerName)}</span>`;

  const cardsContainer = document.createElement('div');
  cardsContainer.className = 'played-cards-container';

  cards.forEach(card => {
    const cardEl = createPlayedCardElement(card);
    cardsContainer.appendChild(cardEl);
  });

  playContainer.appendChild(cardsContainer);
  elements.playedCardsArea.appendChild(playContainer);
  renderSeatPlayPile(playerIndex, cards);

  // 添加到出牌记录
  if (recordHistory) addPlayHistory(playerName, cards);

  // 记录到当前轮次
  gameState.currentRound.push({
    player: playerIndex,
    cards: cards,
    isDealer: gameState.players[playerIndex]?.isDealer
  });
}

// 添加出牌记录
/** @param {string} playerName @param {Card[]} cards */
function addPlayHistory(playerName, cards) {
  elements.playHistory.classList.toggle('hidden', !gameState.playHistoryVisible);
  elements.playHistoryList.querySelectorAll('.latest').forEach(item => item.classList.remove('latest'));

  const item = document.createElement('div');
  item.className = 'play-history-item latest';

  const nameSpan = document.createElement('span');
  nameSpan.className = 'player-name';
  nameSpan.textContent = playerName;
  item.appendChild(nameSpan);

  const countSpan = document.createElement('span');
  countSpan.className = 'card-count';
  countSpan.textContent = `${cards.length}\u5f20`;
  item.appendChild(countSpan);

  const cardsDiv = document.createElement('div');
  cardsDiv.className = 'cards';

  cards.forEach(card => {
    cardsDiv.appendChild(createMiniCardElement(card));
  });

  item.appendChild(cardsDiv);
  elements.playHistoryList.insertBefore(item, elements.playHistoryList.firstChild);

  while (elements.playHistoryList.children.length > 20) {
    elements.playHistoryList.removeChild(elements.playHistoryList.children[20]);
  }
}

/** @param {Card} card */
function createMiniCardElement(card) {
  const miniCard = document.createElement('div');
  miniCard.className = `card-mini ${getCardColorClass(card)}`;
  if (card.isTrump || isClientTrumpCard(card)) {
    miniCard.classList.add('trump-mini');
  }
  if (card.suit === 'joker') {
    miniCard.classList.add('joker-mini');
    miniCard.textContent = card.rank === 'big' ? '\u5927\u738b' : '\u5c0f\u738b';
  } else {
    miniCard.textContent = `${card.rank}${getSuitSymbol(card.suit)}`;
  }
  return miniCard;
}

/** @param {Card} card */
function createPlayedCardElement(card) {
  const cardEl = document.createElement('div');
  cardEl.className = `played-card ${card.suit} ${getCardColorClass(card)}`;
  if (card.isTrump || isClientTrumpCard(card)) {
    cardEl.classList.add('trump');
  }

  if (card.suit === 'joker') {
    const isBigJoker = card.rank === 'big';
    cardEl.classList.add('joker', isBigJoker ? 'big-joker' : 'small-joker');
    cardEl.innerHTML = `
      <span class="joker-crown">${isBigJoker ? '\u2605' : '\u25c6'}</span>
      <span class="joker-name">${isBigJoker ? '\u5927\u738b' : '\u5c0f\u738b'}</span>
    `;
  } else {
    const suitSymbol = getSuitSymbol(card.suit);
    cardEl.innerHTML = `
      <span class="rank">${escapeHtml(card.rank)}</span>
      <span class="suit">${suitSymbol}</span>
    `;
  }

  return cardEl;
}

/** @param {number} playerIndex @param {{silent?:boolean}} [options] */
export function updateCurrentPlayer(playerIndex, options = {}) {
  document.querySelectorAll('.player-seat').forEach(seat => {
    seat.classList.remove('active');
  });

  const seatEl = getSeatElement(playerIndex);

  if (seatEl) {
    seatEl.classList.add('active');
  }

  updateActionButton();
  if (!options.silent && playerIndex === gameState.seat) {
    addChatMessage('\u7cfb\u7edf', '\u8f6e\u5230\u4f60\u4e86\uff01');
  }
}

/** @param {number} playerIndex @param {number} count */
export function updatePlayerCardCount(playerIndex, count) {
  const seatEl = getSeatElement(playerIndex);

  if (seatEl) {
    child(seatEl, '.player-cards').textContent = String(count);
  }
}

export function togglePlayHistory() {
  gameState.playHistoryVisible = !gameState.playHistoryVisible;
  elements.playHistory.classList.toggle('hidden', !gameState.playHistoryVisible);
  elements.toggleHistoryBtn.classList.toggle('active', gameState.playHistoryVisible);
  elements.toggleHistoryBtn.setAttribute('aria-expanded', String(gameState.playHistoryVisible));
}

export function clearSeatPlayPiles() {
  document.querySelectorAll('.seat-play-pile').forEach(pile => {
    pile.innerHTML = '';
  });
}

/** @param {number} playerIndex @param {Card[]} cards */
function renderSeatPlayPile(playerIndex, cards) {
  const seatEl = getSeatElement(playerIndex);
  if (!seatEl) return;
  const pile = child(seatEl, '.seat-play-pile');
  const group = document.createElement('div');
  group.className = 'seat-play-group';
  cards.forEach(card => {
    const mini = createMiniCardElement(card);
    group.appendChild(mini);
  });
  pile.appendChild(group);
}

/** @param {Card[]} cards */
export function renderScoringCards(cards) {
  gameState.scoringCards = cards || [];
  if (!elements.scoringCardsPanel) return;
  elements.scoringCardsPanel.innerHTML = '';
  if (!gameState.scoringCards.length) {
    elements.scoringCardsPanel.textContent = '得分牌：无';
    return;
  }
  const label = document.createElement('span');
  label.className = 'scoring-label';
  label.textContent = '得分牌';
  elements.scoringCardsPanel.appendChild(label);
  const list = document.createElement('div');
  list.className = 'scoring-card-list';
  gameState.scoringCards.forEach(card => list.appendChild(createMiniCardElement(card)));
  elements.scoringCardsPanel.appendChild(list);
}

export function showTableBottomDeck() {
  if (!elements.tableBottomDeck) return;
  clearTimeout(gameState.bottomAnimationTimer);
  elements.tableBottomDeck.classList.remove('hidden', 'move-to-bottom', 'move-to-right', 'move-to-top', 'move-to-left');
  elements.tableBottomDeck.innerHTML = '';
  for (let i = 0; i < 8; i++) {
    const back = document.createElement('div');
    back.className = 'bottom-card-back';
    elements.tableBottomDeck.appendChild(back);
  }
}

/** @param {number} dealerIndex */
export function animateBottomDeckToDealer(dealerIndex) {
  if (!elements.tableBottomDeck) return;
  const relativeSeat = (dealerIndex - gameState.seat + 4) % 4;
  const directionClasses = ['move-to-bottom', 'move-to-right', 'move-to-top', 'move-to-left'];
  elements.tableBottomDeck.classList.remove('move-to-bottom', 'move-to-right', 'move-to-top', 'move-to-left');
  elements.tableBottomDeck.classList.add(directionClasses[relativeSeat] || 'move-to-top');
  clearTimeout(gameState.bottomAnimationTimer);
  gameState.bottomAnimationTimer = setTimeout(() => {
    elements.tableBottomDeck.classList.add('hidden');
    elements.tableBottomDeck.classList.remove('move-to-bottom', 'move-to-right', 'move-to-top', 'move-to-left');
  }, 700);
}
