import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RotateCcw,
  Shield,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { ApiClient } from '../lib/api';
import {
  AVATAR_PRESETS,
  defaultAvatarKey,
  processAvatarFile,
  resolveAvatarKey,
} from '../lib/avatars';
import {
  FLAG_COLORS,
  flagColorName,
  getDisplayName,
  normalizeFlagColor,
  type FlagColorKey,
  type User,
} from '../lib/types';
import { FlagIcon } from './Icons';
import { UserAvatar } from './UserAvatar';

interface ProfileModalProps {
  open: boolean;
  user: User;
  api: ApiClient;
  initialTab?: 'profile' | 'password';
  onClose: () => void;
  onUserUpdated: (next: User) => void;
  onPasswordChanged: (newToken: string) => Promise<void> | void;
  onToast: (msg: string) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  user,
  api,
  initialTab = 'profile',
  onClose,
  onUserUpdated,
  onPasswordChanged,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'profile' | 'password'>(initialTab);

  // Profile form states
  const [username, setUsername] = useState(user.username);
  const [nickname, setNickname] = useState(user.nickname || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatar, setAvatar] = useState(resolveAvatarKey(user.avatar, user.username));
  const [flagColor, setFlagColor] = useState<FlagColorKey>(normalizeFlagColor(user.flagColor));
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [uploading, setUploading] = useState(false);

