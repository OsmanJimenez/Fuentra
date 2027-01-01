import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
// Capacitor 9.2.1 official CLI checks CAP_TELEMETRY_DISABLED before reporting.
const args=process.argv.slice(2);if(!['sync android','open android'].includes(args.join(' ')))throw Error('Unsupported Capacitor command');
const p=spawnSync(process.execPath,[resolve('node_modules/@capacitor/cli/bin/capacitor'),...args],{stdio:'inherit',env:{...process.env,CAP_TELEMETRY_DISABLED:'1'}});
if(p.error)throw p.error;process.exit(p.status??1);
