import {RENDER} from './render-config.js';
import {getRacer} from './racer-catalog.js?build=m56';
import {buildKart} from './kart-model.js?build=m56';

// Bake the small silhouette into one vertex-coloured mesh with one draw call.
// Keep the paint, helmet, ears, spoiler and tyres visible from either side.
export function compactKart(T,id,paint){
  const p=getRacer(id),positions=[],normals=[],colors=[],indices=[];
  const box=new T.BoxGeometry(),ball=new T.SphereGeometry(1,10,7);
  const tyre=new T.CylinderGeometry(1,1,1,12).rotateZ(Math.PI/2);
  const ear=new T.ConeGeometry(1,1,6);
  const n=new T.Vector3(),c=new T.Color();
  function part(g,color,x,y,z,w,h,d){
    const offset=positions.length/3;
    c.set(color);
    const {position,normal}=g.attributes;
    for(let i=0;i<position.count;i++){
      positions.push(x+w*position.getX(i),y+h*position.getY(i),z+d*position.getZ(i));
      n.fromBufferAttribute(normal,i).set(n.x/w,n.y/h,n.z/d).normalize();
      normals.push(n.x,n.y,n.z);colors.push(c.r,c.g,c.b);
    }
    for(const index of g.index.array)indices.push(offset+index);
  }
  const dark='#1c2832';
  part(box,dark,0,.29,0,1,.17,1.86);
  part(ball,paint||p.paint,0,.46,.22,.63,.23,.89);
  part(box,paint||p.accent,0,.42,.92,1.15,.14,.24);
  part(box,dark,0,.61,-.51,.58,.48,.39);
  part(box,paint||p.accent,0,.84,-.76,1.03,.11,.29);
  part(box,'#fff5dc',0,.85,-.76,.24,.12,.3);
  part(ball,p.suit,0,.91,-.1,.32,.38,.32);
  // Crisp rear silhouette and lights for following another kart at low cost.
  part(box,dark,0,.38,-.89,1.02,.19,.12);
  for(const side of [-1,1]){
    part(box,'#ff4b36',side*.36,.41,-.96,.21,.086,.04);
    part(box,p.light,side*.45,.69,-.15,.15,.07,.71);
  }
  const y=id==='giraffe'?1.68:1.49;
  part(ball,p.fur,0,y,-.1,.45,.43,.43);
  part(ball,p.light,0,y-.11,.26,.26,.16,.16);
  part(ball,p.dark,0,y-.06,.41,.072,.067,.04);
  for(const sign of [-1,1]){
    for(const z of [-.62,.62]){
      part(tyre,dark,sign*.62,.29,z,.25,.28,.28);
      part(tyre,'#bfc7d1',sign*.62,.29,z,.26,.14,.14);
    }
    part(box,dark,sign*.35,.61,-.76,.055,.43,.06);
    part(ball,dark,sign*.16,y+.04,.29,.055,.077,.04);
    if(id==='hare'){
      part(ball,p.fur,sign*.18,y+.48,-.08,.105,.31,.105);
      part(ball,p.accent,sign*.18,y+.5,-.005,.06,.22,.046);
    }else if(id==='cat'||id==='horse'||id==='boar')part(ear,p.fur,sign*.26,y+.37,-.1,.17,.35,.14);
    else if(id==='beagle')part(ball,p.dark,sign*.41,y,-.11,.14,.33,.15);
    else part(ball,id==='koala'?p.fur:p.dark,sign*.4,y+.21,-.12,.16,id==='koala'?.22:.12,.12);
    if(id==='cat'||id==='raccoon'||id==='dormouse'){
      part(ball,p.dark,sign*.23,y+.09,-.433,.097,.045,.067);
      part(ball,p.dark,sign*.20,y-.047,-.462,.091,.038,.055);
    }
    if(id==='giraffe'){
      part(ball,p.dark,sign*.16,y+.42,-.1,.052,.16,.05);
      part(ball,p.dark,sign*.23,y+.12,-.44,.082,.075,.045);
    }
  }
  for(const g of [box,ball,tyre,ear])g.dispose();
  const geometry=new T.BufferGeometry();
  for(const [name,values] of Object.entries({position:positions,normal:normals,color:colors}))
    geometry.setAttribute(name,new T.Float32BufferAttribute(values,3));
  geometry.setIndex(indices);
  return new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true}));
}

export function buildRival(T,id,low,build=()=>buildKart(T,id)){
  const car=new T.Group(),small=compactKart(T,id);
  car.add(small);
  let full=null,compact=true;
  function prepare(){
    if(full)return;
    full=build();car.add(full.car);full.car.visible=false;
  }
  if(!low)prepare();
  function detail(distanceSq,mode,ratio){
    const near=mode==='high'?RENDER.nearHigh:mode==='medium'?RENDER.nearMedium:RENDER.nearAuto;
    const threshold=near+(compact?0:RENDER.hysteresis);
    compact=mode==='school'||mode==='low'||(mode==='auto'&&ratio<=RENDER.detailRatio)||distanceSq>threshold*threshold;
    if(!compact)prepare();
    small.visible=compact;
    if(full)full.car.visible=!compact;
  }
  return {profile:getRacer(id),car,detail,get steeringWheel(){return compact?null:full.steeringWheel;},get wheels(){return compact?[]:full.wheels;}};
}
