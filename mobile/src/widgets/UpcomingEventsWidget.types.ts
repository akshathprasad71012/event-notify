export interface WidgetEventSummary {
  id: string;
  title: string;
  timeLabel: string;
  competition: string;
  importance: 1 | 2 | 3;
}

export interface UpcomingWidgetProps {
  events: WidgetEventSummary[];
  totalCount: number;
  updatedAtLabel: string;
}

export const INITIAL_WIDGET_PROPS: UpcomingWidgetProps = {
  events: [],
  totalCount: 0,
  updatedAtLabel: 'Not synced yet',
};
