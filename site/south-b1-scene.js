import { InputState, KEY_ACTION } from './drive-core.js?build=20261101-items1';
import { buildKart } from './kart-model.js?build=20261101-items1';
import { prepareStaticScene } from './scene-utils.js?build=20261101-items1';
import { createTrial, GATES, HALL, KART_CONFIG, SURFACES, TRIAL_KART_SCALE, surfaceHeight } from './south-b1-route.js?build=20261117-full';
import { addSouthWorld, openSouthApproaches } from './south-b1-world.js?build=20261117-full';
import { formatTime } from './race-core.js?build=20261101-items1';

export async function initScene(api) {
  const { THREE: T, scene, renderer, camera, orbit } = api;
  const params = new URLSearchParams(window.location.search);
  const full = params.get('track') === 'campus-final';
  const stage = full || params.get('track') === 'campus-stage';
  const joined = stage || params.get('track') === 'campus-b1';
  const upperOnly = stage && !full && params.get('start') === 'upper';
  const solo = params.get('mode') === 'solo';
  const [north, northWorld] = joined ? await Promise.all([
    stage ? import('./upper-route.js?build=20261117-3f-loop') : import('./north-b1-route.js?build=20261117-open-rooms'),
    import('./north-b1-world.js?build=20261117-stage'),
  ]) : [null, null];
  const upperWorld = stage ? await import('./upper-world.js?build=20261117-3f-loop') : null;
  const [outdoor, outdoorWorld, competition] = full ? await Promise.all([
    import('./outdoor-route.js?build=20261117-full'),
    import('./outdoor-world.js?build=20261117-full'),
    import('./campus-fleet.js?build=20261117-full'),
  ]) : [null, null, null];
  prepareStaticScene(T, scene);
  openSouthApproaches(T, scene, [...northWorld?.NORTH_CUTS ?? [], ...upperWorld?.UPPER_CUTS ?? [], ...outdoorWorld?.OUTDOOR_CUTS ?? []]);
  const { boxes, markers } = addSouthWorld(T, scene, north?.JOIN_X ?? null, full);
  const walls = [];
  if (outdoorWorld) {
    const prefix = outdoorWorld.addOutdoorWorld(api);
    boxes.push(...prefix.boxes);
    walls.push(...prefix.walls);
    markers.unshift(...prefix.markers);
  }
  for (const section of [northWorld?.addNorthWorld(T, scene, stage), upperWorld?.addUpperWorld(T, scene)]) {
    if (!section) continue;
    boxes.push(...section.boxes);
    markers.push(...section.markers);
    walls.push(...section.walls);
  }
  const initialPassed = upperOnly ? GATES.length + north.NORTH_GATES.length - north.STAGE_GATES.length : 0;
  const trial = createTrial(boxes, north, walls, { initialPassed, stopAtFinish: stage, outdoor });
  const { state } = trial;
  function addKart(id) {
    const model = buildKart(T, id, { faceStyle: 'premium' });
    model.driver.scale.y = .88; // Match the clearance below the classroom fixtures.
    model.car.scale.setScalar(TRIAL_KART_SCALE);
    scene.add(model.car);
    return model;
  }
  const player = addKart('cat');
  const rivals = full && !solo ? ['beagle', 'raccoon', 'koala'].map((id, i) => ({
    trial: createTrial(boxes, north, walls, { stopAtFinish: true, outdoor, spawn: i + 1, spatial: trial.spatial }),
    input: competition.campusDriver(outdoor, north, i + 1), model: addKart(id),
  })) : [];
  const fleet = competition?.createCampusFleet(trial, rivals);
  orbit.enabled = false;
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
  renderer.setSize(innerWidth, innerHeight);
  camera.fov = 62;
  camera.updateProjectionMatrix();

  const ui = document.createElement('main');
  ui.id = 'south-trial';
  ui.innerHTML = `
    <header class="trial-status">
      <h1>溪口全校盃・${stage ? '舞台衝線' : joined ? '南北地下室' : '南側地下室'}</h1>
      <p id="trial-location"></p>
      <p id="trial-progress" role="status"></p>
      ${full ? '<p id="trial-rank"></p><p id="trial-time"></p><ol id="trial-results" hidden aria-label="完賽名次"></ol>' : ''}
      <output id="trial-speed" aria-label="車速"></output>
    </header>
    <div class="trial-actions">
      <button type="button" id="trial-reset">回檢查點 <kbd>R</kbd></button>
      <button type="button" id="trial-restart">${full ? '重新起跑' : upperOnly ? '從乙梯重來' : '從丙梯重來'}</button>
      ${full ? `<a href="?style=block&amp;drive=1&amp;track=campus-final${solo ? '' : '&amp;mode=solo'}">${solo ? '四車競賽' : '單人試跑'}</a>` : ''}
      ${stage && !upperOnly && !full ? '<a href="?style=block&amp;drive=1&amp;track=campus-stage&amp;start=upper">從乙梯試駕</a>' : ''}
      ${upperOnly ? '<a href="?style=block&amp;drive=1&amp;track=campus-stage">完整試段</a>' : ''}
      <a href="../play.html?track=grand">大巡迴</a>
    </div>
    <p class="trial-guide">沿標線穿過窄門。W／↑ 油門 · S／↓ 煞車／倒車 · A D／← → 轉向 · 空白鍵 手煞</p>
    <div class="trial-touch" aria-label="觸控駕駛">
      <div><button type="button" data-drive="left" aria-label="左轉">◀</button><button type="button" data-drive="right" aria-label="右轉">▶</button></div>
      <div><button type="button" data-drive="brake">煞車</button><button type="button" data-drive="throttle">油門</button></div>
    </div>`;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '../south-b1.css?build=20261117-full';
  document.head.append(style);
  document.body.append(ui);

  const input = new InputState();
  let snap = true;
  function reset(restart = false) {
    input.clear();
    if (restart && fleet) fleet.restart();
    else if (restart) trial.restart();
    else if (!fleet || !trial.complete) trial.reset();
    snap = true;
  }
  ui.querySelector('#trial-reset').onclick = () => reset();
  ui.querySelector('#trial-restart').onclick = () => reset(true);
  addEventListener('keydown', event => {
    if (event.code === 'KeyR' && !event.repeat) reset();
    const action = KEY_ACTION[event.code];
    if (!action || event.altKey || event.ctrlKey || event.metaKey ||
      (event.code === 'Space' && event.target.closest?.('button, a'))) return;
    event.preventDefault();
    input.set(event.code, action);
  });
  addEventListener('keyup', event => input.set(event.code, null));
  addEventListener('blur', () => input.clear());
  document.addEventListener('visibilitychange', () => input.clear());
  for (const button of ui.querySelectorAll('[data-drive]')) {
    button.onpointerdown = event => {
      button.setPointerCapture(event.pointerId);
      input.set(event.pointerId, button.dataset.drive);
    };
    button.onlostpointercapture = event => input.set(event.pointerId, null);
  }
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  const target = new T.Vector3(), desired = new T.Vector3();
  const anchor = new T.Vector3(), direction = new T.Vector3(), hit = new T.Vector3();
  const ray = new T.Ray();
  const cameraBoxes = boxes
    .filter(b => b.course !== 'outdoor-base' && (b.y2 - b.y1 > .13 || b.y1 > HALL.y + 1.8))
    .map(b => new T.Box3(new T.Vector3(b.x1, b.y1, b.z1), new T.Vector3(b.x2, b.y2, b.z2)));
  function surfaceAtX(x) {
    // Camera preview only. Physics uses connected road IDs and swept steps.
    return SURFACES.find(s => x >= s.x0 && x <= s.x1)?.id ?? state.surface;
  }
  function constrain(point) {
    direction.copy(point).sub(anchor);
    const distance = direction.length();
    ray.set(anchor, direction.normalize());
    let allowed = distance;
    for (const box of cameraBoxes) {
      if (ray.intersectBox(box, hit)) {
        const t = hit.distanceTo(anchor);
        if (t > .02 && t < allowed) allowed = Math.max(.16, t - .16);
      }
    }
    return point.copy(anchor).addScaledVector(direction, allowed);
  }
  function updateCamera(dt, fx, fz) {
    const { x, z, groundHeight: y } = state;
    anchor.set(x, y + 1.38, z);
    if (state.room) {
      const room = state.room;
      const backX = Math.max(room.x0 + .18, Math.min(room.x1 - .18, x - fx * 3.2));
      const backZ = Math.max(room.z0 + .18, Math.min(room.z1 - .18, z - fz * 3.2));
      desired.set(backX, y + 1.82, backZ);
      target.set(x + fx * 3.4, y + .96, z + fz * 3.4);
    } else if (state.s !== undefined) {
      const outside = outdoor?.outdoorSurface(state.surface);
      const pose = outside ? outdoor.outdoorPose : north.northPose;
      const p = pose(state.s);
      const heading = Math.cos(state.yaw - p.yaw) < 0 ? -1 : 1;
      const behind = pose(state.s - heading * 3.35), ahead = pose(state.s + heading * 3.9);
      const backX = !outside && state.s < 3.35 && heading > 0 ? north.JOIN_X + state.s - 3.35 : behind.x;
      desired.set(backX + (x - p.x) * .55, behind.groundHeight + 1.82, behind.z + (z - p.z) * .55);
      target.set(ahead.x, ahead.groundHeight + .92, ahead.z);
    } else {
      const backX = Math.max(SURFACES[0].x0 + .25, Math.min(SURFACES.at(-1).x1 - .25, x - fx * 3.2));
      const backZ = z - fz * 3.2, frontX = x + fx * 3.2;
      const backY = surfaceHeight(surfaceAtX(backX), backX), frontY = surfaceHeight(surfaceAtX(frontX), frontX);
      desired.set(backX, backY + 1.83, backZ);
      target.set(frontX, frontY + 1.0, z + fz * 3.2);
    }
    constrain(desired);
    if (snap) { camera.position.copy(desired); snap = false; }
    else camera.position.lerp(desired, 1 - Math.exp(-10 * dt));
    constrain(camera.position);
    camera.lookAt(target);
  }

  const location = ui.querySelector('#trial-location'), progress = ui.querySelector('#trial-progress'), speed = ui.querySelector('#trial-speed');
  const rank = ui.querySelector('#trial-rank'), time = ui.querySelector('#trial-time');
  const results = ui.querySelector('#trial-results');
  let shownFinishes = -1;
  const names = ['1F・丙梯側', '丙梯側・下坡', 'B1・丙梯側', 'B1・交通安全教室', 'B1・丁梯側', '丁梯側・上坡', '1F・丁梯側'];
  const qa = params.get('qa') === '1';
  const harness = qa ? { trial, boxes, camera, car: player.car, scene, north, walls, fleet, outdoor, rivals,
    pilot: full ? competition.campusDriver(outdoor, north) : null, externalStep: false } : null;
  if (harness) window.__southTrial = harness;
  function drawKart({ car, wheels, steeringWheel }, pose, dt) {
    const fx = Math.sin(pose.yaw), fz = Math.cos(pose.yaw);
    const outside = outdoor?.outdoorSurface(pose.surface);
    const ground = pose.s === undefined ? surfaceHeight : north.northHeight;
    const front = outside ? outdoor.outdoorPose(pose.s + .12) : null;
    const back = outside ? outdoor.outdoorPose(pose.s - .12) : null;
    const grade = outside ? (front.groundHeight - back.groundHeight) / .24
      : (ground(pose.surface, pose.x + .06) - ground(pose.surface, pose.x - .06)) / .12;
    const slope = grade * (outside ? Math.cos(pose.yaw - front.yaw) : fx);
    const roll = outside ? 0 : grade * fz;
    car.position.set(pose.x, pose.groundHeight + .055, pose.z);
    car.rotation.set(-Math.atan(slope), pose.yaw, Math.atan(roll), 'YXZ');
    for (const wheel of wheels) {
      wheel.pivot.rotation.y = wheel.front ? pose.steering : 0;
      wheel.tire.rotation.x += pose.speed * dt / (.28 * TRIAL_KART_SCALE);
      wheel.hub.rotation.x = wheel.tire.rotation.x;
    }
    steeringWheel.rotation.z = -pose.steering;
  }
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(KART_CONFIG.maxFrameTime, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    if (!harness?.externalStep) {
      if (fleet) fleet.advance(dt, input.value());
      else trial.advance(dt, input.value());
    }
    drawKart(player, state, dt);
    for (const rival of rivals) {
      // Retire each stopped rival from the narrow finish lane after scoring.
      rival.model.car.visible = !rival.trial.complete || rival.trial.state.speed !== 0;
      if (rival.model.car.visible) drawKart(rival.model, rival.trial.state, dt);
    }
    markers.forEach((marker, index) => { marker.visible = index === trial.passed; });
    updateCamera(dt, Math.sin(state.yaw), Math.cos(state.yaw));
    location.textContent = outdoor?.outdoorSurface(state.surface)?.label ??
      north?.northSurface(state.surface)?.label ?? names[SURFACES.findIndex(s => s.id === state.surface)];
    const count = trial.gates.length - initialPassed;
    const next = trial.complete ? `完成 ${count}／${count} · ${stage ? '舞台衝線' : '已回到一樓'}` :
      `${trial.passed - initialPassed}／${count} · 前往${trial.gates[trial.passed].label}`;
    if (progress.textContent !== next) progress.textContent = next;
    speed.textContent = `${Math.round(Math.abs(state.speed) * 3.6)} km/h`;
    if (fleet) {
      rank.textContent = fleet.countdown > 0 ? `準備起跑 ${Math.ceil(fleet.countdown)}` :
        rivals.length ? `第 ${fleet.position}／4 名` : '單程試跑';
      time.textContent = formatTime(fleet.entries[0].finishTime ?? fleet.time);
      const finishCount = trial.complete && rivals.length ? fleet.finishes.length : 0;
      if (finishCount !== shownFinishes) {
        shownFinishes = finishCount;
        results.hidden = !finishCount;
        results.replaceChildren(...fleet.finishes.slice(0, finishCount).map(i => {
          const row = document.createElement('li');
          row.textContent = `${i ? rivals[i - 1].model.profile.nickname : '你'} · ${formatTime(fleet.entries[i].finishTime)}`;
          return row;
        }));
      }
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}
