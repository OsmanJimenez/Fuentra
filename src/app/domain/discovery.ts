import { normalizeText, resolveUrl } from './feed-parser.ts';
import type { Article, Feed } from './models.ts';

export interface DiscoveredFeed {
  url: string;
  title: string;
  type: 'rss' | 'atom' | 'json';
}

export interface CuratedFeedEntry {
  title: string;
  url: string;
  siteUrl: string;
  folder: string;
  description: string;
  lang: 'es' | 'en';
  format: 'rss' | 'atom' | 'json';
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  createdAt: string;
}

export interface AdvancedQuery {
  include: string[];
  phrases: string[];
  exclude: string[];
  authors: string[];
  tags: string[];
  feeds: string[];
  onlyUnread: boolean;
  onlySaved: boolean;
  hasAudio: boolean;
  maxMinutes?: number;
}

/**
 * Extracts RSS, Atom and JSON Feed <link rel="alternate"> URLs from any website HTML (Feeder auto-discovery).
 */
export function discoverFeedLinksFromHtml(html: string, pageUrl: string): DiscoveredFeed[] {
  const results: DiscoveredFeed[] = [];
  const seen = new Set<string>();
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];

  for (const tag of linkTags) {
    const rel = getAttr(tag, 'rel').toLowerCase();
    if (!rel.split(/\s+/).includes('alternate')) continue;
    const mime = getAttr(tag, 'type').toLowerCase();
    let type: 'rss' | 'atom' | 'json' | null = null;
    if (mime.includes('rss')) type = 'rss';
    else if (mime.includes('atom')) type = 'atom';
    else if (mime.includes('feed+json') || mime.includes('json')) type = 'json';
    if (!type) continue;

    const href = resolveUrl(getAttr(tag, 'href'), pageUrl);
    if (!href || seen.has(href.toLowerCase())) continue;
    seen.add(href.toLowerCase());
    const title = getAttr(tag, 'title') || new URL(href).hostname;
    results.push({ url: href, title, type });
  }
  return results;
}

function getAttr(tag: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = tag.match(re);
  return m ? (m[1] ?? m[2] ?? '').trim() : '';
}

/**
 * Smart platform resolver (GitHub repos, Reddit subreddits, Substack, YouTube channels, Medium)
 * so users can paste friendly URLs or shorthand (e.g. "r/angular", "owner/repo").
 */
