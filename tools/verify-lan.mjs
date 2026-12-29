import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Rooms} from '../server/rooms.mjs';
import {startServer} from '../server/start.mjs';
import {createRouteDriver} from '../site/route-driver.js';
import {contacts} from '../site/drive-core.js';

const rooms=new Rooms();
let now=0;
const call=(auth,action,extra={})=>rooms.handle({code:auth?.code,token:auth?.token,action,...extra},now);
const options={track:'field',items:8,laps:1};
const host=call(null,'create',{...options,name:'甲'});
assert.match(host.code,/^\d{6}$/);
const join=(name,opts=options)=>call(host,'join',{...opts,name});
assert.deepEqual(join('乙',{...options,track:'grand'}).switchTo,options);
assert.throws(()=>join('甲'),/暱稱/);
assert.throws(()=>call(host,'start'),/至少/);
const extra=join('訪客');
assert.throws(()=>call(extra,'close'),/房主/);
assert.throws(()=>call({...extra,token:'bad'},'input'),/已離開/);
call(host,'kick',{id:extra.self});
assert.throws(()=>call(extra,'poll'),/已離開/);
call(host,'lock',{locked:true});
assert.throws(()=>join('乙'),/鎖定/);
call(host,'lock',{locked:false});
const players=[host,join('乙'),join('丙'),join('丁')];
assert.throws(()=>join('戊'),/已滿/);
for(const player of players)call(player,'ready',{ready:true});
const start=call(host,'start');
assert.equal(start.phase,'race');
assert.equal(start.game.race.phase,'countdown');
assert(!JSON.stringify(start).includes(players[1].token));
const race=rooms.rooms.get(host.code).match;
race.items.seed=7;
const drive=players.map(()=>createRouteDriver(race.map.route));
const input=(index,data)=>call(players[index],'input',{round:1,...data});
assert.notEqual(input(1,{x:999,ms:12}).game.state.x,999);
assert.deepEqual(call(players[1],'poll').game.cars,start.game.cars);
for(now=50;now<120000;now+=50){
  rooms.tick(now);
  for(const [i,c] of race.cars.entries()){
    const cmd=drive[i](c.state,c.race);
    input(i,{...cmd,reset:i===3&&now===5050,use:i===0&&now%500===0});
  }
  if(rooms.rooms.get(host.code).phase==='results')break;
}
const result=call(host,'poll');
console.log('Four drivers',result.game.cars.map(c=>[c.name,c.ms,c.progress]),result.game.items.stats);
assert.equal(result.phase,'results');
assert.equal(result.board.length,4);
assert.deepEqual(result.game.cars.map(c=>c.ms),result.board.map(r=>r.ms));
assert(result.game.items.stats.uses>0);
assert.equal(call(players[3],'poll').game.race.resets,1);
const winner=players.find(p=>p.self===result.game.cars[0].id);
call(winner,'leave');
const active=players.filter(p=>p!==winner);
const next=call(active[0],'poll');
assert.equal(next.host,active[0].self);
assert.equal(next.game.cars[0].id,winner.self);
assert(call(active[0],'back').players.every(p=>!p.ready));
for(const p of active)call(p,'ready',{ready:true});
assert.equal(call(active[0],'start').round,2);
call(active[0],'input',{round:1,throttle:true});
assert(!rooms.rooms.get(host.code).players[0].input.throttle);
assert.equal(call(active[0],'stop').phase,'results');
assert.throws(()=>call(active[1],'back',{track:'campus'}),/房主/);
assert.throws(()=>call(active[0],'back',{track:'unknown'}),/賽道/);
const switched=call(active[0],'back',{track:'campus'});
assert.equal(switched.settings.track,'campus');
assert.equal(switched.code,host.code);
assert.equal(switched.board.length,0);
assert(switched.players.every(p=>!p.ready));
assert(!call(active[1],'ready',{ready:true,track:'field'}).players.find(p=>p.id===active[1].self).ready);
for(const p of active)call(p,'ready',{ready:true,track:'campus'});
const third=call(active[0],'start');
assert.equal(third.round,3);
const car=rooms.rooms.get(host.code).players[1];
assert.deepEqual(call(active[1],'input',{round:3,seq:7,throttle:true,ackOnly:true}),{ack:7});
assert.deepEqual(call(active[1],'input',{round:3,seq:6,brake:true}),{stale:true});
assert(car.input.throttle);
now+=600;rooms.tick(now);
assert.deepEqual(car.input,{});
now+=4100;rooms.tick(now);
assert(call(active[0],'poll').players.find(p=>p.id===car.id).offline);
const rejoined=call(active[1],'poll');
assert.equal(rejoined.self,car.id);
assert.equal(rejoined.seq,7);
assert.equal(rejoined.game.race.id,call(active[1],'poll').game.race.id);
now+=15000;call(active[1],'poll');now+=16000;call(active[1],'poll');rooms.tick(now);
assert.throws(()=>call(active[0],'poll'),/離開/);
assert.equal(call(active[1],'poll').host,active[1].self);
call(active[1],'close');
assert.equal(rooms.rooms.size,0);

