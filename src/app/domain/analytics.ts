import { DEFAULT_SETTINGS, type Article, type BackupPayload, type Feed, type FeedRule, type FeedSettings, type ReadLogEntry, type ReadingNote, type SavedSearch } from './models.ts';

export interface FeedHygieneItem {
  feedId: string;
  title: string;
  total: number;
  read: number;
  readRate: number; // 0..100
}

export interface ReadingAnalytics {
  totalArticles: number;
  unreadCount: number;
  savedCount: number;
  queuedCount: number;
  queuedMinutes: number;
  readLast7Days: number;
  minutesLast7Days: number;
  streakDays: number;
  topSources: { feedId: string; title: string; count: number }[];
  noisiestFeeds: FeedHygieneItem[];
}

export function toLocalDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDay(dayKey: string, delta: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return toLocalDayKey(dt);
}

export function computeReadingAnalytics(
  feeds: readonly Feed[],
  articles: readonly Article[],
  readLog: readonly ReadLogEntry[],
  today = toLocalDayKey()
): ReadingAnalytics {
  const visible = articles.filter((a) => !a.muted);
  const feedTitle = new Map(feeds.map((f) => [f.id, f.customTitle?.trim() || f.title]));

  const last7 = new Set<string>();
  for (let i = 0; i < 7; i++) last7.add(shiftDay(today, -i));

  let readLast7Days = 0;
  let minutesLast7Days = 0;
  const readDays = new Set<string>();
  const readByFeed = new Map<string, number>();

  for (const entry of readLog) {
    readDays.add(entry.day);
    if (last7.has(entry.day)) {
      readLast7Days++;
      minutesLast7Days += Math.max(1, entry.minutes || 1);
    }
    readByFeed.set(entry.feedId, (readByFeed.get(entry.feedId) ?? 0) + 1);
  }

  let streakDays = 0;
  let cursor = readDays.has(today) ? today : shiftDay(today, -1);
  while (readDays.has(cursor)) {
    streakDays++;
    cursor = shiftDay(cursor, -1);
  }

  const topSources = [...readByFeed.entries()]
    .map(([feedId, count]) => ({ feedId, title: feedTitle.get(feedId) ?? 'Fuente', count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const byFeedTotals = new Map<string, { total: number; read: number }>();
  for (const a of visible) {
    const cur = byFeedTotals.get(a.feedId) ?? { total: 0, read: 0 };
    cur.total++;
    if (a.read) cur.read++;
    byFeedTotals.set(a.feedId, cur);
  }

  const noisiestFeeds: FeedHygieneItem[] = [...byFeedTotals.entries()]
    .filter(([, v]) => v.total >= 2)
    .map(([feedId, v]) => ({
      feedId,
      title: feedTitle.get(feedId) ?? 'Fuente',
      total: v.total,
      read: v.read,
      readRate: Math.round((v.read / v.total) * 100)
    }))
    .sort((a, b) => a.readRate - b.readRate || b.total - a.total)
    .slice(0, 5);

  const queued = visible.filter((a) => a.queued);

  return {
    totalArticles: visible.length,
    unreadCount: visible.filter((a) => !a.read).length,
    savedCount: visible.filter((a) => a.bookmarked).length,
    queuedCount: queued.length,
    queuedMinutes: queued.reduce((acc, a) => acc + Math.max(1, a.readingMinutes), 0),
    readLast7Days,
    minutesLast7Days,
    streakDays,
    topSources,
    noisiestFeeds
  };
}

export function exportNotesToMarkdown(notes: readonly ReadingNote[]): string {
  const lines = ['# Cuaderno de lectura — Fuentra', ''];
  if (!notes.length) {
    lines.push('_Sin notas guardadas todavía._');
    return lines.join('\n') + '\n';
  }
  const sorted = [...notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const note of sorted) {
    lines.push(`## ${note.articleTitle}`);
    lines.push(`*${note.feedTitle} · ${note.createdAt.slice(0, 10)}*`, '');
    if (note.quote.trim()) {
      lines.push(`> ${note.quote.trim().replace(/\n/g, '\n> ')}`, '');
    }
    if (note.comment.trim()) {
      lines.push(note.comment.trim(), '');
    }
    lines.push('---', '');
  }
  return lines.join('\n');
}

export function parseBackup(raw: string): BackupPayload {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('El respaldo no es un archivo JSON válido.');
  }
  if (!data || typeof data !== 'object') throw new Error('Estructura de respaldo inválida.');
  const obj = data as Record<string, unknown>;
  if (obj['app'] !== 'fuentra' || obj['schemaVersion'] !== 1) {
    throw new Error('Versión o firma de respaldo incompatible con Fuentra.');
  }
  if (!Array.isArray(obj['feeds']) || !Array.isArray(obj['articles'])) {
    throw new Error('El respaldo no incluye listas válidas de fuentes y artículos.');
  }
  const feeds = obj['feeds'] as Feed[];
  const articles = obj['articles'] as Article[];
  const rules = Array.isArray(obj['rules']) ? (obj['rules'] as FeedRule[]) : [];
  const notes = Array.isArray(obj['notes']) ? (obj['notes'] as ReadingNote[]) : [];
  const readLog = Array.isArray(obj['readLog']) ? (obj['readLog'] as ReadLogEntry[]) : [];
  const savedSearches = Array.isArray(obj['savedSearches']) ? (obj['savedSearches'] as SavedSearch[]) : [];
  const rawSettings = (obj['settings'] && typeof obj['settings'] === 'object' ? obj['settings'] : {}) as Partial<FeedSettings>;

  return {
    schemaVersion: 1,
    app: 'fuentra',
    exportedAt: typeof obj['exportedAt'] === 'string' ? obj['exportedAt'] : new Date().toISOString(),
    feeds,
    articles,
    rules,
    notes,
    readLog,
    savedSearches,
    settings: { ...DEFAULT_SETTINGS, ...rawSettings, id: 'main' }
  };
}
