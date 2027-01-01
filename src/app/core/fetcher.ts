import { Injectable } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { feedRequest, assertAuthenticatedResponse } from '../domain/privacy-policy';
@Injectable({providedIn:'root'})
export class FeedFetcherService {
 async fetchText(url:string,corsRelayUrl='',basicAuth=''):Promise<string>{
   const native=Capacitor.isNativePlatform(),req=feedRequest(url,corsRelayUrl,basicAuth,native);
   if(native){
     const res=await CapacitorHttp.get({url:req.target,headers:req.headers,connectTimeout:12000,readTimeout:15000,disableRedirects:req.disableRedirects});
     assertAuthenticatedResponse(req,res.status,res.url);
     if(res.status<200||res.status>=400)throw Error(`El servidor respondió con estado HTTP ${res.status}.`);
     return typeof res.data==='string'?res.data:JSON.stringify(res.data);
   }
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),14000);
   try{
     const res=await fetch(req.target,{method:'GET',headers:req.headers,signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:req.disableRedirects?'error':'follow'});
     assertAuthenticatedResponse(req,res.status,res.url);
     if(!res.ok)throw Error(`El servidor respondió con estado HTTP ${res.status}.`);
     return await res.text();
   }catch(err){
     if(err instanceof Error&&err.name==='AbortError')throw Error('Tiempo de espera agotado al consultar la fuente.');
     if(req.authenticated)throw Error('No se pudo consultar la URL HTTPS privada directa; comprueba CORS, credenciales y que no redirija.');
     if(!corsRelayUrl.trim())throw Error('El navegador no pudo leer la fuente directamente. Puede ser CORS; importa XML/OPML o configura un proxy de confianza.');
     throw err;
   }finally{clearTimeout(timer);}
 }
}
