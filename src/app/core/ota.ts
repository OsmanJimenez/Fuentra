import { Injectable, inject, signal } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { FuentraStore } from './store';

interface Status { enabled:boolean; pending:boolean; revision:number; scheduledRevision?:number; activationRequested?:boolean; }
interface Offer { available:true; version:string; revision:number; bytes:number; token:string; }
const native=registerPlugin<{status():Promise<Status>;check():Promise<Offer|{available:false;reason?:string}>;downloadAndSchedule(o:{revision:number;token:string}):Promise<{scheduled:boolean;revision:number}>;activate():Promise<{activated:boolean;revision:number}>}>('PhotoLayraOta');
const updater=registerPlugin<{notifyAppReady():Promise<unknown>;reload():Promise<void>;current():Promise<{bundle?:{id?:string;version?:string;status?:string}}>}>('CapacitorUpdater');
@Injectable({providedIn:'root'})
export class FuentraOta {
 private readonly store=inject(FuentraStore);
 readonly enabled=signal(false);readonly state=signal<Status|null>(null);readonly offer=signal<Offer|null>(null);
 readonly busy=signal(false);readonly restartLocked=signal(false);readonly message=signal('');readonly webVersion=signal('Incluida en APK');
 private readonly bundledVersion='1.1.0';
 private strictlyNewer(candidate:string,current:string):boolean{const a=candidate.split('.').map(Number),b=current.split('.').map(Number);if(a.length!==3||b.length!==3||[...a,...b].some(x=>!Number.isSafeInteger(x)||x<0))return false;for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i];}return false;}
 private started=false;private verifying=false;private ready=false;
 start(){
  if(this.started||!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=='android'||!Capacitor.isPluginAvailable('PhotoLayraOta')||!Capacitor.isPluginAvailable('CapacitorUpdater'))return;
  this.started=true;
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void this.refresh().then(()=>this.health());});
  void this.refresh().then(()=>this.health());
 }
 async refresh(){
  try{
   const s=await native.status();this.state.set(s);this.enabled.set(s.enabled===true);
   if(s.pending)this.offer.set(null);
   if(s.activationRequested===true){this.restartLocked.set(true);this.message.set('Reinicio pendiente; espera la comprobación de integridad.');}
   if(s.enabled){const v=(await updater.current()).bundle;this.webVersion.set(v?.id==='builtin'||!v?.version?'Incluida en APK':v.version.replace(/\+ota\.\d+$/,''));}
  }catch{this.enabled.set(false);}
 }
 private async health(){
  if(!this.enabled()||this.ready||this.verifying||document.hidden||location.origin!=='https://localhost'||navigator.serviceWorker?.controller)return;
  this.verifying=true;
  try{
   const state=this.state();
   if(state?.activationRequested===true){const v=(await updater.current()).bundle;if(!state.scheduledRevision||v?.id==='builtin'||!v?.version?.endsWith('+ota.'+state.scheduledRevision))return;}
   const until=performance.now()+24000;
   let healthy=false;
   do {
    if(document.hidden)return;
    await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
    healthy=!!document.querySelector('fn-root main.workspace')&&!!document.querySelector('fn-feed-list')&&await this.store.otaDurable();
    if(!healthy)await new Promise(r=>setTimeout(r,150));
   }while(!healthy&&performance.now()<until);
   if(!healthy)return;
   if(document.hidden||navigator.serviceWorker?.controller)return;
   await updater.notifyAppReady();this.ready=true;await this.refresh();
   for(let i=0;this.restartLocked()&&i<20;i++){
    const s=await native.status();this.state.set(s);
    if(s.enabled&&(s.pending===false||s.activationRequested===false)){this.restartLocked.set(false);this.message.set('');break;}
    await new Promise(r=>setTimeout(r,250));
   }
  }catch{/* Keep unhealthy bundle unacknowledged; native rollback is authoritative. */}finally{this.verifying=false;}
 }
 private safe(draftsClean:boolean){
  const a=document.activeElement;
  return draftsClean&&this.store.ready()&&this.store.activeTab()==='settings'&&!this.store.addModalOpen()&&!this.store.addModalBusy()&&!this.store.activeArticleId()&&!this.store.syncing()&&!this.store.otaBusy()&&!document.hidden&&!document.fullscreenElement&&
    !(a instanceof HTMLElement&&a.matches('input,textarea,[contenteditable="true"]'))&&!document.querySelector('[role="dialog"],dialog[open]');
 }
 async check(){
  if(!this.enabled()||this.busy()||this.restartLocked()||this.state()?.pending)return;
  this.busy.set(true);this.message.set('');this.offer.set(null);
  try{const v=await native.check();if(v.available){const current=this.webVersion()==='Incluida en APK'?this.bundledVersion:this.webVersion();if(this.strictlyNewer(v.version,current)){this.offer.set(v);this.message.set('Actualización web firmada disponible.');}else{this.message.set('La versión instalada ya está al día.');}}
   else this.message.set(v.reason==='OTA_CHECK_FAILED'?'No se pudo verificar la actualización.':'No hay una actualización firmada compatible y verificable.');}
  catch{this.message.set('No se pudo comprobar. Tu biblioteca sigue disponible.');}finally{this.busy.set(false);}
 }
 async download(){
  const o=this.offer();if(!o||!this.enabled()||this.busy()||this.restartLocked())return;
  this.busy.set(true);
  try{const v=await native.downloadAndSchedule({revision:o.revision,token:o.token});if(!v.scheduled)throw Error();this.offer.set(null);this.message.set('Descarga verificada. Reinicia desde Ajustes cuando estés listo.');}
  catch{this.offer.set(null);this.message.set('No se pudo descargar o validar.');}finally{await this.refresh();this.busy.set(false);}
 }
 async activate(draftsClean:()=>boolean){
  if(!this.enabled()||this.busy()||this.restartLocked()||!this.state()?.pending)return;
  if(!this.safe(draftsClean())){this.message.set('Guarda las preferencias y termina cualquier sincronización, edición o exportación antes de reiniciar.');return;}
  this.busy.set(true);this.restartLocked.set(true);let requested=false;
  try{
   if(!await this.store.otaDurable()||!this.safe(draftsClean()))throw Error('unsafe');
   requested=true;const r=await native.activate();if(!r.activated){requested=false;throw Error();}
   this.message.set('Reiniciando Fuentra…');await updater.reload();
  }catch{
   this.message.set(requested?'No se confirmó el reinicio. Cierra Fuentra desde recientes y vuelve a abrir.':'No fue posible reiniciar de forma segura; verifica tu biblioteca y vuelve a intentar.');
   await this.refresh();if(requested)try{const s=await native.status();if(s.enabled&&(!s.pending||s.activationRequested===false))requested=false;}catch{}
  }finally{if(!requested)this.restartLocked.set(false);this.busy.set(false);}
 }
}
