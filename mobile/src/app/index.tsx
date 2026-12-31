import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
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

type DatePreset = 'all' | 'today' | 'tomorrow' | 'week';

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMonthNames(ymd: string): string {
  const m = Number(ymd.slice(5, 7));
  if (!m || m < 1 || m > 12) return '';
  const names = [
    'january jan',
    'february feb',
    'march mar',
    'april apr',
    'may',
    'june jun',
    'july jul',
    'august aug',
    'september sep sept',
    'october oct',
    'november nov',
    'december dec',
  ];
  return names[m - 1];
}

function matchesSearch(ev: EventItem, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const datePart = ev.start_ist.slice(0, 10);
  const monthText = getMonthNames(datePart);
  const haystack = [
    ev.title,
    ev.category,
    ev.competition,
    ev.detail,
    ev.location,
    ev.home,
    ev.away,
    ev.source,
    ev.start_ist,
    monthText,
  ]
    .join(' ')
    .toLowerCase();
  // Support multi-word queries like "chess jan" or "div 3"
  return q.split(/\s+/).every((term) => haystack.includes(term));
}

function matchesDateFilter(ev: EventItem, preset: DatePreset, customDate: string): boolean {
  const evDate = ev.start_ist.slice(0, 10);
  const trimmed = customDate.trim();
  if (trimmed) {
    return evDate.includes(trimmed);
  }
  if (preset === 'all') return true;
  const now = new Date();
  const today = formatLocalYmd(now);
  if (preset === 'today') return evDate === today;
  const tom = new Date(now);
  tom.setDate(now.getDate() + 1);
  if (preset === 'tomorrow') return evDate === formatLocalYmd(tom);
  if (preset === 'week') {
    const weekEnd = new Date(now);
    weekEnd.setDate(now.getDate() + 7);
    return evDate >= today && evDate <= formatLocalYmd(weekEnd);
  }
  return true;
}

export default function EventsScreen() {
  const {
    settings,
    events,
    lastSyncedAt,
    scheduledCount,
    loading,
    syncing,
    error,
    refreshFeed,
    toggleStar,
  } = useFeed();
  const [filterImportance, setFilterImportance] = useState<0 | ImportanceLevel>(0);
  const [starredOnly, setStarredOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateQuery, setDateQuery] = useState('');

  const starredSet = useMemo(() => new Set(settings.starredEventIds ?? []), [settings.starredEventIds]);

  const starredCount = useMemo(
    () => events.reduce((acc, ev) => acc + (starredSet.has(ev.id) ? 1 : 0), 0),
    [events, starredSet]
  );

  const visibleEvents = useMemo(
    () =>
      events.filter((ev) => {
        if (starredOnly && !starredSet.has(ev.id)) return false;
        if (filterImportance !== 0 && ev.importance < filterImportance) return false;
        if (!matchesDateFilter(ev, datePreset, dateQuery)) return false;
        if (!matchesSearch(ev, searchQuery)) return false;
        return true;
      }),
    [events, starredOnly, starredSet, filterImportance, datePreset, dateQuery, searchQuery]
  );

  const hasActiveFilters =
    starredOnly ||
    filterImportance !== 0 ||
    datePreset !== 'all' ||
    dateQuery.trim().length > 0 ||
    searchQuery.trim().length > 0;

  const clearFilters = () => {
    setStarredOnly(false);
    setFilterImportance(0);
    setDatePreset('all');
    setDateQuery('');
    setSearchQuery('');
  };

  const renderEvent = ({ item }: { item: EventItem }) => {
    const canOpenUrl = item.url.startsWith('http://') || item.url.startsWith('https://');
    const isStarred = starredSet.has(item.id);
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
                  {item.category}
                </ThemedText>
              </View>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  toggleStar(item.id);
                }}
                hitSlop={10}
                style={[styles.starBtn, isStarred && styles.starBtnActive]}
                accessibilityLabel={isStarred ? 'Unstar event' : 'Star event'}>
                <ThemedText type="smallBold" style={isStarred ? styles.starActiveText : styles.starText}>
                  {isStarred ? '★' : '☆'}
                </ThemedText>
              </Pressable>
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
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={3}>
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

        <View style={styles.searchRow}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search name, tag (football, chess, codeforces)..."
            placeholderTextColor="#9CA3AF"
            style={[styles.searchInput, styles.searchMain]}
            clearButtonMode="while-editing"
          />
          <TextInput
            value={dateQuery}
            onChangeText={(txt) => {
              setDateQuery(txt);
              if (txt.trim()) setDatePreset('all');
            }}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#9CA3AF"
            style={[styles.searchInput, styles.searchDate]}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
          style={styles.filterScroll}>
          <Pressable onPress={() => setStarredOnly((prev) => !prev)}>
            <ThemedView
              type={starredOnly ? 'backgroundSelected' : 'backgroundElement'}
              style={[styles.filterPill, starredOnly && styles.starredPill]}>
              <ThemedText type="small" style={starredOnly ? styles.starredPillText : undefined}>
                {`★ Starred${starredCount > 0 ? ` (${starredCount})` : ''}`}
              </ThemedText>
            </ThemedView>
          </Pressable>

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

          {(['today', 'tomorrow', 'week'] as const).map((preset) => {
            const active = !dateQuery.trim() && datePreset === preset;
            const label =
              preset === 'today' ? 'Today' : preset === 'tomorrow' ? 'Tomorrow' : '7 days';
            return (
              <Pressable
                key={preset}
                onPress={() => {
                  setDateQuery('');
                  setDatePreset(active ? 'all' : preset);
                }}>
                <ThemedView
                  type={active ? 'backgroundSelected' : 'backgroundElement'}
                  style={[styles.filterPill, active && styles.datePillActive]}>
                  <ThemedText type="small" style={active ? styles.datePillText : undefined}>
                    {label}
                  </ThemedText>
                </ThemedView>
              </Pressable>
            );
          })}

          {hasActiveFilters ? (
            <Pressable onPress={clearFilters}>
              <ThemedView type="backgroundElement" style={styles.filterPill}>
                <ThemedText type="small" style={styles.clearText}>
                  Reset
                </ThemedText>
              </ThemedView>
            </Pressable>
          ) : null}
        </ScrollView>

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
                  {starredOnly
                    ? 'Tap the star (☆) on any event to save it here.'
                    : 'Pull to refresh or clear your search/date filters.'}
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
  searchRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginBottom: Spacing.two,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 10,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.one + 3,
    color: '#F8FAFC',
    backgroundColor: '#1E293B',
    fontSize: 13,
  },
  searchMain: {
    flex: 1,
  },
  searchDate: {
    width: 112,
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
  filterScroll: {
    flexGrow: 0,
    marginBottom: Spacing.two,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'center',
    paddingVertical: 2,
  },
  filterPill: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
  },
  starredPill: {
    backgroundColor: '#B45309',
  },
  starredPillText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  datePillActive: {
    backgroundColor: '#2563EB',
  },
  datePillText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  clearText: {
    color: '#EF4444',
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
    alignItems: 'center',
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
  starBtn: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: '#1E293B',
  },
  starBtnActive: {
    backgroundColor: '#B45309',
  },
  starText: {
    color: '#CBD5E1',
    fontSize: 14,
  },
  starActiveText: {
    color: '#FDE047',
    fontSize: 14,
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
