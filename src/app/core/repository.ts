import Dexie, { type Table } from 'dexie';
import {
  DEFAULT_SETTINGS,
  type Article,
  type BackupPayload,
  type Feed,
  type FeedRule,
  type FeedSettings,
  type ReadLogEntry,
  type ReadingNote,
  type SavedSearch
} from '../domain/models';

class FuentraDb extends Dexie {
  feeds!: Table<Feed, string>;
  articles!: Table<Article, string>;
  rules!: Table<FeedRule, string>;
  notes!: Table<ReadingNote, string>;
  readLog!: Table<ReadLogEntry, string>;
  savedSearches!: Table<SavedSearch, string>;
  settings!: Table<FeedSettings, string>;

  constructor() {
    super('fuentra_local_db');
    this.version(1).stores({
      feeds: 'id, url, folder',
      articles: 'id, feedId, guid, publishedAt, read, bookmarked, queued, priority, muted',
      rules: 'id, enabled, action',
      notes: 'id, articleId, createdAt',
      readLog: 'id, day, feedId, articleId',
      settings: 'id'
    });
    this.version(2).stores({
      feeds: 'id, url, folder',
      articles: 'id, feedId, guid, publishedAt, read, bookmarked, queued, priority, muted',
      rules: 'id, enabled, action',
      notes: 'id, articleId, createdAt',
      readLog: 'id, day, feedId, articleId',
      savedSearches: 'id, createdAt',
      settings: 'id'
    });
  }
}

export class FuentraRepository {
  private readonly db = new FuentraDb();

  async loadAll(): Promise<{
    feeds: Feed[];
    articles: Article[];
    rules: FeedRule[];
    notes: ReadingNote[];
    readLog: ReadLogEntry[];
    savedSearches: SavedSearch[];
    settings: FeedSettings;
  }> {
    const [feeds, articles, rules, notes, readLog, savedSearches, rawSettings] = await Promise.all([
      this.db.feeds.toArray(),
      this.db.articles.toArray(),
      this.db.rules.toArray(),
      this.db.notes.toArray(),
      this.db.readLog.toArray(),
      this.db.savedSearches.toArray(),
      this.db.settings.get('main')
    ]);
    return {
      feeds,
      articles,
      rules,
      notes,
      readLog,
      savedSearches,
      settings: { ...DEFAULT_SETTINGS, ...(rawSettings ?? {}), id: 'main' }
    };
  }

  async putSavedSearch(item: SavedSearch): Promise<void> {
    await this.db.savedSearches.put(item);
  }

  async deleteSavedSearch(id: string): Promise<void> {
    await this.db.savedSearches.delete(id);
  }

  async deleteArticlesByIds(ids: string[]): Promise<void> {
    if (ids.length) await this.db.articles.bulkDelete(ids);
  }

  async saveSettings(settings: FeedSettings): Promise<void> {
    await this.db.settings.put({ ...settings, id: 'main' });
  }

  async putFeed(feed: Feed): Promise<void> {
    await this.db.feeds.put(feed);
  }

  async putFeeds(feeds: Feed[]): Promise<void> {
    await this.db.feeds.bulkPut(feeds);
  }

  async deleteFeed(feedId: string): Promise<void> {
    await this.db.transaction('rw', [this.db.feeds, this.db.articles], async () => {
      await this.db.feeds.delete(feedId);
      await this.db.articles.where('feedId').equals(feedId).delete();
    });
  }

  async putArticle(article: Article): Promise<void> {
    await this.db.articles.put(article);
  }

  async putArticles(articles: Article[]): Promise<void> {
    await this.db.articles.bulkPut(articles);
  }

  async putRule(rule: FeedRule): Promise<void> {
    await this.db.rules.put(rule);
  }

  async deleteRule(id: string): Promise<void> {
    await this.db.rules.delete(id);
  }

  async putNote(note: ReadingNote): Promise<void> {
    await this.db.notes.put(note);
  }

  async deleteNote(id: string): Promise<void> {
    await this.db.notes.delete(id);
  }

  async putReadLog(entry: ReadLogEntry): Promise<void> {
    await this.db.readLog.put(entry);
  }

  async replaceAll(payload: BackupPayload): Promise<void> {
    await this.db.transaction(
      'rw',
      [this.db.feeds, this.db.articles, this.db.rules, this.db.notes, this.db.readLog, this.db.savedSearches, this.db.settings],
      async () => {
        await Promise.all([
          this.db.feeds.clear(),
          this.db.articles.clear(),
          this.db.rules.clear(),
          this.db.notes.clear(),
          this.db.readLog.clear(),
          this.db.savedSearches.clear(),
          this.db.settings.clear()
        ]);
        if (payload.feeds.length) await this.db.feeds.bulkPut(payload.feeds);
        if (payload.articles.length) await this.db.articles.bulkPut(payload.articles);
        if (payload.rules.length) await this.db.rules.bulkPut(payload.rules);
        if (payload.notes.length) await this.db.notes.bulkPut(payload.notes);
        if (payload.readLog.length) await this.db.readLog.bulkPut(payload.readLog);
        if (payload.savedSearches?.length) await this.db.savedSearches.bulkPut(payload.savedSearches);
        await this.db.settings.put({ ...DEFAULT_SETTINGS, ...payload.settings, id: 'main' });
      }
    );
  }

  async clearAll(): Promise<void> {
    await this.db.transaction(
      'rw',
      [this.db.feeds, this.db.articles, this.db.rules, this.db.notes, this.db.readLog, this.db.savedSearches],
      async () => {
        await Promise.all([
          this.db.feeds.clear(),
          this.db.articles.clear(),
          this.db.rules.clear(),
          this.db.notes.clear(),
          this.db.readLog.clear(),
          this.db.savedSearches.clear()
        ]);
      }
    );
  }
}
