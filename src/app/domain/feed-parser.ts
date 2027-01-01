import type { Enclosure, ParsedFeed, ParsedFeedItem } from './models';

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function decodeXmlEntities(input: string): string {
  if (!input) return '';
  // Exactly one entity pass. XML numeric entities cannot be unpaired surrogates
  // or exceed Unicode scalar bounds; malformed values become replacement text.
  const named: Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g,(_,entity:string)=>{
    if(entity[0]!=='#')return named[entity];
    const code=entity[1]==='x'?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);
    return Number.isInteger(code)&&code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):'\uFFFD';
  });
}
// CDATA carries literal characters (including HTML entity spellings). Decode
// XML text segments once, but copy adjacent CDATA segments verbatim (split ]] >).
function decodeXmlText(raw:string):string {
  let out='',start=0;
  for(const m of raw.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)){
    const i=m.index??0;out+=decodeXmlEntities(raw.slice(start,i))+m[1];start=i+m[0].length;
  }
  return out+decodeXmlEntities(raw.slice(start));
}
// Keep UTF-16 positions unchanged while excluding CDATA/comment contents from
// structural XML regexes. Literal closing tags in code examples cannot end items.
function xmlStructure(raw:string):string {
 return raw.replace(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g,m=>' '.repeat(m.length));
}
export function stripHtml(html: string): string {
  if (!html) return '';
  return decodeXmlEntities(
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateReadingMinutes(textOrHtml: string): number {
  const plain = stripHtml(textOrHtml);
  const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
  return Math.max(1, Math.round(words / 210));
}

export function resolveUrl(raw: string | undefined, baseUrl: string): string {
  const candidate = (raw ?? '').trim();
  if (!candidate) return '';
  if (/^(javascript|vbscript|data):/i.test(candidate)) return '';
  try {
    const resolved = baseUrl ? new URL(candidate, baseUrl) : new URL(candidate);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.href;
    }
    return '';
  } catch {
    return /^https?:\/\//i.test(candidate) ? candidate : '';
  }
}

// Only tokenize actual opening tags, respecting quoted > and < characters.
// Text in code blocks (including "style = ..." and "onmessage = ...") is not
// an attribute and must never be modified by a global attribute regex.
function htmlAttributes(raw:string):Map<string,string|null>{
  const attrs=new Map<string,string|null>();
  const re=/\s+([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gy;
  let i=0;
  while(i<raw.length){
    if(/^\s*\/?\s*$/.test(raw.slice(i)))break;
    re.lastIndex=i;const m=re.exec(raw);if(!m)break; // malformed suffix: drop, not reinterpret
    i=re.lastIndex;const name=m[1].toLowerCase();
    if(!/^[a-z][a-z0-9:_-]*$/.test(name)||attrs.has(name))continue;
    const value=m[2]??m[3]??m[4]??null;attrs.set(name,value===null?null:decodeXmlEntities(value));
  }
  return attrs;
}
export function sanitizeHtml(html:string,baseUrl=''):string {
  if(!html)return '';
  let out=html.replace(/<!--[\s\S]*?-->/g,'')
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|noscript|svg|math)\b(?:"[^"]*"|'[^']*'|[^"'<>])*?>[\s\S]*?<\/\1\s*>/gi,'');
  // Drop active elements, retain editorial markup and text, rebuild attributes
  // only on matched tags. Angular applies its independent HTML sanitizer at render.
  const blocked=new Set(['script','style','iframe','object','embed','form','input','button','textarea','select','noscript','svg','math','meta','link','base']);
  out=out.replace(/<([a-z][a-z0-9:-]*)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^"'<>])*)>/gi,(_full,rawName:string,rawAttrs:string)=>{
    const name=rawName.toLowerCase();if(blocked.has(name))return '';
    const attrs=htmlAttributes(rawAttrs);
    const value=(n:string)=>attrs.get(n)??'';
    if(name==='a'){
      const url=resolveUrl(value('href'),baseUrl);if(!url)return '<span>';
      return '<a href="'+escapeAttr(url)+'" target="_blank" rel="noopener noreferrer">';
    }
    if(name==='img'){
      const w=value('width').trim(),h=value('height').trim();
      // Only an actual 1×1 pixel is removed; 1200/1440px editorial covers are not.
      if(/^0*1(?:\.0+)?(?:px)?$/i.test(w)&&/^0*1(?:\.0+)?(?:px)?$/i.test(h))return '';
      const src=resolveUrl(value('src'),baseUrl);if(!src)return '';
      const dim=(n:string,v:string)=>/^\d{1,5}(?:px)?$/i.test(v)?' '+n+'="'+escapeAttr(v.replace(/px$/i,''))+'"':'';
      return '<img src="'+escapeAttr(src)+'" alt="'+escapeAttr(value('alt'))+'" loading="lazy" referrerpolicy="no-referrer"'+dim('width',w)+dim('height',h)+'>';
    }
    // Avoid interpreting attribute-like text inside quoted values. Unknown
    // attributes are still subject to Angular's HTML safe-list at display.
    const safe=[...attrs].filter(([n])=>!n.startsWith('on')&&!['style','srcdoc','srcset','formaction','ping','action'].includes(n));
    return '<'+name+safe.map(([n,v])=>v===null?' '+n:' '+n+'="'+escapeAttr(v)+'"').join('')+'>';
  });
  return out.trim();
}

export function extractReadableHtml(fullPageHtml: string, baseUrl = ''): string {
  if (!fullPageHtml) return '';
  let body = fullPageHtml;
  const bodyMatch = fullPageHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) body = bodyMatch[1];

  // Remove obvious boilerplate containers
  body = body
    .replace(/<(header|footer|nav|aside|script|style|noscript|form|iframe|svg)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const articleMatch = body.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch && stripHtml(articleMatch[1]).length > 180) {
    return sanitizeHtml(articleMatch[1], baseUrl);
  }
  const mainMatch = body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch && stripHtml(mainMatch[1]).length > 180) {
    return sanitizeHtml(mainMatch[1], baseUrl);
  }

  // Fallback: collect meaningful paragraphs and headings
  const blocks = body.match(/<(p|h2|h3|h4|blockquote|pre|ul|ol|figure)\b[^>]*>[\s\S]*?<\/\1>/gi) ?? [];
  const filtered = blocks.filter((b) => stripHtml(b).length > 25);
  return sanitizeHtml(filtered.length ? filtered.join('\n') : body, baseUrl);
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function parseDateIso(raw: string | undefined, fallbackIso: string): string {
  if (!raw) return fallbackIso;
  const cleaned = decodeXmlEntities(raw).trim();
  if (!cleaned) return fallbackIso;
  const ts = Date.parse(cleaned);
  return Number.isFinite(ts) ? new Date(ts).toISOString() : fallbackIso;
}

