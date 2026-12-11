import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Crown,
  Heart,
  ImageDown,
  Maximize2,
  Mic,
  MicOff,
  Minus,
  Moon,
  PhoneOff,
  Pickaxe,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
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
import { FlagIcon, MineIcon, QuestionIcon } from '../components/Icons';
import {
  FLAG_COLORS,
  flagColorName,
  getDisplayName,
  normalizeFlagColor,
  type BoardActionType,
  type BoardMode,
  type FlagColorKey,
  type ReviveNotice,
  type RoomSnapshot,
  type User,
} from '../lib/types';
import type { VoiceViewState } from '../lib/voice';
import { Board, MAX_BOARD_ZOOM, MIN_BOARD_ZOOM } from '../components/Board';
import { ExportBoardModal } from '../components/ExportBoardModal';
import { UserAvatar } from '../components/UserAvatar';
import { WindowControls } from '../components/WindowControls';
import { copyText, toggleAppFullscreen, toggleMaximizeWindow } from '../lib/platform';

interface RoomPageProps {
  room: RoomSnapshot;
  user: User;
  siteName?: string;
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
  onAction: (type: BoardActionType, index: number) => void;
  onRestart: () => void;
  onChangeFlagColor: (color: FlagColorKey) => Promise<void> | void;
  onChangeReviveLimit: (count: number) => Promise<void> | void;
  onOpenInvite: () => void;
  onOpenLeaderboard: () => void;
  onOpenProfile: () => void;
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
  siteName,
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
  onChangeFlagColor,
  onChangeReviveLimit,
  onOpenInvite,
  onOpenLeaderboard,
  onOpenProfile,
  onVoiceJoin,
  onVoiceLeave,
  onVoiceMute,
  onVoiceVolume,
  onVoiceRetry,
  onVoiceUnlock,
  onToast,
}) => {
  const [mode, setMode] = useState<BoardMode>('reveal');
  const [zoom, setZoom] = useState(1);
  const [audioModalOpen, setAudioModalOpen] = useState(false);
  const [flagColorModalOpen, setFlagColorModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [savingFlagColor, setSavingFlagColor] = useState(false);
  const [savingReviveLimit, setSavingReviveLimit] = useState(false);
  const [roomModalTab, setRoomModalTab] = useState<'members' | 'events' | null>(null);
  const [reviveAlert, setReviveAlert] = useState<ReviveNotice | null>(null);
  const lastReviveAtRef = useRef<number>(room.game.lastRevive?.at ?? 0);
  const [now, setNow] = useState(() => Date.now());

  const { game } = room;
  const isHost = room.host === user.id;
  const remaining = Math.max(0, game.mines - game.flags);
  const totalSafe = game.width * game.height - game.mines;
  const maxRevives = Math.max(0, game.maxRevives ?? room.reviveLimit ?? 1);
  const revivesUsed = Math.max(0, game.revivesUsed ?? 0);
  const remainingRevives = Math.max(0, maxRevives - revivesUsed);
  const maxAllowedRevives = Math.max(1, room.members.length);
  const roomReviveLimit = Math.max(0, Math.min(maxAllowedRevives, room.reviveLimit ?? maxRevives));
  const disabled = !connected || (maintenance && user.role !== 'admin');
  const voiceJoined = voice.phase === 'joined';
  const voiceJoining = voice.phase === 'joining';
  const latestEvent = room.events[0] || null;
  const myMember = room.members.find((m) => m.id === user.id);
  const myFlagColor = normalizeFlagColor(myMember?.flagColor ?? user.flagColor);

  const memberNames = useMemo(
    () => new Map(room.members.map((m) => [m.id, getDisplayName(m)])),
    [room.members]
  );

  const ownerByColor = useMemo(() => {
    const map = new Map<FlagColorKey, { id: number; username: string }>();
    for (const m of room.members) {
      map.set(normalizeFlagColor(m.flagColor), { id: m.id, username: getDisplayName(m) });
    }
    return map;
  }, [room.members]);

  const handleSelectFlagColor = async (color: FlagColorKey) => {
    if (disabled || savingFlagColor || color === myFlagColor) return;
    const owner = ownerByColor.get(color);
    if (owner && owner.id !== user.id) return;
    setSavingFlagColor(true);
    try {
      await onChangeFlagColor(color);
    } finally {
      setSavingFlagColor(false);
    }
  };

  const handleStepReviveLimit = async (delta: number) => {
    if (!isHost || disabled || savingReviveLimit) return;
    const next = Math.max(0, Math.min(room.members.length, roomReviveLimit + delta));
    if (next === roomReviveLimit) return;
    setSavingReviveLimit(true);
    try {
      await onChangeReviveLimit(next);
    } finally {
      setSavingReviveLimit(false);
    }
  };

  useEffect(() => {
    setZoom(1);
  }, [room.code, game.level]);

  useEffect(() => {
    lastReviveAtRef.current = game.lastRevive?.at ?? 0;
    setReviveAlert(null);
  }, [room.code, game.round]);

  useEffect(() => {
    if (!game.lastRevive || game.lastRevive.at <= lastReviveAtRef.current) return;
    lastReviveAtRef.current = game.lastRevive.at;
    setReviveAlert(game.lastRevive);
    const id = setTimeout(() => {
      setReviveAlert((cur) => (cur?.at === game.lastRevive?.at ? null : cur));
    }, 3800);
    return () => clearTimeout(id);
  }, [game.lastRevive]);

  useEffect(() => {
    if (game.status !== 'playing') {
      setReviveAlert(null);
    }
  }, [game.status]);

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
        <div className="hud-group hud-left">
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

        <div className="hud-group hud-right">
          <span className={`dot ${connected ? 'online' : 'offline'}`} title={connected ? '已连接' : '连接中断'} />
          <button
            type="button"
            className="room-avatar-btn"
            onClick={onOpenProfile}
            title={`${getDisplayName(user)} · 个人资料与修改密码`}
            aria-label="个人资料与修改密码"
          >
            <UserAvatar avatar={user.avatar} name={getDisplayName(user)} size={24} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setExportModalOpen(true)}
            title="导出棋局图片"
            aria-label="导出棋局图片"
          >
            <ImageDown size={16} />
          </button>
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
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setExportModalOpen(true)}
                title="导出棋局图片"
              >
                <ImageDown size={13} /> 导出
              </button>
              {isHost && (
                <button type="button" className="btn btn-primary btn-sm" onClick={onRestart}>
                  再来一局
                </button>
              )}
            </div>
          )}

          {reviveAlert && game.status === 'playing' && (
            <div className="result-chip revived" role="alert">
              <ShieldAlert size={15} />
              <span>
                {reviveAlert.by} 触雷触发复活 · 剩余 {reviveAlert.remaining}/{reviveAlert.max} 次
              </span>
            </div>
          )}

          <Board
            game={game}
            mode={mode}
            zoom={zoom}
            memberNames={memberNames}
            onZoomChange={setZoom}
            disabled={disabled}
            onAction={onAction}
          />

          {/* Unified Bottom Bar: Full-width on desktop (controls left, feed right); stacked on mobile (feed top, controls bottom) */}
          <div className="room-bottom-bar">
            <div className="bottom-bar-controls">
              <div className="mode-pill" role="group" aria-label="点击模式">
                <button
                  type="button"
                  className={mode === 'reveal' ? 'active' : ''}
                  onClick={() => setMode('reveal')}
                  title="左键挖开（右键/长按可循环标旗与问号）"
                  aria-label="挖开"
                >
                  <Pickaxe size={14} />
                  <span className="mode-label">挖开</span>
                </button>
                <button
                  type="button"
                  className={mode === 'flag' ? 'active flag-active' : 'flag-mode-btn'}
                  data-flag-color={myFlagColor}
                  onClick={() => setMode('flag')}
                  title="点击或右键标旗"
                  aria-label="标旗"
                >
                  <FlagIcon size={14} />
                  <span className="mode-label">标旗</span>
                </button>
                <button
                  type="button"
                  className={mode === 'question' ? 'active question-active' : 'question-mode-btn'}
                  onClick={() => setMode('question')}
                  title="标记疑问（?）"
                  aria-label="疑问"
                >
                  <QuestionIcon size={14} />
                  <span className="mode-label">疑问</span>
                </button>
              </div>

              <button
                type="button"
                className={`btn btn-secondary btn-sm dock-compact dock-flag-btn${flagColorModalOpen ? ' dock-btn-active' : ''}`}
                data-flag-color={myFlagColor}
                disabled={disabled}
                onClick={() => setFlagColorModalOpen(true)}
                title={`旗子颜色：${flagColorName(myFlagColor)}（右键标旗 · 点击更换）`}
                aria-label={`旗子颜色：${flagColorName(myFlagColor)}`}
              >
                <span className="dock-flag-swatch" aria-hidden="true">
                  <FlagIcon size={13} />
                </span>
                <span className="dock-label">旗色</span>
              </button>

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

              {/* Desktop Board Zoom Controls */}
              <div className="zoom-group desktop-only" role="group" aria-label="棋盘缩放">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={zoom <= MIN_BOARD_ZOOM}
                  onClick={() => setZoom((z) => Math.max(MIN_BOARD_ZOOM, Number((z - 0.1).toFixed(2))))}
                  title="缩小棋盘（滚轮亦可调节）"
                  aria-label="缩小棋盘"
                >
                  <Minus size={13} />
                </button>
                <button
                  type="button"
                  className={`zoom-reset mono${zoom !== 1 ? ' zoomed' : ''}`}
                  onClick={() => setZoom(1)}
                  title="恢复自适应占满（100%）"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={zoom >= MAX_BOARD_ZOOM}
                  onClick={() => setZoom((z) => Math.min(MAX_BOARD_ZOOM, Number((z + 0.1).toFixed(2))))}
                  title="放大棋盘（滚轮亦可调节）"
                  aria-label="放大棋盘"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>

            <span className="bottom-bar-divider desktop-only" aria-hidden="true" />

            <div className="bottom-bar-feed">
              <button
                type="button"
                className="ticker-life-btn mono"
                onClick={() => setRoomModalTab('members')}
                title={`可复活次数：本局剩余 ${remainingRevives}/${maxRevives} 次${isHost ? '（点击设置）' : ''}`}
                aria-label={`可复活次数 ${remainingRevives}/${maxRevives}`}
              >
                <Heart
                  size={11}
                  style={{
                    color:
                      game.status === 'lost'
                        ? 'var(--text-muted)'
                        : remainingRevives > 0
                        ? 'var(--danger)'
                        : 'var(--warn)',
                  }}
                  fill={game.status === 'lost' || remainingRevives === 0 ? 'none' : 'currentColor'}
                />
                <span>{remainingRevives}/{maxRevives}</span>
              </button>
              <button
                type="button"
                className="ticker-event-btn"
                onClick={() => setRoomModalTab('events')}
                title="查看全部动态"
              >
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
                <div className="ticker-members desktop-wide-only">
                  {room.members.slice(0, 3).map((m) => {
                    const vp = voiceByUserId.get(m.id);
                    const speaking = vp ? voice.speakingIds.has(vp.id) : false;
                    const mColor = normalizeFlagColor(m.flagColor);
                    const mName = getDisplayName(m);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`ticker-member-chip${speaking ? ' speaking' : ''}`}
                        onClick={() => setRoomModalTab('members')}
                        title={`${mName} · 旗色 ${flagColorName(mColor)} · 本局挖开 ${m.score} 格`}
                      >
                        <UserAvatar avatar={m.avatar} name={mName} size={16} />
                        <span className={`dot ${m.online ? 'online' : 'offline'}`} />
                        <span className="member-flag-icon" data-flag-color={mColor} aria-hidden="true">
                          <FlagIcon size={11} />
                        </span>
                        <span>{mName}</span>
                        <span className="mono ticker-member-score">{m.score}</span>
                      </button>
                    );
                  })}
                  {room.members.length > 3 && (
                    <button
                      type="button"
                      className="ticker-member-chip mono"
                      onClick={() => setRoomModalTab('members')}
                    >
                      +{room.members.length - 3}
                    </button>
                  )}
                </div>
                {zoom !== 1 && (
                  <button
                    type="button"
                    className="zoom-reset mono mobile-only"
                    onClick={() => setZoom(1)}
                    title="还原自适应占满"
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
                    style={{
                      color:
                        game.status === 'lost'
                          ? 'var(--text-muted)'
                          : remainingRevives > 0
                          ? 'var(--danger)'
                          : 'var(--warn)',
                    }}
                    fill={game.status === 'lost' || remainingRevives === 0 ? 'none' : 'currentColor'}
                  />
                  复活 {remainingRevives}/{maxRevives} · {game.name} #{game.round}
                </span>
              </div>
              <button type="button" className="icon-btn" onClick={() => setRoomModalTab(null)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>

            <div className="revive-setting-card">
              <div className="revive-setting-info">
                <div className="revive-setting-title">
                  <Heart
                    size={13}
                    style={{ color: remainingRevives > 0 && game.status !== 'lost' ? 'var(--danger)' : 'var(--warn)' }}
                    fill={remainingRevives > 0 && game.status !== 'lost' ? 'currentColor' : 'none'}
                  />
                  <span>可复活次数</span>
                  <span className="mono revive-setting-badge">
                    本局剩余 {remainingRevives}/{maxRevives}
                  </span>
                </div>
                <p className="revive-setting-desc">
                  触雷仅提醒不揭露雷区，超出次数则结束；上限不超过房间人数（{room.members.length} 人）
                </p>
              </div>
              {isHost ? (
                <div className="revive-stepper" role="group" aria-label="设置房间可复活次数">
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={disabled || savingReviveLimit || roomReviveLimit <= 0}
                    onClick={() => void handleStepReviveLimit(-1)}
                    title="减少复活次数"
                    aria-label="减少复活次数"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="mono revive-stepper-val">
                    {roomReviveLimit}/{room.members.length}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={disabled || savingReviveLimit || roomReviveLimit >= room.members.length}
                    onClick={() => void handleStepReviveLimit(1)}
                    title="增加复活次数"
                    aria-label="增加复活次数"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              ) : (
                <span className="pill mono revive-readonly-pill">
                  {roomReviveLimit} 次 · 房主控制
                </span>
              )}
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
                  const mColor = normalizeFlagColor(m.flagColor);
                  const mName = getDisplayName(m);
                  const showHandle = mName !== m.username;
                  return (
                    <div key={m.id} className={`member-row${speaking ? ' speaking-row' : ''}`}>
                      <div className="member-left">
                        <span className="member-avatar-wrap">
                          <UserAvatar avatar={m.avatar} name={mName} size={28} />
                          <span className={`member-status-dot dot ${m.online ? 'online' : 'offline'}`} />
                        </span>
                        <div className="member-name-wrap">
                          <div className="member-name-line">
                            <span className="member-name">
                              {mName}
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
                          {(m.bio || showHandle) && (
                            <span className="member-subtext" title={m.bio || `@${m.username}`}>
                              {m.bio || `@${m.username}`}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="member-right">
                        {m.id === user.id ? (
                          <button
                            type="button"
                            className="member-flag-btn"
                            data-flag-color={mColor}
                            disabled={disabled}
                            onClick={() => {
                              setRoomModalTab(null);
                              setFlagColorModalOpen(true);
                            }}
                            title={`当前旗色：${flagColorName(mColor)}，点击更换`}
                          >
                            <FlagIcon size={12} />
                            <span>{flagColorName(mColor)}</span>
                          </button>
                        ) : (
                          <span
                            className="member-flag-pill"
                            data-flag-color={mColor}
                            title={`旗色：${flagColorName(mColor)}`}
                          >
                            <FlagIcon size={12} />
                            <span>{flagColorName(mColor)}</span>
                          </span>
                        )}
                        <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                          {m.score} 格
                        </span>
                      </div>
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

      {/* Flag Color Picker Modal */}
      {flagColorModalOpen && (
        <div className="backdrop" onClick={() => setFlagColorModalOpen(false)}>
          <div className="modal" role="dialog" aria-label="旗子颜色设置" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="member-flag-icon" data-flag-color={myFlagColor} aria-hidden="true">
                  <FlagIcon size={16} />
                </span>
                旗子颜色
              </h3>
              <button type="button" className="icon-btn" onClick={() => setFlagColorModalOpen(false)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>

            <div className="flag-picker-preview">
              <div className="tile closed flagged flag-preview-tile" data-flag-color={myFlagColor} aria-hidden="true">
                <FlagIcon size={19} />
              </div>
              <div className="flag-picker-meta">
                <div className="flag-picker-current">
                  <UserAvatar avatar={user.avatar} name={getDisplayName(user)} size={20} />
                  <span>{getDisplayName(user)}</span>
                  <span className="member-flag-pill" data-flag-color={myFlagColor}>
                    {flagColorName(myFlagColor)}
                  </span>
                </div>
                <p>房间内每位玩家的旗子颜色互不相同，更换后当前棋盘上你的旗帜会同步变色。</p>
              </div>
            </div>

            <div className="flag-color-grid" role="radiogroup" aria-label="选择旗子颜色">
              {FLAG_COLORS.map((opt) => {
                const owner = ownerByColor.get(opt.key);
                const isMine = opt.key === myFlagColor;
                const takenByOther = Boolean(owner && owner.id !== user.id);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={isMine}
                    disabled={disabled || savingFlagColor || takenByOther}
                    className={`flag-color-option${isMine ? ' selected' : ''}${takenByOther ? ' taken' : ''}`}
                    data-flag-color={opt.key}
                    onClick={() => void handleSelectFlagColor(opt.key)}
                    title={
                      isMine
                        ? `${opt.name}（当前使用）`
                        : takenByOther
                        ? `${opt.name}（已被 ${owner?.username} 使用）`
                        : `切换为${opt.name}`
                    }
                  >
                    <span className="flag-option-tile" data-flag-color={opt.key} aria-hidden="true">
                      <FlagIcon size={15} />
                    </span>
                    <span className="flag-option-info">
                      <span className="flag-option-name">{opt.name}</span>
                      <span className="flag-option-status">
                        {isMine ? (
                          <>
                            <Check size={11} /> 当前
                          </>
                        ) : takenByOther ? (
                          `${owner?.username} 使用中`
                        ) : (
                          '可选'
                        )}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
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

      <ExportBoardModal
        open={exportModalOpen}
        room={room}
        theme={theme}
        siteName={siteName}
        onClose={() => setExportModalOpen(false)}
        onToast={onToast}
      />
    </div>
  );
};
