import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { createTrial } from '../site/south-b1-route.js';
import { campusDriver, createCampusFleet } from '../site/campus-fleet.js';
import * as outdoor from '../site/outdoor-route.js';
import * as upper from '../site/upper-route.js';

const source=process.argv[2] ?? new URL('./fixtures/campus-final-world.json.gz',import.meta.url);
const bytes=readFileSync(source);
const json=String(source).endsWith('.gz')?gunzipSync(bytes):bytes;
const { boxes, walls }=JSON.parse(json.toString('utf8'));
const player = createTrial(boxes, upper, walls, { outdoor, stopAtFinish: true });
const rivals = [1, 2, 3].map(spawn => ({
  trial: createTrial(boxes, upper, walls, { outdoor, spawn, stopAtFinish: true, spatial: player.spatial }),
  input: campusDriver(outdoor, upper, spawn),
}));
const fleet = createCampusFleet(player, rivals);
const pilot = campusDriver(outdoor, upper);
let prior;
function summary() {
  return fleet.entries.map(({ trial, finishTime }) => {
    const { x, z, s, groundHeight, speed, surface, collisions } = trial.state;
    return { x, z, s, groundHeight, speed, surface, collisions, passed: trial.passed, finishTime };
  });
}
for (let i = 0; i < 21000 && fleet.finishes.length < 4; i++) {
  fleet.advance(1 / 40, pilot);
  if (i % 1200 !== 1199) continue;
  const latest = summary();
  console.log(Math.round(fleet.time), latest.map(r => [r.surface, r.passed, Math.round(r.s ?? r.x), r.collisions]));
  if (prior && latest.every((p, j) => Math.hypot(p.x - prior[j].x, p.z - prior[j].z) < .15 && p.passed === prior[j].passed)) break;
  prior = latest;
}
console.log(JSON.stringify({ order: fleet.finishes, racers: summary() }, null, 2));
assert.equal(fleet.finishes.length, 4);
assert.ok(fleet.entries.every(({ trial }) => trial.complete && trial.state.surface === 'stage-4f'));
for (let i = 0; i < 40; i++) fleet.advance(1 / 40, { throttle: true });
assert.ok(fleet.entries.every(({ trial }) => trial.state.speed === 0 && trial.state.collisions === 0));

// A manual directional input must not be overwritten by the edge follower.
for(const surface of ['outdoor-campus','outdoor-courtyard']){
  const point=outdoor.OUTDOOR_SAMPLES.find(p=>p.surface===surface&&p.s>8&&
    Math.abs(p.yaw-outdoor.outdoorPose(p.s+1).yaw)<.001);
  for(const side of [-1,1]){
    const t=createTrial([],upper,[],{outdoor,stopAtFinish:true});
    const offset=side*(point.half-.21),yaw=point.yaw+side*.12;
    Object.assign(t.state,point,{x:point.x+Math.cos(point.yaw)*offset,
      z:point.z-Math.sin(point.yaw)*offset,yaw,speed:5,steering:-side*.3});
    t.advance(1/120,{manual:true,throttle:true,left:side>0,right:side<0});
    assert.ok((t.state.yaw-yaw)*side>0,surface+' manual steering priority');
  }
}
console.log('PASS stage cup manual steering at both outdoor and courtyard edges');
