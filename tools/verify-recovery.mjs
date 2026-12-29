import assert from 'node:assert/strict';
globalThis.location=new URL('http://local/play.html?track=grand&laps=1');
const {groundTilt,playerDirectionInput,TrackRecovery}=await import('../site/recovery-core.js');
const {courtyardHeightAt,nearestOnCourtyard,courtyardPoseAt,COURTYARD_LENGTH}=await import('../site/courtyard-route.js');
const {step,createState,SpatialGrid}=await import('../site/drive-core.js');const {DRIVE}=await import('../site/drive-config.js');
const {makeGates,RaceSession}=await import('../site/race-core.js');const {ROUTES}=await import('../site/track-config.js');
const h=(x,z)=>nearestOnCourtyard(x,z).error<2?courtyardHeightAt(x,z):0;
for(const index of [20,28,29]){const g=makeGates(ROUTES.grand)[index];for(let dx=-3;dx<=3;dx+=.1)for(let dz=-3;dz<=3;dz+=.1){const p=groundTilt(h,g.x+dx,g.z+dz,Math.atan2(g.fx,g.fz));assert.ok(Math.abs(p.pitch)<=Math.atan(.25)&&Math.abs(p.roll)<=Math.atan(.25));}}
assert.ok(Math.abs(groundTilt((x,z)=>z*.13,0,0,0).pitch+Math.atan(.13))<1e-10);console.log('PASS gate 21/29/30 edge discontinuities cannot tip cars; real ramp tilt retained');
const monitor=new TrackRecovery();for(let i=0;i<COURTYARD_LENGTH*60/7;i++){const p=courtyardPoseAt(i*7/60);assert.equal(monitor.update({height:p.y,lastGateHeight:p.y,error:0,speed:7,dt:1/60,active:true}),false);}
monitor.reset();monitor.update({height:1.2,lastGateHeight:1.2,error:0,speed:5,dt:.1,active:true});let rescued=false;for(let i=0;i<20;i++)rescued ||=monitor.update({height:0,lastGateHeight:1.2,error:2.1,speed:5,dt:.1,active:true});assert.ok(rescued);
const stuck=new TrackRecovery();rescued=false;for(let i=0;i<25;i++)rescued ||=stuck.update({height:0,lastGateHeight:1.2,error:2.1,speed:0,dt:.1,active:true});assert.ok(rescued);
const race=new RaceSession({gates:makeGates(ROUTES.grand),laps:1}).begin();race.advance(100);race.expected=29;const time=race.elapsed;race.resetPose();assert.equal(race.expected,29);assert.equal(race.elapsed,time);assert.equal(race.resets,1);console.log('PASS raised-surface fall and stranded recovery; normal ramps never rescue; checkpoint/time preserved');
const grid=new SpatialGrid(),s=createState({x:0,z:0,yaw:0});s.speed=-3;s.steering=.5;let t=0;while(s.speed<0&&t<2){step(s,playerDirectionInput(s,{throttle:true,left:true}),1/120,grid,null,DRIVE);t+=1/120;}assert.ok(Math.abs(s.yaw)<.02,'direction change stays straight');
for(const speed of [1,5,11,-1,-3]){const a=createState({x:0,z:0,yaw:0}),b=createState({x:0,z:0,yaw:0});a.speed=b.speed=speed;const input=speed>0?{throttle:true,left:true}:{brake:true,left:true};for(let i=0;i<120;i++){step(a,playerDirectionInput(a,input),1/120,grid,null,DRIVE);step(b,input,1/120,grid,null,DRIVE);}assert.deepEqual(a,b);}
console.log('PASS reverse-to-forward recentering; steady forward/reverse physics identical');

// Pausing must preserve both timers without counting background time.
for(const fall of [true,false]){
  const recovery=new TrackRecovery();
  const tick=(extra={})=>recovery.update({height:0,lastGateHeight:1.2,error:3,speed:fall?3:0,dt:.125,active:true,...extra});
  if(fall)tick({height:1.2});
  const steps=fall?12:16;
  for(let i=0;i<steps-1;i++)assert.equal(tick(),false);
  for(let i=0;i<80;i++)assert.equal(tick({paused:true}),false);
  assert.equal(tick(),true);
  assert.equal(tick(),false);
  tick({height:1.2});tick();tick({active:false,paused:true});
  assert.equal(recovery.pending,0);assert.equal(recovery.stalled,0);
}
console.log('PASS pause freezes fall and stall timers; session exit clears both');

