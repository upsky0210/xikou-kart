import {bindDriveButtons} from './drive-buttons.js';
import {installCup} from './cup-ui.js?build=m12';
import {ROOM_ORIGIN} from './online-config.js?build=m99';
import {installRaceShow} from './race-show-ui.js?build=m43';
import {installGarage} from './garage-ui.js?build=m8';
import {installPit} from './pit.js?build=m4';
import {FINAL_LAP,ROCKET} from './race-features-config.js?build=20261102-features1';
import {ItemHud} from './item-hud.js?build=20261102-features1';
import {ITEMS,itemIds,itemIcon} from './item-catalog.js?build=20261102-features1';
import { getDifficulty } from './difficulty-config.js?build=20261102-features1';
import { installControlMode } from './control-mode.js?build=20261102-features1';
import { RACERS, getRacer, racerPortrait } from './racer-catalog.js?build=20261102-features1';
import { ACTIVE_ROUTE, ROUTE_ID, LAPS, SESSION_SCOPE, ITEMS_ENABLED, ITEM_COUNT } from './session-config.js?build=20261102-features1';
import { InputState, KEY_ACTION } from './drive-core.js?build=20261102-features1';
import { DRIVE } from './drive-config.js?build=20261102-features1';
import { cleanName, formatTime, makeGates } from './race-core.js?build=20261102-features1';
import { LEADERBOARD_KEY, CURRENT_LEADERBOARD_KEY, readLeaderboard, saveResult } from './leaderboard.js?build=20261102-features1';
import { drawMap } from './minimap.js?build=20261102-features1';
import { readGhost, saveGhost, ghostKey } from './ghost-core.js?build=20261102-features1';
import { SpeedFeedback } from './speed-feedback.js?build=20261102-features1';
import { GameSound } from './sound.js?build=20261102-features1';
import { RULES_LABEL } from './game-version.js?build=20261102-features1';

const $=s=>document.querySelector(s),frame=$('#world'),inputs=new InputState(),gates=makeGates();
const QA=new URLSearchParams(location.search).get('qa')==='1';
const storage=(()=>{try{return localStorage;}catch{return null;}})();
const boardKey=CURRENT_LEADERBOARD_KEY+SESSION_SCOPE+(QA?'.qa':'');
const legacyBoardKey=LEADERBOARD_KEY+(QA?'.qa':'');
let selectedRacer='cat';try{selectedRacer=getRacer(storage?.getItem('xikou-kart.racer')).id;}catch{}
const speedFeedback=new SpeedFeedback(),sound=new GameSound(),ghostMemory=new Map();let ghostEnabled=true,muted=false,previewActive=false,lastCount=null,lastBoost=0,lastCollision=0,lastCharged=false;
try{muted=storage?.getItem('xikou-kart.muted')==='1';ghostEnabled=storage?.getItem('xikou-kart.showGhost')!=='0';}catch{}
sound.setMuted(muted);
let board=readLeaderboard(storage,boardKey),ready=false,started=false,paused=false,helpOpen=false,boardOpen=false,finished=false;
let selectedMode=ITEMS_ENABLED?'items':(['race','practice'].includes(new URLSearchParams(location.search).get('mode'))?new URLSearchParams(location.search).get('mode'):'duel'),activeMode='race',activeDuel=false,lastState=null,toastTimer=0,result=null;
const savedIds=new Set();
const finalBanner=document.createElement('div'),wrongBanner=document.createElement('div'),directionArrow=document.createElement('div');
finalBanner.className='final-lap-banner';finalBanner.textContent='🏁 最後一圈！';wrongBanner.className='wrong-way-banner';wrongBanner.textContent='⚠️ 逆向！跟著箭頭走';directionArrow.className='direction-edge-arrow';directionArrow.textContent='➤';
for(const el of [finalBanner,wrongBanner,directionArrow]){el.hidden=true;document.body.append(el);}
let notifiedLap=0;

