import {fitGear} from './gear.js';
import {dressKart,readCollection} from './garage-core.js';
import {furnishFloor} from './campus/js/furniture.js?build=20261102-features1';
import {RENDER} from './render-config.js';
import {savedQuality,lightScene,qualityRatio,adaptiveResolution,coatDetail} from './render-budget.js';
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
    if (bounds.min.y > .15) scenery.push({ mesh, bounds,
      small:bounds.max.x-bounds.min.x<12&&bounds.max.z-bounds.min.z<12&&bounds.max.y-bounds.min.y<5 });
  });
  let active = false;
  return (eye,pose) => {
    // The camera can still be in the last few metres of the covered entrance
    // when the driver has crossed the door. Test the sightline through the
    // far door, not the doorway behind the camera.
    const hall = eye.y < -.1 && halls.find(h => eye.x > h.west - 3.5 && eye.x < h.east + 3.5
      && eye.z > h.north + .2 && eye.z < h.south - .2);
    // Window views still need the exterior shell. Only skip small props well
    // beyond the next corridor or hidden two floors below the camera.
    const elevated=eye.y>5;
    if (!hall && !active && !elevated) return;
    active = !!hall || elevated;
    function throughDoor(distance, reach, doorZ, { min, max }) {
      // The opening extends at most to ground level. Test its widest possible
      // projected interval over the box's depth, with room for the door trim.
      if (distance < .2 || reach < distance || (min.y - eye.y) * distance > -eye.y * reach) return false;
      const scale = reach / distance;
      const half = hall.doorWidth / 2 + .1;
      const left = doorZ - half - eye.z, right = doorZ + half - eye.z;
      return max.z >= eye.z + Math.min(left, left * scale)
        && min.z <= eye.z + Math.max(right, right * scale);
    }
    const towardEast=pose.x-eye.x;
    for (const { mesh, bounds, small } of scenery) {
      if(!hall){
        mesh.visible=!elevated||!small||(bounds.max.y>eye.y-6.2&&bounds.distanceToPoint(eye)<36);
        continue;
      }
      mesh.visible = (towardEast<.5&&throughDoor(eye.x - hall.west, eye.x - bounds.min.x, hall.westDoor, bounds))
        || (towardEast>-.5&&throughDoor(hall.east - eye.x, bounds.max.x - eye.x, hall.eastDoor, bounds))
        || (eye.x<hall.west+.2&&towardEast<0)||(eye.x>hall.east-.2&&towardEast>0);
    }
  };
}

