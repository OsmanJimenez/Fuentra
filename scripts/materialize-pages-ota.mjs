import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';import {parseSignedManifest,decryptBundle} from './ota-contract.mjs';
const repo='OsmanJimenez/Fuentra',out=process.argv[2];
const run=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();
const ptr='refs/heads/ota-manifest/sideload';
if(process.env.GITHUB_REPOSITORY!==repo||process.env.GITHUB_REF!=='refs/heads/main')throw Error('exact main only');
const main=()=>execFileSync('gh',['api','repos/'+repo+'/git/ref/heads/main','--jq','.object.sha'],{encoding:'utf8'}).trim();
if(main()!==process.env.GITHUB_SHA)throw Error('Main changed');
const old=run('ls-remote','origin',ptr);if(!old)process.exit(0);
run('fetch','--no-tags','origin',ptr);if(run('rev-parse','FETCH_HEAD')!==old.split(/\s+/)[0])throw Error('Pointer changed');
const bytes=Buffer.from(run('show','FETCH_HEAD:manifest.json'));
const {m,tag}=parseSignedManifest(bytes,undefined,true);
async function download(original,max){
 const allowed=new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com']);
 let u=new URL(original);
 for(let i=0;i<=3;i++){
  if(u.protocol!=='https:'||!allowed.has(u.hostname)||u.username||u.password||u.hash)throw Error('Untrusted OTA release URL');
  const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(60000),credentials:'omit',referrerPolicy:'no-referrer'});
  if([301,302,303,307,308].includes(r.status)){const location=r.headers.get('Location');if(!location||i===3)throw Error('OTA redirect denied');u=new URL(location,u);continue;}
  if(!r.ok||Number(r.headers.get('Content-Length'))>max)throw Error('OTA release unavailable or too large');
  const parts=[];let n=0;for await(const chunk of r.body){n+=chunk.length;if(n>max)throw Error('OTA download bound');parts.push(chunk);}
  return Buffer.concat(parts);
 }
 throw Error('OTA redirect limit');
}
const exact=await download('https://github.com/'+repo+'/releases/download/'+tag+'/manifest.json',32768);
if(!bytes.equals(exact))throw Error('Pointer != immutable release envelope');
decryptBundle(m,await download(m.url,10485760));
if(main()!==process.env.GITHUB_SHA)throw Error('Main moved');
fs.mkdirSync(path.join(out,'updates'),{recursive:true});fs.writeFileSync(path.join(out,'updates','manifest.json'),bytes,{flag:'wx'});
console.log('Verified OTA pointer revision '+m.revision);
