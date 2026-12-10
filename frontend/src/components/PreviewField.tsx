import React, { useState } from 'react';
import { ShieldCheck, Trophy, Users, Zap } from 'lucide-react';
import { FlagIcon } from './Icons';
import type { LeaderboardEntry } from '../lib/types';

interface CellSample {
  t: 'c' | 'f' | 'o';
  n?: number;
}

const INITIAL_SAMPLE: CellSample[] = [
  { t: 'o' }, { t: 'o' }, { t: 'o', n: 1 }, { t: 'f' }, { t: 'c' }, { t: 'c' }, { t: 'c' }, { t: 'c' }, { t: 'c' },
  { t: 'o' }, { t: 'o', n: 1 }, { t: 'o', n: 2 }, { t: 'o', n: 2 }, { t: 'o', n: 2 }, { t: 'c' }, { t: 'c' }, { t: 'f' }, { t: 'c' },
  { t: 'o' }, { t: 'o', n: 1 }, { t: 'f' }, { t: 'o', n: 1 }, { t: 'o', n: 1 }, { t: 'o', n: 1 }, { t: 'o', n: 2 }, { t: 'o', n: 2 }, { t: 'c' },
  { t: 'o' }, { t: 'o', n: 1 }, { t: 'o', n: 1 }, { t: 'o', n: 1 }, { t: 'o' }, { t: 'o' }, { t: 'o', n: 1 }, { t: 'f' }, { t: 'c' },
  { t: 'o' }, { t: 'o' }, { t: 'o' }, { t: 'o' }, { t: 'o', n: 1 }, { t: 'o', n: 1 }, { t: 'o', n: 2 }, { t: 'o', n: 2 }, { t: 'c' },
  { t: 'o' }, { t: 'o' }, { t: 'o' }, { t: 'o', n: 1 }, { t: 'f' }, { t: 'o', n: 2 }, { t: 'c' }, { t: 'c' }, { t: 'c' },
];

interface PreviewFieldProps {
  showStats?: boolean;
  stats?: LeaderboardEntry | null;
  onOpenLeaderboard?: () => void;
}

export const PreviewField: React.FC<PreviewFieldProps> = ({
  showStats = false,
  stats,
  onOpenLeaderboard,
}) => {
  const [cells, setCells] = useState<CellSample[]>(INITIAL_SAMPLE);

  const toggleSample = (idx: number) => {
    setCells((prev) =>
      prev.map((c, i) => {
        if (i !== idx || c.t === 'o') return c;
        return { t: c.t === 'f' ? 'c' : 'f' };
      })
    );
  };

  return (
    <div className="preview-showcase">
      <div className="preview-card">
        <div className="preview-meta mono">
          <span>CLASSIC FIELD</span>
          <span>12 × 12 · 26 MINES</span>
        </div>
        <div className="preview-grid">
          {cells.map((cell, i) => (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              onClick={() => toggleSample(i)}
              className={`preview-cell ${
                cell.t === 'c'
                  ? 'closed interactive'
                  : cell.t === 'f'
                  ? 'flagged interactive'
                  : `open${cell.n ? ` n${cell.n}` : ''}`
              }`}
              aria-hidden="true"
            >
              {cell.t === 'f' ? (
                <FlagIcon size={15} />
              ) : cell.n ? (
                cell.n
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {showStats ? (
        <button
          type="button"
          className="personal-strip"
          onClick={onOpenLeaderboard}
          title="查看排行榜"
        >
          <div className="personal-stat">
            <span className="personal-label"><Trophy size={11} /> 胜局</span>
            <strong className="mono">{stats ? stats.wins : 0}</strong>
          </div>
          <div className="personal-stat">
            <span className="personal-label">胜率</span>
            <strong className="mono">{stats ? `${stats.winRate}%` : '—'}</strong>
          </div>
          <div className="personal-stat">
            <span className="personal-label">累计挖格</span>
            <strong className="mono">{stats ? stats.revealed : 0}</strong>
          </div>
        </button>
      ) : (
        <div className="preview-tags">
          <span className="pill"><Zap size={12} /> 实时同步</span>
          <span className="pill"><Users size={12} /> 最多 8 人</span>
          <span className="pill"><ShieldCheck size={12} /> 首击安全</span>
        </div>
      )}
    </div>
  );
};
