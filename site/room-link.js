// A streamed response carries snapshots independently of steering requests.
// When an intermediary buffers streamed data we keep using ordinary responses.
export function roomLink(endpoint){
  const base=new URL(endpoint);
  if(base.origin!==location.origin&&base.protocol!=='https:')throw Error('遠端連線需要 HTTPS。');
  const send=(path,payload,options={})=>fetch(new URL(path,base),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),
    credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',...options
  });
  let controller,latest=0,retryAfter=0;
  function stop(){
    controller?.abort();controller=null;latest=0;
  }
  const live=()=>!!latest&&performance.now()-latest<550;
  async function watch(auth,onFrame){
    if(controller||performance.now()<retryAfter)return;
    const stream=controller=new AbortController();
    let timeout;
    function extend(){
      clearTimeout(timeout);
      timeout=setTimeout(()=>stream.abort(),1800);
    }
    extend();
    try{
      const response=await send('/watch',{...auth,action:'watch'},{signal:stream.signal});
      if(!response.ok||!response.body)return;
      const reader=response.body.getReader(),decoder=new TextDecoder();
      let buf='';
      while(controller===stream){
        const {value,done}=await reader.read();
        if(done||controller!==stream)break;
        buf+=decoder.decode(value,{stream:true});
        if(buf.length>256000)return;
        const lines=buf.split('\n');buf=lines.pop();
        if(!lines.length)continue;
        const update=JSON.parse(lines.at(-1));
        if(update.phase!=='race'||update.round!==auth.round||update.self!==auth.self)break;
        latest=performance.now();extend();onFrame(update);
      }
    }catch{
      // Polling remains active, including during stream negotiation.
    }finally{
      clearTimeout(timeout);
      if(controller===stream){stop();retryAfter=performance.now()+4000;}
    }
  }
  return {watch,live,stop,
    command:payload=>send('/room',payload,{signal:AbortSignal.timeout(2000)}),
    leave:auth=>send('/room',{...auth,action:'leave'},{keepalive:true}).catch(()=>{})
  };
}
