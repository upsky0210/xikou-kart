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