  // Password form states
  const [curPass, setCurPass] = useState('');
  const [nextPass, setNextPass] = useState('');
  const [repPass, setRepPass] = useState('');
  const [showCur, setShowCur] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setUsername(user.username);
    setNickname(user.nickname || '');
    setBio(user.bio || '');
    setAvatar(resolveAvatarKey(user.avatar, user.username));
    setFlagColor(normalizeFlagColor(user.flagColor));
    setProfileError('');
    setCurPass('');
    setNextPass('');
    setRepPass('');
    setShowCur(false);
    setShowNext(false);
    setPwdError('');
  }, [open, initialTab, user]);

  if (!open) return null;

  const isAdmin = user.role === 'admin';
  const currentResolvedAvatar = resolveAvatarKey(user.avatar, user.username);
  const currentFlag = normalizeFlagColor(user.flagColor);
  const previewName = nickname.trim() || username.trim() || user.username;
  const profileDirty =
    username.trim() !== user.username ||
    nickname.trim() !== (user.nickname || '') ||
    bio.trim() !== (user.bio || '') ||
    avatar !== currentResolvedAvatar ||
    flagColor !== currentFlag;

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileError('');
    setUploading(true);
    try {
      const dataUrl = await processAvatarFile(file);
      setAvatar(dataUrl);
    } catch (err: any) {
      setProfileError(err?.message || '上传头像失败');
    } finally {
      setUploading(false);
    }
  };

  const handleResetDefaultAvatar = () => {
    setAvatar(defaultAvatarKey(username.trim() || user.username));
    setProfileError('');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    const nextUser = username.trim();
    if (!isAdmin && (nextUser.length < 2 || nextUser.length > 16)) {
      setProfileError('用户名需为 2–16 字');
      return;
    }
    setProfileBusy(true);
    try {
      const res = await api.updateProfile({
        username: isAdmin ? undefined : nextUser,
        nickname: nickname.trim(),
        avatar,
        bio: bio.trim(),
        flagColor,
      });
      onUserUpdated(res.user);
      onToast('个人资料已保存');
      onClose();
    } catch (err: any) {
      setProfileError(err?.message || '保存失败');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    if (curPass.length < 8 || nextPass.length < 8) {
      setPwdError('密码需为 8–128 位');
      return;
    }
    if (nextPass !== repPass) {
      setPwdError('两次输入的新密码不一致');
      return;
    }
    if (curPass === nextPass) {
      setPwdError('新密码不能与当前密码相同');
      return;
    }
    setPwdBusy(true);
    try {
      const res = await api.changePassword(curPass, nextPass);
      await onPasswordChanged(res.token);
      setCurPass('');
      setNextPass('');
      setRepPass('');
      onToast('密码已更新');
      onClose();
    } catch (err: any) {
      setPwdError(err?.message || '修改密码失败');
    } finally {
      setPwdBusy(false);
    }
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="modal profile-modal"
        role="dialog"
        aria-label="个人资料与账号安全"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <UserIcon size={16} /> 个人中心
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="segmented" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'profile'}
            className={tab === 'profile' ? 'active' : ''}
            onClick={() => setTab('profile')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <UserIcon size={13} /> 个人资料
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'password'}
            className={tab === 'password' ? 'active' : ''}
            onClick={() => setTab('password')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <KeyRound size={13} /> 修改密码
            </span>
          </button>
        </div>

        {tab === 'profile' ? (
          <form onSubmit={handleSaveProfile} className="profile-form">
            <div className="profile-hero">
              <UserAvatar avatar={avatar} name={previewName} size={62} className="profile-hero-avatar" />
              <div className="profile-hero-meta">
                <div className="profile-hero-name-row">
                  <strong className="profile-hero-name">{previewName}</strong>
                  {isAdmin && (
                    <span className="role-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Shield size={10} /> 管理员
                    </span>
                  )}
                </div>
                <span className="profile-hero-handle mono">@{username.trim() || user.username}</span>
                <div className="profile-avatar-actions">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={handleUploadAvatar}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={13} /> {uploading ? '处理中…' : '上传头像'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={handleResetDefaultAvatar}
                    title="恢复默认头像"
                  >
                    <RotateCcw size={12} /> 默认
                  </button>
                </div>
              </div>
            </div>

            <div className="field">
              <label>预设头像</label>
              <div className="avatar-preset-grid" role="radiogroup" aria-label="选择预设头像">
                {AVATAR_PRESETS.map((preset) => {
                  const selected = avatar === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`avatar-preset-btn${selected ? ' selected' : ''}`}
                      onClick={() => {
                        setAvatar(preset.key);
                        setProfileError('');
                      }}
                      title={preset.name}
                    >
                      <UserAvatar avatar={preset.key} name={preset.name} size={36} />
                      {selected && (
                        <span className="avatar-preset-check" aria-hidden="true">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="profile-fields-row">
              <div className="field">
                <div className="field-label-row">
                  <label htmlFor="profile-username">用户名（登录账号）</label>
                  {isAdmin && (
                    <span className="field-hint">
                      <Lock size={10} /> 受保护
                    </span>
                  )}
                </div>
                <input
                  id="profile-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={isAdmin}
                  minLength={2}
                  maxLength={16}
                  placeholder="2–16 字"
                  required
                />
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label htmlFor="profile-nickname">显示昵称</label>
                  <span className="field-hint mono">{nickname.trim().length}/20</span>
                </div>
                <input
                  id="profile-nickname"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  maxLength={20}
                  placeholder={username.trim() || '留空则显示用户名'}
                />
              </div>
            </div>

            <div className="field">
              <div className="field-label-row">
                <label htmlFor="profile-bio">个性签名</label>
                <span className="field-hint mono">{bio.trim().length}/80</span>
              </div>
              <input
                id="profile-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={80}
                placeholder="写一句签名，向队友打个招呼…"
              />
            </div>

            <div className="field">
              <div className="field-label-row">
                <label>默认旗子颜色</label>
                <span className="field-hint">{flagColorName(flagColor)}</span>
              </div>
              <div className="profile-flag-swatches" role="radiogroup" aria-label="选择默认旗子颜色">
                {FLAG_COLORS.map((opt) => {
                  const selected = flagColor === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`profile-flag-swatch${selected ? ' selected' : ''}`}
                      data-flag-color={opt.key}
                      onClick={() => setFlagColor(opt.key)}
                      title={opt.name}
                    >
                      <FlagIcon size={13} />
                    </button>
                  );
                })}
              </div>
            </div>

            {profileError && <p className="form-error" role="alert">{profileError}</p>}

            <div className="profile-submit-row">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                取消
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={profileBusy || uploading || !profileDirty}
              >
                {profileBusy ? '保存中…' : '保存资料'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleChangePassword} className="profile-form">
            <div className="profile-security-banner">
              <UserAvatar avatar={user.avatar} name={getDisplayName(user)} size={36} />
              <div className="profile-security-text">
                <strong>{getDisplayName(user)}</strong>
                <span className="mono">@{user.username}</span>
              </div>
            </div>

            <div className="field">
              <label htmlFor="pwd-current">当前密码</label>
              <div className="password-input-wrap">
                <input
                  id="pwd-current"
                  type={showCur ? 'text' : 'password'}
                  value={curPass}
                  onChange={(e) => setCurPass(e.target.value)}
                  autoComplete="current-password"
                  minLength={8}
                  maxLength={128}
                  placeholder="请输入当前密码"
                  required
                  autoFocus
                />
                <button
                  type="button"
                  className="password-eye-btn"
                  onClick={() => setShowCur((v) => !v)}
                  aria-label={showCur ? '隐藏密码' : '显示密码'}
                >
                  {showCur ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="pwd-next">新密码</label>
              <div className="password-input-wrap">
                <input
                  id="pwd-next"
                  type={showNext ? 'text' : 'password'}
                  value={nextPass}
                  onChange={(e) => setNextPass(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  placeholder="8–128 位字符"
                  required
                />
                <button
                  type="button"
                  className="password-eye-btn"
                  onClick={() => setShowNext((v) => !v)}
                  aria-label={showNext ? '隐藏密码' : '显示密码'}
                >
                  {showNext ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="pwd-confirm">确认新密码</label>
              <input
                id="pwd-confirm"
                type={showNext ? 'text' : 'password'}
                value={repPass}
                onChange={(e) => setRepPass(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                placeholder="再次输入新密码"
                required
              />
            </div>

            <p className="profile-security-note">
              修改密码后，当前设备会自动保持登录，其他设备的会话将立即失效。
            </p>

            {pwdError && <p className="form-error" role="alert">{pwdError}</p>}

            <div className="profile-submit-row">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                取消
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={pwdBusy || !curPass || !nextPass || !repPass}
              >
                {pwdBusy ? '更新中…' : '更新密码'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
