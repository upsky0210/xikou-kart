import {world,roadWidthAt} from './track-config.js?build=assist1';

const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));

// Measure bends in metres, not point counts. Track spacing varies across routes.
// Cache one braking envelope per segment instead of scanning ahead every tick.
function prepareBends(segments){
  const n=segments.length;
  function heading(i,distance){
    const dir=Math.sign(distance);
    let left=Math.abs(distance)-segments[i].length/2;
    for(let count=0;left>0&&count<n;count++){
      i=(i+dir+n)%n;
      left-=segments[i].length;
    }
    return segments[i].yaw;
  }
  for(let i=0;i<n;i++){
    const a=segments[i];
    const bend=Math.abs(wrap(heading(i,1.5)-heading(i,-1.5)));
    a.bend=bend;
    a.limit=bend>.49?clamp(4.6/bend,4.35,9.3):Infinity;
    a.lead=wrap(heading(i,1.25)-a.yaw);
  }
  for(let i=0;i<n;i++){
    const a=segments[i];
    let distance=0;
    for(let j=0;j<n&&distance<16;j++){
      const ahead=segments[(i+j)%n];
      // v² = target² + 2ad. Leave some braking capacity for boosted karts.
      if(ahead.limit<Infinity){
        a.speed=Math.min(a.speed,Math.sqrt(ahead.limit**2+2*7*distance));
      }
      // Smooth the short straight between consecutive sharp bends. Only
      // restrict a gap when a sharp bend is present on BOTH sides.
      if(ahead.limit<=5&&distance<8){
        for(let k=1;k<n&&distance<8;k++){
          const behind=segments[(i-k+n)%n];
          distance+=behind.length;
          if(behind.limit<=5&&distance<=8){
            a.speed=Math.min(a.speed,5);
            break;
          }
        }
        break;
      }
      distance+=ahead.length;
    }
  }
}

// A short heading correction after release, limited to the current gate interval.
// Do not follow a different branch of the course at a crossing.
export function createLaneAssist(route){
  const points=route.points.map(world);
  let metres=0;
  const segments=points.slice(0,-1).map(([x,z],i)=>{
    const [nx,nz]=points[i+1],dx=nx-x,dz=nz-z;
    const length=Math.hypot(dx,dz);
    const start=metres;metres+=length;
    return {x,z,start,dx:dx/(length||1),dz:dz/(length||1),length,speed:Infinity,lead:0,yaw:Math.atan2(dx,dz),
      halfWidth:roadWidthAt(route,route.points[i])/2};
  });
  if(route.closed)prepareBends(segments);
  // Restrict projection to this gate span, including at route crossings.
  function locate(s,expected){
    if(!expected)return {along:0,road:segments[0],best:0,offset:0};
    const start=route.checkpoints[expected-1],end=route.checkpoints[expected]??segments.length;
    let best=Infinity,offset=0,road,along=0;
    for(let i=start;i<end;i++){
      const a=segments[i];
      if(!a.length)continue;
      const x=s.x-a.x,z=s.z-a.z;
      const t=Math.max(0,Math.min(a.length,x*a.dx+z*a.dz));
      const d=(x-t*a.dx)**2+(z-t*a.dz)**2;
      if(d<best){best=d;road=a;along=a.start+t;offset=x*a.dz-z*a.dx;}
    }
    return {best,offset,road,along};
  }
  const duration=.85;
  let remaining=0;
  function reset(){remaining=0;}
  function update(s,keys,expected,dt,level='standard'){
    const rookie=level==='rookie';
    // raceInput passes a manual input sample; never carry an old speed cap.
    keys.assistSpeed=Infinity;
    if(!expected||s.speed<3||keys.brake||keys.handbrake||s.collisionPulse>0){
      reset();return 0;
    }
    // Arm on handbrake release too, without applying yaw during a slide.
    if(s.drifting){remaining=rookie?1.15:duration;return 0;}
    const {best,offset,road}=locate(s,expected);
    if(!road||best>road.halfWidth**2){reset();return 0;}
    const angle=wrap(road.yaw-s.yaw);
    if(Math.abs(angle)>(rookie?1.13:.98)){reset();return 0;}
    keys.assistSpeed=rookie?Math.max(3.9,road.speed*.89):road.speed;
    if(keys.left||keys.right){
      remaining=(!!keys.left !== !!keys.right) ? (rookie?1.15:duration) : 0;
      return 0;
    }
    if(remaining<=0)return 0;
    remaining-=dt;
    // Bias toward the lane only near its edge. Look slightly into the next
    // bend so the old tangent does not fight an upcoming change of direction.
    // Anticipate the lateral travel during unwinding. If the kart is already
    // pointed back into the lane, let the driver complete that correction.
    const outward=-Math.sin(angle);
    const projected=offset+outward*Math.min(2.4,s.speed*(rookie?.25:.19));
    const risk=offset*outward>=0?projected:offset;
    const edge=clamp((Math.abs(risk)/road.halfWidth-(rookie?.24:.40))/.54,0,1);
    const target=angle+clamp(road.lead*.55,-.2,.2)-Math.sign(risk)*edge*(rookie?.42:.32);
    if(edge>.55&&Math.abs(angle)>.22&&offset*outward>=0){
      keys.assistSpeed=Math.min(keys.assistSpeed,Math.max(4.2,8-5*Math.abs(angle)));
    }
    if(Math.abs(target)<.012)return 0;
    const gain=target*offset<0?11:8;
    const limit=rookie?1.95:1.35;
    const fade=clamp(remaining/.18,0,1);
    return clamp(target*gain,-limit,limit)*fade;
  }
  return {reset,update,locate,segments,metres};
}
