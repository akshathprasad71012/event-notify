'use no memo';

import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { bold, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';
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
  const textPrimary = dark ? '#F3F4F6' : '#0F172A';
  const textSecondary = dark ? '#9CA3AF' : '#475569';
  const accent = '#2563EB';
  const visibleEvents = (props.events ?? []).slice(0, environment?.widgetFamily === 'systemSmall' ? 2 : 4);

  return (
    <VStack alignment="leading" spacing={6} modifiers={[padding({ all: 12 })]}>
      <HStack>
        <Text modifiers={[foregroundStyle(accent), bold()]}>
          {`Upcoming (${props.totalCount ?? 0})`}
        </Text>
        <Spacer />
        <Text modifiers={[foregroundStyle(textSecondary)]}>
          {props.updatedAtLabel || ''}
        </Text>
      </HStack>

      {visibleEvents.length === 0 ? (
        <Text modifiers={[foregroundStyle(textSecondary)]}>
          Open Event Notifier to sync feeds
        </Text>
      ) : (
        visibleEvents.map((ev) => (
          <VStack key={ev.id} alignment="leading" spacing={1}>
            <Text modifiers={[foregroundStyle(textPrimary), ...(ev.importance === 3 ? [bold()] : [])]}>
              {`${ev.importance === 3 ? '\u2605 ' : ''}${ev.title}`}
            </Text>
            <Text modifiers={[foregroundStyle(textSecondary)]}>
              {`${ev.timeLabel} \u2022 ${ev.competition}`}
            </Text>
          </VStack>
        ))
      )}
      <Spacer />
    </VStack>
  );
};

export default createWidget('UpcomingEventsWidget', UpcomingEventsWidgetLayout, INITIAL_WIDGET_PROPS);
