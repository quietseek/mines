import {
  buildPresetAvatarDataUrl,
  defaultAvatarKey,
  resolveAvatarDataUrl,
} from './avatars';
import {
  getDisplayName,
  normalizeFlagColor,
  type FlagColorKey,
  type MemberSnapshot,
  type PublicGame,
  type RoomSnapshot,
} from './types';

export interface ExportBoardOptions {
  theme: 'dark' | 'light';
  showHeader: boolean;
  showCoords: boolean;
  showMembers: boolean;
  siteName?: string;
  now?: number;
}

export interface RenderedBoardImage {
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
  filename: string;
}

interface ThemePalette {
  bgCanvas: string;
  bgGlow: string;
  bgDot: string;
  bgSurface: string;
  bgElevated: string;
  bgWell: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  success: string;
  successSoft: string;
  successBorder: string;
  warn: string;
  tileClosed: string;
  tileClosedTop: string;
  tileClosedBottom: string;
  tileOpen: string;
  tileOpenBorder: string;
  tileQuestionBg: string;
  tileQuestionFg: string;
  tileQuestionBorder: string;
  tileExploded: string;
  tileMineBg: string;
  tileMineBorder: string;
  tileMineFg: string;
  mineGlint: string;
  rightFlagRing: string;
  cardShadow: string;
  nums: Record<number, string>;
  flags: Record<FlagColorKey, string>;
}

const PALETTES: Record<'dark' | 'light', ThemePalette> = {
  dark: {
    bgCanvas: '#16181a',
    bgGlow: 'rgba(227, 181, 111, 0.11)',
    bgDot: 'rgba(255, 255, 255, 0.048)',
    bgSurface: '#1e2124',
    bgElevated: '#262a2e',
    bgWell: '#141618',
    border: 'rgba(255, 255, 255, 0.085)',
    borderStrong: 'rgba(255, 255, 255, 0.15)',
    textPrimary: '#eeece6',
    textSecondary: '#98968f',
    textMuted: '#65645e',
    accent: '#e3b56f',
    accentSoft: 'rgba(227, 181, 111, 0.13)',
    accentBorder: 'rgba(227, 181, 111, 0.36)',
    danger: '#e26d60',
    dangerSoft: 'rgba(226, 109, 96, 0.15)',
    dangerBorder: 'rgba(226, 109, 96, 0.35)',
    success: '#6ec48f',
    successSoft: 'rgba(110, 196, 143, 0.15)',
    successBorder: 'rgba(110, 196, 143, 0.40)',
    warn: '#e3b56f',
    tileClosed: '#2d3238',
    tileClosedTop: 'rgba(255, 255, 255, 0.09)',
    tileClosedBottom: 'rgba(0, 0, 0, 0.45)',
    tileOpen: '#181a1d',
    tileOpenBorder: 'rgba(255, 255, 255, 0.045)',
    tileQuestionBg: '#373942',
    tileQuestionFg: '#e3b56f',
    tileQuestionBorder: 'rgba(227, 181, 111, 0.36)',
    tileExploded: '#c84b40',
    tileMineBg: 'rgba(226, 109, 96, 0.10)',
    tileMineBorder: 'rgba(226, 109, 96, 0.22)',
    tileMineFg: '#d9cfc9',
    mineGlint: 'rgba(255, 255, 255, 0.35)',
    rightFlagRing: 'rgba(110, 196, 143, 0.78)',
    cardShadow: 'rgba(0, 0, 0, 0.34)',
    nums: {
      1: '#7cb4e8',
      2: '#7bc994',
      3: '#e67c70',
      4: '#b29ae6',
      5: '#e3ad62',
      6: '#67c4bf',
      7: '#df8cb5',
      8: '#a2a099',
    },
    flags: {
      coral: '#f09a78',
      sky: '#60b4f5',
      emerald: '#58cf8a',
      amber: '#f0c44d',
      violet: '#b589f7',
      rose: '#f27aa8',
      cyan: '#45d1cc',
      crimson: '#f05c5c',
      lime: '#a8d94c',
      indigo: '#8494f8',
      orchid: '#e482eb',
      slate: '#cfd6df',
    },
  },
  light: {
    bgCanvas: '#efede8',
    bgGlow: 'rgba(184, 128, 52, 0.10)',
    bgDot: 'rgba(28, 30, 32, 0.065)',
    bgSurface: '#faf9f6',
    bgElevated: '#f3f1ec',
    bgWell: '#e3e0d8',
    border: 'rgba(28, 30, 32, 0.095)',
    borderStrong: 'rgba(28, 30, 32, 0.16)',
    textPrimary: '#1c1e20',
    textSecondary: '#68665f',
    textMuted: '#939087',
    accent: '#222528',
    accentSoft: 'rgba(180, 122, 46, 0.11)',
    accentBorder: 'rgba(180, 122, 46, 0.42)',
    danger: '#cf5246',
    dangerSoft: 'rgba(207, 82, 70, 0.12)',
    dangerBorder: 'rgba(207, 82, 70, 0.32)',
    success: '#2f8f5b',
    successSoft: 'rgba(47, 143, 91, 0.12)',
    successBorder: 'rgba(47, 143, 91, 0.36)',
    warn: '#b47a2e',
    tileClosed: '#d5d1c7',
    tileClosedTop: 'rgba(255, 255, 255, 0.78)',
    tileClosedBottom: 'rgba(28, 30, 32, 0.18)',
    tileOpen: '#f5f3ee',
    tileOpenBorder: 'rgba(28, 30, 32, 0.075)',
    tileQuestionBg: '#e7e1d2',
    tileQuestionFg: '#a66f0c',
    tileQuestionBorder: 'rgba(180, 122, 46, 0.42)',
    tileExploded: '#cf5246',
    tileMineBg: 'rgba(207, 82, 70, 0.09)',
    tileMineBorder: 'rgba(207, 82, 70, 0.22)',
    tileMineFg: '#302d2a',
    mineGlint: 'rgba(255, 255, 255, 0.52)',
    rightFlagRing: 'rgba(47, 143, 91, 0.78)',
    cardShadow: 'rgba(28, 30, 32, 0.09)',
    nums: {
      1: '#2b6cb0',
      2: '#2f855a',
      3: '#c53030',
      4: '#6b46c1',
      5: '#b7791f',
      6: '#2c7a7b',
      7: '#b83280',
      8: '#55544e',
    },
    flags: {
      coral: '#c85a38',
      sky: '#1d6fd8',
      emerald: '#158049',
      amber: '#a66f0c',
      violet: '#7c3aed',
      rose: '#d6246d',
      cyan: '#0b8f8c',
      crimson: '#c82333',
      lime: '#5a8c12',
      indigo: '#3b44c6',
      orchid: '#b029b8',
      slate: '#4e5968',
    },
  },
};

