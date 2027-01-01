import type { Article, ParsedFeedItem } from './models';
export const NEW_FEED_LIMIT=0;
export const MAX_FEED_LIMIT=5000;
export function feedLimit(raw:number|undefined,fallback=NEW_FEED_LIMIT):number{
 const base=Number.isSafeInteger(fallback)&&fallback>=0?fallback:NEW_FEED_LIMIT;
 const n=Number.isSafeInteger(raw)&&raw!>=0?raw!:base;
 return n===0?MAX_FEED_LIMIT:Math.max(1,Math.min(n,MAX_FEED_LIMIT));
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
