/** Local owner operation only. Private PEMs must remain in protected external storage. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';
import {ownerKeys,parseSignedManifest,decryptBundle,verifyExactApkAssets,sha} from './ota-contract.mjs';
import {zipWeb,bundleFixture} from '../.ota-runtime/generated/scripts/prepare-ota-fixtures.mjs';
const [apk,commit,out]=process.argv.slice(2);
if(!apk||!out||!/^[a-f0-9]{40}$/.test(commit)||process.env.GITHUB_ACTIONS==='true')throw Error('Run offline owner signing with exact APK, commit, output folder; never in Actions.');
const k=ownerKeys(),rsa=crypto.createPrivateKey(fs.readFileSync(process.env.FUENTRA_OTA_RSA_PRIVATE_FILE)),ec=crypto.createPrivateKey(fs.readFileSync(process.env.FUENTRA_OTA_EC_PRIVATE_FILE));
if(!crypto.createPublicKey(rsa).export({type:'pkcs1',format:'der'}).equals(k.rsa.export({type:'pkcs1',format:'der'}))||!crypto.createPublicKey(ec).export({type:'spki',format:'der'}).equals(k.ec.export({type:'spki',format:'der'})))throw Error('Owner private/public anchors mismatch');
const list=execFileSync('unzip',['-Z1',apk],{encoding:'utf8'}).split('\n').filter(n=>n.startsWith('assets/public/')&&!n.endsWith('/')).sort();
const files=new Map(list.map(n=>[n.slice('assets/public/'.length),execFileSync('unzip',['-p',apk,n],{maxBuffer:64*1024*1024})]));
const version=JSON.parse(fs.readFileSync('package.json')).version;
const inputs=zipWeb(files),now=Math.floor(Date.now()/1000);
const bundle=bundleFixture(inputs,version,1,commit,{privateKey:rsa,publicKey:k.rsa},{privateKey:ec,publicKey:k.ec},now);
// Production validity <=30 days; fixture expiry is 24h. Re-sign exact canonical
// payload with adjusted expiry, no changes to other wire metadata.
const obj=JSON.parse(bundle.envelope),payload=JSON.parse(Buffer.from(obj.payload,'base64url'));
payload.expiresAt=now+29*86400;const signed=Buffer.from(JSON.stringify(payload));
const env=Buffer.from(JSON.stringify({payload:signed.toString('base64url'),signature:crypto.sign('sha256',signed,ec).toString('base64url')}));
const parsed=parseSignedManifest(env,k);verifyExactApkAssets(apk,decryptBundle(parsed.m,bundle.bytes,k));
fs.mkdirSync(out,{recursive:true,mode:0o700});
fs.writeFileSync(path.join(out,parsed.asset),bundle.bytes,{flag:'wx',mode:0o600});fs.writeFileSync(path.join(out,'ota-manifest.json'),env,{flag:'wx',mode:0o600});
console.log('Exact baseline signed: '+parsed.tag+' '+sha(bundle.bytes));
