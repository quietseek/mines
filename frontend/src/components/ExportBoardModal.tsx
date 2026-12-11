import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Grid,
  ImageDown,
  Info,
  Loader2,
  Moon,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { renderBoardToImage, type RenderedBoardImage } from '../lib/boardExport';
import { canCopyImage, copyPngImage, savePngImage } from '../lib/platform';
import type { RoomSnapshot } from '../lib/types';

interface ExportBoardModalProps {
  open: boolean;
  room: RoomSnapshot;
  theme: 'dark' | 'light';
  siteName?: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const ExportBoardModal: React.FC<ExportBoardModalProps> = ({
  open,
  room,
  theme,
  siteName,
  onClose,
  onToast,
}) => {
  const [exportTheme, setExportTheme] = useState<'dark' | 'light'>(theme);
  const [showHeader, setShowHeader] = useState(true);
  const [showCoords, setShowCoords] = useState(true);
  const [showMembers, setShowMembers] = useState(true);
  const [capturedAt, setCapturedAt] = useState(() => Date.now());

  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [rendered, setRendered] = useState<RenderedBoardImage | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copySupported = canCopyImage();

  // Sync default theme & timestamp each time modal opens
  useEffect(() => {
    if (!open) return;
    setExportTheme(theme);
    setCapturedAt(Date.now());
    setCopied(false);
    setError('');
  }, [open, theme]);

  useEffect(() => {
    return () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    };
  }, []);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Render preview image whenever modal is open and options or board change
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setRendering(true);
    setError('');

    void renderBoardToImage(room, {
      theme: exportTheme,
      showHeader,
      showCoords,
      showMembers,
      siteName,
      now: capturedAt,
    })
      .then((img) => {
        if (!alive) return;
        setRendered(img);
        setRendering(false);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : '生成棋局图片失败');
        setRendering(false);
      });

    return () => {
      alive = false;
    };
  }, [open, room, exportTheme, showHeader, showCoords, showMembers, siteName, capturedAt]);

  if (!open) return null;

  const handleSave = async () => {
    if (!rendered || saving) return;
    setSaving(true);
    try {
      const res = await savePngImage(rendered.filename, rendered.dataUrl, rendered.blob);
      if (res.canceled) return;
      if (res.ok) {
        onToast('棋局图片已保存');
      } else {
        onToast(res.error || '保存图片失败');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!rendered || copying) return;
    setCopying(true);
    try {
      const ok = await copyPngImage(rendered.blob);
      if (ok) {
        setCopied(true);
        if (copiedTimer.current) clearTimeout(copiedTimer.current);
        copiedTimer.current = setTimeout(() => setCopied(false), 2000);
        onToast('棋局图片已复制到剪贴板');
      } else {
        onToast('当前环境不支持复制图片，请直接保存 PNG');
      }
    } finally {
      setCopying(false);
    }
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="modal modal-lg export-modal"
        role="dialog"
        aria-label="导出棋局图片"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <ImageDown size={17} /> 导出棋局图片
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="export-preview-stage">
          {error ? (
            <div className="export-preview-placeholder error">{error}</div>
          ) : rendered ? (
            <>
              <img
                src={rendered.dataUrl}
                alt={`房间 ${room.code} 棋局快照`}
                className="export-preview-img"
              />
              <span className="export-dim-badge mono">
                {rendered.width} × {rendered.height} PNG
              </span>
            </>
          ) : (
            <div className="export-preview-placeholder">
              <Loader2 size={18} className="spin" />
              <span>正在生成棋局图片…</span>
            </div>
          )}
          {rendering && rendered && (
            <div className="export-rendering-tag">
              <Loader2 size={12} className="spin" /> 更新中
            </div>
          )}
        </div>

        <div className="export-controls">
          <div className="export-theme-switch" role="radiogroup" aria-label="导出图片主题">
            <button
              type="button"
              role="radio"
              aria-checked={exportTheme === 'dark'}
              className={exportTheme === 'dark' ? 'active' : ''}
              onClick={() => setExportTheme('dark')}
            >
              <Moon size={13} /> 深色
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={exportTheme === 'light'}
              className={exportTheme === 'light' ? 'active' : ''}
              onClick={() => setExportTheme('light')}
            >
              <Sun size={13} /> 浅色
            </button>
          </div>

          <div className="export-toggles" role="group" aria-label="图片包含内容">
            <button
              type="button"
              className={`export-toggle-chip${showHeader ? ' active' : ''}`}
              aria-pressed={showHeader}
              onClick={() => setShowHeader((v) => !v)}
            >
              <Info size={13} /> 棋局信息
            </button>
            <button
              type="button"
              className={`export-toggle-chip${showCoords ? ' active' : ''}`}
              aria-pressed={showCoords}
              onClick={() => setShowCoords((v) => !v)}
            >
              <Grid size={13} /> 行列坐标
            </button>
            {room.members.length > 0 && (
              <button
                type="button"
                className={`export-toggle-chip${showMembers ? ' active' : ''}`}
                aria-pressed={showMembers}
                onClick={() => setShowMembers((v) => !v)}
              >
                <Users size={13} /> 成员统计
              </button>
            )}
          </div>
        </div>

        <div className="export-actions">
          {copySupported && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!rendered || rendering || copying}
              onClick={() => void handleCopy()}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? '已复制' : copying ? '复制中…' : '复制图片'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!rendered || rendering || saving}
            onClick={() => void handleSave()}
          >
            <Download size={15} />
            {saving ? '保存中…' : '保存 PNG'}
          </button>
        </div>
      </div>
    </div>
  );
};