const FONT_SANS = '"Inter", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"JetBrains Mono", "SF Mono", "Cascadia Mono", ui-monospace, Menlo, monospace';

const avatarImageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  const cached = avatarImageCache.get(src);
  if (cached) return cached;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

  // Cap cache size to avoid retaining large numbers of custom uploads
  if (avatarImageCache.size > 64) {
    avatarImageCache.clear();
  }
  avatarImageCache.set(src, promise);
  return promise;
}

async function loadMemberAvatar(member: MemberSnapshot): Promise<HTMLImageElement | null> {
  const seed = member.username || getDisplayName(member);
  const primary = resolveAvatarDataUrl(member.avatar, seed);
  const img = await loadImage(primary);
  if (img) return img;
  const fallback = buildPresetAvatarDataUrl(defaultAvatarKey(seed));
  if (fallback === primary) return null;
  return loadImage(fallback);
}

function colLabel(index: number): string {
  let n = index;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((ch) => ch + ch).join('')
    : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixHex(hexA: string, hexB: string, weightA: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const w = Math.max(0, Math.min(1, weightA));
  const r = Math.round(r1 * w + r2 * (1 - w));
  const g = Math.round(g1 * w + g2 * (1 - w));
  const b = Math.round(b1 * w + b2 * (1 - w));
  return `rgb(${r}, ${g}, ${b})`;
}

function hexAlpha(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatDuration(startedAt: number | null, endedAt: number | null, now: number): string {
  if (!startedAt) return '00:00';
  const end = endedAt ?? now;
  const sec = Math.max(0, Math.floor((end - startedAt) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTimestamp(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${mo}-${day} ${hh}:${mm}`;
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  const ellipsisW = ctx.measureText(ellipsis).width;
  if (ellipsisW >= maxWidth) return ellipsis;
  let out = '';
  for (const ch of text) {
    if (ctx.measureText(out + ch).width + ellipsisW > maxWidth) break;
    out += ch;
  }
  return out + ellipsis;
}

function statusMeta(game: PublicGame, palette: ThemePalette): {
  label: string;
  fg: string;
  bg: string;
  border: string;
} {
  switch (game.status) {
    case 'won':
      return {
        label: '合作通关',
        fg: palette.success,
        bg: palette.successSoft,
        border: palette.successBorder,
      };
    case 'lost':
      return {
        label: '踩雷结束',
        fg: palette.danger,
        bg: palette.dangerSoft,
        border: palette.dangerBorder,
      };
    case 'playing':
      return {
        label: '对局中',
        fg: palette.warn,
        bg: palette.accentSoft,
        border: palette.accentBorder,
      };
    default:
      return {
        label: '准备中',
        fg: palette.textSecondary,
        bg: palette.bgWell,
        border: palette.borderStrong,
      };
  }
}

export function buildExportFilename(room: RoomSnapshot, now = Date.now()): string {
  const d = new Date(now);
  const stamp = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
    '-',
    String(d.getHours()).padStart(2, '0'),
    String(d.getMinutes()).padStart(2, '0'),
    String(d.getSeconds()).padStart(2, '0'),
  ].join('');
  return `mines-${room.code}-${room.game.level}-r${room.game.round}-${stamp}.png`;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawMineIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  glintColor: string
): void {
  const s = size / 24;
  const x0 = cx - size / 2;
  const y0 = cy - size / 2;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.1 * s;
  ctx.lineCap = 'round';
  const spikes: [number, number, number, number][] = [
    [12, 2.5, 12, 5.5],
    [12, 18.5, 12, 21.5],
    [2.5, 12, 5.5, 12],
    [18.5, 12, 21.5, 12],
    [5.3, 5.3, 7.4, 7.4],
    [16.6, 16.6, 18.7, 18.7],
    [18.7, 5.3, 16.6, 7.4],
    [7.4, 16.6, 5.3, 18.7],
  ];
  ctx.beginPath();
  for (const [ax, ay, bx, by] of spikes) {
    ctx.moveTo(x0 + ax * s, y0 + ay * s);
    ctx.lineTo(x0 + bx * s, y0 + by * s);
  }
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x0 + 12 * s, y0 + 12 * s, 5.6 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = glintColor;
  ctx.beginPath();
  ctx.arc(x0 + 10.2 * s, y0 + 10.1 * s, 1.45 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFlagIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  const s = size / 24;
  const x0 = cx - size / 2;
  const y0 = cy - size / 2;

  ctx.save();
  ctx.translate(x0, y0);
  ctx.scale(s, s);

  ctx.beginPath();
  ctx.moveTo(5.5, 5.2);
  ctx.bezierCurveTo(7.7, 4.0, 9.8, 4.0, 12.0, 5.2);
  ctx.bezierCurveTo(14.2, 6.4, 16.3, 6.4, 18.5, 5.2);
  ctx.lineTo(18.5, 14.6);
  ctx.bezierCurveTo(16.3, 15.8, 14.2, 15.8, 12.0, 14.6);
  ctx.bezierCurveTo(9.8, 13.4, 7.7, 13.4, 5.5, 14.6);
  ctx.closePath();
  ctx.fillStyle = hexAlpha(color, 0.24);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(5.5, 20.0);
  ctx.lineTo(5.5, 5.2);
  ctx.bezierCurveTo(7.7, 4.0, 9.8, 4.0, 12.0, 5.2);
  ctx.bezierCurveTo(14.2, 6.4, 16.3, 6.4, 18.5, 5.2);
  ctx.lineTo(18.5, 14.6);
  ctx.bezierCurveTo(16.3, 15.8, 14.2, 15.8, 12.0, 14.6);
  ctx.bezierCurveTo(9.8, 13.4, 7.7, 13.4, 5.5, 14.6);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

function drawQuestionIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  const s = size / 24;
  const x0 = cx - size / 2;
  const y0 = cy - size / 2;

  ctx.save();
  ctx.translate(x0, y0);
  ctx.scale(s, s);

  // Matches Icons.tsx QuestionIcon
  ctx.beginPath();
  ctx.moveTo(8.8, 8.6);
  ctx.bezierCurveTo(9.4, 5.6, 15.3, 5.8, 15.3, 9.9);
  ctx.bezierCurveTo(15.3, 12.0, 13.1, 12.8, 12.3, 13.6);
  ctx.bezierCurveTo(11.95, 13.95, 11.85, 14.35, 11.85, 15.0);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(11.9, 18.7, 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCrownIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  const s = size / 24;
  const x0 = cx - size / 2;
  const y0 = cy - size / 2;

  ctx.save();
  ctx.translate(x0, y0);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(3, 17.5);
  ctx.lineTo(4.5, 8);
  ctx.lineTo(9.5, 12);
  ctx.lineTo(12, 6);
  ctx.lineTo(14.5, 12);
  ctx.lineTo(19.5, 8);
  ctx.lineTo(21, 17.5);
  ctx.closePath();
  ctx.fillStyle = hexAlpha(color, 0.24);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawHeartIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  filled: boolean
): void {
  const s = size / 24;
  const x0 = cx - size / 2;
  const y0 = cy - size / 2;

  ctx.save();
  ctx.translate(x0, y0);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(12, 20.2);
  ctx.bezierCurveTo(12, 20.2, 3.6, 14.8, 3.6, 8.9);
  ctx.bezierCurveTo(3.6, 5.8, 6.0, 3.8, 8.7, 3.8);
  ctx.bezierCurveTo(10.3, 3.8, 11.4, 4.6, 12, 5.6);
  ctx.bezierCurveTo(12.6, 4.6, 13.7, 3.8, 15.3, 3.8);
  ctx.bezierCurveTo(18.0, 3.8, 20.4, 5.8, 20.4, 8.9);
  ctx.bezierCurveTo(20.4, 14.8, 12, 20.2, 12, 20.2);
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawCrossIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  const half = size * 0.28;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.12);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - half, cy - half);
  ctx.lineTo(cx + half, cy + half);
  ctx.moveTo(cx + half, cy - half);
  ctx.lineTo(cx - half, cy + half);
  ctx.stroke();
  ctx.restore();
}

function drawBrandGrid(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  palette: ThemePalette
): void {
  ctx.save();
  roundedRectPath(ctx, x, y, size, size, 5);
  ctx.fillStyle = palette.bgWell;
  ctx.fill();
  ctx.strokeStyle = palette.borderStrong;
  ctx.lineWidth = 1;
  ctx.stroke();

  const pad = 4;
  const gap = 2.2;
  const cell = (size - pad * 2 - gap * 2) / 3;
  for (let i = 0; i < 9; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const cx = x + pad + col * (cell + gap);
    const cy = y + pad + row * (cell + gap);
    roundedRectPath(ctx, cx, cy, cell, cell, 1.5);
    if (i === 4) ctx.fillStyle = palette.warn;
    else if (i === 8) ctx.fillStyle = palette.textPrimary;
    else ctx.fillStyle = palette.tileClosed;
    ctx.fill();
  }
  ctx.restore();
}

function chooseCellSize(width: number, height: number): number {
  if (width <= 9 && height <= 9) return 42;
  if (width <= 12 && height <= 12) return 38;
  if (width <= 18 && height <= 18) return 34;
  if (width <= 32) return 30;
  return 26;
}

interface MemberChipLayout {
  member: MemberSnapshot;
  avatarImg: HTMLImageElement | null;
  displayName: string;
  isHost: boolean;
  isMvp: boolean;
  statLabel: string;
  nameW: number;
  mvpW: number;
  statW: number;
  width: number;
}

function layoutMemberRows(
  ctx: CanvasRenderingContext2D,
  members: MemberSnapshot[],
  avatars: Map<number, HTMLImageElement | null>,
  flagCounts: Map<number, number>,
  hostId: number,
  maxWidth: number
): { rows: MemberChipLayout[][]; chipHeight: number; rowGap: number; colGap: number } {
  const chipHeight = 34;
  const rowGap = 8;
  const colGap = 8;
  const avatarSize = 22;
  const flagSize = 12;
  const maxNameWidth = Math.max(96, Math.min(148, maxWidth - 150));

  const sorted = [...members].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const fa = flagCounts.get(a.id) ?? 0;
    const fb = flagCounts.get(b.id) ?? 0;
    if (fb !== fa) return fb - fa;
    if (a.id === hostId && b.id !== hostId) return -1;
    if (b.id === hostId && a.id !== hostId) return 1;
    return a.id - b.id;
  });

  // Mark MVP when multiple players participated and one player has a clear top score
  let mvpId: number | null = null;
  if (sorted.length > 1 && sorted[0].score > 0 && sorted[0].score > sorted[1].score) {
    mvpId = sorted[0].id;
  }

  const chips: MemberChipLayout[] = sorted.map((member) => {
    const isHost = member.id === hostId;
    const isMvp = member.id === mvpId;
    const rawName = getDisplayName(member);

    ctx.font = `600 12.5px ${FONT_SANS}`;
    const displayName = truncateText(ctx, rawName, maxNameWidth);
    const nameW = ctx.measureText(displayName).width;

    const flags = flagCounts.get(member.id) ?? 0;
    const statLabel = flags > 0 ? `挖 ${member.score} · 旗 ${flags}` : `挖 ${member.score}`;
    ctx.font = `600 11.5px ${FONT_MONO}`;
    const statW = ctx.measureText(statLabel).width;

    let mvpW = 0;
    if (isMvp) {
      ctx.font = `700 9.5px ${FONT_MONO}`;
      mvpW = Math.ceil(ctx.measureText('MVP').width) + 10;
    }

    const crownW = isHost ? 12 + 4 : 0;
    const mvpBlockW = isMvp ? mvpW + 5 : 0;

    // leftPad(6) + avatar(22) + gap(7) + flag(12) + gap(5) + name + crown + mvp + gap(9) + stat + rightPad(10)
    const width = Math.ceil(
      6 + avatarSize + 7 + flagSize + 5 + nameW + crownW + mvpBlockW + 9 + statW + 10
    );

    return {
      member,
      avatarImg: avatars.get(member.id) ?? null,
      displayName,
      isHost,
      isMvp,
      statLabel,
      nameW,
      mvpW,
      statW,
      width,
    };
  });

  const rows: MemberChipLayout[][] = [];
  let currentRow: MemberChipLayout[] = [];
  let currentW = 0;

  for (const chip of chips) {
    const needed = currentRow.length === 0 ? chip.width : currentW + colGap + chip.width;
    if (currentRow.length > 0 && needed > maxWidth) {
      rows.push(currentRow);
      currentRow = [chip];
      currentW = chip.width;
    } else {
      currentRow.push(chip);
      currentW = needed;
    }
  }
  if (currentRow.length > 0) rows.push(currentRow);

  return { rows, chipHeight, rowGap, colGap };
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('无法生成 PNG 图片'));
    }, 'image/png');
  });
}

export async function renderBoardToImage(
  room: RoomSnapshot,
  options: ExportBoardOptions
): Promise<RenderedBoardImage> {
  const { game } = room;
  const now = options.now ?? Date.now();
  const palette = PALETTES[options.theme];
  const cellSize = chooseCellSize(game.width, game.height);
  const gap = 2;
  const wellPad = 5;
  const framePadTop = options.showCoords ? 10 : 12;
  const framePadRight = 12;
  const framePadBottom = 12;
  const framePadLeft = options.showCoords ? 8 : 12;

  const gridW = game.width * cellSize + Math.max(0, game.width - 1) * gap;
  const gridH = game.height * cellSize + Math.max(0, game.height - 1) * gap;
  const wellW = gridW + wellPad * 2;
  const wellH = gridH + wellPad * 2;

  const coordColH = options.showCoords ? 18 : 0;
  const coordColGap = options.showCoords ? 4 : 0;
  const coordRowW = options.showCoords ? (game.height >= 100 ? 28 : 22) : 0;
  const coordRowGap = options.showCoords ? 5 : 0;

  const boardFrameW = framePadLeft + coordRowW + coordRowGap + wellW + framePadRight;
  const boardFrameH = framePadTop + coordColH + coordColGap + wellH + framePadBottom;

  const outerPadX = 28;
  const outerPadY = 26;

  // Offscreen scratch context for measuring header & member layouts
  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) {
    throw new Error('当前环境不支持 Canvas 2D 渲染');
  }

  // Preload avatars in parallel when member strip is enabled
  const visibleMembers = options.showMembers ? room.members : [];
  const avatarMap = new Map<number, HTMLImageElement | null>();
  if (visibleMembers.length > 0) {
    const loaded = await Promise.all(
      visibleMembers.map(async (m) => [m.id, await loadMemberAvatar(m)] as const)
    );
    for (const [id, img] of loaded) {
      avatarMap.set(id, img);
    }
  }

  // Count flags per player from current board
  const flagCounts = new Map<number, number>();
  for (const cell of game.cells) {
    if (!cell.open && cell.flag && cell.flagBy) {
      flagCounts.set(cell.flagBy, (flagCounts.get(cell.flagBy) ?? 0) + 1);
    }
  }

  const totalSafe = Math.max(0, game.width * game.height - game.mines);
  const remaining = Math.max(0, game.mines - game.flags);
  const timerText = formatDuration(game.startedAt, game.endedAt, now);
  const progressPct = totalSafe > 0 ? Math.min(100, Math.round((game.opened / totalSafe) * 100)) : 0;
  const maxRevives = Math.max(0, game.maxRevives ?? room.reviveLimit ?? 0);
  const revivesUsed = Math.max(0, game.revivesUsed ?? 0);
  const remainingRevives = Math.max(0, maxRevives - revivesUsed);

  const brandSize = 30;
  const titleText = `${options.siteName || '扫雷联机'} · 房间 ${room.code}`;
  const st = statusMeta(game, palette);

  measureCtx.font = `700 16px ${FONT_SANS}`;
  const titleW = measureCtx.measureText(titleText).width;
  measureCtx.font = `600 11.5px ${FONT_SANS}`;
  const badgeW = measureCtx.measureText(st.label).width + 16;
  const leftHeaderW = brandSize + 11 + titleW + 10 + badgeW;

  type MetricItem =
    | { kind: 'mine'; text: string; color: string }
    | { kind: 'heart'; text: string; color: string; filled: boolean }
    | { kind: 'text'; label: string; text: string; color: string };

  const metricItems: MetricItem[] = [
    { kind: 'mine', text: `${remaining}/${game.mines}`, color: palette.danger },
    { kind: 'text', label: '用时', text: timerText, color: palette.textPrimary },
    {
      kind: 'text',
      label: '进度',
      text: `${game.opened}/${totalSafe} (${progressPct}%)`,
      color: palette.textSecondary,
    },
  ];
  if (maxRevives > 0) {
    const reviveExhausted = game.status === 'lost' || remainingRevives === 0;
    metricItems.push({
      kind: 'heart',
      text: `${remainingRevives}/${maxRevives}`,
      color: reviveExhausted ? palette.textMuted : revivesUsed > 0 ? palette.warn : palette.danger,
      filled: !reviveExhausted,
    });
  }

  const metricGap = 15;
  const pillPadX = 14;
  const measuredMetrics = metricItems.map((item) => {
    const labelW =
      item.kind === 'text'
        ? ((measureCtx.font = `500 11px ${FONT_SANS}`), measureCtx.measureText(item.label).width + 5)
        : 18;
    measureCtx.font = `600 12.5px ${FONT_MONO}`;
    const valW = measureCtx.measureText(item.text).width;
    return { ...item, labelW, w: labelW + valW };
  });
  const pillInnerW =
    measuredMetrics.reduce((acc, m) => acc + m.w, 0) +
    metricGap * (measuredMetrics.length - 1);
  const pillW = pillInnerW + pillPadX * 2;

  const minContentW = options.showHeader ? Math.max(520, Math.ceil(Math.max(leftHeaderW, pillW))) : 320;
  const contentW = Math.max(boardFrameW, minContentW);
  const totalW = contentW + outerPadX * 2;

  const headerStack = options.showHeader && leftHeaderW + 20 + pillW > contentW;
  const headerH = options.showHeader ? (headerStack ? 86 : 48) : 0;
  const headerGap = options.showHeader ? 16 : 0;

  const memberLayout =
    visibleMembers.length > 0
      ? layoutMemberRows(measureCtx, visibleMembers, avatarMap, flagCounts, room.host, contentW)
      : null;
  const memberSectionH = memberLayout
    ? memberLayout.rows.length * memberLayout.chipHeight +
      Math.max(0, memberLayout.rows.length - 1) * memberLayout.rowGap
    : 0;
  const memberGap = memberSectionH > 0 ? 16 : 0;

  const footerGap = 14;
  const footerH = 18;

  const totalH =
    outerPadY * 2 +
    headerH +
    headerGap +
    boardFrameH +
    memberGap +
    memberSectionH +
    footerGap +
    footerH;

  // Cap scale gracefully for extremely large custom boards while staying 2x for all standard sizes
  const maxDimension = Math.max(totalW, totalH);
  const scale = maxDimension * 2 <= 4096 ? 2 : Math.max(1, Math.floor(4096 / maxDimension));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(totalW * scale);
  canvas.height = Math.round(totalH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前环境不支持 Canvas 2D 渲染');
  }
  ctx.scale(scale, scale);
  ctx.textBaseline = 'middle';

  // 1. Canvas backdrop + warm radial glow + subtle dot matrix
  ctx.fillStyle = palette.bgCanvas;
  ctx.fillRect(0, 0, totalW, totalH);

  const glow = ctx.createRadialGradient(
    totalW * 0.5,
    0,
    0,
    totalW * 0.5,
    0,
    Math.max(totalW * 0.65, totalH * 0.6)
  );
  glow.addColorStop(0, palette.bgGlow);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, totalW, totalH);

  ctx.fillStyle = palette.bgDot;
  for (let py = 12; py < totalH; py += 24) {
    for (let px = 12; px < totalW; px += 24) {
      ctx.beginPath();
      ctx.arc(px, py, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  let cursorY = outerPadY;

  // 2. Optional Header
  if (options.showHeader) {
    const leftX = outerPadX;
    const topRowCenterY = cursorY + 18;

    drawBrandGrid(ctx, leftX, topRowCenterY - brandSize / 2, brandSize, palette);

    const titleX = leftX + brandSize + 11;
    ctx.font = `700 16px ${FONT_SANS}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.textAlign = 'left';
    ctx.fillText(titleText, titleX, topRowCenterY - 7);

    const subText = `${game.name} (${game.width}×${game.height}) · 第 ${game.round} 局`;
    ctx.font = `500 12px ${FONT_MONO}`;
    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(subText, titleX, topRowCenterY + 11);

    // Status badge right next to title
    const badgeH = 22;
    const badgeX = titleX + titleW + 10;
    const badgeY = topRowCenterY - 7 - badgeH / 2;

    roundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 6);
    ctx.fillStyle = st.bg;
    ctx.fill();
    ctx.strokeStyle = st.border;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = `600 11.5px ${FONT_SANS}`;
    ctx.fillStyle = st.fg;
    ctx.textAlign = 'center';
    ctx.fillText(st.label, badgeX + badgeW / 2, badgeY + badgeH / 2 + 0.5);

    // Metrics pill (mines / timer / progress / revives)
    const pillH = 34;

    const pillX = headerStack ? outerPadX : outerPadX + contentW - pillW;
    const pillY = headerStack ? cursorY + 46 : topRowCenterY - pillH / 2;

    roundedRectPath(ctx, pillX, pillY, pillW, pillH, 7);
    ctx.fillStyle = palette.bgWell;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    let mx = pillX + pillPadX;
    const my = pillY + pillH / 2;
    for (const m of measuredMetrics) {
      if (m.kind === 'mine') {
        drawMineIcon(ctx, mx + 7, my, 14, m.color, palette.mineGlint);
        ctx.font = `600 12.5px ${FONT_MONO}`;
        ctx.fillStyle = m.color;
        ctx.textAlign = 'left';
        ctx.fillText(m.text, mx + 18, my + 0.5);
      } else if (m.kind === 'heart') {
        drawHeartIcon(ctx, mx + 7, my, 13, m.color, m.filled);
        ctx.font = `600 12.5px ${FONT_MONO}`;
        ctx.fillStyle = m.color;
        ctx.textAlign = 'left';
        ctx.fillText(m.text, mx + 18, my + 0.5);
      } else {
        ctx.font = `500 11px ${FONT_SANS}`;
        ctx.fillStyle = palette.textMuted;
        ctx.textAlign = 'left';
        ctx.fillText(m.label, mx, my + 0.5);
        ctx.font = `600 12.5px ${FONT_MONO}`;
        ctx.fillStyle = m.color;
        ctx.fillText(m.text, mx + m.labelW, my + 0.5);
      }
      mx += m.w + metricGap;
    }

    cursorY += headerH + headerGap;
  }

  // 3. Board Frame + Coordinates + Tiles
  const frameX = outerPadX + Math.floor((contentW - boardFrameW) / 2);
  const frameY = cursorY;

  ctx.save();
  ctx.shadowColor = palette.cardShadow;
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  roundedRectPath(ctx, frameX, frameY, boardFrameW, boardFrameH, 10);
  ctx.fillStyle = palette.bgSurface;
  ctx.fill();
  ctx.restore();

  roundedRectPath(ctx, frameX, frameY, boardFrameW, boardFrameH, 10);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const wellX = frameX + framePadLeft + coordRowW + coordRowGap;
  const wellY = frameY + framePadTop + coordColH + coordColGap;
  const gridX = wellX + wellPad;
  const gridY = wellY + wellPad;

  // Coordinates
  if (options.showCoords) {
    const coordFontSize = Math.max(9, Math.min(12, Math.round(cellSize * 0.3)));
    ctx.font = `600 ${coordFontSize}px ${FONT_MONO}`;
    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = 'center';

    const colCenterY = frameY + framePadTop + coordColH / 2;
    for (let c = 0; c < game.width; c++) {
      const cx = gridX + c * (cellSize + gap) + cellSize / 2;
      ctx.fillText(colLabel(c), cx, colCenterY);
    }

    const rowCenterX = frameX + framePadLeft + coordRowW / 2;
    for (let r = 0; r < game.height; r++) {
      const cy = gridY + r * (cellSize + gap) + cellSize / 2;
      ctx.fillText(String(r + 1), rowCenterX, cy);
    }
  }

  // Board Well
  roundedRectPath(ctx, wellX, wellY, wellW, wellH, 7);
  ctx.fillStyle = palette.bgWell;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Tiles
  const ended = game.status === 'won' || game.status === 'lost';
  const tileRadius = Math.max(3, Math.min(7, cellSize * 0.12));
  const iconSize = Math.max(14, Math.round(cellSize * 0.56));
  const numFontSize = Math.round(cellSize * 0.52);

  for (let idx = 0; idx < game.cells.length; idx++) {
    const cell = game.cells[idx];
    const col = idx % game.width;
    const row = Math.floor(idx / game.width);
    const tx = gridX + col * (cellSize + gap);
    const ty = gridY + row * (cellSize + gap);
    const cx = tx + cellSize / 2;
    const cy = ty + cellSize / 2;

    const isExploded = game.exploded === idx;
    const isWrongFlag = ended && cell.flag && !cell.mine;
    const isRightFlag = ended && cell.flag && Boolean(cell.mine);
    const showMine = Boolean(cell.mine && (cell.open || ended) && !isRightFlag);
    const isQuestion = Boolean(cell.question && !cell.open && !cell.flag && !showMine);
    const count = cell.open && !cell.mine ? cell.count ?? 0 : 0;

    if (isExploded) {
      roundedRectPath(ctx, tx, ty, cellSize, cellSize, tileRadius);
      ctx.fillStyle = palette.tileExploded;
      ctx.fill();
      ctx.strokeStyle = palette.danger;
      ctx.lineWidth = 1;
      ctx.stroke();
      drawMineIcon(ctx, cx, cy, iconSize, '#ffffff', 'rgba(255, 255, 255, 0.48)');
      continue;
    }

    if (isWrongFlag) {
      roundedRectPath(ctx, tx, ty, cellSize, cellSize, tileRadius);
      ctx.fillStyle = palette.dangerSoft;
      ctx.fill();
      ctx.strokeStyle = palette.dangerBorder;
      ctx.lineWidth = 1;
      ctx.stroke();
      drawCrossIcon(ctx, cx, cy, iconSize, palette.danger);
      continue;
    }

    if (cell.open && !cell.mine) {
      roundedRectPath(ctx, tx, ty, cellSize, cellSize, tileRadius);
      ctx.fillStyle = palette.tileOpen;
      ctx.fill();
      ctx.strokeStyle = palette.tileOpenBorder;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (count > 0) {
        ctx.font = `700 ${numFontSize}px ${FONT_MONO}`;
        ctx.fillStyle = palette.nums[count] || palette.textPrimary;
        ctx.textAlign = 'center';
        ctx.fillText(String(count), cx, cy + 0.5);
      }
      continue;
    }

    if (showMine) {
      roundedRectPath(ctx, tx, ty, cellSize, cellSize, tileRadius);
      ctx.fillStyle = palette.tileMineBg;
      ctx.fill();
      ctx.strokeStyle = palette.tileMineBorder;
      ctx.lineWidth = 1;
      ctx.stroke();
      drawMineIcon(ctx, cx, cy, iconSize, palette.tileMineFg, palette.mineGlint);
      continue;
    }

    // Closed, questioned, or flagged tile
    const isFlagged = Boolean(cell.flag && !cell.open);
    const flagKey = isFlagged ? normalizeFlagColor(cell.flagColor) : undefined;
    const flagHex = flagKey ? palette.flags[flagKey] : undefined;

    roundedRectPath(ctx, tx, ty, cellSize, cellSize, tileRadius);
    if (flagHex) {
      ctx.fillStyle = mixHex(flagHex, palette.tileClosed, 0.21);
    } else if (isQuestion) {
      ctx.fillStyle = palette.tileQuestionBg;
    } else {
      ctx.fillStyle = palette.tileClosed;
    }
    ctx.fill();

    // Subtle top highlight & bottom bevel inside tile clip
    ctx.save();
    roundedRectPath(ctx, tx, ty, cellSize, cellSize, tileRadius);
    ctx.clip();
    ctx.fillStyle = palette.tileClosedTop;
    ctx.fillRect(tx, ty, cellSize, 1.5);
    ctx.fillStyle = isFlagged || isQuestion ? 'rgba(0, 0, 0, 0.30)' : palette.tileClosedBottom;
    ctx.fillRect(tx, ty + cellSize - 2, cellSize, 2);
    ctx.restore();

    if (isRightFlag) {
      roundedRectPath(ctx, tx + 0.75, ty + 0.75, cellSize - 1.5, cellSize - 1.5, Math.max(2, tileRadius - 0.5));
      ctx.strokeStyle = palette.rightFlagRing;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (flagHex) {
      roundedRectPath(ctx, tx + 0.5, ty + 0.5, cellSize - 1, cellSize - 1, Math.max(2, tileRadius - 0.5));
      ctx.strokeStyle = hexAlpha(flagHex, 0.42);
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (isQuestion) {
      roundedRectPath(ctx, tx + 0.5, ty + 0.5, cellSize - 1, cellSize - 1, Math.max(2, tileRadius - 0.5));
      ctx.strokeStyle = palette.tileQuestionBorder;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    if (isFlagged && flagHex) {
      drawFlagIcon(ctx, cx, cy, iconSize, flagHex);
    } else if (isQuestion) {
      drawQuestionIcon(ctx, cx, cy, iconSize, palette.tileQuestionFg);
    }
  }

  cursorY += boardFrameH;

  // 4. Optional Members Strip (Scheme A: Compact Avatar Badges)
  if (memberLayout && memberSectionH > 0) {
    cursorY += memberGap;
    let rowY = cursorY;
    const avatarSize = 22;

    for (const row of memberLayout.rows) {
      const rowW =
        row.reduce((acc, item) => acc + item.width, 0) +
        memberLayout.colGap * Math.max(0, row.length - 1);
      let chipX = outerPadX + Math.floor((contentW - rowW) / 2);

      for (const chip of row) {
        const fKey = normalizeFlagColor(chip.member.flagColor);
        const fHex = palette.flags[fKey];
        const midY = rowY + memberLayout.chipHeight / 2;

        roundedRectPath(ctx, chipX, rowY, chip.width, memberLayout.chipHeight, 8);
        ctx.fillStyle = palette.bgSurface;
        ctx.fill();
        ctx.strokeStyle = chip.isMvp ? palette.accentBorder : hexAlpha(fHex, 0.36);
        ctx.lineWidth = 1;
        ctx.stroke();

        // Rounded square avatar
        const avX = chipX + 6;
        const avY = rowY + (memberLayout.chipHeight - avatarSize) / 2;
        ctx.save();
        roundedRectPath(ctx, avX, avY, avatarSize, avatarSize, 5);
        ctx.clip();
        if (chip.avatarImg) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(chip.avatarImg, avX, avY, avatarSize, avatarSize);
        } else {
          ctx.fillStyle = hexAlpha(fHex, 0.25);
          ctx.fillRect(avX, avY, avatarSize, avatarSize);
          ctx.font = `700 11px ${FONT_SANS}`;
          ctx.fillStyle = fHex;
          ctx.textAlign = 'center';
          ctx.fillText(chip.displayName.slice(0, 1).toUpperCase(), avX + avatarSize / 2, avY + avatarSize / 2 + 0.5);
        }
        ctx.restore();

        roundedRectPath(ctx, avX + 0.5, avY + 0.5, avatarSize - 1, avatarSize - 1, 4.5);
        ctx.strokeStyle = hexAlpha(fHex, 0.55);
        ctx.lineWidth = 1;
        ctx.stroke();

        let curX = avX + avatarSize + 7;

        // Player flag icon
        drawFlagIcon(ctx, curX + 6, midY, 12, fHex);
        curX += 12 + 5;

        // Display name (nickname preferred)
        ctx.font = `600 12.5px ${FONT_SANS}`;
        ctx.fillStyle = palette.textPrimary;
        ctx.textAlign = 'left';
        ctx.fillText(chip.displayName, curX, midY + 0.5);
        curX += chip.nameW;

        // Host crown icon
        if (chip.isHost) {
          curX += 4;
          drawCrownIcon(ctx, curX + 6, midY, 12, palette.warn);
          curX += 12;
        }

        // MVP subtle pill badge
        if (chip.isMvp) {
          curX += 5;
          const mvpH = 16;
          const mvpY = midY - mvpH / 2;
          roundedRectPath(ctx, curX, mvpY, chip.mvpW, mvpH, 4);
          ctx.fillStyle = palette.accentSoft;
          ctx.fill();
          ctx.strokeStyle = palette.accentBorder;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.font = `700 9.5px ${FONT_MONO}`;
          ctx.fillStyle = palette.warn;
          ctx.textAlign = 'center';
          ctx.fillText('MVP', curX + chip.mvpW / 2, midY + 0.5);
          curX += chip.mvpW;
        }

        // Score & flag count
        ctx.font = `600 11.5px ${FONT_MONO}`;
        ctx.fillStyle = palette.textSecondary;
        ctx.textAlign = 'right';
        ctx.fillText(chip.statLabel, chipX + chip.width - 10, midY + 0.5);

        chipX += chip.width + memberLayout.colGap;
      }

      rowY += memberLayout.chipHeight + memberLayout.rowGap;
    }

    cursorY += memberSectionH;
  }

  // 5. Minimal Footer
  cursorY += footerGap;
  const footerY = cursorY + footerH / 2;
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'left';
  ctx.fillText(
    `${game.width}×${game.height} · ${game.mines} 雷 · 房间 ${room.code}`,
    outerPadX,
    footerY
  );
  ctx.textAlign = 'right';
  ctx.fillText(formatTimestamp(now), outerPadX + contentW, footerY);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await canvasToBlob(canvas);

  return {
    dataUrl,
    blob,
    width: canvas.width,
    height: canvas.height,
    filename: buildExportFilename(room, now),
  };
}
