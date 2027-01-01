import {activities,questions,newEvent,stepEvent,resume,order,checkpoints,split} from './event-core.js';
import {prepareStaticScene} from './scene-utils.js';
import {buildKart} from './kart-model.js';
import {compactKart} from './rival-detail.js';
import {fitGear} from './gear.js';
import {dressKart,readCollection} from './garage-core.js';
import {getRacer} from './racer-catalog.js';
import {InputState,KEY_ACTION} from './drive-core.js';
import {bindDriveButtons} from './drive-buttons.js';
import {makeRoad} from './event-road.js';
import {adaptiveResolution,qualityRatio,savedQuality,lightScene,coatDetail} from './render-budget.js';

export function initEvents({THREE:T,scene,renderer,camera,orbit}){
 const requested=new URLSearchParams(location.search).get('event');
 const [id,title,desc]=activities.find(a=>a[0]===requested&&!a[4])||activities[0];
 const solo=!!checkpoints(id).length;
 const back='../play.html#events'+(solo?2:['team','out','relay'].includes(id)?1:0);
 prepareStaticScene(T,scene,true);orbit.enabled=false;
 const quality=savedQuality();
 renderer.shadowMap.enabled=false;renderer.setPixelRatio(qualityRatio(quality,devicePixelRatio));
 renderer.setSize(innerWidth,innerHeight);camera.fov=63;camera.updateProjectionMatrix();
 const adaptive=adaptiveResolution();
 const road=makeRoad(T,scene,id,solo);
 const s=newEvent(id,road.length),me=s.cars[0];
 const read=k=>{try{return localStorage.getItem('xikou-kart.'+k);}catch{return null;}};
 const name=read('playerName')||'訪客',driver=getRacer(read('racer')).id;
 const look=readCollection(read('garage.v1.'+name));
 const bestKey='xikou-kart.events.v1.'+id+'.'+name;
 const pilot=buildKart(T,driver,driver==='cat'?{faceStyle:'premium'}:{});
 dressKart(T,pilot.car,pilot.body,pilot.profile,look.paint,look.style);fitGear(T,pilot,look);
 const setCoat=coatDetail(pilot.car);
 const bodies=s.cars.map((c,i)=>{
   const model=i?compactKart(T,['','giraffe','hare','koala'][i],i===2?'#42b3ff':'#ff584b'):pilot.car;
   scene.add(model);
   if(id==='team'){
     const sign=new T.Mesh(new T.ConeGeometry(.22,.4,5),new T.MeshBasicMaterial({color:i%2?'#ff524a':'#52caff'}));
     sign.rotation.z=Math.PI;sign.position.y=2.6;model.add(sign);
   }
   return model;
 });
 let rivalChanged=false;
 const marks=s.targets.map(({t,lane,icon})=>{
   const ring=road.hoop(t,lane,1.24,'#ffd64c',1.3);
   const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#103d4d';ctx.beginPath();ctx.arc(64,64,62,0,7);ctx.fill();
   ctx.font='78px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(icon,64,68);
   const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
   const sign=new T.Sprite(new T.SpriteMaterial({map}));sign.scale.set(1.8,1.8,1);ring.add(sign);
   return ring;
 });
 const css=document.createElement('link');css.rel='stylesheet';css.href='../events.css';document.head.append(css);
 const root=document.createElement('main');root.id='eventRace';
 root.innerHTML=`<header><b>${title}</b><div id="score"></div><div id="clock"></div></header>
 <a href="${back}">回活動</a><aside></aside>
 <footer><button data-key="left">◀</button><button data-key="right">▶</button><button data-key="brake">煞車</button><button data-key="throttle">油門</button></footer>
 <section hidden></section>`;
 document.body.append(root);
 const $=q=>root.querySelector(q),panel=$('section'),input=new InputState();
 const enabled=()=>!s.pause&&!s.end;
 bindDriveButtons(root,'data-key',input,()=>{},enabled);
 window.addEventListener('keydown',e=>{
   if(!enabled())return;
   if(KEY_ACTION[e.code]){e.preventDefault();input.set(e.code,KEY_ACTION[e.code]);}
   if(e.code==='KeyR'){me.lane=0;me.speed=0;}
 });
 window.addEventListener('keyup',e=>input.set(e.code,null));
 window.addEventListener('blur',()=>input.clear());
 function modal(){
   if(!panel.hidden)return;
   input.clear();panel.hidden=false;
   root.querySelectorAll('.pressed').forEach(b=>b.classList.remove('pressed'));
   if(s.end){
     let best;
     try{
       best=Number(localStorage.getItem(bestKey))||Infinity;
       if(s.won&&s.time<best){localStorage.setItem(bestKey,String(s.time));best=s.time;}
     }catch{best=null;}
     const result=id==='team'?'<p>各名次得 5、3、2、1 分</p>':'';
     panel.innerHTML=`<h2>${s.end}</h2>${result}<p>${s.time.toFixed(2)} 秒${Number.isFinite(best)?'　最佳 '+best.toFixed(2)+' 秒':''}</p><button>再玩一次</button><a href="${back}">選活動</a>`;
     panel.querySelector('button').onclick=()=>location.reload();return;
   }
   if(s.pause==='relay'){
     panel.innerHTML='<h2>交棒！</h2><p>換第二位車手接手，準備好再按。</p><button>第二棒出發</button>';
     panel.querySelector('button').onclick=()=>{
       const second=compactKart(T,driver==='hare'?'dormouse':'hare','#2bcadd');
       scene.remove(bodies[0]);scene.add(second);bodies[0]=second;
       panel.hidden=true;resume(s);s.started=false;
     };
   }else{
     const [q,a,b]=questions[s.next];
     panel.innerHTML=`<h2>${q}</h2><button>${a}</button><button>${b}</button><p>答對後請再踩油門</p>`;
     panel.querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>{
       if(resume(s,i))panel.hidden=true;
       else panel.querySelector('p').textContent='加 2 秒，想一想再試！';
     });
   }
 }
 function set(selector,value){const el=$(selector);if(el.textContent!==value)el.textContent=value;}
 function draw(){
   const t=me.d/s.length,phase=t%1,target=s.targets[s.next],ranks=order(s);
   if(id==='relay'&&!rivalChanged&&s.cars[1].d>=s.length){
     const next=compactKart(T,'beagle','#ff584b');
     scene.remove(bodies[1]);scene.add(next);bodies[1]=next;rivalChanged=true;
   }
   marks.forEach((ring,i)=>ring.visible=i===s.next);
   for(const [i,c] of s.cars.entries()){
     const {p,v}=road.pose(c.d/s.length,c.lane,c.cut,c.speed>7);
     const model=bodies[i];model.visible=!c.out&&(!i||!c.finish);
     model.position.copy(p);model.position.y+=.075;
     model.rotation.set(-Math.asin(v.y),Math.atan2(v.x,v.z),0,'YXZ');
   }
   const {p,v}=road.pose(t,me.lane,me.cut,me.speed>7);
   camera.position.copy(p).addScaledVector(v,-5.6);camera.position.y+=3.45;
   const focus=road.pose(t+4/s.length,me.lane,me.cut,me.speed>7).p;focus.y+=1;camera.lookAt(focus);
   set('#score',id==='team'?'藍隊 · 你第 '+(ranks.indexOf(0)+1)+' 名 · 隊友第 '+(ranks.indexOf(2)+1)+' 名':solo?'進度 '+s.next+' / '+s.targets.length:'第 '+(ranks.indexOf(0)+1)+' / '+ranks.length+' 名　'+Math.min(s.laps,1+Math.floor(t))+' / '+s.laps+' 圈');
   set('#clock',(id==='milk'?'剩 '+Math.max(0,25-s.time).toFixed(1):s.time.toFixed(1))+' 秒　'+Math.round(me.speed*3.6)+' km/h');
   let hint=target?target.icon+' '+target.label+' · '+(target.lane>0?'靠左':target.lane<0?'靠右':'中間')+' '+Math.max(0,Math.round((target.t-t)*s.length))+' m':
     solo?'回到金色終點門':me.finish?'等待隊友與對手衝線':phase<split?'靠左進捷徑':phase<.61?'回到中央穿金環':id==='team'?'你是藍隊 · 追上紅隊！':'衝向終點！';
   if(s.time<s.until)hint=s.tip;
   if(!s.started)hint=(s.lap===2?'第二棒':desc)+'　↑ 油門　← → 換道';
   set('aside',hint);
   if(!enabled())modal();
   renderer.render(scene,camera);
 }
 let last=performance.now();
 function frame(now){
   const elapsed=(now-last)/1000;last=now;
   if(!document.hidden&&enabled()){
     const ratio=adaptive.sample(elapsed,renderer.getPixelRatio(),quality==='auto');
     setCoat(!lightScene(quality,ratio));
     if(ratio!==renderer.getPixelRatio())renderer.setPixelRatio(ratio);
     const key=input.value(),dt=Math.min(.25,elapsed),n=Math.ceil(dt*60);
     for(let j=0;j<n;j++)stepEvent(s,dt/n,key);
     for(const w of pilot.wheels)w.tire.rotation.x+=me.speed*dt/.27;
     pilot.head.rotation.z=key.left?-.14:key.right?.14:0;
     draw();
   }
   requestAnimationFrame(frame);
 }
 draw();requestAnimationFrame(frame);
}
