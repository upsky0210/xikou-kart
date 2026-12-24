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

export function qualityRatio(mode,dpr){
  const ceiling=Math.min(dpr,1.5);
  if(mode==='low')return Math.min(ceiling,.7);
  if(mode==='medium')return Math.min(ceiling,.9);
  return ceiling;
}
