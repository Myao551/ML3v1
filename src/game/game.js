const { createDeck, shuffle, getCardScore, sortCardsForInitialDeal, sortCardsForDisplay } = require('./cards');
const { getActiveBidders, getNextBidder, getAllPassStandings, isValidBid } = require('./bidding');
const { resolveCards, validatePlay, getAutoPlay } = require('./play-rules');
const { createGameState } = require('./rooms');
const { getRoomState, resetRoomForNextGame } = require('./room-state');
const { createTimers } = require('./turns');
const { createRounds } = require('./rounds');
const { systemClock } = require('./clock');
/** @typedef {import('./types').Room} Room */

/**
 * @param {Map<string, Room>} rooms
 * @param {import('../events').Emit} emit
 */
function createGame(rooms, emit, clock = systemClock) {
  const { scheduleTurn, scheduleRoundEnd } = createTimers(rooms, clock, emit, automate, room => finishRound(room));
  const { finishRound, endGame } = createRounds(emit, clock, scheduleTurn);

  /** @param {Room} room */
  function emitBidUpdate(room) {
    emit(room.id, 'bid-update', {
      currentBid: room.currentBid,
      currentBidder: room.currentBidder,
      bidHistory: room.bidHistory,
      state: room.state,
      dealer: room.dealer,
      hasValidBid: room.hasValidBid
    });
  }

  /** @param {Room} room */
  function handleAllPass(room) {
    const standings = getAllPassStandings(room);
    const loser = standings[0];
    room.state = 'ended';

    emit(room.id, 'all-pass-loser', {
      loser: loser.index,
      loserName: loser.player.name,
      trumpCount: loser.count,
      trumpValues: loser.values
    });

    resetRoomForNextGame(room, clock);
    emit(room.id, 'room-update', getRoomState(room));
  }

  /** @param {Room} room @param {number} dealerIndex @param {number} dealerScore */
  function setDealer(room, dealerIndex, dealerScore) {
    room.players.forEach(p => { p.isDealer = false; });

    const dealer = room.players[dealerIndex];
    dealer.isDealer = true;
    room.dealer = dealerIndex;
    room.dealerScore = dealerScore;
    room.state = 'exchanging';
    dealer.hand = dealer.hand.concat(room.bottomCards);
    dealer.hand.sort((a, b) => sortCardsForDisplay(a, b, room.trumpSuit, room.isNoTrump));

    emit(room.id, 'room-update', getRoomState(room));
    emit(room.id, 'bottom-to-dealer', { dealer: dealerIndex });
    emit(dealer.id, 'hand-sorted', dealer.hand);
    emit(dealer.id, 'exchange-cards', {
      bottomCards: room.bottomCards,
      hand: dealer.hand
    });
    scheduleTurn(room);
  }

  /** @param {Room} room */
  function startGame(room) {
    if (room.state !== 'waiting' || room.players.length !== 4) return;
    Object.assign(room, createGameState(room.nextBidder % room.players.length));
    room.state = 'bidding';
    room.deck = shuffle(createDeck());
    room.players.forEach(p => {
      p.isDealer = false;
      p.isReady = false;
    });

    room.bottomCards = room.deck.slice(0, 8);
    let cardIndex = 8;

    for (let i = 0; i < 4; i++) {
      room.players[i].hand = room.deck.slice(cardIndex, cardIndex + 25);
      cardIndex += 25;

      room.players[i].hand.sort(sortCardsForInitialDeal);

      emit(room.players[i].id, 'deal-cards', room.players[i].hand);
    }

    emit(room.id, 'room-update', getRoomState(room));

    emit(room.id, 'game-started', {
      currentBidder: room.currentBidder,
      currentBid: room.currentBid,
      hasValidBid: room.hasValidBid,
      teamScore: room.scores.team,
      bottomCardCount: 8
    });
    scheduleTurn(room);
  }

  /** @param {Room} room @param {number} index @param {unknown} bid */
  function placeBid(room, index, bid) {
    if (room.state !== 'bidding' || index !== room.currentBidder) return;
    const currentPlayer = room.players[index];
    if (room.passedBidders.has(room.currentBidder)) {
      room.currentBidder = getNextBidder(room);
      emitBidUpdate(room);
      scheduleTurn(room);
      return;
    }

    if (bid === 'pass') {
      room.passedBidders.add(index);
    } else {
      if (typeof bid !== 'number' || !isValidBid(room, bid)) return '叫分无效';
      room.currentBid = bid;
      room.hasValidBid = true;
    }
    room.bidHistory.push({ player: currentPlayer.name, bid });
    room.currentBidder = getNextBidder(room);
    const active = getActiveBidders(room);
    if (!active.length) return handleAllPass(room);
    if (bid === 75) return setDealer(room, index, bid);
    if (active.length === 1 && room.hasValidBid) return setDealer(room, active[0], room.currentBid);

    emitBidUpdate(room);
    scheduleTurn(room);
  }

  /** @param {Room} room @param {number} voterIndex */
  function voteEndGame(room, voterIndex) {
    if (!room.players[voterIndex] || room.state !== 'playing' || room.scores.team < room.dealerScore) return;
    room.earlyFinishVotes.add(voterIndex);
    emit(room.id, 'early-finish-vote-update', {
      votes: room.earlyFinishVotes.size,
      total: room.players.length,
      voters: [...room.earlyFinishVotes]
    });

    if (room.earlyFinishVotes.size === room.players.length) {
      endGame(room, 'early');
    }
  }

  /** @param {Room} room @param {number} index @param {unknown} suit @param {unknown} isNoTrump */
  function chooseTrump(room, index, suit, isNoTrump) {
    if (room.state !== 'choosing-trump' || index !== room.dealer) return;
    if (typeof isNoTrump !== 'boolean' || (isNoTrump ? suit !== null : typeof suit !== 'string' || !['spades', 'hearts', 'clubs', 'diamonds'].includes(suit))) {
      return '请选择有效主花色或无主';
    }
    room.trumpSuit = typeof suit === 'string' ? suit : null;
    room.isNoTrump = isNoTrump;
    room.state = 'playing';
    room.currentPlayer = room.dealer;

    for (const player of room.players) {
      player.hand.sort((a, b) => sortCardsForDisplay(a, b, room.trumpSuit, isNoTrump));
      emit(player.id, 'hand-sorted', player.hand);
    }

    emit(room.id, 'trump-chosen', {
      trumpSuit: room.trumpSuit,
      isNoTrump,
      dealer: room.dealer
    });

    emit(room.id, 'game-start', {
      currentPlayer: room.currentPlayer,
      trumpSuit: room.trumpSuit,
      isNoTrump: room.isNoTrump
    });
    emit(room.id, 'room-update', getRoomState(room));
    scheduleTurn(room);
  }

  /** @param {Room} room @param {number} index @param {unknown} newBottomCards */
  function finishExchange(room, index, newBottomCards) {
    if (room.state !== 'exchanging' || index !== room.dealer) return;
    const dealer = room.players[index];
    if (!Array.isArray(newBottomCards) || newBottomCards.length !== 8) {
      return '请选择 8 张底牌';
    }

    const canonical = resolveCards(dealer.hand, newBottomCards);
    if (!canonical) {
      return '底牌选择无效';
    }
    const selectedIds = new Set(canonical.map(card => card.id));
    room.bottomCards = canonical;
    dealer.hand = dealer.hand.filter((card) => !selectedIds.has(card.id));
    dealer.hand.sort((a, b) => sortCardsForDisplay(a, b, room.trumpSuit, room.isNoTrump));
    emit(dealer.id, 'hand-sorted', dealer.hand);

    room.state = 'choosing-trump';
    emit(room.id, 'room-update', getRoomState(room));
    emit(dealer.id, 'choose-trump-request', undefined);
    emit(room.id, 'waiting-trump', { dealer: room.dealer });
    scheduleTurn(room);
  }

  /** @param {Room} room @param {number} index */
  function suggestPlay(room, index) {
    if (room.state !== 'playing' || room.roundResolving || index !== room.currentPlayer) {
      return { success: false, error: '当前不是你的出牌回合' };
    }
    const cards = getAutoPlay(room, index);
    if (!validatePlay(room, cards, index).valid) return { success: false, error: '暂时无法给出提示，请手动选牌' };
    return { success: true, cardIds: cards.map(card => card.id) };
  }

  /** @param {Room} room @param {number} index @param {unknown} submitted */
  function playCards(room, index, submitted) {
    if (room.state !== 'playing') return;
    if (room.roundResolving) return '本轮正在结算，请稍候';
    if (index !== room.currentPlayer) return;
    const player = room.players[index];
    const cards = resolveCards(player.hand, submitted);
    if (!cards) return '请选择要出的牌';
    const validation = validatePlay(room, cards, index);
    if (!validation.valid) return validation.message;
    const played = new Set(cards.map(card => card.id));
    player.hand = player.hand.filter(card => !played.has(card.id));

    room.currentRound.push({
      player: room.currentPlayer,
      cards,
      isDealer: player.isDealer
    });

    const isRoundComplete = room.currentRound.length === 4;
    emit(room.id, 'cards-played', {
      player: room.currentPlayer,
      cards,
      nextPlayer: isRoundComplete ? null : (room.currentPlayer + 1) % 4,
      cardCount: player.hand.length
    });

    if (!isRoundComplete) {
      room.currentPlayer = (room.currentPlayer + 1) % 4;
      scheduleTurn(room);
      return;
    }
    scheduleRoundEnd(room);
  }

  /** @param {Room} room @param {number} index */
  function automate(room, index) {
    switch (room.state) {
      case 'bidding': return placeBid(room, index, 'pass');
      case 'exchanging': {
        const cards = [...room.players[index].hand].sort((a, b) => getCardScore(a) - getCardScore(b));
        return finishExchange(room, index, cards.slice(0, 8));
      }
      case 'choosing-trump': return chooseTrump(room, index, null, true);
      case 'playing': return playCards(room, index, getAutoPlay(room, index));
    }
  }

  return { startGame, placeBid, finishExchange, chooseTrump, playCards, suggestPlay, voteEndGame, scheduleTurn, endGame };
}

module.exports = { createGame };
