import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Clock,
  Copy,
  Crown,
  Heart,
  Maximize2,
  Mic,
  MicOff,
  Moon,
  PhoneOff,
  Pickaxe,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Target,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FlagIcon, MineIcon } from '../components/Icons';
import type { RoomSnapshot, User } from '../lib/types';
import type { VoiceViewState } from '../lib/voice';
import { Board } from '../components/Board';
import { WindowControls } from '../components/WindowControls';
import { copyText, toggleAppFullscreen, toggleMaximizeWindow } from '../lib/platform';

interface RoomPageProps {
  room: RoomSnapshot;
  user: User;
  serverBaseUrl: string;
  connected: boolean;
  maintenance: boolean;
  announcement: string;
  theme: 'dark' | 'light';
  soundEnabled: boolean;
  soundVolume: number;
  voice: VoiceViewState;
  onToggleTheme: () => void;
  onToggleSound: () => void;
  onSoundVolume: (v: number) => void;
  onLeave: () => void;
  onAction: (type: 'reveal' | 'flag' | 'chord', index: number) => void;
  onRestart: () => void;
  onOpenInvite: () => void;
  onOpenLeaderboard: () => void;
  onVoiceJoin: () => void;
  onVoiceLeave: () => void;
  onVoiceMute: () => void;
  onVoiceVolume: (v: number) => void;
  onVoiceRetry: () => void;
  onVoiceUnlock: () => void;
  onToast: (msg: string) => void;
}

