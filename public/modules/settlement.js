import { gameState } from './game-state.js';
import { elements, escapeHtml } from './dom.js';
import { clearCountdown } from './countdown.js';
import { addChatMessage } from './chat.js';
/** @typedef {import('../../src/game/types').RoomSnapshot} RoomSnapshot */
/** @typedef {import('../../src/events').Payloads} Payloads */

/** @param {RoomSnapshot["settlementSettings"]} settings */
export function updateSettlementDisplay(settings) {
  const baseScore = Number(settings?.baseScore) || 0;
  const levelScore = Number(settings?.levelScore) || 0;
  elements.settlementDisplay.textContent = `\u5927\u5c0f\uff1a${baseScore}+${levelScore}`;
}

/** @param {Payloads['round-end']} data */
export function showRoundResult(data) {
  elements.teamScore.textContent = String(data.totalScore);
  const winnerName = gameState.players[data.winner]?.name || '\u73a9\u5bb6';
  addChatMessage('\u7cfb\u7edf', `${winnerName} \u8d62\u5f97\u672c\u8f6e\uff0c\u5f97\u5206\uff1a${data.score}`);
  if (data.isLastRound) {
    addChatMessage('\u7cfb\u7edf', '\u672c\u5c40\u7ed3\u675f\uff01');
  }
}

/** @param {Payloads['early-finish-available']} data */
export function showEarlyFinishPanel(data) {
  elements.earlyFinishPanel.classList.remove('hidden');
  elements.earlyFinishBtn.disabled = false;
  elements.earlyFinishBtn.textContent = '\u540c\u610f\u7ed3\u675f';
  elements.earlyFinishText.textContent = `\u95f2\u5bb6\u5df2\u8fbe\u5230 ${data.targetScore} \u5206\uff0c\u53ef\u56db\u4eba\u540c\u610f\u540e\u76f4\u63a5\u7ed3\u675f\u672c\u5c40\u3002\u5df2\u540c\u610f\uff1a${data.votes}/${data.total}`;
}

/** @param {Payloads['early-finish-vote-update']} data */
export function updateEarlyFinishVotes(data) {
  elements.earlyFinishPanel.classList.remove('hidden');
  elements.earlyFinishText.textContent = `\u5df2\u540c\u610f\u7ed3\u675f\uff1a${data.votes}/${data.total}`;
  if (data.voters.includes(gameState.seat)) {
    elements.earlyFinishBtn.disabled = true;
    elements.earlyFinishBtn.textContent = '\u5df2\u540c\u610f';
  }
}

export function voteEndGame() {
  gameState.socket?.emit('vote-end-game');
  elements.earlyFinishBtn.disabled = true;
  elements.earlyFinishBtn.textContent = '\u5df2\u540c\u610f';
}

/** @param {Payloads['all-pass-loser']} data */
export function showAllPassLoser(data) {
  clearCountdown();
  elements.resultModal.classList.remove('hidden');
  elements.resultTitle.textContent = '\u56db\u4eba\u90fd\u4e0d\u53eb';
  elements.resultContent.innerHTML = `
    <div class="result-score result-lose">${escapeHtml(data.loserName)}</div>
    <p>\u5e38\u4e3b\u6700\u591a\u6216\u6700\u5927\uff0c\u5224\u5b9a\u4e3a\u672c\u5c40\u8f93\u5bb6\u3002</p>
    <p>\u5e38\u4e3b\u6570\uff1a${data.trumpCount}</p>
    <p>\u8bf7\u51c6\u5907\u5f00\u59cb\u4e0b\u4e00\u5c40\u3002</p>
  `;
  elements.readyBtn.classList.remove('hidden');
  elements.readyBtn.textContent = '\u51c6\u5907';
  elements.readyBtn.disabled = false;
  elements.bidPanel.classList.add('hidden');
  elements.earlyFinishPanel.classList.add('hidden');
}

/** @param {Payloads['game-end']} data */
export function showGameResult(data) {
  elements.resultModal.classList.remove('hidden');
  elements.earlyFinishPanel.classList.add('hidden');
  let title, content, className;
  const iAmDealer = gameState.players[gameState.seat]?.isDealer;

  if (data.settlement?.special === 'qingguang') {
    title = '\u6e05\u5149';
    content = '\u95f2\u5bb6\u672c\u5c40\u6ca1\u6709\u5f97\u5206\u3002';
    className = iAmDealer ? 'result-win' : 'result-lose';
  } else if (data.settlement?.special === 'bianguang') {
    title = '\u8fb9\u5149';
    content = '\u95f2\u5bb6\u5f97\u5206\u5c0f\u4e8e 30\uff0c\u5e84\u5bb6\u7ed3\u7b97\u7ffb\u500d\u3002';
    className = iAmDealer ? 'result-win' : 'result-lose';
  } else if (data.result === 'dealer-lost') {
    title = '\u95f2\u5bb6\u80dc\u5229';
    content = '\u95f2\u5bb6\u5f97\u5206\u8fbe\u5230\u5e84\u5bb6\u76ee\u6807\u3002';
    className = !iAmDealer ? 'result-win' : 'result-lose';
  } else {
    title = '\u5e84\u5bb6\u80dc\u5229';
    content = '\u5e84\u5bb6\u5b88\u4f4f\u4e86\u76ee\u6807\u5206\u3002';
    className = iAmDealer ? 'result-win' : 'result-lose';
  }

  elements.resultTitle.textContent = title;
  const settlementRows = data.settlement?.deltas
    ? data.settlement.deltas.map((delta, index) => {
        const name = escapeHtml(gameState.players[index]?.name || `玩家${index + 1}`);
        const total = data.settlement.totals?.[index] ?? 0;
        const sign = delta > 0 ? '+' : '';
        return `<p>${name}: ${sign}${delta}（累计 ${total}）</p>`;
      }).join('')
    : '';

  elements.resultContent.innerHTML = `
    <div class="result-score ${className}">${data.teamScore} / ${data.targetScore}</div>
    <p>${content}</p>
    <p>\u95f2\u5bb6\u5f97\u5206\uff1a${data.teamScore}</p>
    <p>\u5e84\u5bb6\u76ee\u6807\uff1a${data.targetScore}</p>
    ${data.settlement ? `<p>本局结算：${data.settlement.unit} 分/闲家</p>${settlementRows}` : ''}
  `;
}
