import type {
  AdminOverview,
  AdminRoomRow,
  AdminSettings,
  LeaderboardResponse,
  ProfileUpdatePayload,
  PublicSettings,
  User,
} from './types';
import { isWailsDesktop, normalizeServerUrl } from './platform';

export class ApiClient {
  private baseUrl: string;
  private token: string;

  constructor(baseUrl: string, token = '') {
    this.baseUrl = normalizeServerUrl(baseUrl);
    this.token = token;
  }

  setServer(baseUrl: string, token = '') {
    this.baseUrl = normalizeServerUrl(baseUrl);
    this.token = token;
  }

  setToken(token: string) {
    this.token = token;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  getToken(): string {
    return this.token;
  }

  private resolveUrl(path: string): string {
    if (!isWailsDesktop() && (!this.baseUrl || this.baseUrl === window.location.origin)) {
      return path;
    }
    return `${this.baseUrl}${path}`;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (this.token) {
      headers.set('Authorization', `Bearer ${this.token}`);
    }
    const res = await fetch(this.resolveUrl(path), {
      ...init,
      headers,
      credentials: isWailsDesktop() ? 'omit' : 'same-origin',
      cache: 'no-store',
    });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    if (text) {
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        data = {};
      }
    }
    if (!res.ok) {
      throw new Error((data.error as string) || `请求失败 (${res.status})`);
    }
    return data as T;
  }

  me() {
    return this.request<{ user: User | null; settings: PublicSettings }>('/api/me');
  }

  updateProfile(payload: ProfileUpdatePayload) {
    return this.request<{ user: User }>('/api/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  changePassword(currentPassword: string, password: string) {
    return this.request<{ ok: boolean; token: string }>('/api/me/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, password }),
    });
  }

  rooms() {
    return this.request<{ rooms: AdminRoomRow[] }>('/api/rooms');
  }

  login(username: string, password: string) {
    return this.request<{ user: User; token: string }>('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  }

  register(username: string, password: string, inviteCode: string, nickname = '', avatar = '') {
    return this.request<{ user: User; token: string }>('/api/register', {
      method: 'POST',
      body: JSON.stringify({ username, nickname, avatar, password, inviteCode }),
    });
  }

  logout() {
    return this.request<{ ok: boolean }>('/api/logout', { method: 'POST' });
  }

  leaderboard(level: string) {
    return this.request<LeaderboardResponse>(`/api/leaderboard?level=${encodeURIComponent(level)}`);
  }

  voiceConfig() {
    return this.request<RTCConfiguration>('/api/voice/config');
  }

  // Admin APIs
  adminOverview() {
    return this.request<AdminOverview>('/api/admin/overview');
  }

  adminCreateUser(username: string, password: string, nickname = '') {
    return this.request<{ ok: boolean; id: number }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ username, nickname, password }),
    });
  }

  adminSetDisabled(id: number, disabled: boolean) {
    return this.request<{ ok: boolean }>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ disabled }),
    });
  }

  adminResetPassword(id: number, password: string) {
    return this.request<{ ok: boolean }>(`/api/admin/users/${id}/password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  }

  adminDeleteUser(id: number) {
    return this.request<{ ok: boolean }>(`/api/admin/users/${id}`, {
      method: 'DELETE',
    });
  }

  adminCloseRoom(code: string) {
    return this.request<{ ok: boolean }>(`/api/admin/rooms/${encodeURIComponent(code)}`, {
      method: 'DELETE',
    });
  }

  adminSaveSettings(settings: AdminSettings) {
    return this.request<{ ok: boolean; settings: AdminSettings }>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  }

  adminChangePassword(currentPassword: string, password: string) {
    return this.request<{ ok: boolean }>('/api/admin/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, password }),
    });
  }
}
