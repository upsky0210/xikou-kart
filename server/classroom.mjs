// Only the host's loopback-only teacher endpoint can call control().
// Student requests use the ordinary room protocol and never receive the class roster.
export function canStart(room,now){
  return room.phase==='waiting'&&room.players.length>=2&&room.players.every(p=>p.ready&&now-p.last<=3500);
}

export class Classroom{
  constructor(code,groups,settings){
    this.code=code;this.groups=groups;this.settings=settings;this.results=[];
  }
  allocate(){
    const choices=this.groups.filter(r=>r.phase==='waiting'&&!r.locked&&r.players.length<4);
    choices.sort((a,b)=>a.players.length-b.players.length);
    if(!choices.length)throw Error('目前沒有可加入的小組，請稍候。');
    return choices[0];
  }
  hasName(name){
    return this.groups.some(r=>r.players.some(p=>p.name===name&&!p.out));
  }
  finish(room){
    if(room.phase!=='race')return;
    const order=room.match.order();
    order.forEach(({p,race},i)=>{
      const done=race.phase==='finished';
      this.results.push({group:room.group,round:room.round,number:p.number,name:p.name,
        place:done?i+1:null,ms:done?Math.round(race.elapsed*1000):null,status:done?'完賽':p.out?'離開':'未完賽'});
    });
    room.phase='results';
  }
  view(now){
    return {code:this.code,settings:this.settings,results:this.results,
      groups:this.groups.map(r=>{
        const game=r.match;
        const entries=game?game.order():r.players.map(p=>({p}));
        return {group:r.group,code:r.code,phase:r.phase,round:r.round,ready:canStart(r,now),
          time:game?Math.max(0,game.ticks/60-3):0,
          players:entries.map(({p,state,race})=>({
            id:p.id,name:p.name,number:p.number,ready:p.ready,offline:now-p.last>3500,out:p.out,
            x:state?.x,z:state?.z,progress:race?.splits.length,
            ms:race?.phase==='finished'?Math.round(race.elapsed*1000):null
          }))};
      })};
  }
}
