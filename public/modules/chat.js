import { gameState } from './game-state.js';
import { elements, escapeHtml } from './dom.js';

export function toggleChatBox() {
  gameState.chatVisible = !gameState.chatVisible;
  applyChatVisibility();
}

export function applyChatVisibility() {
  elements.chatBox.classList.toggle('hidden', !gameState.chatVisible);
  elements.toggleChatBtn.classList.toggle('active', gameState.chatVisible);
  elements.toggleChatBtn.setAttribute('aria-expanded', String(gameState.chatVisible));
}

export function sendChatMessage() {
  const message = elements.chatInput.value.trim();
  if (!message) return;
  gameState.socket?.emit('chat-message', message);
  elements.chatInput.value = '';
}

/** @param {string} player @param {string} message */
export function addChatMessage(player, message) {
  const msgEl = document.createElement('div');
  msgEl.className = 'message';
  msgEl.innerHTML = `<span class="player-name">${escapeHtml(player)}:</span> ${escapeHtml(message)}`;
  elements.chatMessages.appendChild(msgEl);
  while (elements.chatMessages.children.length > 150) elements.chatMessages.firstChild?.remove();
  elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}
