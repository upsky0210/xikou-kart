const {chromium}=require(process.env.KART_PLAYWRIGHT||'playwright');
const {once}=require('node:events'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const {startServer}=await import('../server/start.mjs');
 const server=startServer(0);await once(server,'listening');
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']});
 try{
   const page=await browser.newPage({viewport:{width:920,height:530}});
   const errors=[];
   page.setDefaultTimeout(45000);
   await page.addInitScript(()=>window.addEventListener('webglcontextlost',()=>console.error('lost event'),true));
   page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
   page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(-350))});
   await page.route('**/south-b1-scene.js*',async r=>{
     const res=await r.fetch();
     await r.fulfill({response:res,body:(await res.text())
       .replace('renderer.render(scene, camera);','if(window.paint||!window.warm){renderer.render(scene,camera);window.warm=true;window.paint=false;}')
       .replace('const harness = qa ? {','const harness = qa ? {api,renderer,updateCamera,')});
   });
   const base='http://127.0.0.1:'+server.address().port;
   if(process.env.BUCKETS)await page.addInitScript(()=>window.logMeshes=true);
   await page.goto(base+'/play.html?track=courtyard&laps=1');
   await page.waitForSelector('body[data-ready=true]',{state:'attached'});
   if(process.env.KART_SCHOOL){
     await page.click('#pitSettings');
     await page.selectOption('#qualitySetting','school');
     await page.click('#exitHelp');
   }
   if(process.env.KART_SHOTS)await page.screenshot({path:path.join(process.env.KART_SHOTS,'gate-menu.jpg')});
   assert(await page.evaluate(()=>document.querySelector('#shortClimb').getBoundingClientRect().bottom<=document.querySelector('#start').getBoundingClientRect().top));
   const long=new URL(await page.locator('#climbRace').getAttribute('href'),base);
   assert.equal(long.searchParams.get('track'),'campus-final');
   assert(!long.searchParams.has('route'));
   assert.match(await page.locator('#shortClimb').getAttribute('href'),/route=climb/);
   long.searchParams.set('qa','1');
   await page.goto(long.href);
   await page.waitForFunction(()=>window.__southTrial&&!document.getElementById('loading'),null,{timeout:50000});
   console.log(await page.evaluate(()=>{
     const h=window.__southTrial;h.externalStep=true;h.fleet.restart();
     window.buckets={};
     if(window.logMeshes)h.scene.traverse(o=>{if(!o.isMesh)return;
       const fn=o.onBeforeRender;
       o.onBeforeRender=function(...args){
         let parent=this;while(parent.parent&&parent.parent!==h.scene)parent=parent.parent;
         const m=args[4], key=(parent.name||parent.type+parent.id)+'-'+m.type+(m.transparent?'-alpha':'')+(m.map?'-tex':'');
         window.buckets[key]=(window.buckets[key]||0)+1;
         fn.apply(this,args);
       };
     });
     window.advanceUntil=(goal)=>{
       window.buckets={};
       const {trial:t,camera}=h;
       let max=0,worst='',motion=0;
       for(let i=0;i<20000&&t.passed<goal&&!t.complete;i++){
         h.advanceRace(1/40);const prev=camera.quaternion.clone();
         h.updateCamera(1/40,t.renderPose());
         const diff=prev.angleTo(camera.quaternion);
         if(diff>max){max=diff;worst=t.state.surface;}
         motion+=diff;
       }
       window.paint=true;
       return [t.passed,t.state.surface,Number(max.toFixed(2)),worst,Math.round(motion*57.3),t.recoveries];
     };
     return [h.api.floors.map(f=>[f.id,f.y,f.rooms.length]),h.trial.gates.length];
   }));
   await page.keyboard.down('ArrowUp');
   for(const goal of [13,29,33,38,39,42,43,44,45,46,47,48,50]){
     const res=await page.evaluate(g=>window.advanceUntil(g),goal);
     await page.waitForFunction(()=>!window.paint);
     const stats=await page.evaluate(()=>{const h=window.__southTrial;return [h.renderer.info.render.calls,h.renderer.info.render.triangles,h.renderer.getPixelRatio()];});
     console.log(res,...stats);
     if(process.env.KART_SCHOOL)assert.equal(stats[2],1);
     if(goal===46)assert.ok(await page.evaluate(()=>window.__southTrial.scene.getObjectByName('race-classrooms-3F')?.visible));
     if(process.env.BUCKETS&&[38,44,46].includes(goal))console.log(await page.evaluate(()=>Object.entries(window.buckets).sort((a,b)=>b[1]-a[1]).slice(0,7)));
     if(process.env.KART_SHOTS)await page.screenshot({path:path.join(process.env.KART_SHOTS,'gate-'+goal+'.jpg')});
     assert.equal(res[0],goal);assert.equal(res[5],0);
   }
   await page.keyboard.up('ArrowUp');
   assert.deepEqual(errors,[]);
 }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
