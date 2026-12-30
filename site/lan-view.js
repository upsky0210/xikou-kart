import {compactKart} from './rival-detail.js?build=m9';
import {carColor} from './online-config.js?build=m99';
import {groundTilt} from './recovery-core.js?build=m9';

// Room physics and item hits are resolved on the server. Only interpolate the display.
export function lanView(T,scene,heightAt,supplies,itemWorld){
  const models=new Map(),poses=new Map();
  let game,me,receivedAt,lead=0,interval=50;
  function nameplate(c){
    const canvas=document.createElement('canvas');
    canvas.width=512;canvas.height=112;
    const ctx=canvas.getContext('2d'),color=carColor(c.number);
    ctx.beginPath();ctx.roundRect(4,4,504,104,30);
    ctx.fillStyle='#082432';ctx.fill();
    ctx.strokeStyle=color;ctx.lineWidth=8;ctx.stroke();
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(63,56,41,0,2*Math.PI);ctx.fill();
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='900 58px sans-serif';
    ctx.fillStyle='#092836';ctx.fillText(c.number,63,57);
    ctx.fillStyle='#fff';
    const letters=Array.from(c.name);
    ctx.fillText(letters.length>6?letters.slice(0,6).join('')+'…':c.name,302,58,360);
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
    const tag=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,sizeAttenuation:false}));
    tag.position.y=c.driver==='giraffe'?2.75:2.45;
    return tag;
  }
  const actors=[];
  const effects={
    boxes:supplies,actors,running:true,actor:id=>actors.find(a=>a.id===(id==='player'?me:id)),
    floor:a=>heightAt(a.state.x,a.state.z),active:a=>!a.out
  };
  function receive(packet){
    const first=!game;
    const now=performance.now();
    if(!first)interval=.82*interval+.18*Math.min(180,now-receivedAt);
    lead=Math.min(.04,(packet.rtt||0)/2000);
    game=packet.game;me=packet.self;receivedAt=now;
    actors.length=0;
    for(const c of game.cars){
      if(c.id!==me&&!models.has(c.id)){
        const mesh=compactKart(T,c.driver,carColor(c.number));
        mesh.add(nameplate(c));
        scene.add(mesh);models.set(c.id,mesh);
      }
      if(!poses.has(c.id))poses.set(c.id,{x:c.x,z:c.z,yaw:c.yaw});
      actors.push({id:c.id,out:c.out,pickups:new Map(),state:{x:c.x,z:c.z,itemEffects:{shield:c.shield}}});
    }
    if(game.items){
      Object.assign(effects,game.world);
      for(const box of game.items.boxes)if(!box.ready)effects.actor(me).pickups.set(box.id,Infinity);
      for(const e of game.items.events){
        if(e.actor===me)e.actor='player';
        if(e.target===me)e.target='player';
      }
      if(first)itemWorld.attach(effects);
    }
    return game.race;
  }
  function draw(state,dt){
    Object.assign(state,game.state);
    for(const c of game.cars){
      // Predict only a short distance between server ticks, never through a long outage.
      const age=(performance.now()-receivedAt)/1000;
      const ahead=(c.ms!=null||c.out?0:Math.min(.12,interval*.0015+lead,age+lead))*c.speed;
      const x=c.x+Math.sin(c.yaw)*ahead,z=c.z+Math.cos(c.yaw)*ahead;
      const p=poses.get(c.id),t=Math.hypot(p.x-x,p.z-z)>3?1:1-Math.exp(-dt*(c.id===me?50:24));
      p.x+=(x-p.x)*t;p.z+=(z-p.z)*t;
      p.yaw+=Math.atan2(Math.sin(c.yaw-p.yaw),Math.cos(c.yaw-p.yaw))*t;
      if(c.id===me){Object.assign(state,p);continue;}
      const mesh=models.get(c.id);mesh.visible=!c.out&&c.ms==null;
      const tilt=groundTilt(heightAt,p.x,p.z,p.yaw);
      mesh.position.set(p.x,heightAt(p.x,p.z)+.075,p.z);
      mesh.rotation.set(tilt.pitch,p.yaw,tilt.roll,'YXZ');
      const distance=Math.hypot(state.x-p.x,state.z-p.z),w=Math.min(.31,Math.max(.20,.35-distance*.006));
      const along=(p.x-state.x)*Math.sin(state.yaw)+(p.z-state.z)*Math.cos(state.yaw);
      // A following kart can sit between the chase camera and our driver.
      if(along < -1.5 && distance<5)mesh.visible=false;
      mesh.children[0].visible=distance<30&&along>-1.5;
      mesh.children[0].scale.set(w,w*112/512,1);
    }
  }
  function status(){
    const cars=game.cars.filter(c=>!c.out||c.ms!=null),position=cars.findIndex(c=>c.id===me)+1;
    const opponents=cars.filter(c=>c.id!==me).map(c=>({...c,racer:c.driver,color:carColor(c.number)}));
    return {number:game.cars.find(c=>c.id===me).number,direction:game.direction,items:game.items,competition:{position,total:cars.length,opponents},online:true};
  }
  function close(){
    for(const mesh of models.values()){const label=mesh.children[0].material;
      label.map.dispose();label.dispose();
      mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();}
    itemWorld?.attach(null);
  }
  return {receive,draw,status,close};
}
