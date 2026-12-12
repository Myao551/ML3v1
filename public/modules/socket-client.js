import { gameState } from './game-state.js';
import { elements, notify, getSuitName } from './dom.js';
import { startCountdown, clearCountdown } from './countdown.js';
import { addChatMessage } from './chat.js';
import { updateActionButton, renderHand } from './hand.js';
import { showPlayedCards, updateCurrentPlayer, updatePlayerCardCount, clearSeatPlayPiles, renderScoringCards, animateBottomDeckToDealer } from './table.js';
import { updateCurrentBidder, updateBidDisplay, updateTrumpDisplay, showBottomCards, showExchangePanel } from './bidding.js';
import { showRoundResult, showEarlyFinishPanel, updateEarlyFinishVotes, showAllPassLoser, showGameResult } from './settlement.js';
import { applyRoomSnapshot } from './room-view.js';

/** @param {import('../../src/client').GameSocket} socket */
export function bindGameEvents(socket) {
  socket.on('room-update', applyRoomSnapshot);

  /** @param {import('../../src/game/cards').Card[]} cards */
  function receiveHand(cards) {
    gameState.hand = cards;
    gameState.selectedCards = gameState.selectedCards.filter(c => cards.some(item => item.id === c.id));
    renderHand();
  }
  socket.on('deal-cards', cards => {
    receiveHand(cards);
    addChatMessage('系统', '游戏开始，你已收到手牌');
  });
  socket.on('hand-sorted', receiveHand);

  // Phase rendering comes from the snapshot. These messages only announce live transitions.
  socket.on('game-started', data => {
    elements.readyBtn.disabled = false;
    if (data.currentBidder === gameState.seat) addChatMessage('系统', '轮到你了，请叫分！');
  });

  socket.on('bid-update', (data) => {
    updateBidDisplay(data);
  });

  socket.on('show-bottom-cards', (cards) => {
    gameState.bottomCards = cards;
    showBottomCards(cards);
  });
  socket.on('bottom-to-dealer', (data) => {
    animateBottomDeckToDealer(data.dealer);
  });

  socket.on('trump-chosen', (data) => {
    gameState.trumpSuit = data.trumpSuit;
    gameState.isNoTrump = data.isNoTrump;
    updateTrumpDisplay(data.trumpSuit, data.isNoTrump);
    renderHand();
    addChatMessage('系统', `${gameState.players[data.dealer].name} 选择了 ${data.isNoTrump ? '无主' : getSuitName(data.trumpSuit || '')}`);
  });

  // 底牌交换：底牌加入手牌，选择8张作为新底牌
  socket.on('exchange-cards', (payload) => {
    showExchangePanel(payload);
  });

  // 等待庄家叫主
  socket.on('waiting-trump', (data) => {
    if (data.dealer !== gameState.seat) {
      addChatMessage('系统', '等待庄家选择主牌...');
    }
  });

  // 庄家叫主请求
  socket.on('choose-trump-request', () => {
    elements.trumpPanel.classList.remove('hidden');
    addChatMessage('系统', '请选择主牌！');
  });

  socket.on('game-start', data => {
    if (data.currentPlayer === gameState.seat) addChatMessage('系统', '轮到你了！');
  });

  socket.on('cards-played', (data) => {
    showPlayedCards(data.player, data.cards);
    if (data.player === gameState.seat) {
      const playedIds = new Set(data.cards.map(card => card.id));
      gameState.hand = gameState.hand.filter(card => !playedIds.has(card.id));
      gameState.selectedCards = gameState.selectedCards.filter(card => !playedIds.has(card.id));
      renderHand();
    }
    updatePlayerCardCount(data.player, data.cardCount);
    gameState.roundResolving = data.nextPlayer === null;
    if (data.nextPlayer !== null) {
      gameState.currentPlayer = data.nextPlayer;
      updateCurrentPlayer(data.nextPlayer);
    }
    updateActionButton();
  });

  socket.on('invalid-play', (message) => {
    notify(message);
  });

  socket.on('invalid-bid', (message) => {
    notify(message);
    updateCurrentBidder(gameState.currentBidder);
  });

  socket.on('round-end', (data) => {
    clearCountdown();
    gameState.roundResolving = false;
    elements.playedCardsArea.innerHTML = '';
    clearSeatPlayPiles();
    gameState.currentRound = [];
    renderScoringCards(data.scoringCards || []);
    showRoundResult(data);
  });

  socket.on('next-turn', (data) => {
    gameState.currentPlayer = data.currentPlayer;
    updateCurrentPlayer(data.currentPlayer);
  });

  socket.on('koudi', (data) => {
    addChatMessage('系统', `${gameState.players[data.player].name} 抠底！倍数: ${data.multiplier}x, 得分: ${data.score}`);
  });

  socket.on('game-end', (data) => {
    clearCountdown();
    showGameResult(data);
  });

  socket.on('early-finish-available', (data) => {
    showEarlyFinishPanel(data);
  });

  socket.on('early-finish-vote-update', (data) => {
    updateEarlyFinishVotes(data);
  });

  socket.on('all-pass-loser', (data) => {
    showAllPassLoser(data);
  });

  socket.on('chat-message', (data) => {
    addChatMessage(data.player, data.message);
  });

  socket.on('player-left', (data) => {
    addChatMessage('系统', '有玩家离开了房间');
  });

  socket.on('turn-clock', (data) => {
    /** @type {Record<string, string>} */
    const labels = { bidding: '叫分', exchanging: '埋牌', 'choosing-trump': '选主', playing: '出牌' };
    startCountdown(labels[data.state] || '操作', data.deadline);
  });
  socket.on('automated-action', (data) => {
    addChatMessage('系统', `${gameState.players[data.player]?.name || '玩家'} 已自动操作`);
  });
}
