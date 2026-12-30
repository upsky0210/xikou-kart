import {parts} from './garage-core.js';
export function fitGear(T,{wheels,head,driver},gear={}){
  function fit(parent,kind,make){
    let mesh=parent.getObjectByName('gear-'+kind);
    const color=parts[kind][gear[kind]]?.[1];
    if(!mesh&&color){
      mesh=make(new T.MeshStandardMaterial({color,roughness:.33,metalness:.22}));
      mesh.name='gear-'+kind;parent.add(mesh);
    }
    if(mesh){mesh.visible=!!color;if(color)mesh.material.color.set(color);}
  }
  for(const {pivot} of wheels)fit(pivot,'wheels',mat=>{
    const ring=new T.Mesh(new T.TorusGeometry(.207,.035,8,24),mat);
    ring.rotation.y=Math.PI/2;ring.position.x=Math.sign(pivot.position.x)*.13;return ring;
  });
  fit(head,'helmet',mat=>{
    const cap=new T.Mesh(new T.SphereGeometry(1,28,16,0,Math.PI*2,0,1.51),mat);
    cap.scale.set(.48,.37,.44);cap.position.y=.11;
    const stripe=new T.Mesh(new T.SphereGeometry(1,8,20,Math.PI/2-.10,.20,0,1.5),new T.MeshStandardMaterial({color:'#fff5cf'}));
    stripe.scale.setScalar(1.012);cap.add(stripe);
    const rim=new T.Mesh(new T.TorusGeometry(1,.06,6,32),mat);rim.rotation.x=Math.PI/2;rim.position.y=.09;cap.add(rim);
    return cap;
  });
  fit(driver,'jersey',mat=>{
    const m=new T.Mesh(new T.SphereGeometry(1,18,12),mat);
    m.position.set(0,.98,-.145);m.scale.set(.31,.29,.254);return m;
  });
}
