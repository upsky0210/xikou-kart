import assert from 'node:assert/strict';
import {once} from 'node:events';
import {startServer} from '../server/start.mjs';
import {Rooms} from '../server/rooms.mjs';
import {createRouteDriver} from '../site/route-driver.js';
import {classBoard,classCSV} from '../site/class-results.js';
import {newCup,ranking,recordStage,restore,awards,stops} from '../site/championship.js';

const c=newCup('橘子','cat','normal'),[a,b,d,e]=c.grid;
assert.equal(recordStage(c,'grand','1',1,c.grid),false);
assert.equal(recordStage(c,'field','1',1,[a,b,b,d]),false);
for(let i=0;i<4;i++){
  const order=i%2?[b,a,d,e]:c.grid;
  assert.ok(recordStage(c,stops[i],String(i),60000,order));
  assert.equal(recordStage(c,stops[i+1],String(i),60000,order),false);
}
assert.equal(ranking(c)[0].id,b);
assert.equal(ranking(c)[1].total,34);
assert.deepEqual(awards(c),['單站冠軍','四站完賽','站站上台']);
const saved=JSON.stringify({cup:c,seasons:1,titles:0,medals:awards(c)});
assert.deepEqual(restore(saved,c.name).cup,c);
assert.equal(restore(saved,'另一人').cup,null);
assert.equal(restore('{',c.name).cup,null);
const winner=newCup('綿綿','sheep','easy');
for(const track of stops)recordStage(winner,track,track,1,winner.grid);
assert.deepEqual(awards(winner).slice(-2),['校園總冠軍','全勝車王']);
console.log('PASS championship points, tiebreaks, saved races, uniqueness and trophies');

const rooms=new Rooms();
const settings={track:'field',laps:1,items:0};
let now=0;
const ctl=(action,args={})=>rooms.control({action,code:rooms.meet?.code,...args},now).meet;
const calls=(action,user,args={})=>rooms.handle({action,code:user.code,token:user.token,...args},now);
assert.throws(()=>ctl('create',{...settings,groups:11}));
const meet=ctl('create',{...settings,groups:2});
const join=(name,code=meet.code)=>calls('join',{code},{...settings,name});
const one=join('甲');
assert.equal(one.host,null);
assert.throws(()=>calls('close',one),/老師/);
assert.throws(()=>calls('start',one),/老師/);
assert.throws(()=>join('甲'),/暱稱/);
const users=[one,join('乙'),join('丙'),join('丁',meet.groups[1].code)];
assert.deepEqual(users.map(r=>r.group),[1,2,1,2]);
assert.equal(JSON.stringify(ctl('view')).includes('token'),false);
for(const r of users.slice(0,3))calls('ready',r,{ready:true});
assert.throws(()=>ctl('all'),/準備/);
assert.ok(ctl('view').groups.every(r=>r.phase==='waiting'));
calls('ready',users[3],{ready:true});ctl('all');
for(now=50;now<80000;now+=50){
  rooms.tick(now);
  for(const u of users){
    const match=rooms.rooms.get(u.code).match;
    const car=match.cars.find(c=>c.id===u.self);
    car.drive??=createRouteDriver(match.map.route);
    calls('input',u,{round:1,ackOnly:true,...car.drive(car.state,car.race)});
  }
  if(rooms.meet.results.length===4)break;
}
const summary=ctl('view');
assert.equal(summary.results.length,4);
assert.ok(summary.results.every(p=>p.ms>0&&p.place));
const table=classBoard(summary.results);
assert.equal(table.length,4);assert.ok(table[0].ms<=table.at(-1).ms);
console.log('PASS 2 simultaneous groups, 4 live pilots',table.map(r=>[r.name,r.ms]));
ctl('back',{group:1});
for(const u of [one,users[2]])calls('ready',u,{ready:true});
ctl('start',{group:1});ctl('stop',{group:1});
assert.equal(ctl('view').results.length,6);
assert.equal(classBoard(ctl('view').results).length,4);
const rows=[{name:'甲',ms:200},{name:'乙',ms:100},{name:'甲',ms:100},{name:'丙',ms:300}];
assert.deepEqual(classBoard(rows).map(r=>r.rank),[1,1,3]);
const csv=classCSV({settings,results:[...summary.results,{name:'=1,"x"',ms:null,status:'未完賽'}]},'操場');
assert.ok(csv.startsWith('\uFEFF')&&csv.includes('未完賽')&&csv.includes("'=1,"+'""x""'));
ctl('close');
assert.equal(rooms.rooms.size,0);assert.throws(()=>calls('poll',one));
console.log('PASS rematches, DNF, safe CSV, best times, shared ranks and cleanup');

const server=startServer(0,'127.0.0.1',{clientOrigin:'https://example.org'});
await once(server,'listening');
try{
  const url='http://127.0.0.1:'+server.address().port;
  const post=origin=>fetch(url+'/class',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"action":"view"}'});
  assert.equal((await post(url)).status,200);
  assert.equal((await post('https://example.org')).status,403);
  assert.match(await (await fetch(url+'/play.html')).text(),/kart-teacher/);
}finally{server.closeAllConnections();server.close();}
console.log('PASS teacher origin restrictions');
