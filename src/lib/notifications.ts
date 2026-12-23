import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { api } from './data';
import { verseForDate } from './dailyVerse';

const supported = Platform.OS !== 'web';

export function setupNotifications() {
  if (!supported) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  // Tapping a notification opens the screen it is about.
  const open = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === 'string') setTimeout(() => router.push(url as never), 300);
  };
  const last = Notifications.getLastNotificationResponse?.();
  if (last) open(last);
  Notifications.addNotificationResponseReceivedListener(open);
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('default', { name: 'General', importance: Notifications.AndroidImportance.DEFAULT }).catch(() => {});
  }
}

export async function ensurePermission() {
  if (!supported) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

const DAILY_PREFIX = 'daily-verse-';

/**
 * Schedules the next two weeks of daily verse reminders on this device, each with
 * that day's verse. Called whenever the app opens, so the window keeps rolling forward.
 * Works without any server.
 */
export async function scheduleDailyVerseReminders(enabled: boolean, hhmm: string) {
  if (!supported) return false;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((n) => n.identifier.startsWith(DAILY_PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (!enabled) return true;
  if (!(await ensurePermission())) return false;

  const [h, m] = hhmm.split(':').map(Number);
  for (let i = 0; i < 14; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    d.setHours(h, m, 0, 0);
    if (d.getTime() <= Date.now()) continue;
    const v = verseForDate(d);
    if (!v) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `${DAILY_PREFIX}${d.toISOString().slice(0, 10)}`,
      content: { title: `Verse of the Day · ${v.reference}`, body: v.text, data: { url: '/' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: d },
    });
  }
  return true;
}

let registration: Promise<boolean> = Promise.resolve(false);
/** Whether the church's server can send this device notifications (settled once registering has finished). */
export const pushRegistered = () => registration;

/** Registers this device for church push notifications (new messages, reminders, prayer requests for the pastor). */
export function registerForPush() {
  registration = register();
  return registration;
}

async function register() {
  if (!supported || !Device.isDevice) return false;
  const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
  try {
    if (!(await ensurePermission()) || !projectId) return false; // the project ID is set after running `eas init`
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api.registerPushToken(data, Platform.OS);
    return true;
  } catch {
    return false; // Not fatal — the app works without push.
  }
}
