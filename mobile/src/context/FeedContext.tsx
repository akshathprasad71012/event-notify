import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { syncEventsFromApi } from '@/services/api';
import { registerBackgroundSyncAsync } from '@/services/backgroundSync';
import {
  configureNotificationHandler,
  getScheduledNotificationCount,
  syncEventNotifications,
} from '@/services/notifications';
import { loadCachedFeed, loadSettings, saveCachedFeed, saveSettings } from '@/services/storage';
import { updateHomeWidget } from '@/services/widgetSync';
import {
  DEFAULT_SETTINGS,
  type EventItem,
  type IndexData,
  type UserSettings,
} from '@/types/events';

interface FeedContextValue {
  settings: UserSettings;
  index: IndexData | null;
  events: EventItem[];
  lastSyncedAt: string | null;
  scheduledCount: number;
  loading: boolean;
  syncing: boolean;
  error: string | null;
  updateSettings: (patch: Partial<UserSettings>, resync?: boolean) => Promise<void>;
  toggleStar: (eventId: string) => Promise<void>;
  refreshFeed: (overrideSettings?: UserSettings) => Promise<void>;
  refreshWidgetOnly: () => void;
}

const FeedContext = createContext<FeedContextValue | null>(null);

export function FeedProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [index, setIndex] = useState<IndexData | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [scheduledCount, setScheduledCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSync = useCallback(async (activeSettings: UserSettings) => {
    if (!activeSettings.apiBaseUrl.trim()) {
      setError(null);
      return;
    }
    setSyncing(true);
    setError(null);
    try {
      const result = await syncEventsFromApi(activeSettings);
      setIndex(result.index);
      setEvents(result.events);
      setLastSyncedAt(result.syncedAt);
      await saveCachedFeed(result.index, result.events, result.syncedAt);
      const count = await syncEventNotifications(result.events, activeSettings);
      setScheduledCount(count);
      updateHomeWidget(result.events, result.syncedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync events.');
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    configureNotificationHandler();
    let active = true;
    (async () => {
      const [loadedSettings, cached, count] = await Promise.all([
        loadSettings(),
        loadCachedFeed(),
        getScheduledNotificationCount(),
      ]);
      if (!active) return;
      setSettings(loadedSettings);
      setIndex(cached.index);
      setEvents(cached.events);
      setLastSyncedAt(cached.lastSyncedAt);
      setScheduledCount(count);
      setLoading(false);

      await registerBackgroundSyncAsync(loadedSettings.backgroundRefreshEnabled);
      if (loadedSettings.apiBaseUrl.trim()) {
        await runSync(loadedSettings);
      }
    })();
    return () => {
      active = false;
    };
  }, [runSync]);

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>, resync = true) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      await saveSettings(next);

      if (patch.backgroundRefreshEnabled !== undefined) {
        await registerBackgroundSyncAsync(next.backgroundRefreshEnabled);
      }

      if (resync && next.apiBaseUrl.trim()) {
        await runSync(next);
      } else if (
        patch.notificationsEnabled !== undefined ||
        patch.leadMinutes !== undefined ||
        patch.leadMinutesList !== undefined
      ) {
        const count = await syncEventNotifications(events, next);
        setScheduledCount(count);
      }
    },
    [events, runSync, settings]
  );

  const toggleStar = useCallback(
    async (eventId: string) => {
      const current = settings.starredEventIds ?? [];
      const nextStarred = current.includes(eventId)
        ? current.filter((id) => id !== eventId)
        : [...current, eventId];
      await updateSettings({ starredEventIds: nextStarred }, false);
    },
    [settings.starredEventIds, updateSettings]
  );

  const refreshFeed = useCallback(
    async (overrideSettings?: UserSettings) => {
      await runSync(overrideSettings ?? settings);
    },
    [runSync, settings]
  );

  const refreshWidgetOnly = useCallback(() => {
    updateHomeWidget(events, lastSyncedAt);
  }, [events, lastSyncedAt]);

  return (
    <FeedContext.Provider
      value={{
        settings,
        index,
        events,
        lastSyncedAt,
        scheduledCount,
        loading,
        syncing,
        error,
        updateSettings,
        toggleStar,
        refreshFeed,
        refreshWidgetOnly,
      }}>
      {children}
    </FeedContext.Provider>
  );
}

export function useFeed(): FeedContextValue {
  const ctx = useContext(FeedContext);
  if (!ctx) {
    throw new Error('useFeed must be used inside FeedProvider');
  }
  return ctx;
}
