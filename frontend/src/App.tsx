import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { Loader2 } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { KioskPage } from './pages/KioskPage';
import { LoginPage } from './pages/LoginPage';
import { MobilePage } from './pages/MobilePage';
import { SimulatorPage } from './pages/SimulatorPage';
import {
  consumePendingNativeRoute,
  initializeNativeShell,
  isAndroidNative,
  requestNativeNotificationPermission,
  startNativeFireMonitor,
  subscribeNativeFireRoute,
} from './utils/nativeFireMonitor';
import {
  getSavedServerUrl,
  isNativeApp,
  SERVER_URL_CHANGED_EVENT,
} from './utils/serverUrl';

function FullscreenLoadingSpinner() {
  const { t } = useLanguage();
  return (
    <div
      className="min-h-[100dvh] w-full flex items-center justify-center vg-dot-grid p-4"
      style={{ backgroundColor: 'var(--vg-canvas)', color: 'var(--vg-text)' }}
    >
      <div className="vg-card rounded-2xl px-6 py-4 flex items-center gap-3 text-xs font-bold">
        <Loader2 className="w-5 h-5 text-[#005EFF] animate-spin" />
        <span>{t.mobile.common.loading}</span>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <FullscreenLoadingSpinner />;
  }

  if (!isAuthenticated) {
    const nextPath = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(nextPath)}`} replace />;
  }

  return <>{children}</>;
}

/**
 * Default landing route:
 * - Standard web browser: `/kiosk` (preserving existing FastAPI single-port hosting unchanged)
 * - Capacitor Android APK: `/mobile` when authenticated, otherwise `/login`
 */
function DefaultEntryRedirect() {
  const { isAuthenticated, isInitializing } = useAuth();

  if (!isNativeApp()) {
    return <Navigate to="/kiosk" replace />;
  }

  if (isInitializing) {
    return <FullscreenLoadingSpinner />;
  }

  return <Navigate to={isAuthenticated ? '/mobile' : '/login'} replace />;
}

/**
 * Manages Capacitor native shell lifecycle:
 * - StatusBar (#0B1120 dark navy, light icons) & SplashScreen smooth hide
 * - Android 13+ POST_NOTIFICATIONS runtime request on startup
 * - Background FireMonitor foreground service sync with Auth + Server URL
 * - Full-screen fire emergency deep-link routing onto `/mobile?tab=safety`
 * - Android hardware back button handling
 */
function NativeAppLifecycle() {
  const { isAuthenticated, isInitializing, token } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverUrl, setServerUrl] = useState<string>(() => getSavedServerUrl());

  // 1. One-time native shell setup + Android 13+ notification permission request
  useEffect(() => {
    if (!isNativeApp()) return;
    void initializeNativeShell();
    if (isAndroidNative()) {
      void requestNativeNotificationPermission();
    }
  }, []);

  // 2. Track saved server URL updates
  useEffect(() => {
    const sync = () => setServerUrl(getSavedServerUrl());
    window.addEventListener(SERVER_URL_CHANGED_EVENT, sync);
    return () => window.removeEventListener(SERVER_URL_CHANGED_EVENT, sync);
  }, []);

  // 3. Sync background FireMonitor foreground service with authentication & Server URL.
  // Never stop an existing monitor during boot initialization or transient offline states;
  // AuthContext.clearSession() handles stopping it on explicit logout or auth revocation.
  useEffect(() => {
    if (!isAndroidNative() || isInitializing) return;
    if (isAuthenticated && token && serverUrl) {
      void startNativeFireMonitor(serverUrl, token);
    }
  }, [isAuthenticated, isInitializing, token, serverUrl]);

  // 4. Listen for full-screen fire alarm launch routes (`/mobile?tab=safety`)
  useEffect(() => {
    if (!isAndroidNative()) return;
    let active = true;

    void consumePendingNativeRoute().then((route) => {
      if (active && route) {
        navigate(route, { replace: true });
      }
    });

    const subPromise = subscribeNativeFireRoute((route) => {
      navigate(route, { replace: true });
    });

    return () => {
      active = false;
      void subPromise.then((handle) => handle?.remove());
    };
  }, [navigate]);

  // 5. Handle Android hardware back button gracefully
  useEffect(() => {
    if (!isAndroidNative()) return;
    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (location.pathname === '/mobile' && location.search) {
        navigate('/mobile', { replace: true });
      } else if (canGoBack && location.pathname !== '/login' && location.pathname !== '/mobile') {
        navigate(-1);
      } else {
        void CapacitorApp.minimizeApp();
      }
    });
    return () => {
      void listenerPromise.then((h) => h.remove());
    };
  }, [location.pathname, location.search, navigate]);

  return null;
}

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <LanguageProvider>
          <AuthProvider>
            <BrowserRouter>
              <NativeAppLifecycle />
              <Routes>
                <Route path="/" element={<DefaultEntryRedirect />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/kiosk" element={<KioskPage />} />
                <Route
                  path="/mobile"
                  element={
                    <RequireAuth>
                      <MobilePage />
                    </RequireAuth>
                  }
                />
                <Route path="/simulator" element={<SimulatorPage />} />
                <Route path="*" element={<DefaultEntryRedirect />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
