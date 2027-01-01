import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
const store=process.env.STORE_WEB??process.env.RUNNER_TEMP+'/fuentra-output/store';
const pages=process.env.PAGES_WEB??process.env.RUNNER_TEMP+'/fuentra-output/pages';
const legacy=process.env.LEGACY_WEB;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json'};
let base=legacy??store,bodyRevision=0;
const rssFixture=()=>'<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Laboratorio RSS 266</title><link>https://fixture.example/</link>'+Array.from({length:266},(_,i)=>'<item><guid>fixture-'+i+'</guid><title>Fixture '+i+'</title><link>https://fixture.example/'+i+'</link><description>Resumen '+i+'</description><author>Editorial QA</author><category>Web</category><media:content url="https://fixture.example/img.webp" medium="image"/><content:encoded><![CDATA[<pre><code>&lt;button&gt;v'+bodyRevision+'&lt;/button&gt;</code></pre>]]></content:encoded></item>').join('')+'</channel></rss>';
const serve=(root,prefix)=>new Promise(resolve=>{
 const server=http.createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://localhost');if(u.pathname===prefix.slice(0,-1)){res.writeHead(308,{Location:prefix});return res.end();}
   if(!u.pathname.startsWith(prefix))return res.writeHead(404).end();
   if(u.pathname===prefix+'fixture-feed.xml'){res.writeHead(200,{'Content-Type':'application/rss+xml','Cache-Control':'no-store'});return res.end(rssFixture());}
   const relative=u.pathname.slice(prefix.length)||'index.html';const f=path.resolve(root(),relative);if(!f.startsWith(path.resolve(root())+path.sep))return res.writeHead(404).end();
   const bytes=await fs.readFile(f);res.writeHead(200,{'Content-Type':mime[path.extname(f)]??'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);
  }catch{res.writeHead(404).end();}
 });server.listen(0,'127.0.0.1',()=>resolve({server,url:'http://127.0.0.1:'+server.address().port+prefix}));
});
const a=await serve(()=>base,'/apps/fuentra/'),b=await serve(()=>pages,'/Fuentra/');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:['--no-sandbox']});
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
let errors=[],network=[];await ctx.route('**/*',route=>{const u=new URL(route.request().url());if(u.hostname==='127.0.0.1')return route.continue();network.push(u.origin);return route.abort();});
const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
const nav=async(p,id)=>p.locator('.mobile-nav [data-nav='+id+']').click();
const wait=async(p,sel)=>p.locator(sel).first().waitFor({state:'visible'});
const db=async(p)=>p.evaluate(async()=>new Promise((resolve,reject)=>{
 const r=indexedDB.open('fuentra_local_db');r.onerror=()=>reject(r.error);r.onsuccess=()=>{
  const d=r.result,names=[...d.objectStoreNames],tx=d.transaction(names,'readonly'),out={version:d.version};
  for(const n of names){const req=tx.objectStore(n).getAll();req.onsuccess=()=>out[n]=req.result;}
  tx.oncomplete=()=>{d.close();resolve(out)};tx.onerror=()=>reject(tx.error);
 };
}));
const check=(p,op)=>{assert(p,op);console.log('PASS',op);};
try{
 await page.goto(a.url);await wait(page,'.art-open');
 if(legacy){
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await page.reload();await wait(page,'.art-open');
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await page.evaluate(async()=>{const c=await caches.open('cocivanta-assets-unrelated-sentinel');await c.put('/unrelated-marker',new Response('other app'));});
 }
 await page.locator('.art-open').first().click();await wait(page,'.art-title');
 const title=await page.locator('.art-title').innerText();
 await page.locator('[aria-label="Guardar en favoritos"]').click();
 await page.locator('[aria-label="Guardar cita o nota"]').click();
 await page.locator('textarea[placeholder^=Tu]').fill('Nota de migración QA');
 await page.getByRole('button',{name:'Guardar nota',exact:true}).click();
 await page.locator('[aria-label="Volver a la lista"]').click();
 // Legacy nav has no test attributes: locate visible user labels.
 await page.locator('.mobile-nav button').filter({hasText:'Ajustes'}).click();
 await page.getByRole('button',{name:'Sepia',exact:true}).click();
 await page.waitForFunction(()=>document.documentElement.dataset.theme==='sepia');
 const before=await db(page);
 check(before.version===20&&Object.keys(before).length===8,'IndexedDB Dexie schema 2, seven tables');
 check(before.notes.some(n=>n.comment==='Nota de migración QA'),'real note persisted');
 check(before.articles.some(n=>n.title===title&&n.bookmarked),'favorite persisted');
 if(legacy){
  base=store;
  await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update();});
  await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting);
  await page.close();
  const p=await ctx.newPage();await p.goto(a.url);await wait(p,'[data-article-id] .art-open');
  // Closing the last client permits standard worker activation; no forced skipWaiting.
  await p.waitForFunction(async()=>{const keys=await caches.keys();return keys.some(k=>k.startsWith('fuentra-assets-'))&&!!navigator.serviceWorker.controller;});
  check(await p.evaluate(async()=>!!(await (await caches.open('cocivanta-assets-unrelated-sentinel')).match('/unrelated-marker'))),'new Fuentra worker leaves Cocivanta cache untouched');
  const after=await db(p);assert.deepEqual(after,before);console.log('PASS legacy→Store same-origin exact seven tables, theme & notes');
  await p.close();
 } else await page.close();
 const p=await ctx.newPage();await p.goto(a.url);await wait(p,'[data-article-id] .art-open');
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await nav(p,'notes');check(await p.locator('fn-notes').innerText().then(x=>x.includes('Nota de migración QA')),'Store note remains visible');
 await nav(p,'settings');
 const download=p.waitForEvent('download');await p.getByRole('button',{name:'Exportar respaldo JSON'}).click();const f=await download;const backup=JSON.parse(await fs.readFile(await f.path(),'utf8'));
 check(backup.app==='fuentra'&&backup.notes.some(n=>n.comment==='Nota de migración QA'),'real JSON backup');
 check(await p.locator('[data-ota-check]').count()===0,'web never exposes native OTA');
 await ctx.setOffline(true);await p.reload();await wait(p,'[data-article-id] .art-open');await nav(p,'notes');check(await p.locator('fn-notes').innerText().then(x=>x.includes('Nota de migración QA')),'offline Store shell and records');await ctx.setOffline(false);
 const other=await ctx.newPage();await other.goto(b.url);await wait(other,'[data-article-id] .art-open');const fresh=await db(other);check(!fresh.notes.some(n=>n.comment==='Nota de migración QA'),'separate Pages origin does not silently access Store library');
 await nav(other,'settings');await other.locator('input[type=file][accept*="json"]').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await other.waitForFunction(()=>document.body.innerText.includes('Respaldo restaurado'));
 const restored=await db(other);for(const k of ['feeds','articles','rules','notes','readLog','savedSearches'])assert.deepEqual(restored[k],before[k]);assert.deepEqual(restored.settings,[{groupBy:'none',...before.settings[0]}]);console.log('PASS real cross-origin JSON backup restores all seven tables');
 // Real local 266-item RSS import, then synchronization of body-only changes.
 await other.locator('label.toggle-line').filter({hasText:'Mostrar imágenes'}).locator('input').uncheck();
 await other.getByRole('button',{name:'Todas (máx. 5000)',exact:true}).click();
 await nav(other,'sources');await other.locator('fn-sources .head-btns button').last().click();
 await other.locator('input[placeholder^="https://blog"]').fill(b.url+'fixture-feed.xml');
 await other.getByRole('button',{name:'Suscribir fuente',exact:true}).click();
 const row=other.locator('.feed-item').filter({hasText:'Laboratorio RSS 266'});await row.waitFor();
 await other.waitForFunction(()=>document.body.innerText.includes('266 consideradas de 266 ofrecidas'));
 let rssDb=await db(other),feed=rssDb.feeds.find(f=>f.title==='Laboratorio RSS 266');
 check(feed.maxItems===0&&rssDb.articles.filter(a=>a.feedId===feed.id).length===266,'real UI imports all 266 entries at all (max5000) selection');
 check(rssDb.articles.find(a=>a.guid==='fixture-0').contentHtml.includes('&lt;button&gt;v0&lt;/button&gt;'),'CDATA code kept literal in real DB');
 bodyRevision=1;await row.locator('[aria-label="Sincronizar esta fuente"]').click();
 await other.waitForFunction(()=>document.body.innerText.includes('0 nuevos de 266 ofrecidos'));
 rssDb=await db(other);check(rssDb.articles.find(a=>a.guid==='fixture-0').contentHtml.includes('&lt;button&gt;v1&lt;/button&gt;'),'same title/summary RSS body change persists');
 await row.locator('[aria-label="Editar fuente"]').click();await row.locator('input[type=number]').fill('150');await row.getByRole('button',{name:'Guardar cambios'}).click();
 await row.locator('[aria-label="Sincronizar esta fuente"]').click();
 await other.waitForFunction(()=>document.body.innerText.includes('150 consideradas de 266 ofrecidas'));
 check(await row.innerText().then(v=>v.includes('Límite aplicado')),'visible per-feed truncation report');
 rssDb=await db(other);check(rssDb.articles.filter(a=>a.feedId===feed.id).length===266,'changing fetch limit does not delete already saved articles');
 await row.locator('[aria-label="Editar fuente"]').click();await row.locator('input[type=password]').fill('qa:secret');await row.getByRole('button',{name:'Guardar cambios'}).click();
 await other.waitForFunction(()=>document.body.innerText.includes('HTTPS directo'));
 rssDb=await db(other);check(!rssDb.feeds.find(f=>f.id===feed.id).basicAuth,'HTTP Basic credential rejected before persistence');
 await nav(other,'settings');await other.locator('textarea[placeholder^=".fn-prose"]').fill('.fn-prose { background: u/**/rl(https://blocked.example/secret); }');
 await other.getByRole('button',{name:'Aplicar CSS'}).click();await other.waitForFunction(()=>document.body.innerText.includes('CSS no aplicado'));
 check(await other.evaluate(()=>!document.getElementById('fuentra-user-custom-css')),'malicious CSS rejected before DOM insertion');
 await other.locator('textarea[placeholder^=".fn-prose"]').fill('.fn-prose { line-height: 1.65; }');
 await other.getByRole('button',{name:'Aplicar CSS'}).click();
 await other.waitForFunction(()=>document.getElementById('fuentra-user-custom-css')?.textContent.includes('line-height'));
 check((await db(other)).settings[0].customCss.includes('line-height'),'safe custom CSS still persists and applies');
 for(const width of [320,390,768,1024,1440])for(const color of ['light','dark']){
  const c=await browser.newContext({viewport:{width,height:844},hasTouch:width<=768,isMobile:width<=768,colorScheme:color});const t=await c.newPage();t.on('pageerror',e=>errors.push(String(e)));
  await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await t.goto(b.url);await wait(t,'[data-article-id] .art-open');
  check(await t.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'viewport '+width+' '+color+' no page overflow');
  await t.locator('.art-open').first().click();await wait(t,'.art-title');
  check(await t.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'reader '+width+' '+color+' no page overflow');
  if(width<=768){const rect=await t.locator('[aria-label="Guardar en favoritos"]').boundingBox();check(rect.width>=47.5&&rect.height>=47.5,'reader touch target '+width+' '+color);}
  if(process.env.QA_CAPTURE){await fs.mkdir(process.env.QA_CAPTURE,{recursive:true});await t.screenshot({path:path.join(process.env.QA_CAPTURE,width+'-'+color+'.png')});}
  await c.close();
 }
 check(errors.length===0,'no JS exceptions');check(network.length===0,'no remote automatic request from starter library');
 console.log('Fuentra migration browser QA PASSED');
}finally{await browser.close();await Promise.all([new Promise(r=>a.server.close(r)),new Promise(r=>b.server.close(r))]);}
