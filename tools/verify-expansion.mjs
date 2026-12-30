import assert from 'node:assert/strict';
import {Rooms} from '../server/rooms.mjs';
import {createRouteDriver} from '../site/route-driver.js';
import {newEvent,stepEvent,resume,activities,questions} from '../site/event-core.js';
import {level,equip,readCollection,reward} from '../site/garage-core.js';
import {matrix} from '../site/qr.js';
import {ItemRace} from '../site/item-core.js';
import {createState} from '../site/drive-core.js';
import {DRIVE} from '../site/drive-config.js';

for(const [id,,,,link] of activities){
 if(link)continue;
 const s=newEvent(id,168);
 stepEvent(s,1/60,{});assert.equal(s.time,0);
 let pauses=0;
 for(let i=0;i<12000&&!s.end;i++){
   if(s.pause){
     const before=s.time;stepEvent(s,1,{throttle:true});assert.equal(s.time,before);
     if(s.pause==='quiz'){
       if(!pauses)assert.equal(resume(s,1-questions[s.next][3]),false);
       assert.ok(resume(s,questions[s.next][3]));
     }else assert.ok(resume(s));
     pauses++;
   }
   const diff=(s.targets[s.next]?.lane||0)-s.cars[0].lane;
   stepEvent(s,1/60,{throttle:true,left:diff>.08,right:diff<-.08});
 }
 assert.ok(s.end&&s.won,id+' '+s.end);
 if(id==='relay')assert.equal(pauses,1);
 if(id==='quiz')assert.equal(pauses,3);
 assert.equal(s.next,s.targets.length);
}
for(const id of ['milk','out']){
 const s=newEvent(id,168);
 for(let i=0;i<3000&&!s.end;i++)stepEvent(s,1/60,{throttle:i===0});
 assert.ok(s.end&&!s.won);
}
const s=newEvent('gem',168);
for(let i=0;i<300;i++)stepEvent(s,1/60,{throttle:true});
assert.equal(s.next,0);assert.match(s.tip,/錯過/);
const g=readCollection(null);
for(let i=0;i<4;i++)reward(g,'hare','field',1);
assert.equal(level(g),2);
for(const part of ['helmet','jersey','wheels'])assert.ok(equip(g,part,1));
assert.deepEqual(g,readCollection(JSON.stringify(g)));
const a={id:'one',state:createState({x:0,z:0,yaw:0}),cfg:DRIVE};
const items=new ItemRace({actors:[a],count:10});
assert.ok(items.give(a.id,'whistle'));assert.ok(items.give(a.id,'bus'));assert.ok(!items.give(a.id,'milk'));
a.state.itemEffects.water=1;
assert.ok(items.use(a.id));assert.equal(a.item,'bus');assert.equal(a.state.itemEffects.water,0);
for(let i=0;i<50;i++)items.update(.01);assert.ok(items.use(a.id));assert.ok(a.state.itemEffects.milk>0);
assert.ok(matrix('https://kart.example/play.html?join=123456').length>20);
console.log('PASS event results, missed targets, timeout, relay, quiz, equipment and 10-item FIFO');

function run(track,total){
 const rooms=new Rooms(),cfg={track,laps:1,items:0};
 let now=0;
 const command=(action,user={},data={})=>rooms.handle({action,code:user.code,token:user.token,...data},now);
 const users=[];
 if(track==='field'){
   const meet=rooms.control({action:'create',...cfg,groups:total/4},now).meet;
   for(let i=0;i<total;i++)users.push(command('join',meet,{...cfg,name:'車手'+i}));
 }else{
   users.push(command('create',{},{...cfg,name:'一號'}));
   for(let i=1;i<total;i++)users.push(command('join',users[0],{...cfg,name:'車手'+i}));
 }
 for(const u of users)command('ready',u,{ready:true});
 if(track==='field')rooms.control({action:'all',code:rooms.meet.code},now);
 else command('start',users[0]);
 for(now=50;now<240000;now+=50){
   rooms.tick(now);
   let finished=0;
   for(const u of users){
     const match=rooms.rooms.get(u.code).match;
     const car=match.cars.find(c=>c.id===u.self);
     let input={throttle:true};
     if(track==='field'){
       car.drive??=createRouteDriver(match.map.route);
       input=car.drive(car.state,car.race);
     }
     command('input',u,{round:1,ackOnly:true,...input});
     if(car.race.phase==='finished')finished++;
   }
   if(finished===total)break;
 }
 if(track==='field')assert.equal(rooms.meet.results.length,total);
 else{
   const view=command('poll',users[0]);
   assert.equal(view.game.cars.length,total);
   for(const c of view.game.cars)assert.ok(c.ms>0&&c.progress>0,JSON.stringify(c));
 }
 assert.ok(now<240000);
 console.log('PASS server simulation',track,total,'finished in',now,'ms of virtual time');
}
run('climb',4);
run('field',40);
