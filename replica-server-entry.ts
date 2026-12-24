import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {Readable} from 'node:stream';
import {gunzipSync} from 'node:zlib';
import {
 AUTH_MODE,
 DATA_DIR,
 checkLoginRate,
 clearLoginFailures,
 createSession,
 initialize,
 recordLoginFailure,
 revokeSession,
 sessionInfo,
 validToken,
} from './replica-runtime';
import * as api from './replica-api';

const assets=JSON.parse(gunzipSync(fs.readFileSync(new URL('./replica-assets.json.gz',import.meta.url))).toString());
const appJs=fs.readFileSync(new URL('./replica-app.js',import.meta.url));
const appCss=fs.readFileSync(new URL('./replica-app.css',import.meta.url));
const appVer=crypto.createHash('sha256').update(appJs).update(appCss).digest('hex').slice(0,10);

const routes={
 '/api/workspace':api.workspace,
 '/api/corpus':api.corpus,
 '/api/extraction':api.extraction,
 '/api/extraction/seed':api.extractionSeed,
 '/api/event-chain':api.eventChain,
 '/api/zotero':api.zotero,
 '/api/local-library':api.localLibrary,
 '/api/files':api.files,
 '/api/backup':api.backup,
 '/api/share':api.share,
 '/api/knowledge/export':api.knowledgeExport,
 '/api/public/workspace':api.publicWorkspace,
};

const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>识链 · 洪涝灾害链研究工作台</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/replica-app.css?v=${appVer}"></head><body><div id="root"></div><script type="module" src="/replica-app.js?v=${appVer}"></script></body></html>`;

function clientIp(req:http.IncomingMessage){
 const xf=req.headers['x-forwarded-for'];
 if(typeof xf==='string'&&xf.trim())return xf.split(',')[0].trim();
 return req.socket.remoteAddress||'unknown';
}

function isHttpsReq(req:http.IncomingMessage){
 const proto=req.headers['x-forwarded-proto'];
 if(typeof proto==='string')return proto.split(',')[0].trim()==='https';
 return Boolean(process.env.RAILWAY_ENVIRONMENT_ID);
}

function buildCookie(token:string,maxAge:number,secure:boolean){
 return `flood_session=${token}; Path=/; HttpOnly; ${secure?'Secure; ':''}SameSite=Strict; Max-Age=${maxAge}`;
}

http.createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url!,'http://localhost').pathname;
  if(pathname==='/health'){res.end('ok');return;}
  const proto=isHttpsReq(req)?'https':'http';
  const host=String(req.headers['x-forwarded-host']||req.headers.host||'localhost');
  const request=new Request(`${proto}://${host}${req.url}`,{
   method:req.method,
   headers:req.headers as any,
   ...(!['GET','HEAD'].includes(req.method!)?{body:Readable.toWeb(req) as any,duplex:'half'}:{}),
  });
  let response:Response;
  if(pathname==='/api/session'){
   const secure=isHttpsReq(req);
   if(req.method==='POST'){
    const body=await request.json().catch(()=>({})) as any;
    if(body?.action==='logout'){
     revokeSession(request);
     response=Response.json({manage:false},{headers:{'Set-Cookie':buildCookie('',0,secure),'Cache-Control':'no-store'}});
    }else{
     const ip=clientIp(req);
     const gate=checkLoginRate(ip);
     if(gate.blocked){
      response=Response.json({error:`尝试次数过多，请 ${Math.ceil(gate.retryAfter/60)} 分钟后再试`},{status:429,headers:{'Retry-After':String(gate.retryAfter),'Cache-Control':'no-store'}});
     }else{
      const token=typeof body?.token==='string'?body.token.trim():'';
      if(!validToken(token)){
       recordLoginFailure(ip);
       response=Response.json({error:'访问码不正确'},{status:401,headers:{'Cache-Control':'no-store'}});
      }else{
       clearLoginFailures(ip);
       await initialize(token);
       const s=createSession();
       response=Response.json(
        {...sessionInfo(new Request(request.url,{headers:{cookie:`flood_session=${s.token}`}})),manage:true},
        {headers:{'Set-Cookie':buildCookie(s.token,s.maxAge,secure),'Cache-Control':'no-store'}},
       );
      }
     }
    }
   }else if(req.method==='DELETE'){
    revokeSession(request);
    response=Response.json({manage:false},{headers:{'Set-Cookie':buildCookie('',0,secure),'Cache-Control':'no-store'}});
   }else{
    response=Response.json(sessionInfo(request),{headers:{'Cache-Control':'no-store'}});
   }
  }else if(routes[pathname as keyof typeof routes]){
   const handlers:any=routes[pathname as keyof typeof routes];
   response=handlers[req.method!]?await handlers[req.method!](request):new Response('Method not allowed',{status:405});
  }else if(pathname.startsWith('/api/')){
   response=Response.json({error:'接口不存在'},{status:404});
  }else if(pathname==='/replica-app.js'){
   response=new Response(appJs,{headers:{'content-type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}});
  }else if(pathname==='/replica-app.css'){
   response=new Response(appCss,{headers:{'content-type':'text/css; charset=utf-8','Cache-Control':'no-store'}});
  }else if(assets[pathname]){
   response=new Response(Buffer.from(assets[pathname].data,'base64'),{headers:{'content-type':assets[pathname].mime,'Cache-Control':'public, max-age=3600'}});
  }else if(pathname==='/'||pathname.startsWith('/signin')){
   response=new Response(html,{headers:{'content-type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  }else{
   response=new Response('Not found',{status:404});
  }
  res.writeHead(response.status,Object.fromEntries(response.headers));
  if(response.body)Readable.fromWeb(response.body as any).pipe(res);else res.end();
 }catch(e){
  res.writeHead(500,{'content-type':'application/json'});
  res.end(JSON.stringify({error:e instanceof Error?e.message:'服务未完成'}));
 }
}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>{
 console.log(`完整识链工作台已启动（auth=${AUTH_MODE}, dataDir=${DATA_DIR}）`);
});