function getTagContent(xml: string, tagNames: string[]): string {
  const structural=xmlStructure(xml);
  for (const tag of tagNames) {
    const escaped = tag.replace(/:/g, '\\:');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'id');
    const m = re.exec(structural);
    const span=m?.indices?.[1];
    if(span)return decodeXmlText(xml.slice(span[0],span[1])).trim();
  }
  return '';
}

function getAllTagContents(xml: string, tagName: string): string[] {
  const escaped = tagName.replace(/:/g, '\\:');
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'gid');
  const results:string[]=[];
  for(const m of xmlStructure(xml).matchAll(re)){
    const span=m.indices?.[1];if(span){const value=decodeXmlText(xml.slice(span[0],span[1])).trim();if(value)results.push(value);}
  }
  return results;
}

function getAttr(tag: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = tag.match(re);
  return m ? decodeXmlEntities(m[1] ?? m[2] ?? '').trim() : '';
}

function extractFirstImage(html: string, baseUrl: string): string | undefined {
  const m = html.match(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  if (!m) return undefined;
  const url = resolveUrl(decodeXmlEntities(m[1] ?? m[2] ?? ''), baseUrl);
  return url || undefined;
}

function stableGuid(parts: string[]): string {
  const raw = parts.filter(Boolean).join('|');
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'g-' + (h >>> 0).toString(36);
}

export function parseFeed(rawInput: string, sourceUrl = ''): ParsedFeed {
  if(rawInput.length>32*1024*1024)throw new Error('La fuente supera el límite de 32 millones de caracteres; reduce la respuesta o divide el archivo antes de importarlo.');
  const text = rawInput.trim();
  if (!text) throw new Error('El contenido de la fuente está vacío.');

  // JSON Feed 1.0 / 1.1
  if (text.startsWith('{')) {
    return parseJsonFeed(text, sourceUrl);
  }

  // Atom 1.0
  if (/<feed\b[^>]*>/i.test(text) && /<entry\b/i.test(text)) {
    return parseAtomFeed(text, sourceUrl);
  }

  // RSS 2.0 / RDF 1.0
  if (/<(rss|rdf:RDF|channel)\b/i.test(text) || /<item\b/i.test(text)) {
    return parseRssFeed(text, sourceUrl);
  }

  throw new Error('Formato no reconocido. Admite RSS 2.0, Atom 1.0 y JSON Feed 1.1.');
}

function parseJsonFeed(raw: string, sourceUrl: string): ParsedFeed {
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error('JSON Feed inválido.');
  }
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc['items'])) {
    throw new Error('El JSON no contiene una lista válida de artículos (items).');
  }
  const now = new Date().toISOString();
  const title = typeof doc['title'] === 'string' && doc['title'].trim() ? doc['title'].trim() : 'Fuente JSON';
  const siteUrl = resolveUrl(typeof doc['home_page_url'] === 'string' ? doc['home_page_url'] : sourceUrl, sourceUrl);
  const description = typeof doc['description'] === 'string' ? doc['description'].trim() : '';

  const items: ParsedFeedItem[] = [];
  for (const rawItem of doc['items'] as Record<string, unknown>[]) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const link = resolveUrl(
      typeof rawItem['url'] === 'string' ? rawItem['url'] : typeof rawItem['external_url'] === 'string' ? rawItem['external_url'] : '',
      siteUrl || sourceUrl
    );
    const itemTitle =
      typeof rawItem['title'] === 'string' && rawItem['title'].trim()
        ? rawItem['title'].trim()
        : stripHtml(typeof rawItem['content_text'] === 'string' ? rawItem['content_text'] : '').slice(0, 80) || 'Sin título';
    const rawHtml =
      typeof rawItem['content_html'] === 'string'
        ? rawItem['content_html']
        : typeof rawItem['content_text'] === 'string'
          ? `<p>${escapeAttr(rawItem['content_text']).replace(/\n\n+/g, '</p><p>')}</p>`
          : '';
    const contentHtml = sanitizeHtml(rawHtml, link || siteUrl);
    const summary =
      typeof rawItem['summary'] === 'string' && rawItem['summary'].trim()
        ? rawItem['summary'].trim()
        : stripHtml(contentHtml).slice(0, 260);

    let author = '';
    if (Array.isArray(rawItem['authors']) && rawItem['authors'].length > 0) {
      const first = rawItem['authors'][0] as Record<string, unknown>;
      if (typeof first?.['name'] === 'string') author = first['name'].trim();
    } else if (rawItem['author'] && typeof (rawItem['author'] as Record<string, unknown>)['name'] === 'string') {
      author = ((rawItem['author'] as Record<string, unknown>)['name'] as string).trim();
    }

    let enclosure: Enclosure | undefined;
    if (Array.isArray(rawItem['attachments']) && rawItem['attachments'].length > 0) {
      const att = rawItem['attachments'][0] as Record<string, unknown>;
      const attUrl = resolveUrl(typeof att['url'] === 'string' ? att['url'] : '', link || siteUrl);
      if (attUrl) {
        enclosure = {
          url: attUrl,
          type: typeof att['mime_type'] === 'string' ? att['mime_type'] : 'application/octet-stream',
          length: typeof att['size_in_bytes'] === 'number' ? att['size_in_bytes'] : undefined,
          title: typeof att['title'] === 'string' ? att['title'] : undefined
        };
      }
    }

    const imageUrl =
      resolveUrl(typeof rawItem['image'] === 'string' ? rawItem['image'] : typeof rawItem['banner_image'] === 'string' ? rawItem['banner_image'] : '', link || siteUrl) ||
      extractFirstImage(contentHtml, link || siteUrl);

    const categories = Array.isArray(rawItem['tags'])
      ? (rawItem['tags'].filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.trim()))
      : [];

    const publishedAt = parseDateIso(
      typeof rawItem['date_published'] === 'string'
        ? rawItem['date_published']
        : typeof rawItem['date_modified'] === 'string'
          ? rawItem['date_modified']
          : undefined,
      now
    );

    const guid =
      typeof rawItem['id'] === 'string' && rawItem['id'].trim()
        ? rawItem['id'].trim()
        : stableGuid([sourceUrl, link, itemTitle, publishedAt]);

    items.push({
      guid,
      title: itemTitle,
      link,
      author,
      summary,
      contentHtml: contentHtml || `<p>${escapeAttr(summary)}</p>`,
      imageUrl: imageUrl || undefined,
      enclosure,
      categories,
      publishedAt
    });
  }

  return { format: 'json', title, siteUrl, description, items };
}

