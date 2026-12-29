// Optional integration test. Use the loaded 3D world's real collision geometry.
const {chromium}=require(process.env.KART_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
const {once}=require('node:events'),fs=require('node:fs'),path=require('node:path');
(async()=>{
  const {startServer}=await import('../server/start.mjs');
  const server=startServer(0);
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']});
  try{
    const page=await browser.newPage({viewport:{width:1130,height:690}});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120));});
    // Draw only at requested checkpoints so software WebGL cannot slow down physics.
    await page.route('**/south-b1-scene.js*',async route=>{
      const r=await route.fetch();
      await route.fulfill({response:r,body:(await r.text()).replace('renderer.render(scene, camera);','if(window.paint){renderer.render(scene, camera);window.paint=false;}')});
    });
    const shot=async name=>{
      if(!process.env.KART_SHOTS)return;
      await page.evaluate(()=>{window.__southTrial.snapCamera();window.paint=true;});
      await page.waitForFunction(()=>!window.paint);
      await page.screenshot({path:path.join(process.env.KART_SHOTS,'climb-'+name+'.jpg')});
    };
    await page.goto(base+'/campus/index.html?drive=1&style=block&track=campus-final&route=climb&qa=1');
    await page.waitForFunction(()=>window.__southTrial);
    await page.evaluate(()=>{window.__southTrial.externalStep=true;window.__southTrial.fleet.restart()});
    if(process.argv.includes('--capture')){
      const data=await page.evaluate(()=>{const {boxes,walls}=window.__southTrial;return {boxes,walls}});
      fs.writeFileSync('tools/fixtures/climb-world.json.gz',require('node:zlib').gzipSync(JSON.stringify(data)));
      console.log(data.boxes.length,data.walls.length);
    }
    await shot('start');
    await page.keyboard.down('ArrowUp');
    const log=await page.evaluate(()=>{
      const {advanceRace,trial,fleet}=window.__southTrial;
      const route=[];let prev;
      for(let i=0;i<10500&&fleet.finishes.length<4;i++){
        advanceRace(1/40);
        const s=trial.state;
        if(s.surface!==prev){route.push(s.surface);prev=s.surface;}
        if(trial.recoveries>2)break;
      }
      return {route:route.slice(0,40),results:fleet.entries.map(({trial:t})=>[t.state.surface,t.passed,t.state.x,t.state.z,t.state.collisions,t.recoveries,t.complete])};
    });
    console.log(log);
    assert(log.results.every(r=>r[6]&&r[4]===0&&r[5]===0));
    await page.waitForTimeout(450);await shot('finish');
    await page.keyboard.up('ArrowUp');
    await page.setViewportSize({width:844,height:390});
    await page.evaluate(()=>{
      document.querySelector('#south-trial').classList.add('touch-mode');
      document.querySelector('#trial-restart').click();
    });
    await page.keyboard.down('ArrowUp');
    for(const surface of ['outdoor-courtyard','yi-2f-ramp','jia-3f-ramp','yi-4f-ramp','gym-4f']){
      await page.evaluate(id=>{
        const h=window.__southTrial;
        for(let i=0;i<6000&&h.trial.state.surface!==id;i++)h.advanceRace(.025);
        if(h.trial.state.surface!==id)throw Error(id);
        for(let i=0;i<20;i++)h.advanceRace(.025);
      },surface);
      await page.waitForTimeout(480);
      await shot(surface);
    }
    await page.keyboard.up('ArrowUp');
    const progress=()=>page.evaluate(()=>{const h=window.__southTrial;return [h.trial.passed,h.fleet.time]});
    const before=await progress();
    await page.click('#trial-assist');
    assert.deepEqual(await progress(),before);
    assert(await page.evaluate(()=>window.__southTrial.manual&&!window.__southTrial.pilot));
    await page.click('#trial-assist');
    assert.deepEqual(await progress(),before);
    await page.click('#trial-restart');
    const session=await page.context().newCDPSession(page);
    await session.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:4});
    const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
    async function checkTouch(attr){
      const point=async(action,id)=>{
        const {x,y,width,height}=await page.locator('['+attr+'='+action+']').boundingBox();
        return {x:x+width/2,y:y+height/2,id};
      };
      const pressed=async(...keys)=>{
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        const active=await page.locator('['+attr+'].pressed').evaluateAll((els,k)=>els.map(el=>el.getAttribute(k)).sort(),attr);
        assert.deepEqual(active,keys.sort());
      };
      const gas=await point('throttle',1),left=await point('left',2),right=await point('right',2);
      await touch('touchStart',gas);
      await touch('touchStart',gas,left);
      await pressed('left','throttle');
      if(attr==='data-drive'){
        const drive=()=>page.evaluate(()=>{
          const h=window.__southTrial;
          for(let i=0;i<20;i++)h.advanceRace(.025);
          return [h.trial.state.steering,h.trial.state.speed];
        });
        for(let i=0;i<6;i++)await drive();
        const [angle,speed]=await drive();
        assert(angle>0 && speed>0);
      }
      await touch('touchMove',gas,right);
      await pressed('right','throttle');
      await touch('touchMove',gas,{...right,x:300});
      await pressed('throttle');
      await touch('touchCancel');
      await pressed();
      await touch('touchStart',left);
      await touch('touchEnd');
      await pressed();
      console.log('PASS',attr,'two-finger slide, neutral, cancel and release');
    }
    await checkTouch('data-drive');
    await page.setViewportSize({width:1280,height:760});
    await page.route('**/drive-scene.js*',async route=>{
      const r=await route.fetch();
      await route.fulfill({response:r,body:(await r.text()).replace('renderer.render(scene,camera);','if(!window.drawn){renderer.render(scene,camera);window.drawn=true;}')});
    });
    await page.goto(base+'/play.html?track=field&laps=1&controls=touch');
    await page.waitForSelector('body[data-ready=true]',{state:'attached'});
    assert.match(await page.locator('#climbRace').getAttribute('href'),/track=campus-final&route=climb/);
    if(process.env.KART_SHOTS)await page.screenshot({path:path.join(process.env.KART_SHOTS,'climb-menu.jpg')});
    await page.click('#start');
    await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-state')?.textContent||'{}').race?.phase==='racing');
    await checkTouch('data-action');
    assert.equal(errors.length,0);
  }finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
