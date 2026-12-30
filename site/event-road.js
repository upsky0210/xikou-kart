import {ROUTES,world} from './track-config.js';
import {split,merge} from './event-core.js';

export function makeRoad(T,scene,id,mission){
 const field=ROUTES.field.points.slice(0,-1).map(p=>{const [x,z]=world(p);return [x,.16,z];});
 // The west gate is at x=-44.4, z=6.9. Rise above the school buildings before crossing the courtyard.
 const after=[[-44,2,7],[-44,2,38],[-25,1,61],[21,1,61],[33,2,48],[25,5,36],[-17,12,35],[-26,19,12],[-14,21,-16],[21,21,-21],[29,21,2],[10,21,12],[-9,21,4],[-22,18,-18],[-43,10,-19]];
 const sky=[[-25,19,24],[-41,21,4],[-35,20,-24],[-9,18,-32],[6,20,-14],[32,20,-24],[44,21,-7],[37,23,24],[14,20,28],[-4,18,11]];
 const points=id==='sky'?sky:['after','map'].includes(id)?after:id==='reverse'?field.reverse():field;
 const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),true);
 curve.arcLengthDivisions=1200;
 const length=curve.getLength(),a=curve.getPointAt(split),b=curve.getPointAt(merge);
 function center(t,cut){
   t=(t%1+1)%1;
   const p=curve.getPointAt(t);
   if(cut&&t>=split&&t<=merge){
     const u=(t-split)/(merge-split);
     // Smooth both joins and lift the bypass over the infield.
     const k=Math.sin(Math.PI*u);
     p.lerp(a.clone().lerp(b,u),Math.min(1,k*1.65));p.y+=k*k*(id==='after'?6:1.6);
   }
   if(!mission&&t>.55&&t<.67){
     const u=(t-.55)/.12;
     p.y+=Math.sin(Math.PI*u)**2*1.35;
   }
   return p;
 }
 function pose(t,lane=0,cut=false,jump=false){
   const p=center(t,cut),v=center(t+.002,cut).sub(center(t-.002,cut)).normalize();
   p.x+=v.z*lane;p.z-=v.x*lane;
   const u=(t%1-.57)/.08;
   if(!mission&&jump&&u>0&&u<1)p.y+=4*u*(1-u)*1.95;
   return {p,v};
 }
 const basic=color=>new T.MeshBasicMaterial({color,side:T.DoubleSide});
 function band(left,right,y,color,cut=false){
   const pos=[],indices=[],n=cut?90:400;
   for(let i=0;i<=n;i++){
     const t=cut?split+(merge-split)*i/n:i/n;
     for(const lane of [left,right]){
       const {p}=pose(t,lane,cut);pos.push(p.x,p.y+y,p.z);
     }
     const j=i*2;
     if(i)indices.push(j-2,j-1,j,j,j-1,j+1);
   }
   const geometry=new T.BufferGeometry();
   geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
   geometry.setIndex(indices);scene.add(new T.Mesh(geometry,basic(color)));
 }
 band(-3.55,3.55,0,id==='sky'?'#354068':'#344d5e');
 for(const side of [-1,1]){
   band(3.2*side,3.55*side,.018,'#ffc74e');
   band(2.94*side,3.09*side,.021,'#fffbe8');
 }
 if(!mission){
   band(-3.1,3.1,.03,'#116e79',true);
   for(const side of [-1,1])band(2.9*side,3.1*side,.05,'#45ffde',true);
 }
 function hoop(t,lane,r,color,height){
   const {p,v}=pose(t,lane);
   const ring=new T.Mesh(new T.TorusGeometry(r,.125,8,44),basic(color));
   ring.position.copy(p);ring.position.y+=height;ring.rotation.y=Math.atan2(v.x,v.z);scene.add(ring);return ring;
 }
 hoop(0,0,3.45,'#ffdf52',.15);
 if(!mission)hoop(.61,0,2.25,'#ffce32',2.8);
 const dash=new T.InstancedMesh(new T.BoxGeometry(.13,.02,1.25),basic('#a6d4da'),80);
 const dummy=new T.Object3D();
 for(let i=0;i<80;i++){
   const {p,v}=pose(i/80);dummy.position.copy(p);dummy.position.y+=.025;dummy.lookAt(p.add(v));dummy.updateMatrix();dash.setMatrixAt(i,dummy.matrix);
 }
 scene.add(dash);
 return {length,pose,hoop};
}
