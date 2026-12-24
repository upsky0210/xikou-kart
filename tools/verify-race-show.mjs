import assert from 'node:assert/strict';
import {standings,nextBend} from '../site/race-show.js';
globalThis.location=new URL('http://localhost/play.html?track=field&laps=1');
const {RaceSession}=await import('../site/race-core.js');
const gates=[0,10].map((z,id)=>({id,x:0,z,fx:0,fz:1,halfWidth:3}));
function start(){
  const race=new RaceSession({gates,laps:1}).begin();
  race.advance(3);
  return race;
}
function cross(r,z,t){
  r.advance(t+1-r.elapsed);
  r.observeMove({x:0,z:z-1},{x:0,z:z+1},t-1,t+1);
}
const player=start(),other=start(),state={x:0,z:2};
const order=()=>standings(player,state,'cat',[{race:other,state}],[{profile:{id:'dog'}}]);
assert.equal(order()[1].gap,null);
cross(player,0,2);
cross(other,0,3);
cross(other,10,6);
assert.equal(order()[0].id,'dog');
assert.equal(order()[0].gap,1);
cross(player,10,7);
assert.equal(order().find(v=>!v.player).gap,-1);
cross(player,0,12);
assert.equal(order()[0].id,'cat');
cross(other,0,11);
assert.deepEqual(order().map(v=>v.id),['dog','cat']);
assert.deepEqual(player.splits,[2,7,12]);
const retry=start();
cross(retry,0,2);
cross(retry,0,5);
assert.deepEqual(retry.splits,[5]);
assert.equal(nextBend([...gates,{x:-10,z:10}],1,0,5),'↱ 右急彎');
assert.equal(nextBend(gates,1,0,-40),null);
console.log('PASS race-show');
