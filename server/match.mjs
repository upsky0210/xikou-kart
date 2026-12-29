import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {ROUTES} from '../site/track-config.js';
import {RaceSession,makeGates} from '../site/race-core.js';
import {createState,resetState,step,SpatialGrid,contacts} from '../site/drive-core.js';
import {ElevationGrid,COURTYARD_DRIVE} from '../site/courtyard-world.js';
import {courtyardHeightAt,nearestOnCourtyard} from '../site/courtyard-route.js';
import {DRIVE} from '../site/drive-config.js';
import {createPack} from '../site/race-pack.js';
import {createLaneAssist} from '../site/lane-assist.js';
import {playerDirectionInput,TrackRecovery} from '../site/recovery-core.js';
import {driverConfig} from '../site/garage-core.js';
import {padsFor} from '../site/effects-config.js';
import {ItemRace} from '../site/item-core.js';
import {itemBlocker} from '../site/item-geometry.js';
import {makeSupplyBoxes} from '../site/supply-boxes.js';
import {DirectionMonitor,RocketStart} from '../site/race-features.js';
import {ROCKET} from '../site/race-features-config.js';

const worlds=new Map();
function world(track){
  if(worlds.has(track))return worlds.get(track);
  const route=ROUTES[track],gates=makeGates(route);
  const elevated=['grand','courtyard'].includes(track);
  const heightAt=track==='grand'?(x,z)=>nearestOnCourtyard(x,z).error<2?courtyardHeightAt(x,z):0:elevated?courtyardHeightAt:()=>0;
  const bytes=readFileSync(new URL(elevated?'../tools/fixtures/'+track+'-collisions.json':'./'+track+'.json.gz',import.meta.url));
  const {obstacles,walls,bounds}=JSON.parse(elevated?bytes:gunzipSync(bytes));
  const grid=elevated?new ElevationGrid(obstacles,walls,heightAt):new SpatialGrid(obstacles,walls);
  const cfg=elevated?COURTYARD_DRIVE:DRIVE;
  const boxes=makeSupplyBoxes(route,gates,{heightAt,isClear:(x,z,yaw)=>!contacts(createState({x,z,yaw}),grid,cfg).length});
  const data={route,gates,heightAt,grid,cfg,bounds,elevated,boxes,clearLine:itemBlocker(obstacles,walls)};
  worlds.set(track,data);return data;
}
export class Match{
  constructor(players,{track,laps,items},round){
    this.map=world(track);this.pack=createPack();this.ticks=0;
    const {route,gates,cfg,heightAt,boxes,clearLine}=this.map,g=gates[0];
    this.cars=players.map((p,i)=>{
      const side=i%2?.86:-.86,back=3+Math.floor(i/2)*2.6;
      const state=createState({x:g.x-g.fx*back+g.fz*side,z:g.z-g.fz*back-g.fx*side,yaw:Math.atan2(g.fx,g.fz)});
      p.input={};p.reset=p.use=false;
      return {id:p.id,p,state,cfg:{...driverConfig(cfg,p.driver),pads:padsFor(track)},
        race:new RaceSession({laps,gates,name:p.name,id:round+'-'+p.id}).begin(),
        assist:createLaneAssist(route),monitor:new DirectionMonitor(),rocket:new RocketStart(),recovery:new TrackRecovery(route)};
    });
    if(items)this.items=new ItemRace({actors:this.cars,count:items,boxes,heightAt,clearLine,seed:Date.now()});
  }
  reset(a){
    resetState(a.state,a.race.resetPose());a.p.input={};
    a.assist.reset();a.monitor.reset();a.recovery.reset();
  }
  tick(){
    const {heightAt,grid,bounds,elevated,gates}=this.map;
    const dt=1/60;
    this.ticks++;
    for(const a of this.cars){
      const {race,state:s,p,cfg}=a;
      if(p.out||race.phase==='finished')continue;
      const span=race.advance(dt);
      const outcome=a.rocket.update(!!p.input.throttle,race.phase==='countdown'?-race.countdown:race.elapsed);
      if(outcome!=='pending'&&!s.rocketOutcome){
        s.rocketOutcome=outcome;s.rocketRemaining=outcome==='boost'?ROCKET.boostSeconds:outcome==='burn'?ROCKET.burnSeconds:0;
      }
      if(span.driveSeconds<1e-8){p.use=p.reset=false;continue;}
      if(p.reset){this.reset(a);p.reset=false;}
      if(p.use){this.items?.use(a.id);p.use=false;}
      for(let k=0;k<2;k++){
        const keys=playerDirectionInput(s,{manual:true,...p.input});
        if(p.level!=='expert')keys.assistYaw=a.assist.update(s,keys,race.expected,dt/2,p.level);
        const prev={x:s.x,z:s.z};
        step(s,keys,dt/2,grid,bounds,cfg);
        if(race.observeMove(prev,s,span.fromTime+k*dt/2,span.fromTime+(k+1)*dt/2)){s.speed=0;break;}
      }
      if(race.phase==='racing'){
        const last=gates[Math.max(0,race.expected-1)];
        if(a.recovery.update({active:true,expected:race.expected,height:heightAt(s.x,s.z),
          lastGateHeight:heightAt(last.x,last.z),error:elevated?nearestOnCourtyard(s.x,s.z).error:0,
          x:s.x,z:s.z,contact:s.collisionPulse>0,driving:!p.input.handbrake&&!!p.input.throttle!==!!p.input.brake,
          speed:s.speed,dt}))this.reset(a);
      }
      a.monitor.update(s,race,dt);
    }
    this.pack.update(this.cars,this.ticks*dt,heightAt);
    if(this.ticks>180)this.items?.update(dt);
  }
  order(){
    const progress=a=>a.race.splits.length;
    const gap=a=>{const g=a.race.gates[a.race.expected%a.race.gates.length];return Math.hypot(a.state.x-g.x,a.state.z-g.z);};
    const finished=a=>a.race.phase==='finished';
    return [...this.cars].sort((a,b)=>{
      if(finished(a)&&finished(b))return a.race.elapsed-b.race.elapsed;
      return Number(finished(b))-Number(finished(a))||Number(a.p.out)-Number(b.p.out)||
        progress(b)-progress(a)||gap(a)-gap(b);
    });
  }
  view(id){
    const me=this.cars.find(a=>a.id===id),e=this.items;
    const cars=this.order().map(({id,p,state,race})=>({id,number:p.number,driver:p.driver,name:p.name,out:p.out,
      x:state.x,z:state.z,yaw:state.yaw,speed:state.speed,shield:state.itemEffects?.shield,
      progress:race.splits.length,ms:race.phase==='finished'?Math.round(race.elapsed*1000):null}));
    return {tick:this.ticks,cars,race:me.race.snapshot(),state:me.state,direction:me.monitor.snapshot(),
      items:e?.snapshot(id),world:e&&{time:e.time,projectiles:e.projectiles,traps:e.traps,waves:e.waves,events:e.events.slice(-8)}};
  }
}
