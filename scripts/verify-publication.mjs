import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';
import {inspectOtaApk} from './ota-apk-evidence.mjs';
import {parseSignedManifest,decryptBundle,verifyExactApkAssets} from './ota-contract.mjs';
const repo='OsmanJimenez/Fuentra',app='dev.osmanjimenez.fuentra',version='1.1.0',native=2,input='release-input',appFile='Fuentra-1.1.0.apk',webFile='Fuentra-store.zip';
const owner=JSON.parse(fs.readFileSync('owner-public.json','utf8')),ec=crypto.createPublicKey({key:Buffer.from(owner.manifestPublicKey,'base64url'),type:'spki',format:'der'});
const hex64=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const fail=(ok,msg)=>{if(!ok)throw Error(msg)};
const gh=(...args)=>execFileSync('gh',args,{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim();
const api=(p)=>JSON.parse(gh('api','repos/'+repo+'/'+p));
const bytes=(p)=>fs.readFileSync(p);
const raw=JSON.parse(bytes(path.join(input,'qa-attestation.json')));
fail(Object.keys(raw).sort().join(',')==='payload,signature','Malformed attestation envelope');
function decode(s){fail(typeof s==='string'&&/^[A-Za-z0-9_-]+$/.test(s),'Invalid attestation encoding');const b=Buffer.from(s,'base64url');fail(b.toString('base64url')===s,'Noncanonical base64url');return b;}
const payload=decode(raw.payload),signature=decode(raw.signature),proof=JSON.parse(payload);
const fields=['schema','sourceCommit','buildRunId','appSha256','testSha256','certificateSha256','qaLogSha256','aospApi','tests','result','testedAt'];
fail(Object.keys(proof).join(',')===fields.join(',')&&JSON.stringify(proof)===payload.toString('utf8'),'Attestation exact canonical form');
fail(payload.length<=4096&&signature.length<=72&&crypto.verify('sha256',Buffer.concat([Buffer.from('FUENTRA-OWNER-AOSP-v1\n'),payload]),ec,signature),'Owner AOSP attestation signature invalid');
fail(proof.schema==='fuentra-owner-aosp-v1'&&/^[a-f0-9]{40}$/.test(proof.sourceCommit)&&/^[1-9]\d*$/.test(proof.buildRunId)&&hex64(proof.appSha256)&&hex64(proof.testSha256)&&hex64(proof.qaLogSha256)&&proof.certificateSha256===owner.certificateSha256&&proof.aospApi===35&&proof.tests===1&&proof.result==='pass'&&Number.isFinite(Date.parse(proof.testedAt)),'QA attestation invalid');
const short=proof.sourceCommit.slice(0,12),tag='v'+version+'-beta.'+short;
fail(process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==='refs/heads/release/staging-'+short&&process.env.GITHUB_EVENT_NAME==='push','Publication restricted to exact staging branch');
function exactMain(){fail(api('git/ref/heads/main').object.sha===proof.sourceCommit,'Main moved; release rejected');}
function preflight(){
 exactMain();
 execFileSync('git',['fetch','--no-tags','--depth=1','origin',proof.sourceCommit],{stdio:'inherit'});
 const changed=execFileSync('git',['diff','--name-only',proof.sourceCommit,'HEAD'],{encoding:'utf8'}).trim().split('\n').filter(Boolean);
 fail(changed.length>0&&changed.every(f=>f.startsWith('release-input/')),'Staging differs from exact main outside release-input');
 const run=api('actions/runs/'+proof.buildRunId);fail(['push','workflow_dispatch'].includes(run.event)&&run.path==='.github/workflows/ci.yml'&&run.head_sha===proof.sourceCommit&&run.conclusion==='success','Owner unsigned run not exact main green');
 const jobs=api('actions/runs/'+proof.buildRunId+'/jobs?filter=latest&per_page=100').jobs;
 for(const name of ['web','owner-candidate'])fail(jobs.filter(j=>j.name===name&&j.conclusion==='success').length===1,'Missing successful '+name);
 gh('run','download',proof.buildRunId,'--repo',repo,'--name','fuentra-owner-unsigned','--dir','verified-unsigned');
 gh('run','download',proof.buildRunId,'--repo',repo,'--name','fuentra-store-web','--dir','verified-web');
}
function verify(){
 exactMain();
 const run=api('actions/runs/'+proof.buildRunId);fail(run.head_sha===proof.sourceCommit&&run.conclusion==='success','Owner candidate run no longer valid');
 const manifest=JSON.parse(bytes('verified-unsigned/unsigned-manifest.json'));
 fail(manifest.commit===proof.sourceCommit&&manifest.version===version&&manifest.versionCode===native&&manifest.applicationId===app,'Unsigned metadata mismatch');
 for(const name of ['app-release-unsigned.apk','app-release-androidTest.apk']){const b=bytes('verified-unsigned/'+name),m=manifest.files[name];fail(m.bytes===b.length&&m.sha256===sha(b),'Unsigned artifact hash mismatch');}
 const apk=path.join(input,appFile),signed=bytes(apk);
 fail(signed.length>0&&signed.length<=100*1024*1024&&sha(signed)===proof.appSha256,'APK exact signed QA bytes mismatch');
 execFileSync('python3',['-c',`import sys,zipfile,hashlib,re
def payload(file):
 with zipfile.ZipFile(file) as z:
  out={}
  for p in z.namelist():
   if p.endswith('/') or re.fullmatch(r'META-INF/(?:MANIFEST\\.MF|[^/]+\\.(?:SF|RSA|DSA|EC))',p,re.I):continue
   if p in out:raise SystemExit('Duplicate APK path')
   out[p]=hashlib.sha256(z.read(p)).hexdigest()
  return out
if payload(sys.argv[1])!=payload(sys.argv[2]): raise SystemExit('Signed payload differs from unsigned candidate')`,'verified-unsigned/app-release-unsigned.apk',apk],{stdio:'inherit'});
 const sdk=path.join(process.env.ANDROID_HOME,'build-tools/36.0.0');
 const cert=execFileSync(path.join(sdk,'apksigner'),['verify','--verbose','--print-certs',apk],{encoding:'utf8'});
 const dig=[...cert.matchAll(/Signer #\d+ certificate SHA-256 digest:\s*([0-9a-fA-F]{64})/g)].map(m=>m[1].toLowerCase());
 fail(dig.length===1&&dig[0]===owner.certificateSha256,'Actual APK owner cert mismatch');
 const badging=execFileSync(path.join(sdk,'aapt'),['dump','badging',apk],{encoding:'utf8'});
 fail(badging.includes("package: name='"+app+"' versionCode='"+native+"' versionName='"+version+"'")&&!badging.includes('application-debuggable'),'Release package/version/debug mismatch');
 const perm=execFileSync(path.join(sdk,'aapt'),['dump','permissions',apk],{encoding:'utf8'});
 fail(perm.includes('android.permission.INTERNET')&&!/android.permission.(READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE|READ_MEDIA_|ACCESS_MEDIA_LOCATION|SCHEDULE_EXACT_ALARM|AD_ID|WAKE_LOCK|RECEIVE_BOOT_COMPLETED|FOREGROUND_SERVICE|POST_NOTIFICATIONS)/.test(perm),'Unexpected APK permission');
 const ota=inspectOtaApk(apk);fail(ota.enabled===true&&JSON.stringify(ota)===JSON.stringify(manifest.webLiveUpdate),'Actual APK OTA policy differs');
 const web=JSON.parse(bytes(input+'/store-manifest.json')),zip=bytes(input+'/'+webFile);
 fail(bytes('verified-web/'+webFile).equals(zip)&&bytes('verified-web/store-manifest.json').equals(bytes(input+'/store-manifest.json')),'Mirror differs from exact run');
 fail(web.name==='Fuentra'&&web.version===version&&web.commit===proof.sourceCommit&&web.baseHref==='/apps/fuentra/'&&web.applicationId===app&&web.dataSchema===2&&web.database==='fuentra_local_db'&&web.asset===webFile&&web.bytes===zip.length&&web.sha256===sha(zip)&&zip.length<=20*1024*1024,'Invalid Store mirror contract');
 execFileSync('python3',['-c',`import zipfile,sys,re
with zipfile.ZipFile(sys.argv[1]) as z:
 names=z.namelist()
 assert len(names)<=1000 and len(names)==len(set(names))
 assert not any(n.startswith('/') or '..' in n.split('/') or '\\\\' in n or n.endswith(('.map','_redirects','_headers')) or 'node_modules/' in n for n in names)
 assert b'<base href="/apps/fuentra/">' in z.read('index.html')
 assert all(x in names for x in ['index.html','offline-worker.js','llms.txt','privacy.html'])`,input+'/'+webFile],{stdio:'inherit'});
 const envelope=bytes(input+'/ota-manifest.json'),base=parseSignedManifest(envelope);
 fail(base.m.revision===1&&base.m.version===version&&base.m.commit===proof.sourceCommit,'Baseline must be exact installed version and revision 1');
 const cipher=bytes(input+'/'+base.asset);verifyExactApkAssets(apk,decryptBundle(base.m,cipher));
 return {signed,zip,web,ota,base,envelope,cipher};
}
function publish(){
 const {signed,zip,web,ota,base,envelope,cipher}=verify();exactMain();
 const existing=execFileSync('git',['ls-remote','origin','refs/tags/'+tag],{encoding:'utf8'}).trim();fail(!existing,'Immutable tag already exists');
 const root='https://github.com/'+repo+'/releases/download/'+tag+'/',out='release-output';fs.mkdirSync(out,{recursive:true});
 // Baseline is the actual installed web build, not a fabricated newer version.
 const ptr='refs/heads/ota-manifest/sideload';
 fail(!execFileSync('git',['ls-remote','origin',ptr],{encoding:'utf8'}).trim(),'OTA pointer already exists: refuse first-publication overwrite');
 fail(!execFileSync('git',['ls-remote','origin','refs/tags/'+base.tag],{encoding:'utf8'}).trim(),'Baseline immutable tag already exists');
 fs.mkdirSync('baseline-output',{recursive:true});fs.writeFileSync('baseline-output/'+base.asset,cipher);fs.writeFileSync('baseline-output/manifest.json',envelope);
 exactMain();gh('release','create',base.tag,'--repo',repo,'--target',proof.sourceCommit,'--prerelease','--latest=false','--title','Fuentra OTA baseline r1','--notes','Signed baseline: exact web bytes already included in Android 1.1.0; no update is offered to that installed version.','baseline-output/'+base.asset,'baseline-output/manifest.json');
 for(const file of [base.asset,'manifest.json']){
  const dest='baseline-output/verified-'+file;
  const u=execFileSync('curl',['-fLsS','--proto','=https','--proto-redir','=https','--max-redirs','3','--retry','4','--max-time','180','--output',dest,'--write-out','%{url_effective}','https://github.com/'+repo+'/releases/download/'+base.tag+'/'+file],{encoding:'utf8'});
  fail(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(new URL(u).hostname)&&bytes(dest).equals(bytes('baseline-output/'+file)),'Baseline public bytes differ');
 }
 exactMain();gh('auth','setup-git');
 const git=(args,opts={})=>execFileSync('git',args,{encoding:'utf8',...opts}).trim();
 const blob=git(['hash-object','-w','baseline-output/manifest.json']);
 const tree=git(['mktree'],{input:'100644 blob '+blob+'\tmanifest.json\n'});
 const pointer=git(['-c','user.name=Fuentra OTA','-c','user.email=actions@users.noreply.github.com','commit-tree',tree,'-m','Verified installed baseline r1']);
 git(['push','--force-with-lease='+ptr+':','origin',pointer+':'+ptr]);
 fail(git(['ls-remote','origin',ptr]).split(/\s+/)[0]===pointer,'Baseline pointer CAS verification failed');
 const assets=[appFile,webFile,'store-manifest.json'];
 for(const file of assets)fs.copyFileSync(input+'/'+file,out+'/'+file);
 for(const file of [appFile,webFile])fs.writeFileSync(out+'/'+file+'.sha256',sha(bytes(out+'/'+file))+'  '+file+'\n');
 const release={name:'Fuentra',version,tag,commit:proof.sourceCommit,channel:'beta-owner-signed',applicationId:app,versionCode:native,certificateSha256:owner.certificateSha256,webLiveUpdate:ota,signedWith:'owner-managed persistent Android beta certificate; non-debuggable release APK; sideload, not Play production',apk:{file:appFile,url:root+appFile,bytes:signed.length,sha256:sha(signed)},webMirror:{...web,url:root+webFile}};
 fs.writeFileSync(out+'/apk-manifest.json',JSON.stringify(release,null,2)+'\n');
 fs.copyFileSync(input+'/qa-attestation.json',out+'/qa-attestation.json');
 const files=[...assets,appFile+'.sha256',webFile+'.sha256','apk-manifest.json','qa-attestation.json'];
 exactMain();
 gh('release','create',tag,'--repo',repo,'--target',proof.sourceCommit,'--prerelease','--latest=false','--title','Fuentra '+version+' beta ('+short+')','--notes','APK release no depurable, firma persistente del propietario, AOSP exacta aprobada. Actualizaciones futuras requieren mismo certificado; exporta respaldo antes de migrar entre orígenes. OTA firmada por canal sideload cuando exista una versión real publicada; no Play.',...files.map(f=>out+'/'+f));
 fail(api('git/ref/tags/'+tag).object.sha===proof.sourceCommit,'Tag commit mismatch');
 fs.mkdirSync('release-verified',{recursive:true});
 for(const f of files){const effective=execFileSync('curl',['-fLsS','--proto','=https','--proto-redir','=https','--max-redirs','3','--retry','4','--max-time','180','--output','release-verified/'+f,'--write-out','%{url_effective}',root+f],{encoding:'utf8'});fail(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(new URL(effective).hostname)&&bytes('release-verified/'+f).equals(bytes(out+'/'+f)),'Public release bytes mismatch '+f);}
 console.log('Verified public owner-signed APK and exact Store mirror',tag,release.apk.sha256);
 gh('workflow','run','ci.yml','--repo',repo,'--ref','main','-f','build_owner_candidate=false');
}
const cmd=process.argv[2];if(cmd==='preflight')preflight();else if(cmd==='verify')verify();else if(cmd==='publish')publish();else throw Error('Invalid publication command');
