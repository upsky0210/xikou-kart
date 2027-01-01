import {ROUTES} from './track-config.js?build=m99';
import {getRacer,racerPortrait} from './racer-catalog.js?build=m99';
import {formatTime} from './race-core.js?build=m99';
import {carColor} from './online-config.js?build=m99';
import {roomLink} from './room-link.js?build=m99';

const $=s=>document.querySelector(s);
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const title=id=>id==='climb'?'四樓直達賽':ROUTES[id].short;
const mode=s=>title(s.track)+' · '+s.laps+' 圈 · '+(s.items?s.items+' 種道具':'競速');
const badge=p=>'<span class="raceNo" style="background:'+carColor(p.number)+'">'+p.number+'</span>';
const same=(a,b)=>['track','laps','items'].every(k=>a[k]===b[k]);
function podium(cars){
  const top=cars.filter(p=>p.ms!=null).slice(0,3);
  if(!top.length)return '<p>本場無人完賽</p>';
  return '<div class="lanPodium" aria-label="頒獎台">'+top.map((p,i)=>
    '<article>'+racerPortrait(getRacer(p.driver))+'<strong>'+escape(p.name)+'</strong><b>'+formatTime(p.ms/1000)+'</b><div>'+['🥇 冠軍','🥈 亞軍','🥉 季軍'][i]+'</div></article>').join('')+'</div>';
}

