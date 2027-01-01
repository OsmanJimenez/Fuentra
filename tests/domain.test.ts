import assert from 'node:assert/strict';
import test from 'node:test';
import { computeReadingAnalytics, exportNotesToMarkdown, parseBackup } from '../src/app/domain/analytics.ts';
import {
  CURATED_DIRECTORY,
  buildTopicMonitorUrl,
  deduplicateArticles,
  discoverFeedLinksFromHtml,
  extractTrendingTopics,
  highlightKeywordsInHtml,
  isWithinTimeRange,
  matchesAdvancedQuery,
  parseAdvancedQuery,
  resolveSmartFeedInput
} from '../src/app/domain/discovery.ts';
import { extractReadableHtml, parseFeed, sanitizeHtml } from '../src/app/domain/feed-parser.ts';
import {
  articleToMarkdown,
  checkOpmlDocument,
  generateDigestMarkdown,
  generateOutputJsonFeed,
  generateOutputRss,
  parseNewsletterEml,
  summarizeArticleLocally,
  textFingerprint,
  validateFeedDocument
} from '../src/app/domain/inoreader-tools.ts';
import { DEFAULT_SETTINGS, type Article, type Feed, type FeedRule, type ReadLogEntry } from '../src/app/domain/models.ts';
import { exportOpml, parseOpml } from '../src/app/domain/opml.ts';
import { evaluateRules, getIdsAboveOrBelow } from '../src/app/domain/rules.ts';
import { buildStarterBundle } from '../src/app/domain/starter-feeds.ts';

