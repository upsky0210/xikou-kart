import { gym } from './campus/js/furniture.js?build=20261117-stage';
import { addRibbonGeometry } from './north-b1-world.js?build=20261219-manual10';
import { addTrialMarkers } from './south-b1-world.js?build=20261219-manual10';
import { prepareStaticScene } from './scene-utils.js?build=20261101-items1';
import { GYM, NORTH_SAMPLES, STAGE_GATES, THIRD_COURTYARD, UPPER_RAMPS, UPPER_START, slopeHeight } from './upper-route.js?build=20261219-manual10';

function cut(x0, x1, z0, z1, y, height = 2.21) {
  return { x0, x1, z0, z1, y0: y + .03, y1: y + height };
}
function slopeCut(ramp, z) {
  const x0 = Math.min(ramp.start, ramp.end) - .14;
  const x1 = Math.max(ramp.start, ramp.end) + .14;
  return { x0, x1, z0: z - 1.86, z1: z + 1.86, y0: ramp.low - .16, y1: ramp.low + ramp.rise + 2.4, ramp };
}
const { eastEdges, westEdges, southEdges, returnZ } = THIRD_COURTYARD;
export const UPPER_CUTS = [
  cut(-48.1, -41.8, -17.12, -7.55, 1.2, 2.42),
  slopeCut(UPPER_RAMPS['yi-2f-ramp'], -15.25),
  cut(-32.86, -26.9, -17.13, -7.20, 4.8),
  cut(-30.2, -21.85, -10.8, -7.3, 4.8),
  cut(-25.18, -21.55, -20.36, -7.25, 4.8),
  cut(-24.2, 45.8, -20.22, -17.05, 4.8),
  cut(42.0, 47.75, -28.28, -17.0, 4.8),
  slopeCut(UPPER_RAMPS['jia-3f-ramp'], -26.4),
  cut(27.95, 33.0, -28.23, -16.72, 8.4),
  cut(23.6, 30.3, -20.42, -16.92, 8.4),
  // Keep the 30 cm wall, doors and railings at the actual edges of each corridor.
  // The three rectangles overlap only where the kart turns at the corners.
  cut(eastEdges[0] + .16, eastEdges[1] - .16, -19.2, southEdges[1] - .16, 8.4),
  cut(westEdges[0] + .16, eastEdges[1] - .16, southEdges[0] + .16, southEdges[1] - .16, 8.4),
  cut(westEdges[0] + .16, westEdges[1] - .16, returnZ - 1.40, southEdges[1] - .16, 8.4),
  cut(-46.8, -24.8, -9.19, -5.82, 8.4),
  cut(-48.0, -41.8, -17.18, -5.7, 8.4),
  slopeCut(UPPER_RAMPS['yi-4f-ramp'], -15.25),
  cut(-32.96, -26.9, -17.14, -8.92, 12),
  cut(-29.3, GYM.x0 + .28, GYM.door - 1.37, GYM.door + 1.37, 12, 2.32),
];
export function inUpperOpening({ x, y, z }) {
  return UPPER_CUTS.some(c => {
    if (!(x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1 && y > c.y0 && y < c.y1)) return false;
    const rampY = c.ramp && slopeHeight(c.ramp, x);
    return !c.ramp || y > rampY - .14 && y < rampY + 2.4;
  });
}

export function addUpperWorld(T, scene, start = UPPER_START) {
  const group = new T.Group();
  group.name = 'Upper campus and stage trial';
  scene.add(group);
  const samples = NORTH_SAMPLES.filter(p => p.s >= start - 1e-6);
  const walls = addRibbonGeometry(T, group, samples, {
    omitRoad: p => p.x > GYM.x0 + .22 && ['west-4f', 'gym-4f', 'stage-4f'].includes(p.surface),
    roof: p => p.groundHeight + .42,
    lift: .032,
  });
  // Follow the grade at both ends of every stripe. A flat decal clips
  // through the transition between a landing and a steep ramp.
  const vertices=[];
  for(const ramp of Object.values(UPPER_RAMPS)){
    const direction=Math.sign(ramp.end-ramp.start);
    const centre=samples.find(p=>UPPER_RAMPS[p.surface]===ramp);
    if(!centre)continue;
    for(let d=1;d<Math.abs(ramp.end-ramp.start)-.5;d+=1.85){
      const vertex=(along,side)=>{
        const x=ramp.start+direction*(d+along);
        vertices.push(x,slopeHeight(ramp,x)+.082,centre.z+side);
      };
      for(const side of [-.82,.82]){
        vertex(-.32,side);vertex(.18,0);vertex(.43,0);
        vertex(.43,0);vertex(-.07,side);vertex(-.32,side);
      }
    }
  }
  const stripes=new T.BufferGeometry();
  stripes.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  group.add(new T.Mesh(stripes,new T.MeshBasicMaterial({color:'#69f5d4',side:T.DoubleSide})));
  prepareStaticScene(T, group);
  const boxes = [];
  const room = new T.Group();
  room.name = 'Activity centre';
  group.add(room);
  const x = (GYM.x0 + GYM.x1) / 2;
  const put = (material, du, dv, h, u, v, y) => {
    const cx = x + v, cz = GYM.z0 + .17 + u, cy = GYM.y + y + h / 2;
    const object = new T.Mesh(new T.BoxGeometry(dv, h, du), material);
    object.position.set(cx, cy, cz);
    room.add(object);
    const deck = y === 0 && h === 1 && du === 11;
    if (y + h <= .085) return;
    boxes.push({ x1: cx - dv / 2, x2: cx + dv / 2, z1: cz - du / 2, z2: cz + du / 2, y1: cy - h / 2, y2: cy + h / 2,
      driveOverOn: deck ? ['stage-ramp', 'stage-4f'] : undefined });
  };
  put.spot = () => {};
  gym(put, { L: GYM.z1 - GYM.z0 - .34, W: GYM.x1 - GYM.x0 - .34 });
  // Match the visible enclosure and leave the Kart opening in the west wall.
  const wall = (ax, az, bx, bz) => walls.push({ ax, az, bx, bz, y1: GYM.y, y2: GYM.y + 3.5, thickness: .15 });
  wall(GYM.x0, GYM.z0, GYM.x1, GYM.z0);
  wall(GYM.x0, GYM.z1, GYM.x1, GYM.z1);
  wall(GYM.x1, GYM.z0, GYM.x1, GYM.z1);
  wall(GYM.x0, GYM.z0, GYM.x0, GYM.door - 1.37);
  wall(GYM.x0, GYM.door + 1.37, GYM.x0, GYM.z1);
  const barrier = new T.MeshLambertMaterial({ color: '#485b67' });
  const frontDoor = GYM.z0 + (GYM.z1 - GYM.z0) * .18;
  for (const [at, z] of [[GYM.x0, frontDoor], [GYM.x1, frontDoor], [GYM.x1, GYM.door]]) {
    put(barrier, 1.70, .19, .68, z - GYM.z0 - .17, at - x, 0);
  }
  prepareStaticScene(T, room);
  const markers = addTrialMarkers(T, group, STAGE_GATES);
  return { boxes, markers, walls };
}
