import {PERF} from './perf-config.js';
export function summarize(values){
  if(!values.length)return {samples:0,mean:null,p50:null,p95:null,p99:null,max:null};
  const sorted=[...values].sort((a,b)=>a-b),at=p=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
  return {samples:values.length,mean:values.reduce((a,b)=>a+b,0)/values.length,p50:at(.5),p95:at(.95),p99:at(.99),max:sorted.at(-1)};
}
export class PerfStats {
  constructor(){this.reset();}
  reset(){this.frames=[];this.durationMs=0;this.long33=0;this.long50=0;this.channels={};this.excluded=0;this.limitReached=false;}
  add(ms,channels={}){
    if(this.frames.length>=PERF.maxFrames){this.limitReached=true;return false;}
    if(!Number.isFinite(ms)||ms<=0)return false;
    this.frames.push(ms);this.durationMs+=ms;
    if(ms>PERF.longFrameMs)this.long33++;if(ms>PERF.veryLongFrameMs)this.long50++;
    for(const [name,value] of Object.entries(channels))if(Number.isFinite(value))(this.channels[name]??=[]).push(value);
    return true;
  }
  snapshot(){return {frames:this.frames.length,durationMs:this.durationMs,fps:this.durationMs?this.frames.length*1000/this.durationMs:null,
    frameMs:summarize(this.frames),longFrames:{over33ms:this.long33,over50ms:this.long50},excludedFrames:this.excluded,
    limitReached:this.limitReached,channels:Object.fromEntries(Object.entries(this.channels).map(([k,v])=>[k,summarize(v)]))};}
}