export async function initScene(api) {
  const { THREE: T, scene, renderer, camera, orbit } = api;
  const params = new URLSearchParams(window.location.search);
  const full = params.get('track') === 'campus-final';
  const direct = full && params.get('route') === 'climb';
  if(full)document.title=direct?'溪口卡丁車 · 四樓直達賽':'溪口全校盃 · 四樓舞台衝線';
  let manual = full && params.get('assist') === '0';
  const stage = full || params.get('track') === 'campus-stage';
  const sprint=params.get('track')==='campus-b1'&&params.get('sprint')==='1';
  let racing=false,sprintTime=0,best=Infinity;
  const bestKey='xikou-kart.sprint.v1';
  if(sprint)try{best=Number(localStorage.getItem(bestKey))||Infinity;}catch{}
  const joined = stage || params.get('track') === 'campus-b1';
  const upperOnly = stage && !full && params.get('start') === 'upper';
  const network=direct&&params.get('network')==='1'&&parent!==window;
  const solo = params.get('mode') === 'solo'||network;
  const [base, upper, northWorld, upperWorld, approach, outdoorWorld, competition] = await Promise.all([
    joined && import('./north-b1-route.js?build=20261219-manual10'),
    stage && import('./upper-route.js?build=20261219-manual10'),
    joined ? import('./north-b1-world.js?build=20261219-manual10') : null,
    stage ? import('./upper-world.js?build=20261219-manual10') : null,
    full ? import('./outdoor-route.js?build=20261219-manual10') : null,
    full ? import('./outdoor-world.js?build=20261219-manual10') : null,
    full || sprint ? import('./campus-fleet.js?build=20261219-manual10') : null,
  ]);
  const north = upper || base || null;
  const outdoor = direct ? approach.climbCourse(upper) : approach;
  const cuts = direct ? [...outdoorWorld.OUTDOOR_CUTS,
    {x0:-48.15,x1:-44.34,z0:-16.9,z1:34.9,y0:.02,y1:3.62}] : outdoorWorld?.OUTDOOR_CUTS;
  prepareStaticScene(T, scene, full);
  const indoorCuts = openSouthApproaches(T, scene, cuts,
    [...northWorld?.NORTH_CUTS ?? [], ...upperWorld?.UPPER_CUTS ?? []]);
  const updateVisibility = basementVisibility(T, scene, base?.NORTH_HALL);
  // The indoor ramps cross the exterior straights at driver height.
  const indoor = new T.Group();
  scene.add(indoor);
  const { boxes, markers, group:southGroup } = direct ? { boxes: [], markers: [] } : addSouthWorld(T, indoor, north?.JOIN_X ?? null, full);
  const walls = [];
  let exteriorGround,outdoorGroup;
  if (outdoorWorld) {
    // Fill the stair and ramp openings using the same world-space grass UVs.
    const outline = api.ground.geometry.parameters.shapes.getPoints();
    exteriorGround = new T.Mesh(new T.ShapeGeometry(new T.Shape(outline)), api.ground.material);
    exteriorGround.rotation.copy(api.ground.rotation);
    exteriorGround.position.y = api.ground.position.y - .02;
    scene.add(exteriorGround);
    const prefix = outdoorWorld.addOutdoorWorld(api, outdoor);
    outdoorGroup=prefix.group;
    boxes.push(...prefix.boxes);
    walls.push(...prefix.walls);
    markers.unshift(...prefix.markers);
  }
  const northSection=direct ? null : northWorld?.addNorthWorld(T, indoor, stage);
  for (const section of [northSection, upperWorld?.addUpperWorld(T, indoor, outdoor?.upperJoin)]) {
    if (!section) continue;
    boxes.push(...section.boxes);
    markers.push(...section.markers);
    walls.push(...section.walls);
  }
  // Reuse the campus floor plans, signs and furniture only beside the race.
  // Build after collision collection so desks inside a classroom cannot block a corridor.
  const classrooms=[];
  if(stage){
    for(const f of api.floors){
      if(f.id!=='2F'&&f.id!=='3F')continue;
      const rooms=f.rooms.filter(r=>!r.hidden&&(f.id==='2F'
        ?r.building==='A'&&r.type==='special'
        :r.type==='class'||(['B','D'].includes(r.building)&&r.type==='special')));
      if(!rooms.length)continue;
      const group=furnishFloor({...f,rooms},.30);
      group.name='race-classrooms-'+f.id;
      scene.add(group);classrooms.push({group,y:f.y});
    }
  }
  const wave=full?studentCrowd(T,scene,api.makeBlockPerson,(x,z,r)=>
    !outdoor.OUTDOOR_SAMPLES.some(p=>(x-p.x)**2+(z-p.z)**2<(r+p.half)**2)
    &&!boxes.some(b=>b.y1<2&&b.y2>0&&distanceRect(x,z,b)<r)
    &&!walls.some(w=>w.y1<2&&w.y2>0&&distanceSegment(x,z,w)<r)):null;
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastWave=0;
  const initialPassed = upperOnly ? GATES.length + north.NORTH_GATES.length - north.STAGE_GATES.length : 0;
  let trial = createTrial(boxes, north, walls, { initialPassed, stopAtFinish: stage || sprint, outdoor, manual });
  const { state } = trial;
  // Bake the fixed campus once. Karts added below still update their entire hierarchy.
  scene.updateMatrixWorld(true);
  scene.matrixAutoUpdate = false;
  for (const child of scene.children) {
    if (!child.isLight) child.matrixWorldAutoUpdate = false;
  }
  const quality=savedQuality();
  const adaptive=adaptiveResolution();
  function makeKart(id,custom=false) {
    const model = buildKart(T, id, { faceStyle: 'premium' });
    if(custom){
      let raw;
      try{raw=localStorage.getItem('xikou-kart.garage.v1.'+(localStorage.getItem('xikou-kart.playerName')||'訪客'));}catch{}
      const look=readCollection(raw);
      dressKart(T,model.car,model.body,model.profile,look.paint,look.style);fitGear(T,model,look);
    }
    model.driver.scale.y = .88; // Match the clearance below the classroom fixtures.
    // Batch rigid parts in car-local space, leaving wheel and steering pivots free.
    const moving = [model.steeringWheel, ...model.wheels.map(wheel => wheel.pivot)];
    model.car.remove(...moving);
    prepareStaticScene(T, model.car, full);
    model.car.add(...moving);
    return model;
  }
  function addKart(id,rival=false){
    const model=rival?buildRival(T,id,lightScene(quality,qualityRatio(quality,devicePixelRatio)),()=>makeKart(id)):makeKart(id,true);
    model.car.scale.setScalar(TRIAL_KART_SCALE);
    scene.add(model.car);
    return model;
  }
  let driver='cat';
  if (full||sprint) {
    try {
      const saved=localStorage.getItem('xikou-kart.racer');
      if (['cat','giraffe','koala','beagle','raccoon','horse','sheep','boar','hare','dormouse'].includes(saved))driver=saved;
    } catch {}
  }
  let player = addKart(driver);
  let setCoat=coatDetail(player.car);
  const rivals = full && !solo ? ['beagle', 'raccoon', 'koala','cat'].filter(id=>id!==driver).slice(0,3).map((id, i) => ({
    trial: createTrial(boxes, north, walls, { stopAtFinish: true, outdoor, spawn: i + 1, spatial: trial.spatial }),
    input: competition.campusDriver(outdoor, north, i + 1), model: addKart(id,true),
  })) : [];
  let fleet = full ? competition.createCampusFleet(trial, rivals) : null;
  orbit.enabled = false;
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(qualityRatio(quality,devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  camera.fov = 62;
  camera.updateProjectionMatrix();

  const ui = document.createElement('main');
  ui.id = 'south-trial';
  ui.classList.toggle('campus-cup',full);
  const variant = direct ? '&amp;route=climb' : '';
  const assistMode = manual ? '&amp;assist=0' : '';
  const guideMode=()=>manual?'（手動轉向）':full?'（放開方向鍵時循線）':'';
  ui.innerHTML = `
    <header class="trial-status">
      <h1>${direct ? '四樓短線・不經地下室' : stage ? '全校盃・四樓舞台衝線' : sprint ? '地下室衝刺' : joined ? '南北地下室' : '南側地下室'}</h1>
      <p id="trial-location"></p>
      <p id="trial-progress" role="status"></p>
      ${full ? '<p id="trial-rank"></p><p id="trial-time"></p><ol id="trial-results" hidden aria-label="完賽名次"></ol>' : ''}
      <output id="trial-speed" aria-label="車速"></output>
    </header>
    <div class="trial-actions">
      <button type="button" id="trial-reset">回檢查點 <kbd>R</kbd></button>
      <button type="button" id="trial-restart">${full ? '重新起跑' : upperOnly ? '從乙梯重來' : '從丙梯重來'}</button>
      ${full ? `<a id="trial-mode" href="?style=block&amp;drive=1&amp;track=campus-final${variant}${assistMode}${solo ? '' : '&amp;mode=solo'}">${solo ? '四車競賽' : '單人試跑'}</a>
      <button type="button" id="trial-assist">${manual?'改用循線':'改手動轉向'}</button>` : ''}
      ${stage && !upperOnly && !full ? '<a href="?style=block&amp;drive=1&amp;track=campus-stage&amp;start=upper">從乙梯試駕</a>' : ''}
      ${upperOnly ? '<a href="?style=block&amp;drive=1&amp;track=campus-stage">完整試段</a>' : ''}
      <a href="../play.html?track=grand">回主選單</a>
    </div>
    ${full ? `<div class="cup-route" aria-label="賽程">${['操場','中庭',...(direct?[]:['地下室']),'二樓','三樓','四樓','舞台'].map(x=>'<span>'+x+'</span>').join('')}</div>
    <div id="cup-cue" role="status"></div>` : ''}
    <p class="trial-guide">W／↑ 油門<span id="trial-steering">${guideMode()}</span> · S／↓ 煞車／倒車 · A D／← → 轉向 · 空白鍵 手煞</p>
    <div class="trial-touch" aria-label="觸控駕駛">
      <div><button type="button" data-drive="left" aria-label="左轉">◀</button><button type="button" data-drive="right" aria-label="右轉">▶</button></div>
      <div><button type="button" data-drive="brake">煞車</button><button type="button" data-drive="throttle">油門</button></div>
    </div>`;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '../south-b1.css?build=m11';
  document.head.append(style);
  document.body.append(ui);

  const input = new InputState();
  const pilot = full || sprint ? competition.campusDriver(outdoor || {outdoorSurface:()=>null}, north) : null;
  let steeringAssist = manual ? null : pilot;
  if (full) {
    const toggle = ui.querySelector('#trial-assist');
    toggle.onclick = () => {
      manual = !manual;
      trial.setManual(manual);
      steeringAssist = manual ? null : pilot;
      toggle.textContent = manual ? '改用循線' : '改手動轉向';
      ui.querySelector('#trial-steering').textContent = guideMode();
      const mode = ui.querySelector('#trial-mode');
      const link = new URL(mode.href), current = new URL(window.location.href);
      for (const url of [link,current]) {
        if (manual) url.searchParams.set('assist','0');
        else url.searchParams.delete('assist');
      }
      mode.href = link.href;
      history.replaceState(history.state,'',current);
      toggle.blur();
    };
  }
  function advanceRace(dt) {
    const controls = { ...input.value(), manual: true };
    // Holding the accelerator follows the marked route through tight turns.
    // Steering, braking or drifting gives the player direct control.
    const assist = steeringAssist && controls.throttle && !controls.left && !controls.right
      && !controls.brake && !controls.handbrake;
    const drive = assist ? steeringAssist : s => playerDirectionInput(s,controls);
    if (fleet) fleet.advance(dt, drive);
    else {
      if(sprint&&controls.throttle)racing=true;
      if(sprint&&racing&&!trial.complete)sprintTime+=dt;
      trial.advance(dt, drive);
      if(sprint&&trial.complete&&sprintTime>0&&sprintTime<best){
        best=sprintTime;
        try{localStorage.setItem(bestKey,String(best));}catch{}
      }
    }
  }
  let snap = true;
  function reset(restart = false) {
    clearInput();
    if(sprint&&(trial.complete||restart)){restart=true;racing=false;sprintTime=0;}
    if (restart && fleet) fleet.restart();
    else if (restart) trial.restart();
    else if (!fleet || !trial.complete) trial.reset();
    snap = true;
  }
  ui.querySelector('#trial-reset').onclick = () => reset();
  ui.querySelector('#trial-restart').onclick = () => reset(true);
  addEventListener('keydown', event => {
    if(network)return;
    if (event.code === 'KeyR' && !event.repeat) reset();
    const action = KEY_ACTION[event.code];
    if (!action || event.altKey || event.ctrlKey || event.metaKey ||
      (event.code === 'Space' && event.target.closest?.('button, a'))) return;
    event.preventDefault();
    input.set(event.code, action);
  });
  addEventListener('keyup', event => input.set(event.code, null));
  const clearButtons=bindDriveButtons(ui,'data-drive',input,()=>{},()=>!stage||!trial.complete);
  function clearInput(){input.clear();clearButtons();}
  addEventListener('blur',clearInput);
  document.addEventListener('visibilitychange',clearInput);
  if (navigator.maxTouchPoints || params.get('controls')==='touch')ui.classList.add('touch-mode');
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
  const exterior = outdoor && smoothPath(outdoor.OUTDOOR_SAMPLES);
  const interior = north && smoothPath(north.NORTH_SAMPLES);
  // Continue the camera probes across the west ramp instead of resetting the view at the seam.
  const outdoorPath = direct ? s=>s>outdoor.OUTDOOR_LENGTH ?
    interior(outdoor.upperJoin+s-outdoor.OUTDOOR_LENGTH) : exterior(s) : exterior;
  const indoorPath = direct ? s=>s<outdoor.upperJoin ?
    exterior(outdoor.OUTDOOR_LENGTH+s-outdoor.upperJoin) : interior(s) : interior;
  const priorEye = new T.Vector3();
  const priorView = new T.Quaternion();
  let followYaw;
  function updateCamera(dt, pose) {
    const { x, z, groundHeight: y, yaw, s } = pose;
    if(full&&!still){
      const speed=Math.max(0,Math.min(1,(pose.speed-2.8)/7.8));
      const fov=62+6*speed;
      if(Math.abs(fov-camera.fov)>.04){
        camera.fov+=(fov-camera.fov)*(snap?1:1-Math.exp(-4*dt));
        camera.updateProjectionMatrix();
      }
    }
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
    if (trial.complete && state.surface === 'stage-4f') {
      // Pull back onto the court for the full stage and both curtains.
      desired.set(x - 8, y + 1.08, z);
      target.set(x, y + .7, z);
    } else if (state.room) {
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
      // Aim through the kart on tight turns. Looking all the way around the
      // next corner pushes the driver to the edge of the screen.
      const bend=1-Math.cos(ahead.yaw-behind.yaw);
      const lead=1.15-Math.min(.85,bend*.75);
      target.set(x+(ahead.x-x)*lead, ahead.groundHeight+.92, z+(ahead.z-z)*lead);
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
    if(s!==undefined&&!trial.complete){
      // Balance the look-ahead with the actual eye-to-kart direction,
      // including when an obstacle shortens the camera arm.
      const dx=x-camera.position.x,dz=z-camera.position.z;
      const k=2.7/Math.max(1.1,Math.hypot(dx,dz));
      target.x=.55*target.x+.45*(x+dx*k);
      target.z=.55*target.z+.45*(z+dz*k);
    }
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
  const stops = [...ui.querySelectorAll('.cup-route span')],cue=ui.querySelector('#cup-cue');
  let lastStop=-1,lastRescue=0,rescueUntil=0;
  function updateGuide(now) {
    const surface=state.surface;
    const upperFloor=north.northSurface(surface)?.floor;
    let stop=surface==='outdoor-campus'?0:surface.startsWith('outdoor-')?1:
      surface==='stage-4f'||surface==='stage-ramp'?6:
      upperFloor==='4F'||surface==='yi-4f-ramp'?5:
      upperFloor==='3F'||surface==='jia-3f-ramp'?4:
      upperFloor==='2F'||surface==='yi-2f-ramp'||surface==='yi-1f-return'?3:2;
    if(direct&&stop>=3)stop--;
    if(stop!==lastStop){
      stops.forEach((el,i)=>{el.classList.toggle('past',i<stop);el.classList.toggle('current',i===stop);});
      lastStop=stop;
    }
    if(trial.recoveries!==lastRescue){
      lastRescue=trial.recoveries;
      rescueUntil=lastRescue?now+2100:0;
      snap=true;
    }
    let text='';
    if(trial.complete)text='🏁 四樓舞台完賽';
    else if(fleet.countdown>0)text=manual?'手動轉向 · 按油門出發':'按住油門 · 放開方向鍵循線';
    else if(now<rescueUntil)text='已回檢查點 · 繼續加油';
    else if(state.collisionPulse>0)text='碰到路邊 · 放開方向或倒車';
    else if(state.s!==undefined){
      const outside=outdoor.outdoorSurface(surface);
      const path=outside?outdoorPath:indoorPath;
      const here=path(state.s),ahead=path(state.s+Math.max(3.4,state.speed*.86));
      const angle=Math.atan2(Math.sin(ahead.yaw-here.yaw),Math.cos(ahead.yaw-here.yaw));
      const rise=ahead.groundHeight-state.groundHeight;
      if(Math.cos(state.yaw-here.yaw)<-.35)text='方向相反 · 請迴轉';
      else if(Math.abs(angle)>.36)text=angle>0?'↰ 前方左彎':'前方右彎 ↱';
      else if(rise>.32)text='▲ 上坡 · 穩住方向';
      else if(rise<-.32)text='▼ 下坡 · 提早減速';
      else if(here.groundHeight>11.8&&surface==='gym-4f')text='直行上舞台';
    }
    if(!text&&state.speed===0&&!manual)text='按住油門自動循線';
    setText(cue,text);cue.hidden=!text;
  }
  const names = ['1F・丙梯側', '丙梯側・下坡', 'B1・丙梯側', 'B1・交通安全教室', 'B1・丁梯側', '丁梯側・上坡', '1F・丁梯側'];
  const qa = params.get('qa') === '1';
  const harness = qa ? { trial, boxes, camera, car: player.car, scene, north, walls, fleet, outdoor, rivals,
    snapCamera() { snap = true; }, get manual(){return manual;}, get pilot(){return steeringAssist;},
    doorZ: DOOR.z, wheelbase: KART_CONFIG.wheelbase, advanceRace, externalStep: false } : null;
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
  let packet,receivedAt;
  if(network){
    ui.classList.add('network-cup');
    const local=trial,baseFleet=fleet;
    trial={state,gates:local.gates,get passed(){return packet?.me.progress??0;},
      get complete(){return packet?.me.ms!=null;},get recoveries(){return packet?.me.recoveries??0;},
      renderPose:()=>state};
    fleet={entries:baseFleet.entries,finishes:[],get position(){return packet?.place??1;},
      get time(){return packet?.race.elapsed??0;},get countdown(){return packet?.race.countdown??3;}};
    addEventListener('message',e=>{
      if(e.source!==parent||e.origin!==window.location.origin||e.data?.source!=='kart-controls')return;
      const {type,game,self}=e.data;
      if(type==='menu'){packet=null;return;}
      if(type!=='lan')return;
      const me=game.cars.find(c=>c.id===self);
      if(!me)return;
      if(!packet||game.tick<packet.tick){
        snap=true;
        if(player.profile.id!==me.driver){
          scene.remove(player.car);player=addKart(me.driver);setCoat=coatDetail(player.car);
        }
        for(const r of rivals)scene.remove(r.model.car);
        rivals.length=0;
        for(const c of game.cars)if(c.id!==self){
          const r={id:c.id,model:addKart(c.driver,true),pose:{...c}};
          r.trial={renderPose:()=>r.pose,get complete(){return r.pose.ms!=null||r.pose.out;}};
          rivals.push(r);
        }
        Object.assign(state,me);
      }
      packet={...game,me,place:game.cars.indexOf(me)+1};
      receivedAt=performance.now();
    });
    parent.postMessage({source:'kart-drive',type:'ready',report:{route:'climb'}},window.location.origin);
  }
  function interpolate(p,c,dt,now){
    if(!c)return;
    const lead=Math.min(.08,(now-receivedAt)/1000)*c.speed;
    const a=p.surface!==c.surface||Math.hypot(p.x-c.x,p.z-c.z)>2?1:1-Math.exp(-dt*30);
    const x=p.x+(c.x+Math.sin(c.yaw)*lead-p.x)*a,z=p.z+(c.z+Math.cos(c.yaw)*lead-p.z)*a;
    const yaw=p.yaw+Math.atan2(Math.sin(c.yaw-p.yaw),Math.cos(c.yaw-p.yaw))*a;
    Object.assign(p,c,{x,z,yaw,room:c.room,groundHeight:p.groundHeight+(c.groundHeight-p.groundHeight)*a});
  }
  function frame(now) {
    const elapsed=(now-last)/1000;
    const dt = Math.min(KART_CONFIG.maxFrameTime, elapsed);
    last = now;
    if (document.hidden){adaptive.reset();return requestAnimationFrame(frame);}
    const ratio=adaptive.sample(elapsed,renderer.getPixelRatio(),quality==='auto'&&!trial.complete);
    if(ratio!==renderer.getPixelRatio())renderer.setPixelRatio(ratio);
    setCoat(!lightScene(quality,ratio));
    if(network){
      if(packet){
        interpolate(state,packet.me,dt,now);
        for(const r of rivals)interpolate(r.pose,packet.cars.find(c=>c.id===r.id),dt,now);
      }
    }else if (!harness?.externalStep) advanceRace(dt);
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
    const onLowerFloor=playerPose.groundHeight<3.8;
    if(southGroup)southGroup.visible=onLowerFloor;
    if(northSection)northSection.group.visible=onLowerFloor;
    for(const {group,y} of classrooms)group.visible=Math.abs(playerPose.groundHeight-y)<2.35;
    if(outdoorGroup)outdoorGroup.visible=!inGym;
    indoorCuts.value = indoor.visible;
    if (exteriorGround) exteriorGround.visible = !indoor.visible;
    updateVisibility(camera.position,playerPose);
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
    setText(speed,sprint ? (racing?formatTime(sprintTime):'踩油門計時')+(best<Infinity?' · 最佳 '+formatTime(best):'') : `${Math.round(Math.abs(state.speed) * 3.6)} km/h`);
    if (fleet) {
      updateGuide(now);
      setText(rank, fleet.countdown > 0 ? `準備起跑 ${Math.ceil(fleet.countdown)}` :
        rivals.length ? `第 ${fleet.position}／${rivals.length+1} 名` : '單程試跑');
      setText(time, formatTime(fleet.entries[0].finishTime ?? fleet.time));
      const finishCount = trial.complete && rivals.length ? fleet.finishes.length : 0;
      ui.classList.toggle('cup-done',!!finishCount);
      if (finishCount !== shownFinishes) {
        shownFinishes = finishCount;
        results.hidden = !finishCount;
        results.replaceChildren(...fleet.finishes.slice(0, finishCount).map(i => {
          const row = document.createElement('li');
          const place=fleet.finishes.indexOf(i);
          row.textContent = `${['🥇','🥈','🥉','🏁'][place]} ${i ? rivals[i - 1].model.profile.nickname : '你'} · ${formatTime(fleet.entries[i].finishTime)}`;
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
