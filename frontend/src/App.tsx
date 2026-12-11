import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, LogOut, Moon, Shield, Sun, Trophy, UserPlus } from 'lucide-react';
import { ApiClient } from './lib/api';
import { GameSocket } from './lib/ws';
import { gameSound, type SoundKind } from './lib/sound';
import { RoomVoiceManager, type VoiceViewState } from './lib/voice';
import {
  checkUpdate as checkDesktopUpdate,
  isWailsDesktop,
  loadClientConfig,
  saveClientConfig,
  saveServerToken,
  toggleMaximizeWindow,
} from './lib/platform';
import {
  getDisplayName,
  type AdminRoomRow,
  type BoardActionType,
  type DesktopConfig,
  type FlagColorKey,
  type LeaderboardEntry,
  type LevelKey,
  type PublicSettings,
  type RoomSnapshot,
  type UpdateCheck,
  type UpdateState,
  type User,
} from './lib/types';
import { AuthPage } from './pages/AuthPage';
import { LobbyPage } from './pages/LobbyPage';
import { RoomPage } from './pages/RoomPage';
import { AdminPage } from './pages/AdminPage';
import { InviteModal } from './components/InviteModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { ProfileModal } from './components/ProfileModal';
import { ServerPicker } from './components/ServerPicker';
import { UpdateModal } from './components/UpdateModal';
import { UserAvatar } from './components/UserAvatar';
import { WindowControls } from './components/WindowControls';

const PENDING_KEY = 'mines.pending.invite';
const PENDING_TTL = 30 * 60 * 1000;

interface PendingInvite {
  room?: string;
  invite?: string;
  at: number;
}

