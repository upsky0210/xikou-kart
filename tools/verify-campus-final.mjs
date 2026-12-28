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
