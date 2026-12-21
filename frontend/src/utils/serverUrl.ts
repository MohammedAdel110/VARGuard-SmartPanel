import { Capacitor } from '@capacitor/core';

export const SERVER_URL_STORAGE_KEY = 'varguard_server_url';
export const SERVER_URL_CHANGED_EVENT = 'varguard:server-url-changed';

export interface ServerHealthTestResult {
  ok: boolean;
  normalizedUrl: string;
  latencyMs: number;
  brand?: string;
  panelId?: string;
  statusCode?: number;
  error?: string;
}

/**
 * Returns true when running inside the Capacitor native shell (Android/iOS APK),
 * false when running in a standard desktop or mobile web browser.
 */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Normalizes a user-entered backend URL (Cloudflare Tunnel or local LAN IP).
 * Strips whitespace, trailing slashes, and trailing `/api/...` or `/health` paths.
 * Returns empty string if input is blank.
 */
export function normalizeServerUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    const looksLocal =
      /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(candidate) ||
      /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(candidate);
    candidate = `${looksLocal ? 'http' : 'https'}://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    let pathname = parsed.pathname.replace(/\/+$/, '');
    // If user accidentally pasted a full health or API path, strip down to server root
    pathname = pathname.replace(/\/(api\/v1\/health|api\/v1|health|login|mobile|kiosk)$/i, '');
    return `${parsed.origin}${pathname}`;
  } catch {
    return '';
  }
}

/**
 * Reads the persisted custom backend URL from localStorage (`varguard_server_url`).
 */
export function getSavedServerUrl(): string {
  try {
    return normalizeServerUrl(localStorage.getItem(SERVER_URL_STORAGE_KEY));
  } catch {
    return '';
  }
}

/**
 * Persists (or clears) the backend server URL and broadcasts a change event
 * so active WebSocket hooks and native services reconnect immediately.
 */
export function setSavedServerUrl(rawUrl: string | null): string {
  const normalized = normalizeServerUrl(rawUrl);
  try {
    if (normalized) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(SERVER_URL_CHANGED_EVENT, { detail: { serverUrl: normalized } }),
    );
  }
  return normalized;
}

/**
 * Returns the active HTTP base URL for API requests.
 * - Normal browser: defaults to `""` (relative URLs so FastAPI single-port hosting works unchanged),
 *   unless a custom override is explicitly saved.
 * - Capacitor native APK: returns the saved `varguard_server_url` from localStorage.
 */
export function getApiBaseUrl(): string {
  const saved = getSavedServerUrl();
  if (isNativeApp()) {
    return saved;
  }
  return saved;
}

/**
 * Returns true if the Capacitor native app still needs the engineer to configure a Server URL.
 */
export function needsServerConfiguration(): boolean {
  return isNativeApp() && !getSavedServerUrl();
}

/**
 * Resolves a relative API or upload path (`/api/v1/...`, `/uploads/...`, `/health`)
 * against the active backend server base URL.
 */
export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

/**
 * Builds the WebSocket URL (`wss://` or `ws://`) for `/ws/live`.
 * Uses the saved backend URL in Capacitor (or when overridden), otherwise `window.location`.
 * Attaches `?token=<jwt>` when an authenticated JWT is supplied.
 */
export function buildLiveWsUrl(path = '/ws/live', token?: string | null): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const cleanToken = token?.trim() ?? '';
  const pathWithToken = cleanToken
    ? `${cleanPath}${cleanPath.includes('?') ? '&' : '?'}token=${encodeURIComponent(cleanToken)}`
    : cleanPath;
  const base = getApiBaseUrl();

  if (base) {
    try {
      const parsed = new URL(base);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      const basePath = parsed.pathname.replace(/\/+$/, '');
      return `${wsProto}//${parsed.host}${basePath}${pathWithToken}`;
    } catch {
      // fall through to window.location
    }
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${pathWithToken}`;
}

/**
 * Tests reachability of a VARGuard FastAPI backend via `/api/v1/health` (with fallback to `/health`).
 */
export async function testServerConnection(
  candidateUrl: string,
  timeoutMs = 8_000,
): Promise<ServerHealthTestResult> {
  const normalizedUrl = normalizeServerUrl(candidateUrl);
  if (!normalizedUrl) {
    return {
      ok: false,
      normalizedUrl: '',
      latencyMs: 0,
      error: 'Enter a valid http:// or https:// server URL.',
    };
  }

  const endpoints = [`${normalizedUrl}/api/v1/health`, `${normalizedUrl}/health`];
  const startedAt = performance.now();
  let lastError = 'Unable to reach panel backend.';
  let lastStatus: number | undefined;

  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      lastStatus = res.status;

      if (res.status === 404) {
        continue;
      }

      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (!res.ok) {
        lastError = `Server responded with HTTP ${res.status}.`;
        continue;
      }

      const data = (await res.json().catch(() => null)) as
        | { status?: unknown; brand?: unknown; panel_id?: unknown }
        | null;

      if (data && data.status === 'ok') {
        return {
          ok: true,
          normalizedUrl,
          latencyMs,
          brand: typeof data.brand === 'string' ? data.brand : undefined,
          panelId: typeof data.panel_id === 'string' ? data.panel_id : undefined,
          statusCode: res.status,
        };
      }

      return {
        ok: true,
        normalizedUrl,
        latencyMs,
        statusCode: res.status,
      };
    } catch (err) {
      window.clearTimeout(timer);
      if (err instanceof DOMException && err.name === 'AbortError') {
        lastError = 'Connection timed out after 8 seconds.';
        break;
      }
      lastError = 'Network error — verify URL, Wi-Fi/tunnel status, and CORS settings.';
      break;
    }
  }

  return {
    ok: false,
    normalizedUrl,
    latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    statusCode: lastStatus,
    error: lastError,
  };
}
