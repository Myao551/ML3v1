import { gameState } from './game-state.js';
import { elements } from './dom.js';

/** @param {string} label @param {number | null} deadline */
export function startCountdown(label, deadline) {
  const key = deadline ? label + deadline : null;
  if (key && key === gameState.countdownKey) return;
  clearCountdown();
  gameState.countdownKey = key;
  if (!deadline) return;
  const render = () => {
    const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    elements.countdownDisplay.classList.remove('hidden');
    elements.countdownDisplay.textContent = remaining ? `${label} ${remaining}s` : '自动处理中…';
    elements.countdownDisplay.classList.toggle('urgent', remaining <= 5);
  };
  render();
  gameState.countdownTimer = setInterval(render, 250);
}

export function clearCountdown() {
  if (gameState.countdownTimer) {
    clearInterval(gameState.countdownTimer);
    gameState.countdownTimer = null;
  }
  gameState.countdownKey = null;
  if (elements.countdownDisplay) {
    elements.countdownDisplay.classList.add('hidden');
    elements.countdownDisplay.classList.remove('urgent');
  }
}
