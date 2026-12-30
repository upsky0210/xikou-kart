import {studentCrowd} from './student-crowd.js';
import {world,distanceRect,distanceSegment} from './track-config.js?build=m8';

// Decorative meshes never participate in physics or camera raycasts.
export function festival(T,scene,route,obstacles,walls,decor,makeBlockPerson){
  const root=new T.Group();root.name='溪口校園運動會';scene.add(root);
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [sx,sz]=world(route.points[0]);
  const points=route.points.map(world);
  const clear=(x,z,r)=>!points.some(([u,v])=>(x-u)**2+(z-v)**2<(2.5+r)**2)
    &&!obstacles.some(b=>(b.y1??0)<2.5&&distanceRect(x,z,b)<r)
    &&!walls.some(w=>distanceSegment(x,z,w)<r);
  const shapes={cube:new T.BoxGeometry(),bud:new T.IcosahedronGeometry(1,0),ball:new T.SphereGeometry(1,8,6)};
  const batches={cube:[],bud:[],ball:[]};
  function part(name,color,x,y,z,w,h,d,angle=0){
    batches[name].push({color,x,y,z,w,h,d,angle});
  }
  const palette=['#fa805c','#36c5b7','#ffcc49','#8179e5','#fe94a2'];
  // A pair of checkered uprights and a three-colour gantry above the stock start gate.
  for(const side of [-1,1]){
    for(let i=0;i<7;i++)part('cube',i%2?'#113b4e':'#fff9dd',sx,1.02+i*.36,sz+side*2.65,.39,.36,.39);
    for(let i=0;i<3;i++)part('cube',palette[i],sx,4.25,sz+side*(.5+i*.92),.54,.14,.91);
  }

  function board(text,x,z,angle){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=112;
    const g=canvas.getContext('2d');
    g.fillStyle='#063d48';g.fillRect(0,0,512,112);
    g.fillStyle='#ffda43';g.fillRect(0,100,512,12);
    g.font='900 60px "Microsoft JhengHei",sans-serif';g.fillStyle='#fffde7';g.textAlign='center';g.fillText(text,256,74);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    const sign=new T.Mesh(new T.PlaneGeometry(3.75,.82),new T.MeshBasicMaterial({map}));
    sign.name=text;sign.position.set(x,2.6,z);sign.rotation.y=angle;root.add(sign);
    part('cube','#146962',x,1.1,z,.1,2.2,.1);
  }
  for(const [px,pz,label,angle] of [[1550,1435,'溪口運動場',Math.PI*-.65],[730,1970,'溪口加油團',Math.PI*.75],[1790,945,'東側校舍',Math.PI*.5],[540,1250,'中庭穿堂',Math.PI*-.5],[1755,2150,'溪口校門',Math.PI*.25]]){
    const [x,z]=world([px,pz]);
    if(clear(x,z,1.1))board(label,x,z,angle);
  }
  const beds=[
    ...Array.from({length:17},(_,i)=>[750+i*42,1269]),
    ...Array.from({length:12},(_,i)=>[640+i*42,1938]),
    ...Array.from({length:7},(_,i)=>[690+i*55,1985]),
    [590,1450],[565,1510],[570,1600],[590,1670],[620,1710],
    [1570,1450],[1595,1500],[1600,1560],[1600,1620],[1570,1680]
  ];
  for(let i=0;i<beds.length;i++){
    const [x,z]=world(beds[i]);
    if(!clear(x,z,.45))continue;
    if((i%3===0||i===36)&&clear(x,z,1)){
      part('cube','#996042',x,1,z,.22,2,.22);
      part('bud','#2a9775',x,2.18,z,1,1.18,1);
      part('bud','#77c655',x-.24,2.66,z+.21,.86,.88,.8);
    }else{
      part('cube','#b66344',x,.22,z,1.42,.34,.48);
      for(let j=-2;j<=2;j++){
        part('bud','#49985b',x+j*.25,.43,z,.23,.23,.21);
        part('ball',palette[(i+j+5)%5],x+j*.25,.62+(j%2)*.045,z,.115,.11,.115);
      }
    }
    for(let j=0;j<5;j++)part('bud','#70b953',x-.8+j*.33,.15,z+.4,.11,.18,.09);
  }
  const wave=studentCrowd(T,root,makeBlockPerson,clear);
  const dummy=new T.Object3D(),material=new T.MeshLambertMaterial(),color=new T.Color();
  function matrix(m,p,i){
    dummy.position.set(p.x,p.y,p.z);dummy.scale.set(p.w,p.h,p.d);
    dummy.rotation.set(0,0,p.angle);
    dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);
  }
  for(const [name,list] of Object.entries(batches)){
    if(!list.length)continue;
    const m=new T.InstancedMesh(shapes[name]||shapes.cube,material,list.length);m.name=name;
    list.forEach((p,i)=>{matrix(m,p,i);m.setColorAt(i,color.set(p.color));});
    root.add(m);
  }
  const trees=root.getObjectByName('bud');
  const leaves=new T.InstancedMesh(new T.OctahedronGeometry(1),material,48);
  const clouds=new T.InstancedMesh(shapes.ball,new T.MeshBasicMaterial({color:'#fffef8',transparent:true,opacity:.78,depthWrite:false}),21);
  root.add(leaves,clouds);leaves.frustumCulled=clouds.frustumCulled=false;
  for(let i=0;i<48;i++)leaves.setColorAt(i,color.set(i%2?'#ffa844':'#bfdb4b'));
  const flags=decor.children.filter(o=>o.geometry?.type==='ShapeGeometry');
  for(const flag of flags)flag.userData.home=flag.rotation.y;
  const rainGeo=new T.BufferGeometry(),drops=new T.BufferAttribute(new Float32Array(360*6),3);
  rainGeo.setAttribute('position',drops);
  const rain=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:'#d2eaff',transparent:true,opacity:.58,depthWrite:false}));
  rain.frustumCulled=false;rain.visible=false;root.add(rain);
  let clock=0,last=-1;
  return (dt,state,time,covered,low)=>{
    clock+=Math.min(dt,.08);
    leaves.visible=!low&&!covered&&!still;
    clouds.visible=!low&&!covered&&time!=='night'&&time!=='rain';
    if(!still&&clock-last>(low?.12:.05)){
      last=clock;
      for(const flag of flags)flag.rotation.y=flag.userData.home+Math.sin(4*clock+flag.position.x)*.37;
      if(!low&&trees){
        batches.bud.forEach((p,i)=>matrix(trees,{...p,x:p.x+.10*Math.sin(clock*1.9+p.z),angle:.045*Math.sin(clock*2+p.x)},i));
        trees.instanceMatrix.needsUpdate=true;
      }
      wave(clock,state);
    }else wave(null,state);
    if(leaves.visible){
      for(let i=0;i<48;i++){
        const b=beds[i%beds.length],[x,z]=world(b);
        matrix(leaves,{x:x+Math.sin(clock+i)*1.45,y:3.4-(i*1.32+clock*.65)%3.35,z:z+Math.cos(i+clock*.7),w:.092,h:.028,d:.05,angle:i+clock*2},i);
      }
      leaves.instanceMatrix.needsUpdate=true;
    }
    if(clouds.visible){
      for(let i=0;i<21;i++){
        const j=Math.floor(i/3);
        matrix(clouds,{x:(j*53+(still?0:clock*.7))%175-87+i%3*5,y:32+Math.sin(i)*2,z:j*23-65,w:8,h:3,d:5,angle:0},i);
      }
      clouds.instanceMatrix.needsUpdate=true;
    }
    rain.visible=time==='rain'&&!covered;
    if(!rain.visible)return;
    const count=low?120:360;
    rainGeo.setDrawRange(0,count*2);
    const offset=still?0:clock*10;
    for(let i=0;i<count;i++){
      const x=(i*7.132-state.x%20+50)%20-10+state.x;
      const z=(i*3.759-state.z%20+50)%20-10+state.z;
      const y=9.5-(i*5.079+offset)%9;
      drops.setXYZ(i*2,x,y,z);drops.setXYZ(i*2+1,x+.055,y-.35,z+.04);
    }
    drops.needsUpdate=true;
  };
}
