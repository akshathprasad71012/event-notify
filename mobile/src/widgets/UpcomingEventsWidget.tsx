import { createWidget } from 'expo-widgets';

import {
  INITIAL_WIDGET_PROPS,
  type UpcomingWidgetProps,
} from './UpcomingEventsWidget.types';

const UpcomingEventsWidgetStub = (_props: UpcomingWidgetProps) => {
  return null as unknown as React.JSX.Element;
};

export default createWidget('UpcomingEventsWidget', UpcomingEventsWidgetStub, INITIAL_WIDGET_PROPS);
