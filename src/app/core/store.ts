import { Injectable, computed, inject, signal } from '@angular/core';
import { computeReadingAnalytics, exportNotesToMarkdown, parseBackup, toLocalDayKey } from '../domain/analytics';
import {
  buildTopicMonitorUrl,
  deduplicateArticles,
  discoverFeedLinksFromHtml,
  extractTrendingTopics,
  isWithinTimeRange,
  matchesAdvancedQuery,
  parseAdvancedQuery,
  resolveSmartFeedInput
} from '../domain/discovery';
import { estimateReadingMinutes, extractReadableHtml, parseFeed, sanitizeHtml, stripHtml } from '../domain/feed-parser';
import {
  articleToMarkdown,
  generateDigestMarkdown,
  generateOutputJsonFeed,
  generateOutputRss,
  parseNewsletterEml,
  textFingerprint
} from '../domain/inoreader-tools';
import {
  DEFAULT_SETTINGS,
  type Article,
  type BackupPayload,
  type Feed,
  type FeedRule,
  type FeedSettings,
  type ReadLogEntry,
  type ReadingNote,
  type SavedSearch,
  type SmartView,
  type TimeRangeFilter
} from '../domain/models';
import { exportOpml, parseOpml } from '../domain/opml';
import { evaluateRules, getIdsAboveOrBelow } from '../domain/rules';
import { buildStarterBundle } from '../domain/starter-feeds';
import { FeedFetcherService } from './fetcher';
import { FilesService } from './files';
import { HapticsService } from './haptics';
import { FuentraRepository } from './repository';
import { ThemeService } from './theme';
import { safeCustomCss, feedRequest, safeFeedUrl } from '../domain/privacy-policy';
import { NEW_FEED_LIMIT, MAX_FEED_LIMIT, feedLimit, refreshFeedArticle } from '../domain/feed-retention';

const FEED_COLORS = ['#b83a24', '#2d6a4f', '#1d4e89', '#7f4f24', '#6d2e46', '#0f766e', '#9a3412', '#4338ca'];

