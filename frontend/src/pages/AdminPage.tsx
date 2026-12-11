import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Clock,
  Grid3X3,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { ApiClient } from '../lib/api';
import {
  getDisplayName,
  type AdminOverview,
  type AdminSettings,
  type AdminUserRow,
  type LevelKey,
  type User,
} from '../lib/types';
import { UserAvatar } from '../components/UserAvatar';

interface AdminPageProps {
  api: ApiClient;
  user: User | null;
  onBack: () => void;
  onLoggedOut: () => void;
  onToast: (msg: string) => void;
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function formatTime(ms: number): string {
  return new Date(ms).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function roomStatusLabel(status: string): string {
  switch (status) {
    case 'playing': return '进行中';
    case 'won': return '已胜利';
    case 'lost': return '已触雷';
    default: return '待开始';
  }
}

export const AdminPage: React.FC<AdminPageProps> = ({
  api,
  user,
  onBack,
  onLoggedOut,
  onToast,
}) => {
  const [tab, setTab] = useState<'users' | 'rooms' | 'settings' | 'audit'>('users');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newUser, setNewUser] = useState('');
  const [newNick, setNewNick] = useState('');
  const [newPass, setNewPass] = useState('');

  // Settings form
  const [settingsForm, setSettingsForm] = useState<AdminSettings | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);

  // Admin password change
  const [curPass, setCurPass] = useState('');
  const [nextPass, setNextPass] = useState('');
  const [repPass, setRepPass] = useState('');

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [resetPwd, setResetPwd] = useState('');

