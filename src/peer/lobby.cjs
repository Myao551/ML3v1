const { createGameSocket, createLoopback, createRoomHost } = require('./transport.cjs');
const { Pairing, encodeCode, decodeCode } = require('./webrtc.cjs');

const PAIRING_TIMEOUT = 180000;
const CONNECTION_TIMEOUT = 18000;
const DIRECT_FAILED = '没能建立直连。请确认双方都保持页面打开；异地可让房主勾选公网地址发现后重新邀请。';

class PeerLobby {
  constructor(actions) {
    this.actions = actions;
    this.peers = new Set();
    this.guestUsers = new Map();
    this.savedTokens = new Map();
    this.nickname = document.getElementById('peer-name');
    this.hostButton = document.getElementById('create-room-btn');
    this.joinButton = document.getElementById('confirm-join-btn');
    this.joinCancel = document.getElementById('peer-cancel-join');
    this.joinInput = document.getElementById('peer-invite-in');
    this.joinOutput = document.getElementById('peer-reply-out');
    this.joinResult = document.getElementById('peer-reply-result');
    this.status = document.getElementById('peer-status');
    this.dialog = document.getElementById('peer-invite-dialog');
    this.offerButton = document.getElementById('peer-new-invite');
    this.offerCancel = document.getElementById('peer-cancel-invite');
    this.offerForm = document.getElementById('peer-offer-form');
    this.offerOutput = document.getElementById('peer-invite-out');
    this.answerInput = document.getElementById('peer-reply-in');
    this.acceptButton = document.getElementById('peer-accept-reply');
    this.inviteStatus = document.getElementById('peer-invite-status');
    this.inviteButton = document.getElementById('copy-link-btn');
    this.stun = document.getElementById('peer-use-stun');
    this.hostButton.addEventListener('click', () => this.hostRoom());
    this.joinButton.addEventListener('click', () => this.joinRoom());
    this.joinCancel.addEventListener('click', () => this.cancelJoin());
    this.offerButton.addEventListener('click', () => this.makeInvite());
    this.offerCancel.addEventListener('click', () => this.cancelInvite());
    this.acceptButton.addEventListener('click', () => this.acceptReply());
    document.getElementById('peer-close-invites').addEventListener('click', () => this.dialog.close());
    document.getElementById('peer-copy-invite').addEventListener('click', () => this.copy(this.offerOutput, this.inviteStatus));
    document.getElementById('peer-copy-reply').addEventListener('click', () => this.copy(this.joinOutput, this.status));
    window.addEventListener('pagehide', () => this.showLobby());
  }

  start() {
    if (!window.RTCPeerConnection || !globalThis.crypto?.randomUUID) {
      this.hostButton.disabled = true;
      this.joinButton.disabled = true;
      this.status.textContent = '当前浏览器无法使用本地 WebRTC。请在新版桌面浏览器中打开 HTML 文件。';
    }
  }

  stop() {
    this.inviteButton.classList.toggle('hidden', !this.host);
    this.inviteButton.title = '邀请好友';
  }

  createSocket() {
    return createGameSocket(this.link);
  }

  showLobby() {
    this.cancelInvite('');
    if (this.dialog.open) this.dialog.close();
    const host = this.host;
    this.host = null;
    host?.close();
    for (const pairing of this.peers) pairing.close();
    this.guestUsers.clear();
    this.cancelJoin('');
    this.link = null;
  }

  joinFailed(message) {
    this.actions.onAuthLost();
    this.status.textContent = message;
  }

  disconnected() {
    this.joinFailed('与房主的连接已断开。请向房主索取新邀请码；同一浏览器窗口可以恢复仍保留的座位。');
  }

  displayName() {
    const name = this.nickname.value.trim();
    if (name && name.length <= 24) return name;
    this.status.textContent = '请输入 1–24 字的昵称。';
    this.nickname.focus();
    return null;
  }

  hostRoom() {
    const displayName = this.displayName();
    if (!displayName) return;
    this.cancelJoin('');
    const user = { id: crypto.randomUUID(), displayName };
    this.host = createRoomHost();
    const [client, host] = createLoopback();
    this.host.attach(host, user, true);
    this.link = client;
    this.actions.onAuthenticated(user);
    this.actions.onCreate();
  }

  openInvites() {
    if (!this.host || this.dialog.open) return;
    if (!this.invite) this.setInviteIdle();
    this.dialog.showModal();
  }

  setInviteIdle(message) {
    this.offerForm.classList.add('hidden');
    this.offerButton.classList.remove('hidden');
    const full = this.peers.size >= 3;
    this.offerButton.disabled = full;
    this.inviteStatus.textContent = message || (full ? '已连接 3 位好友。' : '每位好友需要单独生成一个邀请码。');
  }

  cancelInvite(message = '已取消此邀请码。') {
    const invite = this.invite;
    this.invite = null;
    clearTimeout(invite?.timer);
    invite?.pairing.close();
    this.offerOutput.value = '';
    this.answerInput.value = '';
    this.setInviteIdle(message);
  }

