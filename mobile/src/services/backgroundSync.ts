import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { syncEventsFromApi } from '@/services/api';
import { syncEventNotifications } from '@/services/notifications';
import { loadSettings, saveCachedFeed } from '@/services/storage';
import { updateHomeWidget } from '@/services/widgetSync';

export const BACKGROUND_SYNC_TASK = 'event-notifier-background-sync';

if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(BACKGROUND_SYNC_TASK)) {
  TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
    try {
      const settings = await loadSettings();
      if (!settings.apiBaseUrl.trim()) {
        return BackgroundTask.BackgroundTaskResult.Success;
      }
      const { index, events, syncedAt } = await syncEventsFromApi(settings);
      await saveCachedFeed(index, events, syncedAt);
      await syncEventNotifications(events, settings);
      updateHomeWidget(events, syncedAt);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function registerBackgroundSyncAsync(enabled: boolean): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
    if (!enabled) {
      if (isRegistered) {
        await BackgroundTask.unregisterTaskAsync(BACKGROUND_SYNC_TASK);
      }
      return;
    }
    if (!isRegistered) {
      await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, {
        minimumInterval: 60 * 6, // 6 hours (OS defers based on battery/network)
      });
    }
  } catch {
    // Background task registration can be unsupported in Expo Go / simulator environments.
  }
}
