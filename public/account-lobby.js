/* Account cookies stay HTTP-only; this controller keeps only the public profile. */
export class AccountLobby {
  /** @type {import('../src/client').User | null} */
  user = null;
  /** @type {AbortController | null} */
  roomRequest = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  pollTimer;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  searchTimer;

  /** @param {import('../src/client').LobbyCallbacks} callbacks */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.page = 1;
    /** @param {string} id */
    this.$ = id => {
      const node = document.getElementById(id);
      if (!node) throw new Error(`Missing #${id}`);
      return node;
    };
    /** @param {string} id */
    this.input = id => /** @type {HTMLInputElement} */ (this.$(id));
    /** @param {string} id */
    this.button = id => /** @type {HTMLButtonElement} */ (this.$(id));
    this.$('login-form').addEventListener('submit', event => this.submitAuth(event, 'login'));
    this.$('register-form').addEventListener('submit', event => this.submitAuth(event, 'register'));
    this.$('show-register-btn').addEventListener('click', () => this.showAuth('register'));
    this.$('show-login-btn').addEventListener('click', () => this.showAuth('login'));
    this.$('logout-btn').addEventListener('click', () => this.logout());
    this.$('auth-retry-btn').addEventListener('click', () => this.start());
    this.$('open-create-btn').addEventListener('click', () => {
      const open = this.$('create-room-panel').classList.toggle('hidden');
      this.$('open-create-btn').setAttribute('aria-expanded', String(!open));
      if (!open) this.$('base-score-input').focus();
    });
    this.$('room-search').addEventListener('input', () => {
      this.cancelRoomLoad();
      this.page = 1;
      this.searchTimer = setTimeout(() => this.loadRooms(), 250);
    });
    this.$('available-rooms').addEventListener('change', () => { this.page = 1; this.loadRooms(); });
    this.$('refresh-rooms-btn').addEventListener('click', () => this.loadRooms());
    this.$('rooms-prev-btn').addEventListener('click', () => { this.page--; this.loadRooms(); });
    this.$('rooms-next-btn').addEventListener('click', () => { this.page++; this.loadRooms(); });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.roomRequest) this.loadRooms();
    });
    window.addEventListener('storage', event => {
      if (event.key !== 'sanda1-auth-change') return;
      this.user = null;
      this.stop();
      this.callbacks.onAuthLost();
      this.start();
    });
  }

  /** @param {string} url @param {object} [body] @param {AbortSignal} [signal] */
  async api(url, body, signal) {
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store',
      ...(body !== undefined ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000) });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || '请求失败，请稍后重试'), { status: response.status });
    return data;
  }

  /** @param {string} id */
  showScreen(id) {
    document.querySelectorAll('.screen').forEach(screen => screen.classList.toggle('active', screen.id === id));
  }

  showAuth(mode = 'login') {
    this.stop();
    this.showScreen(`${mode}-screen`);
    this.$(`${mode}-error`).textContent = '';
    this.$(`${mode}-username`).focus();
  }

  async start() {
    this.showScreen('loading-screen');
    this.$('auth-retry-btn').classList.add('hidden');
    this.$('startup-status').textContent = '正在连接…';
    try {
      const { user } = await this.api('/api/auth/me');
      if (user) this.authenticated(user);
      else this.showAuth();
    } catch {
      this.$('startup-status').textContent = '暂时无法连接服务器';
      this.$('auth-retry-btn').classList.remove('hidden');
    }
  }

  /** @param {Event} event @param {'login' | 'register'} mode */
  async submitAuth(event, mode) {
    event.preventDefault();
    const button = this.button(`${mode}-submit-btn`);
    if (button.disabled) return;
    /** @type {{username:string; password:string; displayName?:string}} */
    const body = { username: this.input(`${mode}-username`).value.trim(), password: this.input(`${mode}-password`).value };
    const errorBox = this.$(`${mode}-error`);
    errorBox.textContent = '';
    if (mode === 'register') {
      body.displayName = this.input('register-name').value.trim();
      if (body.password !== this.input('register-confirm').value) { errorBox.textContent = '两次输入的密码不一致'; return; }
    }
    button.disabled = true;
    try {
      const { user } = await this.api(`/api/auth/${mode}`, body);
      /** @type {HTMLFormElement} */ (this.$(`${mode}-form`)).reset();
      this.broadcastAuthChange();
      this.authenticated(user);
    } catch (error) { errorBox.textContent = error instanceof Error && 'status' in error ? error.message : '连接失败，请稍后重试'; }
    finally { button.disabled = false; }
  }

  /** @param {import('../src/client').User} user */
  authenticated(user) {
    this.user = user;
    this.$('account-name').textContent = user.displayName;
    this.$('account-username').textContent = `@${user.username}`;
    this.$('account-name').title = user.displayName;
    this.$('account-username').title = `@${user.username}`;
    this.showLobby();
    this.callbacks.onAuthenticated(user);
  }

  broadcastAuthChange() {
    try { localStorage.setItem('sanda1-auth-change', crypto.randomUUID()); } catch { /* Storage can be disabled. */ }
  }

  showLobby() {
    if (!this.user) return;
    this.stop();
    this.showScreen('home-screen');
    this.loadRooms();
  }

  cancelRoomLoad() {
    clearTimeout(this.pollTimer);
    clearTimeout(this.searchTimer);
    this.roomRequest?.abort();
    this.roomRequest = null;
  }

  stop() {
    this.cancelRoomLoad();
    this.button('refresh-rooms-btn').disabled = false;
  }

  expire() {
    this.user = null;
    this.stop();
    this.callbacks.onAuthLost();
    this.showAuth();
    this.$('login-error').textContent = '登录已失效，请重新登录';
  }

  async logout() {
    const button = this.button('logout-btn');
    button.disabled = true;
    try {
      await this.api('/api/auth/logout', {});
      this.broadcastAuthChange();
      this.user = null;
      this.stop();
      this.callbacks.onAuthLost();
      this.showAuth();
    } catch { this.$('lobby-status').textContent = '退出登录失败，请重试'; }
    finally { button.disabled = false; }
  }

  async loadRooms() {
    if (!this.user || !this.$('home-screen').classList.contains('active')) return;
    this.cancelRoomLoad();
    const request = new AbortController();
    this.roomRequest = request;
    const status = this.$('lobby-status');
    const params = new URLSearchParams({ q: this.input('room-search').value.trim(), available: String(this.input('available-rooms').checked), page: String(this.page) });
    this.button('refresh-rooms-btn').disabled = true;
    try {
      const data = await this.api(`/api/rooms?${params}`, undefined, request.signal);
      if (request.signal.aborted) return;
      if (this.page > 1 && !data.rooms.length) { this.page = Math.max(1, Math.ceil(data.total / data.pageSize)); this.loadRooms(); return; }
      this.renderRooms(data.rooms);
      status.textContent = `共 ${data.total} 个房间`;
      this.$('rooms-page').textContent = `${this.page} / ${Math.max(1, Math.ceil(data.total / data.pageSize))}`;
      this.button('rooms-prev-btn').disabled = this.page <= 1;
      this.button('rooms-next-btn').disabled = this.page * data.pageSize >= data.total;
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof Error && 'status' in error && error.status === 401) { this.expire(); return; }
      status.textContent = '房间列表更新失败，请刷新重试';
    } finally {
      if (this.roomRequest === request) {
        this.roomRequest = null;
        this.button('refresh-rooms-btn').disabled = false;
        this.pollTimer = setTimeout(() => {
          if (!document.hidden) this.loadRooms();
        }, 5000);
      }
    }
  }

  /** @param {import('../src/client').RoomListing[]} rooms */
  renderRooms(rooms) {
    const list = this.$('room-list');
    list.replaceChildren();
    this.$('empty-rooms').classList.toggle('hidden', rooms.length > 0);
    if (!rooms.length) {
      const filtered = this.input('room-search').value.trim() || this.input('available-rooms').checked;
      this.$('empty-message').textContent = filtered ? '没有匹配的房间，试试其他筛选条件' : '还没有房间，开一桌邀请好友吧';
    }
    const states = { waiting: '等待开局', bidding: '叫分中', exchanging: '埋牌中', 'choosing-trump': '选主中', playing: '对局中', ended: '结算中' };
    for (const room of rooms) {
      const row = document.createElement('li'); row.className = 'lobby-room';
      const identity = document.createElement('div'); identity.className = 'lobby-room-identity';
      const id = document.createElement('strong'); id.textContent = room.id;
      const host = document.createElement('span'); host.textContent = `房主 ${room.host}`;
      identity.append(id, host);
      const count = document.createElement('span'); count.className = 'lobby-room-count'; count.textContent = `${room.playerCount} / ${room.capacity} 人`;
      const stakes = document.createElement('span'); stakes.className = 'lobby-room-stakes'; stakes.textContent = `底分 ${room.baseScore} · 加分 ${room.levelScore}`;
      const state = document.createElement('span'); state.className = `room-state ${room.state === 'waiting' ? 'waiting' : ''}`; state.textContent = states[room.state] || '对局中';
      const button = document.createElement('button'); button.className = 'btn btn-small btn-secondary';
      const icon = document.createElement('img'); icon.className = 'icon'; icon.src = 'assets/icons/log-in.svg'; icon.alt = '';
      const label = document.createElement('span'); label.textContent = room.rejoinable ? '返回牌局' : room.joinable ? '加入' : room.state === 'waiting' ? '已满' : '进行中';
      button.append(icon, label); button.disabled = !room.joinable;
      button.setAttribute('aria-label', `${label.textContent} ${room.id}`);
      button.addEventListener('click', () => this.callbacks.onJoin(room.id));
      row.append(identity, count, stakes, state, button); list.append(row);
    }
  }
}
