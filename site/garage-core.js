// Keep top speed, hitboxes and route rules identical for every driver.
export const talents={
  hare:['輕巧煞車','braking',1.08],dormouse:['追風加速','boostAccelerationMultiplier',1.06],
  cat:['靈巧回正','steeringReturnRate',1.1],
  giraffe:['高速轉向','yawRateHigh',1.05],
  koala:['穩穩煞車','braking',1.1],
  beagle:['敏捷起步','acceleration',1.06],
  raccoon:['快速反打','counterSteeringRate',1.12],
  horse:['出彎加速','boostAccelerationMultiplier',1.08],
  sheep:['滑行省力','rollingResistance',.8],
  boar:['擦牆耐撞','collisionSpeedRetention',1.12]
};
export function driverConfig(cfg,id){
  const [,key,mul]=talents[id];
  const tuned={...cfg,[key]:cfg[key]*mul};
  // The original courtyard atState returns the unmodified shared configuration.
  delete tuned.atState;
  return tuned;
}
export const paints=[
  ['原色',null,0],['海藍','#148ae3',0],['櫻桃','#ed345b',0],['薄荷','#00be94',15],
  ['葡萄','#9252d7',25],['冠軍金','#ffae1b',50]
];
export const styles=[['經典',null,0],['拉力賽','#fff7df',20],['星際翼','#42e6ff',40]];
export const parts={paint:paints,style:styles,
  wheels:[['原廠胎',null,0],['金環競速胎','#ffbd34',20],['極光胎','#65ffe0',30]],
  helmet:[['不戴帽',null,0],['海洋安全帽','#2989df',25],['火焰安全帽','#f05238',35]],
  jersey:[['原廠服',null,0],['綠色隊服','#06ae89',15],['紫色隊服','#a758e6',25]]};
export const experience=s=>s.finishes*50+s.wins*30+s.hits*5;
export function level(s){return 1+Math.floor(experience(s)/200);}
export const badges=[
  ['初次衝線',s=>s.finishes>0],['冠軍車手',s=>s.wins>0],['四線通關',s=>s.routes.length===4],
  ['動物隊長',s=>s.drivers.length>=8],['神射手',s=>s.hits>=3],['改裝達人',s=>s.owned.length>=3],
  ['全員到齊',s=>s.drivers.length>=10],['資深車手',s=>level(s)>=3]
];
export function readCollection(raw){
  let d;
  try{d=JSON.parse(raw);}catch{}
  const s={};
  for(const key of ['coins','finishes','wins','hits'])s[key]=Number.isSafeInteger(d?.[key])&&d[key]>=0?d[key]:0;
  for(const key of ['owned','drivers','routes'])s[key]=Array.isArray(d?.[key])?[...new Set(d[key].filter(v=>typeof v==='string'))]:[];
  for(const [kind,list] of Object.entries(parts)){
    const i=d?.[kind];
    s[kind]=Number.isInteger(i)&&list[i]&&(list[i][2]===0||s.owned.includes(kind+i))?i:0;
  }
  return s;
}
export function equip(s,kind,i){
  const part=Object.hasOwn(parts,kind)&&parts[kind][i];
  if(!part||!Number.isInteger(i))return false;
  if(part[2]&&!s.owned.includes(kind+i)){
    if(s.coins<part[2])return false;
    s.coins-=part[2];s.owned.push(kind+i);
  }
  s[kind]=i;return true;
}
export function reward(s,driver,route,place,hits=0){
  s.finishes++;s.hits+=hits;
  if(place===1)s.wins++;
  if(!s.routes.includes(route))s.routes.push(route);
  if(!s.drivers.includes(driver))s.drivers.push(driver);
  const earned=10+([0,10,6,3][place]||0);
  s.coins+=earned;return earned;
}
export function dressKart(T,car,body,profile,paint,style){
  body.material.color.set(paints[paint]?.[1]||profile.paint);
  let kit=car.getObjectByName('race-kit');
  if(!kit){
    kit=new T.Group();kit.name='race-kit';car.add(kit);
    const part=(parent,w,h,d,x,y,z,color)=>{
      const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,metalness:.3,roughness:.32}));
      mesh.position.set(x,y,z);parent.add(mesh);return mesh;
    };
    const rally=new T.Group(),wing=new T.Group();kit.add(rally,wing);
    for(const side of [-1,1]){
      part(rally,.18,.14,.33,side*.31,.85,-.76,'#fff7df');
      part(rally,.08,.16,.9,side*.68,.43,-.18,'#fff7df');
      part(rally,.14,.14,.15,side*.37,.55,.99,'#fff693');
      part(wing,.09,.42,.28,side*.57,.93,-.76,'#42e6ff').rotation.z=-side*.35;
      part(wing,.1,.12,.88,side*.68,.51,-.15,'#42e6ff');
    }
    part(wing,1.22,.09,.22,0,1.03,-.8,'#173d63');
    part(wing,1.24,.04,.04,0,1.04,-.92,'#42e6ff');
  }
  kit.children.forEach((g,i)=>g.visible=style===i+1);
}
