import { isWailsDesktop, normalizeServerUrl } from './platform';

type EventHandler = (data: any) => void;

interface PendingAck {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class GameSocket {
  private ws: WebSocket | null = null;
  private baseUrl = '';
  private token = '';
  private closed = true;
  private connected = false;
  private reqSeq = 0;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pending = new Map<string, PendingAck>();
  private listeners = new Map<string, Set<EventHandler>>();

  get isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  on(event: string, fn: EventHandler): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn);
    return () => {
      set?.delete(fn);
    };
  }

  private dispatch(event: string, data?: any) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(data);
      } catch {
        // ignore listener errors
      }
    }
  }

  connect(baseUrl: string, token: string) {
    this.disconnect();
    this.baseUrl = normalizeServerUrl(baseUrl);
    this.token = token;
    this.closed = false;
    this.reconnectAttempts = 0;
    this.openSocket();
  }

  disconnect() {
    this.closed = true;
    this.connected = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error('连接已关闭'));
    }
    this.pending.clear();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private wsEndpoint(): string {
    const base = !isWailsDesktop() && (!this.baseUrl || this.baseUrl === window.location.origin)
      ? window.location.origin
      : this.baseUrl;
    const u = new URL(base);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    u.pathname = '/ws';
    u.search = '';
    return u.toString();
  }

  private openSocket() {
    if (this.closed) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.wsEndpoint());
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = async () => {
      if (this.ws !== ws) return;
      try {
        if (this.token) {
          await this.rawCall(ws, 'auth', { token: this.token }, 7000);
        }
        if (this.ws !== ws || this.closed) return;
        this.connected = true;
        this.reconnectAttempts = 0;
        this.startPing();
        this.dispatch('connect');
      } catch (err) {
        this.dispatch('auth_error', err instanceof Error ? err.message : '认证失败');
        this.disconnect();
      }
    };

    ws.onmessage = (ev) => {
      let msg: { ack?: string; event?: string; ok?: boolean; error?: string; data?: any };
      try {
        msg = JSON.parse(ev.data as string);
      } catch {
        return;
      }
      if (msg.ack) {
        const entry = this.pending.get(msg.ack);
        if (entry) {
          this.pending.delete(msg.ack);
          clearTimeout(entry.timer);
          if (msg.ok) entry.resolve(msg.data ?? {});
          else entry.reject(new Error(msg.error || '操作失败'));
        }
        return;
      }
      if (msg.event) {
        this.dispatch(msg.event, msg.data);
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      const wasConnected = this.connected;
      this.connected = false;
      this.ws = null;
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error('连接已断开'));
      }
      this.pending.clear();
      if (wasConnected) {
        this.dispatch('disconnect');
      }
      if (!this.closed) {
        this.scheduleReconnect();
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  private startPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ event: 'ping' }));
      }
    }, 20000);
  }

  private scheduleReconnect() {
    if (this.closed || this.reconnectTimer) return;
    const delay = Math.min(8000, 600 * Math.pow(1.6, this.reconnectAttempts++));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private rawCall<T>(ws: WebSocket, event: string, data: any, timeoutMs: number): Promise<T> {
    return new Promise((resolve, reject) => {
      if (ws.readyState !== WebSocket.OPEN) {
        reject(new Error('连接已断开'));
        return;
      }
      const id = `r${++this.reqSeq}`;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('请求超时'));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, event, data }));
    });
  }

  call<T = any>(event: string, data: any = {}, timeoutMs = 7000): Promise<T> {
    if (!this.ws || !this.isConnected) {
      return Promise.reject(new Error('尚未连接服务器'));
    }
    return this.rawCall<T>(this.ws, event, data, timeoutMs);
  }

  send(event: string, data: any = {}) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ event, data }));
  }
}
