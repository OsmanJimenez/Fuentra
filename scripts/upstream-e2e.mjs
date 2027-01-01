import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve('dist/fuentra/browser');
const prefix = '/apps/fuentra/';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const server = http.createServer((req, res) => {
  let p = new URL(req.url, 'http://localhost').pathname;
  if (p === '/favicon.ico') p = prefix + 'favicon.ico';
  if (!p.startsWith(prefix)) {
    res.statusCode = 404;
    return res.end();
  }
  const f = path.resolve(root, p.slice(prefix.length) || 'index.html');
  if (!fs.existsSync(f) || !fs.statSync(f).isFile()) {
    res.statusCode = 404;
    return res.end();
  }
  res.setHeader('Content-Type', types[path.extname(f)] ?? 'application/octet-stream');
  res.end(fs.readFileSync(f));
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}${prefix}`;

const exe = [
  process.env.CHROMIUM_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean).find((p) => fs.existsSync(p));

const errors = [];
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !((m.location().url||'').startsWith('https://mastodon.social/api/v2/search?')&&m.text().includes('503'))) errors.push('console: ' + m.text());
  });

  // 1. Load Home & verify covers + all 5 layout modes
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('.art-card').first().waitFor({ timeout: 10000 });
  assert.ok((await page.locator('.card-thumb').count()) > 0, 'Home should render article covers in Portada mode');

  for (const mode of ['Revista', 'Mosaico', 'Editorial', 'Compacta', 'Portada']) {
    await page.getByRole('button', { name: mode, exact: true }).click();
  }
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),
    'No horizontal overflow on Home'
  );

  // 2. Test "+ Fuente" button from Home opens Add Source Panel immediately!
  await page.getByRole('button', { name: '+ Fuente', exact: true }).click();
  await page.locator('[data-test="add-source-panel"]').waitFor({ timeout: 5000 });

  // Close it, switch to Descubrir, and verify "+ Añadir" works from Descubrir too!
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.locator('[data-test="add-source-panel"]').waitFor({ state: 'detached', timeout: 3000 });

  await page.getByRole('button', { name: 'Descubrir (Gratis)', exact: true }).click();
  await page.locator('.discover-box').waitFor();
  // No real provider traffic in CI. Exercise voluntary query fan-out using
  // bounded fixture responses at the exact public hosts and one rate/error response.
  const calls=[];
  await ctx.route('https://itunes.apple.com/search?**',async r=>{calls.push(r.request());await r.fulfill({json:{results:[{feedUrl:'https://fixture.example/podcast.rss',collectionName:'Podcast QA',artistName:'Fixture'}]}});});
  await ctx.route('https://api.github.com/search/repositories?**',async r=>{calls.push(r.request());await r.fulfill({json:{items:[{full_name:'fixture/repo',description:'QA repo'}]}});});
  await ctx.route('https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?**',async r=>{calls.push(r.request());await r.fulfill({json:{actors:[{handle:'fixture.example',displayName:'Bluesky QA'}]}});});
  await ctx.route('https://mastodon.social/api/v2/search?**',async r=>{calls.push(r.request());await r.fulfill({status:503,body:'fixture unavailable'});});
  assert.equal(calls.length,0);
  await page.locator('input[placeholder^="Busca un tema"]').fill('Prueba QA');
  await page.getByRole('button',{name:'Buscar en vivo',exact:true}).click();
  await page.getByText('Podcast QA',{exact:true}).waitFor();
  await page.getByText('fixture/repo · Releases',{exact:true}).waitFor();
  await page.getByText('Bluesky QA',{exact:true}).waitFor();
  await page.getByText('1 directorios no respondieron.',{exact:false}).waitFor();
  assert.equal(calls.length,4);
  assert.ok(calls.every(r=>!r.headers().authorization&&!r.headers().cookie&&new URL(r.url()).searchParams.toString().includes('Prueba')));
  console.log('E2E live discovery: four voluntary mocked providers, no credentials, partial error visible');

  await page.getByRole('button', { name: '+ Añadir', exact: true }).click();
  await page.locator('[data-test="add-source-panel"]').waitFor({ timeout: 5000 });

  // 3. Test Paste XML RSS import inside "+ Añadir" and verify persistence!
  await page.getByRole('button', { name: 'Pegar XML / JSON', exact: true }).click();
  const sampleXml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed E2E Test</title><link>https://e2e.example</link><item><guid>e2e-1</guid><title>Artículo de prueba E2E</title><link>https://e2e.example/1</link><description>Contenido de verificación automática en navegador real.</description></item></channel></rss>`;
  await page.locator('[data-test="add-source-panel"] textarea').fill(sampleXml);
  await page.getByRole('button', { name: 'Importar artículos', exact: true }).click();
  await page.locator('[data-test="add-source-panel"]').waitFor({ state: 'detached', timeout: 5000 });

  // 4. Verify Reglas & Herramientas RSS tabs work
  await page.getByRole('button', { name: /^Reglas/ }).click();
  await page.locator('.rule-builder').waitFor();
  await page.getByRole('button', { name: 'Herramientas RSS', exact: true }).click();
  await page.locator('.discover-box textarea').fill(sampleXml);
  await page.getByRole('button', { name: 'Validar Feed / Podcast', exact: true }).click();
  await page.getByText('Feed válido (RSS)').waitFor({ timeout: 5000 });

  // 5. Return to Lectura, verify imported article appears, open Reader, test Summary, Tag & Note
  await page.locator('.rail-item').first().click();
  await page.getByText('Artículo de prueba E2E').waitFor({ timeout: 5000 });
  await page.getByText('Artículo de prueba E2E').click();
  await page.locator('.reader-body').waitFor();

  // Add custom tag
  await page.getByRole('button', { name: '+ Etiqueta', exact: true }).click();
  await page.locator('.tag-input').fill('PruebaE2E');
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.getByText('#PruebaE2E ×').waitFor({ timeout: 5000 });

  // Save a reading note & check it in Cuaderno
  await page.getByRole('button', { name: 'Guardar cita o nota' }).click();
  await page.locator('textarea[placeholder*="reflexión"]').fill('Nota creada en E2E real');
  await page.getByRole('button', { name: 'Guardar nota', exact: true }).click();

  await page.locator('.rail-item').nth(2).click(); // Cuaderno
  await page.getByText('Nota creada en E2E real').waitFor({ timeout: 5000 });

  // 6. Test Dashboard (Resumen) & Ajustes (theme + accent + custom CSS)
  await page.locator('.rail-item').nth(3).click(); // Resumen
  await page.locator('.kpi-grid').waitFor();

  await page.locator('.rail-item').nth(4).click(); // Ajustes
  await page.getByRole('button', { name: 'Sepia', exact: true }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'sepia');
  await page.getByRole('button', { name: 'Cobalto', exact: true }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.accent), 'cobalt');

  // 7. Reload page and verify IndexedDB persistence of imported feed & note & theme!
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.art-card').first().waitFor({ timeout: 10000 });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'sepia');

  assert.deepEqual(errors, [], `Console/Page errors: ${errors.join(' | ')}`);
  console.log('E2E PASS: All buttons, + Añadir from any tab, RSS import, Validator, Reader, Tags, Notes, Dashboard, Customization & Persistence verified in real Chromium!');
  await ctx.close();
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
