import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { getStoredAuthToken } from '../context/AuthContext';
import { isNativeApp } from './serverUrl';

export interface FireMonitorStatus {
  running: boolean;
  notificationsGranted: boolean;
  canUseFullScreenIntent: boolean;
  sdkInt: number;
  pendingRoute?: string | null;
}

export interface FireRouteEvent {
  route: string;
}

interface FireMonitorPlugin {
  start(options: { serverUrl: string; token?: string | null }): Promise<{ running: boolean }>;
  stop(): Promise<{ running: boolean }>;
  silenceAlarm(): Promise<{ silenced: boolean }>;
  getStatus(): Promise<FireMonitorStatus>;
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  openFullScreenIntentSettings(): Promise<void>;
  consumePendingRoute(): Promise<{ route: string | null }>;
  addListener(
    eventName: 'fireRoute',
    listenerFunc: (event: FireRouteEvent) => void,
  ): Promise<PluginListenerHandle>;
}

const FireMonitorNative = registerPlugin<FireMonitorPlugin>('FireMonitor');

export function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/**
 * Configures native StatusBar (#0B1120 dark navy, light icons) and hides SplashScreen smoothly.
 */
export async function initializeNativeShell(): Promise<void> {
  if (!isNativeApp()) return;

  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
  } catch {
    // ignore on unsupported platforms
  }

  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#0B1120' });
  } catch {
    // ignore
  }

  try {
    await SplashScreen.hide({ fadeOutDuration: 250 });
  } catch {
    // ignore
  }
}

export async function startNativeFireMonitor(
  serverUrl: string,
  token?: string | null,
): Promise<boolean> {
  if (!isAndroidNative() || !serverUrl) return false;
  try {
    const resolvedToken = (token ?? getStoredAuthToken())?.trim() || null;
    const res = await FireMonitorNative.start({ serverUrl, token: resolvedToken });
    return Boolean(res?.running);
  } catch (err) {
    console.warn('[VARGuard] FireMonitor.start failed:', err);
    return false;
  }
}

export async function stopNativeFireMonitor(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await FireMonitorNative.stop();
  } catch (err) {
    console.warn('[VARGuard] FireMonitor.stop failed:', err);
  }
}

export async function silenceNativeFireAlarm(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await FireMonitorNative.silenceAlarm();
  } catch (err) {
    console.warn('[VARGuard] FireMonitor.silenceAlarm failed:', err);
  }
}

export async function getNativeFireMonitorStatus(): Promise<FireMonitorStatus | null> {
  if (!isAndroidNative()) return null;
  try {
    return await FireMonitorNative.getStatus();
  } catch {
    return null;
  }
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (!isAndroidNative()) return true;
  try {
    const res = await FireMonitorNative.requestNotificationPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function openNativeFullScreenAlarmSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await FireMonitorNative.openFullScreenIntentSettings();
  } catch (err) {
    console.warn('[VARGuard] Failed to open full-screen alarm settings:', err);
  }
}

export async function consumePendingNativeRoute(): Promise<string | null> {
  if (!isAndroidNative()) return null;
  try {
    const res = await FireMonitorNative.consumePendingRoute();
    return typeof res?.route === 'string' && res.route.startsWith('/') ? res.route : null;
  } catch {
    return null;
  }
}

export async function subscribeNativeFireRoute(
  callback: (route: string) => void,
): Promise<PluginListenerHandle | null> {
  if (!isAndroidNative()) return null;
  try {
    return await FireMonitorNative.addListener('fireRoute', (event) => {
      if (event?.route && event.route.startsWith('/')) {
        callback(event.route);
      }
    });
  } catch {
    return null;
  }
}
