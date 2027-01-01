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

const failures = [];
const server = http.createServer((req, res) => {
  let p = new URL(req.url, 'http://localhost').pathname;
  if (p === '/favicon.ico') p = prefix + 'favicon.ico';
  if (!p.startsWith(prefix)) {
    failures.push('unexpected-path:' + p);
    res.statusCode = 404;
    return res.end();
  }
  const rel = p.slice(prefix.length) || 'index.html';
  const file = path.resolve(root, rel);
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    failures.push('missing:' + p);
    res.statusCode = 404;
    return res.end();
  }
  res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream');
  res.end(fs.readFileSync(file));
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}${prefix}`;
const outDir = path.resolve('marketing/screenshots');
fs.mkdirSync(outDir, { recursive: true });

// Find local Chromium/Edge/Chrome executable on Windows if CHROMIUM_PATH not set
const candidates = [
  process.env.CHROMIUM_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);
const executablePath = candidates.find((p) => fs.existsSync(p));

let browser;
try {
  browser = await chromium.launch({
    executablePath,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    colorScheme: 'light',
    reducedMotion: 'reduce'
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => failures.push('pageerror:' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push('console:' + m.text());
  });
  page.on('request', (r) => {
    if (!r.url().startsWith(new URL(base).origin + '/')) failures.push('external:' + r.url());
  });

  const checkOverflow = async (label) => {
    const ok = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    assert.equal(ok, true, `Horizontal overflow detected on ${label}`);
  };

  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('.art-card').first().waitFor({ timeout: 10000 });
  await checkOverflow('01-lectura');
  await page.screenshot({ path: path.join(outDir, '01-lectura.png') });

  // Open first article in reader & switch to Sepia
  await page.locator('.art-open').first().click();
  await page.locator('.reader-body').waitFor();
  await page.getByRole('button', { name: 'Tipografía y apariencia' }).click();
  await page.getByRole('button', { name: 'Sepia' }).click();
  await page.getByRole('button', { name: 'Tipografía y apariencia' }).click();
  await checkOverflow('02-lector-sepia');
  await page.screenshot({ path: path.join(outDir, '02-lector-sepia.png') });

  // Back to light and navigate to Sources + Rules
  await page.getByRole('button', { name: 'Tipografía y apariencia' }).click();
  await page.getByRole('button', { name: 'Claro' }).click();
  await page.getByRole('button', { name: 'Volver a la lista' }).click();
  await page.getByRole('button', { name: 'Fuentes', exact: true }).click();
  await page.locator('.folder-group').first().waitFor();
  await checkOverflow('03-fuentes');
  await page.screenshot({ path: path.join(outDir, '03-fuentes.png') });

  // Notes
  await page.getByRole('button', { name: 'Cuaderno', exact: true }).click();
  await page.locator('.note-card').first().waitFor();
  await checkOverflow('04-cuaderno');
  await page.screenshot({ path: path.join(outDir, '04-cuaderno.png') });

  // Stats
  await page.getByRole('button', { name: 'Resumen', exact: true }).click();
  await page.locator('.kpi-grid').waitFor();
  await checkOverflow('05-resumen');
  await page.screenshot({ path: path.join(outDir, '05-resumen.png') });

  // Dark mode on main feed
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await page.getByRole('button', { name: 'Oscuro', exact: true }).click();
  await page.getByRole('button', { name: 'Lectura', exact: true }).click();
  await page.locator('.art-card').first().waitFor();
  await checkOverflow('06-oscuro');
  await page.screenshot({ path: path.join(outDir, '06-oscuro.png') });

  assert.deepEqual(failures, [], `Runtime/network failures: ${failures.join(', ')}`);
  console.log('Captured 6 real screenshots with 0 errors and 0 overflow.');
  await ctx.close();
} finally {
  await browser?.close();
  await new Promise((r) => server.close(r));
}