function cornerExit(manual,side,counter,speed){
  const car=createState({x:0,z:0,yaw:0});
  car.speed=speed;
  const drive=direction=>step(car,{manual,throttle:true,left:direction>0,right:direction<0},DRIVE.fixedStep,grid,null,DRIVE);
  for(let i=0;i<48;i++)drive(side);
  const start=car.yaw;
  let frames=0;
  while(car.steering*side>0&&frames<120){drive(counter?-side:0);frames++;}
  assert.ok(frames<120);
  return {frames,yaw:Math.abs(car.yaw-start),start};
}
for(const speed of [5,8,11])for(const side of [-1,1])for(const counter of [false,true]){
  const old=cornerExit(false,side,counter,speed),current=cornerExit(true,side,counter,speed);
  assert.equal(current.start,old.start);
  assert.ok(current.frames<old.frames && current.yaw<old.yaw);
  if(speed===11&&side===1)console.log(counter?'counter':'release',old,current);
}
console.log('PASS manual left/right release and correction with unchanged turn-in');

const {createLaneAssist}=await import('../site/lane-assist.js');
const straight={id:'test',width:2,points:[[1100,700],[1100,1060]],checkpoints:[0,1]};
const dt=DRIVE.fixedStep;
function deviation(side,enabled,angle=.12){
  const assist=createLaneAssist(straight);
  const car=createState({x:0,z:1,yaw:side*angle});
  car.speed=8;
  if(enabled)assist.update(car,{left:side>0,right:side<0},1,dt);
  for(let i=0;i<105;i++){
    const assistYaw=enabled?assist.update(car,{},1,dt):0;
    assert.ok(Math.abs(assistYaw)<=1.35);
    step(car,enabled?{manual:true,assistYaw}:{manual:true},dt,grid,null,DRIVE);
  }
  assert.equal(assist.update(car,{},1,dt),0);
  return Math.abs(car.x);
}
for(const side of [-1,1]){
  const before=deviation(side,false),after=deviation(side,true);
  assert.ok(after<before*.35);
  console.log('PASS 2m lane exit deviation (m)',before,after);
}
for(const [change,keys] of [[{speed:-3},{}],[{drifting:true},{}],[{collisionPulse:.2},{}],[{x:1.2},{}],[{yaw:Math.PI},{}],[{}, {brake:true}],[{},{handbrake:true}],[{},{right:true}],[{},{left:true}]]){
  const assist=createLaneAssist(straight),car={speed:8,x:0,z:1,yaw:.12,steering:0};
  assert.equal(assist.update(car,{},1,dt),0);
  assist.update(car,{left:true},1,dt);
  assert.equal(assist.update({...car,...change},keys,1,dt),0);
  assist.reset();
  assert.equal(assist.update(car,{},1,dt),0);
}
console.log('PASS manual priority, drift, reverse, collision, off-road and reset guards');

for(const side of [-1,1]){
  const before=deviation(side,false,.35),after=deviation(side,true,.35);
  assert.ok(after<.55 && after<before*.3);
  console.log('20 degree exit deviation (m)',before,after);
  for(const counter of [true,false]){
    const car=createState({x:0,z:1,yaw:side*.2});
    car.speed=9;car.steering=side*.4;
    const assist=createLaneAssist(straight);
    assist.update(car,{left:side>0,right:side<0},1,dt);
    const keys={manual:true,left:counter&&side<0,right:counter&&side>0};
    keys.assistYaw=assist.update(car,keys,1,dt);
    step(car,keys,dt,grid,null,DRIVE);
    assert.ok(car.steering*side<=0 && car.yaw*side<.2);
  }
}
console.log('PASS immediate correction after release and countersteering');

// An assisted kart should stay on its chosen line until it nears the edge.
for(const side of [-1,1]){
  const assist=createLaneAssist(straight);
  const car={speed:8,x:side*.85,z:1,yaw:0};
  assert.equal(assist.update(car,{},1,dt),0);
  assert.equal(assist.update(car,{left:true},1,dt),0);
  assert.ok(assist.update(car,{},1,dt)*side<0);
  assert.equal(assist.update({...car,x:side*.2},{},1,dt),0);
  assert.equal(assist.update({...car,x:side*1.2},{},1,dt),0);
}

const courtyardAssist=createLaneAssist(ROUTES.courtyard);
function sampleBend(distance,expected,keys={},change={}){
  const car={...createState(courtyardPoseAt(distance)),speed:11,...change};
  const input={manual:true,throttle:true,...keys};
  input.assistYaw=courtyardAssist.update(car,input,expected,dt);
  return {car,input};
}
const straightRun=sampleBend(10,1);
const approach=sampleBend(168,16);
const turn=sampleBend(173,17,{right:true});
const gap=sampleBend(185,18);
assert.equal(straightRun.input.assistSpeed,Infinity);
assert.ok(approach.input.assistSpeed<11 && approach.input.assistSpeed>turn.input.assistSpeed);
assert.ok(turn.input.assistSpeed<5.5 && turn.input.assistSpeed>=4);
assert.equal(turn.input.assistYaw,0);
assert.ok(gap.input.assistSpeed<=5.5);
assert.ok(sampleBend(186,18).input.assistYaw<0);
assert.ok(sampleBend(180,17).input.assistYaw>0);
step(approach.car,approach.input,dt,grid,null,DRIVE);
assert.ok(approach.car.speed<11 && approach.car.speed>=11-DRIVE.braking*dt);
for(const [keys,change] of [[{brake:true},{}],[{handbrake:true},{}],[{},{speed:-3}],[{},{drifting:true}],[{},{collisionPulse:.1}]]){
  const {input}=sampleBend(173,17,keys,change);
  assert.equal(input.assistSpeed,Infinity);
  assert.equal(input.assistYaw,0);
}
for(const id of ['field','campus','grand','courtyard']){
  const route=ROUTES[id],assist=createLaneAssist(route),gates=makeGates(route);
  for(const [i,g] of gates.entries()){
    const keys={manual:true,left:true};
    const car={x:g.x,z:g.z,yaw:Math.atan2(g.fx,g.fz),speed:9};
    assert.equal(assist.update(car,keys,i+1,dt),0);
    assert.ok(keys.assistSpeed>=4);
    if(id==='field')assert.equal(keys.assistSpeed,Infinity);
  }
}
console.log('PASS edge correction, consecutive corner preview, gradual braking and assist guards');

