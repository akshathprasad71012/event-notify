import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useFeed } from '@/context/FeedContext';
import { type ImportanceLevel } from '@/types/events';

function toggleItem(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export default function SubscriptionsScreen() {
  const { index, settings, syncing, updateSettings } = useFeed();
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const categories = (index?.categories ?? []).filter((c) => !q || c.id.toLowerCase().includes(q));
  const competitions = (index?.competitions ?? []).filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
  );
  const teams = (index?.teams ?? []).filter(
    (t) => !q || t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q)
  );

  const selectedCount =
    settings.selectedCategories.length +
    settings.selectedCompetitions.length +
    settings.selectedTeams.length;

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.headerRow}>
            <View>
              <ThemedText type="subtitle">Subscriptions</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {selectedCount === 0
                  ? 'None selected (showing upcoming.json fallback)'
                  : `${selectedCount} feed filter(s) active${syncing ? ' • syncing...' : ''}`}
              </ThemedText>
            </View>
            {selectedCount > 0 ? (
              <Pressable
                onPress={() =>
                  updateSettings({
                    selectedCategories: [],
                    selectedCompetitions: [],
                    selectedTeams: [],
                  })
                }>
                <ThemedText type="link">Clear</ThemedText>
              </Pressable>
            ) : null}
          </View>

          <ThemedView type="backgroundElement" style={styles.section}>
            <ThemedText type="smallBold">Minimum Importance</ThemedText>
            <View style={styles.chipGrid}>
              {([1, 2, 3] as ImportanceLevel[]).map((level) => {
                const active = settings.minImportance === level;
                const label =
                  level === 1 ? '1+ All' : level === 2 ? '2+ Normal' : '3 Headline only';
                return (
                  <Pressable
                    key={level}
                    onPress={() => updateSettings({ minImportance: level })}
                    style={[styles.chip, active && styles.chipActive]}>
                    <ThemedText type="small" style={active ? styles.chipActiveText : undefined}>
                      {label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </ThemedView>

          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filter categories, competitions, teams..."
            placeholderTextColor="#9CA3AF"
            style={styles.searchInput}
          />

          {!index ? (
            <ThemedView type="backgroundElement" style={styles.section}>
              <ThemedText type="small" themeColor="textSecondary">
                Sync a feed URL in Settings first to load categories, competitions, and teams from
                index.json.
              </ThemedText>
            </ThemedView>
          ) : (
            <>
              <ThemedView type="backgroundElement" style={styles.section}>
                <ThemedText type="smallBold">Categories ({categories.length})</ThemedText>
                <View style={styles.chipGrid}>
                  {categories.map((cat) => {
                    const active = settings.selectedCategories.includes(cat.id);
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() =>
                          updateSettings({
                            selectedCategories: toggleItem(settings.selectedCategories, cat.id),
                          })
                        }
                        style={[styles.chip, active && styles.chipActive]}>
                        <ThemedText type="small" style={active ? styles.chipActiveText : undefined}>
                          {`${cat.id} (${cat.count})`}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </ThemedView>

              <ThemedView type="backgroundElement" style={styles.section}>
                <ThemedText type="smallBold">Competitions ({competitions.length})</ThemedText>
                <View style={styles.chipGrid}>
                  {competitions.map((comp) => {
                    const active = settings.selectedCompetitions.includes(comp.id);
                    return (
                      <Pressable
                        key={comp.id}
                        onPress={() =>
                          updateSettings({
                            selectedCompetitions: toggleItem(settings.selectedCompetitions, comp.id),
                          })
                        }
                        style={[styles.chip, active && styles.chipActive]}>
                        <ThemedText type="small" style={active ? styles.chipActiveText : undefined}>
                          {`${comp.name} (${comp.count})`}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </ThemedView>

              <ThemedView type="backgroundElement" style={styles.section}>
                <ThemedText type="smallBold">Teams ({teams.length})</ThemedText>
                {teams.length === 0 ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    No team shards published yet (enable FOOTBALL_DATA_KEY in GitHub Actions
                    secrets).
                  </ThemedText>
                ) : (
                  <View style={styles.chipGrid}>
                    {teams.map((team) => {
                      const active = settings.selectedTeams.includes(team.id);
                      return (
                        <Pressable
                          key={team.id}
                          onPress={() =>
                            updateSettings({
                              selectedTeams: toggleItem(settings.selectedTeams, team.id),
                            })
                          }
                          style={[styles.chip, active && styles.chipActive]}>
                          <ThemedText
                            type="small"
                            style={active ? styles.chipActiveText : undefined}>
                            {`${team.name} (${team.count})`}
                          </ThemedText>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </ThemedView>
            </>
          )}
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  searchInput: {
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    color: '#F8FAFC',
    backgroundColor: '#1E293B',
  },
  section: {
    padding: Spacing.three,
    borderRadius: 14,
    gap: Spacing.two,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#475569',
  },
  chipActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  chipActiveText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
});
