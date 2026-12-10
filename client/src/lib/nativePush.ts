import { Capacitor, registerPlugin } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { apiRequest } from './queryClient';

// Only used on iOS: bridges Firebase's FCM token out of native code (see
// ios/App/App/FCMTokenPlugin.swift). Android's FCM token comes directly
// from the standard PushNotifications 'registration' event below.
interface FCMTokenPluginPlugin {
  addListener(eventName: 'fcmToken', listenerFunc: (data: { value: string }) => void): Promise<unknown> | void;
  getToken(): Promise<{ value: string }>;
}
const FCMTokenPlugin = registerPlugin<FCMTokenPluginPlugin>('FCMTokenPlugin');

let initialized = false;
let lastRegisteredToken: string | null = null;

// A plain record of how far phone registration got, shown on the notification settings screen so a
// problem can be pinned to one step instead of guessed at. Holds no tokens or personal details.
const debug = {
  started: false,
  permission: 'not checked',
  bridge: 'not checked',
  appleToken: 'waiting',
  pushToken: 'waiting',
  server: 'waiting',
  error: '',
};

export function getNativePushDebug(): string {
  if (!Capacitor.isNativePlatform()) return '';
  if (!debug.started) return 'Phone check: not started (log in first).';
  return `Phone check: permission ${debug.permission}; app bridge ${debug.bridge}; Apple address ${debug.appleToken}; push address ${debug.pushToken}; saved to server ${debug.server}${debug.error ? `; note: ${debug.error}` : ''}.`;
}

function describe(error: unknown): string {
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : JSON.stringify(error);
  return (text || 'unknown').slice(0, 140);
}

async function registerDeviceToken(token: string) {
  if (!token) return;
  debug.pushToken = 'received';
  if (token === lastRegisteredToken) return;
  lastRegisteredToken = token;
  try {
    await apiRequest('POST', '/api/push/register-device', {
      token,
      platform: Capacitor.getPlatform(),
    });
    debug.server = 'yes';
    console.log('Device registered for native push notifications');
  } catch (error) {
    lastRegisteredToken = null; // let the next attempt try again
    debug.server = 'failed';
    debug.error = `server: ${describe(error)}`;
    console.error('Failed to register device token with server:', error);
  }
}

// iOS: ask the app for its Firebase token directly, a few times, because the token can take a
// moment to arrive after the phone registers with Apple. This does not rely on catching a
// one-off event. Older app builds do not have getToken; the calls simply fail quietly there.
function askIosForToken() {
  for (const delay of [1000, 4000, 10000, 25000]) {
    setTimeout(() => {
      if (lastRegisteredToken) return;
      FCMTokenPlugin.getToken()
        .then((data) => registerDeviceToken(data.value))
        .catch((error) => {
          debug.pushToken = 'not received';
          debug.error = `push address: ${describe(error)}`;
        });
    }, delay);
  }
}

// Sets up native (iOS/Android) push notifications when running inside the
// Capacitor app shell. No-ops entirely on the regular website, where the
// existing browser web-push flow (NotificationSettings.tsx) is used instead.
export function initNativePush() {
  if (initialized) return;
  if (!Capacitor.isNativePlatform()) return;
  initialized = true;
  debug.started = true;

  if (Capacitor.getPlatform() === 'ios') {
    debug.bridge = Capacitor.isPluginAvailable('FCMTokenPlugin') ? 'loaded' : 'missing (older app version)';
    // iOS: Capacitor's own 'registration' event gives a raw Apple device
    // token, not something Firebase can send to directly - wait for the
    // real FCM token instead.
    try {
      Promise.resolve(
        FCMTokenPlugin.addListener('fcmToken', (data) => {
          registerDeviceToken(data.value);
        }),
      ).catch(() => {});
    } catch {
      // the plugin is missing in older app builds
    }
    PushNotifications.addListener('registration', () => {
      debug.appleToken = 'received';
    });
  } else {
    debug.bridge = 'not needed';
    // Android: Capacitor's push-notifications plugin already talks to
    // Firebase directly, so this token is a usable FCM token as-is.
    PushNotifications.addListener('registration', (token) => {
      debug.appleToken = 'not needed';
      registerDeviceToken(token.value);
    });
  }

  PushNotifications.addListener('registrationError', (error) => {
    debug.appleToken = 'failed';
    debug.error = `registration: ${describe((error as any)?.error ?? error)}`;
    console.error('Push registration error:', error);
  });

  // When the user taps a notification, send them to the relevant page
  PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    const url = action.notification?.data?.url;
    if (url) {
      window.location.href = url;
    }
  });

  PushNotifications.checkPermissions()
    .then(async (status) => {
      let permission = status.receive;
      if (permission === 'prompt' || permission === 'prompt-with-rationale') {
        const requested = await PushNotifications.requestPermissions();
        permission = requested.receive;
      }
      debug.permission = permission;
      if (permission !== 'granted') {
        console.log('Push notification permission not granted');
        return;
      }
      await PushNotifications.register();
      if (Capacitor.getPlatform() === 'ios') askIosForToken();
    })
    .catch((error) => {
      debug.error = `setup: ${describe(error)}`;
    });
}
