export type ImportanceLevel = 1 | 2 | 3;

export interface EventItem {
  id: string;
  title: string;
  start: string;
  start_ist: string;
  all_day: boolean;
  category: string;
  competition: string;
  competition_id: string;
  home: string;
  away: string;
  teams: string[];
  importance: ImportanceLevel;
  source: string;
  detail: string;
  location: string;
  url: string;
  stale?: boolean;
}

export interface SourceStatus {
  status: 'ok' | 'skipped' | 'error' | 'disabled' | string;
  count: number;
  note?: string;
}

export interface CategoryMeta {
  id: string;
  count: number;
  file: string;
}

export interface CompetitionMeta {
  id: string;
  name: string;
  category: string;
  count: number;
  max_importance: ImportanceLevel;
  file: string;
}

export interface TeamMeta {
  id: string;
  name: string;
  count: number;
  competitions: string[];
  file: string;
}

export interface IndexData {
  generated_at: string;
  window_days: number;
  timezone_display: string;
  files: {
    all: string;
    upcoming: string;
  };
  sources: Record<string, SourceStatus>;
  categories: CategoryMeta[];
  competitions: CompetitionMeta[];
  teams: TeamMeta[];
}

export interface UserSettings {
  apiBaseUrl: string;
  selectedCategories: string[];
  selectedCompetitions: string[];
  selectedTeams: string[];
  minImportance: ImportanceLevel;
  notificationsEnabled: boolean;
  leadMinutes: number;
  leadMinutesList: number[];
  starredEventIds: string[];
  backgroundRefreshEnabled: boolean;
  githubRepo: string;
  githubToken: string;
}

export const LEAD_MINUTE_OPTIONS = [5, 10, 15, 30, 60, 180, 1440] as const;

export interface CachedFeedState {
  index: IndexData | null;
  events: EventItem[];
  lastSyncedAt: string | null;
}

export const DEFAULT_SETTINGS: UserSettings = {
  apiBaseUrl: 'https://akshathprasad71012.github.io/event-notify/',
  selectedCategories: [],
  selectedCompetitions: [],
  selectedTeams: [],
  minImportance: 1,
  notificationsEnabled: true,
  leadMinutes: 30,
  leadMinutesList: [30],
  starredEventIds: [],
  backgroundRefreshEnabled: true,
  githubRepo: 'akshathprasad71012/event-notify',
  githubToken: '',
};
