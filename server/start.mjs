import {createServer} from 'node:http';
import {createServer as createSecureServer} from 'node:https';
import {readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,relative,isAbsolute,extname} from 'node:path';
import {networkInterfaces} from 'node:os';
import {Rooms} from './rooms.mjs';

const root=fileURLToPath(new URL('../site/',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json','.glb':'model/gltf-binary','.wasm':'application/wasm'};
export function startServer(port=5190,host='127.0.0.1',{clientOrigin='',publicHost='',tls,staticOnly=false}={}){
  // Direct TLS or a trusted reverse proxy. Never use a forwarded host to authorize clients.
  if(publicHost&&new URL('https://'+publicHost).host!==publicHost)throw Error('KART_PUBLIC_HOST must be a hostname with optional port');
  if(clientOrigin&&(new URL(clientOrigin).origin!==clientOrigin||!clientOrigin.startsWith('https://')))throw Error('KART_CLIENT_ORIGIN must be a single HTTPS origin');
  const watchers=new Map(),limits=new Map();
  function allowed(address,kind,limit){
    const key=address+'|'+kind,now=Date.now();
    let window=limits.get(key);
    if(!window||now>=window.until){
      window={until:now+10000,count:0};
      limits.set(key,window);
    }
    return ++window.count<=limit;
  }
  function watch(res,b){
    const room=rooms.rooms.get(b.code),p=room?.players.find(x=>!x.out&&x.token===b.token);
    if(!p)throw Error('已離開房間，請重新加入。');
    watchers.get(p)?.end();
    watchers.set(p,res);
    res.setHeader('Content-Type','application/x-ndjson');
    res.setHeader('X-Accel-Buffering','no');
    res.setHeader('Cache-Control','no-store, no-transform');
    res.on('close',()=>{if(watchers.get(p)===res)watchers.delete(p);});
    res.room=room;
    res.write(JSON.stringify(rooms.snapshot(room,p))+'\n');
  }
  const rooms=new Rooms();
  const server=tls?createSecureServer(tls):createServer();
  server.on('request',async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    const end=(status,message)=>{res.statusCode=status;res.end(message);};
    if(req.url==='/healthz')return end(200,'ok');
    // Only the teacher sitting at this machine can manage a class.
    const localTeacher=!staticOnly&&!publicHost&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)&&
      ['localhost','127.0.0.1','[::1]'].some(h=>req.headers.host===h+':'+req.socket.localPort);
    const teacher=req.url==='/class';
    if(teacher||req.url==='/room'||req.url==='/watch'){
      if(staticOnly)return end(404);
      const origin=req.headers.origin;
      if(teacher&&(!localTeacher||origin&&origin!==(tls?'https://':'http://')+req.headers.host))return end(403,'{}');
      if(!teacher&&origin&&clientOrigin&&origin===clientOrigin){
        res.setHeader('Access-Control-Allow-Origin',clientOrigin);
        res.setHeader('Vary','Origin');
        res.setHeader('Access-Control-Allow-Headers','Content-Type');
        res.setHeader('Access-Control-Allow-Methods','POST');
        res.setHeader('Access-Control-Max-Age','600');
        if(req.method==='OPTIONS')return end(204);
      }else if(origin&&origin!==(publicHost?'https://'+publicHost:(tls?'https://':'http://')+req.headers.host))return end(403,'{}');
      res.setHeader('Content-Type','application/json');
      if(req.method!=='POST'||req.headers['content-type']!=='application/json')return end(403,'{}');
      let data='';
      try{
        req.setEncoding('utf8');
        for await(const chunk of req){data+=chunk;if(data.length>1200)return end(413,'{}');}
        const b=JSON.parse(data);
        if(!b||typeof b.action!=='string')return end(400,'{}');
        const ip=req.socket.remoteAddress;
        const kind=req.url==='/watch'?'watch':b.action==='create'?'create':b.action==='join'?'join':'update';
        if(!allowed(ip,kind,{watch:160,create:24,join:100,update:16000}[kind]))return end(429,JSON.stringify({error:'操作太頻繁，請稍候再試。'}));
        if(teacher)return end(200,JSON.stringify(rooms.control(b)));
        if(req.url==='/watch')return watch(res,b);
        return end(200,JSON.stringify(rooms.handle(b)));
      }catch(e){return end(400,JSON.stringify({error:/^[\u3400-\u9fff]/.test(e.message)?e.message:'無法處理連線要求。'}));}
    }
    try{
      if(!['GET','HEAD'].includes(req.method))return end(405);
      const url=new URL(req.url,'http://localhost');
      const path=decodeURIComponent(url.pathname);
      if(/[\\:\0]/.test(path))return end(400);
      const file=resolve(root,'.'+path+(path.endsWith('/')?'index.html':''));
      const rel=relative(root,file),mime=types[extname(file)];
      if(isAbsolute(rel)||rel.startsWith('..')||!mime)return end(404);
      let bytes=await readFile(file);
      if(!staticOnly&&rel==='play.html')bytes=bytes.toString().replace('<head>','<head><meta name="kart-lan" content="1">');
      if(localTeacher&&(rel==='play.html'||rel==='teacher.html')){
        const ips=host==='0.0.0.0'&&!tls?Object.values(networkInterfaces()).flat().filter(a=>a.family==='IPv4'&&!a.internal).map(a=>'http://'+a.address+':'+req.socket.localPort+'/'):[];
        bytes=bytes.toString().replace('<head>','<head><meta name="kart-teacher" content="1"><meta name="kart-invites" content="'+ips.join(' ')+'">');
      }
      if(rel==='teacher.html')res.setHeader('Content-Security-Policy',"frame-ancestors 'none'");
      res.setHeader('Content-Type',mime);end(200,bytes);
    }catch{end(404);}
  });
  let previous=0;
  const timer=setInterval(()=>{
    const now=performance.now();
    rooms.tick(now);
    if(now-previous<48)return;
    previous=now;
    for(const [p,res] of watchers){
      const room=res.room;
      if(rooms.rooms.get(room.code)!==room||p.out||!room.players.includes(p)||room.phase!=='race'){
        watchers.delete(p);res.end();continue;
      }
      if(!res.writableNeedDrain&&!res.destroyed)res.write(JSON.stringify(rooms.snapshot(room,p,now))+'\n');
    }
    for(const [key,value] of limits)if(Date.now()>=value.until)limits.delete(key);
  },1000/60);
  timer.unref();server.on('close',()=>clearInterval(timer));
  return server.listen(port,host);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const lan=process.argv.includes('--lan'),port=Number(process.env.PORT||5190);
  const publicHost=process.env.KART_PUBLIC_HOST||'';
  const {KART_TLS_CERT:cert,KART_TLS_KEY:key}=process.env;
  if(!!cert!==!!key)throw Error('Set both KART_TLS_CERT and KART_TLS_KEY');
  const tls=cert?{cert:await readFile(cert),key:await readFile(key)}:undefined;
  if(process.argv.includes('--public')&&!publicHost)throw Error('Set KART_PUBLIC_HOST to the HTTPS hostname of this service.');
  const server=startServer(port,lan||publicHost?'0.0.0.0':'127.0.0.1',{publicHost,tls,clientOrigin:process.env.KART_CLIENT_ORIGIN});
  server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'連線伺服器已啟動或連接埠被占用。':e.message);process.exitCode=1;});
  server.on('listening',()=>{
    if(!publicHost)console.log('溪口卡丁車 M19   '+(tls?'https':'http')+'://127.0.0.1:'+port+'/');
    if(lan&&!publicHost&&!tls)console.log('教師控制台 http://127.0.0.1:'+port+'/teacher.html');
    if(publicHost)console.log('連線競賽 https://'+publicHost+'/');
    if(lan&&!publicHost&&!tls)for(const addr of Object.values(networkInterfaces()).flat()){
      if(!addr.internal&&addr.family==='IPv4')console.log('同網路玩家可開啟 http://'+addr.address+':'+port+'/');
    }
    console.log('按 Ctrl+C 結束，房間與成績會一併清除。');
  });
}