// Resting, scraping while moving and short contacts must not trigger a tow.
{
  const recovery=new TrackRecovery();
  const tick=(extra={})=>recovery.update({x:0,z:0,speed:.65,height:0,lastGateHeight:0,
    error:0,driving:true,contact:true,active:true,dt:.1,...extra});
  for(let i=0;i<35;i++)assert.equal(tick({driving:false}),false);
  for(let i=0;i<35;i++)assert.equal(tick({z:i*.08}),false);
  for(let i=0;i<35;i++)assert.equal(tick({contact:false}),false);
  for(let i=0;i<10;i++)assert.equal(tick(),false);
  for(let i=0;i<30;i++)assert.equal(tick({paused:true}),false);
  assert.equal(tick({active:false}),false);
  for(let i=0;i<15;i++)assert.equal(tick(),false);
  assert.equal(tick(),true);
  assert.equal(tick(),false);
  console.log('PASS sustained collision requires drive intent and no displacement; pause freezes rescue');
}

const {InputState,KEY_ACTION}=await import('../site/drive-core.js');
for(const [right,left] of [['ArrowRight','ArrowLeft'],['KeyD','KeyA'],['pointer:1','pointer:2']]){
  const keys=new InputState();
  keys.set('pedal','throttle');keys.set(right,KEY_ACTION[right]??'right');
  keys.set(left,KEY_ACTION[left]??'left');keys.set(right,'right');
  assert.deepEqual(keys.value(),{throttle:true,brake:false,handbrake:false,left:true,right:false});
  keys.set(left,null);
  assert.ok(keys.value().right&&!keys.value().left);
  keys.set(right,'left');
  assert.ok(keys.value().left&&!keys.value().right&&keys.value().throttle);
  keys.clear();assert.ok(!Object.values(keys.value()).some(Boolean));
}
for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2])for(const side of [-1,1]){
  const car=createState({x:0,z:0,yaw});
  car.speed=6;car.steering=-side*.4;
  step(car,{manual:true,left:side>0,right:side<0,throttle:true},DRIVE.fixedStep,grid,null,DRIVE);
  assert.ok((car.yaw-yaw)*side>0);
  assert.ok((car.x*Math.cos(yaw)-car.z*Math.sin(yaw))*side>0);
}
console.log('PASS latest held steering, key repeats, sliding, release and immediate turn on four headings');
// Predictive lane keeping on both sides, including the first frames after a drift.
for(const side of [1,-1]){
  for(const slide of [false,true]){
    const assist=createLaneAssist(straight);
    const car=createState({x:0,z:1,yaw:side*.52});
    car.speed=8;
    if(slide){
      car.drifting=true;car.driftSide=side;
      assert.equal(assist.update(car,{handbrake:true},1,dt),0);
    }else assist.update(car,{left:side>0,right:side<0},1,dt);
    let peak=0;
    for(let i=0;i<105;i++){
      const keys={manual:true};
      keys.assistYaw=assist.update(car,keys,1,dt);
      step(car,keys,dt,grid,null,DRIVE);
      peak=Math.max(peak,Math.abs(car.x));
    }
    assert.ok(peak<.71 && Math.abs(car.x)<.46 && Math.abs(car.yaw)<.09);
  }
  const wall=new SpatialGrid([],[{ax:side,bx:side,az:-20,bz:20,thickness:.03}]);
  for(const assisted of [false,true]){
    const car=createState({x:0,z:0,yaw:.3*side});
    car.speed=7;
    for(let i=0;i<120;i++){
      step(car,{manual:true,throttle:true,assistYaw:assisted?0:undefined},dt,wall,null,DRIVE);
      assert.ok(side*car.x<1);
    }
    assert.ok(car.collisions>0 && car.z>6);
    if(assisted)assert.ok(Math.abs(car.yaw)<.05);
    else assert.equal(car.yaw,.3*side);
  }
}
console.log('PASS 30-degree corner and drift release, glancing wall correction and manual opt-out');
