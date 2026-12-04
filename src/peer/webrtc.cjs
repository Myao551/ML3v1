const { readPacket } = require('./transport.cjs');

const STUN_URL = 'stun:stun.cloudflare.com:3478';
const CODE_PREFIX = 'ML3V1-';
const MAX_CODE_LENGTH = 32768;

function encodeCode(description, { id, room, stun }) {
  const { type, sdp } = description;
  return CODE_PREFIX + btoa(JSON.stringify({ type, sdp, id, room, stun }));
}

function decodeCode(raw, expectedType) {
  const code = raw.replace(/\s/g, '');
  try {
    if (!code.startsWith(CODE_PREFIX) || code.length > MAX_CODE_LENGTH) throw new Error();
    const data = JSON.parse(atob(code.slice(CODE_PREFIX.length)));
    if (data?.type !== expectedType || typeof data.sdp !== 'string' || !data.sdp.startsWith('v=0') ||
        typeof data.id !== 'string' || !/^[a-f0-9-]{36}$/.test(data.id) ||
        typeof data.room !== 'string' || !/^[a-f0-9]{8}$/.test(data.room) ||
        typeof data.stun !== 'boolean') throw new Error();
    return data;
  } catch {
    throw new Error(expectedType === 'offer' ? '邀请码无效，请完整复制房主发来的邀请码。' : '回复码无效，请完整复制好友发来的回复码。');
  }
}

class Pairing {
  constructor(stun) {
    this.connection = new RTCPeerConnection({ iceServers: stun ? [{ urls: STUN_URL }] : [] });
    this.closeListeners = new Set();
    this.closed = false;
    this.connection.addEventListener('connectionstatechange', () => {
      const state = this.connection.connectionState;
      clearTimeout(this.disconnectTimer);
      if (state === 'failed' || state === 'closed') this.close();
      if (state === 'disconnected') this.disconnectTimer = setTimeout(() => this.close(), 8000);
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.disconnectTimer);
    this.connection.close();
    this.closeListeners.forEach(listener => listener());
  }

  watchChannel(channel, onOpen) {
    if (channel.label !== 'sanda1' || this.closed) {
      channel.close();
      return;
    }
    const link = {
      send(packet) {
        if (channel.readyState !== 'open') return false;
        try {
          channel.send(JSON.stringify(packet));
          return true;
        } catch { return false; }
      },
      onMessage(listener) {
        const handler = event => listener(readPacket(event.data));
        channel.addEventListener('message', handler);
        return () => channel.removeEventListener('message', handler);
      },
      onClose: listener => this.closeListeners.add(listener),
      close: () => this.close()
    };
    channel.addEventListener('close', () => this.close());
    channel.addEventListener('error', () => this.close());
    if (channel.readyState === 'open') onOpen(link);
    else channel.addEventListener('open', () => onOpen(link), { once: true });
  }

  async offer(onOpen) {
    this.watchChannel(this.connection.createDataChannel('sanda1'), onOpen);
    return this.gather(await this.connection.createOffer());
  }

  async answer(offer, onOpen) {
    this.connection.addEventListener('datachannel', event => this.watchChannel(event.channel, onOpen), { once: true });
    await this.accept(offer);
    return this.gather(await this.connection.createAnswer());
  }

  accept({ type, sdp }) {
    return this.connection.setRemoteDescription({ type, sdp });
  }

  async gather(description) {
    const { connection } = this;
    await connection.setLocalDescription(description);
    if (connection.iceGatheringState !== 'complete' && !this.closed) {
      await new Promise(resolve => {
        const finish = () => {
          clearTimeout(timer);
          this.closeListeners.delete(finish);
          connection.removeEventListener('icegatheringstatechange', check);
          resolve();
        };
        const check = () => { if (connection.iceGatheringState === 'complete') finish(); };
        const timer = setTimeout(finish, 6500);
        this.closeListeners.add(finish);
        connection.addEventListener('icegatheringstatechange', check);
      });
    }
    if (this.closed) throw new Error('连接已取消。');
    return connection.localDescription;
  }
}

module.exports = { Pairing, encodeCode, decodeCode };
