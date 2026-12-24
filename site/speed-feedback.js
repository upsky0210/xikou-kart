import {SPEED_PRESENTATION as C,M2} from './speed-feedback-config.js?build=m1-perf1';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function speedPresentation(speed=0,boost=false,covered=false){
  const forward=Math.max(0,speed),k=clamp(forward/C.referenceSpeed,0,1);
  return {
    fov:covered?C.covered.fov+C.covered.fovRange*k:C.outdoor.fov+C.outdoor.fovRange*k+(boost?C.outdoor.boostFov:0),
    distance:covered?C.covered.distance:C.outdoor.distance+C.outdoor.distanceRange*k,
    height:covered?C.covered.height:C.outdoor.height+C.outdoor.heightRange*k,
    lines:clamp((forward-C.lines.startSpeed)/C.lines.speedRange,0,C.lines.max)*(boost?C.lines.boostMultiplier:1),
    pitch:C.engine.basePitch+forward*C.engine.pitchPerSpeed+(boost?C.engine.boostPitch:0),
  };
}

// The physics and audio continue to use the original speed scale.
export function raceView(state,covered=false,reduced=false){
  const boost=state.boostRemaining>0||state.itemEffects?.milk>0;
  const view=speedPresentation(state.speed,boost,covered);
  const k=clamp(state.speed/C.referenceSpeed,0,1);
  const turn=clamp((state.steering||0)/.35,-1,1);
  const drift=state.drifting?k:0;
  if(reduced)return {...view,lines:0,lead:0,drift:0};
  if(!covered){
    view.fov+=M2.outdoorFovGain*k*k;
    if(boost)view.distance+=M2.boostPullback*k;
  }
  const intensity=clamp((state.speed-M2.lineStart)/M2.lineRange,0,.78);
  view.lines=Math.min(1,intensity*(boost?1.32:1)+drift*.12)*(covered?.6:1);
  view.lead=turn*k*(covered?M2.coveredLead:M2.turnLead+drift*M2.driftLead);
  view.drift=drift;
  return view;
}

// Peripheral streaks only: the kart, next gate and touch controls stay clear.
export class SpeedFeedback {
  constructor(){
    this.canvas=document.createElement('canvas');this.canvas.className='speed-streaks';this.canvas.setAttribute('aria-hidden','true');document.body.append(this.canvas);
    this.ctx=this.canvas.getContext('2d');this.active=false;this.amount=0;this.updated=0;this.phase=0;this.drift=0;let last=0;
    this.motion=matchMedia('(prefers-reduced-motion: reduce)');
    const render=now=>{requestAnimationFrame(render);const c=this.canvas,ctx=this.ctx;if(!ctx)return;
      const elapsed=Math.min(50,now-last);last=now;
      if(c.width!==innerWidth||c.height!==innerHeight){c.width=innerWidth;c.height=innerHeight;}
      ctx.clearRect(0,0,c.width,c.height);
      if(!this.active||this.motion.matches||now-this.updated>C.streaks.staleMs||this.amount<C.streaks.minAmount)return;
      this.phase=(this.phase+elapsed*(C.streaks.baseRate+this.amount*C.streaks.amountRate))%1;
      ctx.strokeStyle=this.drift>.1?`rgba(255,202,96,${this.amount*C.streaks.alpha})`:`rgba(235,254,255,${this.amount*C.streaks.alpha})`;ctx.lineWidth=C.streaks.width;
      const cx=c.width*C.streaks.centerX,cy=c.height*C.streaks.centerY;
      for(let i=0;i<C.streaks.count;i++){
        const a=i*C.streaks.angleStep,phase=(this.phase+i*C.streaks.phaseOffset)%1,r=C.streaks.radius+phase*C.streaks.travel;
        const ux=Math.cos(a),uy=Math.sin(a),edge=Math.min(c.width*.5/Math.max(C.streaks.edgeEpsilon,Math.abs(ux)),c.height*.5/Math.max(C.streaks.edgeEpsilon,Math.abs(uy)));
        const x=ux*edge,y=uy*edge;
        // Keep the central 65% free of overlays.
        ctx.beginPath();ctx.moveTo(cx+x*r,cy+y*r);ctx.lineTo(cx+x*(r+C.streaks.length+this.amount*C.streaks.amountLength),cy+y*(r+C.streaks.length+this.amount*C.streaks.amountLength));ctx.stroke();
      }
    };requestAnimationFrame(render);
  }
  update(s){this.active=!!s.playing&&!s.paused&&(!s.race||s.race.phase==='racing');const view=raceView(s,s.covered);this.amount=view.lines;this.drift=view.drift;this.updated=performance.now();}
  stop(){this.active=false;this.amount=0;this.ctx?.clearRect(0,0,this.canvas.width,this.canvas.height);}
}
