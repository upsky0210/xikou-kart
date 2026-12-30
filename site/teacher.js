import {ROUTES,world} from './track-config.js?build=m13';
import {carColor} from './online-config.js?build=m13';
import {formatTime} from './race-core.js?build=m13';
import {classCSV,classBoard} from './class-results.js?build=m13';

const $=s=>document.querySelector(s);
const time=ms=>formatTime(ms/1000);
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const set=(el,html)=>{if(el.dataset.last!==html){el.innerHTML=html;el.dataset.last=html;}};
for(let n=1;n<=10;n++)$('#groups').add(new Option(n+' 組 · 最多 '+n*4+' 人',n));
$('#groups').value='2';
for(const id of ['field','campus','courtyard','grand'])$('#track').add(new Option(ROUTES[id].short,id));

function draw(canvas,track,players){
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const pts=track.points.map(world),xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]);
  const x0=Math.min(...xs),z0=Math.min(...zs),dx=Math.max(...xs)-x0,dz=Math.max(...zs)-z0;
  const k=Math.min((w-68)/dx,(h-68)/dz);
  const at=(x,z)=>[(x-x0-dx/2)*k+w/2,(z-z0-dz/2)*k+h/2];
  ctx.fillStyle='#103746';ctx.fillRect(0,0,w,h);
  ctx.lineJoin='round';ctx.beginPath();
  for(const p of pts)ctx.lineTo(...at(...p));
  ctx.strokeStyle='#90b4bc';ctx.lineWidth=17;ctx.stroke();
  ctx.strokeStyle='#244f5d';ctx.lineWidth=10;ctx.stroke();
  const [x,y]=at(...pts[0]);ctx.fillStyle='white';ctx.fillRect(x-5,y-18,10,36);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 30px sans-serif';
  const placed=[];
  for(const p of players){
    if(p.out||!Number.isFinite(p.x))continue;
    const [x,y]=at(p.x,p.z);
    // Separate nearby numbers at the grid while keeping a line to the true position.
    let marker;
    for(const radius of [0,52,104,156]){
      for(let i=0;i<12;i++){
        const angle=i*Math.PI/6,mx=x+Math.cos(angle)*radius,my=y+Math.sin(angle)*radius;
        if(mx<25||mx>w-25||my<25||my>h-25||placed.some(q=>Math.hypot(mx-q[0],my-q[1])<50))continue;
        marker=[mx,my];break;
      }
      if(marker)break;
    }
    const xy=marker||[x,y];
    placed.push(xy);
    ctx.fillStyle=ctx.strokeStyle=carColor(p.number);
    ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(...xy);ctx.stroke();
    ctx.beginPath();ctx.arc(...xy,23,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#103746';ctx.fillText(p.number,...xy);
  }
}

let meet,timer,busy=false,actionError='';
function render(next){
  if(next?.code!==meet?.code){
    $('#rooms').replaceChildren();
    if(next)import('./invite.js').then(({showCodes})=>showCodes($('#codes'),next.code));
    else $('#codes').replaceChildren();
  }
  meet=next;
  $('#setup').hidden=!!meet;$('#meet').hidden=!meet;
  if(!meet)return;
  const {settings,groups,results}=meet,track=ROUTES[settings.track];
  $('#code').textContent=meet.code;
  const count=groups.reduce((sum,r)=>sum+r.players.filter(p=>!p.out).length,0);
  $('#summary').textContent=[track.short,settings.laps+' 圈',settings.items?settings.items+' 種道具':'純競速',groups.length+' 組',count+' 人'].join(' · ');
  const waiting=groups.filter(g=>g.phase==='waiting'&&g.players.length);
  $('#all').disabled=!waiting.length||!waiting.every(g=>g.ready);
  for(const g of groups){
    let card=$('#group'+g.group);
    if(!card){
      card=document.createElement('article');card.id='group'+g.group;
      card.innerHTML='<h3>第 '+g.group+' 組　房號 '+g.code+'</h3><div class="phase"></div><canvas width="660" height="420" aria-label="即時車位圖"></canvas><ol></ol><div class="actions"></div>';
      $('#rooms').append(card);
    }
    const wait=g.phase==='waiting',live=g.phase==='race',canvas=card.querySelector('canvas');
    card.querySelector('.phase').textContent=wait?'已準備 '+g.players.filter(p=>p.ready).length+' 人　已加入 '+g.players.length+'／4 人':
      '第 '+g.round+' 場　'+(live?'比賽中 '+formatTime(g.time):'已結束');
    canvas.hidden=!live;
    if(live)draw(canvas,track,g.players);
    set(card.querySelector('ol'),g.players.map((p,i)=>{
      const label=p.ms!=null?time(p.ms):p.out?'離開':p.offline?'斷線':wait?(p.ready?'已準備':'等待中'):live?'通過 '+p.progress+' 門':'未完賽';
      return '<li>'+(wait?'':(i+1)+'.')+'<i style="background:'+carColor(p.number)+'">'+p.number+'</i><strong>'+esc(p.name)+'</strong><span>'+label+'</span>'+
        (wait?'<button class="sub" data-act="kick" data-id="'+p.id+'">移除</button>':'')+'</li>';
    }).join('')||'<li>等待車手加入</li>');
    set(card.querySelector('.actions'),wait?'<button data-act="start" '+(g.ready?'':'disabled')+'>本組出發</button>':
      live?'<button class="sub" data-act="stop">提前結束本組</button>':'<button data-act="back">本組再戰</button>');
  }
  set($('#board'),classBoard(results).map(r=>'<li><i>'+r.rank+'</i><strong>'+esc(r.name)+'</strong><span>第 '+r.group+' 組</span><b>'+time(r.ms)+'</b></li>').join('')||'<li>各組結束後，完賽成績會列在這裡。</li>');
  $('#csv').disabled=!results.length;
}
async function request(action='view',args={}){
  if(busy){
    if(action!=='view')actionError='更新中，請稍後再按一次。';
    return;
  }
  busy=true;clearTimeout(timer);
  if(action!=='view')actionError='';
  try{
    const res=await fetch('class',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,code:meet?.code,...args}),signal:AbortSignal.timeout(4000)});
    if(res.status===403||res.status===404)throw Error('請在主機電腦用 127.0.0.1 開啟教師控制台。');
    const data=await res.json();
    if(!res.ok){actionError=data.error;throw Error(actionError);}
    render(data.meet);$('#warning').textContent=actionError;
  }catch(err){$('#warning').textContent=err.message||'請檢查連線。';}
  finally{busy=false;timer=setTimeout(()=>request(),meet?.groups.some(g=>g.phase==='race')?300:1200);}
}
$('#create').onsubmit=e=>{
  e.preventDefault();request('create',{groups:+$('#groups').value,track:$('#track').value,laps:+$('#laps').value,items:+$('#items').value});
};
$('#all').onclick=()=>request('all');
$('#close').onclick=()=>{if(confirm('結束後所有小組將離房，成績會清除。已匯出需要的紀錄了嗎？'))request('close');};
$('#rooms').onclick=e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  if(['stop','kick'].includes(b.dataset.act)&&!confirm('確定要'+b.textContent+'嗎？'))return;
  request(b.dataset.act,{group:Number(b.closest('article').id.slice(5)),id:b.dataset.id});
};
$('#csv').onclick=()=>{
  const url=URL.createObjectURL(new Blob([classCSV(meet,ROUTES[meet.settings.track].short)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='溪口卡丁車-班級成績-'+meet.code+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
};
request();
