const {chromium}=require(process.env.KART_PLAYWRIGHT||'playwright');
const {once}=require('node:events'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const {startServer}=await import('../server/start.mjs');
 const server=startServer(0);await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const errors=[];
 const p=await browser.newPage({viewport:{width:1120,height:690}});
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,150))});
 async function shot(name){
   if(process.env.KART_SHOTS)await p.screenshot({path:path.join(process.env.KART_SHOTS,'ext-'+name+'.jpg')});
 }
 p.setDefaultTimeout(50000);
 try{
 if(!process.argv.includes('--events')){
   await p.goto(base+'/play.html?track=climb&laps=1');
   await p.waitForSelector('#lan[open]');await p.fill('#lanName','北風');await p.click('[data-do=create]');
   await p.waitForSelector('[data-do=ready]');
   const code=(await p.textContent('#lanTitle')).match(/\d{6}/)[0];
   const room=async data=>(await fetch(base+'/room',{method:'POST',body:JSON.stringify({...data,code}),headers:{'Content-Type':'application/json'}})).json();
   const guest=await room({action:'join',track:'climb',laps:1,items:0,name:'小鳥'});
   assert(guest.token);
   await p.click('[data-do=ready]');
   await room({action:'ready',token:guest.token,ready:true});
   await p.click('[data-do=start]');await p.waitForSelector('#lanLive:visible');
   await p.keyboard.down('ArrowUp');
   await p.waitForTimeout(6700);await shot('climb');
   const status=await room({action:'poll',token:guest.token});
   assert(status.game.cars.some(c=>c.speed>0));
   console.log('PASS 2-player climb',status.game.cars.map(c=>[c.name,c.progress,c.speed]));
   await p.keyboard.up('ArrowUp');
   await p.evaluate(()=>document.querySelector('#lanExit').click());
 }
 await p.goto(base+'/play.html?track=field&laps=1');
 await p.waitForSelector('#openEvents:visible');
 await shot('home');
 await p.click('#moreGarage');
 await p.waitForSelector('#workshop:visible');
 assert.equal(await p.locator('#workshop .extras button').count(),9);
 await shot('shop');
 await p.goto(base+'/play.html?track=field&laps=1#events0');
 await p.waitForSelector('#events[open]');await shot('menu');
 await p.click('[data-event=sky]');await p.waitForSelector('#eventRace');
 await p.keyboard.down('ArrowUp');await p.waitForTimeout(1800);await shot('sky');
 assert(!/0\.0 秒　0 km/.test(await p.innerText('#clock')));
 await p.keyboard.up('ArrowUp');
 console.log('PASS sky',await p.innerText('#clock'));
 await p.click('#eventRace>a');await p.click('[data-tab="2"]');await p.click('[data-event=quiz]');
 await p.waitForSelector('#eventRace');
 await p.keyboard.down('ArrowUp');
 await p.waitForSelector('#eventRace section:visible');await p.keyboard.up('ArrowUp');
 await shot('quiz');
 await p.click('#eventRace section button:nth-of-type(2)');
 assert.match(await p.innerText('#eventRace section p'),/2 秒/);
 await p.click('#eventRace section button:nth-of-type(1)');
 await p.waitForSelector('#eventRace section[hidden]',{state:'attached'});
 await p.goto(base+'/campus/index.html?style=block&drive=1&track=campus-b1&sprint=1&qa=1');
 await p.waitForSelector('#trial-speed');
 await p.keyboard.down('ArrowUp');await p.waitForTimeout(1300);await p.keyboard.up('ArrowUp');
 console.log('PASS quiz, B1',await p.innerText('#trial-speed'));
 await shot('sprint');
 await p.keyboard.down('ArrowUp');
 const b1=await p.evaluate(()=>{
   const h=window.__southTrial;h.externalStep=true;
   for(let i=0;i<12000&&!h.trial.complete;i++)h.advanceRace(1/60);
   return [h.trial.complete,h.trial.passed,h.trial.state.surface,h.trial.recoveries];
 });
 console.log('B1 sprint',b1);assert(b1[0]);
 await p.keyboard.up('ArrowUp');
 assert.deepEqual(errors,[]);
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