export function resolveSmartFeedInput(rawInput: string): { url: string; suggestedTitle?: string; folder?: string } | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  // Reddit shorthand: r/subreddit
  const redditShort = raw.match(/^r\/([a-zA-Z0-9_]{2,40})$/);
  if (redditShort) {
    return {
      url: `https://www.reddit.com/r/${redditShort[1]}/.rss`,
      suggestedTitle: `r/${redditShort[1]}`,
      folder: 'Comunidades'
    };
  }

  // GitHub shorthand: owner/repo
  const ghShort = raw.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/);
  if (ghShort && !raw.includes('.')) {
    return {
      url: `https://github.com/${ghShort[1]}/${ghShort[2]}/releases.atom`,
      suggestedTitle: `${ghShort[1]}/${ghShort[2]} · Releases`,
      folder: 'Código'
    };
  }

  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let u: URL;
  try {
    u = new URL(withProto);
  } catch {
    return null;
  }

  // Reddit URL
  const redditPath = u.pathname.match(/^\/r\/([a-zA-Z0-9_]+)\/?$/);
  if (u.hostname.endsWith('reddit.com') && redditPath) {
    return {
      url: `https://www.reddit.com/r/${redditPath[1]}/.rss`,
      suggestedTitle: `r/${redditPath[1]}`,
      folder: 'Comunidades'
    };
  }

  // GitHub repository URL -> releases.atom
  const ghPath = u.pathname.match(/^\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)\/?$/);
  if (u.hostname === 'github.com' && ghPath) {
    return {
      url: `https://github.com/${ghPath[1]}/${ghPath[2]}/releases.atom`,
      suggestedTitle: `${ghPath[1]}/${ghPath[2]} · Releases`,
      folder: 'Código'
    };
  }

  // YouTube playlist URL -> official Atom feed
  const ytPlaylist = u.searchParams.get('list');
  if ((u.hostname.endsWith('youtube.com') || u.hostname === 'youtu.be') && ytPlaylist && /^[a-zA-Z0-9_-]{8,}$/.test(ytPlaylist)) {
    return {
      url: `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(ytPlaylist)}`,
      suggestedTitle: 'Lista de YouTube',
      folder: 'Video'
    };
  }

  // YouTube channel ID URL -> official Atom feed
  const ytChannel = u.pathname.match(/^\/channel\/(UC[a-zA-Z0-9_-]{10,})/);
  if ((u.hostname.endsWith('youtube.com') || u.hostname === 'youtu.be') && ytChannel) {
    return {
      url: `https://www.youtube.com/feeds/videos.xml?channel_id=${ytChannel[1]}`,
      suggestedTitle: 'Canal de YouTube',
      folder: 'Video'
    };
  }

  // Mastodon profile URL (Social Listening without algorithms!) -> .rss
  const mastoPath = u.pathname.match(/^\/@([a-zA-Z0-9_.-]+)\/?$/);
  if (mastoPath && !u.hostname.endsWith('youtube.com')) {
    return {
      url: `${u.origin}/@${mastoPath[1]}.rss`,
      suggestedTitle: `@${mastoPath[1]}@${u.hostname}`,
      folder: 'Social'
    };
  }

  // Bluesky profile URL -> native RSS
  const bskyPath = u.pathname.match(/^\/profile\/([a-zA-Z0-9_.-]+)\/?$/);
  if (u.hostname === 'bsky.app' && bskyPath) {
    return {
      url: `https://bsky.app/profile/${bskyPath[1]}/rss`,
      suggestedTitle: `@${bskyPath[1]} (Bluesky)`,
      folder: 'Social'
    };
  }

  // Substack root URL -> /feed
  if (u.hostname.endsWith('.substack.com') && (u.pathname === '/' || u.pathname === '')) {
    return {
      url: `${u.origin}/feed`,
      suggestedTitle: u.hostname.replace('.substack.com', ''),
      folder: 'Newsletters'
    };
  }

  return { url: u.href };
}

/**
 * Inoreader-style Topic Monitor: generates a free, public Google News RSS URL for any keyword & language.
 */
export function buildTopicMonitorUrl(topic: string, lang: 'es-419' | 'es-ES' | 'en-US' = 'es-419'): string {
  const clean = topic.trim();
  if (!clean) throw new Error('Escribe un tema o palabra clave para monitorear.');
  const regionMap: Record<'es-419' | 'es-ES' | 'en-US', { hl: string; gl: string; ceid: string }> = {
    'es-419': { hl: 'es-419', gl: 'CO', ceid: 'CO:es-419' },
    'es-ES': { hl: 'es', gl: 'ES', ceid: 'ES:es' },
    'en-US': { hl: 'en-US', gl: 'US', ceid: 'US:en' }
  };
  const r = regionMap[lang];
  return `https://news.google.com/rss/search?q=${encodeURIComponent(clean)}&hl=${r.hl}&gl=${r.gl}&ceid=${r.ceid}`;
}

/**
 * Inoreader-style Advanced Search Query Parser:
 * Supports "exact phrase", -exclude, author:name, tag:name, feed:name, is:unread, is:saved, has:audio, time:<=3
 */
