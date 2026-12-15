'use no memo';

import { Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  fillMaxWidth,
  paddingAll,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import {
  INITIAL_WIDGET_PROPS,
  type UpcomingWidgetProps,
} from './UpcomingEventsWidget.types';

const UpcomingEventsWidgetLayout = (
  props: UpcomingWidgetProps,
  environment: WidgetEnvironment
) => {
  'widget';
  const dark = environment?.colorScheme === 'dark';
  const bg = dark ? '#16181D' : '#F8FAFC';
  const cardBg = dark ? '#22262E' : '#FFFFFF';
  const textPrimary = dark ? '#F3F4F6' : '#0F172A';
  const textSecondary = dark ? '#9CA3AF' : '#475569';
  const accent = '#2563EB';
  const visibleEvents = (props.events ?? []).slice(0, 4);

  return (
    <Column
      modifiers={[fillMaxSize(), background(bg), cornerRadius(16), paddingAll(12)]}
      verticalArrangement={{ spacedBy: 6 }}>
      <Row modifiers={[fillMaxWidth()]} verticalAlignment="center">
        <Text
          color={accent}
          style={{ fontSize: 13, fontWeight: 'bold' }}
          maxLines={1}>
          {`Upcoming (${props.totalCount ?? 0})`}
        </Text>
        <Spacer />
        <Text color={textSecondary} style={{ fontSize: 10 }} maxLines={1}>
          {props.updatedAtLabel || ''}
        </Text>
      </Row>

      {visibleEvents.length === 0 ? (
        <Column
          modifiers={[fillMaxSize(), background(cardBg), cornerRadius(10), paddingAll(10)]}
          verticalArrangement="center"
          horizontalAlignment="center">
          <Text color={textSecondary} style={{ fontSize: 12 }}>
            Open Event Notifier to sync feeds
          </Text>
        </Column>
      ) : (
        visibleEvents.map((ev) => (
          <Row
            key={ev.id}
            modifiers={[fillMaxWidth(), background(cardBg), cornerRadius(8), paddingAll(6)]}
            verticalAlignment="center">
            <Column modifiers={[fillMaxWidth()]}>
              <Text
                color={textPrimary}
                style={{ fontSize: 12, fontWeight: ev.importance === 3 ? 'bold' : '500' }}
                maxLines={1}
                overflow="ellipsis">
                {`${ev.importance === 3 ? '\u2605 ' : ''}${ev.title}`}
              </Text>
              <Text color={textSecondary} style={{ fontSize: 10 }} maxLines={1} overflow="ellipsis">
                {`${ev.timeLabel} \u2022 ${ev.competition}`}
              </Text>
            </Column>
          </Row>
        ))
      )}
    </Column>
  );
};

export default createWidget('UpcomingEventsWidget', UpcomingEventsWidgetLayout, INITIAL_WIDGET_PROPS);