test('parses RSS 2.0 with CDATA, content:encoded, audio enclosure and sanitizes unsafe HTML', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
    <channel>
      <title>Blog de Prueba</title>
      <link>https://ejemplo.org</link>
      <description>Artículos de tecnología</description>
      <item>
        <guid>post-1</guid>
        <title><![CDATA[Arquitectura Local-First & RSS]]></title>
        <link>/articulos/local-first</link>
        <dc:creator>Ana Ruiz</dc:creator>
        <pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate>
        <category>Ingeniería</category>
        <enclosure url="https://ejemplo.org/ep1.mp3" type="audio/mpeg" length="4200000"/>
        <content:encoded><![CDATA[
          <p>Hola <a href="/guia">guía</a></p>
          <script>alert('xss')</script>
          <img src="https://track.example/p.gif" width="1" height="1" />
          <img src="/img/foto.jpg" alt="Foto" onerror="evil()" />
        ]]></content:encoded>
      </item>
    </channel>
  </rss>`;

  const parsed = parseFeed(xml, 'https://ejemplo.org/rss.xml');
  assert.equal(parsed.format, 'rss');
  assert.equal(parsed.title, 'Blog de Prueba');
  assert.equal(parsed.items.length, 1);
  const item = parsed.items[0];
  assert.equal(item.title, 'Arquitectura Local-First & RSS');
  assert.equal(item.link, 'https://ejemplo.org/articulos/local-first');
  assert.equal(item.author, 'Ana Ruiz');
  assert.equal(item.enclosure?.type, 'audio/mpeg');
  assert.equal(item.categories[0], 'Ingeniería');
  assert.ok(!item.contentHtml.includes('<script'));
  assert.ok(!item.contentHtml.includes('onerror'));
  assert.ok(!item.contentHtml.includes('track.example'));
  assert.ok(item.contentHtml.includes('https://ejemplo.org/guia'));
  assert.ok(item.contentHtml.includes('https://ejemplo.org/img/foto.jpg'));
});

test('parses Atom 1.0 feeds with alternate links, categories and author', () => {
  const atom = `<?xml version="1.0" encoding="utf-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <title>Noticias Atom</title>
    <link href="https://atom.example/" rel="alternate"/>
    <entry>
      <id>tag:atom.example,2026:1</id>
      <title>Lanzamiento v2</title>
      <link rel="alternate" href="/v2"/>
      <updated>2026-12-29T12:00:00Z</updated>
      <author><name>Luis Pardo</name></author>
      <category term="releases" label="Releases"/>
      <summary>Resumen de la versión 2.</summary>
    </entry>
  </feed>`;

  const parsed = parseFeed(atom, 'https://atom.example/feed.atom');
  assert.equal(parsed.format, 'atom');
  assert.equal(parsed.title, 'Noticias Atom');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].link, 'https://atom.example/v2');
  assert.equal(parsed.items[0].author, 'Luis Pardo');
  assert.deepEqual(parsed.items[0].categories, ['Releases']);
});

test('parses JSON Feed 1.1 with authors, tags and attachments', () => {
  const json = JSON.stringify({
    version: 'https://jsonfeed.org/version/1.1',
    title: 'Crónica JSON',
    home_page_url: 'https://cronica.example',
    items: [
      {
        id: 'j1',
        url: 'https://cronica.example/1',
        title: 'Primer ensayo',
        content_html: '<p>Texto editorial limpio.</p>',
        authors: [{ name: 'Elena Gil' }],
        tags: ['Ensayo', 'Web'],
        date_published: '2026-12-30T08:00:00Z',
        attachments: [{ url: 'https://cronica.example/a.mp3', mime_type: 'audio/mpeg', size_in_bytes: 1234 }]
      }
    ]
  });

  const parsed = parseFeed(json, 'https://cronica.example/feed.json');
  assert.equal(parsed.format, 'json');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].author, 'Elena Gil');
  assert.equal(parsed.items[0].enclosure?.url, 'https://cronica.example/a.mp3');
  assert.deepEqual(parsed.items[0].categories, ['Ensayo', 'Web']);
});

test('extractReadableHtml strips boilerplate and preserves main article content', () => {
  const page = `<html><body>
    <header><nav>Menu Home About</nav></header>
    <article><h1>Título</h1><p>${'Contenido principal muy útil para el lector local. '.repeat(6)}</p></article>
    <footer>Copyright</footer>
  </body></html>`;
  const readable = extractReadableHtml(page, 'https://sitio.example/post');
  assert.ok(readable.includes('Contenido principal'));
  assert.ok(!readable.includes('Menu Home'));
  assert.ok(!readable.includes('Copyright'));
  assert.equal(sanitizeHtml('<a href="javascript:alert(1)">click</a>'), '<span>click</a>');
});

test('OPML 2.0 round-trip preserves folders, titles and deduplicates URLs', () => {
  const feeds: Feed[] = [
    {
      id: 'f1',
      url: 'https://uno.example/rss.xml',
      siteUrl: 'https://uno.example',
      title: 'Uno & Más',
      description: '',
      folder: 'Tecnología',
      color: '#b83a24',
      format: 'rss',
      autoFullText: false,
      notificationsEnabled: false,
      syncEnabled: true,
      maxItems: 100,
      lastSyncedAt: null,
      lastError: null,
      createdAt: '2026-12-30T00:00:00Z'
    },
    {
      id: 'f2',
      url: 'https://dos.example/atom.xml',
      siteUrl: 'https://dos.example',
      title: 'Dos',
      description: '',
      folder: 'Ciencia',
      color: '#1d4e89',
      format: 'atom',
      autoFullText: false,
      notificationsEnabled: false,
      syncEnabled: true,
      maxItems: 100,
      lastSyncedAt: null,
      lastError: null,
      createdAt: '2026-12-30T00:00:00Z'
    }
  ];

  const xml = exportOpml(feeds);
  const imported = parseOpml(xml);
  assert.equal(imported.length, 2);
  assert.equal(imported[0].folder, 'Tecnología');
  assert.equal(imported[0].title, 'Uno & Más');
  assert.equal(imported[1].folder, 'Ciencia');
});

test('Smart Rules engine evaluates mute, priority, auto-bookmark and auto-tag accent-insensitively', () => {
  const rules: FeedRule[] = [
    { id: 'r1', name: 'Prio', pattern: 'arquitectura, diseno', field: 'title', action: 'priority', enabled: true, createdAt: '' },
    { id: 'r2', name: 'Tag', pattern: 'indexeddb', field: 'content', action: 'tag', tagValue: 'Offline', enabled: true, createdAt: '' },
    { id: 'r3', name: 'Mute', pattern: 'patrocinado', field: 'any', action: 'mute', enabled: true, createdAt: '' }
  ];

  const res = evaluateRules(
    {
      feedId: 'f1',
      title: 'Diseño de apps rápidas',
      summary: 'Uso de IndexedDB en móvil',
      contentHtml: '<p>Sin servidores</p>',
      author: 'Clara'
    },
    rules
  );
  assert.equal(res.priority, true);
  assert.equal(res.muted, false);
  assert.deepEqual(res.autoTags, ['Offline']);

  assert.deepEqual(getIdsAboveOrBelow(['a', 'b', 'c', 'd'], 'b', 'above'), ['a', 'b']);
  assert.deepEqual(getIdsAboveOrBelow(['a', 'b', 'c', 'd'], 'b', 'below'), ['b', 'c', 'd']);
});

test('Reading analytics computes streak, queue minutes, feed hygiene and Markdown/JSON export', () => {
  const bundle = buildStarterBundle(new Date('2026-12-31T12:00:00Z'));
  const readLog: ReadLogEntry[] = [
    { id: 'l1', articleId: 'a1', feedId: 'feed-ing-web', day: '2026-12-31', minutes: 4, readAt: '2026-12-31T10:00:00Z' },
    { id: 'l2', articleId: 'a2', feedId: 'feed-ing-web', day: '2026-12-30', minutes: 5, readAt: '2026-12-30T10:00:00Z' },
    { id: 'l3', articleId: 'a3', feedId: 'feed-oss', day: '2026-12-29', minutes: 3, readAt: '2026-12-29T10:00:00Z' }
  ];

  const stats = computeReadingAnalytics(bundle.feeds, bundle.articles, readLog, '2026-12-31');
  assert.equal(stats.streakDays, 3);
  assert.equal(stats.readLast7Days, 3);
  assert.equal(stats.minutesLast7Days, 12);
  assert.equal(stats.topSources[0].feedId, 'feed-ing-web');
  assert.ok(stats.queuedCount >= 2);

  const md = exportNotesToMarkdown(bundle.notes);
  assert.ok(md.includes('# Cuaderno de lectura — Fuentra'));
  assert.ok(md.includes('> La mejor arquitectura'));

  const backupJson = JSON.stringify({
    schemaVersion: 1,
    app: 'fuentra',
    exportedAt: '2026-12-31T12:00:00Z',
    feeds: bundle.feeds,
    articles: bundle.articles,
    rules: bundle.rules,
    notes: bundle.notes,
    readLog,
    settings: DEFAULT_SETTINGS
  });
  const parsed = parseBackup(backupJson);
  assert.equal(parsed.feeds.length, bundle.feeds.length);
  assert.throws(() => parseBackup('{"app":"otra"}'));
});

test('HTML auto-discovery, smart platform shorthand and topic monitor URLs work offline', () => {
  const html = `<html><head>
    <link rel="alternate" type="application/rss+xml" title="Blog RSS" href="/rss.xml" />
    <link rel="alternate" type="application/atom+xml" title="Atom" href="https://sitio.example/atom.xml" />
    <link rel="alternate" type="application/feed+json" title="JSON" href="/feed.json" />
  </head></html>`;
  const links = discoverFeedLinksFromHtml(html, 'https://sitio.example/blog');
  assert.equal(links.length, 3);
  assert.equal(links[0].url, 'https://sitio.example/rss.xml');
  assert.equal(links[1].type, 'atom');
  assert.equal(links[2].type, 'json');

  assert.equal(resolveSmartFeedInput('r/angular')?.url, 'https://www.reddit.com/r/angular/.rss');
  assert.equal(resolveSmartFeedInput('angular/angular')?.url, 'https://github.com/angular/angular/releases.atom');
  assert.equal(resolveSmartFeedInput('https://mi.substack.com')?.url, 'https://mi.substack.com/feed');

  const monitor = buildTopicMonitorUrl('Inteligencia Artificial', 'es-419');
  assert.ok(monitor.startsWith('https://news.google.com/rss/search?q=Inteligencia%20Artificial'));
  assert.ok(CURATED_DIRECTORY.length >= 20);
});

test('Advanced search operators, deduplication and local trending topics work accurately', () => {
  const bundle = buildStarterBundle(new Date('2026-12-31T12:00:00Z'));
  const parsed = parseAdvancedQuery('"local-first" -astronomia author:clara is:unread max:5');
  const matches = bundle.articles.filter((a) => matchesAdvancedQuery(a, 'Cuaderno de Ingeniería Web', parsed));
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, 'art-local-first');

  const dupA: Article = { ...bundle.articles[0], id: 'd1', link: 'https://news.example/story?utm=1', title: 'Lanzamiento de nuevo motor web abierto para navegadores' };
  const dupB: Article = { ...bundle.articles[0], id: 'd2', link: 'https://news.example/story?utm=2', title: 'Otro título distinto' };
  const dupC: Article = { ...bundle.articles[0], id: 'd3', link: 'https://otro.example/nota', title: 'Lanzamiento de nuevo motor web abierto para navegadores hoy' };
  const dedup = deduplicateArticles([dupA, dupB, dupC]);
  assert.equal(dedup.items.length, 1);
  assert.equal(dedup.duplicateCount, 2);

  const topics = extractTrendingTopics(bundle.articles, 5);
  assert.ok(topics.length > 0);

  const highlighted = highlightKeywordsInHtml('<p class="rss">Aprende RSS y <a href="https://rss.example">Atom</a></p>', ['rss']);
  assert.ok(highlighted.includes('<p class="rss">'));
  assert.ok(highlighted.includes('href="https://rss.example"'));
  assert.ok(highlighted.includes('<mark class="fn-kw">RSS</mark>'));

  const now = Date.parse('2026-12-31T12:00:00Z');
  assert.equal(isWithinTimeRange('2026-12-31T08:00:00Z', '24h', now), true);
  assert.equal(isWithinTimeRange('2026-12-28T08:00:00Z', '24h', now), false);
  assert.equal(isWithinTimeRange('2026-12-28T08:00:00Z', '7d', now), true);
});

test('Inoreader tools: local summarizer, Output RSS/JSON round-trip, Digest, Newsletters, Social and Validators', () => {
  const bundle = buildStarterBundle(new Date('2026-12-31T12:00:00Z'));
  const art = bundle.articles[0];

  const bullets = summarizeArticleLocally(art.title, art.contentHtml, 2);
  assert.ok(bullets.length >= 1 && bullets.length <= 2);

  const outRss = generateOutputRss('Mi Selección', bundle.articles.slice(0, 3));
  const reparsedRss = parseFeed(outRss, 'https://fuentra.local/out.xml');
  assert.equal(reparsedRss.format, 'rss');
  assert.equal(reparsedRss.items.length, 3);

  const outJson = generateOutputJsonFeed('Mi JSON', bundle.articles.slice(0, 2));
  const reparsedJson = parseFeed(outJson, 'https://fuentra.local/out.json');
  assert.equal(reparsedJson.format, 'json');
  assert.equal(reparsedJson.items.length, 2);

  const feedMap = new Map(bundle.feeds.map((f) => [f.id, f]));
  const digest = generateDigestMarkdown('Boletín Diario', bundle.articles.slice(0, 2), feedMap);
  assert.ok(digest.includes('# Boletín Diario'));

  const md = articleToMarkdown(art, 'Cuaderno de Ingeniería Web');
  assert.ok(md.includes(`# ${art.title}`));

  const nl = parseNewsletterEml('From: Boletín <hola@ejemplo.org>\nSubject: Edición #42\n\n<p>Contenido del boletín semanal.</p>');
  assert.equal(nl.title, 'Edición #42');
  assert.ok(nl.contentHtml.includes('Contenido del boletín'));

  assert.notEqual(textFingerprint('Precio: 100 USD'), textFingerprint('Precio: 120 USD'));

  const vRep = validateFeedDocument(outRss);
  assert.equal(vRep.valid, true);
  assert.equal(vRep.itemCount, 3);

  const opmlRep = checkOpmlDocument(exportOpml(bundle.feeds));
  assert.equal(opmlRep.valid, true);
  assert.equal(opmlRep.feedCount, bundle.feeds.length);

  // Social Listening & YouTube Playlist
  assert.equal(resolveSmartFeedInput('https://mastodon.social/@angular')?.url, 'https://mastodon.social/@angular.rss');
  assert.equal(resolveSmartFeedInput('https://bsky.app/profile/web.dev')?.url, 'https://bsky.app/profile/web.dev/rss');
  assert.equal(
    resolveSmartFeedInput('https://www.youtube.com/playlist?list=PL1234567890')?.url,
    'https://www.youtube.com/feeds/videos.xml?playlist_id=PL1234567890'
  );
});

