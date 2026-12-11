export interface AvatarPreset {
  key: string;
  name: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
  ink: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { key: 'preset:coral-cat', name: '暖橘猫', bgFrom: '#452b24', bgTo: '#2c1c18', accent: '#f09a78', ink: '#fff4ee' },
  { key: 'preset:sky-fox', name: '晴空狐', bgFrom: '#1f3448', bgTo: '#162331', accent: '#60b4f5', ink: '#eef7ff' },
  { key: 'preset:emerald-frog', name: '翠绿蛙', bgFrom: '#1d3b2d', bgTo: '#14281f', accent: '#58cf8a', ink: '#edfff4' },
  { key: 'preset:amber-shiba', name: '琥珀柴', bgFrom: '#44351e', bgTo: '#2b2214', accent: '#e3b56f', ink: '#fff9ec' },
  { key: 'preset:violet-owl', name: '丁香鸮', bgFrom: '#33254a', bgTo: '#221831', accent: '#b589f7', ink: '#f6f0ff' },
  { key: 'preset:rose-bunny', name: '蔷薇兔', bgFrom: '#472335', bgTo: '#2e1622', accent: '#f27aa8', ink: '#fff0f6' },
  { key: 'preset:cyan-penguin', name: '极地企', bgFrom: '#1b3a3c', bgTo: '#122628', accent: '#45d1cc', ink: '#ecfffe' },
  { key: 'preset:crimson-dragon', name: '绯红龙', bgFrom: '#482224', bgTo: '#2e1516', accent: '#f05c5c', ink: '#fff0f0' },
  { key: 'preset:lime-robot', name: '青柠机', bgFrom: '#2d3a1e', bgTo: '#1d2614', accent: '#a8d94c', ink: '#f6ffea' },
  { key: 'preset:indigo-astro', name: '星际员', bgFrom: '#23284b', bgTo: '#171a33', accent: '#8494f8', ink: '#eef0ff' },
  { key: 'preset:orchid-ghost', name: '幽兰灵', bgFrom: '#3e2342', bgTo: '#28172b', accent: '#e482eb', ink: '#fdf0ff' },
  { key: 'preset:slate-miner', name: '探雷官', bgFrom: '#2e343c', bgTo: '#1d2126', accent: '#cfd6df', ink: '#f4f7fa' },
];

export const AVATAR_PRESET_MAP = new Map(AVATAR_PRESETS.map((p) => [p.key, p]));

export function isPresetAvatar(value?: string): boolean {
  return Boolean(value && AVATAR_PRESET_MAP.has(value));
}

export function isCustomAvatar(value?: string): boolean {
  if (!value) return false;
  return (
    value.startsWith('data:image/png;base64,') ||
    value.startsWith('data:image/jpeg;base64,') ||
    value.startsWith('data:image/webp;base64,')
  );
}

export function defaultAvatarKey(seed?: string): string {
  const s = (seed || '').trim().toLowerCase();
  if (!s) return AVATAR_PRESETS[0].key;
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % AVATAR_PRESETS.length;
  return AVATAR_PRESETS[idx].key;
}

export function resolveAvatarKey(avatar?: string, seed?: string): string {
  const trimmed = avatar?.trim() || '';
  if (isPresetAvatar(trimmed) || isCustomAvatar(trimmed)) {
    return trimmed;
  }
  return defaultAvatarKey(seed);
}