function readPendingInvite(): PendingInvite | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room')?.trim().toUpperCase() || '';
    const invite = params.get('invite')?.trim().toUpperCase() || '';
    if (room || invite) {
      const next: PendingInvite = { room: room || undefined, invite: invite || undefined, at: Date.now() };
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(next));
      return next;
    }
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingInvite;
    if (Date.now() - parsed.at > PENDING_TTL) {
      sessionStorage.removeItem(PENDING_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearPendingInvite() {
  try {
    sessionStorage.removeItem(PENDING_KEY);
    const url = new URL(window.location.href);
    if (url.searchParams.has('room') || url.searchParams.has('invite')) {
      url.searchParams.delete('room');
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  } catch {
    // ignore
  }
}

export const App: React.FC = () => {
  const desktop = useMemo(() => isWailsDesktop(), []);
  const apiRef = useRef<ApiClient>(new ApiClient(''));
  const socketRef = useRef<GameSocket>(new GameSocket());
  const voiceMgrRef = useRef<RoomVoiceManager | null>(null);
  const prevGameRef = useRef<{ code: string; round: number; status: string; revivesUsed: number } | null>(null);

  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<DesktopConfig>({
    servers: [{ name: '默认服务', url: 'http://127.0.0.1:3654' }],
    activeUrl: 'http://127.0.0.1:3654',
    tokens: {},
    theme: 'dark',
  });
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<PublicSettings>({
    siteName: '扫雷联机',
    announcement: '',
    maintenance: false,
    defaultLevel: 'classic',
  });
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [view, setView] = useState<'main' | 'admin'>(() =>
    window.location.pathname === '/admin' ? 'admin' : 'main'
  );

  const [pending, setPending] = useState<PendingInvite | null>(() => readPendingInvite());
  const [pendingError, setPendingError] = useState('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>({ checking: false });
  const [myStats, setMyStats] = useState<LeaderboardEntry | null>(null);
  const [onlineRooms, setOnlineRooms] = useState<AdminRoomRow[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(gameSound.isEnabled);
  const [soundVolume, setSoundVolume] = useState(gameSound.currentVolume);
  const [voiceState, setVoiceState] = useState<VoiceViewState>({
    supported: false,
    phase: 'idle',
    selfId: null,
    muted: false,
    volume: 0.8,
    participants: [],
    speakingIds: new Set(),
    peerStates: {},
    hasFailedPeer: false,
    hasBlockedAudio: false,
    error: '',
  });

  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  }, []);

  const runCheckUpdate = useCallback(async (manual = true): Promise<UpdateCheck> => {
    setUpdateState((prev) => ({ ...prev, checking: true }));
    let result: UpdateCheck;
    try {
      result = await checkDesktopUpdate(manual);
    } catch {
      result = { ok: false, hasUpdate: false, installable: false, error: '检查更新失败，请稍后重试' };
    }
    setUpdateState({ checking: false, result });
    return result;
  }, []);

  const openUpdateModal = useCallback(() => {
    setUpdateOpen(true);
    if (!updateState.checking) {
      void runCheckUpdate(true);
    }
  }, [runCheckUpdate, updateState.checking]);

  // Auto-check updates on desktop launch (uses 6h disk cache on Go side)
  useEffect(() => {
    if (!desktop) return;
    const timer = setTimeout(() => {
      void runCheckUpdate(false).then((res) => {
        if (res.ok && res.hasUpdate && res.latest) {
          showToast(`发现新版本 v${res.latest}`);
        }
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [desktop, runCheckUpdate, showToast]);

  // Apply theme to root element
  useEffect(() => {
    document.documentElement.dataset.theme = config.theme;
  }, [config.theme]);

  // Update page title
  useEffect(() => {
    document.title = room ? `${room.code} · ${settings.siteName}` : settings.siteName || '扫雷联机';
  }, [room?.code, settings.siteName]);

  // Browser back/forward sync for /admin
  useEffect(() => {
    const onPop = () => setView(window.location.pathname === '/admin' ? 'admin' : 'main');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigateView = (next: 'main' | 'admin') => {
    setView(next);
    if (!desktop) {
      const target = next === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== target) {
        window.history.pushState({}, '', target);
      }
    }
  };

  // Initialize voice manager once
  useEffect(() => {
    const mgr = new RoomVoiceManager(socketRef.current, apiRef.current, setVoiceState);
    voiceMgrRef.current = mgr;
    setVoiceState(mgr.getState());
    return () => {
      mgr.destroy();
      voiceMgrRef.current = null;
    };
  }, []);

  // Socket event bindings
  useEffect(() => {
    const sock = socketRef.current;
    const unsubs = [
      sock.on('connect', () => setConnected(true)),
      sock.on('disconnect', () => setConnected(false)),
      sock.on('auth_error', () => {
        setConnected(false);
        setRoom(null);
        setUser(null);
      }),
      sock.on('settings', (next: PublicSettings) => setSettings(next)),
      sock.on('profile', (next: User) => {
        if (next && typeof next.id === 'number') {
          setUser(next);
        }
      }),
      sock.on('rooms', (list: AdminRoomRow[]) => setOnlineRooms(Array.isArray(list) ? list : [])),
      sock.on('left', () => {
        setRoom(null);
        prevGameRef.current = null;
        voiceMgrRef.current?.setRoom(null, []);
      }),
      sock.on('room', (snap: RoomSnapshot) => {
        const prev = prevGameRef.current;
        if (prev && prev.code === snap.code && prev.round === snap.game.round) {
          if (snap.game.revivesUsed > prev.revivesUsed) {
            gameSound.play('revive');
          } else if (
            prev.status === 'playing' &&
            (snap.game.status === 'won' || snap.game.status === 'lost')
          ) {
            gameSound.play(snap.game.status);
          }
        }
        prevGameRef.current = {
          code: snap.code,
          round: snap.game.round,
          status: snap.game.status,
          revivesUsed: snap.game.revivesUsed ?? 0,
        };
        setRoom(snap);
        voiceMgrRef.current?.setRoom(snap.code, snap.voice || []);
      }),
    ];
    return () => {
      unsubs.forEach((u) => u());
      sock.disconnect();
    };
  }, []);

  const hydrateSession = useCallback(async (serverUrl: string, token: string) => {
    socketRef.current.disconnect();
    setRoom(null);
    setConnected(false);
    prevGameRef.current = null;
    apiRef.current.setServer(serverUrl, token);

    try {
      const res = await apiRef.current.me();
      setSettings(res.settings);
      setUser(res.user);
      if (res.user) {
        socketRef.current.connect(serverUrl, token);
      }
    } catch {
      setUser(null);
    }
  }, []);

  // Initial startup
  useEffect(() => {
    let active = true;
    (async () => {
      const loaded = await loadClientConfig();
      if (!active) return;
      setConfig(loaded);
      const token = loaded.tokens[loaded.activeUrl] || '';
      await hydrateSession(loaded.activeUrl, token);
      if (active) setReady(true);
    })();
    return () => { active = false; };
  }, [hydrateSession]);

  const refreshRooms = useCallback(() => {
    apiRef.current
      .rooms()
      .then((res) => setOnlineRooms(res.rooms || []))
      .catch(() => {});
  }, []);

  // Load personal compact stats & active rooms when on Lobby
  useEffect(() => {
    if (!user || room || view !== 'main') return;
    let alive = true;
    apiRef.current
      .leaderboard('all')
      .then((res) => { if (alive) setMyStats(res.me); })
      .catch(() => {});
    apiRef.current
      .rooms()
      .then((res) => { if (alive) setOnlineRooms(res.rooms || []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [user, room, view]);

  // Auto-join pending room link once connected
  const tryJoinPending = useCallback(async (roomCode: string) => {
    setPendingError('');
    try {
      await socketRef.current.call('join', { code: roomCode });
      clearPendingInvite();
      setPending(null);
    } catch (err: any) {
      setPendingError(err?.message || '无法加入房间');
    }
  }, []);

  useEffect(() => {
    if (connected && user && !room && pending?.room && view === 'main') {
      void tryJoinPending(pending.room);
    }
  }, [connected, user, room, pending?.room, view, tryJoinPending]);

  const handleUpdateConfig = async (next: DesktopConfig) => {
    setConfig(next);
    await saveClientConfig(next);
  };

  const handleSelectServer = (url: string) => {
    const token = config.tokens[url] || '';
    void hydrateSession(url, token);
  };

  const handleToggleTheme = () => {
    const nextTheme = config.theme === 'dark' ? 'light' : 'dark';
    void handleUpdateConfig({ ...config, theme: nextTheme });
  };

  const handleLogin = async (username: string, password: string) => {
    const res = await apiRef.current.login(username, password);
    apiRef.current.setToken(res.token);
    await saveServerToken(config.activeUrl, res.token);
    setConfig((c) => ({ ...c, tokens: { ...c.tokens, [c.activeUrl]: res.token } }));
    setUser(res.user);
    socketRef.current.connect(config.activeUrl, res.token);
    if (!pending?.room) {
      clearPendingInvite();
      setPending(null);
    }
  };

  const handleRegister = async (username: string, password: string, inviteCode: string, nickname = '') => {
    const res = await apiRef.current.register(username, password, inviteCode, nickname);
    apiRef.current.setToken(res.token);
    await saveServerToken(config.activeUrl, res.token);
    setConfig((c) => ({ ...c, tokens: { ...c.tokens, [c.activeUrl]: res.token } }));
    setUser(res.user);
    socketRef.current.connect(config.activeUrl, res.token);
    if (!pending?.room) {
      clearPendingInvite();
      setPending(null);
    }
  };

  const handlePasswordChanged = async (newToken: string) => {
    if (!newToken) return;
    apiRef.current.setToken(newToken);
    await saveServerToken(config.activeUrl, newToken);
    setConfig((c) => ({ ...c, tokens: { ...c.tokens, [c.activeUrl]: newToken } }));
    socketRef.current.connect(config.activeUrl, newToken);
  };

  const handleLogout = async () => {
    try {
      await apiRef.current.logout();
    } catch {
      // ignore
    }
    voiceMgrRef.current?.leave(false, '');
    socketRef.current.disconnect();
    apiRef.current.setToken('');
    await saveServerToken(config.activeUrl, '');
    setConfig((c) => {
      const tokens = { ...c.tokens };
      delete tokens[c.activeUrl];
      return { ...c, tokens };
    });
    setRoom(null);
    setUser(null);
    setConnected(false);
    if (view === 'admin') navigateView('main');
  };

  const handleCreateRoom = async (level: LevelKey) => {
    await socketRef.current.call('create', { level });
  };

  const handleJoinRoom = async (code: string) => {
    await socketRef.current.call('join', { code });
  };

  const handleLeaveRoom = async () => {
    voiceMgrRef.current?.leave(true, '');
    try {
      await socketRef.current.call('leave');
    } catch {
      setRoom(null);
    }
  };

  const handleBoardAction = async (type: BoardActionType, index: number) => {
    if (!room) return;
    try {
      const res = await socketRef.current.call<{ sound?: SoundKind | null }>('action', {
        type,
        index,
        round: room.game.round,
      });
      if (res?.sound) gameSound.play(res.sound);
    } catch (err: any) {
      showToast(err?.message || '操作失败');
    }
  };

  const handleRestart = async () => {
    try {
      await socketRef.current.call('restart', {});
    } catch (err: any) {
      showToast(err?.message || '重开失败');
    }
  };

  const handleChangeFlagColor = async (color: FlagColorKey) => {
    try {
      await socketRef.current.call('flag_color', { color });
      setUser((prev) => (prev ? { ...prev, flagColor: color } : prev));
    } catch (err: any) {
      showToast(err?.message || '更换旗子颜色失败');
    }
  };

  const handleChangeReviveLimit = async (count: number) => {
    try {
      await socketRef.current.call('revive_limit', { count });
    } catch (err: any) {
      showToast(err?.message || '设置复活次数失败');
    }
  };

  if (!ready) return null;

  // Full-focus Room View
  if (user && room && view === 'main') {
    return (
      <>
        <RoomPage
          room={room}
          user={user}
          siteName={settings.siteName}
          serverBaseUrl={config.activeUrl}
          connected={connected}
          maintenance={settings.maintenance}
          announcement={settings.announcement}
          theme={config.theme}
          soundEnabled={soundEnabled}
          soundVolume={soundVolume}
          voice={voiceState}
          onToggleTheme={handleToggleTheme}
          onToggleSound={() => {
            const next = !soundEnabled;
            gameSound.setEnabled(next);
            setSoundEnabled(next);
          }}
          onSoundVolume={(v) => {
            gameSound.setVolume(v);
            setSoundVolume(v);
          }}
          onLeave={handleLeaveRoom}
          onAction={handleBoardAction}
          onRestart={handleRestart}
          onChangeFlagColor={handleChangeFlagColor}
          onChangeReviveLimit={handleChangeReviveLimit}
          onOpenInvite={() => setInviteOpen(true)}
          onOpenLeaderboard={() => setLeaderboardOpen(true)}
          onOpenProfile={() => setProfileOpen(true)}
          onVoiceJoin={() => void voiceMgrRef.current?.join()}
          onVoiceLeave={() => voiceMgrRef.current?.leave(true, '')}
          onVoiceMute={() => void voiceMgrRef.current?.toggleMute()}
          onVoiceVolume={(v) => voiceMgrRef.current?.setVolume(v)}
          onVoiceRetry={() => voiceMgrRef.current?.retry()}
          onVoiceUnlock={() => voiceMgrRef.current?.unlockPlayback()}
          onToast={showToast}
        />
        <InviteModal
          open={inviteOpen}
          inviteCode={user.inviteCode || ''}
          serverBaseUrl={config.activeUrl}
          roomCode={room.code}
          onClose={() => setInviteOpen(false)}
          onCopied={showToast}
        />
        <LeaderboardModal
          open={leaderboardOpen}
          api={apiRef.current}
          initialLevel={room.game.level}
          onClose={() => setLeaderboardOpen(false)}
        />
        <ProfileModal
          open={profileOpen}
          user={user}
          api={apiRef.current}
          onClose={() => setProfileOpen(false)}
          onUserUpdated={setUser}
          onPasswordChanged={handlePasswordChanged}
          onToast={showToast}
        />
        {desktop && (
        <UpdateModal
          open={updateOpen}
          siteName={settings.siteName}
          update={updateState}
          onCheck={() => void runCheckUpdate(true)}
          onClose={() => setUpdateOpen(false)}
        />
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
      </>
    );
  }

  return (
    <div className="app-container">
      <header
        className="topbar drag-region"
        onDoubleClick={(e) => {
          if (e.target === e.currentTarget) void toggleMaximizeWindow();
        }}
      >
        <button
          type="button"
          className="brand-mark"
          onClick={() => navigateView('main')}
        >
          <span className="brand-grid" aria-hidden="true">
            <span /><span /><span />
            <span /><span /><span />
            <span /><span /><span />
          </span>
          <span>{settings.siteName || '扫雷联机'}</span>
        </button>

        <div className="topbar-actions">
          {desktop && user && (
            <ServerPicker
              variant="pill"
              config={config}
              onSelect={handleSelectServer}
              onUpdateConfig={handleUpdateConfig}
            />
          )}

          {user && (
            <>
              <button
                type="button"
                className="user-pill-btn"
                onClick={() => setProfileOpen(true)}
                title={`${getDisplayName(user)} (@${user.username}) · 编辑个人资料与修改密码`}
                aria-label="个人资料与修改密码"
              >
                <UserAvatar avatar={user.avatar} name={getDisplayName(user)} size={22} />
                <span className="user-pill-name desktop-only">{getDisplayName(user)}</span>
                <span className={`dot ${connected ? 'online' : 'warn'}`} />
              </button>
              {user.role === 'admin' && view !== 'admin' && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => navigateView('admin')}
                  title="管理后台"
                  aria-label="管理后台"
                >
                  <Shield size={17} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                onClick={() => setInviteOpen(true)}
                title="邀请好友"
                aria-label="邀请好友"
              >
                <UserPlus size={17} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLeaderboardOpen(true)}
                title="排行榜"
                aria-label="排行榜"
              >
                <Trophy size={17} />
              </button>
            </>
          )}

          {desktop && (
            <button
              type="button"
              className={`icon-btn update-trigger${updateState.result?.ok && updateState.result.hasUpdate ? ' has-update' : ''}`}
              onClick={openUpdateModal}
              title={updateState.result?.ok && updateState.result.hasUpdate ? `发现新版本 v${updateState.result.latest}` : '检查更新'}
              aria-label="检查更新"
            >
              <ArrowDownToLine size={17} />
              {updateState.result?.ok && updateState.result.hasUpdate && <span className="update-dot" />}
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={handleToggleTheme}
            title="切换主题"
            aria-label="切换主题"
          >
            {config.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          {user && (
            <button
              type="button"
              className="icon-btn"
              onClick={handleLogout}
              title="退出登录"
              aria-label="退出登录"
            >
              <LogOut size={17} />
            </button>
          )}

          <WindowControls />
        </div>
      </header>

      {(settings.maintenance || settings.announcement) && view === 'main' && (
        <div className={`notice-bar${settings.maintenance ? ' warn' : ''}`}>
          {settings.maintenance ? '系统维护中' : settings.announcement}
        </div>
      )}

      {view === 'admin' ? (
        <AdminPage
          api={apiRef.current}
          user={user}
          onBack={() => navigateView('main')}
          onLoggedOut={handleLogout}
          onToast={showToast}
        />
      ) : !user ? (
        <AuthPage
          siteName={settings.siteName}
          initialInviteCode={pending?.invite || ''}
          showServerPicker={desktop}
          config={config}
          onSelectServer={handleSelectServer}
          onUpdateConfig={handleUpdateConfig}
          onLogin={handleLogin}
          onRegister={handleRegister}
        />
      ) : (
        <LobbyPage
          myStats={myStats}
          onlineRooms={onlineRooms}
          defaultLevel={settings.defaultLevel}
          connected={connected}
          maintenance={settings.maintenance}
          isAdmin={user.role === 'admin'}
          pendingRoom={pending?.room}
          pendingError={pendingError}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onRefreshRooms={refreshRooms}
          onCancelPending={() => {
            clearPendingInvite();
            setPending(null);
            setPendingError('');
          }}
          onRetryPending={() => {
            if (pending?.room) void tryJoinPending(pending.room);
          }}
          onOpenLeaderboard={() => setLeaderboardOpen(true)}
        />
      )}

      {user && (
        <>
          <InviteModal
            open={inviteOpen}
            inviteCode={user.inviteCode || ''}
            serverBaseUrl={config.activeUrl}
            onClose={() => setInviteOpen(false)}
            onCopied={showToast}
          />
          <LeaderboardModal
            open={leaderboardOpen}
            api={apiRef.current}
            onClose={() => setLeaderboardOpen(false)}
          />
          <ProfileModal
            open={profileOpen}
            user={user}
            api={apiRef.current}
            onClose={() => setProfileOpen(false)}
            onUserUpdated={setUser}
            onPasswordChanged={handlePasswordChanged}
            onToast={showToast}
          />
        </>
      )}

      {desktop && (
        <UpdateModal
          open={updateOpen}
          siteName={settings.siteName}
          update={updateState}
          onCheck={() => void runCheckUpdate(true)}
          onClose={() => setUpdateOpen(false)}
        />
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
};

export default App;
