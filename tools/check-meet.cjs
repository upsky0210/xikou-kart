// Optional browser integration. Only accelerate the existing QA pilot, not player inputs.
const {chromium}=require(process.env.KART_PLAYWRIGHT||'playwright');
const {once}=require('node:events'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const {startServer}=await import('../server/start.mjs');
 const server=startServer(0);await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const errors=[];
 async function page(){
   const p=await browser.newPage({viewport:{width:1280,height:780},reducedMotion:'reduce'});
   p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
   await p.route('**/drive-scene.js*',async r=>{
     const res=await r.fetch();
     await r.fulfill({response:res,body:(await res.text()).replace('renderer.render(scene,camera);','if(!window.painted){renderer.render(scene,camera);window.painted=true;}').replace('let remaining=Math.min(elapsed,5)','let remaining=1.5')});
   });
   return p;
 }
 async function shot(p,name){
   if(process.env.KART_SHOTS)await p.screenshot({path:path.join(process.env.KART_SHOTS,'meet-'+name+'.jpg')});
 }
 try{
   if(!process.argv.includes('--class')){
     const p=await page();
     await p.goto(base+'/play.html?track=field&laps=1&qa=1');
     await p.waitForSelector('body[data-ready=true]',{state:'attached'});
     await p.fill('#playerName','測試');
     await p.click('#openCup');
     await shot(p,'cup');
     await p.setViewportSize({width:375,height:680});
     await shot(p,'phone');
     assert(await p.locator('#cup').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     await p.setViewportSize({width:1280,height:780});
     for(let i=1;i<=4;i++){
       await p.click('#cupPlay');
       await p.waitForSelector('#cup[open] #cupStops .played:nth-child('+i+')',{timeout:50000});
       console.log('PASS stage',i,await p.textContent('#cupAlert'));
       if(i===2){
         await p.reload();await p.waitForSelector('body[data-ready=true]',{state:'attached'});
         await p.fill('#playerName','測試');await p.click('#openCup');
         assert.equal(await p.locator('#cupStops .played').count(),2);
       }
     }
     await shot(p,'final');
     assert.match(await p.textContent('#cupCase'),/完賽 1 季/);
     await p.close();
   }
   if(!process.argv.includes('--cup')){
     const t=await page();await t.goto(base+'/teacher.html');
     await t.selectOption('#groups','2');
     await t.click('#create button');
     await t.waitForSelector('#group2');
     const code=await t.innerText('#code');
     const room=async data=>(await fetch(base+'/room',{method:'POST',body:JSON.stringify(data),headers:{'Content-Type':'application/json'}})).json();
     const p=await page();
     await p.goto(base+'/play.html?track=field&laps=1');
     await p.waitForSelector('body[data-ready=true]',{state:'attached'});
     await shot(p,'menu');
     await p.click('#openLan');await p.fill('#lanName','小橘');await p.fill('#lanCode',code);
     await p.click('[data-do=join]');await p.click('[data-do=ready]');
     assert.equal(await p.locator('[data-do=start]').count(),0);
     const players=[];
     for(const name of ['小鹿','小羊','小熊']){
       const r=await room({action:'join',track:'field',laps:1,items:0,name,code});
       players.push({code:r.code,token:r.token});
       await room({action:'ready',...players.at(-1),ready:true});
     }
     await t.click('#all',{timeout:7000});
     await t.waitForSelector('canvas:visible');await p.waitForSelector('#lanLive:visible');
     await shot(t,'teacher');
     t.on('dialog',d=>d.accept());
     await t.click('#group1 [data-act=stop]');
     await t.waitForSelector('#group1 [data-act=back]');
     const download=t.waitForEvent('download');
     await t.click('#csv');
     assert.match((await download).suggestedFilename(),/csv$/);
     await t.click('#group1 [data-act=back]');
     await p.waitForSelector('[data-do=ready]');
     console.log('PASS teacher and student pages, start, viewing, stop, CSV and rematch');
   }
   assert.deepEqual(errors,[]);
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
