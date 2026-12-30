// Bound the number of decals and particles even in an endless practice session.
export function trackEffects(T,scene,heightAt){
  const dummy=new T.Object3D(),tone=new T.Color();
  function batch(geometry,count,opacity){
    const mesh=new T.InstancedMesh(geometry,new T.MeshBasicMaterial({transparent:true,opacity,depthWrite:false,side:T.DoubleSide}),count);
    mesh.frustumCulled=false;mesh.count=0;scene.add(mesh);return mesh;
  }
  const marks=batch(new T.PlaneGeometry(.13,.52),80,.46);
  const bits=batch(new T.OctahedronGeometry(.066),46,.9);
  const shadow=batch(new T.CircleGeometry(1,20),1,.3);
  const tracks=[],particles=[];
  let age=0,last=-1,hit=false,drifting=false;
  function place(mesh,i,x,y,z,sx,sy,sz,rx,ry,color){
    dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.rotation.set(rx,ry,0,'YXZ');dummy.updateMatrix();
    mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,tone.set(color));
  }
  return (dt,s,visible,low)=>{
    for(const mesh of [shadow,bits,marks])mesh.visible=visible;
    if(!visible){tracks.length=particles.length=0;hit=drifting=false;return;}
    const floor=heightAt(s.x,s.z),dx=Math.sin(s.yaw),dz=Math.cos(s.yaw);
    shadow.count=1;place(shadow,0,s.x,floor+.09,s.z,.89,1.21,1,-Math.PI/2,s.yaw,0x0f2635);
    age+=dt;
    const flash=s.collisionPulse>0&&!hit,boost=s.boostRemaining>0||s.itemEffects?.milk>0;
    hit=s.collisionPulse>0;
    if(!low&&age-last>.032){
      last=age;
      if(s.drifting||drifting&&boost){
        for(const side of [-1,1]){
          const x=s.x+side*dz*.61-dx*.61,z=s.z-side*dx*.61-dz*.61;
          tracks.push({x,z,y:heightAt(x,z)+.096,yaw:s.yaw,until:age+1.15});
        }
      }
      if(boost||s.drifting)for(const side of [-1,1])particles.push({
        x:s.x+side*dz*.56-dx*.82,y:floor+.31,z:s.z-side*dx*.56-dz*.82,
        vx:-dx*2,vz:-dz*2,vy:.65,life:.27,color:boost?0x77fffb:0xffbf5a});
      drifting=s.drifting;
    }
    if(flash)for(let n=0;n<(low?5:16);n++){
      const a=n*2.4;
      particles.push({x:s.x+dx*.75,y:floor+.7,z:s.z+dz*.75,vx:Math.sin(a)*3,vz:Math.cos(a)*3,vy:1+n%4,life:.42,color:n%2?0xff994a:0xfff5ac});
    }
    while(tracks.length&&(tracks[0].until<age||tracks.length>80))tracks.shift();
    marks.count=tracks.length;
    tracks.forEach(({x,y,z,yaw},i)=>place(marks,i,x,y,z,1,1,1,-Math.PI/2,yaw,0x152b36));
    bits.count=0;
    for(let i=particles.length-1;i>=0;i--){
      const p=particles[i];p.life-=dt;
      if(p.life<=0||bits.count>=46){particles.splice(i,1);continue;}
      p.x+=dt*p.vx;p.z+=dt*p.vz;p.y+=dt*p.vy;p.vy-=dt*7;
      place(bits,bits.count++,p.x,p.y,p.z,p.life*4,p.life*6,p.life*4,age*6,age*4,p.color);
    }
    for(const m of [shadow,marks,bits])if(m.count){m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;}
  };
}