test('RSS CDATA and escaped XML retain exactly one HTML entity layer and structural tags', () => {
  const xml=`<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Fixture</title><link>https://blog.example/</link>
  <item><title>HTML &amp; herramientas</title><guid>a</guid><link>https://blog.example/a</link><author>Editor</author><category>Angular</category><media:content url="https://blog.example/a.webp" medium="image" type="image/webp"/><description>Resumen breve</description><content:encoded><![CDATA[<pre><code>&lt;button&gt;A&lt;/button&gt; &amp;lt;x&amp;gt;</code></pre><p>split ]]]]><![CDATA[> ok</p><script>bad()</script><p>&lt;/item&gt;</p>]]></content:encoded></item>
  <item><title>B</title><guid>b</guid><link>https://blog.example/b</link><description>&lt;pre&gt;&lt;code&gt;&amp;lt;script&amp;gt;literal&amp;lt;/script&amp;gt;&lt;/code&gt;&lt;/pre&gt;</description></item>
  <item><title>Sin cuerpo &#x110000; &#55296;</title><guid>c</guid><author>Autor</author><link>https://blog.example/c</link><description>Sólo resumen</description><media:content url="https://blog.example/c.webp" medium="image" /><category>Web</category></item>
  </channel></rss>`;
  const parsed=parseFeed(xml,'https://blog.example/rss.xml');
  assert.equal(parsed.items.length,3);
  assert.equal(parsed.items[0].title,'HTML & herramientas');
  assert.equal(parsed.items[0].author,'Editor');
  assert.deepEqual(parsed.items[0].categories,['Angular']);
  assert.equal(parsed.items[0].imageUrl,'https://blog.example/a.webp');
  assert.ok(parsed.items[0].contentHtml.includes('&lt;button&gt;A&lt;/button&gt; &amp;lt;x&amp;gt;'));
  assert.ok(parsed.items[0].contentHtml.includes('split ]]> ok'));
  assert.ok(!parsed.items[0].contentHtml.includes('<script>'));
  assert.ok(parsed.items[1].contentHtml.includes('&lt;script&gt;literal&lt;/script&gt;'));
  assert.ok(!parsed.items[1].contentHtml.includes('<script>'));
  assert.ok(parsed.items[2].title.includes('�'));
  assert.equal(parsed.items[2].summary,'Sólo resumen');
  assert.equal(parsed.items[2].imageUrl,'https://blog.example/c.webp');
});

