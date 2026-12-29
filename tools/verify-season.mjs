import assert from 'node:assert/strict';
import {ItemRace} from '../site/item-core.js';
import {RACERS} from '../site/racer-catalog.js';
import {DRIVE} from '../site/drive-config.js';
import {talents,driverConfig,readCollection,equip,reward,badges} from '../site/garage-core.js';

function duel(visible=true){
  const actors=[0,9].map((z,i)=>({id:i?'player':'rival',state:{x:0,z,yaw:0,speed:8,distance:z},cfg:DRIVE}));
  return new ItemRace({actors,clearLine:()=>visible});
}
function advance(e,seconds){
  for(let i=0;i<Math.round(seconds*100);i++)e.update(.01);
}
for(const item of ['chalk','plane']){
  const match=duel();
  match.give('rival',item);match.use('rival');
  assert.equal(match.snapshot('player').threat,item);
  match.give('player','ruler');match.use('player');
  advance(match,.65);
  assert.equal(match.actor('player').stats.blocks,1);
  assert.equal(match.actor('player').stats.hits,1);
  assert.equal(match.actor('rival').stats.received,1);
  assert.equal(match.events.filter(e=>e.type==='counter').length,1);
}
for(const [delay,visible] of [[1,true],[0,false]]){
  const match=duel(visible);
  match.give('player','ruler');match.use('player');advance(match,delay);
  match.hit('rival','player','chalk');
  assert.equal(match.actor('player').stats.blocks,1);
  assert.equal(match.actor('rival').stats.received,0);
}
{
  const match=duel();
  for(const a of match.actors)a.race={phase:'racing',expected:0,gates:[{x:0,z:11}],lapTimes:[]};
  match.actors[0].state.distance=500;
  assert.equal(match.rank(match.actor('player')),1);
  match.give('player','glue');match.use('player');
  assert.equal(match.snapshot('rival').threat,'glue');
  match.clearLine=()=>false;
  assert.equal(match.snapshot('rival').threat,null);
}
const s=readCollection('bad-json');
assert.equal(equip(s,'paint',3),false);
assert.equal(reward(s,'cat','field',1,3),20);
assert.equal(equip(s,'paint',3),true);
assert.equal(equip(s,'paint',3),true);
assert.equal(s.coins,5);
assert.deepEqual(readCollection(JSON.stringify(s)),s);
assert.equal(readCollection('{"paint":3}').paint,0);
for(const [i,{id}] of RACERS.entries()){
  const tuned=driverConfig({...DRIVE,atState:()=>DRIVE},id);
  const [,key,multiplier]=talents[id];
  assert.equal(tuned[key],DRIVE[key]*multiplier);
  assert.equal(tuned.maxSpeed,DRIVE.maxSpeed);
  assert.ok(!tuned.atState);
  reward(s,id,['field','campus','grand','courtyard'][i%4],2);
}
assert.ok(equip(s,'style',1)&&equip(s,'style',2));
assert.ok(badges.every(([,test])=>test(s)));
console.log('PASS season: warning, shield timing, rank, driver tuning, garage, all achievements');

import * as T from '../site/campus/vendor/three/build/three.module.js';
import {ROUTES} from '../site/track-config.js';
import {festival} from '../site/campus-festival.js';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
const hooks=registerHooks({resolve(id,context,next){
  if(id==='three'||id.startsWith('three/addons/')){
    const path=id==='three'?'build/three.module.js':id.replace('three/addons/','examples/jsm/');
    return {url:new URL('../site/campus/vendor/three/'+path,import.meta.url).href,shortCircuit:true};
  }
  return next(id,context);
}});
const saved={document:globalThis.document,matchMedia:globalThis.matchMedia,location:globalThis.location};
globalThis.location={search:'?style=block'};
globalThis.matchMedia=()=>({matches:false});
const context=new Proxy({},{get:(o,k)=>o[k]??(()=>{})});
globalThis.document={createElement:()=>({getContext:()=>context})};
try{
  const {makeBlockPerson}=await import('../site/campus/js/blocks.js');
  for(const id of ['courtyard','grand']){
    const {obstacles,walls}=JSON.parse(readFileSync(new URL('./fixtures/'+id+'-collisions.json',import.meta.url)));
    const scene=new T.Scene(),flags=new T.Group();
    const update=festival(T,scene,ROUTES[id],Object.freeze(obstacles),Object.freeze(walls),flags,makeBlockPerson);
    const crowd=scene.getObjectByName('arms');
    assert.ok(crowd.count>10);
    const stands=scene.getObjectByName('溪口學生加油團');
    assert.equal(stands.children.length,6);
    for(const name of ['uniform-boy','uniform-girl']){
      const body=stands.getObjectByName(name);
      assert.ok(body.isInstancedMesh&&body.count>10&&body.material.map.isCanvasTexture);
      assert.ok(body.geometry.attributes.uv.array.every(v=>v>=0&&v<=1));
    }
    const arm=crowd.instanceMatrix.array.slice();
    update(.1,{x:0,z:35},'noon',false,false);
    assert.notDeepEqual(crowd.instanceMatrix.array,arm);
    const rain=scene.children[0].children.find(o=>o.isLineSegments);
    for(const [sky,roof,visible] of [['noon',false,false],['rain',false,true],['rain',true,false],['night',false,false]]){
      update(.07,{x:5,z:-8},sky,roof,false);
      assert.equal(rain.visible,visible);
    }
    assert.ok(rain.geometry.getAttribute('position').array.every(Number.isFinite));
  }
}finally{hooks.deregister();Object.assign(globalThis,saved);}
console.log('PASS season: spectators, weather, sheltered corridors');