function formatTimer(startedAt: number | null, endedAt: number | null, now: number): string {
  if (!startedAt) return '00:00';
  const end = endedAt ?? now;
  const sec = Math.max(0, Math.floor((end - startedAt) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatEventTime(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export const RoomPage: React.FC<RoomPageProps> = ({
  room,
  user,
  serverBaseUrl,
  connected,
  maintenance,
  announcement,
  theme,
  soundEnabled,
  soundVolume,
  voice,
  onToggleTheme,
  onToggleSound,
  onSoundVolume,
  onLeave,
  onAction,
  onRestart,
  onOpenInvite,
  onOpenLeaderboard,
  onVoiceJoin,
  onVoiceLeave,
  onVoiceMute,
  onVoiceVolume,
  onVoiceRetry,
  onVoiceUnlock,
  onToast,
}) => {
  const [mode, setMode] = useState<'reveal' | 'flag'>('reveal');
  const [zoom, setZoom] = useState(1);
  const [audioModalOpen, setAudioModalOpen] = useState(false);
  const [roomModalTab, setRoomModalTab] = useState<'members' | 'events' | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const { game } = room;
  const isHost = room.host === user.id;
  const remaining = Math.max(0, game.mines - game.flags);
  const totalSafe = game.width * game.height - game.mines;
  const disabled = !connected || (maintenance && user.role !== 'admin');
  const voiceJoined = voice.phase === 'joined';
  const voiceJoining = voice.phase === 'joining';
  const latestEvent = room.events[0] || null;

  useEffect(() => {
    if (game.status !== 'playing') return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [game.status, game.startedAt]);

  useEffect(() => {
    if (voice.error && !audioModalOpen) {
      onToast(voice.error);
    }
  }, [voice.error, audioModalOpen, onToast]);

  const handleCopyCode = async () => {
    const base = serverBaseUrl || window.location.origin;
    const link = user.inviteCode
      ? `${base}/?room=${room.code}&invite=${encodeURIComponent(user.inviteCode)}`
      : `${base}/?room=${room.code}`;
    if (await copyText(link)) {
      onToast(`已复制房间链接 (${room.code})`);
    }
  };

  const handleVoiceToggle = () => {
    if (voiceJoined || voiceJoining) {
      onVoiceLeave();
      return;
    }
    if (!voice.supported) {
      onToast('需 HTTPS 才能使用语音');
      return;
    }
    onVoiceJoin();
  };

  const voiceByUserId = new Map(voice.participants.map((p) => [p.userId, p]));

  return (
    <div className="room-shell">
      <header
        className="room-hud drag-region"
        onDoubleClick={(e) => {
          if (e.target === e.currentTarget) void toggleMaximizeWindow();
        }}
      >
        <div className="hud-group">
          <button type="button" className="icon-btn" onClick={onLeave} title="返回大厅" aria-label="返回大厅">
            <ArrowLeft size={18} />
          </button>
          <button type="button" className="code-pill mono" onClick={handleCopyCode} title="复制邀请链接">
            {room.code}
            <Copy size={12} style={{ color: 'var(--text-secondary)' }} />
          </button>
        </div>

        <div className="hud-metrics mono" aria-label="游戏数据">
          <span className="hud-metric mines" title="剩余雷数">
            <MineIcon size={15} /> {remaining}
          </span>
          <span className="hud-metric timer" title="用时">
            <Clock size={14} /> {formatTimer(game.startedAt, game.endedAt, now)}
          </span>
          <span className="hud-metric progress" title="进度">
            <Target size={14} />
            <span>{game.opened}/{totalSafe}</span>
            <span className="hud-progress-track" aria-hidden="true">
              <span
                className="hud-progress-fill"
                style={{ width: `${totalSafe > 0 ? Math.min(100, Math.round((game.opened / totalSafe) * 100)) : 0}%` }}
              />
            </span>
          </span>
        </div>

        <div className="hud-group">
          <span className={`dot ${connected ? 'online' : 'offline'}`} title={connected ? '已连接' : '连接中断'} />
          <button type="button" className="icon-btn" onClick={onOpenInvite} title="邀请" aria-label="邀请">
            <UserPlus size={16} />
          </button>
          <button type="button" className="icon-btn" onClick={onOpenLeaderboard} title="排行榜" aria-label="排行榜">
            <Trophy size={16} />
          </button>
          <button type="button" className="icon-btn" onClick={onToggleTheme} title="切换主题" aria-label="切换主题">
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            type="button"
            className="icon-btn desktop-only"
            onClick={() => void toggleAppFullscreen()}
            title="全屏"
            aria-label="全屏"
          >
            <Maximize2 size={15} />
          </button>
          <WindowControls />
        </div>
      </header>

      {(!connected || maintenance || announcement) && (
        <div className={`notice-bar${!connected || maintenance ? ' warn' : ''}`}>
          {!connected ? '连接中断，正在重连…' : maintenance ? '系统维护中' : announcement}
        </div>
      )}

      <div className="room-body">
        <div className="board-stage">
          {game.status === 'won' && (
            <div className="result-chip won" role="status">
              <span>合作通关 · {formatTimer(game.startedAt, game.endedAt, now)}</span>
              {isHost && (
                <button type="button" className="btn btn-primary btn-sm" onClick={onRestart}>
                  再来一局
                </button>
              )}
            </div>
          )}

          <Board
            game={game}
            mode={mode}
            zoom={zoom}
            onZoomChange={setZoom}
            disabled={disabled}
            onAction={onAction}
          />

          {/* Zero-Overlap Slim Live Activity Bar (normal flex flow, never covers the minefield) */}
          <div className="live-ticker">
            <button
              type="button"
              className="ticker-event-btn"
              onClick={() => setRoomModalTab('events')}
              title="查看全部动态"
            >
              <span className="ticker-life mono">
                <Heart
                  size={11}
                  style={{ color: game.status === 'lost' ? 'var(--text-muted)' : 'var(--danger)' }}
                  fill={game.status === 'lost' ? 'none' : 'currentColor'}
                />
                {game.status === 'lost' ? '0/1' : '1/1'}
              </span>
              {latestEvent ? (
                <>
                  <span className="event-time mono">{formatEventTime(latestEvent.at)}</span>
                  <span className="ticker-text">{latestEvent.text}</span>
                </>
              ) : (
                <span className="ticker-text">{game.name} · #{game.round}</span>
              )}
            </button>

            <div className="ticker-right">
              <div className="ticker-members desktop-only">
                {room.members.slice(0, 4).map((m) => {
                  const vp = voiceByUserId.get(m.id);
                  const speaking = vp ? voice.speakingIds.has(vp.id) : false;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`ticker-member-chip${speaking ? ' speaking' : ''}`}
                      onClick={() => setRoomModalTab('members')}
                      title={`${m.username} · 本局挖开 ${m.score} 格`}
                    >
                      <span className={`dot ${m.online ? 'online' : 'offline'}`} />
                      <span>{m.username}</span>
                      <span className="mono ticker-member-score">{m.score}</span>
                    </button>
                  );
                })}
                {room.members.length > 4 && (
                  <button
                    type="button"
                    className="ticker-member-chip mono"
                    onClick={() => setRoomModalTab('members')}
                  >
                    +{room.members.length - 4}
                  </button>
                )}
              </div>
              {zoom !== 1 && (
                <button
                  type="button"
                  className="zoom-reset mono"
                  onClick={() => setZoom(1)}
                  title="还原 100% 缩放"
                >
                  {Math.round(zoom * 100)}%
                </button>
              )}
              <button
                type="button"
                className="ticker-meta-btn mono desktop-only"
                onClick={() => setRoomModalTab('members')}
                title="查看成员"
              >
                {game.name} · #{game.round}
              </button>
            </div>
          </div>

          <div className="board-dock">
            <div className="mode-pill" role="group" aria-label="点击模式">
              <button
                type="button"
                className={mode === 'reveal' ? 'active' : ''}
                onClick={() => setMode('reveal')}
              >
                <Pickaxe size={14} /> 挖开
              </button>
              <button
                type="button"
                className={mode === 'flag' ? 'active flag-active' : ''}
                onClick={() => setMode('flag')}
              >
                <FlagIcon size={14} /> 标旗
              </button>
            </div>

            {isHost && (
              <button
                type="button"
                className="btn btn-secondary btn-sm dock-compact"
                disabled={disabled}
                onClick={onRestart}
                title="新一局"
                aria-label="新一局"
              >
                <RotateCcw size={14} />
                <span className="dock-label">重开</span>
              </button>
            )}

            {/* Single Join / Leave Voice Button */}
            <button
              type="button"
              className={`btn btn-sm dock-compact ${
                voiceJoined
                  ? 'dock-voice-on'
                  : voiceJoining
                  ? 'dock-btn-active'
                  : 'btn-secondary'
              }`}
              disabled={!connected}
              onClick={handleVoiceToggle}
              title={voiceJoined ? '断开语音' : voiceJoining ? '取消连接语音' : '加入语音'}
              aria-label={voiceJoined ? '断开语音' : '加入语音'}
            >
              {voiceJoined ? <PhoneOff size={14} /> : <Mic size={14} />}
              <span className="dock-label">
                {voiceJoined ? '断开' : voiceJoining ? '连接中' : '语音'}
              </span>
              {voice.participants.length > 0 && (
                <span className="mono" style={{ fontSize: 11.5 }}>{voice.participants.length}</span>
              )}
            </button>

            {/* Single Audio & Sound Settings Modal Button */}
            <button
              type="button"
              className={`btn btn-secondary btn-sm dock-icon-only${audioModalOpen ? ' dock-btn-active' : ''}`}
              onClick={() => setAudioModalOpen(true)}
              title="音量与音效"
              aria-label="音量与音效"
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>

            {/* Members & Activity Modal Button */}
            <button
              type="button"
              className={`btn btn-secondary btn-sm${roomModalTab ? ' dock-btn-active' : ''}`}
              onClick={() => setRoomModalTab('members')}
              title="成员与动态"
              aria-label="成员与动态"
            >
              <Users size={14} />
              <span className="mono">{room.members.length}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Members & Activity Unified Modal (Zero Board Obstruction) */}
      {roomModalTab && (
        <div className="backdrop" onClick={() => setRoomModalTab(null)}>
          <div className="modal" role="dialog" aria-label="成员与动态" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <h3>房间状态</h3>
                <span className="pill mono" style={{ height: 24, fontSize: 11.5 }}>
                  <Heart
                    size={11}
                    style={{ color: game.status === 'lost' ? 'var(--text-muted)' : 'var(--danger)' }}
                    fill={game.status === 'lost' ? 'none' : 'currentColor'}
                  />
                  {game.status === 'lost' ? '0/1' : '1/1'} · {game.name} #{game.round}
                </span>
              </div>
              <button type="button" className="icon-btn" onClick={() => setRoomModalTab(null)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>

            <div className="segmented" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={roomModalTab === 'members'}
                className={roomModalTab === 'members' ? 'active' : ''}
                onClick={() => setRoomModalTab('members')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Users size={13} /> 成员 ({room.members.length}/8)
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={roomModalTab === 'events'}
                className={roomModalTab === 'events' ? 'active' : ''}
                onClick={() => setRoomModalTab('events')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Activity size={13} /> 动态 ({room.events.length})
                </span>
              </button>
            </div>

            {roomModalTab === 'members' ? (
              <div className="member-list" style={{ maxHeight: 320, overflowY: 'auto' }}>
                {room.members.map((m) => {
                  const vp = voiceByUserId.get(m.id);
                  const speaking = vp ? voice.speakingIds.has(vp.id) : false;
                  return (
                    <div key={m.id} className={`member-row${speaking ? ' speaking-row' : ''}`}>
                      <div className="member-left">
                        <span className={`dot ${m.online ? 'online' : 'offline'}`} />
                        <span className="member-name">
                          {m.username}
                          {m.id === user.id ? ' (你)' : ''}
                        </span>
                        {m.id === room.host && (
                          <Crown size={13} style={{ color: 'var(--warn)', flexShrink: 0 }} />
                        )}
                        {vp && (
                          vp.muted ? (
                            <MicOff size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                          ) : (
                            <Mic
                              size={12}
                              style={{ color: speaking ? 'var(--success)' : 'var(--text-secondary)', flexShrink: 0 }}
                            />
                          )
                        )}
                      </div>
                      <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        {m.score} 格
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <ol className="event-list" style={{ maxHeight: 320 }}>
                {room.events.length === 0 && (
                  <li style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '20px 0' }}>
                    暂无动态
                  </li>
                )}
                {room.events.map((ev) => (
                  <li key={ev.id} className="event-row">
                    <span className="event-time mono">{formatEventTime(ev.at)}</span>
                    <span className="event-text">{ev.text}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}

      {/* Audio & Voice Settings Modal */}
      {audioModalOpen && (
        <div className="backdrop" onClick={() => setAudioModalOpen(false)}>
          <div className="modal" role="dialog" aria-label="音量与音效" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <SlidersHorizontal size={16} /> 音量与音效
              </h3>
              <button type="button" className="icon-btn" onClick={() => setAudioModalOpen(false)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>

            <div className="audio-modal-block">
              <div className="switch-row" style={{ margin: '0 0 12px' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} style={{ color: 'var(--text-muted)' }} />}
                  <span style={{ fontSize: 13.5, fontWeight: 550 }}>游戏音效</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={soundEnabled}
                  className={`switch-btn${soundEnabled ? ' on' : ''}`}
                  onClick={onToggleSound}
                >
                  <span className="switch-thumb" />
                </button>
              </div>

              <div className="slider-row" style={{ marginTop: 0 }}>
                <span style={{ width: 64 }}>音效音量</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  disabled={!soundEnabled}
                  value={Math.round(soundVolume * 100)}
                  onChange={(e) => onSoundVolume(Number(e.target.value) / 100)}
                  aria-label="音效音量"
                />
                <span className="mono" style={{ width: 38, textAlign: 'right' }}>
                  {Math.round(soundVolume * 100)}%
                </span>
              </div>
            </div>

            <div className="audio-modal-block" style={{ marginBottom: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ fontSize: 13.5, fontWeight: 550 }}>房间语音</span>
                <span className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {voice.participants.length} / 8
                </span>
              </div>

              <div className="slider-row" style={{ marginTop: 0, marginBottom: 12 }}>
                <span style={{ width: 64 }}>队友音量</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(voice.volume * 100)}
                  onChange={(e) => onVoiceVolume(Number(e.target.value) / 100)}
                  aria-label="队友音量"
                />
                <span className="mono" style={{ width: 38, textAlign: 'right' }}>
                  {Math.round(voice.volume * 100)}%
                </span>
              </div>

              {voiceJoined && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${voice.muted ? 'btn-danger' : 'btn-secondary'}`}
                    style={{ flex: 1 }}
                    onClick={onVoiceMute}
                  >
                    {voice.muted ? <MicOff size={14} /> : <Mic size={14} />}
                    {voice.muted ? '取消静音' : '静音麦克风'}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={onVoiceLeave}>
                    <PhoneOff size={14} /> 断开
                  </button>
                </div>
              )}

              {voice.error && (
                <p className="form-error" style={{ fontSize: 12.5, marginBottom: 8 }}>{voice.error}</p>
              )}

              {voiceJoined && (voice.hasFailedPeer || voice.hasBlockedAudio) && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                  {voice.hasFailedPeer && (
                    <button type="button" className="btn btn-secondary btn-sm btn-full" onClick={onVoiceRetry}>
                      <RefreshCw size={13} /> 重连语音
                    </button>
                  )}
                  {voice.hasBlockedAudio && (
                    <button type="button" className="btn btn-primary btn-sm btn-full" onClick={onVoiceUnlock}>
                      <Volume2 size={13} /> 解锁播放
                    </button>
                  )}
                </div>
              )}

              {voice.participants.length > 0 && (
                <div className="member-list">
                  {voice.participants.map((p) => {
                    const speaking = voice.speakingIds.has(p.id);
                    const peerState = voice.peerStates[p.id];
                    return (
                      <div key={p.id} className={`voice-member${speaking ? ' speaking' : ''}`}>
                        <div className="member-left">
                          {p.muted ? (
                            <MicOff size={13} style={{ color: 'var(--text-muted)' }} />
                          ) : (
                            <Mic size={13} style={{ color: speaking ? 'var(--success)' : 'var(--text-secondary)' }} />
                          )}
                          <span className="member-name">
                            {p.username}
                            {p.userId === user.id ? ' (你)' : ''}
                          </span>
                        </div>
                        {peerState === 'failed' && (
                          <span style={{ fontSize: 11, color: 'var(--danger)' }}>异常</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
