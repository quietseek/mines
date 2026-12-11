export type LevelKey = 'easy' | 'classic' | 'expert' | 'hell';

export interface LevelInfo {
  key: LevelKey;
  name: string;
  width: number;
  height: number;
  mines: number;
}

export const LEVELS: LevelInfo[] = [
  { key: 'easy', name: '轻松', width: 9, height: 9, mines: 10 },
  { key: 'classic', name: '经典', width: 12, height: 12, mines: 26 },
  { key: 'expert', name: '挑战', width: 16, height: 16, mines: 50 },
  { key: 'hell', name: '地狱', width: 30, height: 16, mines: 99 },
];

export type FlagColorKey =
  | 'coral'
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'cyan'
  | 'crimson'
  | 'lime'
  | 'indigo'
  | 'orchid'
  | 'slate';

export interface FlagColorOption {
  key: FlagColorKey;
  name: string;
}

export const FLAG_COLORS: FlagColorOption[] = [
  { key: 'coral', name: '珊瑚橙' },
  { key: 'sky', name: '晴空蓝' },
  { key: 'emerald', name: '翡翠绿' },
  { key: 'amber', name: '琥珀金' },
  { key: 'violet', name: '丁香紫' },
  { key: 'rose', name: '蔷薇粉' },
  { key: 'cyan', name: '青碧色' },
  { key: 'crimson', name: '绯红色' },
  { key: 'lime', name: '青柠绿' },
  { key: 'indigo', name: '靛蓝色' },
  { key: 'orchid', name: '兰花粉' },
  { key: 'slate', name: '月影银' },
];

export const DEFAULT_FLAG_COLOR: FlagColorKey = 'coral';

export function normalizeFlagColor(color?: string): FlagColorKey {
  return FLAG_COLORS.some((c) => c.key === color) ? (color as FlagColorKey) : DEFAULT_FLAG_COLOR;
}

export function flagColorName(color?: string): string {
  return FLAG_COLORS.find((c) => c.key === color)?.name ?? FLAG_COLORS[0].name;
}

export interface User {
  id: number;
  username: string;
  nickname?: string;
  avatar?: string;
  bio?: string;
  role: 'admin' | 'player';
  inviteCode?: string;
  flagColor?: FlagColorKey;
  createdAt?: number;
}

export interface ProfileUpdatePayload {
  username?: string;
  nickname?: string;
  avatar?: string;
  bio?: string;
  flagColor?: FlagColorKey | '';
}

export function getDisplayName(u?: { username: string; nickname?: string } | null): string {
  if (!u) return '';
  const nick = u.nickname?.trim();
  return nick || u.username;
}

export interface PublicSettings {
  siteName: string;
  announcement: string;
  maintenance: boolean;
  defaultLevel: LevelKey;
}

export interface AdminSettings extends PublicSettings {
  maxRooms: number;
}

export type BoardMode = 'reveal' | 'flag' | 'question';
export type BoardActionType = 'reveal' | 'flag' | 'question' | 'chord';

export interface PublicCell {
  open: boolean;
  flag: boolean;
  flagBy?: number;
  flagColor?: FlagColorKey;
  question?: boolean;
  questionBy?: number;
  count?: number;
  mine?: boolean;
}

export interface ReviveNotice {
  by: string;
  used: number;
  max: number;
  remaining: number;
  at: number;
}

export interface PublicGame {
  level: LevelKey;
  name: string;
  width: number;
  height: number;
  mines: number;
  round: number;
  status: 'ready' | 'playing' | 'won' | 'lost';
  startedAt: number | null;
  endedAt: number | null;
  exploded?: number;
  maxRevives: number;
  revivesUsed: number;
  lastRevive?: ReviveNotice;
  opened: number;
  flags: number;
  cells: PublicCell[];
}

export interface MemberSnapshot {
  id: number;
  username: string;
  nickname?: string;
  avatar?: string;
  bio?: string;
  role: string;
  score: number;
  online: boolean;
  flagColor: FlagColorKey;
}

export interface RoomEvent {
  id: string;
  text: string;
  at: number;
}

export interface VoiceParticipant {
  id: string;
  userId: number;
  username: string;
  nickname?: string;
  avatar?: string;
  muted: boolean;
}

export interface RoomSnapshot {
  code: string;
  host: number;
  reviveLimit: number;
  game: PublicGame;
  events: RoomEvent[];
  voice: VoiceParticipant[];
  members: MemberSnapshot[];
}

export interface LeaderboardEntry {
  id: number;
  username: string;
  nickname?: string;
  avatar?: string;
  bio?: string;
  games: number;
  wins: number;
  revealed: number;
  bestTimeMs: number | null;
  rank: number;
  winRate: number;
}

export interface LeaderboardResponse {
  level: string;
  players: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

export interface AdminUserRow {
  id: number;
  username: string;
  nickname?: string;
  avatar?: string;
  bio?: string;
  role: 'admin' | 'player';
  disabled: number;
  created_at: number;
  online: boolean;
  room: string | null;
}

export interface AdminRoomRow {
  code: string;
  host: string;
  hostAvatar?: string;
  level: string;
  status: string;
  members: number;
  round: number;
}

export interface AuditRow {
  id: number;
  actor: string;
  action: string;
  target: string;
  at: number;
}

export interface AdminOverview {
  stats: {
    users: number;
    online: number;
    rooms: number;
    uptime: number;
  };
  settings: AdminSettings;
  users: AdminUserRow[];
  rooms: AdminRoomRow[];
  audit: AuditRow[];
}

export interface ServerProfile {
  name: string;
  url: string;
}

export interface DesktopConfig {
  servers: ServerProfile[];
  activeUrl: string;
  tokens: Record<string, string>;
  theme: 'dark' | 'light';
}

export interface ServerHealth {
  ok: boolean;
  site?: string;
  version?: string;
  latencyMs: number;
  error?: string;
}

export interface LocalServerStatus {
  running: boolean;
  port: number;
  lanAccess: boolean;
  localUrl: string;
  lanUrls?: string[];
  adminPassword: string;
  error?: string;
}

export interface AppInfo {
  version: string;
  goVersion: string;
  platform: string;
  homepage: string;
}

export interface UpdateCheck {
  ok: boolean;
  current?: string;
  latest?: string;
  hasUpdate: boolean;
  url?: string;
  error?: string;
  installable: boolean;
}

export interface UpdateProgress {
  phase: 'download' | 'install';
  received: number;
  total: number;
}

export interface InstallUpdateResult {
  ok: boolean;
  error?: string;
}

export interface UpdateState {
  checking: boolean;
  result?: UpdateCheck;
}

export interface SaveImageResult {
  ok: boolean;
  canceled?: boolean;
  path?: string;
  error?: string;
}
