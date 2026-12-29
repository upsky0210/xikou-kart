import {RACERS} from './racer-catalog.js?build=m12';
export const stops=['field','campus','courtyard','grand'];
export const points=[10,7,5,3];
export function newCup(name,driver,difficulty){
  return {name,driver,difficulty,results:[],grid:[driver,...RACERS.filter(r=>r.id!==driver).slice(0,3).map(r=>r.id)]};
}
export function recordStage(cup,track,id,ms,order){
  if(!track||track!==stops[cup.results.length]||!id||cup.results.some(r=>r.id===id)||
     !Number.isSafeInteger(ms)||ms<1||!Array.isArray(order)||order.length!==4||
     !cup.grid.every(r=>order.includes(r)))return false;
  cup.results.push({track,id,ms,order});
  return true;
}
export function ranking(cup){
  const rows=cup.grid.map(id=>{
    const places=cup.results.map(r=>r.order.indexOf(id));
    return {id,places,total:places.reduce((sum,p)=>sum+points[p],0),wins:places.filter(p=>!p).length};
  });
  return rows.sort((a,b)=>b.total-a.total||b.wins-a.wins||(a.places.at(-1)??0)-(b.places.at(-1)??0));
}
export function awards(cup){
  const rows=ranking(cup),me=rows.find(r=>r.id===cup.driver),done=cup.results.length===stops.length;
  return [me.wins>0&&'單站冠軍',done&&'四站完賽',done&&me.places.every(p=>p<3)&&'站站上台',
    done&&rows[0]===me&&'校園總冠軍',me.wins===4&&'全勝車王'].filter(Boolean);
}
export function restore(raw,name){
  const empty={cup:null,titles:0,medals:[],seasons:0};
  try{
    const saved=JSON.parse(raw),c=saved.cup;
    if(!c||c.name!==name||!RACERS.some(r=>r.id===c.driver)||!['easy','normal','hard'].includes(c.difficulty))return empty;
    const cup=newCup(name,c.driver,c.difficulty);
    for(const r of c.results)if(!recordStage(cup,r.track,r.id,r.ms,r.order))return empty;
    const count=n=>Number.isSafeInteger(n)&&n>=0?n:0;
    return {cup,seasons:count(saved.seasons),titles:count(saved.titles),
      medals:saved.medals.filter(m=>typeof m==='string').slice(0,5)};
  }catch{return empty;}
}
