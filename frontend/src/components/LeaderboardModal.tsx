import React, { useEffect, useState } from 'react';
import { RefreshCw, Trophy, X } from 'lucide-react';
import type { ApiClient } from '../lib/api';
import { getDisplayName, type LeaderboardResponse } from '../lib/types';
import { UserAvatar } from './UserAvatar';

interface LeaderboardModalProps {
  open: boolean;
  api: ApiClient;
  initialLevel?: string;
  onClose: () => void;
}

const TABS = [
  { key: 'all', label: '综合' },
  { key: 'easy', label: '轻松' },
  { key: 'classic', label: '经典' },
  { key: 'expert', label: '挑战' },
  { key: 'hell', label: '地狱' },
];

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return '—';
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  open,
  api,
  initialLevel = 'all',
  onClose,
}) => {
  const [level, setLevel] = useState(initialLevel);
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = async (target: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.leaderboard(target);
      setData(res);
    } catch (err: any) {
      setError(err?.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void load(level);
  }, [open, level]);

  if (!open) return null;

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Trophy size={17} style={{ color: 'var(--warn)' }} /> 排行榜
          </h3>
          <div style={{ display: 'flex', gap: 4 }}>
            <button type="button" className="icon-btn" onClick={() => load(level)} disabled={loading} aria-label="刷新">
              <RefreshCw size={15} />
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="tab-bar" style={{ marginBottom: 12 }}>
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={level === t.key ? 'active' : ''}
              onClick={() => setLevel(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {data?.me && (
          <div
            className="member-row"
            style={{ marginBottom: 12, border: '1px solid var(--accent-soft)', background: 'var(--accent-soft)' }}
          >
            <span className="leaderboard-player-cell" style={{ fontWeight: 600 }}>
              <span className="mono">#{data.me.rank}</span>
              <UserAvatar avatar={data.me.avatar} name={getDisplayName(data.me)} size={24} />
              <span>{getDisplayName(data.me)}</span>
            </span>
            <span className="mono" style={{ fontSize: 12.5 }}>
              {data.me.wins} 胜 · {data.me.winRate}% · {data.me.revealed} 格
            </span>
          </div>
        )}

        {error && <p className="form-error">{error}</p>}

        <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>玩家</th>
                <th>胜局</th>
                <th>胜率</th>
                <th>挖格</th>
                {level !== 'all' && <th>最佳</th>}
              </tr>
            </thead>
            <tbody>
              {!loading && data?.players.length === 0 && (
                <tr>
                  <td colSpan={level !== 'all' ? 6 : 5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                    暂无战绩
                  </td>
                </tr>
              )}
              {data?.players.map((p) => {
                const name = getDisplayName(p);
                return (
                  <tr key={p.id}>
                    <td className="mono">{p.rank}</td>
                    <td>
                      <span className="leaderboard-player-cell" title={p.bio || `@${p.username}`}>
                        <UserAvatar avatar={p.avatar} name={name} size={24} />
                        <span className="leaderboard-player-name">{name}</span>
                      </span>
                    </td>
                    <td className="mono">{p.wins}</td>
                    <td className="mono">{p.winRate}%</td>
                    <td className="mono">{p.revealed}</td>
                    {level !== 'all' && <td className="mono">{formatDuration(p.bestTimeMs)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
