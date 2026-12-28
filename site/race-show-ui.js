import {getRacer,racerPortrait} from './racer-catalog.js?build=m43';
import {nextBend} from './race-show.js?build=m43';
const $=s=>document.querySelector(s);
export function chaseLabel(guide,order){
  if(!guide?.final)return '';
  if(guide.metres<=45)return '終點衝刺 · '+guide.metres+' 公尺';
  if(!order)return '最後一圈';
  const place=order.findIndex(o=>o.player);
  if(place===0)return '守住第一名';
  if(place<0)return '';
  const rival=order[place-1];
  return rival.done?'最後一圈':'追上'+getRacer(rival.id).name+' · 爭第 '+place+' 名';
}

export function installRaceShow(send,gates,route){
  document.body.insertAdjacentHTML('beforeend',`
    <section id="fly" hidden><div><strong></strong><span></span></div><button type="button">跳過巡覽 ›</button></section>
    <div id="roadCue" hidden><span></span><b></b></div>
    <div id="rub" hidden role="status"></div>
    <div id="finishFlag" hidden aria-hidden="true"><b>衝 線！</b></div>
    <div id="pass" role="status" hidden></div>`);
  $('#raceHud').insertAdjacentHTML('beforeend','<section id="order" title="排名與同一光門的通過時間差" hidden></section>');
  $('#countdown').insertAdjacentHTML('afterbegin','<div id="lamps" aria-hidden="true"><i></i><i></i><i></i></div>');
  $('.result-main').insertAdjacentHTML('afterbegin','<div id="recordBadge" hidden></div>');
  $('.result-laps').insertAdjacentHTML('afterend','<div id="stats"></div>');
  $('.result-board').insertAdjacentHTML('afterbegin','<div id="podium"></div>');
  $('#resultScreen').insertAdjacentHTML('afterbegin','<div id="confetti" aria-hidden="true"></div>');
  $('#fly strong').textContent=route.name||route.short;
  $('#fly button').onclick=()=>send('skipIntro');
  const road=$('#roadCue'),advice=road.querySelector('b'),bend=road.querySelector('span');
  const rub=$('#rub'),flag=$('#finishFlag');
  let lastPosition=0,until=0,session='',flagTimer;
  function clearFlag(){
    clearTimeout(flagTimer);flag.hidden=true;
    document.body.classList.remove('crossing');
  }
  function hide(){
    for(const id of ['fly','order','roadCue','pass','rub'])$('#'+id).hidden=true;
    document.body.classList.remove('touring');
  }
  function update(s){
    const r=s.race;
    if(!r||s.paused||!s.playing||r.phase==='finished'){hide();return;}
    if(session!==r.id){lastPosition=0;until=0;session=r.id;}
    if(!flag.hidden)clearFlag();
    const tour=s.intro>0;
    $('#fly').hidden=!tour;
    document.body.classList.toggle('touring',tour);
    if(tour){
      $('#fly span').textContent=s.intro>1.6?'賽道巡覽':s.order?'四車就位':'車手就位';
      $('#countdown').hidden=true;
    }
    const lit=r.phase==='racing'?3:4-Math.ceil(r.countdown);
    [...$('#lamps').children].forEach((l,i)=>l.classList.toggle('lit',i<lit));
    const racing=r.phase==='racing';
    const corner=racing&&!s.direction?.warning?nextBend(gates,r.expected,s.x,s.z):null;
    const cue=corner&&s.guide?.cue===0?1:s.guide?.cue;
    const sprint=s.guide?.final&&s.guide.metres<=45;
    const label=corner||(sprint?'🏁 '+s.guide.metres+' 公尺':null);
    road.hidden=!racing||r.elapsed<1.3||s.direction?.warning||(!label&&cue==null);
    bend.hidden=!label;
    bend.textContent=label||'';
    advice.hidden=cue==null;
    advice.textContent=['↑ 加速','！注意','↓ 減速'][cue]||'';
    road.dataset.cue=cue??'';
    road.classList.toggle('sprint',!!sprint);
    const hit=s.contact;
    rub.hidden=!hit||!racing||s.direction?.warning;
    if(!rub.hidden){
      rub.textContent=hit.kind==='scrape'?(hit.side>0?'左側擦撞':'右側擦撞'):hit.kind==='rear'?'後車碰撞':'碰到前車';
      rub.dataset.side=hit.kind==='scrape'&&hit.side>0?'left':'right';
    }
    $('#order').hidden=!s.order||!racing;
    if(s.order&&racing){
      const place=s.competition.position;
      if(lastPosition>place&&r.elapsed>1){
        until=r.elapsed+1.35;$('#pass').textContent='超車！ 第 '+place+' 名';
      }
      lastPosition=place;
      const chase=chaseLabel(s.guide,s.order);
      const html='<b class="'+(chase?'chasing':'')+'">'+(chase||'排名 · 同光門秒差')+'</b>'+s.order.map((v,i)=>{
        const gap=v.player?'你':v.gap===null?'—':(v.gap<0?'快 ':'慢 ')+Math.abs(v.gap).toFixed(1)+' 秒';
        return '<div class="'+(v.player?'mine':'')+'">'+(i+1)+'　'+getRacer(v.id).name+'<span>'+gap+'</span></div>';
      }).join('');
      if($('#order').innerHTML!==html)$('#order').innerHTML=html;
    }
    $('#pass').hidden=!racing||r.elapsed>=until||s.direction?.warning;
  }
  function finish(stats,competition,newBest){
    hide();clearFlag();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      flag.hidden=false;
      document.body.classList.add('crossing');
      flagTimer=setTimeout(clearFlag,1050);
    }
    $('#resultScreen .result-dialog').scrollTop=0;
    $('#recordBadge').hidden=!newBest;$('#recordBadge').textContent='★ 打破個人最佳！';
    $('#stats').innerHTML='<div>最高時速<strong>'+Math.round(stats.peak*3.6)+' km/h</strong></div><div>甩尾次數<strong>'+stats.drifts+' 次</strong></div>';
    const places=competition?[1,0,2]:[0];
    $('#podium').innerHTML='<h3>'+(competition?'🏆 衝線時排名':'🏁 計時挑戰')+'</h3><div class="steps">'+places.map(i=>{
      const v=stats.order[i],r=getRacer(v.id);
      return '<div class="place p'+i+'">'+racerPortrait(r)+'<strong>'+r.name+(v.player?'（你）':'')+'</strong><b>'+(competition?i+1:'完賽')+'</b></div>';
    }).join('')+'</div>';
    $('#confetti').replaceChildren();
    for(let i=0;i<48;i++){
      const flake=document.createElement('i');
      flake.style.cssText='left:'+((i*37)%100)+'%;background:'+['#ffdf49','#00b49b','#ff7054','#69bcff'][i%4]+';animation-delay:'+((i*17)%25)/20+'s';
      $('#confetti').append(flake);
    }
  }
  return {update,hide,finish,clearFlag};
}
