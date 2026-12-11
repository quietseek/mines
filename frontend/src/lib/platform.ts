import type {
  AppInfo,
  DesktopConfig,
  InstallUpdateResult,
  LocalServerStatus,
  SaveImageResult,
  ServerHealth,
  UpdateCheck,
  UpdateProgress,
} from './types';

const CONFIG_STORAGE_KEY = 'mines.client.config.v2';

type DesktopServiceModule = typeof import('../../bindings/mines/internal/desktop/configservice');
let desktopServicePromise: Promise<DesktopServiceModule> | null = null;

function getDesktopService(): Promise<DesktopServiceModule> {
  if (!desktopServicePromise) {
    desktopServicePromise = import('../../bindings/mines/internal/desktop/configservice');
  }
  return desktopServicePromise;
}

export function isWailsDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    chrome?: { webview?: unknown };
    webkit?: { messageHandlers?: { external?: unknown } };
  };
  const proto = window.location.protocol;
  const host = window.location.hostname;
  return (
    proto === 'wails:' ||
    host === 'wails.localhost' ||
    Boolean(w.chrome?.webview) ||
    Boolean(w.webkit?.messageHandlers?.external)
  );
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function defaultWebConfig(): DesktopConfig {
  const buildDefault = (import.meta.env.VITE_DEFAULT_SERVER_URL as string | undefined)?.trim() || '';
  const origin = typeof window !== 'undefined' && !isWailsDesktop() ? window.location.origin : '';
  const initialUrl = normalizeServerUrl(buildDefault || origin || 'http://127.0.0.1:3654');
  return {
    servers: [{ name: origin ? '当前服务' : '默认服务', url: initialUrl }],
    activeUrl: initialUrl,
    tokens: {},
    theme: 'dark',
  };
}

export async function loadClientConfig(): Promise<DesktopConfig> {
  if (isWailsDesktop()) {
    try {
      const svc = await getDesktopService();
      const cfg = (await svc.GetConfig()) as unknown as DesktopConfig;
      const buildDefault = (import.meta.env.VITE_DEFAULT_SERVER_URL as string | undefined)?.trim();
      if (buildDefault && cfg.servers.length === 1 && cfg.servers[0].url === 'http://127.0.0.1:3654' && cfg.activeUrl === 'http://127.0.0.1:3654') {
        const norm = normalizeServerUrl(buildDefault);
        cfg.servers = [{ name: '默认服务', url: norm }];
        cfg.activeUrl = norm;
      }
      return {
        servers: cfg.servers?.length ? cfg.servers : defaultWebConfig().servers,
        activeUrl: cfg.activeUrl || cfg.servers?.[0]?.url || defaultWebConfig().activeUrl,
        tokens: cfg.tokens || {},
        theme: cfg.theme === 'light' ? 'light' : 'dark',
      };
    } catch {
      // Fall through to localStorage
    }
  }
  const fallback = defaultWebConfig();
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DesktopConfig>;
    return {
      servers: parsed.servers?.length ? parsed.servers : fallback.servers,
      activeUrl: !isWailsDesktop() ? window.location.origin : (parsed.activeUrl || fallback.activeUrl),
      tokens: parsed.tokens || {},
      theme: parsed.theme === 'light' ? 'light' : 'dark',
    };
  } catch {
    return fallback;
  }
}

export async function saveClientConfig(cfg: DesktopConfig): Promise<void> {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
  if (isWailsDesktop()) {
    try {
      const svc = await getDesktopService();
      await svc.SaveConfig(cfg as never);
    } catch {
      // ignore
    }
  }
}

export async function saveServerToken(serverUrl: string, token: string): Promise<void> {
  const norm = normalizeServerUrl(serverUrl);
  const current = await loadClientConfig();
  const tokens = { ...(current.tokens || {}) };
  if (token) {
    tokens[norm] = token;
  } else {
    delete tokens[norm];
  }
  await saveClientConfig({ ...current, tokens });
  if (isWailsDesktop()) {
    try {
      const svc = await getDesktopService();
      await svc.SaveServerToken(norm, token);
    } catch {
      // ignore
    }
  }
}

export async function checkServerHealth(serverUrl: string): Promise<ServerHealth> {
  const norm = normalizeServerUrl(serverUrl);
  if (!norm) return { ok: false, latencyMs: 0, error: '请输入地址' };
  if (isWailsDesktop()) {
    try {
      const svc = await getDesktopService();
      return (await svc.CheckServerHealth(norm)) as unknown as ServerHealth;
    } catch {
      // fallback to browser fetch
    }
  }
  const start = performance.now();
  try {
    const res = await fetch(`${norm}/api/health`, { cache: 'no-store' });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) return { ok: false, latencyMs, error: `HTTP ${res.status}` };
    const data = (await res.json()) as { ok?: boolean; site?: string; version?: string };
    if (!data.ok) return { ok: false, latencyMs, error: '服务异常' };
    return { ok: true, site: data.site, version: data.version, latencyMs };
  } catch {
    return { ok: false, latencyMs: Math.round(performance.now() - start), error: '无法连接' };
  }
}

