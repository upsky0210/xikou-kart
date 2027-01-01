import {world} from './track-config.js';

// Use the actual uniform models, including the original face, hair and shirt
// canvases. Bake each rigid part once, with one texture atlas shared by the stands.
export function studentCrowd(T,parent,makeBlockPerson,clear){
  const students=new T.Group();
  students.name='溪口學生加油團';
  parent.add(students);
  const atlas=document.createElement('canvas');
  atlas.width=atlas.height=1024;
  const ctx=atlas.getContext('2d'),tiles=new Map();
  ctx.fillStyle='white';ctx.fillRect(0,0,1024,1024);
  function tile(map){
    if(!map)return 0;
    if(!tiles.has(map)){
      const i=tiles.size+1;
      if(i>=16)throw Error('Student texture atlas full');
      ctx.drawImage(map.image,i%4*256+4,Math.floor(i/4)*256+4,248,248);
      tiles.set(map,i);
    }
    return tiles.get(map);
  }
  const map=new T.CanvasTexture(atlas);
  map.colorSpace=T.SRGBColorSpace;
  // Keep the printed faces and uniforms legible when the camera looks along a row.
  map.anisotropy=2;
  map.minFilter=T.LinearMipmapNearestFilter;
  map.magFilter=T.NearestFilter;
  const material=new T.MeshLambertMaterial({map,vertexColors:true});
  function bake(group,omit=[]){
    group.updateMatrixWorld(true);
    const position=[],normal=[],color=[],uv=[],v=new T.Vector3(),n=new T.Matrix3();
    group.traverseVisible(o=>{
      if(!o.isMesh||omit.includes(o.parent))return;
      const g=o.geometry,a=g.attributes;
      n.getNormalMatrix(o.matrixWorld);
      for(const face of g.groups){
        const m=Array.isArray(o.material)?o.material[face.materialIndex]:o.material;
        const slot=tile(m.map);
        for(let j=face.start;j<face.start+face.count;j++){
          const i=g.index.getX(j);
          v.fromBufferAttribute(a.position,i).applyMatrix4(o.matrixWorld).toArray(position,position.length);
          v.fromBufferAttribute(a.normal,i).applyNormalMatrix(n).toArray(normal,normal.length);
          m.color.toArray(color,color.length);
          uv.push((slot%4*256+5+246*a.uv.getX(i))/1024,
            1-(Math.floor(slot/4)*256+5+246*(1-a.uv.getY(i)))/1024);
        }
      }
    });
    const geometry=new T.BufferGeometry();
    for(const [key,data] of Object.entries({position,normal,color,uv}))
      geometry.setAttribute(key,new T.Float32BufferAttribute(data,key==='uv'?2:3));
    return geometry;
  }
  const seats=[[],[]];
  for(const [row,side] of [[1274,1],[1897,-1],[1398,-1],[1771,1]]){
    for(let i=0;i<27;i++){
      if((row===1398||row===1771)&&i>4&&i<22)continue;
      const [x,z]=world([757+i*25,row]);
      if(!clear(x,z,.53))continue;
      const pose=new T.Object3D();
      pose.position.set(x,0,z);
      pose.rotation.y=(side===1?Math.PI:0)+.15*Math.sin(i*3);
      pose.scale.setScalar(.8+.035*(i%3-1));pose.updateMatrix();
      seats[(i+row)%2].push(pose.matrix);
    }
  }
  const waving=[],dummy=new T.Object3D(),matrix=new T.Matrix4();
  function batch(geometry,list,name){
    const mesh=new T.InstancedMesh(geometry,material,list.length);
    mesh.name=name;
    list.forEach((m,i)=>mesh.setMatrixAt(i,m));
    students.add(mesh);
    return mesh;
  }
  for(const [index,gender] of ['boy','girl'].entries()){
    const list=seats[index];
    if(!list.length)continue;
    const model=makeBlockPerson(gender);
    const {armL,armR}=model.userData.limbs;
    batch(bake(model,[armL,armR]),list,'uniform-'+gender);
    for(const arm of [armL,armR]){
      const pivot=arm.position.clone();
      arm.removeFromParent();arm.position.set(0,0,0);
      const mesh=batch(bake(arm),list,'arms');
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      waving.push({list,mesh,pivot});
    }
  }
  function wave(t){
    for(const {list,mesh,pivot} of waving){
      dummy.position.copy(pivot);
      const side=Math.sign(pivot.x);
      list.forEach((pose,i)=>{
        dummy.rotation.set(.25,0,side*(2.34+.43*Math.sin(5*t+2*i+side)));
        dummy.updateMatrix();
        mesh.setMatrixAt(i,matrix.multiplyMatrices(pose,dummy.matrix));
      });
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  wave(0);
  return (time,state)=>{
    students.visible=Math.abs(state.z-49)<42&&Math.abs(state.x)<50;
    if(students.visible&&time!==null)wave(time);
  };
}
