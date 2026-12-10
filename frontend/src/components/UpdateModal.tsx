import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw, X } from 'lucide-react';
import { getAppInfo, installUpdate, onUpdateProgress, openExternalUrl } from '../lib/platform';
import type { AppInfo, UpdateProgress, UpdateState } from '../lib/types';

interface UpdateModalProps {
  open: boolean;
  siteName?: string;
  update: UpdateState;
  onCheck: () => void;
  onClose: () => void;
}

const formatMB = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  siteName,
  update,
  onCheck,
  onClose,
}) => {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [installing, setInstalling] = useState<UpdateProgress | null>(null);
  const [installError, setInstallError] = useState('');

  useEffect(() => {
    if (!open) return;
    void getAppInfo().then(setInfo);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    return onUpdateProgress(setInstalling);
  }, [open]);

  if (!open) return null;

  const r = update.result;

  const handleInstall = async () => {
    setInstallError('');
    setInstalling({ phase: 'download', received: 0, total: 0 });
    const res = await installUpdate();
    if (!res.ok) {
      setInstalling(null);
      setInstallError(res.error || '更新失败');
    }
  };

  const progressText = !installing
    ? ''
    : installing.phase === 'install'
      ? '正在安装，完成后会自动重新打开…'
      : installing.total > 0
        ? `正在下载 ${Math.floor((installing.received / installing.total) * 100)}%（${formatMB(installing.received)} / ${formatMB(installing.total)} MB）`
        : `正在下载 ${formatMB(installing.received)} MB`;

  const statusText = installing
    ? progressText
    : installError
      ? `自动更新失败：${installError}`
      : update.checking
        ? '正在检查更新…'
        : !r
          ? '检查是否有可用的新版本'
          : !r.ok
            ? r.error || '检查失败，请稍后重试'
            : r.hasUpdate
              ? `发现新版本 v${r.latest}`
              : '已是最新版本';

  return (
    <div className="backdrop" onClick={() => !installing && onClose()}>
      <div className="modal update-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>关于与更新</h3>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={Boolean(installing)}
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <div className="update-hero">
          <span className="brand-grid update-brand-grid" aria-hidden="true">
            <span /><span /><span />
            <span /><span /><span />
            <span /><span /><span />
          </span>
          <div className="update-hero-text">
            <h4>{siteName || '扫雷联机'}</h4>
            <p>多人实时合作扫雷桌面客户端</p>
          </div>
        </div>

        <div className={`update-card${r?.ok && r.hasUpdate ? ' has-update' : ''}`}>
          <div className="update-version">
            <b>版本 {info?.version ? `v${info.version}` : '…'}</b>
            <small>{statusText}</small>
          </div>

          {r?.ok && r.hasUpdate ? (
            r.installable && !installError ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={Boolean(installing)}
                onClick={() => void handleInstall()}
              >
                <Download size={15} />
                {installing ? '更新中…' : '立即更新'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => r.url && void openExternalUrl(r.url)}
              >
                <ExternalLink size={15} />
                前往下载
              </button>
            )
          ) : (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={update.checking || Boolean(installing)}
              onClick={onCheck}
            >
              <RefreshCw size={14} className={update.checking ? 'spin' : undefined} />
              检查更新
            </button>
          )}
        </div>

        {installing?.phase === 'download' && installing.total > 0 && (
          <div className="update-progress" role="progressbar" aria-valuenow={Math.floor((installing.received / installing.total) * 100)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${Math.min(100, (installing.received / installing.total) * 100)}%` }} />
          </div>
        )}

        {info && (
          <div className="update-meta">
            <span>{info.goVersion} · {info.platform}</span>
            <div className="update-links">
              <button type="button" className="link-btn" onClick={() => void openExternalUrl(info.homepage)}>
                GitHub
              </button>
              <button type="button" className="link-btn" onClick={() => void openExternalUrl(`${info.homepage}/releases`)}>
                更新日志
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
