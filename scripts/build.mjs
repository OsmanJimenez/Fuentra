import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { writeOfflineWorker } from './offline-worker.mjs';

const cli = resolve('node_modules/@angular/cli/bin/ng.js');
const p = spawnSync(process.execPath, [cli, 'build', ...process.argv.slice(2)], { stdio: 'inherit' });
if (p.error) throw p.error;
if (p.status !== 0) process.exit(p.status ?? 1);

const out = resolve('dist/fuentra/browser');
if (!existsSync(out)) throw Error('Missing web build output');
const notices = resolve('dist/fuentra/3rdpartylicenses.txt');
if (!existsSync(notices)) throw Error('Angular license extraction missing');

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const entries = Object.entries(lock.packages).filter(([n, v]) => n.startsWith('node_modules/') && !v.dev);
const pieces = [
  'Fuentra · Avisos de software de terceros',
  'Licencias declaradas para dependencias del grafo no dev. Las licencias extraídas por Angular y los avisos incluidos se conservan completos.',
  '',
  ...entries.map(([name, v]) => name.replace(/^node_modules\//, '') + ' ' + v.version + ' — ' + (v.license ?? 'ver aviso del paquete')),
  '\n=== Avisos extraídos por Angular ===',
  readFileSync(notices, 'utf8'),
  '\n=== Licencias y avisos de los paquetes instalados ==='
];
const used = new Set();
for (const [path, meta] of entries) {
  if (!existsSync(path)) continue;
  for (const f of readdirSync(path)) {
    if (!/^(licen[cs]e|copying|notice|copyright)(\..*)?$/i.test(f)) continue;
    const file = join(path, f);
    if (!statSync(file).isFile() || statSync(file).size > 1000000) continue;
    const data = readFileSync(file, 'utf8');
    if (used.has(data)) continue;
    used.add(data);
    pieces.push('\n--- ' + path.replace(/^node_modules\//, '') + ' ' + meta.version + ' ' + f + ' ---\n' + data);
  }
}
pieces.push(
  '\n=== Bibliotecas nativas Android ===\nCapacitor Android y sus plugins: licencias MIT incluidas en los avisos de los paquetes. AndroidX (Android Open Source Project): Apache License 2.0.\n' +
    readFileSync('node_modules/dexie/LICENSE', 'utf8')
);
writeFileSync(join(out, 'third-party-notices.txt'), pieces.join('\n'));
console.log('Avisos OSS incluidos en demo y paquete Android.');

// Canonical web origin follows the explicit build contract; native root stays local.
const index=join(out,'index.html');
let html=readFileSync(index,'utf8');
const base=html.match(/<base href="([^"]+)"/)?.[1];
const canonical=base==='/Fuentra/'?'https://osmanjimenez.github.io/Fuentra/':base==='/apps/fuentra/'?'https://store.osmanjimenez.dev/apps/fuentra/':null;
if(canonical){html=html.replace('</head>','<link rel="canonical" href="'+canonical+'">\n</head>');writeFileSync(index,html);}
writeOfflineWorker(out);
