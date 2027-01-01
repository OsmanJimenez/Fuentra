import { stripUrlUserinfo } from './privacy-policy.ts';
import { decodeXmlEntities, resolveUrl } from './feed-parser.ts';
import type { Feed } from './models.ts';

export interface OpmlOutlineFeed {
  title: string;
  url: string;
  siteUrl: string;
  folder: string;
}

function getAttr(attrs: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = attrs.match(re);
  return m ? decodeXmlEntities(m[1] ?? m[2] ?? '').trim() : '';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function parseOpml(xml: string): OpmlOutlineFeed[] {
  const trimmed = xml.trim();
  if (!trimmed || !/<opml\b/i.test(trimmed)) {
    throw new Error('El archivo no es un documento OPML válido.');
  }
  const results: OpmlOutlineFeed[] = [];
  const seen = new Set<string>();
  const folderStack: string[] = [];

  const tokenRe = /<(\/?)outline\b([^>]*?)(\/?)>/gi;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(trimmed)) !== null) {
    const isClosing = m[1] === '/';
    const attrs = m[2] ?? '';
    const isSelfClosing = m[3] === '/';

    if (isClosing) {
      folderStack.pop();
      continue;
    }

    const xmlUrl = resolveUrl(getAttr(attrs, 'xmlUrl'), '');
    const title = getAttr(attrs, 'title') || getAttr(attrs, 'text') || '';
    const siteUrl = resolveUrl(getAttr(attrs, 'htmlUrl'), '');

    if (xmlUrl) {
      const key = xmlUrl.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        results.push({
          title: title || xmlUrl,
          url: xmlUrl,
          siteUrl,
          folder: folderStack[folderStack.length - 1] || 'General'
        });
      }
      if (!isSelfClosing) {
        folderStack.push(folderStack[folderStack.length - 1] || 'General');
      }
    } else if (!isSelfClosing) {
      folderStack.push(title || 'General');
    }
  }

  return results;
}

export function exportOpml(feeds: readonly Feed[], title = 'Fuentra · Suscripciones'): string {
  const grouped = new Map<string, Feed[]>();
  for (const feed of feeds) {
    const folder = feed.folder.trim() || 'General';
    const list = grouped.get(folder) ?? [];
    list.push(feed);
    grouped.set(folder, list);
  }

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${escapeXml(title)}</title>`,
    `    <dateCreated>${new Date().toUTCString()}</dateCreated>`,
    '  </head>',
    '  <body>'
  ];

  for (const [folder, list] of grouped.entries()) {
    lines.push(`    <outline text="${escapeXml(folder)}" title="${escapeXml(folder)}">`);
    for (const feed of list) {
      const label = feed.customTitle?.trim() || feed.title;
      const htmlAttr = feed.siteUrl ? ` htmlUrl="${escapeXml(stripUrlUserinfo(feed.siteUrl))}"` : '';
      lines.push(
        `      <outline type="rss" text="${escapeXml(label)}" title="${escapeXml(label)}" xmlUrl="${escapeXml(stripUrlUserinfo(feed.url))}"${htmlAttr}/>`
      );
    }
    lines.push('    </outline>');
  }

  lines.push('  </body>', '</opml>');
  return lines.join('\n') + '\n';
}
