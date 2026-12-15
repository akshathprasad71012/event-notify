import type { EventItem, IndexData, UserSettings } from '@/types/events';

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.endsWith('/') ? withScheme : `${withScheme}/`;
}

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching ${url}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchIndex(apiBaseUrl: string): Promise<IndexData> {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base) {
    throw new Error('Set your GitHub Pages (or local) API base URL in Settings first.');
  }
  return fetchJson<IndexData>(`${base}index.json`);
}

function collectShardPaths(index: IndexData, settings: UserSettings): string[] {
  const paths = new Set<string>();

  for (const catId of settings.selectedCategories) {
    const match = index.categories.find((c) => c.id === catId);
    if (match) paths.add(match.file);
  }
  for (const compId of settings.selectedCompetitions) {
    const match = index.competitions.find((c) => c.id === compId);
    if (match) paths.add(match.file);
  }
  for (const teamId of settings.selectedTeams) {
    const match = index.teams.find((t) => t.id === teamId);
    if (match) paths.add(match.file);
  }

  // If the user has not selected any specific shards yet, use upcoming.json.
  if (paths.size === 0) {
    paths.add(index.files?.upcoming || 'upcoming.json');
  }
  return Array.from(paths);
}

export function mergeAndFilterEvents(
  chunks: EventItem[][],
  minImportance: number,
  nowMs = Date.now()
): EventItem[] {
  const cutoffMs = nowMs - THREE_HOURS_MS;
  const byId = new Map<string, EventItem>();

  for (const list of chunks) {
    for (const ev of list) {
      if (ev.importance < minImportance) continue;
      const startMs = Date.parse(ev.start);
      if (!Number.isNaN(startMs) && startMs < cutoffMs) continue;
      if (!byId.has(ev.id)) {
        byId.set(ev.id, ev);
      }
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.start.localeCompare(b.start));
}

export async function syncEventsFromApi(
  settings: UserSettings
): Promise<{ index: IndexData; events: EventItem[]; syncedAt: string }> {
  const base = normalizeBaseUrl(settings.apiBaseUrl);
  const index = await fetchIndex(base);
  const shardPaths = collectShardPaths(index, settings);
  const chunks = await Promise.all(shardPaths.map((rel) => fetchJson<EventItem[]>(`${base}${rel}`)));
  const events = mergeAndFilterEvents(chunks, settings.minImportance);
  return {
    index,
    events,
    syncedAt: new Date().toISOString(),
  };
}

export async function triggerWorkflowDispatch(
  githubRepo: string,
  githubToken: string,
  workflowFile = 'fetch.yml',
  ref = 'main'
): Promise<void> {
  const repo = githubRepo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  const token = githubToken.trim();
  if (!repo || !repo.includes('/')) {
    throw new Error('Enter GitHub repo as owner/repo.');
  }
  if (!token) {
    throw new Error('Enter a GitHub Personal Access Token (with Actions write scope).');
  }

  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/${workflowFile}/dispatches`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref }),
    }
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub dispatch failed (${res.status}): ${body.slice(0, 160)}`);
  }
}
