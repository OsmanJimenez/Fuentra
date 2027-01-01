export type ThemeMode = 'system' | 'light' | 'sepia' | 'dark' | 'oled';
export type AccentPalette = 'vermilion' | 'cobalt' | 'emerald' | 'amber' | 'plum' | 'slate';
export type ViewDensity = 'hero' | 'magazine' | 'grid' | 'editorial' | 'compact';
export type ReaderFont = 'serif' | 'sans' | 'humanist' | 'dyslexia' | 'mono';
export type ReaderAlign = 'left' | 'justify';
export type OpenMode = 'reader' | 'fulltext' | 'web';
export type TimeRangeFilter = 'all' | '24h' | '7d' | '30d';
export type SmartView = 'all' | 'unread' | 'priority' | 'saved' | 'queue' | 'recent';
export type SortOrder = 'newest' | 'oldest';
export type GroupByMode = 'none' | 'date' | 'feed';
export type RuleField = 'any' | 'title' | 'content' | 'author';
export type RuleAction = 'mute' | 'priority' | 'bookmark' | 'queue' | 'markRead' | 'tag';

export interface Enclosure {
  url: string;
  type: string;
  length?: number;
  title?: string;
}

export interface Feed {
  id: string;
  url: string;
  siteUrl: string;
  title: string;
  customTitle?: string;
  description: string;
  folder: string;
  color: string;
  format: 'rss' | 'atom' | 'json' | 'local' | 'web';
  autoFullText: boolean;
  defaultOpenMode?: OpenMode;
  basicAuth?: string; // optional "user:pass" for password-protected feeds (stored locally only)
  lastPageHash?: string; // used by Web Page Change Tracker ("web" feeds)
  notificationsEnabled: boolean;
  syncEnabled: boolean;
  maxItems: number;
  lastImportOffered?: number;
  lastImportProcessed?: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
}

export interface ArticleRevision {
  savedAt: string;
  title: string;
  summary: string;
}

export interface Article {
  id: string;
  feedId: string;
  guid: string;
  title: string;
  link: string;
  author: string;
  summary: string;
  contentHtml: string;
  fullTextHtml?: string;
  imageUrl?: string;
  enclosure?: Enclosure;
  categories: string[];
  publishedAt: string;
  fetchedAt: string;
  readingMinutes: number;
  read: boolean;
  readAt?: string;
  bookmarked: boolean;
  queued: boolean;
  priority: boolean;
  muted: boolean;
  autoTags: string[];
  userTags?: string[];
  editHistory?: ArticleRevision[];
}

export interface FeedRule {
  id: string;
  name: string;
  pattern: string;
  field: RuleField;
  action: RuleAction;
  tagValue?: string;
  feedId?: string;
  enabled: boolean;
  createdAt: string;
}

export interface ReadingNote {
  id: string;
  articleId: string;
  articleTitle: string;
  feedTitle: string;
  quote: string;
  comment: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReadLogEntry {
  id: string;
  articleId: string;
  feedId: string;
  day: string; // YYYY-MM-DD
  minutes: number;
  readAt: string;
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  createdAt: string;
}

export interface FeedSettings {
  id: 'main';
  theme: ThemeMode;
  accent: AccentPalette;
  density: ViewDensity;
  sortOrder: SortOrder;
  groupBy: GroupByMode;
  hideDuplicates: boolean;
  readerFont: ReaderFont;
  readerFontSize: number; // 14..26
  readerLineHeight: number; // 1.4..2.1
  readerWidth: 'narrow' | 'normal' | 'wide';
  readerAlign: ReaderAlign;
  defaultOpenMode: OpenMode;
  showExcerpts: boolean;
  showReadingTime: boolean;
  showTagsInList: boolean;
  highlightKeywords: string[];
  customCss: string;
  haptics: boolean;
  wifiOnlySync: boolean;
  syncIntervalMinutes: number;
  maxItemsPerFeed: number;
  markReadOnScroll: boolean;
  showImages: boolean;
  corsRelayUrl: string; // empty by default (0 external calls unless user configures)
  ttsRate: number;
  starterLoaded: boolean;
}

export const DEFAULT_SETTINGS: FeedSettings = {
  id: 'main',
  theme: 'system',
  accent: 'vermilion',
  density: 'hero',
  sortOrder: 'newest',
  groupBy: 'none',
  hideDuplicates: true,
  readerFont: 'serif',
  readerFontSize: 18,
  readerLineHeight: 1.7,
  readerWidth: 'normal',
  readerAlign: 'left',
  defaultOpenMode: 'reader',
  showExcerpts: true,
  showReadingTime: true,
  showTagsInList: true,
  highlightKeywords: [],
  customCss: '',
  haptics: true,
  wifiOnlySync: false,
  syncIntervalMinutes: 60,
  maxItemsPerFeed: 0,
  markReadOnScroll: false,
  showImages: true,
  corsRelayUrl: '',
  ttsRate: 1.0,
  starterLoaded: false
};

export interface BackupPayload {
  schemaVersion: 1;
  app: 'fuentra';
  exportedAt: string;
  feeds: Feed[];
  articles: Article[];
  rules: FeedRule[];
  notes: ReadingNote[];
  readLog: ReadLogEntry[];
  savedSearches?: SavedSearch[];
  settings: FeedSettings;
}

export interface ParsedFeed {
  format: 'rss' | 'atom' | 'json';
  title: string;
  siteUrl: string;
  description: string;
  items: ParsedFeedItem[];
}

export interface ParsedFeedItem {
  guid: string;
  title: string;
  link: string;
  author: string;
  summary: string;
  contentHtml: string;
  imageUrl?: string;
  enclosure?: Enclosure;
  categories: string[];
  publishedAt: string;
}
