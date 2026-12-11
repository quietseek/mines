import React, { useEffect, useState } from 'react';
import {
  AVATAR_PRESET_MAP,
  AVATAR_PRESETS,
  defaultAvatarKey,
  isCustomAvatar,
  resolveAvatarKey,
  type AvatarPreset,
} from '../lib/avatars';

interface UserAvatarProps {
  avatar?: string;
  name?: string;
  size?: number;
  className?: string;
  title?: string;
}

const PresetGlyph: React.FC<{ preset: AvatarPreset }> = ({ preset }) => {
  const { key, accent, ink } = preset;

  switch (key) {
    case 'preset:coral-cat':
      return (
        <>
          <polygon points="10,16 14,7 20,13" fill={accent} />
          <polygon points="30,16 26,7 20,13" fill={accent} />
          <circle cx="20" cy="22" r="10.5" fill={accent} />
          <circle cx="16.2" cy="21" r="1.6" fill="#1c1412" />
          <circle cx="23.8" cy="21" r="1.6" fill="#1c1412" />
          <polygon points="20,23.2 18.4,25 21.6,25" fill={ink} />
          <path d="M17.2 26.8 Q20 28.8 22.8 26.8" stroke="#1c1412" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        </>
      );
    case 'preset:sky-fox':
      return (
        <>
          <polygon points="9,17 12,6 20,13" fill={accent} />
          <polygon points="31,17 28,6 20,13" fill={accent} />
          <polygon points="10,18 30,18 20,32" fill={accent} />
          <polygon points="13,22 27,22 20,31" fill={ink} opacity="0.92" />
          <circle cx="16" cy="20" r="1.5" fill="#13202c" />
          <circle cx="24" cy="20" r="1.5" fill="#13202c" />
          <circle cx="20" cy="27.5" r="1.6" fill="#13202c" />
        </>
      );
    case 'preset:emerald-frog':
      return (
        <>
          <circle cx="14" cy="14" r="4.5" fill={accent} />
          <circle cx="26" cy="14" r="4.5" fill={accent} />
          <ellipse cx="20" cy="23.5" rx="11.5" ry="8.8" fill={accent} />
          <circle cx="14" cy="14" r="2.2" fill={ink} />
          <circle cx="26" cy="14" r="2.2" fill={ink} />
          <circle cx="14.4" cy="14" r="1.1" fill="#13261d" />
          <circle cx="26.4" cy="14" r="1.1" fill="#13261d" />
          <path d="M15 24.5 Q20 28 25 24.5" stroke="#13261d" strokeWidth="1.7" strokeLinecap="round" fill="none" />
        </>
      );
    case 'preset:amber-shiba':
      return (
        <>
          <polygon points="10,16 12,7 19,12" fill={accent} />
          <polygon points="30,16 28,7 21,12" fill={accent} />
          <circle cx="20" cy="22" r="10.5" fill={accent} />
          <ellipse cx="20" cy="26" rx="7.5" ry="5.6" fill={ink} opacity="0.94" />
          <circle cx="16" cy="20.5" r="1.5" fill="#231a0f" />
          <circle cx="24" cy="20.5" r="1.5" fill="#231a0f" />
          <ellipse cx="20" cy="24" rx="2" ry="1.4" fill="#231a0f" />
          <path d="M17.8 27 Q20 28.8 22.2 27" stroke="#231a0f" strokeWidth="1.4" strokeLinecap="round" fill="none" />
        </>
      );
    case 'preset:violet-owl':
      return (
        <>
          <polygon points="11,13 14,7 18,12" fill={accent} />
          <polygon points="29,13 26,7 22,12" fill={accent} />
          <ellipse cx="20" cy="22" rx="10.5" ry="10.5" fill={accent} />
          <circle cx="15.8" cy="20" r="4" fill={ink} />
          <circle cx="24.2" cy="20" r="4" fill={ink} />
          <circle cx="15.8" cy="20" r="1.8" fill="#1e142d" />
          <circle cx="24.2" cy="20" r="1.8" fill="#1e142d" />
          <polygon points="20,22 18,25.6 22,25.6" fill="#f0c44d" />
        </>
      );
    case 'preset:rose-bunny':
      return (
        <>
          <rect x="13" y="6" width="4.4" height="12" rx="2.2" fill={accent} />
          <rect x="22.6" y="6" width="4.4" height="12" rx="2.2" fill={accent} />
          <circle cx="20" cy="23.5" r="9.5" fill={accent} />
          <circle cx="16.5" cy="22.5" r="1.5" fill="#29121e" />
          <circle cx="23.5" cy="22.5" r="1.5" fill="#29121e" />
          <circle cx="20" cy="25.2" r="1.3" fill={ink} />
          <path d="M17.8 27.6 Q20 29.2 22.2 27.6" stroke="#29121e" strokeWidth="1.4" strokeLinecap="round" fill="none" />
        </>
      );
    case 'preset:cyan-penguin':
      return (
        <>
          <ellipse cx="20" cy="22" rx="10.5" ry="11.2" fill={accent} />
          <ellipse cx="20" cy="24.2" rx="7.6" ry="8.2" fill={ink} />
          <circle cx="16.4" cy="19.8" r="1.5" fill="#112426" />
          <circle cx="23.6" cy="19.8" r="1.5" fill="#112426" />
          <polygon points="20,21.5 17.5,24.8 22.5,24.8" fill="#f0a84c" />
        </>
      );
    case 'preset:crimson-dragon':
      return (
        <>
          <polygon points="10,13 13,6 17,12" fill="#f0c44d" />
          <polygon points="30,13 27,6 23,12" fill="#f0c44d" />
          <rect x="10.5" y="12" width="19" height="18" rx="7.5" fill={accent} />
          <circle cx="16" cy="20" r="1.7" fill={ink} />
          <circle cx="24" cy="20" r="1.7" fill={ink} />
          <circle cx="16" cy="20" r="0.8" fill="#281113" />
          <circle cx="24" cy="20" r="0.8" fill="#281113" />
          <circle cx="17.5" cy="25.5" r="1" fill="#281113" />
          <circle cx="22.5" cy="25.5" r="1" fill="#281113" />
        </>
      );
    case 'preset:lime-robot':
      return (
        <>
          <line x1="20" y1="7" x2="20" y2="12" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="20" cy="7" r="2.2" fill={ink} />
          <rect x="10" y="12" width="20" height="18" rx="5" fill={accent} />
          <rect x="13" y="16" width="14" height="7" rx="2.5" fill="#1b2412" />
          <circle cx="16.8" cy="19.5" r="1.7" fill={ink} />
          <circle cx="23.2" cy="19.5" r="1.7" fill={ink} />
          <line x1="16" y1="26.5" x2="24" y2="26.5" stroke="#1b2412" strokeWidth="1.8" strokeLinecap="round" />
        </>
      );
    case 'preset:indigo-astro':
      return (
        <>
          <circle cx="20" cy="21" r="11" fill={ink} opacity="0.94" />
          <rect x="12.5" y="15" width="15" height="10.5" rx="5.2" fill={accent} />
          <path d="M15.5 18.2 Q18 16.8 21 17.6" stroke={ink} strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.7" />
          <circle cx="28.5" cy="10.5" r="1.6" fill={accent} />
          <circle cx="10" cy="11" r="1.1" fill={ink} opacity="0.75" />
        </>
      );
    case 'preset:orchid-ghost':
      return (
        <>
          <path
            d="M10.5 31 V19 A9.5 9.5 0 0 1 29.5 19 V31 L26 28.2 L23 31 L20 28.2 L17 31 L14 28.2 Z"
            fill={accent}
          />
          <circle cx="16.4" cy="19.5" r="1.8" fill="#241328" />
          <circle cx="23.6" cy="19.5" r="1.8" fill="#241328" />
          <ellipse cx="20" cy="23.4" rx="1.6" ry="2" fill={ink} opacity="0.88" />
        </>
      );
    case 'preset:slate-miner':
    default:
      return (
        <>
          <path d="M10 20 A10 10 0 0 1 30 20 Z" fill="#e3b56f" />
          <rect x="8.5" y="19" width="23" height="3.2" rx="1.6" fill="#f0c44d" />
          <circle cx="20" cy="14.5" r="2.6" fill={ink} />
          <path d="M12.5 22.2 H27.5 V25.2 A7.5 7.5 0 0 1 12.5 25.2 Z" fill={accent} />
          <circle cx="16.8" cy="25.2" r="1.4" fill="#1b1f24" />
          <circle cx="23.2" cy="25.2" r="1.4" fill="#1b1f24" />
        </>
      );
  }
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatar,
  name = '',
  size = 28,
  className = '',
  title,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const resolved = resolveAvatarKey(avatar, name);

  useEffect(() => {
    setImgFailed(false);
  }, [resolved]);

  const style: React.CSSProperties = {
    width: size,
    height: size,
  };

  if (isCustomAvatar(resolved) && !imgFailed) {
    return (
      <span className={`avatar-box avatar-img ${className}`.trim()} style={style} title={title}>
        <img
          src={resolved}
          alt={name || '头像'}
          draggable={false}
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }

  const preset =
    AVATAR_PRESET_MAP.get(resolved) ||
    AVATAR_PRESET_MAP.get(defaultAvatarKey(name)) ||
    AVATAR_PRESETS[0];

  const gradId = `av-${preset.key.replace(/[^a-z0-9]/gi, '')}`;

  return (
    <span className={`avatar-box ${className}`.trim()} style={style} title={title}>
      <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={preset.bgFrom} />
            <stop offset="100%" stopColor={preset.bgTo} />
          </linearGradient>
        </defs>
        <rect width="40" height="40" fill={`url(#${gradId})`} />
        <PresetGlyph preset={preset} />
      </svg>
    </span>
  );
};
