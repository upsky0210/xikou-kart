import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const preview = process.env.KART_PREVIEW ?? 'http://127.0.0.1:5184';
const debug = process.env.KART_CDP ?? 'http://127.0.0.1:9341';
const output = resolve(process.argv[2] ?? '../../planning/south-b1');
const mode = process.argv[3] ?? 'drive';
const stage = ['stage', 'open-rooms'].includes(mode);
const joined = stage || ['north', 'table-perf'].includes(mode);
// A missing developer server is optional. Explicit endpoints and CI strict mode must work.
for(const [name,url] of [['KART_PREVIEW',preview+'/campus/index.html'],['KART_CDP',debug+'/json/version']]){
  try{
    const response=await fetch(url,{signal:AbortSignal.timeout(4000)});
    if(!response.ok)throw new Error('HTTP '+response.status);
    if(name==='KART_CDP'&&!(await response.json()).Browser)throw new Error('Missing browser metadata');
  }catch(error){
    if(process.env[name]||process.env.KART_STRICT==='1'||error.cause?.code!=='ECONNREFUSED')throw error;
    console.log('SKIP browser verification: '+name+' unavailable at '+url+'. See README for local setup.');
    process.exit(0);
  }
}
await mkdir(output, { recursive: true });
const tab = await (await fetch(debug + '/json/new?about:blank', { method: 'PUT' })).json();
const socket = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((ready, reject) => {
  socket.addEventListener('open', ready, { once: true });
  socket.addEventListener('error', reject, { once: true });
});
let id = 0;
const requests = new Map();
const errors = [];
socket.addEventListener('message', ({ data }) => {
  const packet = JSON.parse(data);
  if (packet.method === 'Runtime.exceptionThrown') errors.push(packet.params.exceptionDetails.exception?.description ?? packet.params.exceptionDetails.text);
  if (packet.method === 'Network.loadingFailed') console.warn(packet.params.errorText, packet.params.type);
  if (packet.method === 'Runtime.consoleAPICalled' && packet.params.type === 'error') {
    errors.push(packet.params.args.map(arg => arg.description ?? arg.value).join(' '));
  }
  const callbacks = requests.get(packet.id);
  if (!callbacks) return;
  requests.delete(packet.id);
  if (packet.error) callbacks.reject(new Error(packet.error.message)); else callbacks.resolve(packet.result);
});
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    requests.set(++id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}
async function until(expression, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (errors.length) throw new Error(errors.join('\n'));
    const value = await evaluate(expression);
    if (value) return value;
    await delay(120);
  }
  throw new Error(`Timed out waiting for ${expression}. Last state ${JSON.stringify(await evaluate('window.__southTrial?.trial.state'))}`);
}
async function screenshot(name) {
  const { data } = await call('Page.captureScreenshot', { format: 'png' });
  await writeFile(resolve(output, name + '.png'), Buffer.from(data, 'base64'));
}
function key(code, down) {
  return call('Input.dispatchKeyEvent', {
    type: down ? 'rawKeyDown' : 'keyUp',
    code, key: code === 'Space' ? ' ' : code.at(-1).toLowerCase(),
  });
}
const state = 'window.__southTrial.trial.state';
const passed = 'window.__southTrial.trial.passed';
const status = () => evaluate(`({ ...${state}, passed: ${passed}, camera: window.__southTrial.camera.position.toArray() })`);

