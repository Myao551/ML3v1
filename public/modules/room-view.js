import { gameState } from './game-state.js';
import { byId, elements } from './dom.js';
import { startCountdown, clearCountdown } from './countdown.js';
import { updateActionButton, renderHand, configurePlayButton } from './hand.js';
import { updateSeatDisplay, clearSeatDisplay, showPlayedCards, updateCurrentPlayer, clearSeatPlayPiles, renderScoringCards, showTableBottomDeck } from './table.js';
import { renderBidHistory, updateBidDisplay, updateTrumpDisplay } from './bidding.js';
import { updateSettlementDisplay, showEarlyFinishPanel, updateEarlyFinishVotes } from './settlement.js';
/** @typedef {import('../../src/game/types').RoomSnapshot} RoomSnapshot */

/** @param {RoomSnapshot} room */
export function applyRoomSnapshot(room) {
  if (room.id !== gameState.roomId) return;
  gameState.trumpSuit = room.trumpSuit;
  gameState.isNoTrump = room.isNoTrump;
  updateRoomDisplay(room);
  syncUiForRoomState(room);
}

/** @param {RoomSnapshot} room */
function updateRoomDisplay(room) {
  gameState.players = room.players;
  gameState.currentState = room.state;
  elements.gameScreen.dataset.state = room.state;
  byId('waiting-count').textContent = room.players.length === 4
    ? '好友已到齐，准备开始吧'
    : `${room.players.length} / 4 人已入座`;
  if (room.settlementSettings) {
    elements.baseScoreInput.value = String(room.settlementSettings.baseScore);
    elements.levelScoreInput.value = String(room.settlementSettings.levelScore);
    updateSettlementDisplay(room.settlementSettings);
  }
  elements.settlementDisplay.classList.remove('hidden');
  if (room.scores && typeof room.scores.team === 'number') {
    elements.teamScore.textContent = String(room.scores.team);
  }
  renderScoringCards(room.scoringCards || gameState.scoringCards || []);

  const me = room.players.find(p => p.id === gameState.playerId);
  if (me) {
    gameState.seat = me.seat;
    gameState.isDealer = me.isDealer;
  }

  room.players.forEach(player => {
    updateSeatDisplay(player.seat, player);
  });

  for (let i = 0; i < 4; i++) {
    if (!room.players.find(p => p.seat === i)) {
      clearSeatDisplay(i);
    }
  }

  const statusText = {
    waiting: `等待玩家 (${room.players.length}/4)`,
    bidding: '叫分阶段',
    'choosing-trump': '选择主牌',
    exchanging: '换底中',
    ended: '结算中',
    playing: '游戏中'
  };
  elements.gameStatus.textContent = statusText[room.state] || '游戏中';
}

/** @param {RoomSnapshot} room */
function syncUiForRoomState(room) {
  gameState.currentBidder = room.currentBidder;
  gameState.currentPlayer = room.currentPlayer;
  if (room.state !== 'bidding') renderBidHistory(room.bidHistory);

  elements.targetScore.textContent = String(room.dealerScore || room.currentBid || 100);
  elements.bidPanel.classList.add('hidden');
  elements.trumpPanel.classList.add('hidden');
  elements.earlyFinishPanel.classList.add('hidden');
  gameState.roundResolving = !!room.roundResolving;
  gameState.isExchanging = room.state === 'exchanging' && room.dealer === gameState.seat;
  gameState.currentRound = [];
  elements.playedCardsArea.innerHTML = '';
  clearSeatPlayPiles();
  for (const play of room.currentRound || []) showPlayedCards(play.player, play.cards, false);
  configurePlayButton(gameState.isExchanging ? 'exchange' : 'play');
  updateActionButton();

  if (room.state === 'waiting') {
    gameState.hand = [];
    gameState.selectedCards = [];
    gameState.isExchanging = false;
    renderHand();
    const me = room.players.find(p => p.id === gameState.playerId);
    elements.readyBtn.textContent = me?.isReady ? '取消准备' : '准备';
    clearCountdown();
    elements.readyBtn.classList.remove('hidden');
    elements.playBtn.classList.add('hidden');
    elements.bidHistory.classList.add('hidden');
    elements.scorePanel.classList.add('hidden');
    elements.trumpDisplay.classList.add('hidden');
    elements.bottomCardsPanel.classList.add('hidden');
    elements.tableBottomDeck.classList.add('hidden');
    document.querySelectorAll('.player-seat').forEach(seat => seat.classList.remove('active'));
    return;
  }

  elements.readyBtn.classList.add('hidden');

  if (room.state === 'bidding') {
    elements.bidHistory.classList.remove('hidden');
    elements.scorePanel.classList.remove('hidden');
    showTableBottomDeck();
    updateBidDisplay(room, true);
    return;
  }

  if (room.state === 'exchanging') {
    clearCountdown();
    elements.bidHistory.classList.remove('hidden');
    elements.scorePanel.classList.remove('hidden');
    elements.tableBottomDeck.classList.remove('hidden');
    return;
  }

  if (room.state === 'choosing-trump') {
    showTableBottomDeck();
    elements.bidHistory.classList.remove('hidden');
    elements.scorePanel.classList.remove('hidden');
    if (room.dealer === gameState.seat) {
      elements.trumpPanel.classList.remove('hidden');
    }
    return;
  }

  if (room.state === 'playing') {
    elements.bidHistory.classList.add('hidden');
    elements.scorePanel.classList.remove('hidden');
    elements.tableBottomDeck.classList.add('hidden');
    if (room.trumpSuit || room.isNoTrump) {
      updateTrumpDisplay(room.trumpSuit, room.isNoTrump);
    }
    updateCurrentPlayer(room.currentPlayer, { silent: true });
    startCountdown('出牌', room.deadline);
    if (room.earlyFinishOffered) {
      showEarlyFinishPanel({ teamScore: room.scores.team, targetScore: room.dealerScore, votes: room.earlyFinishVoters.length, total: room.players.length });
      updateEarlyFinishVotes({ voters: room.earlyFinishVoters, votes: room.earlyFinishVoters.length, total: room.players.length });
    }
    updateActionButton();
  }
}
