import type { Article, ParsedFeedItem } from './models';
export const NEW_FEED_LIMIT=500;
export const MAX_FEED_LIMIT=5000;
export function feedLimit(raw:number|undefined,fallback=NEW_FEED_LIMIT):number{
 return Number.isSafeInteger(raw)&&raw!>0?Math.min(raw!,MAX_FEED_LIMIT):Math.max(1,Math.min(fallback,MAX_FEED_LIMIT));
}
export function refreshFeedArticle(prev:Article,item:ParsedFeedItem,now:string):Article|null{
 const titleChanged=prev.title!==item.title||prev.summary!==item.summary;
 const next={...prev,title:item.title,summary:item.summary,contentHtml:item.contentHtml||prev.contentHtml,
   link:item.link||prev.link,author:item.author||prev.author,imageUrl:item.imageUrl??prev.imageUrl,
   enclosure:item.enclosure??prev.enclosure,categories:item.categories.length?item.categories:prev.categories};
 const contentChanged=JSON.stringify(next)!==JSON.stringify(prev);
 if(!contentChanged)return null;
 return titleChanged?{...next,editHistory:[{savedAt:now,title:prev.title,summary:prev.summary},...(prev.editHistory??[])].slice(0,10)}:next;
}
