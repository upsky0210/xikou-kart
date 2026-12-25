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
  const duration=.85;
  let remaining=0;
  function reset(){remaining=0;}
  function update(s,keys,expected,dt){
    if(!expected||s.speed<3||keys.brake||keys.handbrake||s.collisionPulse>0){
      reset();return 0;
    }
    // Arm on handbrake release too, without applying yaw during a slide.
    if(s.drifting){remaining=duration;return 0;}
    if(keys.left||keys.right){
      remaining=(!!keys.left !== !!keys.right) ? duration : 0;
      return 0;
    }
    if(remaining<=0)return 0;
    remaining-=dt;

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
    if(Math.abs(angle)>.78){reset();return 0;}
    // Arrest outward motion first. A parallel kart can keep its chosen line.
    if(Math.abs(angle)<.012)return 0;
    const outward=angle*offset<0;
    const gain=outward?9:6;
    const limit=Math.min(1.35,.85+s.speed*.05);
    const fade=Math.max(0,Math.min(1,remaining/.18));
    return Math.max(-limit,Math.min(limit,angle*gain))*fade;
  }
  return {reset,update};
}
