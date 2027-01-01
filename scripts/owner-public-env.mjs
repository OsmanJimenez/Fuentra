import fs from 'node:fs';import crypto from 'node:crypto';
const data=JSON.parse(fs.readFileSync('owner-public.json','utf8'));
if(!/^[0-9a-f]{64}$/.test(data.certificateSha256))throw Error('Invalid owner certificate fingerprint');
const rsa=crypto.createPublicKey(data.rsaPublicKey),ec=crypto.createPublicKey({key:Buffer.from(data.manifestPublicKey,'base64url'),format:'der',type:'spki'});
if(rsa.asymmetricKeyType!=='rsa'||rsa.asymmetricKeyDetails.modulusLength!==2048||ec.asymmetricKeyType!=='ec'||ec.asymmetricKeyDetails.namedCurve!=='prime256v1')throw Error('Owner public anchors invalid');
if(!process.env.GITHUB_ENV)throw Error('GITHUB_ENV required');
fs.appendFileSync(process.env.GITHUB_ENV,'PHOTOLAYRA_OTA_ENABLED=true\nPHOTOLAYRA_OTA_FIXTURE=false\nPHOTOLAYRA_OTA_CHANNEL=sideload\nANDROID_SIGNING_CERT_SHA256='+data.certificateSha256+'\nPHOTOLAYRA_OTA_RSA_PUBLIC_KEY='+data.rsaPublicKey.replaceAll('\n','\\n')+'\nPHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY='+data.manifestPublicKey+'\n');
