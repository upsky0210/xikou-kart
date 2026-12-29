import {ROUTES,lengthMetres} from './track-config.js?build=m4';
import {ROUTE_ID,LAPS,ITEMS_ENABLED,ITEM_COUNT} from './session-config.js?build=m4';
import {cleanName,formatTime} from './race-core.js?build=m4';
import {GHOST_KEY} from './ghost-core.js?build=m4';
import {CURRENT_LEADERBOARD_KEY,readLeaderboard} from './leaderboard.js?build=m4';

const courses=[
  ['field','入門','寬敞直道，練習過彎'],
  ['courtyard','進階','穿過拱門，沿坡道進入中庭'],
  ['campus','進階','繞過校舍，挑戰西側窄道'],
  ['grand','挑戰','地面環線，串聯操場、校舍和中庭']
];
const $=s=>document.querySelector(s);
function record(id,storage,qa){
  const name=cleanName($('#playerName').value);
  const edition=ITEMS_ENABLED?'items'+ITEM_COUNT+'-v1':id==='grand'?'tour-v1':id==='courtyard'?'arcade-open-v1':'arcade-v2';
  const scope='.'+id+'.'+edition+'.laps'+LAPS+(qa?'.qa':'');
  try{
    const times=readLeaderboard(storage,CURRENT_LEADERBOARD_KEY+scope).rows.filter(r=>r.name===name).map(r=>r.totalMs);
    if(!ITEMS_ENABLED){
      const ghost=JSON.parse(storage?.getItem(GHOST_KEY+scope+':'+encodeURIComponent(name))||'null');
      if(ghost?.name===name&&Number.isInteger(ghost.totalMs)&&ghost.totalMs>0)times.push(ghost.totalMs);
    }
    const personal=Number(storage?.getItem(CURRENT_LEADERBOARD_KEY+scope+'.personal.'+encodeURIComponent(name)));
    if(personal>0)times.push(personal);
    if(times.length)return formatTime(Math.min(...times)/1000);
  }catch{}
  return '尚無紀錄';
}
function drawMap(canvas,route){
  const {points,courtyardRange}=route;
  canvas.setAttribute('aria-label',route.short+'路線圖'+(courtyardRange?'，黃色為中庭段':''));
  const ctx=canvas.getContext('2d'),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const scale=Math.min(178/w,106/h);
  function path(list,color){
    ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=8;ctx.strokeStyle=color;ctx.beginPath();
    for(const [u,v] of list)ctx.lineTo(100+(u-x-w/2)*scale,65+(v-y-h/2)*scale);
    ctx.stroke();
  }
  path(points,route.id==='campus'?'#69f5da':courtyardRange?'#ccb3ff':'#fff');
  if(courtyardRange)path(points.slice(...courtyardRange),'#ffdc48');
  ctx.fillStyle='#fff';ctx.beginPath();
  ctx.arc(100+(xs[0]-x-w/2)*scale,65+(ys[0]-y-h/2)*scale,10,0,2*Math.PI);ctx.fill();
}
export function installPit({storage,QA}){
  const dialog=$('#tracks'),garage=$('#garageBox');
  $('#exitHelp').onclick=()=>$('#closeHelp').click();
  $('#pitSettings').onclick=()=>{$('#help').click();$('#helpScreen .dialog').scrollTop=0;};
  $('#moreGarage').onclick=()=>garage.showModal();
  for(const el of document.querySelectorAll('[data-close],#previewKart,#previewCampus,#itemPractice'))el.addEventListener('click',()=>el.closest('dialog').close());
  for(const [id,level,note] of courses){
    const route=ROUTES[id],name=route.short,info=Math.round(lengthMetres(route.points))+' 公尺 · '+level;
    const src='tracks/'+id+'.jpg',selected=id===ROUTE_ID;
    if(selected){
      $('#trackThumb').src=src;$('#trackTitle').textContent=name;$('#trackInfo').textContent=info;
    }
    const card=document.createElement('button');card.className='course';card.dataset.route=id;
    card.setAttribute('aria-pressed',String(selected));
    card.innerHTML='<div class="scene"><img alt="'+name+'實景" src="'+src+'"><canvas width="200" height="130" aria-label="路線圖"></canvas></div><div class="courseText"><strong>'+name+'</strong><b>'+info+'</b><p>'+note+'</p><small></small></div>';
    drawMap(card.querySelector('canvas'),route);
    card.onclick=()=>{
      dialog.close();
      if(selected)return;
      $('#trackSelect').value=id;$('#trackSelect').dispatchEvent(new Event('change'));
    };
    $('#routes').append(card);
  }
  $('#pickTrack').onclick=()=>{
    for(const card of dialog.querySelectorAll('button.course'))card.querySelector('small').textContent=LAPS+' 圈最佳　'+record(card.dataset.route,storage,QA);
    dialog.showModal();dialog.scrollTop=0;
    dialog.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  };
}
