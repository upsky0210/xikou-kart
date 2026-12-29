import {RENDER} from './render-config.js';
import {qualityRatio,adaptiveResolution,coatDetail} from './render-budget.js';
import {buildRival} from './rival-detail.js';
import {studentCrowd} from './student-crowd.js';
import {distanceRect,distanceSegment} from './track-config.js';
import {bindDriveButtons} from './drive-buttons.js';
import {playerDirectionInput} from './recovery-core.js';
import { InputState, KEY_ACTION, SpatialGrid } from './drive-core.js?build=20261101-items1';
import { buildKart } from './kart-model.js?build=20261101-items1';
import { prepareStaticScene } from './scene-utils.js?build=20261219-manual10';
import { createTrial, DOOR, GATES, HALL, KART_CONFIG, SURFACES, TRIAL_KART_SCALE, surfaceHeight } from './south-b1-route.js?build=20261219-manual10';
import { addSouthWorld, openSouthApproaches } from './south-b1-world.js?build=20261219-manual10';
import { formatTime } from './race-core.js?build=20261101-items1';

// From inside either basement, above-ground scenery can only be seen through
// the end doors. Keep any box that could project into either opening.
function basementVisibility(T, scene, northHall) {
  const halls = [{ ...HALL, westDoor: DOOR.z, eastDoor: DOOR.z, doorWidth: DOOR.width }];
  if (northHall) halls.push(northHall);
  const scenery = [];
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.children.length || mesh.isSkinnedMesh) return;
    const source = mesh.isInstancedMesh ? mesh : mesh.geometry;
    if (!source.boundingBox) source.computeBoundingBox();
    const bounds = source.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
    if (bounds.min.y > .15) scenery.push({ mesh, bounds });
  });
  let active = false;
  return eye => {
    const hall = eye.y < -.1 && halls.find(h => eye.x > h.west + .2 && eye.x < h.east - .2
      && eye.z > h.north + .2 && eye.z < h.south - .2);
    if (!hall && !active) return;
    active = !!hall;
    function throughDoor(distance, reach, doorZ, { min, max }) {
      // The opening extends at most to ground level. Test its widest possible
      // projected interval over the box's depth, with room for the door trim.
      if (reach < distance || (min.y - eye.y) * distance > -eye.y * reach) return false;
      const scale = reach / distance;
      const half = hall.doorWidth / 2 + .1;
      const left = doorZ - half - eye.z, right = doorZ + half - eye.z;
      return max.z >= eye.z + Math.min(left, left * scale)
        && min.z <= eye.z + Math.max(right, right * scale);
    }
    for (const { mesh, bounds } of scenery) {
      mesh.visible = !hall
        || throughDoor(eye.x - hall.west, eye.x - bounds.min.x, hall.westDoor, bounds)
        || throughDoor(hall.east - eye.x, bounds.max.x - eye.x, hall.eastDoor, bounds);
    }
  };
}

