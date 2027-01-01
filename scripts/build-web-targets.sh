#!/usr/bin/env bash
set -euo pipefail
out="${RUNNER_TEMP:?}/fuentra-output"
# Idempotent, remove only this script's own generated outputs before a repeat.
rm -rf -- "$out/pages" "$out/store"
rm -f -- "$out/Fuentra-store.zip" "$out/Fuentra-store.zip.sha256" "$out/store-manifest.json"
mkdir -p "$out/pages" "$out/store"
# Site project path intentionally uses repository capitalization.
npm run build -- --base-href /Fuentra/
cp -a dist/fuentra/browser/. "$out/pages/"
grep -q '<base href="/Fuentra/">' "$out/pages/index.html"
touch "$out/pages/.nojekyll"
# Stable same-origin URL preserves existing IndexedDB and project bookmarks.
npm run build -- --base-href /apps/fuentra/
cp -a dist/fuentra/browser/. "$out/store/"
grep -q '<base href="/apps/fuentra/">' "$out/store/index.html"
(cd "$out/store" && zip -q -r "$out/Fuentra-store.zip" .)
(cd "$out" && sha256sum Fuentra-store.zip > Fuentra-store.zip.sha256)
node --input-type=module - "$out" <<'JS'
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
const dir=process.argv[2],pkg=JSON.parse(fs.readFileSync('package.json')),archive=fs.readFileSync(path.join(dir,'Fuentra-store.zip'));const sha256=crypto.createHash('sha256').update(archive).digest('hex');
const manifest={name:'Fuentra',version:pkg.version,commit:process.env.GITHUB_SHA??null,baseHref:'/apps/fuentra/',asset:'Fuentra-store.zip',sha256,bytes:archive.length,applicationId:'dev.osmanjimenez.fuentra',dataSchema:2,database:'fuentra_local_db'};
fs.writeFileSync(path.join(dir,'store-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
JS
