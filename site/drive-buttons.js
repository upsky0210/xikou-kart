// Capture keeps the pedal down while a separate finger slides between arrows.
export function bindDriveButtons(root, attribute, input, sync, enabled=()=>true){
  const selector='['+attribute+']';
  const buttons=[...root.querySelectorAll(selector)];
  const direction=a=>a==='left'||a==='right';
  const steering=new Set();
  const key=e=>'pointer:'+e.pointerId;
  function change(e,action){
    const id=key(e);
    if((input.sources.get(id)??null)===action)return;
    input.set(id,action);
    const active=input.value();
    for(const b of buttons)b.classList.toggle('pressed',!!active[b.getAttribute(attribute)]);
    sync();
  }
  for(const b of buttons){
    const action=b.getAttribute(attribute);
    b.onpointerdown=e=>{
      if(!enabled()||e.button!==0)return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      if(direction(action))steering.add(e.pointerId);
      else steering.delete(e.pointerId);
      change(e,action);
    };
    b.onpointermove=e=>{
      if(!steering.has(e.pointerId)||!b.hasPointerCapture(e.pointerId)||!enabled())return;
      const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest(selector);
      const next=hit?.getAttribute(attribute);
      change(e,direction(next)?next:null);
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{
      steering.delete(e.pointerId);change(e,null);
    };
    b.oncontextmenu=e=>e.preventDefault();
  }
  return ()=>{
    steering.clear();
    for(const b of buttons)b.classList.remove('pressed');
  };
}
