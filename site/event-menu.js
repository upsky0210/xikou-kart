import {activities} from './event-core.js';
const dialog=document.createElement('dialog');
dialog.id='events';
dialog.setAttribute('aria-labelledby','eventsTitle');
dialog.innerHTML=`<header><h2 id="eventsTitle">溪口校園活動</h2><button id="eventsClose">✕ 關閉</button></header>
<nav>${['特色賽道','競賽玩法','校園任務'].map((label,i)=>'<button data-tab="'+i+'">'+label+'</button>').join('')}</nav>
<p></p><section></section>`;
document.body.append(dialog);
function select(tab){
 dialog.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.tab)===tab));
 dialog.querySelector('p').textContent=['單機挑戰 · 選一條路線直接出發','單機對戰電腦 · 接力可和朋友輪流玩','單人任務 · 用左右鍵換道，對準發光標記'][tab];
 dialog.querySelector('section').innerHTML=activities.slice([0,5,8][tab],[5,8,15][tab]).map(([id,name,desc,photo,track])=>{
    const url=track==='walk'?'play.html?track=campus&mode=practice&laps=1':'campus/index.html?style=block&drive=1&track='+(track||'field&event='+id);
    return `<a data-event="${id}" href="${url}"><img src="tracks/${['sky','after','reverse','sprint'].includes(id)?id:photo}.jpg" alt=""><span><b>${name}</b>${desc}</span></a>`;
 }).join('');
 dialog.scrollTop=0;
}
dialog.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>select(+b.dataset.tab));
dialog.querySelector('#eventsClose').onclick=()=>dialog.close();
dialog.onclose=()=>{if(location.hash.startsWith('#events'))history.replaceState(null,'',location.pathname+location.search);};
function show(tab=0){select(tab);dialog.showModal();}
document.querySelector('#openEvents').onclick=()=>show();
if(/^#events[012]$/.test(location.hash))show(+location.hash.at(-1));