function presetGlyphSvg(preset: AvatarPreset): string {
  const { key, accent, ink } = preset;
  switch (key) {
    case 'preset:coral-cat':
      return (
        `<polygon points="10,16 14,7 20,13" fill="${accent}"/>` +
        `<polygon points="30,16 26,7 20,13" fill="${accent}"/>` +
        `<circle cx="20" cy="22" r="10.5" fill="${accent}"/>` +
        `<circle cx="16.2" cy="21" r="1.6" fill="#1c1412"/>` +
        `<circle cx="23.8" cy="21" r="1.6" fill="#1c1412"/>` +
        `<polygon points="20,23.2 18.4,25 21.6,25" fill="${ink}"/>` +
        `<path d="M17.2 26.8 Q20 28.8 22.8 26.8" stroke="#1c1412" stroke-width="1.5" stroke-linecap="round" fill="none"/>`
      );
    case 'preset:sky-fox':
      return (
        `<polygon points="9,17 12,6 20,13" fill="${accent}"/>` +
        `<polygon points="31,17 28,6 20,13" fill="${accent}"/>` +
        `<polygon points="10,18 30,18 20,32" fill="${accent}"/>` +
        `<polygon points="13,22 27,22 20,31" fill="${ink}" opacity="0.92"/>` +
        `<circle cx="16" cy="20" r="1.5" fill="#13202c"/>` +
        `<circle cx="24" cy="20" r="1.5" fill="#13202c"/>` +
        `<circle cx="20" cy="27.5" r="1.6" fill="#13202c"/>`
      );
    case 'preset:emerald-frog':
      return (
        `<circle cx="14" cy="14" r="4.5" fill="${accent}"/>` +
        `<circle cx="26" cy="14" r="4.5" fill="${accent}"/>` +
        `<ellipse cx="20" cy="23.5" rx="11.5" ry="8.8" fill="${accent}"/>` +
        `<circle cx="14" cy="14" r="2.2" fill="${ink}"/>` +
        `<circle cx="26" cy="14" r="2.2" fill="${ink}"/>` +
        `<circle cx="14.4" cy="14" r="1.1" fill="#13261d"/>` +
        `<circle cx="26.4" cy="14" r="1.1" fill="#13261d"/>` +
        `<path d="M15 24.5 Q20 28 25 24.5" stroke="#13261d" stroke-width="1.7" stroke-linecap="round" fill="none"/>`
      );
    case 'preset:amber-shiba':
      return (
        `<polygon points="10,16 12,7 19,12" fill="${accent}"/>` +
        `<polygon points="30,16 28,7 21,12" fill="${accent}"/>` +
        `<circle cx="20" cy="22" r="10.5" fill="${accent}"/>` +
        `<ellipse cx="20" cy="26" rx="7.5" ry="5.6" fill="${ink}" opacity="0.94"/>` +
        `<circle cx="16" cy="20.5" r="1.5" fill="#231a0f"/>` +
        `<circle cx="24" cy="20.5" r="1.5" fill="#231a0f"/>` +
        `<ellipse cx="20" cy="24" rx="2" ry="1.4" fill="#231a0f"/>` +
        `<path d="M17.8 27 Q20 28.8 22.2 27" stroke="#231a0f" stroke-width="1.4" stroke-linecap="round" fill="none"/>`
      );
    case 'preset:violet-owl':
      return (
        `<polygon points="11,13 14,7 18,12" fill="${accent}"/>` +
        `<polygon points="29,13 26,7 22,12" fill="${accent}"/>` +
        `<ellipse cx="20" cy="22" rx="10.5" ry="10.5" fill="${accent}"/>` +
        `<circle cx="15.8" cy="20" r="4" fill="${ink}"/>` +
        `<circle cx="24.2" cy="20" r="4" fill="${ink}"/>` +
        `<circle cx="15.8" cy="20" r="1.8" fill="#1e142d"/>` +
        `<circle cx="24.2" cy="20" r="1.8" fill="#1e142d"/>` +
        `<polygon points="20,22 18,25.6 22,25.6" fill="#f0c44d"/>`
      );
    case 'preset:rose-bunny':
      return (
        `<rect x="13" y="6" width="4.4" height="12" rx="2.2" fill="${accent}"/>` +
        `<rect x="22.6" y="6" width="4.4" height="12" rx="2.2" fill="${accent}"/>` +
        `<circle cx="20" cy="23.5" r="9.5" fill="${accent}"/>` +
        `<circle cx="16.5" cy="22.5" r="1.5" fill="#29121e"/>` +
        `<circle cx="23.5" cy="22.5" r="1.5" fill="#29121e"/>` +
        `<circle cx="20" cy="25.2" r="1.3" fill="${ink}"/>` +
        `<path d="M17.8 27.6 Q20 29.2 22.2 27.6" stroke="#29121e" stroke-width="1.4" stroke-linecap="round" fill="none"/>`
      );
    case 'preset:cyan-penguin':
      return (
        `<ellipse cx="20" cy="22" rx="10.5" ry="11.2" fill="${accent}"/>` +
        `<ellipse cx="20" cy="24.2" rx="7.6" ry="8.2" fill="${ink}"/>` +
        `<circle cx="16.4" cy="19.8" r="1.5" fill="#112426"/>` +
        `<circle cx="23.6" cy="19.8" r="1.5" fill="#112426"/>` +
        `<polygon points="20,21.5 17.5,24.8 22.5,24.8" fill="#f0a84c"/>`
      );
    case 'preset:crimson-dragon':
      return (
        `<polygon points="10,13 13,6 17,12" fill="#f0c44d"/>` +
        `<polygon points="30,13 27,6 23,12" fill="#f0c44d"/>` +
        `<rect x="10.5" y="12" width="19" height="18" rx="7.5" fill="${accent}"/>` +
        `<circle cx="16" cy="20" r="1.7" fill="${ink}"/>` +
        `<circle cx="24" cy="20" r="1.7" fill="${ink}"/>` +
        `<circle cx="16" cy="20" r="0.8" fill="#281113"/>` +
        `<circle cx="24" cy="20" r="0.8" fill="#281113"/>` +
        `<circle cx="17.5" cy="25.5" r="1" fill="#281113"/>` +
        `<circle cx="22.5" cy="25.5" r="1" fill="#281113"/>`
      );
    case 'preset:lime-robot':
      return (
        `<line x1="20" y1="7" x2="20" y2="12" stroke="${accent}" stroke-width="2.2" stroke-linecap="round"/>` +
        `<circle cx="20" cy="7" r="2.2" fill="${ink}"/>` +
        `<rect x="10" y="12" width="20" height="18" rx="5" fill="${accent}"/>` +
        `<rect x="13" y="16" width="14" height="7" rx="2.5" fill="#1b2412"/>` +
        `<circle cx="16.8" cy="19.5" r="1.7" fill="${ink}"/>` +
        `<circle cx="23.2" cy="19.5" r="1.7" fill="${ink}"/>` +
        `<line x1="16" y1="26.5" x2="24" y2="26.5" stroke="#1b2412" stroke-width="1.8" stroke-linecap="round"/>`
      );
    case 'preset:indigo-astro':
      return (
        `<circle cx="20" cy="21" r="11" fill="${ink}" opacity="0.94"/>` +
        `<rect x="12.5" y="15" width="15" height="10.5" rx="5.2" fill="${accent}"/>` +
        `<path d="M15.5 18.2 Q18 16.8 21 17.6" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="0.7"/>` +
        `<circle cx="28.5" cy="10.5" r="1.6" fill="${accent}"/>` +
        `<circle cx="10" cy="11" r="1.1" fill="${ink}" opacity="0.75"/>`
      );
    case 'preset:orchid-ghost':
      return (
        `<path d="M10.5 31 V19 A9.5 9.5 0 0 1 29.5 19 V31 L26 28.2 L23 31 L20 28.2 L17 31 L14 28.2 Z" fill="${accent}"/>` +
        `<circle cx="16.4" cy="19.5" r="1.8" fill="#241328"/>` +
        `<circle cx="23.6" cy="19.5" r="1.8" fill="#241328"/>` +
        `<ellipse cx="20" cy="23.4" rx="1.6" ry="2" fill="${ink}" opacity="0.88"/>`
      );
    case 'preset:slate-miner':
    default:
      return (
        `<path d="M10 20 A10 10 0 0 1 30 20 Z" fill="#e3b56f"/>` +
        `<rect x="8.5" y="19" width="23" height="3.2" rx="1.6" fill="#f0c44d"/>` +
        `<circle cx="20" cy="14.5" r="2.6" fill="${ink}"/>` +
        `<path d="M12.5 22.2 H27.5 V25.2 A7.5 7.5 0 0 1 12.5 25.2 Z" fill="${accent}"/>` +
        `<circle cx="16.8" cy="25.2" r="1.4" fill="#1b1f24"/>` +
        `<circle cx="23.2" cy="25.2" r="1.4" fill="#1b1f24"/>`
      );
  }
}

