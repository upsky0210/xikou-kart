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
 constructor(){this.reset();}
 reset(){this.previous=null;this.pending=0;this.stalled=0;}
 update({height,lastGateHeight,error,speed,dt,active,paused=false}){
  if(!active||!C.enabled){this.reset();return false;}
  if(paused)return false;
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
