import {RENDER} from './render-config.js';
// Expand each box by the maximum indexed reach. Every segment starting in
// a cell and shorter than that reach can only hit boxes stored in the cell.
export function cameraCandidates(boxes) {
  const reach=7, size=8, columns=new Map(), empty=[];
  const cell=x=>Math.floor(x/size);
  for(const box of boxes){
    const {min,max}=box;
    for(let x=cell(min.x-reach);x<=cell(max.x+reach);x++){
      if(!columns.has(x))columns.set(x,new Map());
      const rows=columns.get(x);
      for(let z=cell(min.z-reach);z<=cell(max.z+reach);z++){
        if(!rows.has(z))rows.set(z,[]);
        rows.get(z).push(box);
      }
    }
  }
  return (origin,length)=>length>reach?boxes:
    columns.get(cell(origin.x))?.get(cell(origin.z))??empty;
}

export function savedQuality(){
  try{
    const value=localStorage.getItem('xikou-kart.quality');
    if(['auto','school','low','medium','high'].includes(value))return value;
  }catch{}
  return 'auto';
}
export function lightScene(mode,ratio){
  return mode==='school'||mode==='low'||(mode==='auto'&&ratio<=RENDER.detailRatio);
}

export function qualityRatio(mode,dpr){
  return Math.min(dpr,RENDER[mode]??RENDER.auto);
}

export function adaptiveResolution(){
  let frames=0,seconds=0,stable=0;
  function reset(){frames=seconds=0;}
  function sample(elapsed,ratio,active){
    if(!active||elapsed<=0||elapsed>=1){stable=0;reset();return ratio;}
    frames++;seconds+=elapsed;
    if(seconds<RENDER.sampleSeconds)return ratio;
    const slow=frames/seconds<RENDER.minFps;
    stable=frames/seconds>=57?stable+1:0;
    if(stable>=6&&ratio<Math.min(globalThis.devicePixelRatio||1,RENDER.auto)){
      stable=0;reset();return Math.min(globalThis.devicePixelRatio||1,RENDER.auto,ratio+.1);
    }
    reset();
    return slow&&ratio>RENDER.minRatio?Math.max(RENDER.minRatio,ratio-RENDER.ratioStep):ratio;
  }
  return {reset,sample};
}

// Fur strands are separate instanced meshes. Keep the sculpt and painted
// coat at every quality, and only toggle the tiny strands when necessary.
export function coatDetail(car){
  const fibers=[];
  car.traverse(o=>{if(o.isInstancedMesh&&/fur|fuzz|fluff|fibers/.test(o.name))fibers.push(o);});
  return enabled=>{for(const o of fibers)o.visible=enabled;};
}
