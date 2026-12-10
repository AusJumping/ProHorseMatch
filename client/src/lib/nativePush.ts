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

async function registerDeviceToken(token: string) {
  if (!token || token === lastRegisteredToken) return;
  lastRegisteredToken = token;
  try {
    await apiRequest('POST', '/api/push/register-device', {
      token,
      platform: Capacitor.getPlatform(),
    });
    console.log('Device registered for native push notifications');
  } catch (error) {
    lastRegisteredToken = null; // let the next attempt try again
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
        .catch(() => {});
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

  if (Capacitor.getPlatform() === 'ios') {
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
  } else {
    // Android: Capacitor's push-notifications plugin already talks to
    // Firebase directly, so this token is a usable FCM token as-is.
    PushNotifications.addListener('registration', (token) => {
      registerDeviceToken(token.value);
    });
  }

  PushNotifications.addListener('registrationError', (error) => {
    console.error('Push registration error:', error);
  });

  // When the user taps a notification, send them to the relevant page
  PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    const url = action.notification?.data?.url;
    if (url) {
      window.location.href = url;
    }
  });

  PushNotifications.checkPermissions().then(async (status) => {
    let permission = status.receive;
    if (permission === 'prompt' || permission === 'prompt-with-rationale') {
      const requested = await PushNotifications.requestPermissions();
      permission = requested.receive;
    }
    if (permission !== 'granted') {
      console.log('Push notification permission not granted');
      return;
    }
    await PushNotifications.register();
    if (Capacitor.getPlatform() === 'ios') askIosForToken();
  });
}
