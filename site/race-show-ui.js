import {getRacer,racerPortrait} from './racer-catalog.js?build=m43';
import {nextBend} from './race-show.js?build=m43';
const $=s=>document.querySelector(s);
export function installRaceShow(send,gates,route){
  document.body.insertAdjacentHTML('beforeend',`
    <section id="fly" hidden><div><strong></strong><span></span></div><button type="button">跳過巡覽 ›</button></section>
    <div id="bend" hidden></div>
    <div id="pass" role="status" hidden></div>`);
  $('#raceHud').insertAdjacentHTML('beforeend','<section id="order" hidden></section>');
  $('#countdown').insertAdjacentHTML('afterbegin','<div id="lamps" aria-hidden="true"><i></i><i></i><i></i></div>');
  $('.result-main').insertAdjacentHTML('afterbegin','<div id="recordBadge" hidden></div>');
  $('.result-laps').insertAdjacentHTML('afterend','<div id="stats"></div>');
  $('.result-board').insertAdjacentHTML('afterbegin','<div id="podium"></div>');
  $('#resultScreen').insertAdjacentHTML('afterbegin','<div id="confetti" aria-hidden="true"></div>');
  $('#fly strong').textContent=route.name||route.short;
  $('#fly button').onclick=()=>send('skipIntro');
  let lastPosition=0,until=0,session='';
  function hide(){
    for(const id of ['fly','order','bend','pass'])$('#'+id).hidden=true;
    document.body.classList.remove('touring');
  }
  function update(s){
    const r=s.race;
    if(!r||s.paused||!s.playing||r.phase==='finished'){hide();return;}
    if(session!==r.id){lastPosition=0;until=0;session=r.id;}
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
    $('#bend').hidden=!corner||r.elapsed<1.3;
    if(corner)$('#bend').textContent=corner;
    $('#order').hidden=!s.order||!racing;
    if(s.order&&racing){
      const place=s.competition.position;
      if(lastPosition>place&&r.elapsed>1){
        until=r.elapsed+1.35;$('#pass').textContent='超車！ 第 '+place+' 名';
      }
      lastPosition=place;
      const html='<b>排名 · 同光門秒差</b>'+s.order.map((v,i)=>{
        const gap=v.player?'你':v.gap===null?'—':(v.gap<0?'快 ':'慢 ')+Math.abs(v.gap).toFixed(1)+' 秒';
        return '<div class="'+(v.player?'mine':'')+'">'+(i+1)+'　'+getRacer(v.id).name+'<span>'+gap+'</span></div>';
      }).join('');
      if($('#order').innerHTML!==html)$('#order').innerHTML=html;
    }
    $('#pass').hidden=!racing||r.elapsed>=until||s.direction?.warning;
  }
  function finish(stats,competition,newBest){
    hide();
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
  return {update,hide,finish};
}
