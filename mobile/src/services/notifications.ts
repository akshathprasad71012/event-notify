import * as Notifications from 'expo-notifications';
import { AndroidImportance, SchedulableTriggerInputTypes } from 'expo-notifications';
import { Platform } from 'react-native';

import { type EventItem, type UserSettings } from '@/types/events';

const CHANNEL_ID = 'upcoming-events';
const MAX_SCHEDULED_NOTIFICATIONS = 60;

export function formatLeadLabel(mins: number): string {
  if (mins >= 1440 && mins % 1440 === 0) {
    const d = mins / 1440;
    return d === 1 ? '1 day' : `${d} days`;
  }
  if (mins >= 60 && mins % 60 === 0) {
    return `${mins / 60}h`;
  }
  return `${mins}m`;
}

export function getActiveLeadMinutes(settings: UserSettings): number[] {
  const list =
    Array.isArray(settings.leadMinutesList) && settings.leadMinutesList.length > 0
      ? settings.leadMinutesList
      : settings.leadMinutes > 0
        ? [settings.leadMinutes]
        : [30];
  return Array.from(new Set(list.filter((n) => n > 0))).sort((a, b) => b - a);
}

let handlerConfigured = false;

export function configureNotificationHandler(): void {
  if (handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  configureNotificationHandler();

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Upcoming Events',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  if (existing.status === 'granted') return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.status === 'granted';
}

export function computeTriggerDate(event: EventItem, leadMinutes: number, nowMs = Date.now()): Date | null {
  const startMs = Date.parse(event.start);
  if (Number.isNaN(startMs)) return null;

  // All-day events have midnight IST in start; remind at 09:00 local on event day or leadMinutes before.
  const targetMs = event.all_day
    ? (() => {
        const d = new Date(startMs);
        d.setHours(9, 0, 0, 0);
        return d.getTime();
      })()
    : startMs - leadMinutes * 60_000;

  // If the reminder window already passed but the event hasn't started yet (and isn't all-day), skip immediate spam.
  if (targetMs <= nowMs + 5_000) return null;
  return new Date(targetMs);
}

export async function syncEventNotifications(
  events: EventItem[],
  settings: UserSettings
): Promise<number> {
  if (Platform.OS === 'web') return 0;
  configureNotificationHandler();

  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!settings.notificationsEnabled) return 0;

  const granted = await ensureNotificationPermissions();
  if (!granted) return 0;

  const leadTimes = getActiveLeadMinutes(settings);
  const candidates: { event: EventItem; lead: number; triggerDate: Date }[] = [];
  const nowMs = Date.now();

  for (const event of events) {
    if (event.all_day) {
      const triggerDate = computeTriggerDate(event, leadTimes[0], nowMs);
      if (triggerDate) {
        candidates.push({ event, lead: 0, triggerDate });
      }
      continue;
    }
    for (const lead of leadTimes) {
      const triggerDate = computeTriggerDate(event, lead, nowMs);
      if (triggerDate) {
        candidates.push({ event, lead, triggerDate });
      }
    }
  }

  candidates.sort((a, b) => a.triggerDate.getTime() - b.triggerDate.getTime());

  let scheduled = 0;
  for (const { event, lead, triggerDate } of candidates) {
    if (scheduled >= MAX_SCHEDULED_NOTIFICATIONS) break;

    const leadLabel = lead > 0 ? `In ${formatLeadLabel(lead)} • ` : '';
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `${event.competition}: ${event.title}`,
        body: event.all_day
          ? `Today (${event.category})`
          : `${leadLabel}Starts at ${event.start_ist} IST${event.location ? ` • ${event.location}` : ''}`,
        data: { eventId: event.id, url: event.url, leadMinutes: lead },
      },
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
        ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
      },
    });
    scheduled += 1;
  }

  return scheduled;
}

export async function getScheduledNotificationCount(): Promise<number> {
  if (Platform.OS === 'web') return 0;
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.length;
}

export async function sendTestNotification(sampleEvent?: EventItem): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const granted = await ensureNotificationPermissions();
  if (!granted) return false;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: sampleEvent ? `${sampleEvent.competition}: ${sampleEvent.title}` : 'Event Notifier Test',
      body: sampleEvent
        ? `Upcoming at ${sampleEvent.start_ist} IST`
        : 'Local notifications are configured and working.',
    },
    trigger: {
      type: SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
    },
  });
  return true;
}
