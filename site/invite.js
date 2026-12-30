import {invite} from './qr.js';
export function showCodes(box,code){
  box.replaceChildren();
  const lan=document.querySelector('meta[name="kart-invites"]');
  const urls=lan?lan.content.split(' ').filter(Boolean):[location.href];
  if(!urls.length)box.textContent='若要其他裝置掃碼，請使用 start-lan.cmd 開啟遊戲。';
  for(const base of urls){
    const canvas=document.createElement('canvas'),link=document.createElement('a');
    link.href=invite(canvas,code,base);link.textContent=link.href;
    canvas.style.cssText='display:block;width:216px;max-width:100%;margin:auto';
    link.style.cssText='display:block;overflow-wrap:anywhere;font-size:16px;color:inherit;text-align:center';
    box.append(canvas,link);
  }
}
