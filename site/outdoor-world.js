import { addRibbonGeometry } from './north-b1-world.js?build=20261219-manual10';
import { addTrialMarkers } from './south-b1-world.js?build=20261219-manual10';
import { OUTDOOR_GATES, OUTDOOR_SAMPLES } from './outdoor-route.js?build=20261219-manual10';
import { DOOR } from './south-b1-route.js?build=20261219-manual10';
import { prepareStaticScene } from './scene-utils.js?build=20261101-items1';
import { wallHeight } from './courtyard-world.js?build=20261101-items1';

export const OUTDOOR_CUTS = [
  { x0: -25.4, x1: -20.95, z0: 30.1, z1: 35.18, y0: .02, y1: 3.62 },
  { x0: -48.35, x1: -23.4, z0: 31.72, z1: 35.18, y0: .02, y1: 3.62 },
  { x0: -48.45, x1: -44.35, z0: DOOR.z - 1.9, z1: 34.9, y0: .02, y1: 3.62 },
  { x0: -47.2, x1: -42.98, z0: DOOR.z - 1.92, z1: DOOR.z + 2.1, y0: .45, y1: 3.62 },
];
export function inOutdoorOpening({ x, y, z }) {
  return OUTDOOR_CUTS.some(c => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1 && y > c.y0 && y < c.y1);
}

export function addOutdoorWorld({ THREE: T, scene, floors, mx, mz }, route) {
  const group = new T.Group();
  group.name = 'Full campus outdoor approach';
  scene.add(group);
  const walls = addRibbonGeometry(T, group, route?.OUTDOOR_SAMPLES ?? OUTDOOR_SAMPLES, {
    omitRoad: () => false, roof: p => p.groundHeight + .36, course: 'outdoor-entry',
    curbs: p => p.surface === 'outdoor-entry' && p.groundHeight > .10, lift: .067,
  });
  prepareStaticScene(T, group);
  const floor = floors.find(f => f.id === '1F'), data = window.CAMPUS;
  const baseOnly = o => ({ ...o, course: 'outdoor-base' });
  const boxes = floor.boxes.filter(b => b.y1 < 3.2 && b.y2 > .15).map(baseOnly);
  for (const w of floor.walk) {
    if (w.kind === 'outdoor' || w.kind === 'stair' || w.room?.type === 'garden') continue;
    boxes.push(baseOnly({ ...w.m, y1: 0, y2: w.room?.ground ? .01 : 1.21 }));
  }
  for (const rect of [...data.stairs.map(s => s.rect), ...['stage', 'pool', 'pond'].map(k => data.outdoor[k]).filter(Boolean)]) {
    const [x1, z1, x2, z2] = rect;
    boxes.push(baseOnly({ x1: mx(x1), z1: mz(z1), x2: mx(x2), z2: mz(z2), y1: 0, y2: 3.4 }));
  }
  walls.push(...floor.segs.filter(s => s.h > .15).map(s => baseOnly(wallHeight(s))));
  return { group, boxes, walls, markers: addTrialMarkers(T, group, route?.OUTDOOR_GATES ?? OUTDOOR_GATES) };
}
