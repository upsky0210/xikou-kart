import {randomInt,randomUUID} from 'node:crypto';
import {Classroom,canStart} from './classroom.mjs';
import {ClimbMatch} from './climb-match.mjs';
import {Match} from './match.mjs';
import {RACERS} from '../site/racer-catalog.js';
import {cleanName} from '../site/race-core.js';

const fail=message=>{throw new Error(message);};
const tracks=['field','courtyard','campus','grand','climb'];
export const RECONNECT_MS=30000;
const boardKey=r=>[r.settings.track,r.settings.laps,r.settings.items].join('/');
const label=s=>cleanName(typeof s==='string'?s.replace(/[<>\p{C}]/gu,''):'');
const profile=(b,room)=>{
  const name=label(b.name);
  if(room.players.some(p=>p.name===name))fail('暱稱已有人使用，請換一個暱稱。');
  const driver=RACERS.find(d=>d.id===b.driver)?.id||'cat';
  const number=[1,2,3,4].find(n=>!room.players.some(p=>p.number===n));
  return {name,driver,number,seq:0,id:randomUUID().slice(0,8),token:randomUUID(),ready:false,out:false,
    level:['rookie','expert'].includes(b.level)?b.level:'standard',input:{}};
};
export class Rooms{
  rooms=new Map();
  code(){
    let code;
    do{code=String(randomInt(100000,1000000));}while(this.rooms.has(code)||this.meet?.code===code);
    return code;
  }
  create(b,group=0){
    if(this.rooms.size>=24)fail('目前房間已滿。');
    if(!tracks.includes(b.track)||![1,2].includes(b.laps)||![0,6,8,10].includes(b.items))fail('賽事設定錯誤。');
    if(b.track==='climb'&&(b.laps!==1||b.items||group))fail('四樓直達賽限單程競速房。');
    const code=this.code();
    const room={code,group,settings:{track:b.track,laps:b.laps,items:b.items},players:[],phase:'waiting',round:0,locked:false,boards:new Map()};
    this.rooms.set(code,room);
    return room;
  }
  start(room,now){
    if(!canStart(room,now))fail('至少兩位車手，且全員準備好才能出發。');
    const Race=room.settings.track==='climb'?ClimbMatch:Match;
    room.match=new Race(room.players,room.settings,++room.round);
    room.phase='race';room.start=now;
  }
  back(room){
    room.phase='waiting';room.match=null;
    room.players=room.players.filter(x=>!x.out);
    for(const o of room.players)o.ready=false;
  }
  control(b,now=performance.now()){
    if(b.action==='create'){
      if(this.meet)fail('已有班級競賽進行中。');
      if(!Number.isInteger(b.groups)||b.groups<1||b.groups>10||this.rooms.size+b.groups>24)fail('請選擇可用的組數，每組最多四人。');
      const groups=Array.from({length:b.groups},(_,i)=>this.create(b,i+1));
      this.meet=new Classroom(this.code(),groups,groups[0].settings);
    }else if(b.action!=='view'){
      if(!this.meet||b.code!==this.meet.code)fail('班級競賽已變更，請重新整理。');
      const {groups}=this.meet;
      const room=groups.find(r=>r.group===b.group);
      if(b.action==='close'){
        for(const r of groups)this.rooms.delete(r.code);
        this.meet=null;
      }else if(b.action==='all'){
        const active=groups.filter(r=>r.phase==='waiting'&&r.players.length);
        if(!active.length||!active.every(r=>canStart(r,now)))fail('各組至少兩人，全部準備好才能一起出發。');
        for(const r of active)this.start(r,now);
      }else if(!room)fail('找不到這一組。');
      else if(b.action==='start')this.start(room,now);
      else if(b.action==='stop'&&room.phase==='race')this.meet.finish(room);
      else if(b.action==='back'&&room.phase==='results')this.back(room);
      else if(b.action==='kick'&&room.phase==='waiting'){
        const p=room.players.find(o=>o.id===b.id);
        if(p)this.remove(room,p);
      }else fail('請確認小組狀態。');
    }
    return {meet:this.meet?.view(now)??null};
  }
  handle(b,now=performance.now()){
    const {action}=b;
    let room=this.rooms.get(b.code),p;
    if(action==='create'||action==='join'){
      if(action==='create')room=this.create(b);
      else if(this.meet&&b.code===this.meet.code)room=this.meet.allocate();
      if(!room)fail('找不到房間，請核對房號和老師提供的網址。');
      if(room.phase!=='waiting'||room.locked)fail('房間正在比賽或已鎖定。');
      if(room.players.length>=4)fail('房間已滿，最多四人。');
      if(action==='join'&&Object.keys(room.settings).some(k=>room.settings[k]!==b[k]))return {switchTo:room.settings};
      p=profile(b,room);
      if(room.group&&this.meet.hasName(p.name))fail('班上已有此暱稱，請換一個暱稱。');
      room.players.push(p);
    }else{
      p=room?.players.find(x=>x.token===b.token&&!x.out);
      if(p&&now-p.last>RECONNECT_MS){this.remove(room,p);p=null;}
      if(!p)fail('已離開房間，請重新加入。');
      if(action==='leave'){this.remove(room,p);return {left:true};}
      if(action==='ready'&&room.phase==='waiting'&&(!b.track||b.track===room.settings.track))p.ready=b.ready===true;
      if(['lock','kick','start','back','close','stop'].includes(action)){
        if(room.group)fail('班級競賽由老師操作。');
        if(room.players.find(x=>!x.out)!==p)fail('只有房主可以操作。');
        if(action==='close'){this.rooms.delete(room.code);return {left:true};}
        if(action==='lock')room.locked=b.locked===true;
        if(action==='kick'&&room.phase==='waiting'){
          const other=room.players.find(o=>o.id===b.id);
          if(other&&other!==p)this.remove(room,other);
        }
        if(action==='stop'&&room.phase==='race')room.phase='results';
        if(action==='back'&&room.phase==='results'){
          if(b.track!==undefined&&(!tracks.includes(b.track)||b.track==='climb'&&(room.settings.items||room.settings.laps!==1)))fail('找不到這條賽道。');
          if(b.track)room.settings={...room.settings,track:b.track};
          this.back(room);
        }
        if(action==='start')this.start(room,now);
      }
      if(action==='input'&&room.phase==='race'&&b.round===room.round){
        if(b.seq!==undefined){
          if(!Number.isSafeInteger(b.seq)||b.seq<=p.seq)return {stale:true};
          p.seq=b.seq;
        }
        p.input=Object.fromEntries(['throttle','brake','left','right','handbrake'].map(k=>[k,b[k]===true]));
        p.reset ||= b.reset===true;p.use ||= b.use===true;
      }
    }
    p.last=now;
    if(action==='input'&&b.ackOnly)return {ack:p.seq};
    return {...this.snapshot(room,p,now),token:p.token};
  }
  snapshot(room,p,now=performance.now()){
    const board=room.boards.get(boardKey(room))||new Map();
    const me=room.match?.cars.find(c=>c.id===p.id);
    return {code:room.code,round:room.round,phase:room.phase,locked:room.locked,settings:room.settings,
      self:p.id,seq:p.seq,group:room.group,host:room.group?null:room.players.find(o=>!o.out).id,
      players:room.players.map(({id,name,driver,number,ready,out,last})=>({id,name,driver,number,ready,out,offline:!out&&now-last>3500})),
      game:me&&room.match.view(p.id),board:room.phase==='race'?undefined:[...board.values()].sort((a,b)=>a.ms-b.ms).slice(0,10)};
  }
  remove(room,p){
    const car=room.match?.cars.find(a=>a.id===p.id);
    if(car){
      p.out=true;
      if(car.race.phase!=='finished')car.race.phase='left';
    }else room.players=room.players.filter(o=>o!==p);
    if(!room.group&&!room.players.some(o=>!o.out))this.rooms.delete(room.code);
  }
  tick(now=performance.now()){
    for(const room of this.rooms.values()){
      for(const p of room.players){
        if(now-p.last>500){p.input={};p.use=p.reset=false;}
        if(room.phase==='waiting'&&now-p.last>3500)p.ready=false;
        if(!p.out&&now-p.last>RECONNECT_MS)this.remove(room,p);
      }
      if(room.phase!=='race')continue;
      const m=room.match;
      const target=Math.floor((now-room.start)*.06);
      for(let i=0;i<12&&m.ticks<target;i++)m.tick();
      for(const c of m.cars)if(c.race.phase==='finished'&&!c.recorded){
        c.recorded=true;
        const {name}=c.p,ms=Math.round(c.race.elapsed*1000);
        const key=boardKey(room);
        if(!room.boards.has(key))room.boards.set(key,new Map());
        const board=room.boards.get(key);
        if(!board.has(name)||board.get(name).ms>ms)board.set(name,{name,ms});
      }
      if(m.cars.every(c=>c.p.out||c.recorded)||now-room.start>900000){
        if(room.group)this.meet.finish(room);
        else room.phase='results';
      }
    }
  }
}
