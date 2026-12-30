import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createTrial} from '../site/south-b1-route.js';
import {climbCourse} from '../site/outdoor-route.js';
import * as upper from '../site/upper-route.js';
import {campusDriver} from '../site/campus-fleet.js';
import {playerDirectionInput} from '../site/recovery-core.js';

const outdoor=climbCourse(upper);
let geometry,spatial;
export class ClimbMatch{
  constructor(players){
    geometry??=JSON.parse(gunzipSync(readFileSync(new URL('../tools/fixtures/climb-world.json.gz',import.meta.url))));
    this.ticks=0;
    this.cars=players.map((p,spawn)=>{
      const trial=createTrial(geometry.boxes,upper,geometry.walls,{outdoor,spawn,stopAtFinish:true,spatial,manual:p.level==='expert'});
      spatial=trial.spatial;p.input={};p.reset=p.use=false;
      return {p,id:p.id,trial,state:trial.state,pilot:campusDriver(outdoor,upper),
        race:{phase:'countdown',elapsed:0,splits:[]}};
    });
  }
  tick(){
    if(++this.ticks<=180)return;
    for(const {p,trial,pilot,race} of this.cars){
      if(p.out||trial.complete)continue;
      race.phase='racing';race.elapsed=(this.ticks-180)/60;
      if(p.reset){trial.reset();p.reset=false;}
      const k=p.input;
      const assist=p.level!=='expert'&&k.throttle&&!k.left&&!k.right&&!k.handbrake&&!k.brake;
      trial.advance(1/60,assist?pilot:s=>playerDirectionInput(s,{...k,manual:true}));
      if(trial.passed>race.splits.length)race.splits.push(race.elapsed);
      if(trial.complete){race.phase='finished';trial.state.speed=0;}
    }
  }
  order(){
    return this.cars.slice().sort((a,b)=>Number(b.trial.complete)-Number(a.trial.complete)||
      (a.trial.complete?a.race.elapsed-b.race.elapsed:Number(a.p.out)-Number(b.p.out)||
        b.trial.passed-a.trial.passed||b.trial.distanceSinceGate-a.trial.distanceSinceGate));
  }
  view(id){
    const cars=this.order().map(({p,state:s,trial,race})=>({
      id:p.id,name:p.name,number:p.number,driver:p.driver,out:p.out,progress:trial.passed,
      x:s.x,z:s.z,yaw:s.yaw,groundHeight:s.groundHeight,s:s.s,surface:s.surface,room:s.room,
      steering:s.steering,speed:s.speed,collisionPulse:s.collisionPulse,recoveries:trial.recoveries,
      ms:trial.complete?Math.round(race.elapsed*1000):null
    }));
    const {race}=this.cars.find(a=>a.id===id);
    return {tick:this.ticks,cars,race:{phase:race.phase,elapsed:race.elapsed,countdown:Math.max(0,3-this.ticks/60)}};
  }
}
