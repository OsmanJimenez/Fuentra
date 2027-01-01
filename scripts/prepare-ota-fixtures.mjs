/** PR-only ephemeral baseline/good/bad using exact upstream verified wire implementation. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {zipWeb,bundleFixture,readWeb} from '../.ota-runtime/generated/scripts/prepare-ota-fixtures.mjs';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_EVENT_NAME!=='pull_request'||!process.env.GITHUB_ENV||!/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA))throw Error('Ephemeral fixture restricted to GitHub PR instrumentation');
const cfg=JSON.parse(fs.readFileSync('ota-product.json')),pkg=JSON.parse(fs.readFileSync('package.json'));
const root=cfg.webDir,good=readWeb(root),baseline=new Map(good);
baseline.set('index.html',fs.readFileSync(path.join(root,'index.html')));
const bad=new Map([['index.html',Buffer.from('<!doctype html><html><head><meta charset="utf-8"><meta name="fuentra-ota-fixture" content="bad"><title>QA rollback</title></head><body>QA rollback, no readiness.</body></html>')]]);
const rsa=crypto.generateKeyPairSync('rsa',{modulusLength:2048,publicExponent:65537}),ec=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const out='android/app/build/generated/ota-fixtures/androidTestAssets/ota-fixtures';fs.mkdirSync(out,{recursive:true,mode:0o700});
for(const [name,web,version,revision] of [['baseline',baseline,pkg.version,1],['good',good,cfg.goodVersion,2],['bad',bad,cfg.badVersion,3]]){
 const result=bundleFixture(zipWeb(web),version,revision,process.env.GITHUB_SHA,rsa,ec,Math.floor(Date.now()/1000));
 fs.writeFileSync(path.join(out,name+'-manifest.json'),result.envelope,{mode:0o600});fs.writeFileSync(path.join(out,name+'.zip.enc'),result.bytes,{mode:0o600});
}
fs.appendFileSync(process.env.GITHUB_ENV,'PHOTOLAYRA_OTA_ENABLED=true\nPHOTOLAYRA_OTA_FIXTURE=true\nPHOTOLAYRA_OTA_CHANNEL=sideload\nPHOTOLAYRA_OTA_RSA_PUBLIC_KEY='+rsa.publicKey.export({type:'pkcs1',format:'pem'}).trim().replaceAll('\n','\\n')+'\nPHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY='+ec.publicKey.export({type:'spki',format:'der'}).toString('base64url')+'\n');console.log('Ephemeral PR-only signed baseline r1/good r2/bad r3; no private PEM on disk.');
