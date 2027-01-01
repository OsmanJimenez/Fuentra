import {test} from 'node:test';import assert from 'node:assert/strict';
import {feedLimit,NEW_FEED_LIMIT,refreshFeedArticle} from '../src/app/domain/feed-retention.ts';
import {buildStarterBundle} from '../src/app/domain/starter-feeds.ts';
test('new feed default includes all 266 blog entries; existing limits preserved',()=>{
 assert.equal(NEW_FEED_LIMIT,0);assert.equal(feedLimit(150),150);assert.equal(feedLimit(300),300);assert.equal(feedLimit(500),500);assert.equal(feedLimit(undefined),5000);assert.equal(feedLimit(0),5000);assert.equal(feedLimit(100000),5000);assert.equal(feedLimit(undefined,Number.NaN),5000);assert.equal(Array.from({length:266}).slice(0,feedLimit(undefined)).length,266);
});
test('a body-only RSS edit refreshes content without discarding preferences or history',()=>{
 const prev=buildStarterBundle().articles[0];const next=refreshFeedArticle(prev,{guid:prev.guid,title:prev.title,link:prev.link,summary:prev.summary,author:prev.author,contentHtml:'<pre><code>&lt;button&gt;</code></pre>',categories:prev.categories,publishedAt:prev.publishedAt},new Date().toISOString());
 assert.ok(next);assert.equal(next?.contentHtml,'<pre><code>&lt;button&gt;</code></pre>');assert.equal(next?.queued,prev.queued);assert.equal(next?.bookmarked,prev.bookmarked);assert.equal(next?.read,prev.read);assert.deepEqual(next?.editHistory,prev.editHistory);
});
