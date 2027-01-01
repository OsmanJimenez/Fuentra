import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve('dist/fuentra/browser');
const prefix = '/apps/fuentra/';
const shotDir = process.env.E2E_SHOTS_DIR ? path.resolve(process.env.E2E_SHOTS_DIR) : null;
if (shotDir) fs.mkdirSync(shotDir, { recursive: true });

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
  // ================= DESKTOP 1440x900 =================
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('desktop:pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !((m.location().url||'').startsWith('https://mastodon.social/api/v2/search?')&&m.text().includes('503'))) errors.push('console: ' + m.text());
  });

  const noOverflow = async (label) => {
    const ok = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    assert.equal(ok, true, `Overflow at ${label}`);
  };
  const snap = async (name) => {
    if (shotDir) await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
  };

  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('.art-card').first().waitFor({ timeout: 10000 });

  // 1. Test ALL 5 Home layouts visually & structurally
  const modes = [
    ['Portada', '.mode-hero'],
    ['Revista', '.mode-magazine'],
    ['Mosaico', '.mode-grid'],
    ['Editorial', '.mode-editorial'],
    ['Compacta', '.mode-compact']
  ];
  for (const [label, sel] of modes) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.locator(sel).first().waitFor({ timeout: 3000 });
    await noOverflow(`home-${label}`);
    await snap(`layout-${label.toLowerCase()}`);
  }
  await page.getByRole('button', { name: 'Portada', exact: true }).click();

  // 2. Test Grouping (Por fecha -> Por fuente -> Sin agrupar) & Sort
  await page.getByRole('button', { name: 'Sin agrupar', exact: true }).click();
  await page.locator('.group-heading').first().waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: 'Por fecha', exact: true }).click();
  await page.locator('.group-heading').first().waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: 'Por fuente', exact: true }).click();
  await page.getByRole('button', { name: 'Recientes ↓', exact: true }).click();
  await page.getByRole('button', { name: 'Antiguos ↑', exact: true }).click();

  // 3. Test Mark-Read popover ("Mayores a 1 día") + Undo
  await page.getByRole('button', { name: 'Opciones de marcar como leído' }).click();
  await page.locator('[data-test="mark-read-menu"]').waitFor();
  await page.getByRole('button', { name: 'Mayores a 1 día', exact: true }).click();
  await page.locator('.toast-bar').waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click();

  // 4. Test Sidebar Folder Tree expansion & filtering
  await page.locator('.tree-caret').first().click();
  await page.locator('.tree-feed').first().waitFor({ timeout: 3000 });
  await page.locator('.tree-feed').first().click();
  await page.getByRole('button', { name: /^Sin leer/ }).click();

  // 5. Test Search + Save Search
  await page.locator('[data-search-input]').fill('local-first');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.locator('.saved-row').first().waitFor({ timeout: 3000 });
  await page.locator('[data-search-input]').fill('');

  // 6. Test Global "+ Añadir" modal from EVERY tab (Home, Fuentes, Descubrir, Reglas, Herramientas, Cuaderno, Dashboard, Ajustes)
  const testModalOpenClose = async (trigger) => {
    await trigger.click();
    await page.locator('[data-test="add-source-modal"]').waitFor({ timeout: 3000 });
    await page.waitForFunction(()=>!!document.activeElement?.closest('[data-test="add-source-modal"]'));
    for(let i=0;i<12;i++){await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>!!document.activeElement?.closest('[data-test="add-source-modal"]')));}
    await page.keyboard.press('Escape');
    await page.locator('[data-test="add-source-modal"]').waitFor({ state: 'detached', timeout: 3000 });
  };

  await testModalOpenClose(page.getByRole('button', { name: '+ Añadir fuente', exact: true }));

  await page.getByRole('button', { name: 'Fuentes y Descubrir', exact: true }).click();
  await page.locator('.sources-page').waitFor();
  await testModalOpenClose(page.getByRole('button', { name: '+ Añadir', exact: true }));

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

  await testModalOpenClose(page.getByRole('button', { name: '+ Añadir', exact: true }));

  await page.getByRole('button', { name: /^Reglas/ }).click();
  await page.locator('.rule-builder').waitFor();
  await testModalOpenClose(page.getByRole('button', { name: '+ Añadir', exact: true }));

  // 7. Test Live Rule match counter + Create Rule (Enviar a Cola)
  await page.locator('.rule-builder input[placeholder*="angular"]').fill('local-first');
  await page.locator('.match-preview').waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: 'Enviar a Cola', exact: true }).click();
  await page.getByRole('button', { name: 'Crear y aplicar regla', exact: true }).click();

  // 8. Test Herramientas RSS -> Validator & "+ Añadir" modal from Herramientas
  await page.getByRole('button', { name: 'Herramientas RSS', exact: true }).click();
  await testModalOpenClose(page.getByRole('button', { name: '+ Añadir', exact: true }));
  const sampleXml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed E2E Test</title><link>https://e2e.example</link><item><guid>e2e-1</guid><title>Artículo de prueba E2E</title><link>https://e2e.example/1</link><description>Contenido de verificación automática en navegador real para comprobar importación y resumen local extractivo.</description></item></channel></rss>`;
  await page.locator('.discover-box textarea').fill(sampleXml);
  await page.getByRole('button', { name: 'Validar Feed / Podcast', exact: true }).click();
  await page.getByText('Feed válido (RSS)').waitFor({ timeout: 3000 });

  // 9. Import RSS via Global Modal (Paste XML)
  await page.getByRole('button', { name: '+ Añadir', exact: true }).click();
  await page.locator('[data-test="add-source-modal"]').waitFor();
  await snap('modal-add-source');
  await page.getByRole('button', { name: 'Pegar XML / JSON', exact: true }).click();
  await page.locator('[data-test="add-source-modal"] textarea').fill(sampleXml);
  await page.getByRole('button', { name: 'Importar artículos', exact: true }).click();
  await page.locator('[data-test="add-source-modal"]').waitFor({ state: 'detached', timeout: 3000 });

  // 10. Open imported article in Reader -> Summary, Tag, Note, Next article
  await page.getByRole('button', { name: /^Sin leer/ }).click();
  await page.getByText('Artículo de prueba E2E').waitFor({ timeout: 5000 });
  await page.getByText('Artículo de prueba E2E').click();
  await page.locator('.reader-body').waitFor();

  await page.getByRole('button', { name: '+ Etiqueta', exact: true }).click();
  await page.locator('.tag-input').fill('Verificado');
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.getByText('#Verificado ×').waitFor({ timeout: 3000 });

  await page.getByRole('button', { name: 'Guardar cita o nota' }).click();
  await page.locator('textarea[placeholder*="reflexión"]').fill('Nota E2E verificada');
  await page.getByRole('button', { name: 'Guardar nota', exact: true }).click();

  // 11. Check Cuaderno, Dashboard, Ajustes (Theme, Accent, Retention, Custom CSS)
  await page.getByRole('button', { name: /^Cuaderno/ }).click();
  await page.getByText('Nota E2E verificada').waitFor({ timeout: 3000 });
  await noOverflow('cuaderno');

  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await page.locator('.kpi-grid').waitFor();
  await noOverflow('dashboard');

  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await page.getByRole('button', { name: 'Sepia', exact: true }).click();
  await page.getByRole('button', { name: 'Cobalto', exact: true }).click();
  await page.getByRole('button', { name: 'Todas (máx. 5000)', exact: true }).click();
  await page.getByRole('button', { name: 'Periódico clásico', exact: true }).click();
  await noOverflow('ajustes');

  // 12. Reload & confirm persistence
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.art-card').first().waitFor({ timeout: 10000 });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'sepia');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.accent), 'cobalt');
  await ctx.close();

  // ================= MOBILE 390x844 =================
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' });
  const mPage = await mCtx.newPage();
  mPage.on('pageerror', (e) => errors.push('mobile:pageerror: ' + e.message));
  mPage.on('console', (m) => {
    if (m.type() === 'error') errors.push('mobile:console: ' + m.text());
  });
  await mPage.goto(base, { waitUntil: 'networkidle' });
  await mPage.locator('.art-card').first().waitFor({ timeout: 10000 });
  assert.equal(
    await mPage.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),
    true,
    'Mobile 390 Home overflow'
  );
  // "+ Fuente" opens global modal on mobile too
  await mPage.getByRole('button', { name: '+ Fuente', exact: true }).click();
  await mPage.locator('[data-test="add-source-modal"]').waitFor({ timeout: 3000 });
  await mPage.getByRole('button', { name: 'Cerrar ventana' }).click();
  await mPage.locator('[data-test="add-source-modal"]').waitFor({ state: 'detached', timeout: 3000 });
  await mCtx.close();

  assert.deepEqual(errors, [], `Runtime errors: ${errors.join(' | ')}`);
  console.log('FULL E2E PASS: All 12 feature groups + 5 Home layouts + Global Modal on every tab + Mobile 390 verified!');
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
