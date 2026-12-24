// Snapshot at the player's finish: unfinished rivals are ranked by progress.
export function standings(race,state,id,opponents,models){
  const entries=[{race,state,id,player:true},...opponents.map((o,i)=>({
    race:o.race,state:o.state,id:models[i].profile.id,player:false
  }))];
  for(const row of entries){
    const r=row.race,g=r.gates[r.expected%r.gates.length];
    row.done=r.phase==='finished';
    row.progress=r.lapTimes.length*r.gates.length+r.expected;
    row.distance=Math.hypot(row.state.x-g.x,row.state.z-g.z);
  }
  entries.sort((a,b)=>a.done&&b.done?a.race.elapsed-b.race.elapsed:
    Number(b.done)-Number(a.done)||b.progress-a.progress||a.distance-b.distance);
  return entries.map(({id,player,race:r,done})=>{
    const i=Math.min(r.splits.length,race.splits.length)-1;
    return {id,player,done,gap:i<0?null:r.splits[i]-race.splits[i],gate:i<0?null:i%race.gates.length};
  });
}

export function flyover(camera,gates,left){
  const g=gates[0];
  if(left>1.6){
    const t=(4-left)/2.4;
    const angle=t*1.25-.8;
    const x=gates.reduce((sum,p)=>sum+p.x,0)/gates.length;
    const z=gates.reduce((sum,p)=>sum+p.z,0)/gates.length;
    camera.position.set(x+Math.sin(angle)*52,62-t*18,z+Math.cos(angle)*52);
    camera.lookAt(x,0,z);
  }else{
    // Sweep past the actual starting grid before switching to chase view.
    const side=3.2+left*1.1;
    camera.position.set(g.x-g.fx+g.fz*side,2.6+left,g.z-g.fz-g.fx*side);
    camera.lookAt(g.x-g.fx*5,.7,g.z-g.fz*5);
  }
  camera.fov=62;camera.updateProjectionMatrix();
}

// Use the next checkpoint interval to avoid reading a parallel lane.
export function nextBend(gates,expected,x,z){
  if(expected<1)return null;
  const g=gates[expected%gates.length],prev=gates[expected-1];
  const d=Math.hypot(g.x-x,g.z-z);
  if(d>23)return null;
  const next=gates[(expected+1)%gates.length];
  const a=Math.atan2(g.x-prev.x,g.z-prev.z),b=Math.atan2(next.x-g.x,next.z-g.z);
  const turn=Math.atan2(Math.sin(b-a),Math.cos(b-a));
  if(Math.abs(turn)<.38)return null;
  return (turn>0?'↰ 左':'↱ 右')+(Math.abs(turn)>1.1?'急彎':'彎');
}
