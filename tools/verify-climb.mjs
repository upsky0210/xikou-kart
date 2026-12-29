import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {createTrial} from '../site/south-b1-route.js';
import {campusDriver} from '../site/campus-fleet.js';
import {climbCourse} from '../site/outdoor-route.js';
import * as upper from '../site/upper-route.js';

const source=new URL('./fixtures/climb-world.json.gz',import.meta.url);
const {boxes,walls}=JSON.parse(gunzipSync(readFileSync(source)));
const outdoor=climbCourse(upper);
const trial=createTrial(boxes,upper,walls,{outdoor,stopAtFinish:true});
const s=trial.state;
assert.equal(trial.gates.length,23);
assert.equal(outdoor.OUTDOOR_GATES.length,14);

// Approach from either side, with no jump to the lower roadway.
for(const direction of [1,-1]){
  trial.restart();
  const pose=direction>0?outdoor.outdoorPose(outdoor.OUTDOOR_LENGTH-.1):upper.northPose(outdoor.upperJoin+.1);
  Object.assign(s,pose,{speed:direction*2});
  for(let i=0;i<5;i++)trial.advance(.025,direction>0?{throttle:true}:{brake:true});
  assert.equal(s.surface,direction>0?'yi-2f-ramp':'outdoor-entry');
  assert.ok(Math.abs(s.groundHeight-pose.groundHeight)<.05);
  assert.equal(s.collisions,0);
  assert.equal(trial.passed,0);
}
console.log('PASS forward and reverse across the 1F ramp seam');

// Verify all starting positions and a recovery at every floor.
for(const spawn of [0,1,2,3]){
  const test=createTrial(boxes,upper,walls,{outdoor,spawn,stopAtFinish:true,spatial:trial.spatial});
  const drive=campusDriver(outdoor,upper,spawn);
  const floors=new Set();
  let last=0;
  for(let i=0;i<10000&&!test.complete;i++){
    test.advance(.025,drive);
    floors.add(test.state.surface);
    assert.equal(test.state.collisions,0);
    assert.ok([last,last+1].includes(test.passed));
    if(test.passed!==last){
      last=test.passed;
      if(!spawn&&[6,14,16,19,21].includes(last)){
        test.reset();
        assert.equal(test.passed,last);
        assert.equal(test.state.speed,0);
      }
    }
  }
  assert.equal(test.recoveries,0);
  assert.equal(last,23);
  assert.equal(test.state.surface,'stage-4f');
  for(const section of ['outdoor-campus','outdoor-courtyard','yi-2f-ramp','jia-3f-ramp','yi-4f-ramp','gym-4f']){
    assert.ok(floors.has(section),section);
  }
  assert.ok(![...floors].some(id=>id.includes('b1')));
}
console.log('PASS all four starting slots, ramp checkpoints, recovery and 23-gate finish');