function parseRssFeed(xml: string, sourceUrl: string): ParsedFeed {
  const now = new Date().toISOString();
  const structure=xmlStructure(xml);
  const first=structure.search(/<item\b/i);const headerPart=first<0?xml:xml.slice(0,first);
  const title = stripHtml(getTagContent(headerPart, ['title'])) || 'Fuente RSS';
  const siteUrl = resolveUrl(getTagContent(headerPart, ['link']), sourceUrl) || sourceUrl;
  const description = stripHtml(getTagContent(headerPart, ['description', 'subtitle']));

  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gid;
  const items: ParsedFeedItem[] = [];
  let m: RegExpExecArray | null;
  while ((m = itemRegex.exec(structure)) !== null) {
    const span=m.indices?.[1];if(!span)continue;const block=xml.slice(span[0],span[1]);const blockStruct=xmlStructure(block);
    const itemTitle = stripHtml(getTagContent(block, ['title'])) || 'Sin título';
    const link = resolveUrl(getTagContent(block, ['link']), siteUrl || sourceUrl);
    const rawContent = getTagContent(block, ['content:encoded', 'description', 'summary']);
    const rawDesc = getTagContent(block, ['description', 'summary']);
    const contentHtml = sanitizeHtml(rawContent || rawDesc, link || siteUrl);
    const summary = stripHtml(rawDesc || rawContent).slice(0, 260);
    const author = stripHtml(getTagContent(block, ['dc:creator', 'author', 'itunes:author']));
    const publishedAt = parseDateIso(getTagContent(block, ['pubDate', 'dc:date', 'published', 'updated']), now);

    // Enclosure / media
    let enclosure: Enclosure | undefined;
    const encMatch = blockStruct.match(/<enclosure\b([^>]*)\/?>/i);
    if (encMatch) {
      const url = resolveUrl(getAttr(encMatch[1], 'url'), link || siteUrl);
      const type = getAttr(encMatch[1], 'type') || 'application/octet-stream';
      const len = Number(getAttr(encMatch[1], 'length'));
      if (url) enclosure = { url, type, length: Number.isFinite(len) && len > 0 ? len : undefined };
    }

    let imageUrl: string | undefined;
    const mediaThumb = blockStruct.match(/<media:(?:thumbnail|content)\b([^>]*)\/?>/i);
    if (mediaThumb) {
      const mUrl = resolveUrl(getAttr(mediaThumb[1], 'url'), link || siteUrl);
      const mType = getAttr(mediaThumb[1], 'type');
      if (mUrl && (!mType || mType.startsWith('image/'))) imageUrl = mUrl;
    }
    if (!imageUrl) {
      const itunesImg = blockStruct.match(/<itunes:image\b([^>]*)\/?>/i);
      if (itunesImg) {
        const iUrl = resolveUrl(getAttr(itunesImg[1], 'href'), link || siteUrl);
        if (iUrl) imageUrl = iUrl;
      }
    }
    if (!imageUrl && enclosure?.type.startsWith('image/')) {
      imageUrl = enclosure.url;
    }
    if (!imageUrl) {
      imageUrl = extractFirstImage(contentHtml, link || siteUrl);
    }

    const categories = getAllTagContents(block, 'category')
      .map((c) => stripHtml(c))
      .filter(Boolean);

    const rawGuid = getTagContent(block, ['guid', 'id']);
    const guid = rawGuid || stableGuid([sourceUrl, link, itemTitle, publishedAt]);

    items.push({
      guid,
      title: itemTitle,
      link,
      author,
      summary,
      contentHtml: contentHtml || `<p>${escapeAttr(summary)}</p>`,
      imageUrl,
      enclosure: enclosure && !enclosure.type.startsWith('image/') ? enclosure : undefined,
      categories,
      publishedAt
    });
  }

  return { format: 'rss', title, siteUrl, description, items };
}

