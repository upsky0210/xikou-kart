// A single instanced mesh draws only the next stretch, indexed by the
// player's gate sequence so crossing roads never advertise the wrong exit.
export function guidance(segment,speed){
  if(segment.speed<speed-.45||segment.limit<5.5)return 2;
  if(segment.bend>.15||segment.speed<11.5)return 1;
  return 0;
}

export function racingLine(T,scene,course,heightAt){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    0,0,.57, -.54,0,-.09, -.54,0,-.46, 0,0,.16, .54,0,-.46, .54,0,-.09
  ],3));
  geometry.setIndex([0,1,2,0,2,3,0,3,4,0,4,5]);
  const colors=['#39ff99','#ffda37','#ff503d'].map(c=>new T.Color(c));
  const mesh=new T.InstancedMesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}),18);
  mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
  const {segments,metres}=course,markers=[],dummy=new T.Object3D();
  const count=Math.ceil(metres/1.85),spacing=metres/count;
  let index=0;
  for(let i=0;i<count;i++){
    const at=i*spacing;
    while(index+1<segments.length&&segments[index+1].start<=at)index++;
    const road=segments[index],d=at-road.start;
    const x=road.x+road.dx*d,z=road.z+road.dz*d;
    const h=heightAt(x,z),rise=heightAt(x+.3*road.dx,z+.3*road.dz)-h;
    dummy.position.set(x,h+.20,z);
    dummy.rotation.set(Math.abs(rise)<.12?-Math.atan(rise/.3):0,road.yaw,0,'YXZ');
    dummy.updateMatrix();
    markers.push({road,matrix:dummy.matrix.clone()});
  }
  return function update(state,race,enabled){
    mesh.visible=!!enabled;
    if(!race||race.phase!=='racing'){mesh.visible=false;return null;}
    const {along}=course.locate(state,race.expected);
    const final=race.lapTimes.length+1===race.totalLaps;
    const remaining=metres-along;
    const first=Math.ceil((along+1.35)/spacing);
    mesh.count=0;
    let cue=0;
    if(enabled){
      for(let i=first;i<first+18&&(!final||i<count);i++){
        const {matrix,road}=markers[i%count],color=guidance(road,state.speed);
        if(i<first+3)cue=Math.max(cue,color);
        mesh.setMatrixAt(mesh.count,matrix);
        mesh.setColorAt(mesh.count++,colors[color]);
      }
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
    return {cue:enabled?cue:null,metres:Math.ceil(remaining),final};
  };
}
