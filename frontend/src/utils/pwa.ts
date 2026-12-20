import { isNativeApp } from './serverUrl';

export type PushSupportState = 'ready' | 'https-required' | 'blocked' | 'unsupported';

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function isPushSupportedContext(): boolean {
  if (isNativeApp()) return false;
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getPushSupportState(): PushSupportState {
  if (typeof window === 'undefined' || isNativeApp()) return 'unsupported';
  if (!window.isSecureContext) return 'https-required';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'denied') return 'blocked';
  return 'ready';
}

export function registerPwaServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (
    typeof window === 'undefined' ||
    isNativeApp() ||
    !window.isSecureContext ||
    !('serviceWorker' in navigator)
  ) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        void reg.update().catch(() => undefined);
        return reg;
      })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupportedContext()) return null;
  const reg = await registerPwaServiceWorker();
  if (!reg) return null;
  try {
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export interface SerializedPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  device_label: string;
}

export async function subscribeBrowserPush(vapidPublicKey: string): Promise<SerializedPushSubscription> {
  if (!isPushSupportedContext()) {
    throw new Error('Web Push requires HTTPS and Service Worker support.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.');
  }

  const reg = await registerPwaServiceWorker();
  if (!reg) {
    throw new Error('Service Worker registration failed.');
  }

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  }

  const json = sub.toJSON();
  const endpoint = json.endpoint ?? sub.endpoint;
  const p256dh = json.keys?.p256dh ?? '';
  const auth = json.keys?.auth ?? '';
  if (!endpoint || !p256dh || !auth) {
    throw new Error('Browser returned an incomplete push subscription.');
  }

  const deviceLabel = `${navigator.platform || 'Mobile'} • VARGuard PWA`.slice(0, 120);
  return { endpoint, p256dh, auth, device_label: deviceLabel };
}

export async function unsubscribeBrowserPush(): Promise<string | null> {
  const sub = await getActivePushSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}
