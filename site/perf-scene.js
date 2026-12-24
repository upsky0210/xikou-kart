import {PerfStats} from './perf-stats.js';
import {PERF} from './perf-config.js';
export function installScenePerf({renderer,simulation,getOpponents,getSession,counts,send,build}){
 const stats=new PerfStats(),clock=()=>performance.now(),wrapped=new WeakSet();
 let measuring=false,previousEligible=false,lastReport=0,frame=null,latest=null,qualityChanges=[],reason='尚未開始',sessionKey=null,measuredSession=null,startPixelRatio=null,environmentAtStart=null,environmentAtStop=null;
 const gl=renderer.getContext();let gpu='unavailable';
 try{const ext=gl.getExtension('WEBGL_debug_renderer_info');if(ext)gpu=gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);}catch{}
 function wrap(sim,index){if(wrapped.has(sim))return;wrapped.add(sim);const advance=sim.advance;
  sim.advance=function(...args){const start=frame?clock():0;const steps=advance.apply(this,args);if(frame){frame[index]=(frame[index]??0)+steps;frame.physicsMs+=clock()-start;}return steps;};
 }
 wrap(simulation,'playerSteps');
 function environment(){
  const buffer=gl.drawingBufferWidth&&gl.drawingBufferHeight?[gl.drawingBufferWidth,gl.drawingBufferHeight]:null;
  return {viewportCSS:[innerWidth,innerHeight],drawingBuffer:buffer,devicePixelRatio,rendererPixelRatio:renderer.getPixelRatio(),gpu};
 }
 function report(){
  latest={schema:'xikou-perf-m1-v1',build,measuring,reason,session:measuredSession??getSession(),currentSession:getSession(),startPixelRatio,environment:environmentAtStop??environment(),environmentAtStart,counts,
   measurement:stats.snapshot(),pixelRatioChanges:[...qualityChanges],cpuNote:'CPU wall time only; renderSubmitMs is not GPU time. Unmeasured browser/GC/UI work remains in frame time.',latestFrame:frame};
  send('perf',{perf:latest});return latest;
 }
 addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin||e.data?.source!=='kart-controls'||e.data.type!=='perfControl')return;
  if(e.data.action==='start'){if(!['racing','practice'].includes(getSession().phase)){reason='請先開始賽事並完成暖機，再開始量測';report();return;}stats.reset();qualityChanges=[];environmentAtStart=environment();environmentAtStop=null;measuring=true;previousEligible=false;measuredSession={...getSession()};sessionKey=measuredSession.id;startPixelRatio=renderer.getPixelRatio();reason='手動量測中（暖機請在開始前完成）';}
  else if(e.data.action==='stop'){environmentAtStop=environment();measuring=false;previousEligible=false;reason='手動停止，結果已保留';}
  report();
 });
 document.addEventListener('visibilitychange',()=>{previousEligible=false;});
 return {
  begin(now,ms,eligible){
   if(measuring&&getSession().phase==='finished'){environmentAtStop=environment();measuring=false;reason='賽事完賽，結果已保留';}
   if(measuring&&sessionKey!==getSession().id){environmentAtStop=environment();measuring=false;reason='賽事已切換，結果已保留';}
   const accept=measuring&&eligible&&previousEligible;previousEligible=measuring&&eligible;
   frame={ms,accept,playerSteps:0,physicsMs:0,cameraMs:0,renderSubmitMs:0,stateSyncMs:0};
   getOpponents().forEach((o,i)=>{frame['aiSteps'+i]=0;wrap(o.simulation,'aiSteps'+i);});
   if(measuring&&!accept)stats.excluded++;
  },
  mark(){return measuring?clock():0;},
  endStage(name,start){if(measuring)frame[name]+=clock()-start;},
  quality(from,to,now){if(measuring)qualityChanges.push({measurementMs:stats.durationMs,from,to,reason:'existing adaptive FPS < 28',atFrame:stats.frames.length});},
  end(now){
   if(frame.accept){const {ms,accept,...channels}=frame;channels.drawCalls=renderer.info.render.calls;channels.triangles=renderer.info.render.triangles;channels.totalSteps=channels.playerSteps+getOpponents().reduce((n,_,i)=>n+(channels['aiSteps'+i]??0),0);stats.add(ms,channels);if(stats.limitReached){environmentAtStop=environment();measuring=false;reason='已達量測容量上限，結果已保留';}}
   if(now-lastReport>=PERF.reportIntervalMs){report();lastReport=now;}
   frame=null;
  },
 };
}