export function buildPresetAvatarDataUrl(presetKey: string): string {
  const preset = AVATAR_PRESET_MAP.get(presetKey) || AVATAR_PRESETS[0];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="80" height="80">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="${preset.bgFrom}"/>` +
    `<stop offset="100%" stop-color="${preset.bgTo}"/>` +
    `</linearGradient></defs>` +
    `<rect width="40" height="40" fill="url(#g)"/>` +
    presetGlyphSvg(preset) +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function resolveAvatarDataUrl(avatar?: string, seed?: string): string {
  const key = resolveAvatarKey(avatar, seed);
  if (isCustomAvatar(key)) return key;
  return buildPresetAvatarDataUrl(key);
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_DATA_URL_LEN = 128000;
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

/**
 * Center-crops an uploaded image file into a crisp 160x160 square data URL suitable for storage.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!ALLOWED_MIME.has(file.type)) {
    throw new Error('请选择 PNG、JPEG 或 WebP 格式的图片');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('图片文件不能超过 5MB');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法读取该图片，请换一张重试'));
      el.src = objectUrl;
    });

    const targetSize = 160;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('浏览器暂不支持头像裁剪');
    }

    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.floor(((img.naturalWidth || img.width) - side) / 2);
    const sy = Math.floor(((img.naturalHeight || img.height) - side) / 2);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

    // Try WebP first for best quality/size, fall back to JPEG if WebP isn't supported.
    const candidates: Array<{ mime: string; quality: number }> = [
      { mime: 'image/webp', quality: 0.88 },
      { mime: 'image/webp', quality: 0.72 },
      { mime: 'image/jpeg', quality: 0.85 },
      { mime: 'image/jpeg', quality: 0.7 },
      { mime: 'image/jpeg', quality: 0.55 },
    ];
    for (const c of candidates) {
      const out = canvas.toDataURL(c.mime, c.quality);
      if (out.startsWith(`data:${c.mime};base64,`) && out.length <= MAX_DATA_URL_LEN) {
        return out;
      }
    }
    throw new Error('图片压缩后仍过大，请换一张简洁一点的图片');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
