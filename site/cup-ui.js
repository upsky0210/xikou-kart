import {newCup,ranking,recordStage,restore,awards,stops,points} from './championship.js?build=m12';
import {ROUTES} from './track-config.js?build=m12';
import {getRacer,racerPortrait} from './racer-catalog.js?build=m12';
import {formatTime} from './race-core.js?build=m12';

const $=s=>document.querySelector(s);
export function installCup({storage,qa,profile,launch,track,laps,items}){
  const key='kart.cup.1.'+(qa?'test.':'live.');
  const dialog=$('#cup'),open=$('#openCup'),play=$('#cupPlay');
  let data,owner,stage=null,source;
  function load(){
    owner=profile().name;
    try{source=storage?.getItem(key+owner);}catch{source=null;}
    data=restore(source,owner);
  }
  function save(){
    try{
      if(!storage||storage.getItem(key+owner)!==source)return false;
      const value=JSON.stringify(data);
      storage.setItem(key+owner,value);source=value;return true;
    }catch{return false;}
  }
  function render(message=''){
    const cup=data.cup||newCup(owner,profile().driver,profile().difficulty);
    const i=cup.results.length,done=i===stops.length,rows=ranking(cup),top=rows[0].id;
    $('#cupOwner').textContent=owner+' · '+getRacer(cup.driver).name+' · '+({easy:'輕鬆',normal:'標準',hard:'挑戰'})[cup.difficulty];
    $('#cupTitle').textContent=done?'🏆 '+(top===cup.driver?'你是校園總冠軍！':getRacer(top).name+' 奪冠'):'校園錦標賽';
    $('#cupStops').innerHTML=stops.map((id,k)=>{
      const r=cup.results[k];
      return '<div class="'+(k===i?'next':k<i?'played':'')+'">'+ROUTES[id].short+'<small>'+
        (r?'第 '+(r.order.indexOf(cup.driver)+1)+' 名 · '+formatTime(r.ms/1000):k===i?'下一站':'第 '+(k+1)+' 站')+'</small></div>';
    }).join('');
    $('#cupRows').innerHTML=rows.map((row,j)=>'<tr class="'+(row.id===cup.driver?'self':'')+'"><td>'+(i?j+1:'–')+
      '</td><td>'+racerPortrait(getRacer(row.id))+(row.id===cup.driver?'你':getRacer(row.id).name)+'</td>'+
      stops.map((_,k)=>'<td>'+(points[row.places[k]]??'–')+'</td>').join('')+'<td>'+row.total+'</td></tr>').join('');
    $('#cupCase').textContent='🏆 '+data.titles+' 座獎盃　·　完賽 '+data.seasons+' 季';
    $('#cupMedals').textContent=data.medals.length?'已解鎖　'+data.medals.join('　／　'):'挑戰單站冠軍、四站完賽、站站上台與全勝車王';
    $('#cupAlert').textContent=message;
    play.textContent=done?'開始新賽季':'第 '+(i+1)+' 站　'+ROUTES[stops[i]].short+'　›';
    $('#cupFresh').hidden=!data.cup||done;
    $('#cupChange').hidden=!$('#resultScreen').hidden;
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  open.onclick=()=>{load();render();};
  $('#cupClose').onclick=()=>dialog.close();
  $('#cupChange').onclick=()=>{
    dialog.close();
    const field=$('#playerName');
    field.scrollIntoView({block:'center'});field.focus();field.select();
  };
  $('#cupFresh').onclick=()=>{
    if(!confirm('重開本季會清除這一季的積分，已取得的獎盃和成就會保留。確定重開？'))return;
    data.cup=newCup(owner,profile().driver,profile().difficulty);
    if(!save()){load();render('無法更新進度，請確認儲存空間或其他分頁。');return;}
    render();
  };
  play.onclick=()=>{
    if(!data.cup||data.cup.results.length===stops.length)data.cup=newCup(owner,profile().driver,profile().difficulty);
    if(!save()){load();render('無法儲存或進度已變更，請確認瀏覽器可儲存資料並避免同時開兩局。');return;}
    const cup=data.cup,next=stops[cup.results.length];
    if(next!==track||laps!==1||items){
      const url=new URL(location.href);
      for(const [k,v] of Object.entries({track:next,laps:1,items:0,mode:'duel',difficulty:cup.difficulty}))url.searchParams.set(k,v);
      try{sessionStorage.setItem(key+'launch',JSON.stringify({owner,next}));}
      catch{render('請允許分頁儲存，再切換到下一站。');return;}
      location.assign(url);return;
    }
    stage=next;dialog.close();launch(cup);
  };
  return {
    ready(){
      open.disabled=false;
      let ticket;
      try{ticket=JSON.parse(sessionStorage.getItem(key+'launch'));sessionStorage.removeItem(key+'launch');}catch{}
      if(!ticket||ticket.next!==track||document.querySelector('dialog[open]'))return;
      $('#playerName').value=ticket.owner;
      load();
      if(data.cup&&stops[data.cup.results.length]===track&&laps===1&&!items)play.click();
    },
    cancel(){stage=null;},
    finish(record,awardsData){
      if(!stage)return;
      stage=null;
      const cup=data.cup,order=awardsData?.order?.map(r=>r.id);
      if(!recordStage(cup,track,record.id,record.totalMs,order)){render('未能核對名次，請重跑本站。');return;}
      const badges=awards(cup);
      if(cup.results.length===stops.length){
        data.seasons++;
        if(ranking(cup)[0].id===cup.driver)data.titles++;
      }
      const unlocked=badges.filter(m=>!data.medals.includes(m));
      data.medals.push(...unlocked);
      if(!save()){load();render('本站未存入積分，請確認其他分頁和儲存空間。');return;}
      render('本站 +'+points[order.indexOf(cup.driver)]+' 分'+(unlocked.length?'　新成就 · '+unlocked.join('、'):''));
    }
  };
}
