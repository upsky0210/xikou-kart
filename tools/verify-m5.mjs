import assert from 'node:assert/strict';
import {createPack,paceFactor} from '../site/race-pack.js';
import {guidance} from '../site/racing-line.js';
import {chaseLabel} from '../site/race-show-ui.js';

const clock=(...splits)=>({phase:'racing',splits});
const leader=clock(10,18);
assert.equal(paceFactor(leader,clock(8),'normal'),.96);
assert.equal(paceFactor(leader,clock(16),'normal'),.86);
assert.equal(paceFactor(leader,clock(16),'easy'),.76);
assert.equal(paceFactor(leader,clock(16),'hard'),.95);
assert.equal(paceFactor(leader,clock(10,19),'normal'),.96);

const kart=(x,z,speed)=>({state:{x,z,speed,yaw:0},race:clock()});
const player=kart(0,0,11),front=kart(0,1.7,8),pack=createPack();
const touch=(time,height=()=>0)=>pack.update([player,front],time,height);
touch(0);
assert.equal(pack.notice(0).kind,'bump');
assert.ok(player.state.speed<11&&front.state.speed>8);
const reduced=player.state.speed;
touch(.1);
assert.equal(player.state.speed,reduced);
assert.equal(pack.notice(1),null);
front.state.z=3;touch(2);
front.state.x=1;front.state.z=0;
touch(3,x=>x*2);
assert.equal(pack.notice(3),null);
touch(4);
assert.equal(pack.notice(4).kind,'scrape');
assert.ok(player.state.yaw<0&&front.state.yaw>0);
assert.deepEqual([player.state.x,player.state.z],[0,0]);
pack.reset();
assert.equal(pack.notice(4),null);
front.race.phase='finished';touch(5);
assert.equal(pack.notice(5),null);

const road={speed:Infinity,bend:0,limit:Infinity};
assert.equal(guidance(road,11),0);
assert.equal(guidance({...road,bend:.24},11),1);
assert.equal(guidance({...road,speed:8},11),2);
const final={final:true,metres:70};
assert.equal(chaseLabel({...final,final:false},null),'');
assert.equal(chaseLabel(final,[{player:true}]),'守住第一名');
assert.match(chaseLabel(final,[{id:'cat'},{player:true}]),/爭第 1 名/);
assert.equal(chaseLabel({...final,metres:10},null),'終點衝刺 · 10 公尺');
console.log('PASS M5 pace, contacts, guidance and finish chase');
const {createLaneAssist}=await import('../site/lane-assist.js');
const straight={id:'test',width:2,points:[[1100,700],[1100,1060]],checkpoints:[0,1]};
function correction(level){
  const assist=createLaneAssist(straight),car={x:0,z:1,yaw:.3,speed:8};
  const step=keys=>assist.update(car,keys,1,1/120,level);
  assert.equal(step({left:true}),0);
  const yaw=step({});
  assert.equal(step({brake:true}),0);
  assert.equal(step({}),0);
  return yaw;
}
assert.ok(correction('rookie')<correction('standard'));
console.log('PASS M5 rookie steering and brake override');
