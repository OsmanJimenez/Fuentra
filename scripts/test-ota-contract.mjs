import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';
import {zipWeb,bundleFixture} from '../.ota-runtime/generated/scripts/prepare-ota-fixtures.mjs';
import {parseSignedManifest,decryptBundle,verifyExactApkAssets} from './ota-contract.mjs';
const rsa=crypto.generateKeyPairSync('rsa',{modulusLength:2048,publicExponent:65537}),ec=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),keys={rsa:rsa.publicKey,ec:ec.publicKey};
const html=Buffer.from('<html><head><base href="/"></head><body><fn-root></fn-root></body></html>'),files=new Map([['index.html',html],['main.js',Buffer.from('console.log("fixture");')]]);
const zip=zipWeb(files),commit='a'.repeat(40),version='1.1.0',signed=bundleFixture(zip,version,1,commit,rsa,ec,Math.floor(Date.now()/1000));
const env=Buffer.from(signed.envelope),m=parseSignedManifest(env,keys);assert.equal(m.m.revision,1);assert.equal(m.m.version,version);assert.deepEqual(decryptBundle(m.m,signed.bytes,keys),zip);
const tampered=Buffer.from(signed.bytes);tampered[0]^=1;assert.throws(()=>decryptBundle(m.m,tampered,keys));const e=JSON.parse(env);const sg=Buffer.from(e.signature,'base64url');sg[sg.length-1]^=1;e.signature=sg.toString('base64url');assert.throws(()=>parseSignedManifest(Buffer.from(JSON.stringify(e)),keys));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fuentra-crypto-lab-'));try{
 const apk=path.join(tmp,'synthetic.apk');fs.mkdirSync(path.join(tmp,'assets/public'),{recursive:true});for(const [n,b] of files)fs.writeFileSync(path.join(tmp,'assets/public',n),b);
 execFileSync('zip',['-qr',apk,'assets'],{cwd:tmp});verifyExactApkAssets(apk,zip);
 const wrong=zipWeb(new Map([['index.html',html],['main.js',Buffer.from('different bytes')]]));assert.throws(()=>verifyExactApkAssets(apk,wrong));
 console.log('PASS ephemeral baseline signature, decrypt digest, tamper rejection, and exact synthetic APK asset equality. No production keys used.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
