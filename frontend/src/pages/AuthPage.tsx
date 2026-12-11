import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { DesktopConfig, LocalServerStatus } from '../lib/types';
import { defaultAvatarKey } from '../lib/avatars';
import { ServerPicker } from '../components/ServerPicker';
import { PreviewField } from '../components/PreviewField';
import { UserAvatar } from '../components/UserAvatar';

interface AuthPageProps {
  siteName: string;
  initialInviteCode?: string;
  showServerPicker: boolean;
  config: DesktopConfig;
  onSelectServer: (url: string) => void;
  onUpdateConfig: (next: DesktopConfig) => Promise<void>;
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (username: string, password: string, inviteCode: string, nickname?: string) => Promise<void>;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  siteName,
  initialInviteCode = '',
  showServerPicker,
  config,
  onSelectServer,
  onUpdateConfig,
  onLogin,
  onRegister,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>(initialInviteCode ? 'register' : 'login');
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [localStatus, setLocalStatus] = useState<LocalServerStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const isUsingBuiltInLocal = Boolean(
    showServerPicker &&
    localStatus?.running &&
    localStatus.adminPassword &&
    config.activeUrl === localStatus.localUrl
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (tab === 'login') {
        await onLogin(username.trim(), password);
      } else {
        await onRegister(username.trim(), password, inviteCode.trim().toUpperCase(), nickname.trim());
      }
    } catch (err: any) {
      setError(err?.message || '操作失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center-stage">
      <div className="split-stage">
        <PreviewField />
        <div className="card-stack">
          <div className="card">
            <div className="card-header">
              <h1 className="card-title">{siteName || '扫雷联机'}</h1>
            </div>

            <div className="segmented" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'login'}
                className={tab === 'login' ? 'active' : ''}
                onClick={() => { setTab('login'); setError(''); }}
              >
                登录
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'register'}
                className={tab === 'register' ? 'active' : ''}
                onClick={() => { setTab('register'); setError(''); }}
              >
                邀请注册
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              {showServerPicker && (
                <ServerPicker
                  variant="field"
                  config={config}
                  onSelect={onSelectServer}
                  onUpdateConfig={onUpdateConfig}
                  onLocalStatusChange={setLocalStatus}
                />
              )}

              <div className="field">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label htmlFor="auth-user">用户名</label>
                  {isUsingBuiltInLocal && tab === 'login' && (
                    <button
                      type="button"
                      className="inline-fill-btn"
                      onClick={() => {
                        setUsername('admin');
                        setPassword(localStatus!.adminPassword);
                        setError('');
                      }}
                    >
                      填入本地账号
                    </button>
                  )}
                  {tab === 'register' && (
                    <span className="auth-avatar-hint" title="注册后自动分配默认头像，可在个人中心随时更换">
                      <UserAvatar
                        avatar={defaultAvatarKey(username.trim() || 'player')}
                        name={nickname.trim() || username.trim() || 'player'}
                        size={18}
                      />
                      默认头像
                    </span>
                  )}
                </div>
                <input
                  id="auth-user"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  minLength={2}
                  maxLength={16}
                  placeholder={tab === 'login' ? '2–16 位用户名' : '2–16 字，用于登录'}
                  required
                />
              </div>

              {tab === 'register' && (
                <div className="field">
                  <label htmlFor="auth-nick">昵称（选填）</label>
                  <input
                    id="auth-nick"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    maxLength={20}
                    placeholder="展示给队友的名字，留空则同用户名"
                  />
                </div>
              )}

              <div className="field">
                <label htmlFor="auth-pass">密码</label>
                <input
                  id="auth-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                  minLength={8}
                  maxLength={128}
                  placeholder="至少 8 位"
                  required
                />
              </div>

              {tab === 'register' && (
                <div className="field">
                  <label htmlFor="auth-invite">邀请码</label>
                  <input
                    id="auth-invite"
                    className="mono"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    minLength={12}
                    maxLength={12}
                    autoComplete="off"
                    placeholder="12 位邀请码"
                    required
                  />
                </div>
              )}

              {error && <p className="form-error" role="alert">{error}</p>}

              <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
                {busy ? '请稍候…' : tab === 'login' ? '登录' : '注册并进入'}
                {!busy && <ArrowRight size={16} />}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
