import {getRacer,racerPortrait,RACERS} from './racer-catalog.js?build=m8';
import {talents,parts,experience,level,badges,readCollection,equip,reward} from './garage-core.js?build=m8';
const $=s=>document.querySelector(s);
const cheers=['迴旋歡呼','昂首跳躍','搖頭歡呼','開心連跳','側身探頭','揚蹄慶祝','輕飄轉圈','勝利衝刺','跳躍歡呼','旋轉慶祝'];
export function installGarage({storage,qa,route,getName,getDriver,choose,send}){
  const panel=$('#garageBox'),memory=new Map();
  panel.querySelector('header').insertAdjacentHTML('afterend',`
    <section id="workshop">
      <div class="wallet"><strong></strong><b></b></div>
      <div id="xp"></div><div id="drivers"></div>
      <div class="tuning"><h3></h3><span></span></div>
      <h4>車身顏色</h4><div id="paints"></div>
      <h4>車身套件</h4><div id="styles"></div>
      <h4>輪胎</h4><div id="wheels" class="extras"></div>
      <h4>安全帽</h4><div id="helmets" class="extras"></div>
      <h4>隊服</h4><div id="jerseys" class="extras"></div>
      <p id="shopNote" role="status"></p>
      <button type="button" id="applyLook">查看我的賽車 →</button>
      <h4 id="collection"></h4><div id="badges"></div>
      <p id="saveNote"></p>
    </section>`);
  let state,key,temporary=!storage||qa;
  function load(name=getName()){
    key='xikou-kart.garage.v1.'+name;
    let raw=memory.get(key);
    if(!temporary)try{raw=storage.getItem(key);}catch{temporary=true;}
    state=readCollection(raw);
  }
  function save(){
    const raw=JSON.stringify(state);memory.set(key,raw);
    if(!temporary)try{storage.setItem(key,raw);}catch{temporary=true;}
  }
  function apply(){send('look',Object.fromEntries(Object.keys(parts).map(k=>[k,state[k]])));}
  function render(note=''){
    const id=getDriver(),r=getRacer(id);
    $('.wallet strong').textContent=getName()+' 的車庫';
    $('.wallet b').textContent='● '+state.coins+' 金幣';
    $('#xp').textContent='等級 '+level(state)+'　'+experience(state)+' XP　再 '+(200-experience(state)%200)+' XP 升級';
    $('#drivers').innerHTML=RACERS.map(v=>`<button type="button" data-pilot="${v.id}" aria-pressed="${v.id===id}">${racerPortrait(v)}${v.name}</button>`).join('');
    $('.tuning h3').textContent=r.nickname+' · '+talents[id][0];
    $('.tuning span').textContent='慶祝動作　'+cheers[RACERS.findIndex(v=>v.id===id)];
    for(const [kind,list] of Object.entries(parts)){
      $('#'+(kind==='wheels'?kind:kind+'s')).innerHTML=list.map(([label,color,cost],i)=>{
        const price=state.owned.includes(kind+i)?0:cost;
        const chip=color||kind==='paint'?'<i style="background:'+(color||r.paint)+'"></i>':'';
        return `<button type="button" data-part="${kind}" data-index="${i}" aria-pressed="${state[kind]===i}">${chip}${label}<small>${price?price+' 幣解鎖':state[kind]===i?'使用中':'已擁有'}</small></button>`;
      }).join('');
    }
    $('#shopNote').textContent=note||'完賽得 10 枚金幣，前三名再加 10、6、3 枚。';
    const unlocked=badges.filter(([,test])=>test(state)).length;
    $('#collection').textContent='收藏 '+(7+state.owned.length)+'/18　成就 '+unlocked+'/'+badges.length;
    $('#badges').innerHTML=badges.map(([title,test],i)=>`<span class="${test(state)?'earned':''}">${test(state)?'★':'☆'} ${title}<small>${['完成一場','贏得一場','環線 '+state.routes.length+'/4','車手 '+Math.min(8,state.drivers.length)+'/8','命中 '+state.hits+'/3','解鎖 '+state.owned.length+'/3','車手 '+state.drivers.length+'/10','達到等級 3'][i]}</small></span>`).join('');
    $('#saveNote').textContent=temporary?'本次為暫存，離開頁面後不保留。':'依本機暱稱儲存。共用裝置時，請用不同暱稱。';
  }
  $('#workshop').onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.dataset.pilot){choose(b.dataset.pilot);render();$('#drivers [aria-pressed="true"]').focus({preventScroll:true});return;}
    if(b.id==='applyLook'){panel.close();choose(getDriver());apply();return;}
    if(!b.dataset.part)return;
    load();
    const kind=b.dataset.part,i=Number(b.dataset.index);
    if(!equip(state,kind,i)){render('金幣還不夠，再跑一場吧！');return;}
    save();apply();render('已套用'+parts[kind][i][0]+'。');
    $('#'+(kind==='wheels'?kind:kind+'s')+' [aria-pressed="true"]').focus({preventScroll:true});
  };
  $('#moreGarage').addEventListener('click',()=>{load();render();panel.scrollTop=0;});
  function refresh(){load();apply();}
  $('#playerName').addEventListener('input',refresh);
  $('#resultName').insertAdjacentHTML('afterend','<div id="prize" role="status"></div>');
  function finish(record,competition){
    const p=$('#prize');p.hidden=qa;
    if(qa)return;
    load(record.name);
    const before=badges.filter(([,test])=>!test(state));
    const gain=reward(state,getDriver(),route,competition?.position,record.itemStats?.hits);
    save();
    const medals=before.filter(([,test])=>test(state)).map(([label])=>'★ '+label);
    p.textContent=['+'+gain+' 金幣','Lv.'+level(state)+' · '+experience(state)+' XP',...medals,temporary?'僅暫存':''].filter(Boolean).join('　');
    p.prepend(Object.assign(document.createElement('img'),{src:'portraits/'+getDriver()+'.png',alt:getRacer(getDriver()).name}));
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const move=['rotate(360deg)','translateY(-13px) scale(1.12)','rotate(-20deg)','translateY(-10px)','translateX(12px) rotate(18deg)','rotate(-28deg) translateY(-8px)','translateY(-10px) rotate(360deg)','translateX(-14px) scale(1.2)','translateY(-20px) rotate(12deg)','rotate(360deg) scale(1.08)'][RACERS.findIndex(v=>v.id===getDriver())];
      p.firstChild.animate([{transform:'none'},{transform:move},{transform:'none'}],{duration:820,iterations:2,delay:1050});
    }
  }
  return {refresh,finish};
}