const itemHud=new ItemHud({enabled:ITEMS_ENABLED,onUse:()=>{if(!inMenu())send('useItem');},onEvent:event=>{const info=ITEMS[event.item];if(event.type==='pickup'){sound.play('itemPickup');toast(`拿到${info.name} · ${info.note}`);}else if(event.type==='use'&&event.actor==='player')sound.play(event.item==='bell'?'itemBell':'itemUse');else if(event.type==='block'){sound.play('itemBlock');toast(event.actor==='player'?'透明尺擋住攻擊！':'對手擋住了攻擊');}else if(event.type==='counter')toast(event.actor==='player'?'完美防禦！反彈命中':'攻擊被反彈了！');else if(event.type==='hit'){sound.play('itemHit');toast(event.target==='player'?`${info.name}命中，短暫減速後有保護時間`:`${info.name}命中對手！`);}else if(event.type==='warning'&&event.target==='player'){sound.play('itemBell');toast('下課鈴要響了，快離開光圈！');}else if(event.type==='clean')toast('橡皮擦已清除水彩與減速');}});
let selectedDifficulty=getDifficulty(new URLSearchParams(location.search).get('difficulty')||storage?.getItem('xikou-kart.difficulty')).id;$('#difficultySelect').value=selectedDifficulty;$('#difficultySelect').onchange=()=>{selectedDifficulty=getDifficulty($('#difficultySelect').value).id;const u=new URL(location.href);u.searchParams.set('difficulty',selectedDifficulty);history.replaceState(null,'',u);try{storage?.setItem('xikou-kart.difficulty',selectedDifficulty);}catch{}};
let lan;
const climbLAN=new URLSearchParams(location.search).get('track')==='climb'&&Boolean(document.querySelector('meta[name="kart-lan"]')||ROOM_ORIGIN.startsWith('https://'));
document.body.classList.toggle('climb-lan',climbLAN);
const send=(type,data={})=>{
  if(lan?.action(type))return;
  frame.contentWindow.postMessage({source:'kart-controls',type,...data},location.origin);
};
const skies={noon:'☀️ 晴天',dusk:'🌇 黃昏',night:'🌙 夜晚',rain:'🌧️ 雨天',dawn:'🌅 清晨'};
let lightingTime='noon';
function updateLighting(time){
  if(!Object.hasOwn(skies,time))return;
  lightingTime=time;
  $('#weatherSetting').value=time;
  const button=$('#dayNightToggle');
  button.textContent=skies[time];button.disabled=!ready;
  button.removeAttribute('aria-pressed');
  button.title='目前'+skies[time]+'，點一下切換天候';
  button.setAttribute('aria-label',button.title);
}
$('#weatherSetting').onchange=e=>send('lighting',{time:e.target.value});
$('#dayNightToggle').onclick=()=>{
  if(!ready)return;
  const keys=Object.keys(skies);
  send('lighting',{time:keys[(keys.indexOf(lightingTime)+1)%keys.length]});
};
const inMenu=()=>!started||paused||helpOpen||boardOpen||finished;
const clearButtons=bindDriveButtons(document,'data-action',inputs,syncInput,()=>!inMenu());
function flush(){inputs.clear();clearButtons();send('clear');}
function syncInput(){if(!inMenu())send('input',{input:inputs.value()});}
function toast(text){$('#toast').textContent=text;$('#toast').classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('on'),2400);}
const show=installRaceShow(send,gates,ACTIVE_ROUTE);
function setMenu(){
  if(inMenu())show.hide();
  if(!finished)show.clearFlag();
  if(inMenu())for(const el of [finalBanner,wrongBanner,directionArrow])el.hidden=true;
  if(inMenu()){speedFeedback.stop();sound.updateDrive({});itemHud.stop();}
  document.body.classList.toggle('in-menu',inMenu());document.body.classList.toggle('in-race',started&&activeMode==='race');document.body.classList.toggle('finished',finished);
  $('#startScreen').hidden=started||helpOpen||boardOpen;$('#pauseScreen').hidden=!paused||helpOpen||boardOpen||finished||!started;
  $('#helpScreen').hidden=!helpOpen;$('#boardScreen').hidden=!boardOpen;$('#resultScreen').hidden=!finished||helpOpen||boardOpen;
  $('#pause').setAttribute('aria-label',paused?'繼續比賽':'暫停比賽');$('#pause').textContent=paused?'▶':'Ⅱ';
  $('#raceHud').hidden=!started||activeMode!=='race';
  if(!started||finished||activeMode!=='race')$('#countdown').hidden=true;
}
function setPause(value){if(lan?.running||!started||finished)return;if(!value)sound.unlock();paused=value;flush();send('pause',{paused});setMenu();}
function start(mode=selectedMode,qaSpeed=7.6){
  if(lan?.running||!ready)return;activeDuel=mode==='duel'||mode==='items';mode=activeDuel?'race':mode;activeMode=mode;started=true;paused=false;helpOpen=false;boardOpen=false;finished=false;result=null;lastState=null;notifiedLap=0;
  const name=cleanName($('#playerName').value);try{if(!QA)storage?.setItem('xikou-kart.playerName',name);}catch{}
  sound.unlock();lastCount=null;lastBoost=0;lastCollision=0;lastCharged=false;previewActive=false;$('#previewCampus').textContent='巡覽校園';
  itemHud.lastEvent=0;flush();send('start',{mode,items:ITEMS_ENABLED,difficulty:selectedDifficulty,duel:activeDuel,name,racer:selectedRacer,qa:QA&&mode==='race',qaSpeed,ghost:getPersonalGhost(name),ghostVisible:ghostEnabled});setMenu();
  if(QA)$('#qaStatus').textContent=mode==='race'?'自動驗證進行中，測試成績獨立儲存':'自由試駕';
}
function menu(){cup.cancel();flush();send('menu');send('garage');started=false;paused=false;finished=false;helpOpen=false;boardOpen=false;lastState=null;$('#countdown').hidden=true;setMenu();renderBoards();}
function setMode(mode){
  const choice=new URL(location.href);choice.searchParams.set('mode',mode);history.replaceState(null,'',choice);
  if((mode==='items')!==ITEMS_ENABLED){const u=new URL(location.href);if(mode==='items')u.searchParams.set('items','1');else u.searchParams.delete('items');u.searchParams.set('mode',mode);location.href=u.href;return;}
  $('#itemMenuNote').textContent=`經過發光文具盒領取，E／點圖示使用。領先時較容易抽到防禦道具，落後時更容易抽到牛奶。${ITEM_COUNT===10?'可存兩件，先拿先用。':'每車一格。'}`;
  $('#itemSetRow').hidden=!ITEMS_ENABLED;$('#itemMenuNote').hidden=!ITEMS_ENABLED;$('#itemPractice').hidden=!ITEMS_ENABLED;

  $('#raceOptions').hidden=false;$('#lapSelect').parentElement.hidden=mode==='practice';selectedMode=mode;$('#difficultyRow').hidden=!['duel','items'].includes(mode);document.querySelectorAll('[data-mode]').forEach(b=>{const on=b.dataset.mode===mode;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  $('.name-field').hidden=mode==='practice';
  $('#modeDescription').textContent=({duel:'和 3 位電腦車手比賽',items:'撿文具盒，用道具超越對手',race:'單人計時，挑戰自己的紀錄',practice:'自由探索校園，不計時'})[mode];
  if(ready)$('#start').innerHTML=mode!=='practice'?`開始 ${LAPS} 圈${mode==='items'?'道具競賽':mode==='duel'?'四車競賽':'計時賽'} <span>→</span>`:'開始自由試駕 <span>→</span>';
}
function renderList(element,rows,currentId=''){
  element.replaceChildren();
  if(!rows.length){const empty=document.createElement('li');empty.className='empty';empty.textContent='還沒有成績。完成一場，留下第一筆紀錄！';element.append(empty);return;}
  rows.forEach((row,i)=>{
    const li=document.createElement('li');if(row.id===currentId)li.className='current';
    for(const[className,text]of[['rank',String(i+1)],['racer-name',row.position?`${row.name} · 第 ${row.position} 名`:row.name],['record-time',formatTime(row.totalMs/1000)],['record-date',new Date(row.date).toLocaleDateString('zh-TW')]]){
      const span=document.createElement('span');span.className=className;span.textContent=text;li.append(span);
    }
    element.append(li);
  });
}
function renderBoards(){const edition=ITEMS_ENABLED?'current':$('#boardEdition').value,legacy=edition==='legacy',oldCampus=edition==='campus-old',previous=edition==='previous',menuBoard=previous?readLeaderboard(storage,CURRENT_LEADERBOARD_KEY+`.${ROUTE_ID}.${['courtyard','grand'].includes(ROUTE_ID)?'arcade-v2':'friendly-v1'}.laps${LAPS}`+(QA?'.qa':'')):legacy?readLeaderboard(storage,legacyBoardKey):oldCampus?readLeaderboard(storage,CURRENT_LEADERBOARD_KEY+`.campus.laps${LAPS}`+(QA?'.qa':'')):board;renderList($('#menuLeaderboard'),menuBoard.rows);renderList($('#resultLeaderboard'),board.rows,result?.id);$('#boardStatus').textContent=ITEMS_ENABLED?'道具賽獨立紀錄，先比較完賽名次，再比較總時間。':previous?'先前限速與操控版本的紀錄，另存保留。':oldCampus?'舊全校外圈路線紀錄，與新串聯路線分開。':legacy?'保留的 M2 舊版成績，與加速版分開比較。':QA?'自動驗證專用排行榜，與正式紀錄分開。':board.available?'只存在目前瀏覽器，清除網站資料後會消失。':'目前瀏覽器無法使用本機儲存；遊戲仍可進行。';}
function getPersonalGhost(name=cleanName($('#playerName').value)){if(ITEMS_ENABLED)return null;return ghostMemory.get(name)||readGhost(storage,name,QA);}
function ghostSummary(){if(ITEMS_ENABLED){$('#ghostSummary').textContent='道具賽紀錄獨立保存 · 計時挑戰保留原本幽靈';return;}const ghost=getPersonalGhost();$('#ghostSummary').textContent=ghost?`你的最佳 ${formatTime(ghost.totalMs/1000)} · 下一場挑戰幽靈車`:'完成本賽道與圈數的第一場，建立個人最佳幽靈車。';}
function updateSettings(){sound.setMuted(muted);$('#mute').textContent=muted?'🔇':'🔊';$('#mute').setAttribute('aria-label',muted?'開啟音效':'靜音');$('#muteSetting').checked=muted;$('#ghostSetting').checked=ghostEnabled;}
function finish(record,race,recording,competition,awards){
  if(savedIds.has(record.id))return;savedIds.add(record.id);result=record;finished=true;paused=false;flush();
  const personalKey=boardKey+'.personal.'+encodeURIComponent(record.name);
  const times=board.rows.filter(row=>row.name===record.name).map(row=>row.totalMs);
  const oldGhost=getPersonalGhost(record.name);
  if(oldGhost)times.push(oldGhost.totalMs);
  try{
    const previousMs=Number(storage?.getItem(personalKey));
    if(previousMs>0)times.push(previousMs);
    storage?.setItem(personalKey,String(Math.min(record.totalMs,...times)));
  }catch{}
  garageUI.finish(record,competition);
  show.finish(awards,competition,times.length>0&&record.totalMs<Math.min(...times));
  const saved=saveResult(storage,record,board.rows,boardKey);board={rows:saved.rows,available:saved.saved};
  $('#resultName').textContent=`${record.name} · ${RULES_LABEL}`;
  $('.result-main h2').textContent=competition?`第 ${competition.position} 名！${competition.position===1?'獲勝！':'再挑戰一次！'}`:`${race.totalLaps} 圈，完成！`;
  $('#resultTotal').textContent=formatTime(record.totalMs/1000);$('#resultBest').textContent=formatTime(record.bestLapMs/1000);
  $('#resultLap1').textContent=formatTime(record.lapMs[0]/1000);$('#resultLap2').textContent=record.lapMs[1]?formatTime(record.lapMs[1]/1000):'—';
  $('#resultLap2').parentElement.hidden=record.lapMs.length<2;$('.result-laps').style.gridTemplateColumns=`repeat(${record.lapMs.length<2?2:3},1fr)`;
  const rank=board.rows.findIndex(r=>r.id===record.id)+1;
  $('#saveStatus').textContent=QA?(saved.saved?'自動驗證完成 · 已寫入獨立測試排行榜':'自動驗證完成 · 測試儲存不可用'):saved.saved?(rank?`本機第 ${rank} 名 · 成績已儲存`:'完成！本次未進前五名。'):'成績暫時無法存到瀏覽器；仍可再來一場。';
  const previous=getPersonalGhost(record.name);const best=recording&&(!previous||recording.totalMs<previous.totalMs)?saveGhost(storage,recording,QA):{saved:true,updated:false,ghost:previous};
  if(best.ghost)ghostMemory.set(record.name,best.ghost);
  $('#ghostResult').textContent=best.updated?(best.saved?'新個人最佳！幽靈車已更新。':'新個人最佳！幽靈車暫留此分頁，本機儲存不可用。'):best.ghost?`個人最佳 ${formatTime(best.ghost.totalMs/1000)} · 下次繼續挑戰。`:'本場未錄下幽靈車，成績不受影響。';
  if(ITEMS_ENABLED)$('#ghostResult').textContent=`道具使用 ${record.itemStats?.uses??0} 次 · 命中 ${record.itemStats?.hits??0} 次 · 防護 ${record.itemStats?.blocks??0} 次`;ghostSummary();sound.play('finish');
  renderBoards();setMenu();
  cup.finish(record,awards);
  let pre=$('#race-result');if(!pre){pre=document.createElement('script');pre.id='race-result';pre.type='application/json';document.body.append(pre);}pre.textContent=JSON.stringify({result:record,race,saved:saved.saved,rank,qa:QA,ghostSaved:best.saved,ghostUpdated:best.updated,ghostSamples:best.ghost?.samples.length??0});
  if(QA)$('#qaStatus').textContent=`${LAPS} 圈自動驗證完成`;
}
function drawRace(race){
  if(!race||activeMode!=='race'){$('#countdown').hidden=true;return;}
  const final=race.totalLaps>1&&race.lap===race.totalLaps;
  $('#lapLabel').classList.toggle('final-lap',final);
  if(final&&race.phase==='racing'&&notifiedLap!==race.lap){notifiedLap=race.lap;sound.play('finalLap');}
  finalBanner.hidden=inMenu()||!final||race.phase!=='racing'||race.lapElapsed>FINAL_LAP.bannerSeconds;
  const warn=lastState?.direction?.warning&&!inMenu()&&race.phase==='racing';
  wrongBanner.hidden=directionArrow.hidden=!warn;
  if(warn){const a=lastState.direction.bearing;directionArrow.style.left=`${50+44*Math.sin(a)}%`;directionArrow.style.top=`${50-40*Math.cos(a)}%`;directionArrow.style.transform=`translate(-50%,-50%) rotate(${a-Math.PI/2}rad)`;}
  $('#lapLabel').textContent=`第 ${race.lap}／${race.totalLaps} 圈`;
  $('#checkpointLabel').textContent=`檢查點 ${race.passed}／${race.gateCount}`;
  $('#raceTime').textContent=formatTime(race.elapsed);$('#lapTime').textContent=formatTime(race.lapElapsed);$('#bestLap').textContent=race.bestLap===null?'—':formatTime(race.bestLap);
  $('#checkpointBar').style.width=`${race.passed/race.gateCount*100}%`;$('#raceMessage').textContent=race.message||`下一站　${race.nextGate===0?'起終點':`光門 ${race.nextGate+1}`}`;
  const counting=race.phase==='countdown',go=race.phase==='racing'&&race.elapsed<.8;
  const count=counting?Math.ceil(race.countdown):go?'GO':null;if(count!==null&&count!==lastCount){sound.play(count==='GO'?'go':'count');lastCount=count;}
  $('#countdown').hidden=!(counting||go)||finished;$('#countdown').classList.toggle('go',go);
  $('#countdownValue').textContent=counting?Math.max(1,Math.ceil(race.countdown)):'GO！';
  $('#countdown').classList.toggle('rocket-window',counting&&race.countdown<=ROCKET.beforeGo);
  $('#countdown small').textContent=counting?'準備出發 · ◉ 油門':lastState?.rocketOutcome==='boost'?'火箭起跑！':lastState?.rocketOutcome==='burn'?'燒胎了！':'挑戰開始';$('#countdown span').textContent=counting?'倒數結束後開始計時':'依序通過光門';
}

document.title='溪口卡丁車 · '+ACTIVE_ROUTE.short;
$('.layout-label').lastChild.textContent=ACTIVE_ROUTE.short;
$('#trackSelect').value=ROUTE_ID;$('#lapSelect').value=String(LAPS);
if(['courtyard','grand'].includes(ROUTE_ID)){$('[data-spawn=north]').textContent='走廊試駕';$('[data-spawn=east]').textContent='中庭試駕';$('.start-note span').textContent=ROUTE_ID==='grand'?'全校外圈＋完整操場＋走廊中庭 · 大巡迴':'原校園走廊＋中庭＋操場 · 一圈／兩圈';}
for(const id of ['trackSelect','lapSelect'])$('#'+id).onchange=()=>{const u=new URL(location.href);u.searchParams.set('track',$('#trackSelect').value);u.searchParams.set('laps',$('#lapSelect').value);location.href=u.href;};
if(ITEMS_ENABLED){const guide=document.createElement('div');guide.className='item-guide';for(const id of itemIds(ITEM_COUNT)){const p=document.createElement('p');p.innerHTML=itemIcon(id)+'<span><b>'+ITEMS[id].name+'</b>　'+ITEMS[id].note+'</span>';guide.append(p);}$('#itemMenuNote').after(guide);}
$('#itemSetSelect').value=String(ITEM_COUNT);$('#itemSetSelect').onchange=()=>{const u=new URL(location.href);u.searchParams.set('itemset',$('#itemSetSelect').value);location.href=u.href;};$('#itemPractice').disabled=!ready;$('#itemPractice').onclick=()=>start('practice');if(ITEMS_ENABLED){$('.board-edition').hidden=true;$('#ghostSetting').disabled=true;}
$('.board-dialog>p').textContent=`${ACTIVE_ROUTE.short} · ${LAPS} 圈 · ${ITEMS_ENABLED?'道具賽依名次、時間排序':'依總時間排序'}`;
try{$('#playerName').value=QA?'驗證車手':storage?.getItem('xikou-kart.playerName')||'';}catch{}
function chooseRacer(id,preview=true){selectedRacer=getRacer(id).id;const r=getRacer(id);for(const button of document.querySelectorAll('[data-racer]'))button.setAttribute('aria-pressed',String(button.dataset.racer===r.id));$('#racerName').textContent=`${r.nickname} · ${r.name}`;$('#racerNote').textContent='高精細車手 · '+r.note;try{storage?.setItem('xikou-kart.racer',r.id);}catch{}if(ready)send('racer',{id:r.id,preview});}
for(const r of RACERS){const b=document.createElement('button');b.type='button';b.className='racer-choice';b.dataset.racer=r.id;b.setAttribute('aria-label',`${r.name} ${r.nickname}`);b.innerHTML=racerPortrait(r)+`<span>${r.name}</span>`;b.onclick=()=>chooseRacer(r.id);$('#racerGrid').append(b);}chooseRacer(selectedRacer,false);
$('#playerName').addEventListener('input',()=>{ghostSummary();try{if(!QA)storage?.setItem('xikou-kart.playerName',cleanName($('#playerName').value));}catch{}});
$('#mute').onclick=()=>{muted=!muted;sound.unlock();updateSettings();try{storage?.setItem('xikou-kart.muted',muted?'1':'0');}catch{}};
const laneSetting=$('#laneAssist'),lineSetting=$('#lineSetting');
try{
  const saved=storage?.getItem('xikou-kart.assistLevel');
  laneSetting.value=['rookie','standard','expert'].includes(saved)?saved:
    storage?.getItem('xikou-kart.laneAssist')==='0'?'expert':'standard';
  lineSetting.checked=storage?.getItem('xikou-kart.racingLine')!=='0';
}catch{}
function sendAssistance(){
  send('laneAssist',{level:laneSetting.value,line:lineSetting.checked});
}
laneSetting.onchange=lineSetting.onchange=()=>{
  sendAssistance();
  try{
    storage?.setItem('xikou-kart.assistLevel',laneSetting.value);
    storage?.setItem('xikou-kart.racingLine',lineSetting.checked?'1':'0');
  }catch{}
};
const qualitySetting=$('#qualitySetting');
try{
  const saved=storage?.getItem('xikou-kart.quality');
  if([...qualitySetting.options].some(option=>option.value===saved))qualitySetting.value=saved;
}catch{}
qualitySetting.onchange=()=>{
  send('quality',{mode:qualitySetting.value});
  if(qualitySetting.value==='school')toast('維持清晰畫面，精簡遠景特效與車手模型。');
  try{storage?.setItem('xikou-kart.quality',qualitySetting.value);}catch{}
};
$('#muteSetting').onchange=e=>{muted=e.target.checked;sound.unlock();updateSettings();try{storage?.setItem('xikou-kart.muted',muted?'1':'0');}catch{}};
$('#ghostSetting').onchange=e=>{ghostEnabled=e.target.checked;send('ghostVisibility',{visible:ghostEnabled});try{storage?.setItem('xikou-kart.showGhost',ghostEnabled?'1':'0');}catch{}};
$('#previewKart').onclick=()=>{previewActive=false;$('#previewCampus').textContent='巡覽校園';send('garage');toast('車輛與車手展示 · 按開始即可出發');};
$('#previewCampus').onclick=()=>{previewActive=!previewActive;send('preview',{active:previewActive});$('#previewCampus').textContent=previewActive?'固定視角':'巡覽校園';};
$('#boardEdition').onchange=renderBoards;
const loadError=$('#loadError');
$('#retryLoad').onclick=()=>location.reload();
$('#start').onclick=()=>{
  if(ready)start();
  else if(document.body.dataset.ready==='error')loadError.showModal();
  else location.reload();
};
$('#resume').onclick=()=>setPause(false);$('#pause').onclick=()=>setPause(!paused);
$('#raceAgain').onclick=()=>start(activeDuel?(ITEMS_ENABLED?'items':'duel'):'race');$('#resultMenu').onclick=menu;$('#backMenu').onclick=menu;
$('#restart').onclick=()=>start(activeDuel?(ITEMS_ENABLED?'items':'duel'):activeMode);$('#reset').onclick=()=>{flush();send('reset');};
installControlMode({storage,onChange:flush});
$('#help').onclick=()=>{helpOpen=true;if(started&&!finished){paused=true;flush();send('pause',{paused:true});}setMenu();};$('#closeHelp').onclick=()=>{helpOpen=false;setMenu();};
$('#openBoard').onclick=()=>{const stored=readLeaderboard(storage,boardKey);board={rows:stored.available?stored.rows:board.rows,available:stored.available};boardOpen=true;renderBoards();setMenu();};$('#closeBoard').onclick=()=>{boardOpen=false;setMenu();};
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
document.querySelectorAll('[data-spawn]').forEach(b=>b.onclick=()=>{if(activeMode!=='practice')return;flush();send('spawn',{id:b.dataset.spawn});document.querySelectorAll('[data-spawn]').forEach(el=>el.classList.toggle('active',el===b));toast(['courtyard','grand'].includes(ROUTE_ID)?`${b.textContent} · R 回到鄰近安全路面`:b.dataset.spawn==='field'?'操場環線 · R 回到鄰近賽道':`${b.dataset.spawn==='north'?'北側':'東側'}探索 · v221 開放戶外配置`);});
addEventListener('keydown',e=>{
  if(!$('#fly').hidden&&['Space','Enter'].includes(e.code)){e.preventDefault();send('skipIntro');return;}
  if(document.querySelector('dialog[open]')||e.target.tagName==='SELECT'||(helpOpen&&e.code!=='Escape'))return;
  if(helpOpen&&e.code==='Escape'){$('#closeHelp').click();return;}
  if(e.target.closest('#dayNightToggle,#useItem')&&['Space','Enter'].includes(e.code))return;
  if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)){if(e.code==='Enter'){e.preventDefault();start();}return;}
  if(inMenu()&&e.target.closest('button')&&['Space','Enter'].includes(e.code))return;
  if(boardOpen){if(e.code==='Escape'){$('#closeBoard').click();}return;}
  if(e.code==='KeyE'){e.preventDefault();if(!e.repeat&&!inMenu()&&ITEMS_ENABLED)send('useItem');return;}
  if(KEY_ACTION[e.code]){e.preventDefault();if(!inMenu())inputs.set(`key:${e.code}`,KEY_ACTION[e.code]);syncInput();}
  if(e.repeat)return;
  if(e.code==='Enter'){e.preventDefault();if(helpOpen)return;if(!started)start();else if(finished)start(activeDuel?(ITEMS_ENABLED?'items':'duel'):'race');else if(paused)setPause(false);else start(activeDuel?(ITEMS_ENABLED?'items':'duel'):activeMode);}
  if(e.code==='KeyR'&&started&&!finished){flush();send('reset');}
  if((e.code==='Escape'||e.code==='KeyP')&&started&&!finished){if(helpOpen){helpOpen=false;setMenu();}else setPause(!paused);}
});
addEventListener('keyup',e=>{if(KEY_ACTION[e.code]){inputs.set(`key:${e.code}`,null);syncInput();}});
addEventListener('blur',flush);document.addEventListener('visibilitychange',()=>{if(document.hidden){flush();if(started&&!finished)setPause(true);}});
addEventListener('message',e=>{
  if(e.source!==frame.contentWindow||e.origin!==location.origin||e.data?.source!=='kart-drive')return;const data=e.data;
  if(data.type==='loadFailed'&&!ready){
    document.body.dataset.ready='error';
    const title=data.webgl?'無法顯示 3D 校園':'校園載入失敗';
    $('#loadTitle').textContent=title;
    loadError.querySelector('p').textContent=data.webgl?
      '請在瀏覽器的「設定 → 系統」開啟圖形加速，重新啟動瀏覽器。若仍無法使用 WebGL，請更新顯示卡驅動程式，或換一台裝置。學校電腦若無法調整設定，請洽資訊老師。':
      '請確認網路連線後重新載入。如果問題持續，請稍後再試。';
    $('#start').disabled=false;
    $('#start').textContent=title+' · 查看說明';
    if(!loadError.open)loadError.showModal();
    return;
  }
  if(data.type==='ready'){
    if(loadError.open)loadError.close();
    send('quality',{mode:qualitySetting.value});
    sendAssistance();
    lan?.ready();
    garageUI.refresh();
    send('lightingQuery');
    ready=true;$('#itemPractice').disabled=false;chooseRacer(selectedRacer,true);$('#start').disabled=false;setMode(selectedMode);$('#loadHint').textContent='WASD／方向鍵駕駛 · 平板可同時按油門與轉向';document.body.dataset.ready='true';
    const pre=document.createElement('script');pre.id='game-report';pre.type='application/json';pre.textContent=JSON.stringify(data);document.body.append(pre);
    if(QA)$('#qaRun').disabled=false;
    cup.ready();
  }
  if(data.type==='lighting')updateLighting(data.time);
  if(data.type==='started'){started=true;paused=false;finished=false;activeMode=data.mode||activeMode;setMenu();}
  if(data.type==='pause'){paused=data.paused;flush();setMenu();}
  if(data.type==='menu')menuStateOnly();
  if(data.type==='reset'&&!data.initial){const spawn=['courtyard','grand'].includes(ROUTE_ID)?({'北側通道':'走廊','東側通道':'中庭'}[data.spawn]||data.spawn):data.spawn;toast(activeMode==='race'?'已回到檢查點，計時繼續':`已重置 · ${spawn}`);}
  if(data.type==='finished')finish(data.result,data.race,data.recording,data.competition,data.awards);
  if(data.type==='state'){
    const s=lastState=data.state;itemHud.update(s);speedFeedback.update(s);sound.updateDrive(s);$('#positionLabel').hidden=!s.competition;$('#positionLabel').textContent=s.competition?`第 ${s.competition.position}／${s.competition.total} 名`:'';activeMode=s.mode||activeMode;
    $('#effectsHud').hidden=!s.playing||finished;const charge=Math.round((s.driftCharge||0)*100),boost=s.boostRemaining>0||(s.itemEffects?.milk??0)>0;
    $('#driftBar').style.width=`${charge}%`;$('#driftMeter').setAttribute('aria-valuenow',String(charge));$('#driftMeter').classList.toggle('charged',charge===100);
    $('.effects-title b').textContent=boost?'加速中':'甩尾集氣';$('#driftStatus').textContent=boost?`加速 ${Math.max(s.boostRemaining,s.itemEffects?.milk??0).toFixed(1)} 秒`:charge===100?'集滿了！放開甩尾加速':s.drifting?`甩尾集氣 ${charge}%`:'油門＋轉彎＋甩尾，集滿後放開';document.body.classList.toggle('boosting',boost&&s.playing&&!s.paused&&!finished);
    if(s.boostCount>lastBoost)sound.play('boost');lastBoost=s.boostCount||0;if(s.collisions>lastCollision&&s.collisionPulse>0)sound.play('collision');lastCollision=s.collisions||0;if(charge===100&&!lastCharged)sound.play('charged');lastCharged=charge===100;
    $('#ghostStatus').textContent=ITEMS_ENABLED?'校園道具 · E／點圖示使用':s.mode==='practice'?'自由試駕 · 幽靈車於計時賽顯示':!ghostEnabled?'幽靈車已隱藏':s.ghostAvailable?(s.ghostFinished?'個人最佳已完賽':`追逐個人最佳 ${formatTime(s.ghostBestMs/1000)}`):'尚無個人幽靈紀錄';
    let audio=$('#sound-state');if(!audio){audio=document.createElement('script');audio.id='sound-state';audio.type='application/json';document.body.append(audio);}audio.textContent=JSON.stringify({available:sound.available,muted:sound.muted,state:sound.context?.state??'not-created',events:[...sound.last.keys()]});
    $('#speed').textContent=Math.round(Math.abs(s.speed)*3.6);$('#gear').textContent=s.speed<-.15?'R':s.speed>.15?'D':'N';$('#speedBar').style.width=`${Math.min(100,Math.abs(s.speed)/DRIVE.maxSpeed*100)}%`;
    $('#driveStatus').textContent=s.paused?'已暫停':s.race?.phase==='countdown'?'準備起跑':s.race?.phase==='finished'?'完賽':!s.playing?'準備出發':activeMode==='race'?activeDuel?(ITEMS_ENABLED?'道具競賽':'四車競賽'):`${LAPS} 圈計時挑戰`:s.speed<-.15?'倒車中':'自由試駕';
    if(s.online)$('#driveStatus').textContent='連線競賽';
    $('#collisionHint').textContent=s.collisionPulse>0?'碰撞減速 · 可倒車脫離':activeMode==='race'?(ROUTE_ID==='campus'&&s.x<-29?'西側窄道 · 請減速':'依序通過光門'):'自由試駕 · 尚未計時';
    $('#area').textContent=ROUTE_ID==='grand'?ACTIVE_ROUTE.short:['courtyard','grand'].includes(ROUTE_ID)?(s.groundHeight>.9?'原校園走廊':s.groundHeight>.05?'坡道':s.z*18+700<1100?'中庭':ACTIVE_ROUTE.short):activeMode==='race'?ACTIVE_ROUTE.short:{field:'操場環線',north:'北側開放通道',east:'東側開放通道'}[s.spawn];$('#mapLabel').textContent=activeMode==='race'?'下一光門':s.spawn==='field'?'操場':'校園探索';
    drawMap(s,s.race&&s.race.phase!=='finished'?gates[s.race.nextGate]:null);drawRace(s.race);if(!inMenu())show.update(s);
    let pre=$('#game-state');if(!pre){pre=document.createElement('script');pre.id='game-state';pre.type='application/json';document.body.append(pre);}pre.textContent=JSON.stringify(s);
  }
  if(data.type==='metrics'){
    $('#fps').textContent=`${Math.round(data.metrics.fps)} FPS`;let pre=$('#game-metrics');if(!pre){pre=document.createElement('script');pre.id='game-metrics';pre.type='application/json';document.body.append(pre);}pre.textContent=JSON.stringify(data.metrics);
  }
});
function menuStateOnly(){started=false;paused=false;finished=false;lastState=null;setMenu();}
if(QA){
  const banner=document.createElement('div');banner.className='qa-banner';const label=document.createElement('b');label.textContent='自動驗證模式';const run=document.createElement('button');run.id='qaRun';run.disabled=true;run.textContent=`執行 ${LAPS} 圈自動驗證`;run.onclick=()=>start('race');const slow=document.createElement('button');slow.textContent='慢速追逐驗證';slow.onclick=()=>start('race',6.1);const status=document.createElement('span');status.id='qaStatus';status.textContent='使用獨立測試排行榜';banner.append(label,run,slow,status);for(const reverse of [true,false]){const b=document.createElement('button');b.id=reverse?'qaReverse':'qaCorrect';b.textContent=reverse?'測試逆走':'回正方向';b.onclick=()=>send('directionTest',{reverse});banner.append(b);}if(ITEMS_ENABLED){const tools=document.createElement('div');tools.className='qa-item-tools';const select=document.createElement('select');select.id='qaItemChoice';for(const id of itemIds(ITEM_COUNT)){const o=document.createElement('option');o.value=id;o.textContent=ITEMS[id].name;select.append(o);}const give=document.createElement('button');give.id='qaGiveItem';give.textContent='領取測試道具';give.onclick=()=>send('itemTest',{action:'give',item:select.value});const water=document.createElement('button');water.id='qaWaterHit';water.textContent='測試水彩命中';water.onclick=()=>send('itemTest',{action:'water'});tools.append(select,give,water);banner.append(tools);}document.body.append(banner);
}
setTimeout(()=>{
  if(!ready&&document.body.dataset.ready!=='error'){
    $('#start').textContent='仍在載入 · 點此重試';
    $('#start').disabled=false;
  }
},25000);
installPit({storage,QA});
const cup=installCup({storage,qa:QA,track:ROUTE_ID,laps:LAPS,items:ITEMS_ENABLED,
  profile:()=>({name:cleanName($('#playerName').value),driver:selectedRacer,difficulty:selectedDifficulty}),
  launch(season){
    chooseRacer(season.driver,false);
    selectedDifficulty=season.difficulty;
    $('#difficultySelect').value=selectedDifficulty;
    start('duel');
  }
});
const garageUI=installGarage({storage,qa:QA,route:ROUTE_ID,getName:()=>cleanName($('#playerName').value),
  getDriver:()=>selectedRacer,choose:chooseRacer,send});
