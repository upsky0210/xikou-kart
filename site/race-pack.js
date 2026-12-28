// Use completed checkpoints, never distances across buildings on folded tracks.
export function paceFactor(race,player,difficulty){
  const [cruise,relief]=difficulty==='easy'?[.92,.16]:difficulty==='hard'?[1,.05]:[.96,.10];
  const shared=Math.min(race.splits.length,player.splits.length)-1;
  if(shared<0||player.phase!=='racing')return cruise;
  const lead=player.splits[shared]-race.splits[shared];
  return cruise-relief*Math.max(0,Math.min(1,(lead-1.5)/4));
}

// Soft bumpers. One impulse on contact, rearmed after separation. No kart
// can push another through a wall, past a checkpoint or pin it in a hallway.
export function createPack(){
  const touching=new Set();
  let event=null;
  function reset(){touching.clear();event=null;}
  function update(actors,time,heightAt){
    for(let i=0;i<actors.length;i++)for(let j=i+1;j<actors.length;j++){
      const one=actors[i],two=actors[j],a=one.state,b=two.state,key=i*4+j;
      const dx=b.x-a.x,dz=b.z-a.z;
      if(one.race.phase!=='racing'||two.race.phase!=='racing'||dx*dx+dz*dz>5.76||
        Math.cos(a.yaw-b.yaw)<.65||Math.abs(heightAt(a.x,a.z)-heightAt(b.x,b.z))>.5){
        touching.delete(key);continue;
      }
      const along=dx*Math.sin(a.yaw)+dz*Math.cos(a.yaw);
      const side=dx*Math.cos(a.yaw)-dz*Math.sin(a.yaw);
      if(Math.abs(along)>2.1||Math.abs(side)>1.46){touching.delete(key);continue;}
      if(touching.has(key)||Math.abs(along)>1.86||Math.abs(side)>1.2)continue;
      touching.add(key);
      if(Math.min(a.speed,b.speed)<1||a.collisionPulse>0||b.collisionPulse>0)continue;
      const rear=along>=0?a:b,front=along>=0?b:a;
      const scrape=Math.abs(side)>.62;
      if(scrape){
        a.speed*=.974;b.speed*=.974;
        const push=Math.sign(side)*.022;
        a.yaw-=push;b.yaw+=push;
      }else{
        const impact=Math.min(1.3,Math.max(0,rear.speed-front.speed)*.45);
        if(impact<.09)continue;
        rear.speed-=impact;
        front.speed+=impact*.35;
      }
      if(i===0)event={kind:scrape?'scrape':rear===a?'bump':'rear',side:Math.sign(side),until:time+.62};
    }
  }
  return {update,reset,notice:time=>event&&time<event.until?event:null};
}
