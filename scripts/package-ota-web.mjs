import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';
const out=path.join(process.env.RUNNER_TEMP,'fuentra-ota-web');fs.mkdirSync(out,{recursive:true});
const dir=path.resolve('dist/fuentra/browser');
const index=fs.readFileSync(path.join(dir,'index.html'),'utf8');if(!index.includes('<base href="/">')||!index.includes('<fn-root>')||index.includes('fuentra-ota-fixture'))throw Error('Invalid native-root web artifact');
const zip=path.join(out,'Fuentra-ota-web.zip');execFileSync('zip',['-q','-r',zip,'.'],{cwd:dir});const bytes=fs.readFileSync(zip);
const commit=process.env.GITHUB_SHA??null;fs.writeFileSync(path.join(out,'ota-web-manifest.json'),JSON.stringify({commit,applicationId:'dev.osmanjimenez.fuentra',dataSchema:2,nativeBuild:2,baseHref:'/',bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')},null,2)+'\n');