try {
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setCacheDisabled', { cacheDisabled: mode !== 'final-entry' });
  await call('Emulation.setDeviceMetricsOverride', { width: 1152, height: 720, deviceScaleFactor: 1, mobile: false });
  if (mode === 'manual-live') {
    await call('Page.navigate', { url: preview + '/campus/index.html?style=block&drive=1&track=campus-final&assist=0&qa=1' });
    const loadMs = await until('window.__southTrial?.manual && !document.getElementById("loading") && performance.now()');
    console.log({loadMs});
    function drive() {
      // Sample the path to choose key transitions, without driving the simulation
      // clock or modifying the player's position, steering or velocity.
      function keysFor(state, outdoor, north) {
        const road = outdoor.outdoorSurface(state.surface) ? outdoor.outdoorPose : north.northPose;
        const fast = state.surface === 'outdoor-campus';
        const lookAhead = fast ? 2.4 : 1.32;
        const aim = state.s === undefined
          ? { x: state.x + 2, z: h.doorZ } : road(state.s + lookAhead);
        const dx = aim.x - state.x, dz = aim.z - state.z;
        const turn = Math.atan2(dx, dz) - state.yaw;
        const wheel = Math.atan2(2 * h.wheelbase * Math.sin(turn), Math.hypot(dx, dz));
        let speed = fast ? 8.6 : 5.25;
        if (state.s !== undefined) {
          const heading = road(state.s).yaw;
          const distances = fast ? [2, 4, 6] : [1, 2, 3];
          const bend = Math.max(...distances.map(d => 1 - Math.cos(road(state.s + d).yaw - heading)));
          speed = Math.min(speed, (fast ? 4.2 : 2.85) + .12 / (bend + .02));
        }
        if (Math.abs(wheel) > .17) speed = Math.min(speed, fast ? 4 : 2.65);
        return {
          throttle: state.speed < speed, brake: state.speed > speed + .3,
          left: wheel > .012 && wheel > state.steering + .005,
          right: wheel < -.012 && wheel < state.steering - .005,
        };
      }
      const h = window.__southTrial;
      if (h.externalStep || h.pilot || !h.manual) throw Error('Manual input required');
      const {trial, fleet, car, camera, outdoor, north} = h;
      const codes = { throttle: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD' };
      const held = {};
      const stats = window.lapStats = { gates: [], keys: {KeyA:0,KeyD:0,KeyW:0,KeyS:0},
        frames: 0, stops: 0, maxFrame: 0, maxVerticalStep: 0, maxViewStep: 0, ramps: {} };
      const start = performance.now();
      let last, lastY, stopped = 0;
      const view = camera.quaternion.clone();
      function read(now) {
        const s = trial.state;
        const dt = last ? (now - last) / 1000 : 0;
        stats.frames++;
        stats.maxFrame = Math.max(stats.maxFrame, dt);
        stats.seconds = (now - start) / 1000;
        stats.hits = s.collisions;
        stats.resets = trial.recoveries;
        if (last && fleet.time > 0) {
          const dy = car.position.y - lastY;
          const angle = view.angleTo(camera.quaternion);
          stats.maxVerticalStep = Math.max(stats.maxVerticalStep, Math.abs(dy));
          stats.maxViewStep = Math.max(stats.maxViewStep, angle);
          if (Math.abs(dy) > .0001 || s.surface.includes('ramp')) {
            const ramp = stats.ramps[s.surface] ??= { up: 0, down: 0, maxAngle: 0, minSpeed: 100 };
            if (dy > 0) ramp.up += dy;
            else ramp.down -= dy;
            ramp.maxAngle = Math.max(ramp.maxAngle, angle);
            ramp.minSpeed = Math.min(ramp.minSpeed, s.speed);
          }
          stopped = fleet.time > 2 && s.speed < .15 ? stopped + dt : 0;
          if (stopped > .5) stats.stops++;
        }
        last = now;
        lastY = car.position.y;
        view.copy(camera.quaternion);
        if (trial.passed > stats.gates.length) stats.gates.push({ gate:trial.passed, time:fleet.time, surface:s.surface, speed:s.speed });
        const done = trial.complete || stopped > 4 || stats.seconds > 480;
        const buttons = done ? {} : keysFor(s, outdoor, north);
        for (const [name,code] of Object.entries(codes)) {
          const down = !!buttons[name];
          if (down === !!held[code]) continue;
          held[code] = down;
          if (down) stats.keys[code]++;
          window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {code, key:code.at(-1).toLowerCase(), bubbles:true, cancelable:true}));
        }
        if (done) stats.done = true;
        else requestAnimationFrame(read);
      }
      requestAnimationFrame(read);
    }
    await evaluate('(' + drive.toString() + ')()');
    const started = Date.now();
    let report, seen = 0;
    do {
      await delay(1000);
      if (errors.length) throw Error(errors.join('\n'));
      report = await evaluate('window.lapStats');
      if (report.gates.length > seen) {
        seen = report.gates.length;
        console.log(seen, Math.round(report.seconds), report.hits, report.resets);
      }
    } while (!report.done && Date.now() - started < 490000);
    await writeFile(resolve(output,'manual-live.json'), JSON.stringify({loadMs,...report},null,2));
    await screenshot('manual-live');
    console.log({...report,gates:report.gates.at(-1)});
    assert.deepEqual(report.gates.map(g=>g.gate),Array.from({length:50},(_,i)=>i+1));
    assert.ok(report.keys.KeyA && report.keys.KeyD);
    assert.equal(report.resets + report.stops, 0);
    assert.ok(report.maxVerticalStep < .25 && report.maxViewStep < .2);
  } else if (mode === 'fixtures') {
    for (const route of ['courtyard', 'grand']) {
      await call('Page.navigate', { url: `${preview}/campus/index.html?style=block&drive=1&track=${route}` });
      const report = await until(`location.search.includes('track=${route}') && document.getElementById('drive-world')?.textContent`);
      await writeFile(resolve(output, route + '-world.json'), '{"report":' + report + '}');
      console.log('Captured', route, JSON.parse(report).obstacles.length);
    }
  } else if (mode === 'joined-entry' || mode === 'stage-entry') {
    const upperEntry = mode === 'stage-entry';
    const route = upperEntry ? 'campus-stage&start=upper' : 'campus-b1';
    const startLabel = upperEntry ? '1F・乙梯側' : '1F・丙梯側';
    await call('Page.navigate', { url: preview + '/campus/index.html?style=block&drive=1&track=' + route });
    await until(`document.getElementById('trial-location')?.textContent === ${JSON.stringify(startLabel)}`);
    if (upperEntry) assert.match(await evaluate('document.getElementById("trial-progress").textContent'), /^0／9/);
    assert.equal(await evaluate('typeof window.__southTrial'), 'undefined');
    await key('KeyW', true);
    await until(upperEntry ? 'parseInt(document.getElementById("trial-speed").textContent) >= 2' :
      'document.getElementById("trial-location")?.textContent === "丙梯側・下坡"');
    await key('KeyW', false);
    await key('KeyR', true);
    await key('KeyR', false);
    await until(`document.getElementById('trial-location')?.textContent === ${JSON.stringify(startLabel)} && document.getElementById('trial-speed').textContent === '0 km/h'`);
    assert.equal(await evaluate('document.getElementById("trial-speed").textContent'), '0 km/h');
    console.log('PASS: uninstrumented joined route opens, responds to keyboard throttle, and resets');
  } else if (mode === 'final-entry') {
    await call('Page.navigate', { url: preview + '/campus/index.html?style=block&drive=1&track=campus-final' });
    await until('document.getElementById("trial-progress")?.textContent.startsWith("0／50")');
    assert.match(await evaluate('document.getElementById("trial-rank").textContent'), /準備起跑/);
    await until('!document.getElementById("loading") && window.__campus.renderer.info.render.calls > 0');
    await screenshot('public-start');
    await key('KeyW', true);
    await until('parseInt(document.getElementById("trial-speed").textContent) >= 4');
    await until('parseInt(document.getElementById("trial-progress").textContent) >= 3');
    await screenshot('public-throttle-turn');
    await key('KeyW', false);
    await key('KeyR', true);
    await key('KeyR', false);
    await until('document.getElementById("trial-speed").textContent === "0 km/h"');
    console.log('PASS: public four-car entry, countdown, keyboard throttle, checkpoint reset');
  } else if (mode === 'first-turn') {
    await call('Page.navigate', { url: preview + '/campus/index.html?style=block&drive=1&track=campus-final&qa=1' });
    await until('window.__southTrial?.fleet && document.getElementById("trial-speed")?.textContent');
    const report = await evaluate(`(async () => {
      const h = window.__southTrial;
      const { THREE: T } = window.__campus;
      h.externalStep = true;
      h.fleet.restart();
      const ray = new T.Raycaster();
      const driver = new T.Vector3();
      const blockers = [], hits = [];
      let frames = 0, drift = 0;
      while (h.trial.state.s < 65 && frames < 360) {
        h.fleet.advance(.05, h.pilot);
        await new Promise(requestAnimationFrame);
        frames++;
        if (h.trial.state.s < 28) continue;
        driver.copy(h.car.position).y += 1;
        const { position } = h.camera;
        drift = Math.max(drift, Math.abs(Math.hypot(position.x-driver.x, position.z-driver.z)-3.65));
        blockers.length = 0;
        h.scene.traverseVisible(o => {
          if (o.isMesh && o.material.color?.getHexString() === '97a3a3') blockers.push(o);
        });
        ray.far = position.distanceTo(driver);
        ray.set(position, driver.sub(position).normalize());
        if (ray.intersectObjects(blockers, false).length) hits.push(h.trial.state.s);
      }
      return { frames, drift, hits, passed: h.trial.passed, s: h.trial.state.s };
    })()`);
    await screenshot('after-first-turn');
    console.log(report);
    assert.ok(report.s >= 65 && report.passed >= 2);
    assert.ok(report.drift < .001);
    assert.deepEqual(report.hits, []);
    assert.deepEqual(errors, []);
  } else if (mode === 'final-layout') {
    await call('Page.navigate', { url: preview + '/campus/index.html?style=block&drive=1&track=campus-final&qa=1' });
    await until('window.__southTrial?.fleet && document.getElementById("trial-speed")?.textContent');
    const report = await evaluate('({boxes: window.__southTrial.boxes, walls: window.__southTrial.walls})');
    await writeFile(resolve(output, 'world.json'), JSON.stringify(report));
    console.log('Captured', report.boxes.length, 'boxes and', report.walls.length, 'walls');
    const clearance = await evaluate(`(async () => {
      const {scene, outdoor, car, rivals} = window.__southTrial;
      const {THREE} = window.__campus;
      const {inOutdoorOpening} = await import('../outdoor-world.js?build=20261219-manual10');
      const {inRampOpening} = await import('../south-b1-world.js?build=20261219-manual10');
      const racers = new Set([car, ...rivals.map(r => r.model.car)]);
      const meshes = [], hits = [];
      function visit(o) {
        if (!o.visible || o.isSprite || racers.has(o)) return;
        if (o.isMesh) meshes.push(o);
        for (const child of o.children) visit(child);
      }
      visit(scene);
      const ray = new THREE.Raycaster();
      ray.far = 1.61;
      const points = outdoor.OUTDOOR_SAMPLES.filter((p,i) => p.surface === 'outdoor-entry' && i % 6 === 0);
      for (const p of points) for (const side of [-.64, 0, .64]) {
        const x = p.x + Math.cos(p.yaw)*side, z = p.z - Math.sin(p.yaw)*side;
        ray.set(new THREE.Vector3(x,p.groundHeight+.11,z), new THREE.Vector3(0,1,0));
        const hit = ray.intersectObjects(meshes,false).find(h => {
          const material = Array.isArray(h.object.material) ? h.object.material[h.face.materialIndex] : h.object.material;
          const isClipped = material.customProgramCacheKey().endsWith('|campus-b1-approaches');
          return !isClipped || (!inOutdoorOpening(h.point) && !inRampOpening(h.point));
        });
        if (hit) hits.push({s:p.s,x,z,y:p.groundHeight,clearance:hit.distance+.11,object:hit.object.parent.name});
      }
      return { rays: points.length*3, hits };
    })()`);
    await writeFile(resolve(output, 'outdoor-clearance.json'), JSON.stringify(clearance, null, 2));
    console.log(JSON.stringify({ ...clearance, hits: clearance.hits.slice(0, 12) }, null, 2));
    assert.equal(clearance.hits.length, 0);
  } else if (mode === 'courtyard-edge') {
    await call('Page.navigate', { url: preview + '/campus/index.html?style=block&drive=1&track=campus-final&qa=1' });
    await until('!document.getElementById("loading") && !!window.__southTrial?.fleet');
    await evaluate('__southTrial.externalStep = true; __southTrial.fleet.restart()');
    await key('KeyW', true);
    const results = await evaluate(`(() => {
      const { advanceRace, trial, outdoor } = __southTrial;
      const state = trial.state;
      const results = [];
      for (const side of [-1, 1]) {
        trial.restart();
        for (let i = 0; i < 8000 && trial.passed < 26; i++) advanceRace(.025);
        const p = outdoor.outdoorPose(trial.gates[26].s - 2);
        Object.assign(state, p, { speed: 0, steering: 0, yaw: p.yaw + side * .52,
          x: p.x + side * 1.15 * Math.cos(p.yaw), z: p.z - side * 1.15 * Math.sin(p.yaw) });
        for (let i = 0; i < 400 && trial.passed < 28; i++) advanceRace(.025);
        results.push({ side, passed: trial.passed, hits: state.collisions, resets: trial.recoveries });
      }
      return results;
    })()`);
    await key('KeyW', false);
    console.log(results);
    assert.ok(results.every(r => r.passed === 28 && !r.hits && !r.resets));
  } else if (mode === 'keyboard-lap') {
    await call('Page.navigate', { url: preview + '/campus/index.html?style=block&drive=1&track=campus-final&qa=1' });
    await until('!document.getElementById("loading") && !!window.__southTrial?.fleet');
    await evaluate('__southTrial.externalStep = true; __southTrial.fleet.restart()');
    await key('KeyW', true);
    const checkpoints = [];
    for (let gate = 1; gate <= 50; gate++) {
      const report = await evaluate(`(async () => {
        const {advanceRace, fleet, trial} = __southTrial;
        const {THREE} = __campus;
        const ribbon = [];
        __southTrial.scene.traverse(object => {
          if (object.isMesh && object.material.color?.getHexString() === '3d4c58') ribbon.push(object);
        });
        const down = new THREE.Vector3(0, -1, 0), origin = new THREE.Vector3(), ray = new THREE.Raycaster();
        ray.far = .32;
        let maxHeightJump = 0, courtyardSamples = 0, missingRoad = 0;
        for (let tick = 0; trial.passed < ${gate} && tick < 2800; tick++) {
          const y = trial.state.groundHeight;
          advanceRace(1 / 40);
          if (tick % 16 === 0) {
            await new Promise(requestAnimationFrame);
            const state = trial.state;
            if (state.surface === 'outdoor-courtyard') {
              courtyardSamples++;
              origin.set(state.x, state.groundHeight + .22, state.z);
              ray.set(origin, down);
              if (!ray.intersectObjects(ribbon, false).length) missingRoad++;
            }
          }
          maxHeightJump = Math.max(maxHeightJump, Math.abs(trial.state.groundHeight - y));
        }
        const {surface, speed, collisions, groundHeight} = trial.state;
        return { gate: trial.passed, surface, speed, collisions, groundHeight,
          recoveries: trial.recoveries, time: fleet.time, maxHeightJump, courtyardSamples, missingRoad };
      })()`);
      checkpoints.push(report);
      assert.equal(report.gate, gate, JSON.stringify(report));
      assert.equal(report.recoveries, 0, JSON.stringify(report));
      assert.equal(report.collisions, 0, JSON.stringify(report));
      assert.ok(report.maxHeightJump < .25, JSON.stringify(report));
      assert.equal(report.missingRoad, 0, JSON.stringify(report));
      await until(`document.getElementById("trial-progress")?.textContent.includes("${gate}／50")`);
      if ([21, 22, 27, 50].includes(gate)) {
        await screenshot('keyboard-gate-' + gate);
        console.log(report);
      }
    }
    await key('KeyW', false);
    assert.equal(checkpoints.at(-1).surface, 'stage-4f');
    await writeFile(resolve(output, 'keyboard-lap.json'), JSON.stringify(checkpoints, null, 2));
    console.log('PASS: keyboard lap, 50 ordered checkpoints, zero collisions and recoveries');
  } else if (mode === 'final') {
    await call('Page.navigate', { url: preview + '/campus/index.html?style=block&drive=1&track=campus-final&qa=1' });
    await until('window.__southTrial?.fleet && document.getElementById("trial-speed")?.textContent');
    await evaluate('window.__southTrial.externalStep = true; window.__southTrial.fleet.restart()');
    await screenshot('north-start');
    const full = await evaluate(`(() => {
      const {fleet, pilot} = window.__southTrial;
      const seen = new Set(), checkpoints = [];
      for (let i = 0; i < 21000 && fleet.finishes.length < 4; i++) {
        fleet.advance(1/40, pilot);
        seen.add(fleet.entries[0].trial.state.surface);
        if ((i + 1) % 1600 === 0) {
          const latest = fleet.entries.map(({trial}) =>
            ({ gates: trial.passed, s: trial.state.s, x: trial.state.x, z: trial.state.z, speed: trial.state.speed, surface: trial.state.surface, hits: trial.state.collisions }));
          const prior = checkpoints.at(-1);
          checkpoints.push(latest);
          if (prior && latest.every((p,j) => Math.hypot(p.x-prior[j].x,p.z-prior[j].z)<.15 && p.gates===prior[j].gates)) break;
        }
      }
      for (let i = 0; i < 40; i++) fleet.advance(1/40, { throttle: true });
      return { order: fleet.finishes, position: fleet.position, time: fleet.time, seen: [...seen], checkpoints,
        racers: fleet.entries.map(({trial, finishTime}) => ({passed: trial.passed, count: trial.gates.length, finishTime, state: trial.state})) };
    })()`);
    await writeFile(resolve(output, 'full-race.json'), JSON.stringify(full, null, 2));
    console.log(JSON.stringify({ ...full, checkpoints: full.checkpoints.slice(0, 2) }, null, 2));
    assert.equal(full.order.length, 4);
    assert.ok(full.racers.every(r => r.passed === r.count && r.state.surface === 'stage-4f' && r.state.speed === 0 && r.state.collisions === 0));
    await delay(460);
    await screenshot('full-stage-finish');
  } else {
    await call('Page.navigate', { url: preview + '/campus/index.html?style=block&drive=1&track=' + (stage ? 'campus-stage' : joined ? 'campus-b1' : 'south-b1') + '&qa=1' });
    await until('window.__southTrial && document.getElementById("trial-speed")?.textContent && document.querySelector("#south-trial").getBoundingClientRect().width > 0');
    if (joined) {
      await evaluate(`(async () => {
        const h = window.__southTrial;
        const { trial, north } = h;
        const { KART_CONFIG } = await import('../south-b1-route.js?build=20261117-kart-size');
        h.externalStep = true;
        trial.restart();
        const seen = new Set(), stalled = [];
        const poses = [], bumps = [];
        function driver(s) {
          if (s.s === undefined) return { throttle: true };
          const target = north.northPose(s.s + 1.26);
          const desired = Math.atan2(target.x - s.x, target.z - s.z);
          const error = Math.atan2(Math.sin(desired - s.yaw), Math.cos(desired - s.yaw));
          const steering = Math.atan(2 * KART_CONFIG.wheelbase * Math.sin(error) / Math.max(.7, Math.hypot(target.x - s.x, target.z - s.z)));
          const pace = Math.abs(steering) > .19 ? 2.6 : 3.6;
          return { throttle: s.speed < pace, brake: s.speed > pace + .18,
            left: steering > Math.max(.007, s.steering + .007), right: steering < Math.min(-.007, s.steering - .007) };
        }
        h.drive = (limit, stop = () => false) => {
          for (let i = 0; i < limit && !trial.complete; i++) {
            const prev = trial.state.distance, hits = trial.state.collisions;
            trial.advance(1/120, driver);
            seen.add(trial.state.surface);
            if (trial.state.collisions !== hits && (hits === 0 || hits % 12 === 0)) {
              const { x, z, s, yaw, surface, collisions } = trial.state;
              bumps.push({ x, z, s, yaw, surface, collisions });
            }
            if (stop(trial.state, trial)) break;
            if (i % 240 === 239) {
              const { s, x, z, yaw, speed, steering, surface, collisions, distance } = trial.state;
              poses.push({ s, x, z, yaw, speed, steering, surface, collisions, passed: trial.passed });
              if (distance === prev) stalled.push(poses.at(-1));
            }
          }
        };
        h.summary = () => ({ complete: trial.complete, passed: trial.passed, seen: [...seen], state: { ...trial.state }, poses, stalled, bumps });
      })()`);
      if (mode === 'open-rooms') {
        const report = await evaluate(`(async () => {
          const h = window.__southTrial;
          const { trialPose, createTrial } = await import('../south-b1-route.js?build=20261117-open-rooms');
          const { GYM } = await import('../upper-route.js?build=20261117-open-rooms');
          function pose(surface, x, z, yaw) {
            const source = h.north.NORTH_SAMPLES.filter(p => p.surface === surface)
              .reduce((best, p) => Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best);
            return { ...source, x, z, yaw };
          }
          function drive(start, seconds) {
            const trial = createTrial(h.boxes, h.north, h.walls);
            Object.assign(trial.state, start);
            for (let i = 0; i < seconds * 120; i++) trial.advance(1/120, { throttle: true });
            const { x, z, groundHeight, surface, collisions } = trial.state;
            return { x, z, groundHeight, surface, collisions, moved: Math.hypot(x - start.x, z - start.z) };
          }
          const south = drive({ ...trialPose('hall-b1', 6), yaw: 0 }, 1.18);
          const pingpong = drive(pose('pingpong-b1', 7.6, -16.46, 0), 1.55);
          const gym = drive(pose('gym-4f', -4, GYM.stageZ, 0), 2);
          const gymWall = drive(pose('gym-4f', -4, GYM.stageZ, 0), 4);
          const stageSide = drive(pose('gym-4f', 12, GYM.stageZ + 3.5, Math.PI / 2), 3);
          const gymDoor = drive(pose('gym-4f', GYM.x0 + 1.2, GYM.door, -Math.PI / 2), 1);
          const wrongFloor = h.north.openRoomAt(-4, GYM.stageZ, 'station-2f', null);
          return { south, pingpong, gym, gymWall, stageSide, gymDoor, wrongFloor, gymSouthWall: GYM.z1, stageLip: GYM.lip };
        })()`);
        await writeFile(resolve(output, 'open-room-driving.json'), JSON.stringify(report, null, 2));
        console.log(JSON.stringify(report, null, 2));
        for (const [name, surface, distance] of [['south', 'hall-b1', 3], ['pingpong', 'pingpong-b1', 5], ['gym', 'gym-4f', 8]]) {
          assert.equal(report[name].surface, surface);
          assert.equal(report[name].collisions, 0);
          assert.ok(report[name].moved >= distance);
        }
        assert.ok(report.gymWall.collisions > 0);
        assert.ok(report.gymWall.z < report.gymSouthWall - .5);
        assert.equal(report.stageSide.surface, 'gym-4f');
        assert.equal(report.stageSide.groundHeight, 12);
        assert.ok(report.stageSide.collisions > 0 && report.stageSide.x < report.stageLip);
        assert.equal(report.gymDoor.surface, 'west-4f');
        assert.equal(report.gymDoor.collisions, 0);
        assert.equal(report.wrongFloor, null);
      } else if (stage) {
        async function at(expression, name) {
          await evaluate(`window.__southTrial.drive(40000, s => ${expression})`);
          await delay(430);
          await screenshot(name);
        }
        const hillStarts = [];
        async function parkOn(surface) {
          const result = await evaluate(`(() => {
            const { trial } = window.__southTrial;
            for (let i = 0; i < 80; i++) trial.advance(1/120, {handbrake:true});
            const stopped = { ...trial.state };
            for (let i = 0; i < 60; i++) trial.advance(1/120, {});
            return { surface: stopped.surface, speed: stopped.speed, delta: Math.hypot(trial.state.x - stopped.x, trial.state.z - stopped.z) };
          })()`);
          assert.deepEqual(result, { surface, speed: 0, delta: 0 });
          hillStarts.push(result);
        }
        await at(`s.surface === 'yi-2f-ramp' && s.groundHeight > 2.85`, 'yi-to-2f');
        await parkOn('yi-2f-ramp');
        await at(`s.surface === 'station-2f' && s.x > -18.5`, 'station-2f');
        await at(`s.surface === 'jia-3f-ramp' && s.groundHeight > 6.5`, 'jia-to-3f');
        await parkOn('jia-3f-ramp');
        await at(`s.surface === 'zhishan-3f' && s.z > 11`, '3f-east');
        await at(`s.surface === 'courtyard-south-3f' && s.x < 2`, '3f-south');
        await at(`s.surface === 'courtyard-west-3f' && s.z < 7`, '3f-west');
        await at(`s.surface === 'yi-4f-ramp' && s.groundHeight > 10.15`, 'yi-to-4f');
        await parkOn('yi-4f-ramp');
        await at(`s.surface === 'west-4f' && s.x > -24.5`, 'gym-west-door');
        await at(`s.surface === 'gym-4f' && s.x > 8`, 'stage-approach');
        const braking = await evaluate(`(() => {
          const { trial } = window.__southTrial;
          for (let i = 0; i < 580 && !trial.complete; i++) trial.advance(1/120, {throttle:true});
          const crossing = { ...trial.state };
          for (let i = 0; i < 120; i++) trial.advance(1/120, {throttle:true});
          return { crossing, stopped: { ...trial.state } };
        })()`);
        const summary = await evaluate('window.__southTrial.summary()');
        assert.ok(braking.crossing.speed >= 5.5);
        assert.equal(braking.stopped.speed, 0);
        assert.ok(braking.stopped.x < 21.4);
        assert.equal(braking.stopped.collisions, 0);
        await delay(400);
        await screenshot('stage-finish');
        await key('KeyR', true);
        await key('KeyR', false);
        const reset = await status();
        assert.equal(reset.surface, 'stage-4f');
        assert.equal(reset.groundHeight, 13);
        const clearance = await evaluate(`(async () => {
          const { scene, car, north } = window.__southTrial;
          const { THREE } = window.__campus;
          const { UPPER_START, GYM } = await import('../upper-route.js?build=20261117-stage');
          const { inUpperOpening } = await import('../upper-world.js?build=20261117-stage');
          const { inNorthOpening } = await import('../north-b1-world.js?build=20261117-stage');
          const { inRampOpening } = await import('../south-b1-world.js?build=20261117-stage');
          const { crossedTrialGate } = await import('../south-b1-route.js?build=20261117-stage');
          const meshes = [];
          function visit(o) {
            if (!o.visible || o === car || o.isSprite) return;
            if (o.isMesh) meshes.push(o);
            for (const child of o.children) visit(child);
          }
          visit(scene);
          const ray = new THREE.Raycaster(), hits = [];
          ray.far = 1.82;
          const points = north.NORTH_SAMPLES.filter((p, i) => p.s >= UPPER_START && i % 7 === 0);
          for (const p of points) for (const side of [-.65, 0, .65]) {
            const x = p.x + Math.cos(p.yaw) * side, z = p.z - Math.sin(p.yaw) * side;
            ray.set(new THREE.Vector3(x, p.groundHeight + .065, z), new THREE.Vector3(0, 1, 0));
            const hit = ray.intersectObjects(meshes, false).find(h => {
              const material = Array.isArray(h.object.material) ? h.object.material[h.face.materialIndex] : h.object.material;
              return !material.customProgramCacheKey().endsWith('|campus-b1-approaches')
                || !inRampOpening(h.point) && !inNorthOpening(h.point) && !inUpperOpening(h.point);
            });
            if (hit) hits.push({ surface: p.surface, x, z, y: p.groundHeight, height: hit.distance + .065,
              object: hit.object.parent.name, color: hit.object.material?.color?.getHexString() });
          }
          const gate = north.NORTH_GATES.at(-1);
          const from = { ...gate, s: gate.s - .1, x: gate.x - .1 }, to = { ...gate, s: gate.s + .1, x: gate.x + .1 };
          const wrongHeight = pose => ({ ...pose, groundHeight: GYM.y });
          return { samples: points.length * 3, hits, finishGate: crossedTrialGate(from, to, gate),
            courtBelowStageGate: crossedTrialGate(wrongHeight(from), wrongHeight(to), gate) };
        })()`);
        await writeFile(resolve(output, 'stage-drive.json'), JSON.stringify({ ...summary, hillStarts, braking, reset, clearance }, null, 2));
        console.log(JSON.stringify({ passed: summary.passed, visited: summary.seen, state: summary.state, braking,
          clearance: { ...clearance, hits: clearance.hits.slice(0, 20) } }, null, 2));
        assert.equal(summary.passed, 20);
        const corridorOrder = ['zhishan-3f', 'courtyard-south-3f', 'courtyard-west-3f', 'yi-4f-ramp'];
        assert.deepEqual(summary.seen.filter(surface => corridorOrder.includes(surface)), corridorOrder);
        assert.equal(summary.state.surface, 'stage-4f');
        assert.equal(clearance.hits.length, 0);
        assert.equal(clearance.finishGate, true);
        assert.equal(clearance.courtBelowStageGate, false);
      } else if (mode === 'table-perf') {
        await evaluate(`window.__southTrial.drive(16000, s => s.surface === 'pingpong-b1' && s.x < 13)`);
        const report = await evaluate(`new Promise((resolve, reject) => {
          const { trial, car } = window.__southTrial;
          const { renderer, THREE } = window.__campus;
          if (trial.state.surface !== 'pingpong-b1') return reject(new Error('Kart did not reach the table-tennis room'));
          const dwell = [], calls = [];
          let last, frames = 0;
          function sample(now) {
            if (frames++ >= 12) { dwell.push(now - last); calls.push(renderer.info.render.calls); }
            last = now;
            if (dwell.length < 45) return requestAnimationFrame(sample);
            dwell.sort((a, b) => a - b);
            calls.sort((a, b) => a - b);
            const size = new THREE.Box3().setFromObject(car).getSize(new THREE.Vector3());
            resolve({ frames: dwell.length, medianFrameMs: dwell[22], p95FrameMs: dwell[42], medianDrawCalls: calls[22],
              triangles: renderer.info.render.triangles, carSize: size.toArray(), pixelRatio: renderer.getPixelRatio() });
          }
          requestAnimationFrame(sample);
        })`);
        await writeFile(resolve(output, 'table-perf.json'), JSON.stringify(report, null, 2));
        console.log(JSON.stringify(report, null, 2));
      } else {
        async function at(expression, name) {
          await evaluate(`window.__southTrial.drive(16000, (s, trial) => ${expression})`);
          await delay(460);
          await screenshot(name);
        }
        await at(`s.surface === 'ding-return-1f' && s.s > 25`, 'ding-connector');
        await at(`s.surface === 'zhishan-1f' && s.z < 3`, 'zhishan-corridor');
        await at(`s.surface === 'jia-ramp' && s.groundHeight < -.5`, 'jia-downhill');
        await at(`s.surface === 'pingpong-b1' && s.x < 13`, 'pingpong-hall');
        await at(`s.surface === 'yi-ramp' && s.groundHeight > -.8`, 'yi-uphill');
        const stopped = await evaluate(`(() => {
          const {trial} = window.__southTrial;
          for (let i = 0; i < 120; i++) trial.advance(1/120, {handbrake:true});
          const stopped = { ...trial.state };
          for (let i = 0; i < 120; i++) trial.advance(1/120, {});
          return { stopped, held: { ...trial.state } };
        })()`);
        assert.equal(stopped.stopped.surface, 'yi-ramp');
        assert.equal(stopped.stopped.speed, 0);
        assert.equal(stopped.stopped.x, stopped.held.x);
        await delay(460);
        await screenshot('yi-stopped');
        await at('trial.complete', 'yi-finish');
        const summary = await evaluate('window.__southTrial.summary()');
        await key('KeyR', true);
        await key('KeyR', false);
        const finishReset = await status();
        assert.equal(finishReset.surface, 'yi-1f');
        assert.equal(finishReset.passed, 11);
        await evaluate(`(() => { const h = window.__southTrial; h.trial.restart(); h.drive(16000, s => s.surface === 'yi-ramp' && s.groundHeight > -.8); })()`);
        await key('KeyR', true);
        await key('KeyR', false);
        const upRampReset = await status();
        assert.equal(upRampReset.surface, 'yi-b1');
        assert.equal(upRampReset.groundHeight, -2.4);
        assert.equal(upRampReset.passed, 10);
        Object.assign(summary, { ...stopped, finishReset, upRampReset });
        await writeFile(resolve(output, 'joined-simulation.json'), JSON.stringify(summary, null, 2));
        console.log(JSON.stringify({ passed: summary.passed, surfaces: summary.seen, collisions: summary.state.collisions,
          stopped: summary.stopped.groundHeight, upRampReset: summary.upRampReset.surface, finishReset: summary.finishReset.surface, bumps: summary.bumps }, null, 2));
        assert.equal(summary.passed, 11);
        assert.equal(summary.state.surface, 'yi-1f');
        assert.equal(summary.state.collisions, 0);
        const clearance = await evaluate(`(async () => {
          const { scene, north, car } = window.__southTrial;
          const { THREE } = window.__campus;
          const { SURFACES, DOOR, crossedTrialGate, surfaceHeight } = await import('../south-b1-route.js?build=20261116-south-b1');
          const { inRampOpening } = await import('../south-b1-world.js?build=20261117-north-b1');
          const { inNorthOpening } = await import('../north-b1-world.js?build=20261117-north-b1');
          const points = north.NORTH_SAMPLES.filter((p, i) => i % 7 === 0);
          const southRamp = SURFACES.find(s => s.id === 'east-ramp');
          for (let x = southRamp.x0; x < southRamp.x1; x += .42) points.push({ surface: southRamp.id, x,
            z: DOOR.z, yaw: Math.PI / 2, groundHeight: surfaceHeight(southRamp.id, x) });
          const meshes = [];
          function visit(o) {
            if (!o.visible || o === car || o.isSprite) return;
            if (o.isMesh) meshes.push(o);
            for (const child of o.children) visit(child);
          }
          visit(scene);
          const ray = new THREE.Raycaster();
          const lowest = {}, hits = [];
          ray.far = 2.28;
          for (const p of points) for (const side of [-.71, 0, .71]) {
            const x = p.x + Math.cos(p.yaw) * side, z = p.z - Math.sin(p.yaw) * side;
            ray.set(new THREE.Vector3(x, p.groundHeight + .04, z), new THREE.Vector3(0, 1, 0));
            const hit = ray.intersectObjects(meshes, false).find(h => {
              const material = Array.isArray(h.object.material) ? h.object.material[h.face.materialIndex] : h.object.material;
              return !material.customProgramCacheKey().endsWith('|campus-b1-approaches') || !inRampOpening(h.point) && !inNorthOpening(h.point);
            });
            if (!hit) continue;
            const height = hit.distance + .04;
            lowest[p.surface] = Math.min(lowest[p.surface] ?? Infinity, height);
            if (height < 1.93) hits.push({ surface: p.surface, x, z, ground: p.groundHeight, height,
              object: hit.object.parent.name, color: hit.object.material?.color?.getHexString() });
          }
          const gate = north.NORTH_GATES[2];
          const from = { ...gate, s: gate.s - .09, x: gate.x - gate.fx * .09, z: gate.z - gate.fz * .09 };
          const to = { ...gate, s: gate.s + .09, x: gate.x + gate.fx * .09, z: gate.z + gate.fz * .09 };
          const wrongLayer = pose => ({ ...pose, surface: 'jia-1f', groundHeight: 1.2 });
          const otherStation = pose => ({ ...pose, s: gate.s - 12 });
          const gateCheck = { valid: crossedTrialGate(from, to, gate), wrongLayer: crossedTrialGate(wrongLayer(from), wrongLayer(to), gate),
            otherStation: crossedTrialGate(otherStation(from), otherStation(to), gate), reverse: crossedTrialGate(to, from, gate) };
          return { samples: points.length * 3, lowest, hits, gateCheck };
        })()`);
        await writeFile(resolve(output, 'joined-clearance.json'), JSON.stringify(clearance, null, 2));
        console.log(JSON.stringify({ ...clearance, hits: clearance.hits.slice(0, 18) }, null, 2));
        assert.equal(clearance.hits.length, 0);
        assert.deepEqual(clearance.gateCheck, { valid: true, wrongLayer: false, otherStation: false, reverse: false });
        const doorRoom = await evaluate(`(async () => {
          const { north, boxes, walls } = window.__southTrial;
          const { createTrial } = await import('../south-b1-route.js?build=20261117-kart-size');
          function pass(x, z, offset) {
            const start = north.NORTH_SAMPLES.find(p => p.x > x + .8 && p.x < x + 1.13
              && Math.abs(p.z - z) < .02 && p.groundHeight === -2.4);
            if (!start) throw new Error('Door approach is not straight');
            const trial = createTrial(boxes, north, walls);
            Object.assign(trial.state, start, { z: z + offset, yaw: -Math.PI / 2, speed: 2.6 });
            for (let i = 0; i < 110 && trial.state.x > x - .85; i++) trial.advance(1/120, { throttle: true });
            return { passed: trial.state.x <= x - .85, collisions: trial.state.collisions };
          }
          const { east, eastDoor, west, westDoor } = north.NORTH_HALL;
          return { offset: .16, east: pass(east, eastDoor, .16), west: pass(west, westDoor, .16),
            eastJamb: pass(east, eastDoor, .48), westJamb: pass(west, westDoor, .48) };
        })()`);
        await writeFile(resolve(output, 'table-doors.json'), JSON.stringify(doorRoom, null, 2));
        console.log(JSON.stringify(doorRoom, null, 2));
        for (const side of ['east', 'west']) {
          assert.deepEqual(doorRoom[side], { passed: true, collisions: 0 });
          assert.ok(doorRoom[side + 'Jamb'].collisions > 0);
        }
      }
    } else if (mode === 'probe') {
      console.log(await status());
      await screenshot('start');
      const audit = await evaluate(`(async () => {
        const { THREE } = window.__campus;
        const { scene, boxes, car } = window.__southTrial;
        const { SURFACES, DOOR, GATES, HALL, KART_CONFIG, RAMP_RUN, connectedSurface, createTrial, crossedTrialGate, surfaceHeight, trialPose }
          = await import('../south-b1-route.js?build=20261116-south-b1');
        const { inRampOpening } = await import('../south-b1-world.js?build=20261116-south-b1');
        const blocking = [];
        const campusMeshes = [];
        function visit(o) {
          if (!o.visible || o.name === 'South basement trial' || o === window.__southTrial.car) return;
          if (o.isMesh) campusMeshes.push(o);
          for (const child of o.children) visit(child);
        }
        visit(scene);
        const ray = new THREE.Raycaster();
        const size = new THREE.Box3().setFromObject(car).getSize(new THREE.Vector3());
        const minimumHeadroom = Math.min(...boxes.filter(box => box.y1 > HALL.y && box.x1 < HALL.east && box.x2 > HALL.west
          && box.z1 < DOOR.z + KART_CONFIG.collisionRadius && box.z2 > DOOR.z - KART_CONFIG.collisionRadius).map(box => box.y1 - HALL.y));
        ray.far = Math.max(size.y + .055, KART_CONFIG.carHeight);
        for (const s of SURFACES) {
          for (let x = s.x0 + .15; x < s.x1; x += .45) {
            for (const z of [DOOR.z - .7, DOOR.z, DOOR.z + .7]) {
              ray.set(new THREE.Vector3(x, surfaceHeight(s.id, x) + .05, z), new THREE.Vector3(0, 1, 0));
              const hit = ray.intersectObjects(campusMeshes, false).find(h => {
                const material = Array.isArray(h.object.material) ? h.object.material[h.face.materialIndex] : h.object.material;
                return !material.customProgramCacheKey().endsWith('|south-approaches') || !inRampOpening(h.point);
              });
              if (hit) blocking.push({ s: s.id, x, z, clearance: hit.distance + .05, mesh: hit.object.name, bbox: hit.object.geometry.boundingBox, color: hit.object.material?.color?.getHexString() });
            }
          }
        }
        const gate = GATES[1];
        const from = trialPose(gate.surface, gate.x - .1);
        const to = trialPose(gate.surface, gate.x + .1);
        function doorPass(door, surface, offset) {
          const test = createTrial(boxes);
          Object.assign(test.state, trialPose(surface, door - 1.8, DOOR.z + offset), { speed: 7 });
          for (let i = 0; i < 180; i++) test.advance(1 / 120, { throttle: true });
          return { crossed: test.state.x > door + .3, collisions: test.state.collisions };
        }
        return { blocking, kart: { width: size.z, height: size.y, length: size.x }, minimumHeadroom, rampRun: RAMP_RUN,
          doors: { west: doorPass(HALL.west, 'west-b1', 0), east: doorPass(HALL.east, 'hall-b1', 0),
            westJamb: doorPass(HALL.west, 'west-b1', .65), eastJamb: doorPass(HALL.east, 'hall-b1', .65) },
          gates: {
            valid: crossedTrialGate(from, to, gate),
            wrongFloor: crossedTrialGate({ ...from, surface: 'west-1f', groundHeight: 1.2 }, { ...to, surface: 'west-1f', groundHeight: 1.2 }, gate),
            wrongSurfaceAtGateHeight: crossedTrialGate({ ...from, surface: 'west-ramp' }, { ...to, surface: 'west-ramp' }, gate),
            wrongHeightOnValidSurface: crossedTrialGate({ ...from, groundHeight: 1.2 }, { ...to, groundHeight: 1.2 }, gate),
            reverse: crossedTrialGate(to, from, gate),
            directFloorJump: connectedSurface('west-1f', from.x, from.z),
          } };
      })()`);
      await writeFile(resolve(output, 'campus-clearance-probe.json'), JSON.stringify(audit, null, 2));
      console.log(JSON.stringify(audit, null, 2));
      assert.equal(audit.blocking.length, 0, 'Inherited geometry intersects the swept kart clearance');
      assert.ok(audit.kart.height + .055 < audit.minimumHeadroom, 'Kart must fit below the classroom beams');
      assert.ok(audit.kart.width < 1.72, 'Kart must fit between the two door trims');
      for (const side of ['west', 'east']) {
        assert.deepEqual(audit.doors[side], { crossed: true, collisions: 0 });
        assert.ok(audit.doors[side + 'Jamb'].collisions > 0);
      }
      assert.deepEqual(audit.gates, { valid: true, wrongFloor: false, wrongSurfaceAtGateHeight: false,
        wrongHeightOnValidSurface: false, reverse: false, directFloorJump: null });
    } else {
      const start = await status();
      await key('KeyW', true);
      await until(`${state}.surface === 'hall-b1' && ${passed} >= 2`);
      const westDoor = await status();
      await screenshot('b1-hall');
      await key('KeyW', false);
      await key('Space', true);
      await until(`Math.abs(${state}.speed) < .005`);
      await key('Space', false);
      await key('KeyR', true);
      await key('KeyR', false);
      const reset = await status();
      assert.equal(reset.surface, 'hall-b1');
      assert.equal(reset.passed, 2);
      await key('KeyW', true);
      await until(`${state}.x > 13 && ${state}.surface === 'hall-b1'`);
      await screenshot('xikou-bus');
      await until(`${state}.surface === 'east-ramp' && ${state}.groundHeight > -1.45`);
      await key('KeyW', false);
      await key('Space', true);
      await until(`Math.abs(${state}.speed) < .005`);
      await key('Space', false);
      const stopped = await status();
      assert.equal(stopped.surface, 'east-ramp');
      assert.equal(stopped.passed, 4);
      await screenshot('ding-uphill');
      await delay(400);
      const held = await status();
      assert.ok(Math.abs(held.x - stopped.x) < .02);
      await key('KeyW', true);
      await until('window.__southTrial.trial.complete');
      await key('KeyW', false);
      const finish = await status();
      await screenshot('ding-finish');
      await key('KeyR', true);
      await key('KeyR', false);
      const finishReset = await status();
      assert.equal(finishReset.surface, 'east-1f');
      assert.equal(finishReset.passed, 5);
      assert.equal(finish.collisions, 0);
      assert.equal(westDoor.collisions, 0);
      assert.equal(errors.length, 0);
      const result = { start, westDoor, reset, stopped, held, finish, finishReset };
      await writeFile(resolve(output, 'browser-drive.json'), JSON.stringify(result, null, 2));
      console.log(JSON.stringify(result, null, 2));
    }
  }
} finally {
  socket.close();
  await fetch(debug + '/json/close/' + tab.id).catch(() => {});
}