function parseAtomFeed(xml: string, sourceUrl: string): ParsedFeed {
  const now = new Date().toISOString();
  const structure=xmlStructure(xml);
  const first=structure.search(/<entry\b/i);const headerPart=first<0?xml:xml.slice(0,first);
  const title = stripHtml(getTagContent(headerPart, ['title'])) || 'Fuente Atom';
  const description = stripHtml(getTagContent(headerPart, ['subtitle', 'tagline']));

  let siteUrl = sourceUrl;
  const headerLinks = xmlStructure(headerPart).match(/<link\b[^>]*\/?>/gi) ?? [];
  for (const tag of headerLinks) {
    const rel = getAttr(tag, 'rel') || 'alternate';
    const href = resolveUrl(getAttr(tag, 'href'), sourceUrl);
    if (rel === 'alternate' && href) {
      siteUrl = href;
      break;
    }
  }

  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gid;
  const items: ParsedFeedItem[] = [];
  let m: RegExpExecArray | null;
  while ((m = entryRegex.exec(structure)) !== null) {
    const span=m.indices?.[1];if(!span)continue;const block=xml.slice(span[0],span[1]);const blockStruct=xmlStructure(block);
    const itemTitle = stripHtml(getTagContent(block, ['title'])) || 'Sin título';

    let link = '';
    let enclosure: Enclosure | undefined;
    const links = blockStruct.match(/<link\b[^>]*\/?>/gi) ?? [];
    for (const tag of links) {
      const rel = getAttr(tag, 'rel') || 'alternate';
      const href = resolveUrl(getAttr(tag, 'href'), siteUrl || sourceUrl);
      const type = getAttr(tag, 'type');
      if (rel === 'enclosure' && href && !enclosure) {
        const len = Number(getAttr(tag, 'length'));
        enclosure = { url: href, type: type || 'application/octet-stream', length: Number.isFinite(len) && len > 0 ? len : undefined };
      } else if ((rel === 'alternate' || !link) && href && rel !== 'self') {
        link = href;
      }
    }

    const rawContent = getTagContent(block, ['content', 'summary']);
    const rawSummary = getTagContent(block, ['summary', 'content']);
    const contentHtml = sanitizeHtml(rawContent || rawSummary, link || siteUrl);
    const summary = stripHtml(rawSummary || rawContent).slice(0, 260);
    const authorBlock = getTagContent(block, ['author']);
    const author = stripHtml(getTagContent(authorBlock, ['name']) || authorBlock);
    const publishedAt = parseDateIso(getTagContent(block, ['published', 'updated']), now);

    const catTags = blockStruct.match(/<category\b[^>]*\/?>/gi) ?? [];
    const categories = catTags
      .map((t) => getAttr(t, 'label') || getAttr(t, 'term'))
      .filter(Boolean);

    const imageUrl =
      (enclosure?.type.startsWith('image/') ? enclosure.url : undefined) ||
      extractFirstImage(contentHtml, link || siteUrl);

    const rawGuid = getTagContent(block, ['id']);
    const guid = rawGuid || stableGuid([sourceUrl, link, itemTitle, publishedAt]);

    items.push({
      guid,
      title: itemTitle,
      link,
      author,
      summary,
      contentHtml: contentHtml || `<p>${escapeAttr(summary)}</p>`,
      imageUrl,
      enclosure: enclosure && !enclosure.type.startsWith('image/') ? enclosure : undefined,
      categories,
      publishedAt
    });
  }

  return { format: 'atom', title, siteUrl, description, items };
}
