import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DEFAULT_SETTINGS,
  type CachedFeedState,
  type EventItem,
  type IndexData,
  type UserSettings,
} from '@/types/events';

const SETTINGS_KEY = 'event_notifier:settings:v1';
const INDEX_KEY = 'event_notifier:index:v1';
const EVENTS_KEY = 'event_notifier:events:v1';
const LAST_SYNC_KEY = 'event_notifier:last_sync:v1';

export async function loadSettings(): Promise<UserSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    const merged: UserSettings = { ...DEFAULT_SETTINGS, ...parsed };
    if (!Array.isArray(parsed.leadMinutesList) || parsed.leadMinutesList.length === 0) {
      merged.leadMinutesList =
        typeof parsed.leadMinutes === 'number' && parsed.leadMinutes > 0
          ? [parsed.leadMinutes]
          : DEFAULT_SETTINGS.leadMinutesList;
    } else {
      merged.leadMinutesList = Array.from(
        new Set(parsed.leadMinutesList.filter((n) => typeof n === 'number' && n > 0))
      ).sort((a, b) => b - a);
    }
    if (!Array.isArray(parsed.starredEventIds)) {
      merged.starredEventIds = [];
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function loadCachedFeed(): Promise<CachedFeedState> {
  try {
    const [indexRaw, eventsRaw, lastSyncedAt] = await Promise.all([
      AsyncStorage.getItem(INDEX_KEY),
      AsyncStorage.getItem(EVENTS_KEY),
      AsyncStorage.getItem(LAST_SYNC_KEY),
    ]);
    return {
      index: indexRaw ? (JSON.parse(indexRaw) as IndexData) : null,
      events: eventsRaw ? (JSON.parse(eventsRaw) as EventItem[]) : [],
      lastSyncedAt,
    };
  } catch {
    return { index: null, events: [], lastSyncedAt: null };
  }
}

export async function saveCachedFeed(
  index: IndexData,
  events: EventItem[],
  lastSyncedAt: string
): Promise<void> {
  await Promise.all([
    AsyncStorage.setItem(INDEX_KEY, JSON.stringify(index)),
    AsyncStorage.setItem(EVENTS_KEY, JSON.stringify(events)),
    AsyncStorage.setItem(LAST_SYNC_KEY, lastSyncedAt),
  ]);
}
