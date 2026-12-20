import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiError,
  panelApi,
  registerUnauthorizedHandler,
} from '../api/panelApi';
import type { Engineer, UserRole } from '../schemas/mobile';
import { stopNativeFireMonitor } from '../utils/nativeFireMonitor';
import {
  needsServerConfiguration,
  SERVER_URL_CHANGED_EVENT,
} from '../utils/serverUrl';

export const AUTH_TOKEN_STORAGE_KEY = 'varguard.accessToken';
export const HARDWARE_KEY_STORAGE_KEY = 'varguard.hardwareKey';

export function getStoredAuthToken(): string | null {
  try {
    const raw = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    const trimmed = raw?.trim() ?? '';
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  try {
    if (token && token.trim()) {
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token.trim());
    } else {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getStoredHardwareKey(): string | null {
  try {
    const raw = sessionStorage.getItem(HARDWARE_KEY_STORAGE_KEY);
    const trimmed = raw?.trim() ?? '';
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

interface AuthContextValue {
  user: Engineer | null;
  token: string | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  isSuperAdmin: boolean;
  isAdminOrAbove: boolean;
  isEngineer: boolean;
  login: (identifier: string, password: string) => Promise<Engineer>;
  logout: () => void;
  refreshUser: () => Promise<Engineer | null>;
  updateCurrentUser: (next: Engineer) => void;
  // Optional hardware key for /simulator edge ingestion when backend sets HARDWARE_API_KEY
  hardwareKey: string | null;
  isHardwareUnlocked: boolean;
  setHardwareKey: (key: string | null) => void;
  clearHardwareKey: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredAuthToken());
  const [user, setUser] = useState<Engineer | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(() => Boolean(getStoredAuthToken()));
  const [hardwareKey, setHardwareKeyState] = useState<string | null>(() => getStoredHardwareKey());

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearSession = useCallback(() => {
    setStoredAuthToken(null);
    setToken(null);
    setUser(null);
    void stopNativeFireMonitor();
  }, []);

  // Validate persisted JWT on boot via GET /api/v1/auth/me
  useEffect(() => {
    const existing = getStoredAuthToken();
    if (!existing || needsServerConfiguration()) {
      setIsInitializing(false);
      return;
    }

    let cancelled = false;
    setIsInitializing(true);
    void panelApi
      .getMe()
      .then((me) => {
        if (!cancelled && mountedRef.current) {
          setUser(me);
          setToken(existing);
        }
      })
      .catch((err) => {
        if (!cancelled && mountedRef.current) {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            clearSession();
          } else {
            // Keep persisted JWT during transient network/tunnel outages so updating the Server URL recovers the session
            setUser(null);
          }
        }
      })
      .finally(() => {
        if (!cancelled && mountedRef.current) {
          setIsInitializing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  // Re-validate stored JWT automatically when the engineer updates the Server URL
  useEffect(() => {
    const onServerUrlChanged = () => {
      const existing = getStoredAuthToken();
      if (!existing || needsServerConfiguration()) return;
      void panelApi
        .getMe()
        .then((me) => {
          if (mountedRef.current) {
            setUser(me);
            setToken(existing);
          }
        })
        .catch((err) => {
          if (
            mountedRef.current &&
            err instanceof ApiError &&
            (err.status === 401 || err.status === 403)
          ) {
            clearSession();
          }
        });
    };
    window.addEventListener(SERVER_URL_CHANGED_EVENT, onServerUrlChanged);
    return () => window.removeEventListener(SERVER_URL_CHANGED_EVENT, onServerUrlChanged);
  }, [clearSession]);

  // Register global 401 handler -> clear token & redirect to /login if on protected route
  useEffect(() => {
    registerUnauthorizedHandler(() => {
      clearSession();
      if (
        typeof window !== 'undefined' &&
        window.location.pathname.startsWith('/mobile')
      ) {
        const nextUrl = `${window.location.pathname}${window.location.search}`;
        window.location.replace(`/login?next=${encodeURIComponent(nextUrl)}`);
      }
    });
    return () => {
      registerUnauthorizedHandler(null);
    };
  }, [clearSession]);

  const login = useCallback(async (identifier: string, password: string): Promise<Engineer> => {
    const res = await panelApi.login(identifier, password);
    setStoredAuthToken(res.access_token);
    setToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const refreshUser = useCallback(async (): Promise<Engineer | null> => {
    const activeToken = getStoredAuthToken();
    if (!activeToken) {
      clearSession();
      return null;
    }
    try {
      const me = await panelApi.getMe();
      if (mountedRef.current) {
        setUser(me);
        setToken(activeToken);
      }
      return me;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        clearSession();
      }
      return null;
    }
  }, [clearSession]);

  const updateCurrentUser = useCallback((next: Engineer) => {
    setUser(next);
  }, []);

  const setHardwareKey = useCallback((key: string | null) => {
    const clean = key?.trim() ?? '';
    try {
      if (clean) {
        sessionStorage.setItem(HARDWARE_KEY_STORAGE_KEY, clean);
      } else {
        sessionStorage.removeItem(HARDWARE_KEY_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
    setHardwareKeyState(clean || null);
  }, []);

  const clearHardwareKey = useCallback(() => {
    setHardwareKey(null);
  }, [setHardwareKey]);

  const role: UserRole | null = user?.role ?? null;
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const isAdminOrAbove = role === 'SUPER_ADMIN' || role === 'ADMIN';
  const isEngineer = role === 'ENGINEER';

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      role,
      isAuthenticated: Boolean(user && token),
      isInitializing,
      isSuperAdmin,
      isAdminOrAbove,
      isEngineer,
      login,
      logout,
      refreshUser,
      updateCurrentUser,
      hardwareKey,
      isHardwareUnlocked: Boolean(hardwareKey),
      setHardwareKey,
      clearHardwareKey,
    }),
    [
      user,
      token,
      role,
      isInitializing,
      isSuperAdmin,
      isAdminOrAbove,
      isEngineer,
      login,
      logout,
      refreshUser,
      updateCurrentUser,
      hardwareKey,
      setHardwareKey,
      clearHardwareKey,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
