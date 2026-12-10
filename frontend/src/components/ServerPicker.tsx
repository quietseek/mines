import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Globe,
  HardDrive,
  Plus,
  Power,
  RefreshCw,
  Server,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import type { DesktopConfig, LocalServerStatus, ServerHealth, ServerProfile } from '../lib/types';
import {
  checkServerHealth,
  copyText,
  getLocalServerStatus,
  loadClientConfig,
  normalizeServerUrl,
  startLocalServer,
  stopLocalServer,
} from '../lib/platform';

interface ServerPickerProps {
  variant?: 'field' | 'pill';
  config: DesktopConfig;
  onSelect: (url: string) => void;
  onUpdateConfig: (next: DesktopConfig) => Promise<void>;
  onLocalStatusChange?: (status: LocalServerStatus | null) => void;
}

export const ServerPicker: React.FC<ServerPickerProps> = ({
  variant = 'field',
  config,
  onSelect,
  onUpdateConfig,
  onLocalStatusChange,
}) => {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [checking, setChecking] = useState(false);
  const [localStatus, setLocalStatus] = useState<LocalServerStatus | null>(null);
  const [localBusy, setLocalBusy] = useState(false);
  const [copiedTip, setCopiedTip] = useState('');

  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [addError, setAddError] = useState('');
  const [adding, setAdding] = useState(false);

  const activeProfile = config.servers.find((s) => s.url === config.activeUrl);
  const isLocalActive = Boolean(localStatus && config.activeUrl === localStatus.localUrl);

  const probe = async (url: string) => {
    setChecking(true);
    const res = await checkServerHealth(url);
    setHealth(res);
    setChecking(false);
  };

  const refreshLocal = async () => {
    const st = await getLocalServerStatus();
    setLocalStatus(st);
    onLocalStatusChange?.(st);
  };

  useEffect(() => {
    void refreshLocal();
  }, []);

  useEffect(() => {
    if (config.activeUrl) void probe(config.activeUrl);
  }, [config.activeUrl]);

  const handleStartOrToggleLocal = async (lanAccess: boolean) => {
    setLocalBusy(true);
    const targetPort = localStatus?.port || 3000;
    const st = await startLocalServer(targetPort, lanAccess);
    setLocalBusy(false);
    if (!st) return;
    setLocalStatus(st);
    onLocalStatusChange?.(st);
    if (st.running) {
      const reloaded = await loadClientConfig();
      const next: DesktopConfig = { ...reloaded, activeUrl: st.localUrl };
      await onUpdateConfig(next);
      onSelect(st.localUrl);
      void probe(st.localUrl);
    }
  };

  const handleStopLocal = async () => {
    setLocalBusy(true);
    const st = await stopLocalServer();
    setLocalBusy(false);
    if (st) {
      setLocalStatus(st);
      onLocalStatusChange?.(st);
    }
    if (config.activeUrl) void probe(config.activeUrl);
  };

  const handleCopy = async (text: string, label: string) => {
    if (await copyText(text)) {
      setCopiedTip(`已复制${label}`);
      setTimeout(() => setCopiedTip(''), 1800);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeServerUrl(newUrl);
    if (!norm) {
      setAddError('请输入服务器地址');
      return;
    }
    setAdding(true);
    setAddError('');
    const res = await checkServerHealth(norm);
    setAdding(false);
    if (!res.ok) {
      setAddError(res.error || '无法连接该服务器');
      return;
    }
    const label = newName.trim() || res.site || new URL(norm).host;
    const filtered = config.servers.filter((s) => s.url !== norm);
    const nextServers: ServerProfile[] = [...filtered, { name: label, url: norm }];
    const next: DesktopConfig = {
      ...config,
      servers: nextServers,
      activeUrl: norm,
    };
    await onUpdateConfig(next);
    onSelect(norm);
    setNewName('');
    setNewUrl('');
    setOpen(false);
  };

  const handleRemove = async (url: string) => {
    if (config.servers.length <= 1) return;
    const nextServers = config.servers.filter((s) => s.url !== url);
    const nextActive = config.activeUrl === url ? nextServers[0].url : config.activeUrl;
    const tokens = { ...config.tokens };
    delete tokens[url];
    const next: DesktopConfig = { ...config, servers: nextServers, activeUrl: nextActive, tokens };
    await onUpdateConfig(next);
    if (nextActive !== config.activeUrl) onSelect(nextActive);
  };

  const remoteServers = config.servers.filter(
    (s) => !localStatus || s.url !== localStatus.localUrl
  );

  const dotClass = checking ? 'warn' : health?.ok ? 'online' : 'offline';
  const displayName = isLocalActive
    ? '内置本地服务'
    : activeProfile?.name || health?.site || '远端服务器';

  return (
    <>
      {variant === 'pill' ? (
        <button
          type="button"
          className="pill server-pill-btn"
          onClick={() => { setOpen(true); void refreshLocal(); }}
          title={`切换服务器 (${config.activeUrl})`}
        >
          <span className={`dot ${dotClass}`} />
          <span className="server-pill-name">{displayName}</span>
          <Settings2 size={12} style={{ color: 'var(--text-muted)' }} />
        </button>
      ) : (
        <div className="field">
          <label>服务器</label>
          <button
            type="button"
            className="server-field-btn"
            onClick={() => { setOpen(true); void refreshLocal(); }}
          >
            <div className="server-bar-info">
              <span className={`dot ${dotClass}`} />
              <div style={{ minWidth: 0, textAlign: 'left' }}>
                <div className="server-field-name">
                  <span>{displayName}</span>
                  {health?.ok ? (
                    <span className="mono server-latency">{health.latencyMs}ms</span>
                  ) : !checking ? (
                    <span className="server-offline-tag">未连接</span>
                  ) : null}
                </div>
                <div className="server-url mono">
                  {isLocalActive && localStatus?.lanAccess && localStatus.lanUrls?.[0]
                    ? `局域网 ${localStatus.lanUrls[0]}`
                    : config.activeUrl}
                </div>
              </div>
            </div>
            <span className="server-switch-hint">
              <Settings2 size={14} /> 切换
            </span>
          </button>
        </div>
      )}

      {open &&
        createPortal(
          <div className="backdrop" onClick={() => setOpen(false)}>
            <div className="modal" role="dialog" aria-label="服务器管理" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>服务器</h3>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                {copiedTip && <span style={{ fontSize: 12, color: 'var(--success)' }}>{copiedTip}</span>}
                <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="关闭">
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Built-in Local Server Card */}
            {localStatus && (
              <div
                className="audio-modal-block"
                style={{
                  borderColor: isLocalActive ? 'var(--accent-border)' : 'var(--border)',
                  background: isLocalActive ? 'var(--accent-soft)' : 'var(--bg-well)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <HardDrive size={15} style={{ color: 'var(--warn)' }} />
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>内置本地服务</span>
                    <span className={`dot ${localStatus.running ? 'online' : ''}`} />
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {localStatus.running && !isLocalActive && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={async () => {
                          await onUpdateConfig({ ...config, activeUrl: localStatus.localUrl });
                          onSelect(localStatus.localUrl);
                          setOpen(false);
                        }}
                      >
                        使用
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn btn-sm ${localStatus.running ? 'btn-secondary' : 'btn-primary'}`}
                      disabled={localBusy}
                      onClick={() =>
                        localStatus.running
                          ? void handleStopLocal()
                          : void handleStartOrToggleLocal(localStatus.lanAccess)
                      }
                    >
                      <Power size={13} />
                      {localBusy ? '…' : localStatus.running ? '停止' : '启动'}
                    </button>
                  </div>
                </div>

                <div className="switch-row" style={{ margin: '0 0 8px', padding: '8px 10px' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5 }}>
                    <Globe size={13} style={{ color: 'var(--text-secondary)' }} />
                    <span>局域网共享（手机浏览器直连）</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={localStatus.lanAccess}
                    disabled={localBusy}
                    className={`switch-btn${localStatus.lanAccess ? ' on' : ''}`}
                    onClick={() => void handleStartOrToggleLocal(!localStatus.lanAccess)}
                  >
                    <span className="switch-thumb" />
                  </button>
                </div>

                {localStatus.running && localStatus.lanAccess && localStatus.lanUrls && localStatus.lanUrls.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 8 }}>
                    {localStatus.lanUrls.map((u) => (
                      <div key={u} className="member-row" style={{ padding: '5px 8px' }}>
                        <span className="mono" style={{ fontSize: 12 }}>{u}</span>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26 }}
                          onClick={() => void handleCopy(u, '局域网地址')}
                          title="复制局域网地址"
                        >
                          <Copy size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {localStatus.adminPassword && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)' }}>
                    <span>
                      本地管理员 <code className="mono">admin</code> / <code className="mono">{localStatus.adminPassword}</code>
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      onClick={() => void handleCopy(localStatus.adminPassword, '本地密码')}
                      title="复制密码"
                    >
                      <Copy size={12} />
                    </button>
                  </div>
                )}

                {localStatus.error && (
                  <p className="form-error" style={{ marginTop: 8, marginBottom: 0, fontSize: 12 }}>
                    {localStatus.error}
                  </p>
                )}
              </div>
            )}

            {/* Remote Docker Servers */}
            {remoteServers.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div className="section-head" style={{ marginBottom: 8 }}>远端服务器</div>
                <div className="member-list">
                  {remoteServers.map((srv) => {
                    const active = srv.url === config.activeUrl;
                    return (
                      <div
                        key={srv.url}
                        className="member-row"
                        style={{
                          borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                          background: active ? 'var(--accent-soft)' : 'var(--bg-well)',
                          cursor: 'pointer',
                        }}
                        onClick={async () => {
                          await onUpdateConfig({ ...config, activeUrl: srv.url });
                          onSelect(srv.url);
                          setOpen(false);
                        }}
                      >
                        <div className="member-left">
                          {active ? (
                            <Check size={15} style={{ color: 'var(--warn)', flexShrink: 0 }} />
                          ) : (
                            <Server size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div className="member-name">{srv.name}</div>
                            <div className="server-url mono">{srv.url}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="删除服务器"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleRemove(srv.url);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <form onSubmit={handleAdd}>
              <div className="field">
                <label>添加远端服务器</label>
                <input
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://mines.example.com"
                  required
                />
              </div>
              <div className="field">
                <label>名称（可选）</label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="留空自动读取站点名"
                />
              </div>
              {addError && <p className="form-error">{addError}</p>}
              <button type="submit" className="btn btn-primary btn-full" disabled={adding}>
                {adding ? <RefreshCw size={15} /> : <Plus size={15} />}
                {adding ? '检测中…' : '添加并连接'}
              </button>
            </form>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