export async function toggleAppFullscreen(): Promise<boolean> {
  if (isWailsDesktop()) {
    try {
      const svc = await getDesktopService();
      return Boolean(await svc.ToggleFullscreen());
    } catch {
      // fallback
    }
  }
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return false;
    }
    await document.documentElement.requestFullscreen();
    return true;
  } catch {
    return false;
  }
}

export async function minimizeWindow(): Promise<void> {
  if (!isWailsDesktop()) return;
  try {
    const svc = await getDesktopService();
    await svc.MinimizeWindow();
  } catch {
    // ignore
  }
}

export async function toggleMaximizeWindow(): Promise<void> {
  if (!isWailsDesktop()) return;
  try {
    const svc = await getDesktopService();
    await svc.ToggleMaximizeWindow();
  } catch {
    // ignore
  }
}

export async function closeWindow(): Promise<void> {
  if (!isWailsDesktop()) return;
  try {
    const svc = await getDesktopService();
    await svc.CloseWindow();
  } catch {
    // ignore
  }
}

export async function getLocalServerStatus(): Promise<LocalServerStatus | null> {
  if (!isWailsDesktop()) return null;
  try {
    const svc = await getDesktopService();
    return (await svc.GetLocalServerStatus()) as unknown as LocalServerStatus;
  } catch {
    return null;
  }
}

export async function startLocalServer(port: number, lanAccess: boolean): Promise<LocalServerStatus | null> {
  if (!isWailsDesktop()) return null;
  try {
    const svc = await getDesktopService();
    return (await svc.StartLocalServer(port, lanAccess)) as unknown as LocalServerStatus;
  } catch {
    return null;
  }
}

export async function stopLocalServer(): Promise<LocalServerStatus | null> {
  if (!isWailsDesktop()) return null;
  try {
    const svc = await getDesktopService();
    return (await svc.StopLocalServer()) as unknown as LocalServerStatus;
  } catch {
    return null;
  }
}

export async function getAppInfo(): Promise<AppInfo | null> {
  if (!isWailsDesktop()) return null;
  try {
    const svc = await getDesktopService();
    return (await svc.GetAppInfo()) as unknown as AppInfo;
  } catch {
    return null;
  }
}

export async function checkUpdate(manual = true): Promise<UpdateCheck> {
  if (!isWailsDesktop()) {
    return { ok: false, hasUpdate: false, installable: false, error: '仅桌面端支持应用内检查更新' };
  }
  try {
    const svc = await getDesktopService();
    return (await svc.CheckUpdate(manual)) as unknown as UpdateCheck;
  } catch {
    return { ok: false, hasUpdate: false, installable: false, error: '检查更新失败，请稍后重试' };
  }
}

export async function installUpdate(): Promise<InstallUpdateResult> {
  if (!isWailsDesktop()) {
    return { ok: false, error: '仅桌面端支持自动更新' };
  }
  try {
    const svc = await getDesktopService();
    return (await svc.InstallUpdate()) as unknown as InstallUpdateResult;
  } catch {
    return { ok: false, error: '启动更新失败，请前往下载页手动安装' };
  }
}

export function onUpdateProgress(cb: (progress: UpdateProgress) => void): () => void {
  if (!isWailsDesktop()) return () => {};
  let disposed = false;
  let off: (() => void) | undefined;
  void import('@wailsio/runtime')
    .then(({ Events }) => {
      if (disposed) return;
      off = Events.On('update:progress', (ev: { data?: UpdateProgress }) => {
        if (ev?.data) cb(ev.data);
      });
    })
    .catch(() => {
      // ignore
    });
  return () => {
    disposed = true;
    off?.();
  };
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isWailsDesktop()) {
    try {
      const svc = await getDesktopService();
      await svc.OpenExternalURL(url);
      return;
    } catch {
      // fallback to window.open
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch {
    return false;
  }
}

export function canCopyImage(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  );
}

export async function copyPngImage(blob: Blob): Promise<boolean> {
  if (!canCopyImage()) return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export async function savePngImage(
  filename: string,
  dataUrl: string,
  blob: Blob
): Promise<SaveImageResult> {
  if (isWailsDesktop()) {
    try {
      const svc = await getDesktopService();
      const res = (await svc.SaveImageFile(filename, dataUrl)) as unknown as SaveImageResult;
      if (res && (res.ok || res.canceled || res.error)) {
        return res;
      }
    } catch {
      // fall back to browser download below
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { ok: true };
  } catch {
    return { ok: false, error: '浏览器无法触发下载' };
  }
}
