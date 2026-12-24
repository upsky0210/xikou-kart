import {world,roadWidthAt} from './track-config.js?build=assist1';

// A short heading correction after release, limited to the current gate interval.
// Do not follow a different branch of the course at a crossing.
export function createLaneAssist(route){
  const points=route.points.map(world);
  const segments=points.map(([x,z],i)=>{
    const [nx,nz]=points[(i+1)%points.length],dx=nx-x,dz=nz-z;
    const length=Math.hypot(dx,dz);
    return {x,z,dx:dx/length,dz:dz/length,length,yaw:Math.atan2(dx,dz),
      halfWidth:roadWidthAt(route,route.points[i])/2};
  });
  let remaining=0;
  function reset(){remaining=0;}
  function update(s,keys,expected,dt){
    if(!expected||s.speed<3||keys.brake||keys.handbrake||s.drifting||s.collisionPulse>0){
      reset();return 0;
    }
    if(keys.left||keys.right){
      remaining=(!!keys.left !== !!keys.right) ? .55 : 0;
      return 0;
    }
    if(remaining<=0)return 0;
    remaining-=dt;
    if(Math.abs(s.steering)>.01)return 0;
    const start=route.checkpoints[expected-1],end=route.checkpoints[expected]??segments.length;
    let best=Infinity,offset=0,road;
    for(let i=start;i<end;i++){
      const a=segments[i];
      if(!a.length)continue;
      const x=s.x-a.x,z=s.z-a.z;
      const t=Math.max(0,Math.min(a.length,x*a.dx+z*a.dz));
      const d=(x-t*a.dx)**2+(z-t*a.dz)**2;
      if(d<best){best=d;road=a;offset=x*a.dz-z*a.dx;}
    }
    if(!road||best>road.halfWidth**2){reset();return 0;}
    const delta=road.yaw-s.yaw;
    const angle=Math.atan2(Math.sin(delta),Math.cos(delta));
    if(Math.abs(angle)>.45){reset();return 0;}
    // Avoid pulling a parallel kart off a chosen line. Ease out at the end.
    const error=angle-Math.max(-.06,Math.min(.06,offset*.09));
    if(Math.abs(error)<.012||Math.abs(angle)<.018)return 0;
    return Math.max(-.24,Math.min(.24,error*3.6))*Math.min(1,Math.max(0,remaining)/.15);
  }
  return {reset,update};
}
