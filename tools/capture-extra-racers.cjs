const {chromium}=require(process.env.KART_PLAYWRIGHT||'playwright');
const {once}=require('node:events'),fs=require('node:fs'),crypto=require('node:crypto');
(async()=>{
 const {startServer}=await import('../server/start.mjs');
 const server=startServer(0);await once(server,'listening');
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage();
  p.on('pageerror',e=>console.error(e.stack));
  await p.goto('http://127.0.0.1:'+server.address().port+'/portrait-export.html');
  await p.waitForSelector('body[data-ready=true]',{state:'attached'});
  const file='site/portraits/manifest.json';
  const manifest=JSON.parse(fs.readFileSync(file));
  for(const id of ['hare','dormouse']){
    const data=await p.locator('img[data-racer='+id+']').getAttribute('src');
    fs.writeFileSync('site/portraits/'+id+'.png',Buffer.from(data.split(',')[1],'base64'));
    if(!manifest.ids.includes(id))manifest.ids.push(id);
  }
  for(const path of ['site/animal-model.js','site/racer-catalog.js']){
    const source=fs.readFileSync(path,'utf8').replace(/\r\n/g,'\n').replace(/\?build=[A-Za-z0-9-]+/g,'');
    manifest.sourceHashes[path]=crypto.createHash('sha256').update(source).digest('hex');
  }
  manifest.revision='M18: ten drivers rendered from buildKart';
  fs.writeFileSync(file,JSON.stringify(manifest,null,2)+'\n');
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
