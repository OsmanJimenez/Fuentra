import fs from 'node:fs';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';
const {createHash,createPublicKey,verify,publicDecrypt,constants,createDecipheriv}=crypto;
export const sha=b=>createHash('sha256').update(b).digest('hex');
const need=(v,m)=>{if(!v)throw Error(m)};
export function ownerKeys(){
 const x=JSON.parse(fs.readFileSync('owner-public.json'));
 return {rsa:createPublicKey(x.rsaPublicKey),ec:createPublicKey({key:Buffer.from(x.manifestPublicKey,'base64url'),type:'spki',format:'der'})};
}
export function parseSignedManifest(bytes,keys=ownerKeys(),allowExpired=false){
 need(bytes.length>0&&bytes.length<=32768,'manifest size');
 const outer=JSON.parse(bytes);need(Object.keys(outer).sort().join(',')==='payload,signature','manifest envelope');
 const dec=x=>{need(typeof x==='string'&&/^[A-Za-z0-9_-]+$/.test(x),'base64url');const v=Buffer.from(x,'base64url');need(v.toString('base64url')===x,'canonical base64url');return v;};
 const payload=dec(outer.payload),sig=dec(outer.signature);
 need(payload.length<=8192&&sig.length<=72&&verify('sha256',payload,keys.ec,sig),'manifest P256 signature');
 const m=JSON.parse(payload);
 const fields=['protocol','applicationId','channel','dataSchema','revision','version','commit','nativeMin','nativeMax','issuedAt','expiresAt','bytes','sha256','plainSha256','checksumV4','sessionKey','url'];
 need(Object.keys(m).join(',')===fields.join(',')&&JSON.stringify(m)===payload.toString('utf8'),'manifest canonical form');
 need(m.protocol===1&&m.applicationId==='dev.osmanjimenez.fuentra'&&m.channel==='sideload'&&m.dataSchema===2&&m.nativeMin===2&&m.nativeMax===2,'native compatibility');
 need(Number.isSafeInteger(m.revision)&&m.revision>0&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(m.version)&&/^[a-f0-9]{40}$/.test(m.commit),'version/revision/commit');
 const now=Math.floor(Date.now()/1000);need(Number.isSafeInteger(m.issuedAt)&&Number.isSafeInteger(m.expiresAt)&&m.issuedAt<=now+300&&m.expiresAt>m.issuedAt&&m.expiresAt-m.issuedAt<=2592000&&(allowExpired||m.expiresAt>now),'validity');
 need(Number.isSafeInteger(m.bytes)&&m.bytes>0&&m.bytes<=10485760&&m.bytes%16===0&&/^[a-f0-9]{64}$/.test(m.sha256)&&/^[a-f0-9]{64}$/.test(m.plainSha256)&&/^[a-f0-9]{512}$/.test(m.checksumV4)&&/^[A-Za-z0-9+/]{22}==:[A-Za-z0-9+/]{342}==$/.test(m.sessionKey),'crypto metadata');
 const raw=publicDecrypt({key:keys.rsa,padding:constants.RSA_PKCS1_PADDING},Buffer.from(m.checksumV4,'hex'));
 need(raw.toString('hex')===m.plainSha256+m.sha256,'RSA checksum');
 const tag='ota-v'+m.version+'-r'+m.revision+'-'+m.commit.slice(0,12),asset='Fuentra-ota-'+m.version+'-r'+m.revision+'.zip.enc';
 need(m.url==='https://github.com/OsmanJimenez/Fuentra/releases/download/'+tag+'/'+asset,'immutable release URL');
 return {m,tag,asset};
}
export function decryptBundle(m,bytes,keys=ownerKeys()){
 need(bytes.length===m.bytes&&sha(bytes)===m.sha256,'ciphertext digest');
 const [iv,encrypted]=m.sessionKey.split(':');const session=publicDecrypt({key:keys.rsa,padding:constants.RSA_PKCS1_PADDING},Buffer.from(encrypted,'base64'));
 need(session.length===16,'session key');const dec=createDecipheriv('aes-128-cbc',session,Buffer.from(iv,'base64'));
 const plain=Buffer.concat([dec.update(bytes),dec.final()]);session.fill(0);need(sha(plain)===m.plainSha256,'plaintext digest');return plain;
}
export function verifyExactApkAssets(apk,plainZip){
 const temp=fs.mkdtempSync('/tmp/fuentra-baseline-');
 try{const file=temp+'/bundle.zip';fs.writeFileSync(file,plainZip,{mode:0o600});execFileSync('python3',['-c',`import zipfile,sys,hashlib
def contents(z,prefix=''):
 out={}
 for n in z.namelist():
  if n.endswith('/') or not n.startswith(prefix):continue
  p=n[len(prefix):]
  assert p and not p.startswith('/') and '..' not in p.split('/') and '\\\\' not in p and p not in out
  out[p]=hashlib.sha256(z.read(n)).hexdigest()
 return out
with zipfile.ZipFile(sys.argv[1]) as a,zipfile.ZipFile(sys.argv[2]) as b:
 x=contents(a,'assets/public/');y=contents(b)
 assert x==y and 0<len(x)<=512, 'Baseline differs from actual native web assets'
 index=b.read('index.html')
 assert b'<base href="/">' in index and b'<fn-root>' in index and b'fuentra-ota-fixture' not in index
`,apk,file],{stdio:'inherit'});}finally{fs.rmSync(temp,{recursive:true,force:true});}
}
