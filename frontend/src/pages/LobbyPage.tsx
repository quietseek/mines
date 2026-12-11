import React, { useState } from 'react';
import { ArrowRight, Plus, RefreshCw, Users } from 'lucide-react';
import { LEVELS, type AdminRoomRow, type LeaderboardEntry, type LevelKey } from '../lib/types';
import { PreviewField } from '../components/PreviewField';
import { UserAvatar } from '../components/UserAvatar';

interface LobbyPageProps {
  myStats?: LeaderboardEntry | null;
  onlineRooms: AdminRoomRow[];
  defaultLevel: LevelKey;
  connected: boolean;
  maintenance: boolean;
  isAdmin: boolean;
  pendingRoom?: string;
  pendingError?: string;
  onCreateRoom: (level: LevelKey) => Promise<void>;
  onJoinRoom: (code: string) => Promise<void>;
  onRefreshRooms: () => void;
  onCancelPending: () => void;
  onRetryPending: () => void;
  onOpenLeaderboard: () => void;
}

export const LobbyPage: React.FC<LobbyPageProps> = ({
  myStats,
  onlineRooms,
  defaultLevel,
  connected,
  maintenance,
  isAdmin,
  pendingRoom,
  pendingError,
  onCreateRoom,
  onJoinRoom,
  onRefreshRooms,
  onCancelPending,
  onRetryPending,
  onOpenLeaderboard,
}) => {
  const [level, setLevel] = useState<LevelKey>(defaultLevel || 'classic');
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const blocked = !connected || (maintenance && !isAdmin);

  const handleCreate = async () => {
    setError('');
    setBusy(true);
    try {
      await onCreateRoom(level);
    } catch (err: any) {
      setError(err?.message || '创建失败');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinCode = async (code: string) => {
    setError('');
    setBusy(true);
    try {
      await onJoinRoom(code);
    } catch (err: any) {
      setError(err?.message || '加入失败');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = roomCode.trim().toUpperCase();
    if (code.length !== 6) {
      setError('请输入 6 位房间码');
      return;
    }
    await handleJoinCode(code);
  };

  return (
    <div className="center-stage">
      <div className="lobby-layout">
        {pendingRoom && (
          <div className="server-bar" style={{ borderColor: 'var(--accent-border)' }}>
            <span style={{ fontSize: 13 }}>
              {pendingError ? `加入 ${pendingRoom} 失败：${pendingError}` : `正在加入 ${pendingRoom}…`}
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              {pendingError && (
                <button type="button" className="btn btn-primary btn-sm" onClick={onRetryPending}>
                  重试
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" onClick={onCancelPending}>
                取消
              </button>
            </div>
          </div>
        )}

        {/* Group 1 & 2: Top/Bottom Flush-Aligned */}
        <div className="lobby-top">
          <PreviewField
            showStats
            stats={myStats}
            onOpenLeaderboard={onOpenLeaderboard}
          />

          <div className="card lobby-action-card">
            <div>
              <div className="card-header">
                <h2 className="card-title">开始游戏</h2>
              </div>

              <div className="level-grid" role="radiogroup" aria-label="棋盘难度">
                {LEVELS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`level-card${level === item.key ? ' active' : ''}`}
                    onClick={() => setLevel(item.key)}
                  >
                    <span className="level-name">{item.name}</span>
                    <span className="level-meta mono">
                      {item.width}×{item.height} · {item.mines}雷
                    </span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={busy || blocked}
                onClick={handleCreate}
              >
                <Plus size={16} /> 创建房间
              </button>
            </div>

            <div>
              <div className="divider-line">或加入房间</div>

              <form onSubmit={handleJoinSubmit}>
                <div className="join-row">
                  <input
                    className="mono"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    maxLength={6}
                    placeholder="6 位房间码"
                    autoComplete="off"
                  />
                  <button
                    type="submit"
                    className="btn btn-secondary"
                    disabled={busy || blocked || roomCode.trim().length !== 6}
                  >
                    加入 <ArrowRight size={15} />
                  </button>
                </div>
              </form>

              {error && <p className="form-error" style={{ marginTop: 10, marginBottom: 0 }}>{error}</p>}
            </div>
          </div>
        </div>

        {/* Group 3: Full-Width Horizontal Online Rooms Bar */}
        <section className="online-rooms-bar" aria-label="在线房间">
          <div className="online-rooms-head">
            <span className="online-rooms-title">
              <span className={`dot ${onlineRooms.length > 0 ? 'online' : ''}`} />
              在线房间
              <span className="mono online-rooms-count">{onlineRooms.length}</span>
            </span>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              onClick={onRefreshRooms}
              title="刷新房间"
              aria-label="刷新房间"
            >
              <RefreshCw size={12} />
            </button>
          </div>

          {onlineRooms.length === 0 ? (
            <div className="online-rooms-empty">暂无在线房间，创建一局邀请朋友加入</div>
          ) : (
            <div className="online-rooms-strip">
              {onlineRooms.map((r) => {
                const full = r.members >= 8;
                return (
                  <div key={r.code} className="online-room-tile">
                    <div className="online-room-tile-top">
                      <span className="mono online-room-code">{r.code}</span>
                      <span className="mono online-room-members">
                        <Users size={11} /> {r.members}/8
                      </span>
                    </div>
                    <div className="online-room-tile-bottom">
                      <span className="online-room-meta">
                        {r.hostAvatar && (
                          <UserAvatar avatar={r.hostAvatar} name={r.host || '房主'} size={16} />
                        )}
                        <span className="online-room-meta-text">
                          {r.level} · {r.host || '房主'}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm online-room-join"
                        disabled={busy || blocked || full}
                        onClick={() => void handleJoinCode(r.code)}
                      >
                        {full ? '已满' : '加入'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
