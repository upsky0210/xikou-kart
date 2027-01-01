import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PerfStats,summarize} from '../site/perf-stats.js';
import {PERF} from '../site/perf-config.js';
import {speedPresentation} from '../site/speed-feedback.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function original(speed=0,boost=false,covered=false){const forward=Math.max(0,speed),k=clamp(forward/11,0,1);return {fov:covered?68+6*k:60+15*k+(boost?5:0),distance:covered?3.7:5-.9*k,height:covered?2.5:2.6-.3*k,lines:clamp((forward-5)/8,0,.65)*(boost?1.25:1),pitch:65+forward*14+(boost?25:0)};}
for(let i=-200;i<=600;i++)for(const boost of [false,true])for(const covered of [false,true])assert.deepEqual(speedPresentation(i/20,boost,covered),original(i/20,boost,covered));
console.log('PASS baseline speed presentation equals original at 3204 combinations');
const p=new PerfStats();assert.equal(p.snapshot().fps,null);for(const ms of [10,20,33,34,50,51])p.add(ms,{playerSteps:2,aiSteps0:2});
assert.equal(p.snapshot().fps,6000/198);assert.equal(p.snapshot().frameMs.p50,33);assert.equal(p.snapshot().frameMs.p95,51);assert.deepEqual(p.snapshot().longFrames,{over33ms:3,over50ms:1});assert.equal(p.snapshot().channels.playerSteps.mean,2);assert.equal(p.add(NaN),false);p.reset();assert.equal(p.frames.length,0);
assert.equal(summarize([20,10]).p50,10);for(let i=0;i<PERF.maxFrames+1;i++)p.add(16);assert.equal(p.frames.length,PERF.maxFrames);assert.ok(p.limitReached);
console.log('PASS weighted FPS, nearest-rank percentiles, strict long-frame thresholds, reset and bounded capacity');
// Exercise instrumentation without changing a simulation or renderer implementation.
const listeners={},messages=[];let session={id:'one',phase:'racing',mode:'duel'},ratio=1.5;
globalThis.addEventListener=(n,fn)=>listeners[n]=fn;globalThis.parent={};globalThis.location={origin:'http://local'};globalThis.document={addEventListener(){}};globalThis.innerWidth=800;globalThis.innerHeight=600;globalThis.devicePixelRatio=2;
const sim={advance:(n)=>n},ai={simulation:{advance:n=>n}},renderer={getContext:()=>({drawingBufferWidth:1200,drawingBufferHeight:900,getExtension:()=>null}),getPixelRatio:()=>ratio,info:{render:{calls:10,triangles:100}}};
const {installScenePerf}=await import('../site/perf-scene.js');const perf=installScenePerf({renderer,simulation:sim,getOpponents:()=>[ai],getSession:()=>session,counts:{walls:2},send:(type,p)=>messages.push(p.perf),build:'test'});
const control=action=>listeners.message({source:parent,origin:location.origin,data:{source:'kart-controls',type:'perfControl',action}});
control('start');perf.begin(1000,16,true);sim.advance(2);ai.simulation.advance(3);perf.end(1000);assert.equal(messages.at(-1).measurement.frames,0);
perf.begin(2000,20,true);sim.advance(2);ai.simulation.advance(3);perf.quality(1.5,1.25,2000);perf.end(2000);let m=messages.at(-1);assert.equal(m.measurement.frames,1);assert.equal(m.measurement.channels.totalSteps.mean,5);assert.equal(m.measurement.channels.aiSteps0.mean,3);assert.equal(m.environment.gpu,'unavailable');assert.equal(m.pixelRatioChanges.length,1);
perf.begin(3000,500,false);perf.end(3000);perf.begin(4000,500,true);perf.end(4000);assert.equal(messages.at(-1).measurement.frames,1);
control('stop');perf.begin(5000,16,true);perf.end(5000);assert.equal(messages.at(-1).measurement.frames,1);assert.equal(sim.advance(9),9);
control('start');session={id:'two',phase:'racing',mode:'duel'};perf.begin(6000,16,true);perf.end(6000);assert.equal(messages.at(-1).measuring,false);assert.equal(messages.at(-1).session.id,'one');
const scene=fs.readFileSync(new URL('../site/drive-scene.js',import.meta.url),'utf8');assert.match(scene,/get\('perf'\)==='1'[\s\S]*import\('\.\/perf-scene/);assert.match(fs.readFileSync(new URL('../site/race-ui.js',import.meta.url),'utf8'),/q.get\('perf'\)==='1'/);
console.log('PASS per-car steps, discarded menu/pause boundary frames, stop/freeze, session isolation, GPU fallback and opt-in module gate');

const {cameraCandidates,qualityRatio}=await import('../site/render-budget.js');
const boxes=Array.from({length:180},(_,i)=>{
  const x=(i%15-7)*5,z=(Math.floor(i/15)-6)*5;
  return {min:{x,z},max:{x:x+2,z:z+3}};
});
const nearby=cameraCandidates(boxes);
for(let x=-40;x<=40;x+=2)for(let z=-36;z<=36;z+=2){
  const candidates=nearby({x,z},7);
  for(const box of boxes){
    const dx=Math.max(0,box.min.x-x,x-box.max.x);
    const dz=Math.max(0,box.min.z-z,z-box.max.z);
    if(dx*dx+dz*dz<=49)assert.ok(candidates.includes(box));
  }
}
assert.ok(nearby({x:0,z:0},5).length<boxes.length/2);
assert.equal(nearby({x:1,z:-1},7.01),boxes);
assert.deepEqual(['low','medium','high','auto'].map(mode=>qualityRatio(mode,2)),[.7,.9,1.5,1.25]);
assert.equal(qualityRatio('high',1),1);
console.log('PASS M3 camera grid boundaries, long-ray fallback and quality limits');

import * as T from '../site/campus/vendor/three/build/three.module.js';
import {RACERS} from '../site/racer-catalog.js';
import {buildRival} from '../site/rival-detail.js';
let maxTriangles=0;
for(const {id} of RACERS){
  const model=buildRival(T,id,true);
  model.detail(0,'low',.7);
  model.detail(60**2,'high',1.5);
  model.detail(0,'auto',.65);
  assert.equal(model.car.children.length,1);
  const mesh=model.car.children[0];
  assert.ok(mesh.visible&&mesh.isMesh);
  const g=mesh.geometry;
  assert.equal(g.getAttribute('color').count,g.getAttribute('position').count);
  assert.ok(g.getAttribute('normal').array.every(Number.isFinite));
  maxTriangles=Math.max(maxTriangles,g.index.count/3);
}
assert.ok(maxTriangles<3500);
console.log('PASS compact rival rendering, max triangles:',maxTriangles);

const {adaptiveResolution,coatDetail,lightScene}=await import('../site/render-budget.js');
const {RENDER}=await import('../site/render-config.js');
assert.equal(qualityRatio('school',2),1);
assert.ok(lightScene('school',1));
assert.ok(RENDER.minRatio>=.8);
const school=buildRival(T,'hare',true);
school.detail(0,'school',1);
assert.equal(school.car.children.length,1);
const adaptive=adaptiveResolution();
let autoRatio=1;
for(let i=0;i<300;i++)autoRatio=adaptive.sample(1/60,autoRatio,true);
assert.equal(autoRatio,1);
for(let i=0;i<300;i++)autoRatio=adaptive.sample(1/20,autoRatio,false);
assert.equal(autoRatio,1);
for(let i=0;i<300;i++)autoRatio=adaptive.sample(1/20,autoRatio,true);
assert.equal(autoRatio,RENDER.minRatio);
const head=new T.Group(),fur=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),1);
fur.name='instanced-short-fur';head.add(fur);
const toggle=coatDetail(head);
toggle(false);assert.ok(head.visible&&!fur.visible);toggle(true);assert.ok(fur.visible);
console.log('PASS adaptive resolution, fixed mode, player coat detail and quality floor');
