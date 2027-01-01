import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {parseSignedManifest,decryptBundle,sha,ownerKeys} from './ota-contract.mjs';
const repo='OsmanJimenez/Fuentra',input='ota-input',ptr='refs/heads/ota-manifest/sideload',read=p=>fs.readFileSync(p),assert=(x,m)=>{if(!x)throw Error(m)};
const gh=(...a)=>execFileSync('gh',a,{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim(),git=(a,o={})=>execFileSync('git',a,{encoding:'utf8',...o}).trim(),api=p=>JSON.parse(gh('api','repos/'+repo+'/'+p));
const spec=JSON.parse(read(input+'/ota-publication.json')),env=read(input+'/manifest.json'),{m,tag,asset}=parseSignedManifest(env);
assert(process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_REF==='refs/heads/ota/staging-'+m.commit.slice(0,12)+'-r'+m.revision,'Exact OTA staging branch required');
assert(spec.sourceCommit===m.commit&&spec.version===m.version&&spec.revision===m.revision&&m.revision>=2&&/^[1-9]\d*$/.test(spec.qaRunId)&&/^[a-f0-9]{64}$/.test(spec.rootWebSha256)&&/^v1\.1\.0-beta\.[a-f0-9]{12}$/.test(spec.nativeTag),'Invalid OTA publication metadata');
const exactMain=()=>assert(api('git/ref/heads/main').object.sha===m.commit,'Main moved');
exactMain();git(['fetch','--no-tags','origin','main']);
const scope=git(['diff','--name-only',m.commit,'HEAD']).split('\n').filter(Boolean);assert(scope.length&&scope.every(p=>p.startsWith('ota-input/')),'Staging scope invalid');
const run=api('actions/runs/'+spec.qaRunId);assert(run.event==='pull_request'&&run.path==='.github/workflows/ci.yml'&&run.conclusion==='success'&&api('git/commits/'+run.head_sha).tree.sha===api('git/commits/'+m.commit).tree.sha,'Exact PR AOSP tree required');
const jobs=api('actions/runs/'+spec.qaRunId+'/jobs?filter=latest&per_page=100').jobs;for(const n of ['web','android','ota-fixture','release-smoke'])assert(jobs.filter(j=>j.name===n&&j.conclusion==='success').length===1,'Missing exact '+n);
const releaseRoot='https://github.com/'+repo+'/releases/download/';
function fetchPublic(url,dest,max){
 const effective=execFileSync('curl',['-fLsS','--proto','=https','--proto-redir','=https','--max-redirs','3','--max-filesize',String(max),'--max-time','180','--output',dest,'--write-out','%{url_effective}',url],{encoding:'utf8'});
 assert(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(new URL(effective).hostname),'Unexpected release host');const b=read(dest);assert(b.length<=max,'Download bound');return b;
}
const oldRef=git(['ls-remote','origin',ptr]);assert(oldRef,'Must have native baseline pointer');const old=oldRef.split(/\s+/)[0];
git(['fetch','--no-tags','origin',ptr]);assert(git(['rev-parse','FETCH_HEAD'])===old,'Pointer moved');
const previous=Buffer.from(git(['show',old+':manifest.json']));const prev=parseSignedManifest(previous,undefined,true);
fs.mkdirSync('ota-verify',{recursive:true});
assert(fetchPublic(releaseRoot+prev.tag+'/manifest.json','ota-verify/old.json',32768).equals(previous),'Prior pointer not immutable');
decryptBundle(prev.m,fetchPublic(prev.m.url,'ota-verify/old.enc',10485760));
function newer(a,b){const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return false;}
assert(m.revision>prev.m.revision&&newer(m.version,prev.m.version),'OTA revision/version must increase');
const apkMeta=JSON.parse(fetchPublic(releaseRoot+spec.nativeTag+'/apk-manifest.json','ota-verify/native.json',65536));
const owner=JSON.parse(read('owner-public.json')),keys=ownerKeys(),expected={rsa:sha(keys.rsa.export({type:'pkcs1',format:'der'})),ec:sha(keys.ec.export({type:'spki',format:'der'}))};
assert(apkMeta.applicationId===m.applicationId&&apkMeta.versionCode===2&&apkMeta.certificateSha256===owner.certificateSha256&&apkMeta.webLiveUpdate?.enabled===true&&apkMeta.webLiveUpdate.rsaPublicSha256===expected.rsa&&apkMeta.webLiveUpdate.manifestPublicSha256===expected.ec&&apkMeta.tag===spec.nativeTag&&api('git/ref/tags/'+spec.nativeTag).object.sha===apkMeta.commit,'Installed native compatibility invalid');
git(['fetch','--no-tags','origin',apkMeta.commit]);execFileSync('git',['merge-base','--is-ancestor',apkMeta.commit,m.commit]);
const changed=git(['diff','--name-only',apkMeta.commit,m.commit]).split('\n').filter(Boolean);
assert(changed.every(p=>/^src\/app\/features\/[A-Za-z0-9_.\/-]+$/.test(p)||p==='src/styles.css'||/^public\/(?!updates\/)[A-Za-z0-9_.\/-]+$/.test(p)||/^docs\/[A-Za-z0-9_.\/-]+$/.test(p)||/^tests\/[A-Za-z0-9_.\/-]+$/.test(p)),'Native/schema/core/build changes require new APK');
gh('run','download',spec.qaRunId,'--repo',repo,'--name','fuentra-ota-web','--dir','ota-verify/root');
const rootZip=read('ota-verify/root/Fuentra-ota-web.zip'),rootMeta=JSON.parse(read('ota-verify/root/ota-web-manifest.json'));
assert(rootMeta.commit===run.head_sha&&rootMeta.dataSchema===2&&rootMeta.nativeBuild===2&&rootMeta.baseHref==='/'&&rootMeta.bytes===rootZip.length&&rootMeta.sha256===sha(rootZip)&&rootMeta.sha256===spec.rootWebSha256,'Exact root web artifact mismatch');
const cipher=read(input+'/'+asset),plain=decryptBundle(m,cipher);fs.writeFileSync('ota-verify/decrypted.zip',plain);
execFileSync('python3',['-c',`import zipfile,sys,hashlib
def files(z):
 out={}
 for p in z.namelist():
  if p.endswith('/'):continue
  assert p not in out and '..' not in p.split('/') and not p.startswith('/')
  out[p]=hashlib.sha256(z.read(p)).hexdigest()
 return out
with zipfile.ZipFile(sys.argv[1]) as a,zipfile.ZipFile(sys.argv[2]) as b:
 assert files(a)==files(b)
 assert b'<base href="/">' in b.read('index.html') and b'fuentra-ota-fixture' not in b.read('index.html')
`,'ota-verify/root/Fuentra-ota-web.zip','ota-verify/decrypted.zip'],{stdio:'inherit'});
exactMain();assert(git(['ls-remote','origin',ptr]).split(/\s+/)[0]===old&&!git(['ls-remote','origin','refs/tags/'+tag]),'Pointer or immutable tag conflict');
gh('release','create',tag,'--repo',repo,'--target',m.commit,'--prerelease','--latest=false','--title','Fuentra OTA r'+m.revision,'--notes','Owner-signed compatible web bundle. No native or database schema changes.',input+'/'+asset,input+'/manifest.json');
assert(fetchPublic(m.url,'ota-verify/public.enc',10485760).equals(cipher)&&fetchPublic(releaseRoot+tag+'/manifest.json','ota-verify/public.json',32768).equals(env),'Public OTA bytes mismatch');
exactMain();assert(git(['ls-remote','origin',ptr]).split(/\s+/)[0]===old,'Pointer moved');
gh('auth','setup-git');const blob=git(['hash-object','-w',input+'/manifest.json']),tree=git(['mktree'],{input:'100644 blob '+blob+'\tmanifest.json\n'});
const next=git(['-c','user.name=Fuentra OTA','-c','user.email=actions@users.noreply.github.com','commit-tree',tree,'-p',old,'-m','Verified OTA revision '+m.revision]);
git(['push','--force-with-lease='+ptr+':'+old,'origin',next+':'+ptr]);assert(git(['ls-remote','origin',ptr]).split(/\s+/)[0]===next,'Pointer CAS failed');
gh('workflow','run','ci.yml','--repo',repo,'--ref','main','-f','build_owner_candidate=false');console.log('Verified OTA revision '+m.revision+'; Pages redeploy requested');