export function parseAdvancedQuery(raw: string): AdvancedQuery {
  const q: AdvancedQuery = {
    include: [],
    phrases: [],
    exclude: [],
    authors: [],
    tags: [],
    feeds: [],
    onlyUnread: false,
    onlySaved: false,
    hasAudio: false
  };
  const trimmed = raw.trim();
  if (!trimmed) return q;

  const tokens = trimmed.match(/-?"[^"]+"|\S+/g) ?? [];
  for (const tok of tokens) {
    if (tok.startsWith('-"') && tok.endsWith('"') && tok.length > 3) {
      q.exclude.push(normalizeText(tok.slice(2, -1)));
      continue;
    }
    if (tok.startsWith('"') && tok.endsWith('"') && tok.length > 2) {
      q.phrases.push(normalizeText(tok.slice(1, -1)));
      continue;
    }
    const lower = normalizeText(tok);
    if (lower.startsWith('author:')) {
      const val = lower.slice(7).trim();
      if (val) q.authors.push(val);
    } else if (lower.startsWith('tag:')) {
      const val = lower.slice(4).trim();
      if (val) q.tags.push(val);
    } else if (lower.startsWith('feed:')) {
      const val = lower.slice(5).trim();
      if (val) q.feeds.push(val);
    } else if (lower === 'is:unread') {
      q.onlyUnread = true;
    } else if (lower === 'is:saved' || lower === 'is:starred') {
      q.onlySaved = true;
    } else if (lower === 'has:audio' || lower === 'has:podcast') {
      q.hasAudio = true;
    } else if (lower.startsWith('max:')) {
      const mins = Number(lower.slice(4));
      if (Number.isFinite(mins) && mins > 0) q.maxMinutes = mins;
    } else if (lower.startsWith('-') && lower.length > 1) {
      q.exclude.push(lower.slice(1));
    } else if (lower) {
      q.include.push(lower);
    }
  }
  return q;
}

export function matchesAdvancedQuery(article: Article, feedTitle: string, parsed: AdvancedQuery): boolean {
  if (parsed.onlyUnread && article.read) return false;
  if (parsed.onlySaved && !article.bookmarked) return false;
  if (parsed.hasAudio && !article.enclosure?.type?.startsWith('audio/')) return false;
  if (parsed.maxMinutes != null && article.readingMinutes > parsed.maxMinutes) return false;

  const normFeed = normalizeText(feedTitle);
  const normAuthor = normalizeText(article.author);
  const normTags = normalizeText([...article.categories, ...article.autoTags].join(' '));
  const fullHay = normalizeText(`${article.title} ${article.author} ${article.summary} ${feedTitle} ${normTags}`);

  for (const f of parsed.feeds) if (!normFeed.includes(f)) return false;
  for (const a of parsed.authors) if (!normAuthor.includes(a)) return false;
  for (const t of parsed.tags) if (!normTags.includes(t)) return false;
  for (const p of parsed.phrases) if (!fullHay.includes(p)) return false;
  for (const term of parsed.include) if (!fullHay.includes(term)) return false;
  for (const ex of parsed.exclude) if (fullHay.includes(ex)) return false;

  return true;
}

