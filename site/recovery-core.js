import {RECOVERY as C,REVERSE_RECENTER as R} from './recovery-config.js';
export function groundTilt(heightAt,x,z,yaw){
 const y=heightAt(x,z),fx=Math.sin(yaw),fz=Math.cos(yaw),s=C.slopeSample;
 const slope=(dx,dz)=>{const grade=(heightAt(x+dx*s,z+dz*s)-y)/s;return C.enabled&&Math.abs(grade)>C.maxGrade?0:Math.atan(grade);};
 return {pitch:-slope(fx,fz),roll:slope(fz,-fx)};
}
export function playerDirectionInput(s,input){
 if(!R.enabled)return input;
 const reversingToForward=input.throttle&&!input.brake&&s.speed < -R.directionEpsilon;
 if(!reversingToForward)return input;
 // Recenter while braking through a direction change. No change in steady travel.
 s.steering=0;return {...input,left:false,right:false,handbrake:false};
}
export class TrackRecovery {
 constructor(route){
  // The grand tour crosses a ramp on the outdoor lap. Only interpret a
  // height discontinuity as a fall when racing the courtyard part.
  if(route?.courtyardRange){
    const [start,end]=route.courtyardRange;
    this.courtyardLeg=route.checkpoints.map((index,i)=>
      index<end&&(route.checkpoints[i+1]??route.points.length)>start);
  }
  this.reset();
 }
 reset(){this.previous=null;this.pending=0;this.stalled=0;this.blocked=0;this.anchor=null;}
 update({expected,height,lastGateHeight,error,speed,dt,active,paused=false,x,z,driving=false,contact=false}){
  if(!active||!C.enabled){this.reset();return false;}
  if(paused)return false;
  // A kart pinned against a pillar can report crawl speed even when the
  // collision solver moves it back to the very same position every step.
  if(driving&&contact&&Number.isFinite(x)&&Number.isFinite(z)){
    if(!this.anchor||Math.hypot(x-this.anchor.x,z-this.anchor.z)>C.blockedRadius){
      this.anchor={x,z};this.blocked=0;
    }
    this.blocked+=dt;
    if(this.blocked>=C.blockedSeconds){this.reset();return true;}
  }else{this.anchor=null;this.blocked=0;}
  // A blocked kart still needs rescue on either part of the route.
  if(this.courtyardLeg&&!this.courtyardLeg[expected-1]){
    this.previous=null;this.pending=0;this.stalled=0;return false;
  }
  if(this.previous!==null&&this.previous-height>C.dropHeight)this.pending=C.waitSeconds;
  this.previous=height;
  if(height>C.groundHeight){this.pending=0;this.stalled=0;return false;}
  const stuck=lastGateHeight>C.raisedHeight&&error>=C.offRouteDistance&&Math.abs(speed)<C.stalledSpeed;
  this.stalled=stuck?this.stalled+dt:0;
  if(this.pending>0){this.pending-=dt;if(this.pending<=0){this.reset();return true;}}
  if(this.stalled>=C.stalledSeconds){this.reset();return true;}
  return false;
 }
}
