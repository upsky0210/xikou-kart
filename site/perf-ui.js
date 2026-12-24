export function installPerfHud(frame){
 const panel=document.createElement('details');panel.id='kart-perf';panel.open=true;
 panel.innerHTML=`<summary>M1 效能量測</summary><label>裝置 <input id="perf-device" placeholder="例如：辦公室 PC／學校 iPad 型號"></label><div class="perf-actions"><button id="perf-start">開始量測</button><button id="perf-stop">停止量測</button><button id="perf-copy">複製結果</button></div><p id="perf-status" role="status">先跑一圈暖機，再開始量測。只統計可見且行駛中的畫面。</p><textarea id="perf-result" readonly aria-label="效能量測結果"></textarea>`;
 const style=document.createElement('style');style.textContent=`#kart-perf{position:fixed;z-index:100;right:8px;top:78px;width:min(360px,calc(100vw - 16px));max-height:75vh;overflow:auto;background:#163841f2;color:#fff;padding:12px;border:1px solid #7dc5ba;border-radius:10px;font:13px/1.4 sans-serif;box-sizing:border-box}#kart-perf summary{cursor:pointer;font-weight:bold}#kart-perf label{display:block;margin:8px 0}#kart-perf input{width:95%;color:#122e35;background:#fff}#kart-perf button{color:#12343d;background:#e1f6ec;border:1px solid #8ebeb0;border-radius:4px;padding:6px;margin-right:4px;cursor:pointer}#kart-perf textarea{box-sizing:border-box;width:100%;height:210px;background:#0c252e;color:#d1f2ea;font:11px/1.4 monospace}.perf-actions{display:flex;flex-wrap:wrap;gap:4px}`;
 document.head.append(style);document.body.append(panel);
 const $=s=>panel.querySelector(s),device=$('#perf-device'),output=$('#perf-result'),status=$('#perf-status');let latest=null;
 const ua=navigator.userAgent,match=ua.match(/(Edg|OPR|Firefox|Chrome|Version)\/([\d.]+)/);
 const environment={browserName:match?.[1]==='Version'?'Safari':match?.[1]??'unknown',browserVersion:match?.[2]??'unknown',userAgent:navigator.userAgent,browser:navigator.userAgentData?.brands??null,platform:navigator.userAgentData?.platform??navigator.platform,language:navigator.language,osNote:'OS/browser version: see userAgent; iPadOS desktop mode may identify as Macintosh',maxTouchPoints:navigator.maxTouchPoints};
 function display(){if(latest)output.value=JSON.stringify({...latest,device:device.value.trim()||'未填寫',browserEnvironment:environment},null,2);}
 const send=action=>frame.contentWindow.postMessage({source:'kart-controls',type:'perfControl',action},location.origin);
 $('#perf-start').onclick=()=>{send('start');status.textContent='量測已要求開始；可收合面板以免擋住視野。';};
 $('#perf-stop').onclick=()=>send('stop');
 device.addEventListener('input',display);
 $('#perf-copy').onclick=async()=>{display();if(!latest){status.textContent='場景尚未回傳資料，請稍候。';return;}try{await navigator.clipboard.writeText(output.value);status.textContent='已複製，請將整段文字貼回。';}catch{output.focus();output.select();status.textContent='瀏覽器未允許自動複製，請複製已選取的文字。';}};
 addEventListener('message',e=>{if(e.source!==frame.contentWindow||e.origin!==location.origin||e.data?.source!=='kart-drive'||e.data.type!=='perf')return;latest=e.data.perf;display();const m=latest.measurement;status.textContent=`${latest.reason} · ${m.frames} 幀 · FPS ${m.fps?.toFixed(1)??'—'} · p95 ${m.frameMs.p95?.toFixed(1)??'—'} ms · >50ms ${m.longFrames.over50ms}`;});
}
