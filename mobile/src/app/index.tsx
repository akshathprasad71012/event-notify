import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useFeed } from '@/context/FeedContext';
import { type EventItem, type ImportanceLevel } from '@/types/events';

const IMPORTANCE_LABEL: Record<ImportanceLevel, string> = {
  1: 'Minor',
  2: 'Normal',
  3: 'Headline',
};

export default function EventsScreen() {
  const { settings, events, lastSyncedAt, scheduledCount, loading, syncing, error, refreshFeed } =
    useFeed();
  const [filterImportance, setFilterImportance] = useState<0 | ImportanceLevel>(0);

  const visibleEvents =
    filterImportance === 0
      ? events
      : events.filter((ev) => ev.importance >= filterImportance);

  const renderEvent = ({ item }: { item: EventItem }) => {
    const canOpenUrl = item.url.startsWith('http://') || item.url.startsWith('https://');
    return (
      <Pressable
        onPress={() => {
          if (canOpenUrl) {
            Linking.openURL(item.url).catch(() => {});
          }
        }}>
        <ThemedView type="backgroundElement" style={styles.card}>
          <View style={styles.cardTop}>
            <ThemedText type="smallBold" style={styles.timeText}>
              {item.all_day ? `${item.start_ist} (All day)` : `${item.start_ist} IST`}
            </ThemedText>
            <View style={styles.badgeRow}>
              {item.stale ? (
                <View style={[styles.badge, styles.staleBadge]}>
                  <ThemedText type="small" style={styles.badgeText}>
                    stale
                  </ThemedText>
                </View>
              ) : null}
              <View style={[styles.badge, item.importance === 3 && styles.headlineBadge]}>
                <ThemedText type="small" style={styles.badgeText}>
                  {item.importance === 3 ? `★ ${item.category}` : item.category}
                </ThemedText>
              </View>
            </View>
          </View>

          <ThemedText type="default" style={styles.eventTitle}>
            {item.title}
          </ThemedText>

          <ThemedText type="small" themeColor="textSecondary">
            {item.competition}
            {item.location ? ` • ${item.location}` : ''}
          </ThemedText>

          {item.detail ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
              {item.detail}
            </ThemedText>
          ) : null}
        </ThemedView>
      </Pressable>
    );
  };

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <View>
            <ThemedText type="subtitle">Upcoming Events</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {lastSyncedAt
                ? `Synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • ${scheduledCount} alerts queued`
                : 'No feed synced yet'}
            </ThemedText>
          </View>
          <Pressable
            onPress={() => refreshFeed()}
            disabled={syncing || !settings.apiBaseUrl.trim()}
            style={({ pressed }) => [styles.syncBtn, pressed && styles.pressed]}>
            {syncing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <ThemedText type="smallBold" style={styles.syncBtnText}>
                Sync
              </ThemedText>
            )}
          </Pressable>
        </View>

        <View style={styles.filterRow}>
          {([0, 2, 3] as const).map((level) => {
            const active = filterImportance === level;
            return (
              <Pressable key={level} onPress={() => setFilterImportance(level)}>
                <ThemedView
                  type={active ? 'backgroundSelected' : 'backgroundElement'}
                  style={styles.filterPill}>
                  <ThemedText type="small" themeColor={active ? 'text' : 'textSecondary'}>
                    {level === 0 ? 'All' : `${IMPORTANCE_LABEL[level]}+`}
                  </ThemedText>
                </ThemedView>
              </Pressable>
            );
          })}
        </View>

        {error ? (
          <ThemedView type="backgroundElement" style={styles.errorBox}>
            <ThemedText type="small" style={styles.errorText}>
              {error}
            </ThemedText>
          </ThemedView>
        ) : null}

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" />
          </View>
        ) : !settings.apiBaseUrl.trim() ? (
          <ThemedView type="backgroundElement" style={styles.emptyBox}>
            <ThemedText type="smallBold">Connect your event feed</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.emptyDesc}>
              Set your GitHub Pages URL (or local test server like http://10.0.2.2:8000) in
              Settings to fetch events, schedule alerts, and update the home-screen widget.
            </ThemedText>
            <Pressable onPress={() => router.push('/settings')} style={styles.primaryBtn}>
              <ThemedText type="smallBold" style={styles.syncBtnText}>
                Open Settings
              </ThemedText>
            </Pressable>
          </ThemedView>
        ) : (
          <FlatList
            data={visibleEvents}
            keyExtractor={(item) => item.id}
            renderItem={renderEvent}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl refreshing={syncing} onRefresh={() => refreshFeed()} />
            }
            ListEmptyComponent={
              <ThemedView type="backgroundElement" style={styles.emptyBox}>
                <ThemedText type="smallBold">No matching events</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.emptyDesc}>
                  Pull to refresh or broaden your selected Feeds / minimum importance.
                </ThemedText>
              </ThemedView>
            }
          />
        )}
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
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.two,
  },
  syncBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 10,
    minWidth: 68,
    alignItems: 'center',
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: 10,
    marginTop: Spacing.two,
  },
  syncBtnText: {
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.75,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginBottom: Spacing.three,
  },
  filterPill: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
  },
  listContent: {
    gap: Spacing.two,
    paddingBottom: BottomTabInset + Spacing.four,
  },
  card: {
    padding: Spacing.three,
    borderRadius: 14,
    gap: Spacing.one,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  timeText: {
    color: '#2563EB',
  },
  badgeRow: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  badge: {
    backgroundColor: '#334155',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  headlineBadge: {
    backgroundColor: '#B45309',
  },
  staleBadge: {
    backgroundColor: '#991B1B',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
  },
  eventTitle: {
    fontWeight: '600',
  },
  errorBox: {
    padding: Spacing.three,
    borderRadius: 12,
    marginBottom: Spacing.two,
  },
  errorText: {
    color: '#EF4444',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyBox: {
    padding: Spacing.four,
    borderRadius: 16,
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.three,
  },
  emptyDesc: {
    textAlign: 'center',
  },
});
