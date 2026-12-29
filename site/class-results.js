export function classBoard(results){
  const best=new Map();
  for(const row of results)if(row.ms!=null&&(!best.has(row.name)||best.get(row.name).ms>row.ms))best.set(row.name,row);
  const order=[...best.values()].sort((a,b)=>a.ms-b.ms);
  let rank=0;
  return order.map((r,i)=>{
    if(!i||r.ms!==order[i-1].ms)rank=i+1;
    return {...r,rank};
  });
}

export function classCSV({settings,results},track){
  const ranks=new Map(classBoard(results).map(r=>[r.name,r.rank]));
  const rows=[['賽道','圈數','道具種類數','組別','場次','車號','暱稱','狀態','組內名次','完賽秒數','班級最佳排名']];
  for(const row of results)rows.push([track,settings.laps,settings.items,row.group,row.round,row.number,row.name,
    row.status,row.place??'',row.ms==null?'':(row.ms/1000).toFixed(3),ranks.get(row.name)??'']);
  function cell(value){
    const s=String(value).replace(/[\r\n\t]/g,' ');
    const safe=/^\s*[=+@\-＝＋＠－]/u.test(s)?"'"+s:s;
    return '"'+safe.replaceAll('"','""')+'"';
  }
  return '\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