test('HTML sanitization preserves code text and real cover dimensions, not tracking pixels or executable attributes',()=>{
 const html='<pre><code>python -m pip install onnx==1.20.1\nconst style = "font";\nonmessage = event => run(event);\nconst x = &lt;button&gt;Yo&lt;/button&gt;;</code></pre><img width="1440" height="810" alt="A > B" src="/cover.webp" onerror="evil()"><img src="/px.gif" width="1" height="1"><img src="/tall.webp" width="1" height="1200"><p title="text > style = ok" style="color:red" onmouseover="evil()">P</p><a href="javascript:alert(1)">malicious</a><script>alert(1)</script>';
 const out=sanitizeHtml(html,'https://blog.example/');
 assert.ok(out.includes('python -m pip install onnx==1.20.1\nconst style = "font";\nonmessage = event => run(event);\nconst x = &lt;button&gt;Yo&lt;/button&gt;;'));
 assert.ok(out.includes('https://blog.example/cover.webp')&&out.includes('width="1440" height="810"'));
 assert.ok(out.includes('alt="A &gt; B"'));
 assert.ok(!out.includes('/px.gif')&&out.includes('/tall.webp'));
 assert.ok(out.includes('title="text &gt; style = ok"')&&!out.includes('style="color:red"'));
 assert.ok(!out.includes('onerror=')&&!out.includes('onmouseover=')&&!out.includes('javascript:')&&!out.includes('<script>'));
 const malformed=sanitizeHtml('<img src="/safe.webp" alt="x > y" onerror="boom"> <p id="x" onload=boom>texto</p>','https://blog.example/');
 assert.ok(malformed.includes('safe.webp')&&!malformed.includes('onerror')&&!malformed.includes('onload'));
});


test("owner rule actions can queue and mark read, without changing other flags",()=>{const art=buildStarterBundle().articles[0];const base={id:"q",name:"cola",enabled:true,pattern:art.title,field:"title" as const,createdAt:"2027-01-01T00:00:00Z"};const result=evaluateRules(art,[{...base,action:"queue"},{...base,id:"r",action:"markRead"}]);assert.equal(result.queued,true);assert.equal(result.markRead,true);assert.equal(result.muted,false);});