  const load = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const ov = await api.adminOverview();
      setData(ov);
      if (!settingsDirty) setSettingsForm(ov.settings);
      setError('');
    } catch (err: any) {
      if (!silent) setError(err?.message || '加载失败');
    } finally {
      if (!silent) setRefreshing(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'admin') {
      void load();
      const id = setInterval(() => void load(true), 10000);
      return () => clearInterval(id);
    }
  }, [user?.role, settingsDirty]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="center-stage">
        <div className="card" style={{ maxWidth: 360, width: '100%', textAlign: 'center' }}>
          <Shield size={28} style={{ color: 'var(--warn)', marginBottom: 10 }} />
          <h2 className="card-title" style={{ marginBottom: 16 }}>需要管理员权限</h2>
          <button type="button" className="btn btn-primary btn-full" onClick={onBack}>
            返回游戏
          </button>
        </div>
      </div>
    );
  }

  const filteredUsers = (data?.users || []).filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      (u.nickname || '').toLowerCase().includes(q)
    );
  });

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.adminCreateUser(newUser.trim(), newPass, newNick.trim());
      setNewUser('');
      setNewNick('');
      setNewPass('');
      setCreateOpen(false);
      onToast('已创建账号');
      await load();
    } catch (err: any) {
      onToast(err?.message || '创建失败');
    }
  };

  const handleToggleDisable = async (u: AdminUserRow) => {
    try {
      await api.adminSetDisabled(u.id, u.disabled === 0);
      onToast(u.disabled ? '已启用' : '已禁用');
      await load();
    } catch (err: any) {
      onToast(err?.message || '操作失败');
    }
  };

  const handleResetPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await api.adminResetPassword(resetTarget.id, resetPwd);
      setResetTarget(null);
      setResetPwd('');
      onToast('密码已重置');
      await load();
    } catch (err: any) {
      onToast(err?.message || '重置失败');
    }
  };

  const handleDeleteUser = async (u: AdminUserRow) => {
    if (!window.confirm(`确认删除账号 ${u.username}？`)) return;
    try {
      await api.adminDeleteUser(u.id);
      onToast('已删除账号');
      await load();
    } catch (err: any) {
      onToast(err?.message || '删除失败');
    }
  };

  const handleCloseRoom = async (code: string) => {
    if (!window.confirm(`确认关闭房间 ${code}？`)) return;
    try {
      await api.adminCloseRoom(code);
      onToast('已关闭房间');
      await load();
    } catch (err: any) {
      onToast(err?.message || '关闭失败');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    try {
      await api.adminSaveSettings(settingsForm);
      setSettingsDirty(false);
      onToast('设置已保存');
      await load();
    } catch (err: any) {
      onToast(err?.message || '保存失败');
    }
  };

  const handleAdminPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nextPass !== repPass) {
      onToast('两次输入密码不一致');
      return;
    }
    try {
      await api.adminChangePassword(curPass, nextPass);
      onToast('密码已更新，请重新登录');
      onLoggedOut();
    } catch (err: any) {
      onToast(err?.message || '修改失败');
    }
  };

  return (
    <div className="admin-wrap">
      <div className="admin-head">
        <div className="admin-head-left">
          <button type="button" className="icon-btn" onClick={onBack} aria-label="返回游戏" title="返回游戏">
            <ArrowLeft size={18} />
          </button>
          <h1 className="admin-title">管理后台</h1>
          <span className="pill" style={{ height: 24, fontSize: 11 }}>ADMIN</span>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()} disabled={refreshing}>
          <RefreshCw size={13} /> 刷新
        </button>
      </div>

      {error && <p className="form-error">{error}</p>}

      {data && (
        <div className="admin-metrics">
          <div className="metric-cell">
            <div className="metric-top">
              <Users size={14} /> <span>账号</span>
            </div>
            <div className="metric-val mono">{data.stats.users}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-top">
              <UserCheck size={14} style={{ color: 'var(--success)' }} /> <span>在线</span>
            </div>
            <div className="metric-val mono">{data.stats.online}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-top">
              <Grid3X3 size={14} style={{ color: 'var(--warn)' }} /> <span>房间</span>
            </div>
            <div className="metric-val mono">{data.stats.rooms}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-top">
              <Clock size={14} /> <span>运行</span>
            </div>
            <div className="metric-val mono">{formatUptime(data.stats.uptime)}</div>
          </div>
        </div>
      )}

      <nav className="admin-tabs" aria-label="后台分类">
        <button type="button" className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>
          <Users size={14} /> 账号
          {data && <span className="tab-count mono">{data.stats.users}</span>}
        </button>
        <button type="button" className={tab === 'rooms' ? 'active' : ''} onClick={() => setTab('rooms')}>
          <Grid3X3 size={14} /> 房间
          {data && <span className="tab-count mono">{data.stats.rooms}</span>}
        </button>
        <button type="button" className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>
          <Settings size={14} /> 设置
        </button>
        <button type="button" className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>
          <Activity size={14} /> 记录
        </button>
      </nav>

      {tab === 'users' && (
        <section className="admin-surface">
          <div className="surface-toolbar">
            <div className="search-box">
              <Search size={14} className="search-icon" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索用户名或昵称…"
              />
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
              <Plus size={14} /> 新建账号
            </button>
          </div>

          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>玩家</th>
                  <th>状态</th>
                  <th className="col-room">所在房间</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="empty-cell">无匹配账号</td>
                  </tr>
                )}
                {filteredUsers.map((u) => {
                  const display = getDisplayName(u);
                  return (
                  <tr key={u.id}>
                    <td>
                      <div className="user-cell">
                        <UserAvatar
                          avatar={u.avatar}
                          name={display}
                          size={28}
                          className={u.role === 'admin' ? 'is-admin' : ''}
                        />
                        <div className="admin-user-names">
                          <span style={{ fontWeight: 550 }}>{display}</span>
                          {display !== u.username && (
                            <span className="admin-user-handle mono">@{u.username}</span>
                          )}
                        </div>
                        {u.role === 'admin' && <span className="role-tag">管理员</span>}
                        {u.room && <span className="pill mono mobile-only" style={{ height: 20, fontSize: 10.5, padding: '0 6px' }}>{u.room}</span>}
                      </div>
                    </td>
                    <td>
                      <span className="status-badge">
                        <span
                          className={`dot ${u.disabled ? 'offline' : u.online ? 'online' : ''}`}
                        />
                        {u.disabled ? '已禁用' : u.online ? '在线' : '离线'}
                      </span>
                    </td>
                    <td className="col-room">
                      {u.room ? (
                        <span className="pill mono" style={{ height: 24 }}>{u.room}</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        {u.role === 'admin' ? (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>受保护</span>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleToggleDisable(u)}
                            >
                              {u.disabled ? '启用' : '禁用'}
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="重置密码"
                              onClick={() => { setResetTarget(u); setResetPwd(''); }}
                            >
                              <KeyRound size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="删除账号"
                              style={{ color: 'var(--danger)' }}
                              onClick={() => handleDeleteUser(u)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'rooms' && (
        data?.rooms.length === 0 ? (
          <div className="admin-surface empty-panel">
            <Grid3X3 size={24} style={{ color: 'var(--text-muted)' }} />
            <span>当前没有活动房间</span>
          </div>
        ) : (
          <div className="room-card-grid">
            {data?.rooms.map((r) => (
              <div key={r.code} className="room-admin-card">
                <div className="room-admin-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mono" style={{ fontSize: 16, fontWeight: 700, letterSpacing: '0.06em' }}>
                      {r.code}
                    </span>
                    <span className="pill" style={{ height: 22, fontSize: 11 }}>
                      {r.level} · #{r.round}
                    </span>
                  </div>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => handleCloseRoom(r.code)}>
                    关闭
                  </button>
                </div>
                <div className="room-admin-meta">
                  <span>房主：{r.host || '—'}</span>
                  <span className="mono">{r.members} / 8 人</span>
                  <span>{roomStatusLabel(r.status)}</span>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'settings' && settingsForm && (
        <div className="settings-grid">
          <section className="admin-surface surface-pad">
            <div className="surface-head">
              <Settings size={15} />
              <h3>站点与游戏</h3>
            </div>
            <form onSubmit={handleSaveSettings}>
              <div className="field">
                <label>站点名称</label>
                <input
                  value={settingsForm.siteName}
                  onChange={(e) => { setSettingsForm({ ...settingsForm, siteName: e.target.value }); setSettingsDirty(true); }}
                  maxLength={30}
                  required
                />
              </div>
              <div className="field">
                <label>公告</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  placeholder="留空不显示"
                  value={settingsForm.announcement}
                  onChange={(e) => { setSettingsForm({ ...settingsForm, announcement: e.target.value }); setSettingsDirty(true); }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="field">
                  <label>默认难度</label>
                  <select
                    value={settingsForm.defaultLevel}
                    onChange={(e) => { setSettingsForm({ ...settingsForm, defaultLevel: e.target.value as LevelKey }); setSettingsDirty(true); }}
                  >
                    <option value="easy">轻松</option>
                    <option value="classic">经典</option>
                    <option value="expert">挑战</option>
                    <option value="hell">地狱</option>
                  </select>
                </div>
                <div className="field">
                  <label>房间上限</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={settingsForm.maxRooms}
                    onChange={(e) => { setSettingsForm({ ...settingsForm, maxRooms: Number(e.target.value) }); setSettingsDirty(true); }}
                    required
                  />
                </div>
              </div>

              <div className="switch-row">
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 550 }}>维护模式</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>暂停普通玩家操作</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settingsForm.maintenance}
                  className={`switch-btn${settingsForm.maintenance ? ' on' : ''}`}
                  onClick={() => { setSettingsForm({ ...settingsForm, maintenance: !settingsForm.maintenance }); setSettingsDirty(true); }}
                >
                  <span className="switch-thumb" />
                </button>
              </div>

              <button type="submit" className="btn btn-primary btn-full">保存设置</button>
            </form>
          </section>

          <section className="admin-surface surface-pad">
            <div className="surface-head">
              <Lock size={15} />
              <h3>管理员密码</h3>
            </div>
            <form onSubmit={handleAdminPwd}>
              <div className="field">
                <label>当前密码</label>
                <input type="password" value={curPass} onChange={(e) => setCurPass(e.target.value)} minLength={8} maxLength={128} required />
              </div>
              <div className="field">
                <label>新密码</label>
                <input type="password" value={nextPass} onChange={(e) => setNextPass(e.target.value)} minLength={8} maxLength={128} required />
              </div>
              <div className="field">
                <label>确认新密码</label>
                <input type="password" value={repPass} onChange={(e) => setRepPass(e.target.value)} minLength={8} maxLength={128} required />
              </div>
              <button type="submit" className="btn btn-secondary btn-full" style={{ marginTop: 8 }}>
                更新密码并退出
              </button>
            </form>
          </section>
        </div>
      )}

      {tab === 'audit' && (
        <section className="admin-surface">
          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>操作者</th>
                  <th>操作</th>
                  <th>对象</th>
                </tr>
              </thead>
              <tbody>
                {data?.audit.length === 0 && (
                  <tr>
                    <td colSpan={4} className="empty-cell">暂无操作记录</td>
                  </tr>
                )}
                {data?.audit.map((a) => (
                  <tr key={a.id}>
                    <td className="mono" style={{ color: 'var(--text-secondary)', fontSize: 12.5 }}>{formatTime(a.at)}</td>
                    <td style={{ fontWeight: 550 }}>{a.actor}</td>
                    <td><span className="pill" style={{ height: 24 }}>{a.action}</span></td>
                    <td style={{ color: 'var(--text-secondary)' }}>{a.target || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {createOpen && (
        <div className="backdrop" onClick={() => setCreateOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>新建玩家账号</h3>
              <button type="button" className="icon-btn" onClick={() => setCreateOpen(false)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateUser}>
              <div className="field">
                <label>用户名（登录账号）</label>
                <input value={newUser} onChange={(e) => setNewUser(e.target.value)} minLength={2} maxLength={16} placeholder="2–16 字" required autoFocus />
              </div>
              <div className="field">
                <label>显示昵称（选填）</label>
                <input value={newNick} onChange={(e) => setNewNick(e.target.value)} maxLength={20} placeholder="留空则显示用户名" />
              </div>
              <div className="field">
                <label>初始密码</label>
                <input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} minLength={8} maxLength={128} placeholder="至少 8 位" required />
              </div>
              <button type="submit" className="btn btn-primary btn-full">创建</button>
            </form>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="backdrop" onClick={() => setResetTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>重置 {resetTarget.username} 密码</h3>
              <button type="button" className="icon-btn" onClick={() => setResetTarget(null)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleResetPwd}>
              <div className="field">
                <label>新密码</label>
                <input
                  type="password"
                  value={resetPwd}
                  onChange={(e) => setResetPwd(e.target.value)}
                  minLength={8}
                  maxLength={128}
                  required
                  autoFocus
                />
              </div>
              <button type="submit" className="btn btn-primary btn-full">确认重置</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