function makeId(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export interface UndoState {
  message: string;
  restore: () => Promise<void>;
}

@Injectable({ providedIn: 'root' })
export class FuentraStore {
  private readonly repo = new FuentraRepository();
  private otaActions=0;
  otaBusy():boolean { return this.otaActions!==0; }
  async otaDurable():Promise<boolean> {
    if(!this.ready()||this.otaBusy()||this.syncing())return false;
    // Independent real read of all seven unchanged tables.
    const snapshot=await this.repo.loadAll();
    const same=(a:readonly {id:string}[],b:readonly {id:string}[])=>{
      const order=(list:readonly {id:string}[])=>[...list].sort((x,y)=>x.id.localeCompare(y.id));
      return JSON.stringify(order(a))===JSON.stringify(order(b));
    };
    return same(snapshot.feeds,this.feeds())&&same(snapshot.articles,this.articles())&&same(snapshot.rules,this.rules())&&same(snapshot.notes,this.notes())&&same(snapshot.readLog,this.readLog())&&same(snapshot.savedSearches,this.savedSearches())&&JSON.stringify(snapshot.settings)===JSON.stringify(this.settings())&&!this.otaBusy()&&!this.syncing();
  }
  private readonly fetcher = inject(FeedFetcherService);
  private readonly theme = inject(ThemeService);
  private readonly haptics = inject(HapticsService);
  private readonly files = inject(FilesService);

  readonly ready = signal(false);
  readonly syncing = signal(false);
  readonly feeds = signal<Feed[]>([]);
  readonly articles = signal<Article[]>([]);
  readonly rules = signal<FeedRule[]>([]);
  readonly notes = signal<ReadingNote[]>([]);
  readonly readLog = signal<ReadLogEntry[]>([]);
  readonly savedSearches = signal<SavedSearch[]>([]);
  readonly settings = signal<FeedSettings>({ ...DEFAULT_SETTINGS });

  // Navigation & filter state
  readonly activeTab = signal<'feed' | 'sources' | 'notes' | 'stats' | 'settings'>('feed');
  readonly smartView = signal<SmartView>('unread');
  readonly selectedFolder = signal<string | null>(null);
  readonly selectedFeedId = signal<string | null>(null);
  readonly selectedTag = signal<string | null>(null);
  readonly timeRange = signal<TimeRangeFilter>('all');
  readonly activeSavedSearchId = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly showMuted = signal(false);
  readonly activeArticleId = signal<string | null>(null);
  readonly addModalOpen = signal(false);
  readonly addModalBusy=signal(false);
  readonly addModalMode = signal<'url' | 'paste' | 'opml' | 'clip'>('url');
  readonly collapsedDuplicates = signal(0);

  readonly toast = signal<UndoState | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly feedMap = computed(() => new Map(this.feeds().map((f) => [f.id, f])));

  readonly folders = computed(() => {
    const map = new Map<string, { name: string; feeds: Feed[]; unread: number }>();
    const unreadByFeed = new Map<string, number>();
    for (const a of this.articles()) {
      if (!a.read && !a.muted) {
        unreadByFeed.set(a.feedId, (unreadByFeed.get(a.feedId) ?? 0) + 1);
      }
    }
    for (const f of this.feeds()) {
      const name = f.folder.trim() || 'General';
      const entry = map.get(name) ?? { name, feeds: [], unread: 0 };
      entry.feeds.push(f);
      entry.unread += unreadByFeed.get(f.id) ?? 0;
      map.set(name, entry);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  });

  readonly unreadByFeed = computed(() => {
    const counts = new Map<string, number>();
    for (const a of this.articles()) {
      if (!a.read && !a.muted) {
        counts.set(a.feedId, (counts.get(a.feedId) ?? 0) + 1);
      }
    }
    return counts;
  });

  readonly counts = computed(() => {
    let all = 0;
    let unread = 0;
    let priority = 0;
    let saved = 0;
    let queue = 0;
    let queueMinutes = 0;
    let recent = 0;
    let muted = 0;
    for (const a of this.articles()) {
      if (a.muted) {
        muted++;
        continue;
      }
      all++;
      if (!a.read) unread++;
      if (a.priority && !a.read) priority++;
      if (a.bookmarked) saved++;
      if (a.queued) {
        queue++;
        queueMinutes += Math.max(1, a.readingMinutes);
      }
      if (a.readAt) recent++;
    }
    return { all, unread, priority, saved, queue, queueMinutes, recent, muted };
  });

  readonly trendingTopics = computed(() =>
    extractTrendingTopics(this.articles().filter((a) => !a.read && !a.muted), 6)
  );

  readonly allUserTags = computed(() => {
    const counts = new Map<string, number>();
    for (const a of this.articles()) {
      if (a.muted) continue;
      for (const t of [...(a.userTags ?? []), ...a.autoTags]) {
        const clean = t.trim();
        if (clean) counts.set(clean, (counts.get(clean) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'es'));
  });

  readonly filteredResult = computed(() => {
    const view = this.smartView();
    const folder = this.selectedFolder();
    const feedId = this.selectedFeedId();
    const activeTag = this.selectedTag();
    const range = this.timeRange();
    const rawQuery = this.searchQuery().trim();
    const parsedQuery = rawQuery ? parseAdvancedQuery(rawQuery) : null;
    const includeMuted = this.showMuted();
    const fMap = this.feedMap();
    const { sortOrder, hideDuplicates } = this.settings();

    const list = this.articles().filter((a) => {
      if (a.muted && !includeMuted) return false;
      if (!isWithinTimeRange(a.publishedAt, range)) return false;
      if (feedId && a.feedId !== feedId) return false;
      if (folder) {
        const feed = fMap.get(a.feedId);
        if ((feed?.folder.trim() || 'General') !== folder) return false;
      }
      if (activeTag) {
        const allTags = [...(a.userTags ?? []), ...a.autoTags].map((t) => t.toLowerCase());
        if (!allTags.includes(activeTag.toLowerCase())) return false;
      }
      if (!feedId && !folder && !activeTag && !this.activeSavedSearchId()) {
        if (view === 'unread' && a.read) return false;
        if (view === 'priority' && !a.priority) return false;
        if (view === 'saved' && !a.bookmarked) return false;
        if (view === 'queue' && !a.queued) return false;
        if (view === 'recent' && !a.readAt) return false;
      }
      if (parsedQuery) {
        const feedName = fMap.get(a.feedId)?.customTitle || fMap.get(a.feedId)?.title || '';
        if (!matchesAdvancedQuery(a, feedName, parsedQuery)) return false;
      }
      return true;
    });

    if (view === 'recent' && !feedId && !folder && !activeTag && !this.activeSavedSearchId()) {
      list.sort((a, b) => (b.readAt ?? '').localeCompare(a.readAt ?? ''));
    } else if (sortOrder === 'oldest') {
      list.sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
    } else {
      list.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    }

    if (hideDuplicates) {
      return deduplicateArticles(list);
    }
    return { items: list, duplicateCount: 0 };
  });

  readonly filteredArticles = computed(() => this.filteredResult().items);
  readonly duplicateHiddenCount = computed(() => this.filteredResult().duplicateCount);

  readonly activeArticle = computed(() => {
    const id = this.activeArticleId();
    if (!id) return null;
    return this.articles().find((a) => a.id === id) ?? null;
  });

  readonly analytics = computed(() =>
    computeReadingAnalytics(this.feeds(), this.articles(), this.readLog())
  );

  async init(): Promise<void> {
    this.otaActions++;
    try {
    const loaded = await this.repo.loadAll();
    this.settings.set(loaded.settings);
    this.haptics.enabled = loaded.settings.haptics;
    this.theme.apply(loaded.settings.theme, loaded.settings.accent);
    this.theme.applyCustomCss(loaded.settings.customCss);
    if(safeCustomCss(loaded.settings.customCss)===null)this.notify("CSS guardado no aplicado: contiene recursos externos o escapes.");

    if (!loaded.settings.starterLoaded && loaded.feeds.length === 0) {
      const starter = buildStarterBundle();
      const nextSettings: FeedSettings = { ...loaded.settings, starterLoaded: true };
      await this.repo.replaceAll({
        schemaVersion: 1,
        app: 'fuentra',
        exportedAt: new Date().toISOString(),
        feeds: starter.feeds,
        articles: starter.articles,
        rules: starter.rules,
        notes: starter.notes,
        readLog: [
          {
            id: 'log-starter-1',
            articleId: 'art-opml-portabilidad',
            feedId: 'feed-oss',
            day: toLocalDayKey(),
            minutes: 2,
            readAt: new Date().toISOString()
          }
        ],
        settings: nextSettings
      });
      const fresh = await this.repo.loadAll();
      this.feeds.set(fresh.feeds);
      this.articles.set(fresh.articles);
      this.rules.set(fresh.rules);
      this.notes.set(fresh.notes);
      this.readLog.set(fresh.readLog);
      this.savedSearches.set(fresh.savedSearches);
      this.settings.set(fresh.settings);
    } else {
      this.feeds.set(loaded.feeds);
      this.articles.set(loaded.articles);
      this.rules.set(loaded.rules);
      this.notes.set(loaded.notes);
      this.readLog.set(loaded.readLog);
      this.savedSearches.set(loaded.savedSearches);
    }
    this.ready.set(true);
  
    } finally { this.otaActions--; }
  }

  notify(message: string, restore?: () => Promise<void>): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast.set({ message, restore: restore ?? (async () => {}) });
    this.toastTimer = setTimeout(() => this.toast.set(null), restore ? 5200 : 3200);
  }

  async triggerUndo(): Promise<void> {
    this.otaActions++;
    try {
    const current = this.toast();
    if (!current) return;
    this.toast.set(null);
    await current.restore();
    this.haptics.tap();
  
    } finally { this.otaActions--; }
  }

  async updateSettings(patch: Partial<FeedSettings>): Promise<void> {
    this.otaActions++;
    try {
    if(patch.maxItemsPerFeed!==undefined&&(!Number.isSafeInteger(patch.maxItemsPerFeed)||patch.maxItemsPerFeed<0||patch.maxItemsPerFeed>MAX_FEED_LIMIT))throw Error("Límite de nuevas fuentes fuera de rango.");
    if(patch.customCss!==undefined&&safeCustomCss(patch.customCss)===null)throw Error("CSS contiene recursos externos o sintaxis no permitida.");
    const next: FeedSettings = { ...this.settings(), ...patch, id: 'main' };
    this.settings.set(next);
    this.haptics.enabled = next.haptics;
    this.theme.apply(next.theme, next.accent);
    this.theme.applyCustomCss(next.customCss);
    await this.repo.saveSettings(next);
  
    } finally { this.otaActions--; }
  }

  selectSmartView(view: SmartView): void {
    this.smartView.set(view);
    this.selectedFolder.set(null);
    this.selectedFeedId.set(null);
    this.selectedTag.set(null);
    this.activeSavedSearchId.set(null);
    this.activeTab.set('feed');
  }

  selectFolder(folder: string): void {
    this.selectedFolder.set(folder);
    this.selectedFeedId.set(null);
    this.selectedTag.set(null);
    this.activeSavedSearchId.set(null);
    this.activeTab.set('feed');
  }

  selectFeed(feedId: string): void {
    this.selectedFeedId.set(feedId);
    this.selectedFolder.set(null);
    this.selectedTag.set(null);
    this.activeSavedSearchId.set(null);
    this.activeTab.set('feed');
  }

  selectTag(tag: string): void {
    this.selectedTag.set(tag);
    this.selectedFolder.set(null);
    this.selectedFeedId.set(null);
    this.activeSavedSearchId.set(null);
    this.activeTab.set('feed');
  }

  async addUserTag(articleId: string, rawTag: string): Promise<void> {
    this.otaActions++;
    try {
    const clean = rawTag.trim().replace(/^#+/, '').slice(0, 28);
    if (!clean) return;
    const prev = this.articles().find((a) => a.id === articleId);
    if (!prev) return;
    const existing = prev.userTags ?? [];
    if (existing.some((t) => t.toLowerCase() === clean.toLowerCase())) return;
    const updated: Article = { ...prev, userTags: [...existing, clean] };
    this.articles.update((list) => list.map((a) => (a.id === articleId ? updated : a)));
    await this.repo.putArticle(updated);
    this.haptics.tap();
    this.notify(`Etiqueta #${clean} añadida.`);
  
    } finally { this.otaActions--; }
  }

  async removeUserTag(articleId: string, tag: string): Promise<void> {
    this.otaActions++;
    try {
    const prev = this.articles().find((a) => a.id === articleId);
    if (!prev) return;
    const updated: Article = { ...prev, userTags: (prev.userTags ?? []).filter((t) => t !== tag) };
    this.articles.update((list) => list.map((a) => (a.id === articleId ? updated : a)));
    await this.repo.putArticle(updated);
  
    } finally { this.otaActions--; }
  }

  /**
   * Inoreader-style Web Clipper: save any standalone web page URL into Reading Queue offline.
   */
  async clipWebArticle(rawUrl: string, customTitle = ''): Promise<Article> {
    this.otaActions++;
    try {
    const url = rawUrl.trim();
    if (!/^https?:\/\//i.test(url)) throw new Error('Ingresa una URL válida (https://...).');
    const now = new Date().toISOString();
    const clipFeedId = 'feed-web-clips';

    if (!this.feeds().some((f) => f.id === clipFeedId)) {
      const clipFeed: Feed = {
        id: clipFeedId,
        url: 'https://fuentra.local/recortes',
        siteUrl: 'https://fuentra.local/recortes',
        title: 'Recortes Web',
        description: 'Artículos guardados manualmente para leer después.',
        folder: 'Guardados',
        color: '#0f766e',
        format: 'local',
        autoFullText: true,
        defaultOpenMode: 'web',
        notificationsEnabled: false,
        syncEnabled: false,
        maxItems: 300,
        lastSyncedAt: now,
        lastError: null,
        createdAt: now
      };
      this.feeds.update((l) => [...l, clipFeed]);
      await this.repo.putFeed(clipFeed);
    }

    let title = customTitle.trim();
    let contentHtml = `<p>Artículo guardado en tu cola. Usa <strong>Web interna</strong> o <strong>Texto completo</strong> para leerlo.</p>`;
    try {
      const html = await this.fetcher.fetchText(url, this.settings().corsRelayUrl);
      const tMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (!title && tMatch) title = stripHtml(tMatch[1]).slice(0, 140);
      const extracted = extractReadableHtml(html, url);
      if (stripHtml(extracted).length > 100) contentHtml = extracted;
    } catch {
      // Offline or CORS blocked: still saves the clip so user can open in Web interna or external browser!
    }

    const article: Article = {
      id: makeId('clip'),
      feedId: clipFeedId,
      guid: url,
      title: title || new URL(url).hostname.replace(/^www\./, ''),
      link: url,
      author: new URL(url).hostname.replace(/^www\./, ''),
      summary: stripHtml(contentHtml).slice(0, 220),
      contentHtml: sanitizeHtml(contentHtml, url),
      categories: ['Recorte web'],
      publishedAt: now,
      fetchedAt: now,
      readingMinutes: estimateReadingMinutes(contentHtml),
      read: false,
      bookmarked: true,
      queued: true,
      priority: false,
      muted: false,
      autoTags: [],
      userTags: ['Recorte']
    };
    this.articles.update((l) => [article, ...l]);
    await this.repo.putArticle(article);
    this.haptics.success();
    this.notify('Página guardada en tu Cola de lectura.');
    return article;
  
    } finally { this.otaActions--; }
  }

  applySavedSearch(saved: SavedSearch): void {
    this.activeSavedSearchId.set(saved.id);
    this.selectedFolder.set(null);
    this.selectedFeedId.set(null);
    this.searchQuery.set(saved.query);
    this.activeTab.set('feed');
  }

  async saveCurrentSearch(name?: string): Promise<void> {
    this.otaActions++;
    try {
    const query = this.searchQuery().trim();
    if (!query) return;
    const item: SavedSearch = {
      id: makeId('search'),
      name: (name || query).trim().slice(0, 40),
      query,
      createdAt: new Date().toISOString()
    };
    this.savedSearches.update((list) => [item, ...list]);
    await this.repo.putSavedSearch(item);
    this.haptics.success();
    this.notify(`Búsqueda guardada: "${item.name}"`);
  
    } finally { this.otaActions--; }
  }

  async deleteSavedSearch(id: string): Promise<void> {
    this.otaActions++;
    try {
    this.savedSearches.update((list) => list.filter((s) => s.id !== id));
    if (this.activeSavedSearchId() === id) {
      this.activeSavedSearchId.set(null);
      this.searchQuery.set('');
    }
    await this.repo.deleteSavedSearch(id);
    this.notify('Búsqueda guardada eliminada.');
  
    } finally { this.otaActions--; }
  }

  async purgeReadArticles(): Promise<number> {
    this.otaActions++;
    try {
    const toRemove = this.articles().filter((a) => a.read && !a.bookmarked && !a.queued);
    if (!toRemove.length) {
      this.notify('No hay artículos leídos para limpiar.');
      return 0;
    }
    const ids = toRemove.map((a) => a.id);
    const idSet = new Set(ids);
    this.articles.update((list) => list.filter((a) => !idSet.has(a.id)));
    await this.repo.deleteArticlesByIds(ids);
    this.haptics.success();
    this.notify(`${ids.length} artículos leídos limpiados (conservando favoritos y cola).`);
    return ids.length;
  
    } finally { this.otaActions--; }
  }

  async addTopicMonitor(topic: string, lang: 'es-419' | 'es-ES' | 'en-US' = 'es-419'): Promise<Feed> {
    this.otaActions++;
    try {
    const url = buildTopicMonitorUrl(topic, lang);
    return this.addFeedByUrl(url, 'Monitores', `Monitor · ${topic.trim()}`);
  
    } finally { this.otaActions--; }
  }

  async openArticle(articleId: string): Promise<void> {
    this.otaActions++;
    try {
    this.activeArticleId.set(articleId);
    const article = this.articles().find((a) => a.id === articleId);
    if (article && !article.read) {
      await this.setArticleRead(articleId, true, false);
    }
  
    } finally { this.otaActions--; }
  }

  closeArticle(): void {
    this.activeArticleId.set(null);
  }

  async setArticleRead(articleId: string, read: boolean, withUndo = true): Promise<void> {
    this.otaActions++;
    try {
    const prev = this.articles().find((a) => a.id === articleId);
    if (!prev || prev.read === read) return;
    const now = new Date().toISOString();
    const updated: Article = { ...prev, read, readAt: read ? now : prev.readAt };
    this.articles.update((list) => list.map((a) => (a.id === articleId ? updated : a)));
    await this.repo.putArticle(updated);

    if (read) {
      const logEntry: ReadLogEntry = {
        id: makeId('log'),
        articleId: prev.id,
        feedId: prev.feedId,
        day: toLocalDayKey(),
        minutes: prev.readingMinutes,
        readAt: now
      };
      this.readLog.update((list) => [...list, logEntry]);
      await this.repo.putReadLog(logEntry);
    }
    this.haptics.tap();
    if (withUndo) {
      this.notify(read ? 'Marcado como leído' : 'Marcado como no leído', async () => {
        this.articles.update((list) => list.map((a) => (a.id === articleId ? prev : a)));
        await this.repo.putArticle(prev);
      });
    }
  
    } finally { this.otaActions--; }
  }

  async toggleBookmark(articleId: string): Promise<void> {
    this.otaActions++;
    try {
    const prev = this.articles().find((a) => a.id === articleId);
    if (!prev) return;
    const updated: Article = { ...prev, bookmarked: !prev.bookmarked };
    this.articles.update((list) => list.map((a) => (a.id === articleId ? updated : a)));
    await this.repo.putArticle(updated);
    this.haptics.tap();
    this.notify(updated.bookmarked ? 'Guardado en favoritos' : 'Quitado de guardados');
  
    } finally { this.otaActions--; }
  }

  async toggleQueue(articleId: string): Promise<void> {
    this.otaActions++;
    try {
    const prev = this.articles().find((a) => a.id === articleId);
    if (!prev) return;
    const updated: Article = { ...prev, queued: !prev.queued };
    this.articles.update((list) => list.map((a) => (a.id === articleId ? updated : a)));
    await this.repo.putArticle(updated);
    this.haptics.tap();
    this.notify(updated.queued ? 'Añadido a Cola de lectura' : 'Quitado de la cola');
  
    } finally { this.otaActions--; }
  }

  openAddModal(mode: 'url' | 'paste' | 'opml' | 'clip' = 'url'): void {
    this.addModalMode.set(mode);
    this.addModalOpen.set(true);
  }

  closeAddModal(): void {
    if(this.addModalBusy())return;
    this.addModalOpen.set(false);
  }

  async markAllVisibleRead(): Promise<void> {
    this.otaActions++;
    try {
    const targets = this.filteredArticles().filter((a) => !a.read);
    if (!targets.length) {
      this.notify('No hay artículos sin leer en esta vista.');
      return;
    }
    await this.bulkMarkRead(targets, `${targets.length} artículos marcados como leídos`);
  
    } finally { this.otaActions--; }
  }

  async markOlderThanDaysRead(days: number): Promise<void> {
    this.otaActions++;try{
    const cutoff = Date.now() - days * 24 * 3600_000;
    const targets = this.filteredArticles().filter((a) => !a.read && Date.parse(a.publishedAt) <= cutoff);
    if (!targets.length) {
      this.notify(`No hay artículos sin leer con más de ${days} día(s).`);
      return;
    }
    await this.bulkMarkRead(targets, `${targets.length} artículos de hace +${days}d marcados como leídos`);
  
    }finally{this.otaActions--;}
  }

  async syncFolder(folderName: string): Promise<void> {
    this.otaActions++;try{
    const targets = this.feeds().filter(
      (f) => (f.folder.trim() || 'General') === folderName && f.syncEnabled && f.format !== 'local'
    );
    if (!targets.length) {
      this.notify(`Sin fuentes remotas activas en "${folderName}".`);
      return;
    }
    let total = 0;
    for (const f of targets) {
      total += await this.syncFeed(f.id);
    }
    this.notify(`Carpeta "${folderName}" sincronizada (${total} nuevos).`);
  
    }finally{this.otaActions--;}
  }

  async markRelativeRead(pivotId: string, direction: 'above' | 'below'): Promise<void> {
    this.otaActions++;
    try {
    const orderedIds = this.filteredArticles().map((a) => a.id);
    const idSet = new Set(getIdsAboveOrBelow(orderedIds, pivotId, direction));
    const targets = this.articles().filter((a) => idSet.has(a.id) && !a.read);
    if (!targets.length) return;
    await this.bulkMarkRead(
      targets,
      direction === 'above'
        ? `${targets.length} artículos superiores marcados como leídos`
        : `${targets.length} artículos inferiores marcados como leídos`
    );
  
    } finally { this.otaActions--; }
  }

  private async bulkMarkRead(targets: Article[], label: string): Promise<void> {
    this.otaActions++;
    try {
    const snapshot = targets.map((t) => ({ ...t }));
    const now = new Date().toISOString();
    const idSet = new Set(targets.map((t) => t.id));
    const updated = targets.map((t) => ({ ...t, read: true, readAt: now }));
    this.articles.update((list) => list.map((a) => (idSet.has(a.id) ? { ...a, read: true, readAt: now } : a)));
    await this.repo.putArticles(updated);
    this.haptics.success();
    this.notify(label, async () => {
      const snapMap = new Map(snapshot.map((s) => [s.id, s]));
      this.articles.update((list) => list.map((a) => snapMap.get(a.id) ?? a));
      await this.repo.putArticles(snapshot);
    });
  
    } finally { this.otaActions--; }
  }

  async fetchFullArticle(articleId: string): Promise<void> {
    this.otaActions++;
    try {
    const article = this.articles().find((a) => a.id === articleId);
    if (!article || !article.link || article.link.includes('fuentra.local')) {
      this.notify('Este artículo local ya contiene el texto completo.');
      return;
    }
    try {
      const html = await this.fetcher.fetchText(article.link, this.settings().corsRelayUrl);
      const readable = extractReadableHtml(html, article.link);
      if (stripHtml(readable).length < 100) {
        this.notify('No se encontró contenido extendido adicional.');
        return;
      }
      const updated: Article = {
        ...article,
        fullTextHtml: readable,
        readingMinutes: estimateReadingMinutes(readable)
      };
      this.articles.update((list) => list.map((a) => (a.id === articleId ? updated : a)));
      await this.repo.putArticle(updated);
      this.haptics.success();
      this.notify('Artículo completo descargado en modo lectura.');
    } catch (err) {
      this.haptics.warn();
      this.notify(err instanceof Error ? err.message : 'No se pudo cargar el texto completo.');
    }
  
    } finally { this.otaActions--; }
  }

  async addFeedByUrl(url: string, folder = 'General', customTitle = ''): Promise<Feed> {
    this.otaActions++;
    try {
    const smart = resolveSmartFeedInput(url);
    let cleanUrl = smart?.url ?? url.trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      throw new Error('Ingresa una URL, dominio, r/comunidad o usuario/repositorio válido.');
    }
    cleanUrl=safeFeedUrl(cleanUrl).href;
    const effectiveFolder = folder.trim() && folder.trim() !== 'General' ? folder.trim() : smart?.folder || 'General';
    const effectiveCustomTitle = customTitle.trim() || smart?.suggestedTitle || '';

    const existing = this.feeds().find((f) => f.url.toLowerCase() === cleanUrl.toLowerCase());
    if (existing) {
      throw new Error('Ya estás suscrito a esa fuente.');
    }

    let raw = '';
    let parsed: ReturnType<typeof parseFeed> | null = null;
    let lastError: string | null = null;
    try {
      raw = await this.fetcher.fetchText(cleanUrl, this.settings().corsRelayUrl);
      try {
        parsed = parseFeed(raw, cleanUrl);
      } catch {
        // Feeder-style HTML auto-discovery when user pastes a normal website URL
        const discovered = discoverFeedLinksFromHtml(raw, cleanUrl);
        if (discovered.length > 0) {
          cleanUrl = safeFeedUrl(discovered[0].url).href;
          const dup = this.feeds().find((f) => f.url.toLowerCase() === cleanUrl.toLowerCase());
          if (dup) throw new Error('Ya estás suscrito a la fuente descubierta en ese sitio.');
          const feedRaw = await this.fetcher.fetchText(cleanUrl, this.settings().corsRelayUrl);
          parsed = parseFeed(feedRaw, cleanUrl);
        } else {
          throw new Error('No se encontró un feed RSS/Atom en esa dirección.');
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Error al consultar la fuente.';
    }

    const now = new Date().toISOString();
    const feed: Feed = {
      id: makeId('feed'),
      url: cleanUrl,
      siteUrl: parsed?.siteUrl || cleanUrl,
      title: parsed?.title || new URL(cleanUrl).hostname.replace(/^www\./, ''),
      customTitle: effectiveCustomTitle || undefined,
      description: parsed?.description || '',
      folder: effectiveFolder,
      color: FEED_COLORS[this.feeds().length % FEED_COLORS.length],
      format: parsed?.format ?? 'rss',
      autoFullText: false,
      notificationsEnabled: false,
      syncEnabled: true,
      maxItems: this.settings().maxItemsPerFeed ?? NEW_FEED_LIMIT,
      lastImportOffered: parsed?.items.length,
      lastImportProcessed: parsed?Math.min(parsed.items.length,feedLimit(this.settings().maxItemsPerFeed)):undefined,
      lastSyncedAt: parsed ? now : null,
      lastError,
      createdAt: now
    };

    this.feeds.update((list) => [...list, feed]);
    await this.repo.putFeed(feed);

    if (parsed) {
      const added = await this.mergeParsedItems(feed, parsed.items);
      this.haptics.success();
      this.notify(`Fuente añadida: ${added} nuevos de ${parsed.items.length} ofrecidos${parsed.items.length>feedLimit(feed.maxItems)?'; límite: '+feedLimit(feed.maxItems):''}.`);
    } else {
      this.notify(`Fuente guardada. ${lastError ?? ''}`);
    }
    return feed;
  
    } finally { this.otaActions--; }
  }

  async importRawFeed(rawXmlOrJson: string, folder = 'Importadas', sourceUrl = ''): Promise<number> {
    this.otaActions++;
    try {
    const parsed = parseFeed(rawXmlOrJson, sourceUrl);
    const now = new Date().toISOString();
    const feedUrl = sourceUrl.trim() ? safeFeedUrl(sourceUrl).href : `https://local.fuentra/import-${Date.now().toString(36)}`;
    const feed: Feed = {
      id: makeId('feed'),
      url: feedUrl,
      siteUrl: parsed.siteUrl || feedUrl,
      title: parsed.title,
      description: parsed.description,
      folder: folder.trim() || 'Importadas',
      color: FEED_COLORS[this.feeds().length % FEED_COLORS.length],
      format: parsed.format,
      autoFullText: false,
      notificationsEnabled: false,
      syncEnabled: Boolean(sourceUrl.trim()),
      maxItems: this.settings().maxItemsPerFeed ?? NEW_FEED_LIMIT,
      lastImportOffered:parsed.items.length,
      lastImportProcessed:Math.min(parsed.items.length,feedLimit(this.settings().maxItemsPerFeed)),
      lastSyncedAt: now,
      lastError: null,
      createdAt: now
    };
    this.feeds.update((list) => [...list, feed]);
    await this.repo.putFeed(feed);
    const added = await this.mergeParsedItems(feed, parsed.items);
    this.haptics.success();
    this.notify(`Importada "${feed.title}": ${added} nuevos de ${parsed.items.length} ofrecidos${parsed.items.length>feedLimit(feed.maxItems)?'; límite: '+feedLimit(feed.maxItems):''}.`);
    return added;
  
    } finally { this.otaActions--; }
  }

  async syncFeed(feedId: string): Promise<number> {
    this.otaActions++;
    try {
    const feed = this.feeds().find((f) => f.id === feedId);
    if (!feed) return 0;
    if (feed.format === 'local' || feed.url.includes('fuentra.local')) {
      this.notify('Fuente local de ejemplo actualizada.');
      return 0;
    }
    this.syncing.set(true);
    try {
      const raw = await this.fetcher.fetchText(feed.url, this.settings().corsRelayUrl, feed.basicAuth ?? '');
      if (feed.format === 'web') {
        return await this.syncWebChangeFeed(feed, raw);
      }
      const parsed = parseFeed(raw, feed.url);
      const updatedFeed: Feed = {
        ...feed,
        title: feed.title || parsed.title,
        siteUrl: parsed.siteUrl || feed.siteUrl,
        description: parsed.description || feed.description,
        format: parsed.format,
        lastImportOffered:parsed.items.length,lastImportProcessed:Math.min(parsed.items.length,feedLimit(feed.maxItems)),
        lastSyncedAt: new Date().toISOString(),
        lastError: null
      };
      this.feeds.update((list) => list.map((f) => (f.id === feedId ? updatedFeed : f)));
      await this.repo.putFeed(updatedFeed);
      const added = await this.mergeParsedItems(updatedFeed, parsed.items);
      this.haptics.success();
      this.notify(`${added} nuevos de ${parsed.items.length} ofrecidos en ${updatedFeed.customTitle||updatedFeed.title}${parsed.items.length>feedLimit(feed.maxItems)?'; límite: '+feedLimit(feed.maxItems):''}.`);
      return added;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error de sincronización.';
      const failedFeed: Feed = { ...feed, lastError: msg };
      this.feeds.update((list) => list.map((f) => (f.id === feedId ? failedFeed : f)));
      await this.repo.putFeed(failedFeed);
      this.haptics.warn();
      this.notify(msg);
      return 0;
    } finally {
      this.syncing.set(false);
    }
  
    } finally { this.otaActions--; }
  }

  async syncAllEnabled(): Promise<void> {
    this.otaActions++;
    try {
    const targets = this.feeds().filter((f) => f.syncEnabled && f.format !== 'local');
    if (!targets.length) {
      this.notify('No hay fuentes remotas activas. Añade una URL RSS/Atom o importa un archivo OPML.');
      return;
    }
    this.syncing.set(true);
    let totalNew = 0;
    let errors = 0;
    let truncated=0;
    try {
      for (const feed of targets) {
        try {
          const raw = await this.fetcher.fetchText(feed.url, this.settings().corsRelayUrl, feed.basicAuth ?? '');
          if (feed.format === 'web') {
            totalNew += await this.syncWebChangeFeed(feed, raw);
            continue;
          }
          const parsed = parseFeed(raw, feed.url);
          const updated: Feed = { ...feed, lastSyncedAt: new Date().toISOString(), lastError: null,lastImportOffered:parsed.items.length,lastImportProcessed:Math.min(parsed.items.length,feedLimit(feed.maxItems)) };
          if(parsed.items.length>feedLimit(feed.maxItems))truncated++;
          this.feeds.update((list) => list.map((f) => (f.id === feed.id ? updated : f)));
          await this.repo.putFeed(updated);
          totalNew += await this.mergeParsedItems(updated, parsed.items);
        } catch (err) {
          errors++;
          const msg = err instanceof Error ? err.message : 'Error de red.';
          const failed: Feed = { ...feed, lastError: msg };
          this.feeds.update((list) => list.map((f) => (f.id === feed.id ? failed : f)));
          await this.repo.putFeed(failed);
        }
      }
      this.notify(
        errors === 0
          ? `Sincronización: ${totalNew} nuevos${truncated?'; '+truncated+' fuentes superan su límite de entradas':''}.`
          : `Sincronización: ${totalNew} nuevos, ${errors} fuentes con aviso${truncated?'; '+truncated+' fuentes superan su límite':''}.`
      );
    } finally {
      this.syncing.set(false);
    }
  
    } finally { this.otaActions--; }
  }

  private async syncWebChangeFeed(feed: Feed, rawHtml: string): Promise<number> {
    this.otaActions++;
    try {
    const readable = extractReadableHtml(rawHtml, feed.url);
    const plain = stripHtml(readable);
    const nextHash = textFingerprint(plain);
    const now = new Date().toISOString();
    const changed = Boolean(feed.lastPageHash && feed.lastPageHash !== nextHash);
    const updatedFeed: Feed = { ...feed, lastPageHash: nextHash, lastSyncedAt: now, lastError: null };
    this.feeds.update((list) => list.map((f) => (f.id === feed.id ? updatedFeed : f)));
    await this.repo.putFeed(updatedFeed);
    if (!changed && feed.lastPageHash) {
      this.notify(`Sin cambios detectados en ${feed.customTitle || feed.title}.`);
      return 0;
    }
    const art: Article = {
      id: makeId('chg'),
      feedId: feed.id,
      guid: `${feed.url}#${nextHash}`,
      title: changed
        ? `Cambio detectado · ${feed.customTitle || feed.title}`
        : `Instantánea inicial · ${feed.customTitle || feed.title}`,
      link: feed.url,
      author: new URL(feed.url).hostname.replace(/^www\./, ''),
      summary: plain.slice(0, 220),
      contentHtml: readable || `<p>${plain.slice(0, 500)}</p>`,
      categories: ['Monitor web'],
      publishedAt: now,
      fetchedAt: now,
      readingMinutes: estimateReadingMinutes(readable || plain),
      read: false,
      bookmarked: false,
      queued: false,
      priority: changed,
      muted: false,
      autoTags: changed ? ['Cambio'] : []
    };
    this.articles.update((l) => [art, ...l]);
    await this.repo.putArticle(art);
    this.notify(changed ? `Cambio detectado en ${feed.customTitle || feed.title}.` : 'Instantánea web guardada.');
    return 1;
  
    } finally { this.otaActions--; }
  }

  async addWebChangeMonitor(rawUrl: string, customTitle = ''): Promise<Feed> {
    this.otaActions++;
    try {
    const url = rawUrl.trim();
    if (!/^https?:\/\//i.test(url)) throw new Error('Ingresa una URL válida (https://...).');
    const now = new Date().toISOString();
    const feed: Feed = {
      id: makeId('web'),
      url,
      siteUrl: url,
      title: customTitle.trim() || new URL(url).hostname.replace(/^www\./, ''),
      customTitle: customTitle.trim() || undefined,
      description: 'Monitor local de cambios en página web.',
      folder: 'Monitores Web',
      color: '#0f766e',
      format: 'web',
      autoFullText: true,
      defaultOpenMode: 'web',
      notificationsEnabled: false,
      syncEnabled: true,
      maxItems: 50,
      lastSyncedAt: null,
      lastError: null,
      createdAt: now
    };
    this.feeds.update((l) => [...l, feed]);
    await this.repo.putFeed(feed);
    await this.syncFeed(feed.id);
    return feed;
  
    } finally { this.otaActions--; }
  }

  async importNewsletterText(rawEmlOrHtml: string): Promise<Article> {
    this.otaActions++;
    try {
    const parsed = parseNewsletterEml(rawEmlOrHtml);
    const now = new Date().toISOString();
    const nlFeedId = 'feed-newsletters';
    if (!this.feeds().some((f) => f.id === nlFeedId)) {
      const nlFeed: Feed = {
        id: nlFeedId,
        url: 'https://fuentra.local/newsletters',
        siteUrl: 'https://fuentra.local/newsletters',
        title: 'Newsletters',
        description: 'Boletines importados localmente (.eml / .html).',
        folder: 'Newsletters',
        color: '#7e22ce',
        format: 'local',
        autoFullText: false,
        notificationsEnabled: false,
        syncEnabled: false,
        maxItems: 300,
        lastSyncedAt: now,
        lastError: null,
        createdAt: now
      };
      this.feeds.update((l) => [...l, nlFeed]);
      await this.repo.putFeed(nlFeed);
    }
    const cleanHtml = sanitizeHtml(parsed.contentHtml, '');
    const art: Article = {
      id: makeId('nl'),
      feedId: nlFeedId,
      guid: `nl-${Date.now().toString(36)}`,
      title: parsed.title,
      link: 'https://fuentra.local/newsletters',
      author: parsed.author,
      summary: stripHtml(cleanHtml).slice(0, 220),
      contentHtml: cleanHtml,
      categories: ['Newsletter'],
      publishedAt: now,
      fetchedAt: now,
      readingMinutes: estimateReadingMinutes(cleanHtml),
      read: false,
      bookmarked: false,
      queued: true,
      priority: false,
      muted: false,
      autoTags: ['Newsletter']
    };
    this.articles.update((l) => [art, ...l]);
    await this.repo.putArticle(art);
    this.haptics.success();
    this.notify(`Newsletter "${art.title}" importada.`);
    return art;
  
    } finally { this.otaActions--; }
  }

  async exportOutputRssFile(title = 'Fuentra · Feed seleccionado'): Promise<void> {
    this.otaActions++;
    try {
    const items = this.filteredArticles();
    const xml = generateOutputRss(title, items);
    await this.files.exportText(`fuentra-feed-${toLocalDayKey()}.xml`, xml, 'application/rss+xml', 'Exportar Output RSS');
    this.notify(`Output RSS 2.0 exportado (${items.length} artículos).`);
  
    } finally { this.otaActions--; }
  }

  async exportOutputJsonFeedFile(title = 'Fuentra · JSON Feed'): Promise<void> {
    this.otaActions++;
    try {
    const items = this.filteredArticles();
    const json = generateOutputJsonFeed(title, items);
    await this.files.exportText(`fuentra-feed-${toLocalDayKey()}.json`, json, 'application/feed+json', 'Exportar JSON Feed');
    this.notify(`Output JSON Feed 1.1 exportado (${items.length} artículos).`);
  
    } finally { this.otaActions--; }
  }

  async exportDigestMarkdownFile(title = 'Boletín de lectura · Fuentra'): Promise<void> {
    this.otaActions++;
    try {
    const items = this.filteredArticles();
    const md = generateDigestMarkdown(title, items, this.feedMap());
    await this.files.exportText(`fuentra-boletin-${toLocalDayKey()}.md`, md, 'text/markdown', 'Exportar Boletín Markdown');
    this.notify(`Boletín Markdown exportado (${items.length} artículos).`);
  
    } finally { this.otaActions--; }
  }

  async copyArticleMarkdown(article: Article): Promise<void> {
    this.otaActions++;
    try {
    const feedTitle = this.feedMap().get(article.feedId)?.customTitle || this.feedMap().get(article.feedId)?.title || 'Fuente';
    const md = articleToMarkdown(article, feedTitle);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(md);
      this.haptics.success();
      this.notify('Artículo copiado en Markdown (listo para Obsidian/Notion/Markora).');
    } else {
      await this.files.exportText(`${article.id}.md`, md, 'text/markdown', article.title);
    }
  
    } finally { this.otaActions--; }
  }

  private async mergeParsedItems(feed: Feed, items: ReturnType<typeof parseFeed>['items']): Promise<number> {
    this.otaActions++;
    try {
    const existingByGuid = new Map(
      this.articles()
        .filter((a) => a.feedId === feed.id)
        .map((a) => [a.guid, a])
    );
    const activeRules = this.rules();
    const now = new Date().toISOString();
    const toAdd: Article[] = [];
    const toUpdate: Article[] = [];

    for (const item of items.slice(0, feedLimit(feed.maxItems,this.settings().maxItemsPerFeed))) {
      const prev = existingByGuid.get(item.guid);
      if (prev) {
        const refreshed=refreshFeedArticle(prev,item,now);
        if(refreshed){
          toUpdate.push(refreshed);
          existingByGuid.set(item.guid,refreshed);
        }
        continue;
      }
      const base: Article = {
        id: makeId('art'),
        feedId: feed.id,
        guid: item.guid,
        title: item.title,
        link: item.link,
        author: item.author,
        summary: item.summary,
        contentHtml: item.contentHtml,
        imageUrl: item.imageUrl,
        enclosure: item.enclosure,
        categories: item.categories,
        publishedAt: item.publishedAt,
        fetchedAt: now,
        readingMinutes: estimateReadingMinutes(item.contentHtml || item.summary),
        read: false,
        bookmarked: false,
        queued: false,
        priority: false,
        muted: false,
        autoTags: []
      };
      const evalRes = evaluateRules(base, activeRules);
      const created: Article = {
        ...base,
        muted: evalRes.muted,
        priority: evalRes.priority,
        bookmarked: evalRes.bookmarked,
        queued: evalRes.queued,
        read: evalRes.markRead,
        readAt: evalRes.markRead ? now : undefined,
        autoTags: evalRes.autoTags
      };
      existingByGuid.set(item.guid, created);
      toAdd.push(created);
    }

    if (toAdd.length || toUpdate.length) {
      const updateMap = new Map(toUpdate.map((u) => [u.id, u]));
      this.articles.update((list) => [...toAdd, ...list.map((a) => updateMap.get(a.id) ?? a)]);
      await this.repo.putArticles([...toAdd, ...toUpdate]);
    }
    return toAdd.length;
  
    } finally { this.otaActions--; }
  }

  async updateFeed(feedId: string, patch: Partial<Feed>): Promise<void> {
    this.otaActions++;
    try {
    const prev = this.feeds().find((f) => f.id === feedId);
    if (!prev) return;
    const updated: Feed = { ...prev, ...patch };
    if(patch.basicAuth)feedRequest(updated.url,"",patch.basicAuth,true);
    if(patch.maxItems!==undefined&&(!Number.isSafeInteger(patch.maxItems)||patch.maxItems<0||patch.maxItems>MAX_FEED_LIMIT))throw Error("El límite debe ser 0 (todas, hasta 5000) o un entero de 1 a 5000.");
    this.feeds.update((list) => list.map((f) => (f.id === feedId ? updated : f)));
    await this.repo.putFeed(updated);
    this.notify('Fuente actualizada.');
  
    } finally { this.otaActions--; }
  }

  async deleteFeed(feedId: string): Promise<void> {
    this.otaActions++;
    try {
    const feed = this.feeds().find((f) => f.id === feedId);
    if (!feed) return;
    const removedArticles = this.articles().filter((a) => a.feedId === feedId);
    this.feeds.update((list) => list.filter((f) => f.id !== feedId));
    this.articles.update((list) => list.filter((a) => a.feedId !== feedId));
    if (this.selectedFeedId() === feedId) this.selectedFeedId.set(null);
    await this.repo.deleteFeed(feedId);
    this.haptics.warn();
    this.notify(`Fuente "${feed.customTitle || feed.title}" eliminada.`, async () => {
      this.feeds.update((list) => [...list, feed]);
      this.articles.update((list) => [...removedArticles, ...list]);
      await this.repo.putFeed(feed);
      await this.repo.putArticles(removedArticles);
    });
  
    } finally { this.otaActions--; }
  }

  // Smart Rules
  async saveRule(rule: Omit<FeedRule, 'id' | 'createdAt'> & { id?: string }): Promise<void> {
    this.otaActions++;
    try {
    const saved: FeedRule = {
      id: rule.id ?? makeId('rule'),
      name: rule.name.trim() || rule.pattern.trim(),
      pattern: rule.pattern.trim(),
      field: rule.field,
      action: rule.action,
      tagValue: rule.tagValue?.trim() || undefined,
      feedId: rule.feedId || undefined,
      enabled: rule.enabled,
      createdAt: new Date().toISOString()
    };
    const exists = this.rules().some((r) => r.id === saved.id);
    this.rules.update((list) => (exists ? list.map((r) => (r.id === saved.id ? saved : r)) : [saved, ...list]));
    await this.repo.putRule(saved);
    await this.reapplyRulesToArticles();
    this.haptics.success();
    this.notify('Regla guardada y aplicada.');
  
    } finally { this.otaActions--; }
  }

  async toggleRule(id: string): Promise<void> {
    this.otaActions++;
    try {
    const rule = this.rules().find((r) => r.id === id);
    if (!rule) return;
    const updated = { ...rule, enabled: !rule.enabled };
    this.rules.update((list) => list.map((r) => (r.id === id ? updated : r)));
    await this.repo.putRule(updated);
    await this.reapplyRulesToArticles();
  
    } finally { this.otaActions--; }
  }

  async deleteRule(id: string): Promise<void> {
    this.otaActions++;
    try {
    this.rules.update((list) => list.filter((r) => r.id !== id));
    await this.repo.deleteRule(id);
    await this.reapplyRulesToArticles();
    this.notify('Regla eliminada.');
  
    } finally { this.otaActions--; }
  }

  private async reapplyRulesToArticles(): Promise<void> {
    this.otaActions++;
    try {
    const rules = this.rules();
    const now = new Date().toISOString();
    const changed: Article[] = [];
    const next = this.articles().map((a) => {
      const ev = evaluateRules(a, rules);
      const bookmarked = a.bookmarked || ev.bookmarked;
      const queued = a.queued || ev.queued;
      const read = a.read || ev.markRead;
      if (
        a.muted !== ev.muted ||
        a.priority !== ev.priority ||
        a.bookmarked !== bookmarked ||
        a.queued !== queued ||
        a.read !== read ||
        a.autoTags.join('|') !== ev.autoTags.join('|')
      ) {
        const u: Article = {
          ...a,
          muted: ev.muted,
          priority: ev.priority,
          bookmarked,
          queued,
          read,
          readAt: read ? a.readAt ?? now : a.readAt,
          autoTags: ev.autoTags
        };
        changed.push(u);
        return u;
      }
      return a;
    });
    if (changed.length) {
      this.articles.set(next);
      await this.repo.putArticles(changed);
    }
  
    } finally { this.otaActions--; }
  }

  // Reading Notes & Highlights
  async addNote(article: Article, quote: string, comment: string): Promise<void> {
    this.otaActions++;
    try {
    const feed = this.feedMap().get(article.feedId);
    const now = new Date().toISOString();
    const note: ReadingNote = {
      id: makeId('note'),
      articleId: article.id,
      articleTitle: article.title,
      feedTitle: feed?.customTitle || feed?.title || 'Fuente',
      quote: quote.trim(),
      comment: comment.trim(),
      createdAt: now,
      updatedAt: now
    };
    this.notes.update((list) => [note, ...list]);
    await this.repo.putNote(note);
    this.haptics.success();
    this.notify('Nota guardada en tu Cuaderno.');
  
    } finally { this.otaActions--; }
  }

  async deleteNote(id: string): Promise<void> {
    this.otaActions++;
    try {
    const prev = this.notes().find((n) => n.id === id);
    if (!prev) return;
    this.notes.update((list) => list.filter((n) => n.id !== id));
    await this.repo.deleteNote(id);
    this.notify('Nota eliminada.', async () => {
      this.notes.update((list) => [prev, ...list]);
      await this.repo.putNote(prev);
    });
  
    } finally { this.otaActions--; }
  }

  // OPML, Markdown & JSON Backups
  async importOpmlText(xml: string): Promise<number> {
    this.otaActions++;
    try {
    const entries = parseOpml(xml);
    // Fail before any write if a new OPML URL includes credentials.
    for(const entry of entries)safeFeedUrl(entry.url);
    const existingUrls = new Set(this.feeds().map((f) => f.url.toLowerCase()));
    const now = new Date().toISOString();
    const added: Feed[] = [];
    for (const item of entries) {
      if (existingUrls.has(item.url.toLowerCase())) continue;
      existingUrls.add(item.url.toLowerCase());
      added.push({
        id: makeId('feed'),
        url: item.url,
        siteUrl: item.siteUrl || item.url,
        title: item.title,
        description: '',
        folder: item.folder || 'General',
        color: FEED_COLORS[(this.feeds().length + added.length) % FEED_COLORS.length],
        format: 'rss',
        autoFullText: false,
        notificationsEnabled: false,
        syncEnabled: true,
        maxItems: this.settings().maxItemsPerFeed ?? NEW_FEED_LIMIT,
        lastSyncedAt: null,
        lastError: null,
        createdAt: now
      });
    }
    if (added.length) {
      this.feeds.update((list) => [...list, ...added]);
      await this.repo.putFeeds(added);
    }
    this.haptics.success();
    this.notify(`OPML importado: ${added.length} fuentes nuevas.`);
    return added.length;
  
    } finally { this.otaActions--; }
  }

  async exportOpmlFile(): Promise<void> {
    this.otaActions++;
    try {
    const xml = exportOpml(this.feeds());
    await this.files.exportText(`fuentra-fuentes-${toLocalDayKey()}.opml`, xml, 'application/xml', 'Exportar OPML');
    this.notify('Archivo OPML 2.0 exportado.');
  
    } finally { this.otaActions--; }
  }

  async exportNotesMarkdownFile(): Promise<void> {
    this.otaActions++;
    try {
    const md = exportNotesToMarkdown(this.notes());
    await this.files.exportText(`fuentra-notas-${toLocalDayKey()}.md`, md, 'text/markdown', 'Exportar notas Markdown');
    this.notify('Cuaderno exportado en Markdown.');
  
    } finally { this.otaActions--; }
  }

  async exportBackupFile(): Promise<void> {
    this.otaActions++;
    try {
    const payload: BackupPayload = {
      schemaVersion: 1,
      app: 'fuentra',
      exportedAt: new Date().toISOString(),
      feeds: this.feeds(),
      articles: this.articles(),
      rules: this.rules(),
      notes: this.notes(),
      readLog: this.readLog(),
      savedSearches: this.savedSearches(),
      settings: this.settings()
    };
    await this.files.exportText(
      `fuentra-respaldo-${toLocalDayKey()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
      'Exportar respaldo Fuentra'
    );
    this.notify('Respaldo JSON exportado.');
  
    } finally { this.otaActions--; }
  }

  async restoreBackupText(raw: string): Promise<void> {
    this.otaActions++;
    try {
    const payload = parseBackup(raw);
    await this.repo.replaceAll(payload);
    this.feeds.set(payload.feeds);
    this.articles.set(payload.articles);
    this.rules.set(payload.rules);
    this.notes.set(payload.notes);
    this.readLog.set(payload.readLog);
    this.savedSearches.set(payload.savedSearches ?? []);
    this.settings.set(payload.settings);
    this.theme.apply(payload.settings.theme,payload.settings.accent);
    this.theme.applyCustomCss(payload.settings.customCss);
    this.haptics.success();
    this.notify(`Respaldo restaurado (${payload.feeds.length} fuentes, ${payload.articles.length} artículos).`);
  
    } finally { this.otaActions--; }
  }

  async clearAllLocalData(): Promise<void> {
    this.otaActions++;
    try {
    await this.repo.clearAll();
    this.feeds.set([]);
    this.articles.set([]);
    this.rules.set([]);
    this.notes.set([]);
    this.readLog.set([]);
    this.savedSearches.set([]);
    this.activeArticleId.set(null);
    this.notify('Todos los datos locales fueron borrados.');
  
    } finally { this.otaActions--; }
  }

  async reloadStarterPack(): Promise<void> {
    this.otaActions++;
    try {
    const starter = buildStarterBundle();
    const existingIds = new Set(this.feeds().map((f) => f.id));
    const newFeeds = starter.feeds.filter((f) => !existingIds.has(f.id));
    const existingArtIds = new Set(this.articles().map((a) => a.id));
    const newArticles = starter.articles.filter((a) => !existingArtIds.has(a.id));
    if (newFeeds.length) {
      this.feeds.update((l) => [...l, ...newFeeds]);
      await this.repo.putFeeds(newFeeds);
    }
    if (newArticles.length) {
      this.articles.update((l) => [...newArticles, ...l]);
      await this.repo.putArticles(newArticles);
    }
    this.notify('Paquete editorial de ejemplo cargado.');
  
    } finally { this.otaActions--; }
  }
}