function titleTokens(title: string): Set<string> {
  return new Set(
    normalizeText(title)
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

/**
 * Inoreader Pro-style Deduplication: collapses duplicate articles across feeds by canonical link or title similarity.
 */
export function deduplicateArticles(articles: readonly Article[]): { items: Article[]; duplicateCount: number } {
  const kept: Article[] = [];
  const seenLinks = new Set<string>();
  const keptTokens: Set<string>[] = [];
  let duplicateCount = 0;

  for (const art of articles) {
    const cleanLink = art.link ? art.link.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase() : '';
    if (cleanLink && !cleanLink.includes('fuentra.local') && seenLinks.has(cleanLink)) {
      duplicateCount++;
      continue;
    }
    const tokens = titleTokens(art.title);
    let isDup = false;
    if (tokens.size >= 4) {
      for (const prev of keptTokens) {
        if (jaccard(tokens, prev) >= 0.78) {
          isDup = true;
          break;
        }
      }
    }
    if (isDup) {
      duplicateCount++;
      continue;
    }
    if (cleanLink && !cleanLink.includes('fuentra.local')) seenLinks.add(cleanLink);
    keptTokens.push(tokens);
    kept.push(art);
  }
  return { items: kept, duplicateCount };
}

const STOPWORDS = new Set([
  'para', 'como', 'sobre', 'entre', 'desde', 'hasta', 'donde', 'cuando', 'porque', 'pero', 'todo', 'toda',
  'todos', 'estas', 'estos', 'esta', 'este', 'una', 'unos', 'unas', 'con', 'sin', 'por', 'que', 'los', 'las',
  'del', 'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'into', 'more', 'about', 'what', 'how'
]);

/**
 * Extracts local trending topics from recent unread articles (0 external calls).
 */
export function extractTrendingTopics(articles: readonly Article[], limit = 6): { term: string; count: number }[] {
  const freq = new Map<string, number>();
  for (const art of articles) {
    if (art.muted) continue;
    for (const cat of [...art.categories, ...art.autoTags]) {
      const clean = cat.trim();
      if (clean.length >= 2) freq.set(clean, (freq.get(clean) ?? 0) + 2);
    }
    for (const word of normalizeText(art.title).replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)) {
      if (word.length >= 5 && !STOPWORDS.has(word)) {
        freq.set(word, (freq.get(word) ?? 0) + 1);
      }
    }
  }
  return [...freq.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([term, count]) => ({ term, count }));
}

/**
 * Inoreader-style Keyword Highlighter: wraps matching keywords in <mark class="fn-kw">
 * inside text segments only (never breaking HTML tags or attributes).
 */
export function highlightKeywordsInHtml(html: string, keywords: readonly string[]): string {
  const clean = keywords.map((k) => k.trim()).filter((k) => k.length >= 2);
  if (!html || clean.length === 0) return html;
  const escaped = clean
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');

  // Split by HTML tags so we only highlight text nodes
  return html
    .split(/(<[^>]+>)/g)
    .map((part) => (part.startsWith('<') ? part : part.replace(re, '<mark class="fn-kw">$1</mark>')))
    .join('');
}

export function isWithinTimeRange(isoDate: string, range: 'all' | '24h' | '7d' | '30d', nowMs = Date.now()): boolean {
  if (range === 'all') return true;
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return true;
  const diff = nowMs - ts;
  if (range === '24h') return diff <= 24 * 3600_000;
  if (range === '7d') return diff <= 7 * 24 * 3600_000;
  return diff <= 30 * 24 * 3600_000;
}

export const CURATED_DIRECTORY: CuratedFeedEntry[] = [
  // Tecnología y Programación
  { title: 'Hacker News (Frontpage)', url: 'https://hnrss.org/frontpage', siteUrl: 'https://news.ycombinator.com', folder: 'Tecnología', description: 'Noticias y debates de ingeniería, startups y software.', lang: 'en', format: 'rss' },
  { title: 'Lobsters', url: 'https://lobste.rs/rss', siteUrl: 'https://lobste.rs', folder: 'Tecnología', description: 'Comunidad técnica centrada en programación y sistemas.', lang: 'en', format: 'rss' },
  { title: 'Angular Blog', url: 'https://blog.angular.dev/feed', siteUrl: 'https://blog.angular.dev', folder: 'Programación', description: 'Novedades oficiales del equipo de Angular.', lang: 'en', format: 'rss' },
  { title: 'web.dev', url: 'https://web.dev/feed.xml', siteUrl: 'https://web.dev', folder: 'Programación', description: 'Guías modernas de rendimiento, CSS y APIs web.', lang: 'en', format: 'atom' },
  { title: 'Cloudflare Blog', url: 'https://blog.cloudflare.com/rss/', siteUrl: 'https://blog.cloudflare.com', folder: 'Tecnología', description: 'Redes, seguridad, Workers y arquitectura de Internet.', lang: 'en', format: 'rss' },
  { title: 'GitHub Blog', url: 'https://github.blog/feed/', siteUrl: 'https://github.blog', folder: 'Programación', description: 'Ingeniería, open source y herramientas para desarrolladores.', lang: 'en', format: 'rss' },
  { title: 'DEV Community', url: 'https://dev.to/feed', siteUrl: 'https://dev.to', folder: 'Programación', description: 'Artículos prácticos de la comunidad de desarrollo.', lang: 'en', format: 'rss' },
  { title: 'CSS-Tricks', url: 'https://css-tricks.com/feed/', siteUrl: 'https://css-tricks.com', folder: 'Diseño', description: 'Trucos modernos de CSS, layout y accesibilidad.', lang: 'en', format: 'rss' },
  { title: 'Smashing Magazine', url: 'https://www.smashingmagazine.com/feed/', siteUrl: 'https://www.smashingmagazine.com', folder: 'Diseño', description: 'Diseño UX/UI, frontend y arquitectura editorial.', lang: 'en', format: 'rss' },
  // Español & Ciencia
  { title: 'Xataka', url: 'https://www.xataka.com/feedburner.xml', siteUrl: 'https://www.xataka.com', folder: 'Noticias ES', description: 'Actualidad tecnológica y análisis en español.', lang: 'es', format: 'rss' },
  { title: 'Genbeta', url: 'https://www.genbeta.com/feedburner.xml', siteUrl: 'https://www.genbeta.com', folder: 'Noticias ES', description: 'Software, productividad y desarrollo en español.', lang: 'es', format: 'rss' },
  { title: 'Hipertextual', url: 'https://hipertextual.com/feed', siteUrl: 'https://hipertextual.com', folder: 'Noticias ES', description: 'Ciencia, tecnología y cultura digital en español.', lang: 'es', format: 'rss' },
  { title: 'Microsiervos', url: 'https://www.microsiervos.com/index.xml', siteUrl: 'https://www.microsiervos.com', folder: 'Ciencia', description: 'Curiosidades científicas, espacio, tecnología y diseño.', lang: 'es', format: 'rss' },
  { title: 'Agencia SINC', url: 'https://www.agenciasinc.es/rss', siteUrl: 'https://www.agenciasinc.es', folder: 'Ciencia', description: 'Noticias científicas abiertas en español.', lang: 'es', format: 'rss' },
  { title: 'BBC Mundo', url: 'https://feeds.bbci.co.uk/mundo/rss.xml', siteUrl: 'https://www.bbc.com/mundo', folder: 'Noticias ES', description: 'Noticias internacionales en español.', lang: 'es', format: 'rss' },
  { title: 'NASA Breaking News', url: 'https://www.nasa.gov/rss/dyn/breaking_news.rss', siteUrl: 'https://www.nasa.gov', folder: 'Ciencia', description: 'Exploración espacial y misiones científicas.', lang: 'en', format: 'rss' },
  // Seguridad y Open Source
  { title: 'EFF Deeplinks', url: 'https://www.eff.org/rss/updates.xml', siteUrl: 'https://www.eff.org', folder: 'Privacidad', description: 'Derechos digitales, privacidad y web abierta.', lang: 'en', format: 'rss' },
  { title: 'Krebs on Security', url: 'https://krebsonsecurity.com/feed/', siteUrl: 'https://krebsonsecurity.com', folder: 'Seguridad', description: 'Investigación independiente de ciberseguridad.', lang: 'en', format: 'rss' },
  { title: 'It’s FOSS', url: 'https://itsfoss.com/rss/', siteUrl: 'https://itsfoss.com', folder: 'Open Source', description: 'Linux, software libre y privacidad práctica.', lang: 'en', format: 'rss' },
  { title: 'F-Droid News', url: 'https://f-droid.org/feed.xml', siteUrl: 'https://f-droid.org', folder: 'Open Source', description: 'Novedades del ecosistema Android de código abierto.', lang: 'en', format: 'atom' },
  // Podcasts RSS
  { title: 'Syntax FM (Podcast)', url: 'https://feed.syntax.fm/', siteUrl: 'https://syntax.fm', folder: 'Podcasts', description: 'Podcast sobre desarrollo web moderno y TypeScript.', lang: 'en', format: 'rss' },
  { title: 'The Changelog (Podcast)', url: 'https://changelog.com/podcast/feed', siteUrl: 'https://changelog.com', folder: 'Podcasts', description: 'Conversaciones con creadores de software open source.', lang: 'en', format: 'rss' }
];
