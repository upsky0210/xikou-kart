// Optional Playwright integration. Runs on loopback without an external service.
// Test-only virtual drivers finish the race after manual steering and network checks.
const {chromium}=require(process.env.KART_PLAYWRIGHT||'playwright');
const path=require('node:path'),fs=require('node:fs'),{once}=require('node:events');
(async()=>{
const assert=require('node:assert/strict');
const dep=p=>import(require('url').pathToFileURL(path.resolve(p)).href);
const {Match}=await dep('server/match.mjs'),{createRouteDriver}=await dep('site/route-driver.js');
let ai=false;
const tick=Match.prototype.tick;
Match.prototype.tick=function(){
 if(ai)for(const car of this.cars){
   car.drive??=createRouteDriver(this.map.route);
   car.p.input=car.drive(car.state,car.race);
 }
 tick.call(this);
};
const {startServer}=await dep('server/start.mjs');
const tls=process.env.KART_TEST_CERT?{key:process.env.KART_TEST_KEY,cert:process.env.KART_TEST_CERT}:undefined;
delete process.env.KART_TEST_KEY;delete process.env.KART_TEST_CERT;
const srv=startServer(0,'127.0.0.1',{tls,staticOnly:!!tls});
await once(srv,'listening');
const base=(tls?'https':'http')+'://127.0.0.1:'+srv.address().port;
const api=tls?startServer(0,'127.0.0.1',{tls,clientOrigin:base}):srv;
if(api!==srv)await once(api,'listening');
const endpoint='https://127.0.0.1:'+api.address().port;
let streams=0;
api.on('request',req=>{if(req.method==='POST'&&req.url==='/watch')streams++;});
const shot=(p,name)=>process.env.KART_SHOTS?p.screenshot({path:path.join(process.env.KART_SHOTS,'m9-'+name+'.jpg')}):null;

const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const errors=[];
try{
 const setup=async(name)=>{
 const p=await browser.newPage({ignoreHTTPSErrors:!!tls,viewport:{width:920,height:650},reducedMotion:'reduce'});
 p.setDefaultTimeout(35000);
 p.on('pageerror',e=>{errors.push(e.message);console.log(name,'error',e.message)});
 p.on('console',m=>{if(m.type()==='error')console.log(name,m.text().slice(0,330))});
 if(name==='二號'&&process.env.KART_TEST_POLLING)await p.route('**/watch',r=>r.abort());
 if(tls){
   // Emulate the static Pages client on one HTTPS origin and the API on another.
   await p.route('**/online-config.js*',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync('site/online-config.js','utf8').replace("ROOM_ORIGIN=''","ROOM_ORIGIN='"+endpoint+"'")}));
 }
 await p.route('**/drive-scene.js*',async r=>{
 const res=await r.fetch();
 await r.fulfill({response:res,body:(await res.text()).replace('renderer.render(scene,camera);','if(!window.drawn||window.takeShot){window.drawn=true;window.takeShot=false;renderer.render(scene,camera);} ')});
 });
 await p.goto(base+'/play.html?'+(name==='二號'?'track=campus&laps=2':'track=field&laps=1&items=1&mode=items'));
 await p.waitForSelector('body[data-ready=true]',{state:'attached'});
 await p.click('#openLan');await p.fill('#lanName',name);
 return p;
 };
 const [a,b]=await Promise.all([setup('一號'),setup('二號')]);
 await a.click('[data-do=create]');await a.waitForSelector('[data-do=ready]');
 const code=(await a.innerText('#lanTitle')).slice(-6);console.log('created',code);
 await b.fill('#lanCode',code);await b.click('[data-do=join]');
 await b.waitForSelector('[data-do=ready]');
 await b.reload();await b.waitForSelector('[data-do=ready]');
 assert.equal((await b.innerText('#lanTitle')).slice(-6),code);
 console.log('reload preserved',code);
 await a.click('[data-do=ready]');await b.click('[data-do=ready]');
 await a.waitForSelector('[data-do=start]:enabled');
 await shot(a,'room');
 await a.click('[data-do=start]');
 const state=p=>p.evaluate(()=>JSON.parse(document.querySelector('#game-state').textContent));
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>JSON.parse(document.querySelector('#game-state').textContent).online)));
 console.log('countdown',(await state(a)).race.countdown,(await state(b)).race.countdown);
 await b.context().setOffline(true);await b.waitForSelector('#lanRetry',{timeout:4500});
 await b.waitForTimeout(1100);await b.context().setOffline(false);
 await b.waitForSelector('#lanRetry',{state:'hidden',timeout:4500});
 assert.equal((await state(b)).number,2);
 console.log('reconnected driver 2');
 await a.waitForFunction(()=>JSON.parse(document.querySelector('#game-state').textContent).race.phase==='racing');
 await a.keyboard.down('ArrowUp');await a.waitForTimeout(1600);
 const x=await state(a),y=await state(b);
 console.log('motion',x.x,x.speed,y.competition.opponents[0]?.x,y.speed,x.items?.stats);
 assert(x.speed>2&&y.speed===0&&Math.abs(x.x-y.competition.opponents[0].x)<4);
 await b.frames().find(f=>f.url().includes('/campus/')).evaluate(()=>window.takeShot=true);
 await a.keyboard.up('ArrowUp');await b.waitForTimeout(300);await shot(b,'tags');
 await a.keyboard.press('r');await a.waitForTimeout(500);
 assert.equal((await state(a)).race.resets,1);
 await a.frames().find(f=>f.url().includes('/campus/')).evaluate(()=>window.takeShot=true);
 await a.waitForTimeout(750);await shot(a,'race');
 a.on('dialog',d=>d.accept());
 ai=true;
 await Promise.all([a,b].map(p=>p.waitForSelector('.lanPodium article:nth-child(2)',{timeout:48000})));
 ai=false;
 assert.deepEqual(await a.locator('.lanPodium b').allTextContents(),await b.locator('.lanPodium b').allTextContents());
 console.log('podium',await a.locator('.lanPodium b').allTextContents());
 await a.waitForTimeout(650);await shot(a,'podium');
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>document.querySelector('#lanTitle').textContent==='本場成績')));
 await a.click('#lan details summary');await a.click('[data-track=campus][data-do=back]');
 for(const p of [a,b]){
   await p.waitForURL(/track=campus/);
   await p.waitForSelector('[data-do=ready]');
   assert.equal((await p.innerText('#lanTitle')).slice(-6),code);
 }
 console.log('campus change',code);
 await a.click('[data-do=ready]');await b.click('[data-do=ready]');
 await a.click('[data-do=start]');
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>JSON.parse(document.querySelector('#game-state').textContent).online)));
 console.log('Rematch ok');
 await b.click('#lanExit',{trial:true});b.on('dialog',d=>d.accept());await b.click('#lanExit');
 await b.waitForSelector('#openLan');
 await b.close();await a.waitForTimeout(1000);assert.equal((await state(a)).competition.total,1);
 assert.equal(errors.length,0);assert(streams>=(process.env.KART_TEST_POLLING?2:4));
 console.log('PASS',tls?'cross-origin HTTPS':'LAN',streams,'streams');
}finally{await browser.close();for(const app of new Set([srv,api])){app.closeAllConnections();app.close()}}
})().catch(e=>{console.error(e);process.exitCode=1});
