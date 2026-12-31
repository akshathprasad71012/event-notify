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

function splitChessTourName(name: string): { base: string; section: string } {
  const text = name.replace(/\s+/g, ' ').trim();
  const pipeIdx = text.indexOf('|');
  if (pipeIdx > 0) {
    return {
      base: text.slice(0, pipeIdx).trim(),
      section: text.slice(pipeIdx + 1).trim(),
    };
  }
  const m = text.match(
    /^(.*?)\s*[-–—]\s*(Open|Women'?s?|Masters|Challengers|Futures|Section\s+[A-Z0-9]+|Group\s+[A-Z0-9]+)\s*$/i
  );
  if (m && m[1].trim()) {
    return { base: m[1].trim(), section: m[2].trim() };
  }
  return { base: text, section: '' };
}

function summarizeRoundLabels(names: string[]): string {
  const unique = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  if (unique.length <= 1) return unique[0] ?? '';
  const nums: number[] = [];
  const others: string[] = [];
  for (const n of unique) {
    const m = n.match(/^(?:Round|Rd\.?)\s*(\d+)$/i);
    if (m) nums.push(Number(m[1]));
    else others.push(n);
  }
  const parts: string[] = [];
  if (nums.length > 0) {
    const sorted = Array.from(new Set(nums)).sort((a, b) => a - b);
    const ranges: string[] = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
        start = sorted[i];
        prev = sorted[i];
      }
    }
    ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
    parts.push(`${sorted.length === 1 ? 'Round' : 'Rounds'} ${ranges.join(', ')}`);
  }
  parts.push(...others.slice(0, 3));
  if (others.length > 3) parts.push(`+${others.length - 3} more`);
  return parts.join(', ');
}

function collapseChessEvents(events: EventItem[]): EventItem[] {
  const out: EventItem[] = [];
  const groups = new Map<string, EventItem[]>();

  for (const ev of events) {
    if (ev.category !== 'chess' && ev.source !== 'chess') {
      out.push(ev);
      continue;
    }
    // Already collapsed by fetch.py (no round suffix in title)
    const { base } = splitChessTourName(ev.competition || ev.title);
    const key = base.toLowerCase();
    const bucket = groups.get(key);
    if (bucket) bucket.push(ev);
    else groups.set(key, [ev]);
  }

  for (const items of groups.values()) {
    if (items.length === 1) {
      out.push(items[0]);
      continue;
    }
    items.sort((a, b) => a.start.localeCompare(b.start));
    const first = items[0];
    const last = items[items.length - 1];
    const base = splitChessTourName(first.competition || first.title).base;
    const sections = Array.from(
      new Set(items.map((it) => splitChessTourName(it.competition || it.title).section).filter(Boolean))
    );
    const roundNames = items.map((it) => {
      const idx = it.title.lastIndexOf(' - ');
      return idx >= 0 ? it.title.slice(idx + 3).trim() : '';
    });
    const roundSummary = summarizeRoundLabels(roundNames);
    const startDate = first.start_ist.slice(0, 10);
    const endDate = last.start_ist.slice(0, 10);
    const span = startDate === endDate ? startDate : `${startDate} to ${endDate}`;
    const detailParts = [
      sections.length > 0 ? `Sections: ${sections.join(', ')}` : '',
      roundSummary,
      span,
      first.detail,
    ].filter(Boolean);
    const maxImp = items.reduce((m, it) => (it.importance > m ? it.importance : m), first.importance);
    out.push({
      ...first,
      title: base,
      competition: base,
      importance: maxImp,
      detail: detailParts.join(' • '),
    });
  }

  return out;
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

  return collapseChessEvents(Array.from(byId.values())).sort((a, b) =>
    a.start.localeCompare(b.start)
  );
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
