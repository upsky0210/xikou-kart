// Capture actual course previews with the game renderer. No camera hook is shipped.
const {chromium}=require(process.env.KART_PLAYWRIGHT||'playwright');
const {once}=require('node:events');
(async()=>{
 const {startServer}=await import('../server/start.mjs');
 const server=startServer(0);await once(server,'listening');
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 try{
   const p=await browser.newPage({viewport:{width:480,height:320}});
   p.on('pageerror',e=>console.error(e.stack));
   await p.route('**/events.js*',async r=>{
     const res=await r.fetch();
     const body=(await res.text()).replace('draw();requestAnimationFrame(frame);',
       'window.preview=t=>{me.d=t*s.length;me.lane=0;me.speed=10;draw();};');
     await r.fulfill({response:res,body});
   });
   const base='http://127.0.0.1:'+server.address().port+'/campus/index.html?style=block&drive=1&track=';
   for(const [id,t] of [['sky',.568],['reverse',.08],['after',.34],['sprint',0]]){
     await p.goto(base+(id==='sprint'?'campus-b1&sprint=1&qa=1':'field&event='+id));
     await p.waitForFunction(()=>window.preview||window.__southTrial);
     if(id==='sprint')await p.evaluate(()=>{
       const h=window.__southTrial;h.externalStep=true;
       for(let i=0;i<350;i++)h.trial.advance(1/60,h.pilot);
       h.snapCamera();
     });
     else await p.evaluate(t=>window.preview(t),t);
     await p.addStyleTag({content:'#eventRace,#south-trial{display:none!important}'});
     await p.waitForTimeout(600);
     await p.screenshot({path:'site/tracks/'+id+'.jpg',quality:88});
     console.log('Captured',id);
   }
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
