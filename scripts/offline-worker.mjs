import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,relative} from 'node:path';
import {createHash} from 'node:crypto';
/** App-local cache of the exact public build, no remote data and no global Store scope. */
export function writeOfflineWorker(out){
 const files=[];function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())walk(p);else if(e.isFile()&&!e.name.endsWith('.map')&&e.name!=='offline-worker.js')files.push(relative(out,p).replaceAll('\\','/'));}}
 walk(out);files.sort();if(!files.includes('index.html'))throw Error('Missing canonical HTML');const h=createHash('sha256').update('fuentra-offline-canonical-v3\0');for(const f of files){h.update(f);h.update(readFileSync(join(out,f)));}const scopeKey=createHash('sha256').update(readFileSync(join(out,'index.html')).toString().match(/<base href="([^"]+)"/)?.[1]??'/').digest('hex').slice(0,12);const key='fuentra-assets-'+scopeKey+'-'+h.digest('hex').slice(0,24);
 const worker=`'use strict';
const KEY=${JSON.stringify(key)}, FILES=${JSON.stringify(files.map(f=>f==='index.html'?'':f))}, SCOPE=new URL(self.registration.scope);
const absolute=f=>new URL(f,SCOPE).href;
// Cloudflare canonicalizes /index.html to the trailing-slash URL. Cache the
// canonical scope directly; redirected responses cannot satisfy an offline
// navigation request (redirect mode manual). Reject any redirected asset.
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(KEY);
 try{
  await cache.addAll(FILES.map(f=>new Request(absolute(f),{cache:'reload',redirect:'error',credentials:'same-origin'})));
  const html=await cache.match(SCOPE.href);
  if(!html||html.redirected||html.status!==200||!html.headers.get('Content-Type')?.includes('text/html'))throw Error('Canonical HTML not cacheable');
 }catch(e){await caches.delete(KEY);throw e;}
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith(KEY.slice(0,'fuentra-assets-'.length+12+1))&&name!==KEY)await caches.delete(name);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==SCOPE.origin||!u.pathname.startsWith(SCOPE.pathname))return;
 if(r.mode==='navigate'){if(u.pathname!==SCOPE.pathname)return;event.respondWith(fetch(r).catch(async()=>{const hit=await caches.match(SCOPE.href,{cacheName:KEY});return hit??Response.error()}));return;}
 event.respondWith((async()=>{return await caches.match(r,{cacheName:KEY})||fetch(r)})());
});
`;writeFileSync(join(out,'offline-worker.js'),worker);
 console.log('Cache offline del build:',files.length,'archivos; scope propio.');
}
