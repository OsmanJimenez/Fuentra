import { decodeXmlEntities, normalizeText, parseFeed, stripHtml } from './feed-parser.ts';
import type { Article, Feed } from './models.ts';
import { parseOpml } from './opml.ts';

/**
 * Local Extractive Summarizer (100% offline, $0, zero AI API calls).
 * Scores sentences by term frequency + position + length to extract 3-4 key takeaways.
 */
export function summarizeArticleLocally(title: string, html: string, maxBullets = 3): string[] {
  const plain = stripHtml(html);
  if (!plain || plain.length < 140) {
    return plain ? [plain] : [];
  }

  const rawSentences = plain
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40 && s.length <= 320);

  if (rawSentences.length <= maxBullets) return rawSentences;

  const stop = new Set([
    'para', 'como', 'sobre', 'entre', 'desde', 'hasta', 'donde', 'cuando', 'porque', 'pero', 'todo', 'toda',
    'todos', 'estas', 'estos', 'esta', 'este', 'una', 'unos', 'unas', 'con', 'sin', 'por', 'que', 'los', 'las',
    'del', 'mas', 'muy', 'tambien', 'puede', 'pueden', 'the', 'and', 'for', 'with', 'from', 'that', 'this', 'have'
  ]);

  const titleWords = new Set(
    normalizeText(title)
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !stop.has(w))
  );

  const freq = new Map<string, number>();
  for (const s of rawSentences) {
    for (const w of normalizeText(s).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)) {
      if (w.length >= 4 && !stop.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }

  const scored = rawSentences.map((sentence, idx) => {
    const words = normalizeText(sentence).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    let score = 0;
    for (const w of words) {
      score += (freq.get(w) ?? 0);
      if (titleWords.has(w)) score += 3;
    }
    score = score / Math.max(8, words.length);
    if (idx === 0) score *= 1.25;
    if (idx === rawSentences.length - 1) score *= 1.1;
    return { sentence, idx, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxBullets)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.sentence);
}

function escapeXml(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Inoreader Output Feeds: generates a valid RSS 2.0 XML feed from curated local articles.
 */
export function generateOutputRss(title: string, articles: readonly Article[], siteUrl = 'https://store.osmanjimenez.dev/apps/fuentra/'): string {
  const items = articles.slice(0, 100).map((a) => {
    const link = a.link || siteUrl;
    const pub = new Date(a.publishedAt).toUTCString();
    const cats = [...(a.userTags ?? []), ...a.autoTags, ...a.categories]
      .slice(0, 6)
      .map((c) => `      <category>${escapeXml(c)}</category>`)
      .join('\n');
    return [
      '    <item>',
      `      <guid isPermaLink="false">${escapeXml(a.guid || a.id)}</guid>`,
      `      <title>${escapeXml(a.title)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <pubDate>${escapeXml(pub)}</pubDate>`,
      `      <description><![CDATA[${a.summary}]]></description>`,
      cats,
      '    </item>'
    ]
      .filter(Boolean)
      .join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '  <channel>',
    `    <title>${escapeXml(title)}</title>`,
    `    <link>${escapeXml(siteUrl)}</link>`,
    `    <description>Feed generado localmente con Fuentra.</description>`,
    `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    ...items,
    '  </channel>',
    '</rss>'
  ].join('\n') + '\n';
}

/**
 * Inoreader Output Feeds: generates a valid JSON Feed 1.1 document.
 */
export function generateOutputJsonFeed(title: string, articles: readonly Article[]): string {
  return JSON.stringify(
    {
      version: 'https://jsonfeed.org/version/1.1',
      title,
      home_page_url: 'https://store.osmanjimenez.dev/apps/fuentra/',
      items: articles.slice(0, 100).map((a) => ({
        id: a.guid || a.id,
        url: a.link || undefined,
        title: a.title,
        summary: a.summary,
        content_html: a.contentHtml,
        date_published: a.publishedAt,
        authors: a.author ? [{ name: a.author }] : undefined,
        tags: [...(a.userTags ?? []), ...a.autoTags, ...a.categories]
      }))
    },
    null,
    2
  );
}

/**
 * Local Editorial Digest (replaces paid Email Digests with 1-click Markdown/HTML export).
 */
export function generateDigestMarkdown(title: string, articles: readonly Article[], feedMap: ReadonlyMap<string, Feed>): string {
  const lines = [`# ${title}`, `_Generado el ${new Date().toISOString().slice(0, 10)} con Fuentra_`, ''];
  if (!articles.length) {
    lines.push('_Sin artículos en este boletín._');
    return lines.join('\n') + '\n';
  }
  for (const a of articles.slice(0, 40)) {
    const src = feedMap.get(a.feedId)?.customTitle || feedMap.get(a.feedId)?.title || 'Fuente';
    const bullets = summarizeArticleLocally(a.title, a.fullTextHtml || a.contentHtml, 2);
    lines.push(`## ${a.title}`);
    lines.push(`**${src}** · ${a.readingMinutes} min · ${a.publishedAt.slice(0, 10)}${a.link && !a.link.includes('fuentra.local') ? ` · [Original](${a.link})` : ''}`, '');
    if (bullets.length) {
      for (const b of bullets) lines.push(`- ${b}`);
      lines.push('');
    } else if (a.summary) {
      lines.push(a.summary, '');
    }
  }
  return lines.join('\n');
}

export function articleToMarkdown(article: Article, feedTitle: string): string {
  const tags = [...(article.userTags ?? []), ...article.autoTags, ...article.categories];
  const lines = [
    `# ${article.title}`,
    '',
    `- **Fuente:** ${feedTitle}`,
    article.author ? `- **Autor:** ${article.author}` : '',
    `- **Fecha:** ${article.publishedAt.slice(0, 10)}`,
    article.link && !article.link.includes('fuentra.local') ? `- **Enlace:** ${article.link}` : '',
    tags.length ? `- **Etiquetas:** ${tags.map((t) => `#${t}`).join(' ')}` : '',
    '',
    stripHtml(article.fullTextHtml || article.contentHtml)
  ].filter((l) => l !== '');
  return lines.join('\n') + '\n';
}

/**
 * Parses a raw .eml / newsletter text into a clean local article payload.
 */
export function parseNewsletterEml(raw: string): { title: string; author: string; contentHtml: string } {
  const subjectMatch = raw.match(/^Subject:\s*(.+)$/im);
  const fromMatch = raw.match(/^From:\s*(.+)$/im);
  const title = subjectMatch ? decodeXmlEntities(subjectMatch[1].trim()) : 'Newsletter importada';
  const author = fromMatch ? decodeXmlEntities(fromMatch[1].replace(/<[^>]+>/g, '').trim()) : 'Newsletter';
  const htmlIdx = raw.search(/<(!doctype|html|body|div|table|p)\b/i);
  const body = htmlIdx !== -1 ? raw.slice(htmlIdx) : `<p>${raw.replace(/\n\n+/g, '</p><p>')}</p>`;
  return { title, author, contentHtml: body };
}

/**
 * Computes a fast deterministic text fingerprint for Web Page Change Tracking (Web Feeds).
 */
export function textFingerprint(text: string): string {
  const norm = normalizeText(text).replace(/\s+/g, ' ');
  let h = 2166136261;
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + '-' + norm.length;
}

export interface FeedValidationReport {
  valid: boolean;
  format?: 'rss' | 'atom' | 'json';
  title?: string;
  itemCount: number;
  withAudio: number;
  withDates: number;
  warnings: string[];
  error?: string;
}

/**
 * Inoreader RSS Tool: Feed & Podcast Validator.
 */
export function validateFeedDocument(raw: string, url = ''): FeedValidationReport {
  try {
    const parsed = parseFeed(raw, url);
    const warnings: string[] = [];
    if (!parsed.items.length) warnings.push('El feed es válido pero no contiene artículos.');
    const withAudio = parsed.items.filter((i) => i.enclosure?.type?.startsWith('audio/')).length;
    const withDates = parsed.items.filter((i) => Boolean(i.publishedAt)).length;
    const missingLinks = parsed.items.filter((i) => !i.link).length;
    if (missingLinks > 0) warnings.push(`${missingLinks} artículos no incluyen enlace canónico.`);
    if (/<script\b/i.test(raw)) warnings.push('Se detectaron etiquetas <script> (Fuentra las bloquea automáticamente).');
    return {
      valid: true,
      format: parsed.format,
      title: parsed.title,
      itemCount: parsed.items.length,
      withAudio,
      withDates,
      warnings
    };
  } catch (err) {
    return {
      valid: false,
      itemCount: 0,
      withAudio: 0,
      withDates: 0,
      warnings: [],
      error: err instanceof Error ? err.message : 'Documento inválido.'
    };
  }
}

export interface OpmlCheckReport {
  valid: boolean;
  feedCount: number;
  folders: string[];
  error?: string;
}

/**
 * Inoreader RSS Tool: OPML Checker.
 */
export function checkOpmlDocument(raw: string): OpmlCheckReport {
  try {
    const items = parseOpml(raw);
    const folders = [...new Set(items.map((i) => i.folder))];
    return { valid: true, feedCount: items.length, folders };
  } catch (err) {
    return {
      valid: false,
      feedCount: 0,
      folders: [],
      error: err instanceof Error ? err.message : 'OPML inválido.'
    };
  }
}
