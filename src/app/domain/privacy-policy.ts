/** Request policy shared by native/browser callers; no network or secrets in tests. */
export function safeFeedUrl(raw:string):URL {
 let url:URL;try{url=new URL(raw.trim());}catch{throw Error('Introduce una URL válida http:// o https://.');}
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('La fuente debe ser HTTP(S) y no incluir credenciales en la URL.');
 return url;
}
export function feedRequest(url:string,relay:string,basicAuth:string,native:boolean){
 const source=safeFeedUrl(url),credentials=basicAuth.trim();
 const headers:Record<string,string>={Accept:'application/rss+xml, application/atom+xml, application/feed+json, application/xml, text/xml, text/html, */*'};
 let target=source;
 if(credentials){
   if(source.protocol!=='https:')throw Error('La autenticación de fuentes privadas exige HTTPS directo.');
   if(!native&&relay.trim())throw Error('Desactiva el proxy CORS para consultar una fuente autenticada: las credenciales nunca se envían a un proxy.');
   if(credentials.indexOf(':')<1||/[\u0000-\u001f\u007f]/.test(credentials))throw Error('Usa usuario:contraseña sin caracteres de control.');
   const bytes=new TextEncoder().encode(credentials);
   let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
   headers.Authorization='Basic '+btoa(binary);
 }else if(!native&&relay.trim()){
   const value=relay.trim();
   target=safeFeedUrl(value.includes('{url}')?value.replace('{url}',encodeURIComponent(source.href)):value+encodeURIComponent(source.href));
 }
 return {target:target.href,origin:source.origin,headers,authenticated:!!credentials,disableRedirects:!!credentials};
}
export function assertAuthenticatedResponse(request:ReturnType<typeof feedRequest>,status:number,responseUrl?:string){
 if(request.authenticated&&(status>=300||status<200||responseUrl&&safeFeedUrl(responseUrl).origin!==request.origin))throw Error('La fuente privada devolvió una redirección o una respuesta no válida; usa su URL HTTPS final.');
}
export function stripUrlUserinfo(raw:string):string {
 try{const u=new URL(raw);if(!u.username&&!u.password)return raw;u.username='';u.password='';return u.href;}catch{return raw;}
}
/** Conservative CSS subset: reject resource-bearing syntax before inserting any stylesheet.
 * Reject escape characters rather than attempting to decode CSS tokenization, and remove
 * comments before checking identifier spellings. Layout, selectors, variables, colors and media queries remain.
 */
export function safeCustomCss(raw:string):string|null {
 if(typeof raw!=='string'||raw.length>65536||/[\\\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw))return null;
 const clean=raw.replace(/\/\*[\s\S]*?\*\//g,'');
 if(/\/\*|<\/?style\b|@\s*import\b|\b(?:url|src|(?:-webkit-)?image-set|image|(?:-webkit-)?cross-fade)\s*\(/i.test(clean))return null;
 return clean.trim();
}
