import { Platform } from 'react-native';

import { type EventItem } from '@/types/events';
import UpcomingEventsWidget from '@/widgets/UpcomingEventsWidget';
import { type UpcomingWidgetProps, type WidgetEventSummary } from '@/widgets/UpcomingEventsWidget.types';

function formatShortTime(ev: EventItem): string {
  // start_ist is either "YYYY-MM-DD" (all_day) or "YYYY-MM-DD HH:MM"
  if (ev.start_ist && ev.start_ist.length >= 10) {
    return ev.start_ist.slice(5); // "MM-DD" or "MM-DD HH:MM"
  }
  return ev.start.slice(5, 16).replace('T', ' ');
}

export function buildWidgetProps(events: EventItem[], syncedAt: string | null): UpcomingWidgetProps {
  const summaries: WidgetEventSummary[] = events.slice(0, 6).map((ev) => ({
    id: ev.id,
    title: ev.title,
    timeLabel: formatShortTime(ev),
    competition: ev.competition,
    importance: ev.importance,
  }));

  const updatedAtLabel = syncedAt
    ? new Date(syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Not synced';

  return {
    events: summaries,
    totalCount: events.length,
    updatedAtLabel,
  };
}

export function updateHomeWidget(events: EventItem[], syncedAt: string | null): void {
  if (Platform.OS === 'web') return;
  const props = buildWidgetProps(events, syncedAt);
  try {
    UpcomingEventsWidget.updateSnapshot(props);
    if (Platform.OS === 'ios') {
      UpcomingEventsWidget.updateTimeline([{ date: new Date(), props }]);
    }
  } catch {
    // Widget native module is unavailable in Expo Go; works in development/release builds.
  }
}