setMode(selectedMode);
updateSettings();ghostSummary();renderBoards();setMenu();

// Normal play does not fetch the perf HUD or create diagnostic DOM.
if(new URLSearchParams(location.search).get('perf')==='1')import('./perf-ui.js?build=m1-perf1').then(({installPerfHud})=>installPerfHud(frame)).catch(console.error);

if((document.querySelector('meta[name="kart-lan"]')||ROOM_ORIGIN.startsWith('https://'))&&!QA){
  const {installLan}=await import('./lan-ui.js?build=m9');
  lan=installLan({
    endpoint:document.querySelector('meta[name="kart-lan"]')?location.origin:ROOM_ORIGIN,
    settings:climbLAN?{track:'climb',laps:1,items:0}:{track:ROUTE_ID,laps:LAPS,items:ITEMS_ENABLED?ITEM_COUNT:0},
    profile:()=>({driver:selectedRacer,level:laneSetting.value}),
    unlock:()=>sound.unlock(),input:()=>inputs.value(),
    begin(){
      started=true;finished=paused=helpOpen=boardOpen=activeDuel=false;activeMode='race';
      lastState=null;notifiedLap=0;lastCount=null;lastBoost=lastCollision=0;
      itemHud.lastEvent=0;flush();setMenu();
    },
    frame:packet=>send('lan',packet),end:menu
  });
}

// Register the message listener before starting the scene, even on a warm cache.
{
  const q=new URLSearchParams(location.search),u=new URL(frame.dataset.src,location.href);
  u.searchParams.set('track',['campus','courtyard','grand'].includes(q.get('track'))?q.get('track'):'field');
  u.searchParams.set('difficulty',q.get('difficulty')||'normal');
  u.searchParams.set('laps',q.get('laps')==='1'?'1':'2');
  if(q.get('items')==='1')u.searchParams.set('items','1');
  u.searchParams.set('itemset',String(ITEM_COUNT));
  if(q.get('perf')==='1')u.searchParams.set('perf','1');
  if(q.get('qa')==='1')u.searchParams.set('qa','1');
  if(climbLAN){
    u.searchParams.set('track','campus-final');u.searchParams.set('route','climb');
    u.searchParams.set('network','1');u.searchParams.set('mode','solo');
  }
  frame.src=u.href;
}
