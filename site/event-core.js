// Distances are in metres. Lane offsets are positive on the driver's left.
export const activities=[
 ['sky','屋頂空中賽','戶外高架路線，飛過金色加速環','campus-final'],
 ['reverse','操場逆向賽','逆向繞操場，靠左切進青色捷徑','field'],
 ['after','放學快線','校門出發，穿過操場再飛越中庭','courtyard'],
 ['sprint','地下室衝刺','南北地下室計時，回到一樓','grand','campus-b1&sprint=1'],
 ['tour','全校盃・四樓舞台','50 光門，經南北地下室與教室走廊','campus-final','campus-final'],
 ['team','雙人組隊賽','你和電腦隊友合計名次積分','field'],
 ['out','末位淘汰賽','跑三圈，每圈淘汰最後一名','field'],
 ['relay','雙棒接力賽','每棒一圈，換人接手對抗電腦','courtyard'],
 ['milk','限時送牛奶','25 秒內把牛奶送到三個站點','field'],
 ['book','作業快遞','收齊三本作業，再送到辦公室','campus'],
 ['gem','校園尋寶','左右換道，收集五顆寶石','courtyard'],
 ['pet','迷路的小動物','跟著腳印，帶小動物回家','field'],
 ['map','校園定向','沿放學快線依序打卡','grand'],
 ['quiz','溪口小學堂','停靠三座問答站，答對才能繼續','campus-final'],
 ['free','自由探索','開車逛校園，選擇起點自由試駕','campus','walk']
];
export const questions=[
 ['我們在哪一所學校比賽？','溪口國小','山谷國小',0],
 ['全校盃的終點舞台在幾樓？','二樓','四樓',1],
 ['要回到上一個安全位置，鍵盤按哪一個鍵？','R','W',0]
];
const tasks={
 milk:['🥛','操場入口','司令台','跑道出口'],
 book:['📘','作業一','作業二','作業三','辦公室'],
 gem:['💎','紅寶石','藍寶石','綠寶石','黃寶石','紫寶石'],
 pet:['🐾','第一串腳印','第二串腳印','接小狗上車','送小狗回家'],
 map:['🚩','操場東側','操場北側','中庭','校門'],
 quiz:['❓','校名','樓層','操作']
};
export function checkpoints(id){
 const [icon,...names]=tasks[id]||[];
 return names.map((label,i)=>({
   label, icon:id==='pet'&&i>=2?['🐶','🏡'][i-2]:id==='book'&&i===3?'🏫':icon,
   t:id==='map'?[.19,.38,.68,.95][i]:(i+.72)/(names.length+.24),
   lane:['quiz','map'].includes(id)?0:([1,-1,0,-1,1][i])*1.85
 }));
}
export const split=.115, merge=.32;
export function newEvent(id,length){
 const targets=checkpoints(id),solo=targets.length>0;
 const count=solo?1:id==='relay'?2:4;
 const cars=Array.from({length:count},(_,i)=>({d:i<2?0:-3,lane:solo?0:i%2?-1.35:1.35,speed:0,out:false,cut:false,boost:0}));
 return {id,length,targets,cars,laps:id==='out'?3:id==='relay'?2:1,lap:1,time:0,next:0,
   started:false,pause:'',end:'',tip:'',until:0,won:false};
}
export const order=s=>s.cars.map((c,i)=>i).filter(i=>!s.cars[i].out).sort((a,b)=>(s.cars[a].finish??Infinity)-(s.cars[b].finish??Infinity)||s.cars[b].d-s.cars[a].d);
function tip(s,text){s.tip=text;s.until=s.time+1.35;}
function done(s,won,text){s.end=text;s.won=won;}
export function resume(s,answer){
 if(s.pause==='quiz'){
   if(answer!==questions[s.next][3]){s.time+=2;return false;}
   s.next++;
 }else if(s.pause!=='relay')return false;
 s.pause='';return true;
}
export function stepEvent(s,dt,key={}){
 if(s.end||s.pause||(!s.started&&!key.throttle))return;
 s.started=true;s.time+=dt;
 const {id,cars,length:L}=s,me=cars[0],target=s.targets[s.next];
 if(id==='milk'&&s.time>25)return done(s,false,'時間到！再試一次');
 for(let i=0;i<cars.length;i++){
   const c=cars[i];if(c.out||c.d>=s.laps*L)continue;
   const base=Math.floor(c.d/L)*L,prev=(c.d-base)/L;
   if(!i){
     const dir=key.left?1:key.right?-1:0;
     if(dir)c.lane=Math.max(-2.65,Math.min(2.65,c.lane+dir*5.5*dt));
     else c.lane*=Math.exp(-dt*.42);
   }
   const speed=i?[0,10.65,9.25,10][i]:key.brake?0:key.throttle?(Math.abs(c.lane)>2.5?7:11.6):0;
   const goal=speed+(c.boost>0&&speed?6:0);
   c.boost=Math.max(0,c.boost-dt);
   c.speed+=Math.max(-(key.brake&&!i?24:10)*dt,Math.min(goal-c.speed,dt*10));
   c.d+=dt*c.speed*(c.cut?1.22:1);
   if(c.d>=s.laps*L)c.finish=s.time-(c.d-s.laps*L)/Math.max(.01,c.speed);
   const t=(c.d-base)/L;
   if(prev<split&&t>=split&&!s.targets.length&&c.lane>1){
     c.cut=true;if(!i)tip(s,'走捷徑！');
   }
   if(t>=merge)c.cut=false;
   if(prev<.61&&t>=.61&&!s.targets.length&&Math.abs(c.lane)<1.4){
     c.boost=1.9;if(!i)tip(s,'穿環加速！');
   }
 }
 if(target&&me.d>=target.t*L){
   if(id==='quiz'){s.pause='quiz';me.speed=0;return;}
   if(Math.abs(me.lane-target.lane)>1.42){
     me.d=target.t*L-9;me.speed=0;tip(s,'錯過了！對準標記再出發');return;
   }
   s.next++;tip(s,'✓ '+target.label);
 }
 const ranks=order(s);
 if(id==='out'){
   // Knock out the last car when the penultimate one crosses.
   const cut=ranks.at(-1);
   if(cars[ranks.at(-2)].d>=s.lap*L){
     cars[cut].out=true;s.lap++;
     if(!cut)return done(s,false,'本圈淘汰 · 第 '+ranks.length+' 名');
     if(ranks.length===2)return done(s,true,'最後倖存！冠軍');
     tip(s,'一車淘汰 · 剩 '+(ranks.length-1)+' 車');
   }
   return;
 }
 if(id==='relay'&&s.lap===1&&me.d>=L){
   s.lap=2;s.pause='relay';me.speed=0;cars[1].speed=0;return;
 }
 if(me.d<s.laps*L)return;
 if(s.targets.length)return done(s,s.next===s.targets.length,'任務完成！');
 const place=ranks.indexOf(0)+1;
 if(id==='team'){
   // Wait for all four finish times so teammates cannot gain points from provisional places.
   if(cars.some(c=>c.d<L))return;
   const scores=[5,3,2,1],a=scores[place-1]+scores[ranks.indexOf(2)],b=11-a;
   return done(s,a>b,(a>b?'藍隊獲勝':'紅隊獲勝')+' · 藍 '+a+' 比 '+b+' 紅');
 }
 done(s,place===1,(id==='relay'?'接力完賽':'衝線')+' · 第 '+place+' 名');
}