export async function initScene(api) {
  const { THREE: T, scene, renderer, camera, orbit } = api;
  const params = new URLSearchParams(window.location.search);
  const full = params.get('track') === 'campus-final';
  if(full)document.title='溪口全校盃 · 四樓舞台衝線';
  const manual = full && params.get('assist') === '0';
  const stage = full || params.get('track') === 'campus-stage';
  const joined = stage || params.get('track') === 'campus-b1';
  const upperOnly = stage && !full && params.get('start') === 'upper';
  const solo = params.get('mode') === 'solo';
  const [base, upper, northWorld, upperWorld, outdoor, outdoorWorld, competition] = await Promise.all([
    joined && import('./north-b1-route.js?build=20261219-manual10'),
    stage && import('./upper-route.js?build=20261219-manual10'),
    joined ? import('./north-b1-world.js?build=20261219-manual10') : null,
    stage ? import('./upper-world.js?build=20261219-manual10') : null,
    full ? import('./outdoor-route.js?build=20261219-manual10') : null,
    full ? import('./outdoor-world.js?build=20261219-manual10') : null,
    full ? import('./campus-fleet.js?build=20261219-manual10') : null,
  ]);
  const north = upper || base || null;
  prepareStaticScene(T, scene, full);
  const indoorCuts = openSouthApproaches(T, scene, outdoorWorld?.OUTDOOR_CUTS,
    [...northWorld?.NORTH_CUTS ?? [], ...upperWorld?.UPPER_CUTS ?? []]);
  const updateVisibility = basementVisibility(T, scene, base?.NORTH_HALL);
  // The indoor ramps cross the exterior straights at driver height.
  const indoor = new T.Group();
  scene.add(indoor);
  const { boxes, markers, group:southGroup } = addSouthWorld(T, indoor, north?.JOIN_X ?? null, full);
  const walls = [];
  let exteriorGround,outdoorGroup;
  if (outdoorWorld) {
    // Fill the stair and ramp openings using the same world-space grass UVs.
    const outline = api.ground.geometry.parameters.shapes.getPoints();
    exteriorGround = new T.Mesh(new T.ShapeGeometry(new T.Shape(outline)), api.ground.material);
    exteriorGround.rotation.copy(api.ground.rotation);
    exteriorGround.position.y = api.ground.position.y - .02;
    scene.add(exteriorGround);
    const prefix = outdoorWorld.addOutdoorWorld(api);
    outdoorGroup=prefix.group;
    boxes.push(...prefix.boxes);
    walls.push(...prefix.walls);
    markers.unshift(...prefix.markers);
  }
  const northSection=northWorld?.addNorthWorld(T, indoor, stage);
  for (const section of [northSection, upperWorld?.addUpperWorld(T, indoor)]) {
    if (!section) continue;
    boxes.push(...section.boxes);
    markers.push(...section.markers);
    walls.push(...section.walls);
  }
  const wave=full?studentCrowd(T,scene,api.makeBlockPerson,(x,z,r)=>
    !outdoor.OUTDOOR_SAMPLES.some(p=>(x-p.x)**2+(z-p.z)**2<(r+p.half)**2)
    &&!boxes.some(b=>b.y1<2&&b.y2>0&&distanceRect(x,z,b)<r)
    &&!walls.some(w=>w.y1<2&&w.y2>0&&distanceSegment(x,z,w)<r)):null;
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastWave=0;
  const initialPassed = upperOnly ? GATES.length + north.NORTH_GATES.length - north.STAGE_GATES.length : 0;
  const trial = createTrial(boxes, north, walls, { initialPassed, stopAtFinish: stage, outdoor, manual });
  const { state } = trial;
  // Bake the fixed campus once. Karts added below still update their entire hierarchy.
  scene.updateMatrixWorld(true);
  scene.matrixAutoUpdate = false;
  for (const child of scene.children) {
    if (!child.isLight) child.matrixWorldAutoUpdate = false;
  }
  let quality='auto';
  try{
    const saved=localStorage.getItem('xikou-kart.quality');
    if(['low','medium','high'].includes(saved))quality=saved;
  }catch{}
  const adaptive=adaptiveResolution();
  function makeKart(id) {
    const model = buildKart(T, id, { faceStyle: 'premium' });
    model.driver.scale.y = .88; // Match the clearance below the classroom fixtures.
    // Batch rigid parts in car-local space, leaving wheel and steering pivots free.
    const moving = [model.steeringWheel, ...model.wheels.map(wheel => wheel.pivot)];
    model.car.remove(...moving);
    prepareStaticScene(T, model.car, full);
    model.car.add(...moving);
    return model;
  }
  function addKart(id,rival=false){
    const model=rival?buildRival(T,id,quality==='low',()=>makeKart(id)):makeKart(id);
    model.car.scale.setScalar(TRIAL_KART_SCALE);
    scene.add(model.car);
    return model;
  }
  const player = addKart('cat');
  const setCoat=coatDetail(player.car);
  const rivals = full && !solo ? ['beagle', 'raccoon', 'koala'].map((id, i) => ({
    trial: createTrial(boxes, north, walls, { stopAtFinish: true, outdoor, spawn: i + 1, spatial: trial.spatial }),
    input: competition.campusDriver(outdoor, north, i + 1), model: addKart(id,true),
  })) : [];
  const fleet = competition?.createCampusFleet(trial, rivals);
  orbit.enabled = false;
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(qualityRatio(quality,devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  camera.fov = 62;
  camera.updateProjectionMatrix();

  const ui = document.createElement('main');
  ui.id = 'south-trial';
  ui.innerHTML = `
    <header class="trial-status">
      <h1>溪口全校盃・${stage ? '四樓舞台衝線' : joined ? '南北地下室' : '南側地下室'}</h1>
      <p id="trial-location"></p>
      <p id="trial-progress" role="status"></p>
      ${full ? '<p id="trial-rank"></p><p id="trial-time"></p><ol id="trial-results" hidden aria-label="完賽名次"></ol>' : ''}
      <output id="trial-speed" aria-label="車速"></output>
    </header>
    <div class="trial-actions">
      <button type="button" id="trial-reset">回檢查點 <kbd>R</kbd></button>
      <button type="button" id="trial-restart">${full ? '重新起跑' : upperOnly ? '從乙梯重來' : '從丙梯重來'}</button>
      ${full ? `<a href="?style=block&amp;drive=1&amp;track=campus-final${manual ? '&amp;assist=0' : ''}${solo ? '' : '&amp;mode=solo'}">${solo ? '四車競賽' : '單人試跑'}</a>` : ''}
      ${stage && !upperOnly && !full ? '<a href="?style=block&amp;drive=1&amp;track=campus-stage&amp;start=upper">從乙梯試駕</a>' : ''}
      ${upperOnly ? '<a href="?style=block&amp;drive=1&amp;track=campus-stage">完整試段</a>' : ''}
      <a href="../play.html?track=grand">大巡迴</a>
    </div>
    <p class="trial-guide">沿標線穿過窄門。W／↑ 油門${manual ? '（手動轉向）' : full ? '（放開方向鍵時循線）' : ''} · S／↓ 煞車／倒車 · A D／← → 轉向 · 空白鍵 手煞</p>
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
  const steeringAssist = full && !manual ? competition.campusDriver(outdoor, north) : null;
  function advanceRace(dt) {
    const controls = { ...input.value(), manual: true };
    // Holding the accelerator follows the marked route through tight turns.
    // Steering, braking or drifting gives the player direct control.
    const assist = steeringAssist && controls.throttle && !controls.left && !controls.right
      && !controls.brake && !controls.handbrake;
    const drive = assist ? steeringAssist : s => playerDirectionInput(s,controls);
    if (fleet) fleet.advance(dt, drive);
    else trial.advance(dt, drive);
  }
  let snap = true;
  function reset(restart = false) {
    clearInput();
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
  const clearButtons=bindDriveButtons(ui,'data-drive',input,()=>{});
  function clearInput(){input.clear();clearButtons();}
  addEventListener('blur',clearInput);
  document.addEventListener('visibilitychange',clearInput);
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  const target = new T.Vector3(), desired = new T.Vector3();
  const anchor = new T.Vector3(), direction = new T.Vector3(), hit = new T.Vector3();
  const ray = new T.Ray();
  const cameraGrid = new SpatialGrid();
  for (const b of boxes) {
    if (b.course === 'outdoor-base' || (b.y2 - b.y1 <= .13 && b.y1 <= HALL.y + 1.8)) continue;
    const box = new T.Box3(new T.Vector3(b.x1, b.y1, b.z1), new T.Vector3(b.x2, b.y2, b.z2));
    cameraGrid.add(box, b.x1, b.z1, b.x2, b.z2);
  }
  // Keep the chase camera on the kart side of the courtyard entrance walls.
  const courtyardCameraGrid = new SpatialGrid();
  for (const wall of walls) {
    if (wall.course !== 'outdoor-base' || wall.y2 - wall.y1 < .4) continue;
    const padding = (wall.thickness ?? .18) / 2;
    const x1 = Math.min(wall.ax, wall.bx) - padding, x2 = Math.max(wall.ax, wall.bx) + padding;
    const z1 = Math.min(wall.az, wall.bz) - padding, z2 = Math.max(wall.az, wall.bz) + padding;
    const box = new T.Box3(new T.Vector3(x1, wall.y1, z1), new T.Vector3(x2, wall.y2, z2));
    courtyardCameraGrid.add(box, x1, z1, x2, z2);
  }
  function surfaceAtX(x) {
    // Camera preview only. Physics uses connected road IDs and swept steps.
    return SURFACES.find(s => x >= s.x0 && x <= s.x1)?.id ?? state.surface;
  }
  function constrain(point) {
    direction.copy(point).sub(anchor);
    const distance = direction.length();
    ray.set(anchor, direction.normalize());
    // Enclose the entire camera segment, including long jumps after a reset.
    const radius = Math.max(Math.abs(point.x - anchor.x), Math.abs(point.z - anchor.z)) / 2;
    const nearby = cameraGrid.nearby((point.x + anchor.x) / 2, (point.z + anchor.z) / 2, radius + 1e-6);
    let nearest = distance;
    if (state.surface === 'outdoor-courtyard') {
      const midX = (point.x + anchor.x) / 2, midZ = (point.z + anchor.z) / 2;
      for (const box of courtyardCameraGrid.nearby(midX, midZ, radius + 1e-6)) nearby.add(box);
    }
    for (const box of nearby) {
      if (box.containsPoint(anchor)) continue;
      if (box.min.y > Math.max(anchor.y, point.y) || box.max.y < Math.min(anchor.y, point.y)) continue;
      if (ray.intersectBox(box, hit)) {
        const t = hit.distanceTo(anchor);
        if (t > .02 && t < nearest) nearest = t;
      }
    }
    const allowed = nearest < distance ? Math.max(.16, nearest - .16) : distance;
    return point.copy(anchor).addScaledVector(direction, allowed);
  }
  // Route samples are discrete. Interpolate both the camera and pitch probes.
  function smoothPath(samples) {
    return s => {
      let lo = 0, hi = samples.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (samples[mid].s < s) lo = mid + 1;
        else hi = mid;
      }
      const b = samples[lo], a = samples[lo - 1];
      if (!a || s >= b.s) return b;
      const t = (s - a.s) / (b.s - a.s);
      const dy = b.yaw - a.yaw;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t,
        yaw: a.yaw + Math.atan2(Math.sin(dy), Math.cos(dy)) * t,
        groundHeight: a.groundHeight + (b.groundHeight - a.groundHeight) * t };
    };
  }
  const outdoorPath = outdoor && smoothPath(outdoor.OUTDOOR_SAMPLES);
  const indoorPath = north && smoothPath(north.NORTH_SAMPLES);
  const priorEye = new T.Vector3();
  const priorView = new T.Quaternion();
  let followYaw;
  function updateCamera(dt, pose) {
    const { x, z, groundHeight: y, yaw, s } = pose;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    anchor.set(x, y + 1.38, z);
    if (state.surface === 'outdoor-campus') {
      // Follow the actual kart even when it leaves the centreline or turns back.
      if (snap || followYaw === undefined) followYaw = yaw;
      const delta = yaw - followYaw;
      followYaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-10 * dt));
      const dx = Math.sin(followYaw), dz = Math.cos(followYaw);
      camera.position.set(x - dx * 3.65, y + 2.05, z - dz * 3.65);
      camera.lookAt(x + dx * 2.8, y + .88, z + dz * 2.8);
      snap = false;
      return;
    }
    followYaw = undefined;
    if (state.room) {
      const room = state.room;
      const backX = Math.max(room.x0 + .18, Math.min(room.x1 - .18, x - fx * 3.2));
      const backZ = Math.max(room.z0 + .18, Math.min(room.z1 - .18, z - fz * 3.2));
      desired.set(backX, y + 1.82, backZ);
      target.set(x + fx * 3.4, y + .96, z + fz * 3.4);
    } else if (s !== undefined) {
      const outside = outdoor?.outdoorSurface(pose.surface);
      const path = outside ? outdoorPath : indoorPath;
      const p = path(s);
      const heading = Math.cos(yaw - p.yaw) < 0 ? -1 : 1;
      const followDistance = state.surface === 'outdoor-courtyard' ? 2.15 : 3.35;
      const behind = path(s - heading * followDistance), ahead = path(s + heading * 3.9);
      const backX = !outside && s < 3.35 && heading > 0 ? north.JOIN_X + s - 3.35 : behind.x;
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
    if (snap) {
      camera.position.copy(desired);
      camera.lookAt(target);
      snap = false;
      return;
    }
    // A new room or wall can change both the camera limit and its aim in
    // one frame. Bound the approach in metres and radians per second.
    priorEye.copy(camera.position);
    priorView.copy(camera.quaternion);
    camera.position.lerp(desired, 1 - Math.exp(-10 * dt));
    constrain(camera.position);
    const travel = camera.position.distanceTo(priorEye);
    if (travel > 15 * dt) camera.position.lerp(priorEye, 1 - 15 * dt / travel);
    camera.lookAt(target);
    const angle = priorView.angleTo(camera.quaternion);
    if (angle > 0) {
      const blend = Math.min(1 - Math.exp(-28 * dt), 3.5 * dt / angle);
      camera.quaternion.slerp(priorView, 1 - blend);
    }
  }

  const location = ui.querySelector('#trial-location'), progress = ui.querySelector('#trial-progress'), speed = ui.querySelector('#trial-speed');
  const rank = ui.querySelector('#trial-rank'), time = ui.querySelector('#trial-time');
  const results = ui.querySelector('#trial-results');
  let shownFinishes = -1;
  const names = ['1F・丙梯側', '丙梯側・下坡', 'B1・丙梯側', 'B1・交通安全教室', 'B1・丁梯側', '丁梯側・上坡', '1F・丁梯側'];
  const qa = params.get('qa') === '1';
  const harness = qa ? { trial, boxes, camera, car: player.car, scene, north, walls, fleet, outdoor, rivals,
    manual, doorZ: DOOR.z, wheelbase: KART_CONFIG.wheelbase, pilot: steeringAssist, advanceRace, externalStep: false } : null;
  if (harness) window.__southTrial = harness;
  function drawKart({ car, wheels, steeringWheel }, pose, dt) {
    const fx = Math.sin(pose.yaw), fz = Math.cos(pose.yaw);
    const outside = outdoor?.outdoorSurface(pose.surface);
    const ground = pose.s === undefined ? surfaceHeight : north.northHeight;
    const front = outside ? outdoorPath(pose.s + .12) : null;
    const back = outside ? outdoorPath(pose.s - .12) : null;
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
    if(steeringWheel)steeringWheel.rotation.z = -pose.steering;
  }
  let last = performance.now();
  const toPlayer = new T.Vector3(), toRival = new T.Vector3();
  function blocksPlayer(pose) {
    toPlayer.copy(player.car.position).sub(camera.position);
    toPlayer.y += .95;
    const length = toPlayer.length();
    if (length < .01) return false;
    toPlayer.divideScalar(length);
    toRival.set(pose.x, pose.groundHeight + 1.005, pose.z).sub(camera.position);
    const depth = toRival.dot(toPlayer);
    if (depth < -1 || depth > length + .4) return false;
    return toRival.addScaledVector(toPlayer, -depth).lengthSq() < 1.15 ** 2;
  }
  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }
  function frame(now) {
    const elapsed=(now-last)/1000;
    const dt = Math.min(KART_CONFIG.maxFrameTime, elapsed);
    last = now;
    if (document.hidden){adaptive.reset();return requestAnimationFrame(frame);}
    const ratio=adaptive.sample(elapsed,renderer.getPixelRatio(),quality==='auto'&&!trial.complete);
    if(ratio!==renderer.getPixelRatio())renderer.setPixelRatio(ratio);
    setCoat(ratio>RENDER.detailRatio);
    if (!harness?.externalStep) advanceRace(dt);
    const playerPose = trial.renderPose();
    drawKart(player, playerPose, dt);
    updateCamera(dt, playerPose);
    for (const rival of rivals) {
      const pose = rival.trial.renderPose();
      const retired = rival.trial.complete && pose.speed === 0;
      rival.model.car.visible = !retired && !blocksPlayer(pose);
      if(rival.model.car.visible){
        const distanceSq=(pose.x-playerPose.x)**2+(pose.z-playerPose.z)**2+(pose.groundHeight-playerPose.groundHeight)**2;
        rival.model.detail(distanceSq,quality,ratio);
        drawKart(rival.model,pose,dt);
      }
    }
    markers.forEach((marker, index) => { marker.visible = index === trial.passed; });
    indoor.visible = state.surface !== 'outdoor-campus' && state.surface !== 'outdoor-courtyard';
    // The gym floor encloses the finish. Skip lower race geometry there,
    // but restore it immediately on the corridor, on reset and on restart.
    const inGym=['gym-4f','stage-4f','stage-ramp'].includes(state.surface);
    southGroup.visible=!inGym;
    if(northSection)northSection.group.visible=!inGym;
    if(outdoorGroup)outdoorGroup.visible=!inGym;
    indoorCuts.value = indoor.visible;
    if (exteriorGround) exteriorGround.visible = !indoor.visible;
    updateVisibility(camera.position);
    if(wave){
      const animate=!still&&now-lastWave>RENDER.waveMs;
      wave(animate?now/1000:null,state);
      if(animate)lastWave=now;
    }
    setText(location, outdoor?.outdoorSurface(state.surface)?.label ??
      north?.northSurface(state.surface)?.label ?? names[SURFACES.findIndex(s => s.id === state.surface)]);
    const count = trial.gates.length - initialPassed;
    const next = trial.complete ? `完成 ${count}／${count} · ${stage ? '四樓舞台衝線' : '已回到一樓'}` :
      `${trial.passed - initialPassed}／${count} · 前往${trial.gates[trial.passed].label}`;
    setText(progress, next);
    setText(speed, `${Math.round(Math.abs(state.speed) * 3.6)} km/h`);
    if (fleet) {
      setText(rank, fleet.countdown > 0 ? `準備起跑 ${Math.ceil(fleet.countdown)}` :
        rivals.length ? `第 ${fleet.position}／4 名` : '單程試跑');
      setText(time, formatTime(fleet.entries[0].finishTime ?? fleet.time));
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
    requestAnimationFrame(frame);
  }
  // Keep startup errors inside the entry module until the first visible frame.
  await new Promise((resolve, reject) => {
    function start(now) {
      if (document.hidden) return requestAnimationFrame(start);
      try {
        frame(now);
        if (renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
        resolve();
      } catch (error) {
        reject(error);
      }
    }
    requestAnimationFrame(start);
  });
}
