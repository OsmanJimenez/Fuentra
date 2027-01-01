import {spawnSync} from 'node:child_process';
const enabled=process.env.PHOTOLAYRA_OTA_ENABLED==='true';
if(enabled){for(const p of ['scripts/materialize-ota-runtime.mjs','.ota-runtime/generated/scripts/patch-capgo-local.mjs']){const r=spawnSync(process.execPath,[p],{stdio:'inherit'});if(r.status!==0)throw Error('OTA sync failed');}}else console.log('OTA runtime disabled');
