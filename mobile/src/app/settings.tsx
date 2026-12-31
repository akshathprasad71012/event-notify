import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useFeed } from '@/context/FeedContext';
import { triggerWorkflowDispatch } from '@/services/api';
import {
  formatLeadLabel,
  getActiveLeadMinutes,
  sendTestNotification,
} from '@/services/notifications';
import { LEAD_MINUTE_OPTIONS } from '@/types/events';

export default function SettingsScreen() {
  const {
    settings,
    index,
    events,
    scheduledCount,
    syncing,
    updateSettings,
    refreshWidgetOnly,
  } = useFeed();

  const [apiBaseUrlDraft, setApiBaseUrlDraft] = useState<string | null>(null);
  const [githubRepoDraft, setGithubRepoDraft] = useState<string | null>(null);
  const [githubTokenDraft, setGithubTokenDraft] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState(false);

  const apiBaseUrl = apiBaseUrlDraft ?? settings.apiBaseUrl;
  const githubRepo = githubRepoDraft ?? settings.githubRepo;
  const githubToken = githubTokenDraft ?? settings.githubToken;

  const handleSaveUrl = async () => {
    await updateSettings({ apiBaseUrl }, true);
    setApiBaseUrlDraft(null);
  };

  const handleTestNotification = async () => {
    const ok = await sendTestNotification(events[0]);
    if (!ok) {
      Alert.alert(
        'Notifications unavailable',
        'Enable notification permissions on a physical device or dev build to receive alerts.'
      );
    } else {
      Alert.alert('Scheduled', 'Test notification will appear in 2 seconds.');
    }
  };

  const handleDispatchWorkflow = async () => {
    setDispatching(true);
    try {
      await updateSettings({ githubRepo, githubToken }, false);
      await triggerWorkflowDispatch(githubRepo, githubToken);
      Alert.alert(
        'Workflow started',
        'GitHub Actions fetch-events workflow triggered. Sync again in ~30 seconds.'
      );
    } catch (err) {
      Alert.alert('Dispatch failed', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setDispatching(false);
    }
  };

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <ThemedText type="subtitle">Settings</ThemedText>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Static API URL (GitHub Pages)</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Base URL serving index.json (e.g. https://user.github.io/event-notifier/ or
              http://10.0.2.2:8000/ for Android emulator local test).
            </ThemedText>
            <TextInput
              value={apiBaseUrl}
              onChangeText={setApiBaseUrlDraft}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://<user>.github.io/<repo>/"
              placeholderTextColor="#9CA3AF"
              style={styles.input}
            />
            <Pressable onPress={handleSaveUrl} disabled={syncing} style={styles.primaryBtn}>
              {syncing ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <ThemedText type="smallBold" style={styles.btnText}>
                  Save & Sync Now
                </ThemedText>
              )}
            </Pressable>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <View style={styles.switchRow}>
              <View style={styles.flexOne}>
                <ThemedText type="smallBold">Event Notifications</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {`${scheduledCount} reminder(s) currently scheduled`}
                </ThemedText>
              </View>
              <Switch
                value={settings.notificationsEnabled}
                onValueChange={(val) => updateSettings({ notificationsEnabled: val }, false)}
              />
            </View>

            <ThemedText type="smallBold">Remind Before Event (select multiple)</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {`Active: ${getActiveLeadMinutes(settings)
                .map((m) => formatLeadLabel(m))
                .join(', ')} before each event`}
            </ThemedText>
            <View style={styles.chipRow}>
              {LEAD_MINUTE_OPTIONS.map((mins) => {
                const currentList = getActiveLeadMinutes(settings);
                const active = currentList.includes(mins);
                const label = formatLeadLabel(mins);
                const handleToggle = () => {
                  const nextList = active
                    ? currentList.filter((m) => m !== mins)
                    : [...currentList, mins];
                  // Keep at least one reminder selected when toggling off the last one.
                  if (nextList.length === 0) return;
                  nextList.sort((a, b) => b - a);
                  updateSettings({ leadMinutesList: nextList, leadMinutes: nextList[0] }, false);
                };
                return (
                  <Pressable
                    key={mins}
                    onPress={handleToggle}
                    style={[styles.chip, active && styles.chipActive]}>
                    <ThemedText type="small" style={active ? styles.btnText : undefined}>
                      {label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            <Pressable onPress={handleTestNotification} style={styles.secondaryBtn}>
              <ThemedText type="smallBold">Send Test Notification (2s)</ThemedText>
            </Pressable>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <View style={styles.switchRow}>
              <View style={styles.flexOne}>
                <ThemedText type="smallBold">Background Refresh & Widget Sync</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Periodically fetches updates, refreshes alerts, and updates the home-screen
                  widget.
                </ThemedText>
              </View>
              <Switch
                value={settings.backgroundRefreshEnabled}
                onValueChange={(val) => updateSettings({ backgroundRefreshEnabled: val }, false)}
              />
            </View>
            <Pressable
              onPress={() => {
                refreshWidgetOnly();
                Alert.alert('Widget Updated', 'Latest synced events pushed to the home widget.');
              }}
              style={styles.secondaryBtn}>
              <ThemedText type="smallBold">Refresh Home Widget Now</ThemedText>
            </Pressable>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">GitHub Actions Remote Trigger (Optional)</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Trigger fetch.yml manually from the phone using a fine-grained PAT with Actions
              write permission.
            </ThemedText>
            <TextInput
              value={githubRepo}
              onChangeText={setGithubRepoDraft}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="owner/event-notifier"
              placeholderTextColor="#9CA3AF"
              style={styles.input}
            />
            <TextInput
              value={githubToken}
              onChangeText={setGithubTokenDraft}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="github_pat_..."
              placeholderTextColor="#9CA3AF"
              style={styles.input}
            />
            <Pressable
              onPress={handleDispatchWorkflow}
              disabled={dispatching}
              style={styles.secondaryBtn}>
              <ThemedText type="smallBold">
                {dispatching ? 'Triggering...' : 'Run GitHub Fetch Workflow'}
              </ThemedText>
            </Pressable>
          </ThemedView>

          {index ? (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">Source Health (index.json)</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {`Generated: ${index.generated_at}`}
              </ThemedText>
              {Object.entries(index.sources).map(([sid, st]) => (
                <View key={sid} style={styles.sourceRow}>
                  <ThemedText type="small">{sid}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {`${st.status} (${st.count})`}
                  </ThemedText>
                </View>
              ))}
            </ThemedView>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
  },
  safeArea: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  scrollContent: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.three,
  },
  card: {
    padding: Spacing.three,
    borderRadius: 14,
    gap: Spacing.two,
  },
  input: {
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    color: '#F8FAFC',
    backgroundColor: '#1E293B',
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingVertical: Spacing.two + 2,
    alignItems: 'center',
  },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 10,
    paddingVertical: Spacing.two + 2,
    alignItems: 'center',
  },
  btnText: {
    color: '#FFFFFF',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  flexOne: {
    flex: 1,
    gap: 2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#475569',
  },
  chipActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  sourceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