for(const track of ['field','courtyard','campus','grand']){
  const settings={...options,track,items:0,laps:2};
  const a=call(null,'create',{...settings,name:'甲'});
  const group=[a,...['乙','丙','丁'].map(name=>call(a,'join',{...settings,name}))];
  for(const p of group)call(p,'ready',{ready:true});
  call(a,'start');
  const match=rooms.rooms.get(a.code).match;
  for(const car of match.cars)assert.equal(contacts(car.state,match.map.grid,car.cfg).length,0,track+' spawn '+car.p.name);
  const drivers=match.cars.map(()=>createRouteDriver(match.map.route));
  for(let i=0;i<60*300&&!match.cars.every(c=>c.race.phase==='finished');i++){
    if(i%3===0)for(const [index,c] of match.cars.entries())c.p.input=drivers[index](c.state,c.race);
    match.tick();
  }
  for(const car of match.cars){
    assert.equal(car.race.phase,'finished',track+' finish '+car.p.name);
    assert.equal(car.race.resets,0,track+' resets '+car.p.name);
  }
  console.log(track,'4 cars x 2 laps',match.order().map(c=>c.race.elapsed.toFixed(2)));
  call(a,'close');
}
const clientOrigin='https://upsky0210.github.io';
const server=startServer(0,'127.0.0.1',{clientOrigin,publicHost:'race.example.org'});
try{
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  assert.match(await (await fetch(base+'/play.html')).text(),/name="kart-lan"/);
  assert.equal((await fetch(base+'/server/match.mjs')).status,404);
  const create=origin=>fetch(base+'/room',{method:'POST',headers:{'Content-Type':'application/json',origin},
    body:JSON.stringify({action:'create',...options,name:'甲'})});
  assert.equal((await create('https://other.invalid')).status,403);
  assert.equal((await fetch(base+'/healthz')).status,200);
  assert.equal((await create('https://race.example.org')).status,200);
  const preflight=await fetch(base+'/room',{method:'OPTIONS',headers:{origin:clientOrigin}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),clientOrigin);
  const guest=await (await create(clientOrigin)).json();
  assert.match(guest.code,/^\d{6}$/);
  const watch=token=>fetch(base+'/watch',{method:'POST',headers:{'Content-Type':'application/json',origin:clientOrigin},
    body:JSON.stringify({action:'watch',code:guest.code,token})});
  assert.equal((await watch('invalid')).status,400);
  const stream=await watch(guest.token);
  assert.match(stream.headers.get('Content-Type'),/ndjson/);
  const frame=JSON.parse(await stream.text());
  assert.equal(frame.self,guest.self);
  assert(!JSON.stringify(frame).includes(guest.token));
}finally{server.close();}
console.log('PASS M9 LAN rooms, controls, race, rematch, disconnection, spawns and HTTP');