export function installLan({settings,profile,input,begin,frame,end,unlock,endpoint}){
  const link=roomLink(endpoint),key='kart.room.v2.'+endpoint;
  const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./lan.css'+new URL(import.meta.url).search,import.meta.url);document.head.append(css);
  if($('meta[name="kart-teacher"]'))$('.meetLinks').insertAdjacentHTML('beforeend','<a href="teacher.html" target="_blank" rel="noopener">班級競賽</a>');
  $('.pitbody').insertAdjacentHTML('afterbegin','<button type="button" id="openLan" disabled>連線競賽　2～4 人 ›</button>');
  document.body.insertAdjacentHTML('beforeend',`
    <dialog id="lan" aria-labelledby="lanTitle">
      <header><h2 id="lanTitle">連線競賽</h2><button data-do="leave">關閉</button></header>
      <p id="lanError" role="alert"></p>
      <form id="lanForm">
        <p id="lanCourse"></p>
        <a id="lanClimb" href="play.html?track=climb&amp;laps=1">四樓直達賽（不經地下室） ›</a>
        <label>車手暱稱<input id="lanName" maxlength="16" autocomplete="off" placeholder="請用暱稱，不填本名"></label>
        <button type="button" data-do="create" class="go">建立房間</button>
        <label>加入班級或同學的房間<input id="lanCode" maxlength="6" inputmode="numeric" placeholder="6 位班級碼或房號"></label>
        <button type="submit" data-do="join">加入房間</button>
        <p>班級碼自動分組，房號指定小組。加入後自動切換賽道。短暫斷線時會保留車位 30 秒。</p>
      </form>
      <section id="lanRoom"></section>
      <details id="lanInvite" hidden><summary>掃碼加入房間</summary><div></div></details>
    </dialog>
    <aside id="lanLive" hidden><b></b> <small></small><div></div></aside>
    <nav id="lanActions" hidden><button id="lanStop">結束本場</button><button id="lanExit">退出</button></nav>
    <div id="lanRetry" role="status" hidden></div>`);
  const dialog=$('#lan'),form=$('#lanForm'),box=$('#lanRoom'),live=$('#lanLive');
  let room=null,auth=null,running=false,timer,busy=false,epoch=0,reset=false,use=false,lastRender='';
  let pending=null,seq=0,rtt=0,lost=0,lastOK=0,redirecting=false;
  const error=text=>$('#lanError').textContent=text;
  const player=()=>room.players.find(o=>o.id===room.self);
  function remember(value){
    try{if(value)sessionStorage.setItem(key,JSON.stringify(value));else sessionStorage.removeItem(key);return true;}
    catch{return false;}
  }
  function stopRace(){
    link.stop();
    if(running){running=false;end();}
    document.body.classList.remove('online');live.hidden=$('#lanActions').hidden=true;
    reset=use=false;
    if(pending?.action==='input')pending=null;
  }
  function clear(){
    clearTimeout(timer);epoch++;pending=null;room=auth=null;lastRender='';busy=false;
    lost=lastOK=seq=rtt=0;$('#lanRetry').hidden=true;remember(null);
    stopRace();
  }
  const invite=$('#lanInvite');
  $('#lanClimb').hidden=settings.track==='climb';
  dialog.addEventListener('close',()=>{if(!running&&!auth&&!redirecting&&settings.track==='climb')location.replace('play.html');});
  function show(reason=''){
    invite.hidden=true;
    form.hidden=false;box.replaceChildren();error(reason);
    $('#lanTitle').textContent='連線競賽';$('#lan header button').textContent='關閉';
    $('#lanCourse').textContent=getRacer(profile().driver).name+' · '+mode(settings);
    $('#lanName').value=$('#playerName').value;
    if(!dialog.open)dialog.showModal();
  }
  function exit(){
    if(auth)link.leave(auth);
    clear();dialog.close();
  }
  function switchCourse(s,join){
    if(!remember(join||auth)){
      clear();show('這台裝置無法保留房間，請先改選「'+title(s.track)+'」再加入。');return;
    }
    const u=new URL(location.href);
    for(const [k,v] of Object.entries({track:s.track,laps:s.laps,mode:s.items?'items':'duel',items:s.items?1:0,itemset:s.items||8}))u.searchParams.set(k,v);
    redirecting=true;link.stop();location.replace(u.href);
  }
  function showRoom(){
    const host=room.host===room.self,people=room.players.filter(o=>!o.out);
    const wait=room.phase==='waiting',mine=player(),done=room.phase==='results';
    const results=room.game?.cars||[];
    invite.hidden=!wait;
    if(wait&&invite.dataset.code!==room.code){
      invite.dataset.code=room.code;
      import('./invite.js').then(({showCodes})=>showCodes(invite.querySelector('div'),invite.dataset.code));
    }
    form.hidden=true;
    $('#lanTitle').textContent=wait?(room.group?'第 '+room.group+' 組 · ':'')+'房號 '+room.code:done?'本場成績':'已衝線 · 等待其他車手';
    $('#lan header button').textContent='離開房間';
    const rows=wait?people:results;
    const ranking=rows.map((p,i)=>{
      const offline=people.find(o=>o.id===p.id)?.offline;
      const status=p.ms!=null?formatTime(p.ms/1000):p.out?'已離開':done?'未完賽':offline?'重新連線中':wait?(p.ready?'準備好了':'等待準備'):'比賽中';
      const kick=wait&&host&&p.id!==room.self?'<button data-do="kick" data-id="'+p.id+'">移除</button>':'';
      return '<li>'+(wait?'':p.ms!=null?'第 '+(i+1)+' 名':'')+badge(p)+racerPortrait(getRacer(p.driver))+'<strong>'+escape(p.name)+(p.id===room.self?'（你）':'')+(p.id===room.host?' ★':'')+'</strong><b>'+status+'</b>'+kick+'</li>';
    }).join('');
    const ok=people.length>=2&&people.every(p=>p.ready&&!p.offline);
    const board=room.board?.length?'<h3>本房同賽道最佳成績</h3><ol>'+room.board.map(r=>'<li><strong>'+escape(r.name)+'</strong>'+formatTime(r.ms/1000)+'</li>').join('')+'</ol>':'';
    const tracks=['field','campus','courtyard','grand',...(!room.group&&settings.laps===1&&!settings.items?['climb']:[])].filter(id=>id!==settings.track)
      .map(id=>'<button data-do="back" data-track="'+id+'">'+title(id)+'</button>').join('');
    const again='<div class="lanAgain"><button data-do="back" class="go">原賽道再戰</button><details><summary>換賽道</summary>'+tracks+'</details></div>';
    const html='<p>'+mode(room.settings)+'　'+people.length+'/4 人</p>'+(done?podium(results):'')+
      (done&&host?again:'')+'<ol>'+ranking+'</ol>'+
      (wait?'<button data-do="ready" class="go">'+(mine.ready?'取消準備':'我準備好了')+'</button>':'')+
      (host?(wait?'<button data-do="start" '+(ok?'':'disabled')+'>全員出發</button><button data-do="lock">'+(room.locked?'開放加入':'鎖住房間')+'</button>':done?'':'<button data-do="stop">結束本場</button>')+'<button data-do="close">關閉房間</button>':room.group?'<p>由老師控制比賽，準備後請等待老師發車。</p>':'<p>由房主 ★ 控制比賽</p>')+board;
    if(lastRender!==html){box.innerHTML=html;lastRender=html;}
    if(!dialog.open){dialog.showModal();dialog.scrollTop=0;}
  }
  function render(){
    const game=room.game;
    if(room.phase==='race'&&game.race.phase!=='finished'){
      if(!running){
        dialog.close();running=true;begin();document.body.classList.add('online');live.hidden=$('#lanActions').hidden=false;
        lastRender='';
      }
      $('#lanStop').hidden=room.self!==room.host;
      frame({self:room.self,game,rtt,driver:player().driver});
      live.querySelector('b').textContent=(room.group?'第 '+room.group+' 組 · ':'')+'房號 '+room.code+' · 你是 '+player().number+' 號車';
      live.querySelector('small').textContent=rtt?Math.round(rtt)+' ms':'';
      const order=game.cars.filter(c=>!c.out||c.ms!=null).map((c,i)=>'<span>'+(i+1)+'　'+badge(c)+' '+escape(c.name)+(c.ms?' 🏁':'')+'</span>').join('');
      const list=live.querySelector('div');
      if(order!==lastRender){list.innerHTML=order;lastRender=order;}
      link.watch({...auth,round:room.round,self:room.self},update=>{
        if(!running||room.round!==update.round||room.game.tick>update.game.tick)return;
        room=update;render();
      });
    }else{
      stopRace();showRoom();
    }
  }
  function schedule(action){
    if(redirecting)return;
    if(action&&(!pending||action.action!=='input'))pending=action;
    clearTimeout(timer);
    if(!busy)timer=setTimeout(poll,lost?Math.min(1600,250*lost):pending?0:running?(link.live()?155:32):250);
  }
  function retry(){
    if(!auth){clear();show('連線失敗，請確認網路後再試。');return;}
    link.stop();lost++;
    const left=Math.ceil((lastOK+30000-Date.now())/1000);
    if(left<=0){clear();show('已超過 30 秒，請重新加入房間。');return;}
    const message='正在重新連線，保留車位 '+left+' 秒';
    if(dialog.open)error(message);
    else{$('#lanRetry').hidden=false;$('#lanRetry').textContent=message;}
  }
  async function poll(){
    if(busy||redirecting)return;
    busy=true;
    const version=epoch,start=performance.now();
    const cmd=pending||{action:running?'input':'poll'};pending=null;
    const payload={...cmd,...auth,round:room?.round};
    if(cmd.action==='input'){
      Object.assign(payload,input(),{reset,use,seq:++seq,ackOnly:link.live()});reset=use=false;
    }
    try{
      const res=await link.command(payload);
      if(version!==epoch)return;
      if(res.status>=500||res.status===429&&auth){retry();return;}
      const r=await res.json();
      if(version!==epoch)return;
      if(!res.ok){
        if(auth&&r.error?.includes('離開')){clear();show(r.error);return;}
        error(r.error||'連線失敗，請再試一次。');return;
      }
      const elapsed=performance.now()-start;
      rtt=rtt ? .8*rtt+.2*elapsed : elapsed;lastOK=Date.now();
      if(lost){lost=0;$('#lanRetry').hidden=true;error('');}
      if(r.left){clear();dialog.close();return;}
      if(r.switchTo){switchCourse(r.switchTo,{join:cmd.code,name:cmd.name});return;}
      if(r.ack||r.stale)return;
      if(!auth){auth={code:r.code,token:r.token};remember(auth);}
      seq=Math.max(seq,r.seq);
      if(!same(r.settings,settings)){switchCourse(r.settings);return;}
      if(r.phase==='race'&&room?.phase==='race'&&room.round===r.round&&room.game.tick>r.game.tick)return;
      error('');room=r;render();
    }catch(e){
      if(version!==epoch)return;
      if(e.name==='TypeError'||e.name==='TimeoutError'||e.name==='AbortError')retry();
      else{clear();show('無法讀取房間資料，請重新加入。');console.error(e);}
    }finally{
      if(version===epoch){busy=false;if(auth||pending)schedule();}
    }
  }
  function enter(action){
    if(busy||pending)return;
    const name=$('#lanName').value.trim(),code=$('#lanCode').value.trim();
    if(!name)return error('請輸入車手暱稱。');
    if(action==='join'&&!/^\d{6}$/.test(code))return error('請輸入 6 位班級碼或房號。');
    unlock();schedule({action,name,code,...settings,...profile()});
  }
  form.onsubmit=e=>{e.preventDefault();enter('join');};
  dialog.onclick=e=>{
    const b=e.target.closest('[data-do]');if(!b)return;
    const action=b.dataset.do;
    if(action==='leave'){exit();return;}
    if(action==='create'){enter(action);return;}
    if(action==='join'||!room)return;
    if(['close','stop','kick'].includes(action)&&!confirm('確定要'+b.textContent+'嗎？'))return;
    unlock();schedule({action,id:b.dataset.id,track:b.dataset.track||settings.track,ready:!player().ready,locked:!room.locked});
  };
  dialog.oncancel=e=>{e.preventDefault();exit();};
  $('#openLan').onclick=()=>show();
  $('#lanStop').onclick=()=>{if(confirm('確定要讓所有人結束本場比賽嗎？'))schedule({action:'stop'});};
  $('#lanExit').onclick=()=>{if(confirm('確定要退出連線賽嗎？'))exit();};
  addEventListener('online',()=>{if(auth&&!busy)poll();});
  addEventListener('pagehide',()=>{clearTimeout(timer);link.stop();});
  addEventListener('pageshow',e=>{if(e.persisted&&auth)schedule({action:'poll'});});
  return {
    ready(){
      $('#openLan').disabled=false;
      const params=new URL(location.href),join=params.searchParams.get('join');
      if(join){params.searchParams.delete('join');history.replaceState(null,'',params);}
      let saved;
      try{saved=JSON.parse(sessionStorage.getItem(key));}catch{}
      if(!saved&&(/^\d{6}$/.test(join)||settings.track==='climb')){
        show();$('#lanCode').value=join||'';$('#lanName').focus();return;
      }
      if(saved?.join){
        remember(null);show();$('#lanCode').value=saved.join;$('#lanName').value=saved.name;enter('join');
      }else if(saved?.code&&saved.token){
        auth={code:saved.code,token:saved.token};lastOK=Date.now();
        show('正在回到房間…');form.hidden=true;schedule({action:'poll'});
      }
    },
    get running(){return running;},
    action(type){
      if(!running)return false;
      if(type==='reset')reset=true;
      if(type==='useItem')use=true;
      if(type==='input'||type==='clear'||reset||use){schedule({action:'input'});return true;}
      return false;
    }
  };
}
