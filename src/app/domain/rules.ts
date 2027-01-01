import { normalizeText, stripHtml } from './feed-parser.ts';
import type { Article, FeedRule } from './models.ts';

export interface RuleEvaluation {
  muted: boolean;
  priority: boolean;
  bookmarked: boolean;
  queued: boolean;
  markRead: boolean;
  autoTags: string[];
}

export function matchesRule(article: Pick<Article, 'feedId' | 'title' | 'summary' | 'contentHtml' | 'author'>, rule: FeedRule): boolean {
  if (!rule.enabled) return false;
  if (rule.feedId && rule.feedId !== article.feedId) return false;
  const keywords = rule.pattern
    .split(',')
    .map((k) => normalizeText(k))
    .filter(Boolean);
  if (keywords.length === 0) return false;

  let haystack = '';
  if (rule.field === 'title') {
    haystack = normalizeText(article.title);
  } else if (rule.field === 'author') {
    haystack = normalizeText(article.author);
  } else if (rule.field === 'content') {
    haystack = normalizeText(article.summary + ' ' + stripHtml(article.contentHtml));
  } else {
    haystack = normalizeText(article.title + ' ' + article.author + ' ' + article.summary + ' ' + stripHtml(article.contentHtml));
  }

  return keywords.some((kw) => haystack.includes(kw));
}

export function evaluateRules(
  article: Pick<Article, 'feedId' | 'title' | 'summary' | 'contentHtml' | 'author'>,
  rules: readonly FeedRule[]
): RuleEvaluation {
  let muted = false;
  let priority = false;
  let bookmarked = false;
  let queued = false;
  let markRead = false;
  const tagSet = new Set<string>();

  for (const rule of rules) {
    if (!matchesRule(article, rule)) continue;
    if (rule.action === 'mute') muted = true;
    else if (rule.action === 'priority') priority = true;
    else if (rule.action === 'bookmark') bookmarked = true;
    else if (rule.action === 'queue') queued = true;
    else if (rule.action === 'markRead') markRead = true;
    else if (rule.action === 'tag' && rule.tagValue?.trim()) {
      tagSet.add(rule.tagValue.trim());
    }
  }

  return { muted, priority, bookmarked, queued, markRead, autoTags: [...tagSet] };
}

export function getIdsAboveOrBelow(
  orderedIds: readonly string[],
  pivotId: string,
  direction: 'above' | 'below'
): string[] {
  const idx = orderedIds.indexOf(pivotId);
  if (idx === -1) return [];
  return direction === 'above' ? orderedIds.slice(0, idx + 1) : orderedIds.slice(idx);
}