  async makeInvite() {
    if (this.invite || this.peers.size >= 3 || !this.host?.roomId) return;
    const invite = {
      id: crypto.randomUUID(),
      room: this.host.roomId,
      stun: this.stun.checked,
      pairing: new Pairing(this.stun.checked)
    };
    this.invite = invite;
    this.offerButton.classList.add('hidden');
    this.inviteStatus.textContent = '正在生成邀请码…';
    invite.pairing.closeListeners.add(() => {
      if (this.invite === invite) this.cancelInvite(DIRECT_FAILED);
      this.peers.delete(invite.pairing);
      if (!this.invite) this.offerButton.disabled = this.peers.size >= 3;
    });
    try {
      const offer = await invite.pairing.offer(link => this.acceptGuest(invite, link));
      if (this.invite !== invite) return;
      this.offerOutput.value = encodeCode(offer, invite);
      this.acceptButton.disabled = false;
      this.offerForm.classList.remove('hidden');
      this.inviteStatus.textContent = '把邀请码发给一位好友，再粘贴好友发回的回复码。';
      invite.timer = setTimeout(() => this.cancelInvite('邀请码已过期，请重新生成。'), PAIRING_TIMEOUT);
    } catch {
      if (this.invite === invite) this.cancelInvite('生成邀请码失败，请重试。');
    }
  }

  async acceptReply() {
    const invite = this.invite;
    if (!invite || this.acceptButton.disabled) return;
    try {
      const reply = decodeCode(this.answerInput.value, 'answer');
      if (reply.id !== invite.id || reply.room !== invite.room || reply.stun !== invite.stun) {
        throw new Error('这个回复码不对应当前邀请码。');
      }
      this.acceptButton.disabled = true;
      await invite.pairing.accept(reply);
      if (this.invite !== invite) return;
      this.inviteStatus.textContent = '正在与好友建立直连…';
      clearTimeout(invite.timer);
      invite.timer = setTimeout(() => this.cancelInvite(DIRECT_FAILED), CONNECTION_TIMEOUT);
    } catch (error) {
      if (this.invite !== invite) return;
      this.acceptButton.disabled = false;
      this.inviteStatus.textContent = error instanceof DOMException ? '无法使用此回复码，请重新复制。' : error.message;
    }
  }

  acceptGuest(invite, link) {
    const stopListening = link.onMessage(packet => {
      if (this.invite !== invite || packet?.kind !== 'hello') return;
      const displayName = typeof packet.name === 'string' ? packet.name.trim() : '';
      if (!displayName || displayName.length > 24) {
        this.cancelInvite('好友昵称无效，请重新邀请。');
        return;
      }
      stopListening();
      clearTimeout(invite.timer);
      this.invite = null;
      this.peers.add(invite.pairing);
      const reuse = this.guestUsers.has(packet.token);
      const token = reuse ? packet.token : crypto.randomUUID();
      const user = reuse ? this.guestUsers.get(token) : { id: crypto.randomUUID(), displayName };
      this.guestUsers.set(token, user);
      this.host.attach(link, user);
      link.send({ kind: 'welcome', user, token });
      this.offerOutput.value = '';
      this.answerInput.value = '';
      this.setInviteIdle(`${user.displayName} 已连接。可继续邀请下一位好友。`);
      this.dialog.close();
    });
  }

  tokenFor(room) {
    try { return sessionStorage.getItem(`ml3v1-peer-${room}`) || this.savedTokens.get(room); }
    catch { return this.savedTokens.get(room); }
  }

  saveToken(room, token) {
    this.savedTokens.set(room, token);
    try { sessionStorage.setItem(`ml3v1-peer-${room}`, token); } catch { /* 使用当前页面的令牌。 */ }
  }

  cancelJoin(message = '已取消连接。') {
    const guest = this.guest;
    this.guest = null;
    clearTimeout(guest?.timer);
    guest?.pairing.close();
    this.joinResult.classList.add('hidden');
    this.joinOutput.value = '';
    this.joinButton.disabled = false;
    this.status.textContent = message;
  }

  async joinRoom() {
    if (this.guest) return;
    const name = this.displayName();
    if (!name) return;
    let offer;
    try { offer = decodeCode(this.joinInput.value, 'offer'); }
    catch (error) { this.status.textContent = error.message; return; }
    const guest = { pairing: new Pairing(offer.stun) };
    this.guest = guest;
    this.joinButton.disabled = true;
    this.status.textContent = '正在生成回复码…';
    guest.pairing.closeListeners.add(() => {
      if (this.guest === guest && !guest.admitted) this.cancelJoin(DIRECT_FAILED);
    });
    try {
      const answer = await guest.pairing.answer(offer, link => {
        const stopListening = link.onMessage(packet => {
          if (packet?.kind !== 'welcome' || this.guest !== guest || !packet.user?.id || !packet.token) return;
          stopListening();
          clearTimeout(guest.timer);
          guest.admitted = true;
          this.saveToken(offer.room, packet.token);
          this.link = link;
          this.joinInput.value = '';
          this.actions.onAuthenticated(packet.user);
          this.actions.onJoin(offer.room);
        });
        link.send({ kind: 'hello', name, token: this.tokenFor(offer.room) });
      });
      if (this.guest !== guest) return;
      this.joinOutput.value = encodeCode(answer, offer);
      this.joinResult.classList.remove('hidden');
      this.status.textContent = '把回复码发给房主，等房主确认后会自动入座。';
      guest.timer = setTimeout(() => this.cancelJoin('等待房主确认已超时，请索取新邀请码。'), PAIRING_TIMEOUT);
    } catch {
      if (this.guest === guest) this.cancelJoin('生成回复码失败，请向房主索取新邀请码。');
    }
  }

  async copy(field, status) {
    field.focus();
    field.select();
    try {
      await navigator.clipboard.writeText(field.value);
    } catch {
      if (!document.execCommand('copy')) {
        status.textContent = '连接码已选中，可手动复制。';
        return;
      }
    }
    status.textContent = '已复制。';
  }
}

window.PeerLobby = PeerLobby;
