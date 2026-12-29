import { tableTennisHall } from './campus/js/furniture.js?build=20261117-north-b1';
import { addTrialMarkers } from './south-b1-world.js?build=20261219-manual10';
import { prepareStaticScene } from './scene-utils.js?build=20261101-items1';
import { HALL, UPPER_Y } from './south-b1-route.js?build=20261219-manual10';
import { JOIN_X, NORTH_GATES, NORTH_HALL, NORTH_RAMPS, NORTH_SAMPLES, rampHeight } from './north-b1-route.js?build=20261219-manual10';

const { west, east, north, south, eastDoor, westDoor, doorWidth } = NORTH_HALL;
const [jia, yi] = NORTH_RAMPS;
function cut(x0, x1, z0, z1, y0, y1, ramp) {
  return { x0, x1, z0, z1, y0, y1, ramp };
}
export const NORTH_CUTS = [
  cut(JOIN_X - .2, 47.7, 14.3, 24.3, .98, 3.64),
  cut(32.05, JOIN_X, 14.2, 22.75, .98, 3.64),
  cut(22.35, 33.4, 18.0, 22.48, .98, 3.54),
  cut(22.52, 24.83, eastDoor - .75, 20.6, 1.205, 3.62),
  cut(22.2, 29.1, eastDoor - 2.05, eastDoor + 3.2, 1.02, 3.6),
  cut(28.9, 47.2, eastDoor - 2.0, eastDoor + 1.85, 1.02, 3.66),
  cut(40.65, 47.72, jia.z - 1.86, eastDoor + .08, 1.02, 3.66),
  cut(jia.foot - .1, jia.crest + .14, jia.z - 1.83, jia.z + 1.83, -3, 3.64, jia),
  cut(east - .21, jia.foot + .55, jia.z - 1.84, eastDoor + 1.9, -3, .08),
  cut(west - .16, east + .16, north - .16, south + .16, -3, .08),
  cut(yi.crest - .13, yi.foot + .13, westDoor - 1.87, westDoor + 1.87, -3, 3.64, yi),
  cut(yi.foot - .12, west + .21, westDoor - 1.8, westDoor + 1.8, -3, .08),
  cut(-43.5, yi.crest + .1, westDoor - 1.9, westDoor + 1.9, -3, 3.64),
];

export function inNorthOpening({ x, y, z }) {
  return NORTH_CUTS.some(c => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1 && y > c.y0
    && y < (c.ramp ? rampHeight(c.ramp, x) + 2.4 : c.y1));
}

export function addRibbonGeometry(T, group, samples, { omitRoad, roof, course = 'north', lift = .006, curbs = () => true }) {
  const walls = [];
  const paint = color => new T.MeshLambertMaterial({ color, side: T.DoubleSide });
  const asphalt = paint('#3d4c58'), retaining = paint('#97a3a3'), line = paint('#ffd56d');
  function strip(vertices, material) {
    if (vertices.length < 12) return;
    const indices = [];
    for (let i = 0; i < vertices.length / 3 - 2; i += 2) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    group.add(new T.Mesh(geo, material));
  }
  const edge = (p, side) => {
    const width = p.half * side;
    return [p.x + Math.cos(p.yaw) * width, p.z - Math.sin(p.yaw) * width];
  };
  let road = [], bed = [], sides = [[], []], dash = [];
  function flush() {
    strip(road, asphalt);
    strip(bed, retaining);
    sides.forEach(vertices => strip(vertices, retaining));
    road = [];
    bed = [];
    sides = [[], []];
  }
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i], next = samples[i + 1];
    const y = p.groundHeight;
    if (omitRoad(p)) flush();
    else {
      const [lx, lz] = edge(p, -1), [rx, rz] = edge(p, 1);
      road.push(lx, y + lift, lz, rx, y + lift, rz);
      bed.push(lx, y - .085, lz, rx, y - .085, rz);
      for (const [side, vertices, x, z] of [[-1, sides[0], lx, lz], [1, sides[1], rx, rz]]) {
        if (!curbs(p)) continue;
        vertices.push(x, y - .085, z, x, roof(p), z);
        if (next && !omitRoad(next) && curbs(next)) {
          const [bx, bz] = edge(next, side);
          walls.push({ ax: x, az: z, bx, bz, y1: Math.min(y, next.groundHeight) - .1, y2: Math.max(roof(p), roof(next)), thickness: .035, course });
        }
      }
    }
    if (p.s % 2.4 < .92) {
      const dx = Math.cos(p.yaw) * .055, dz = -Math.sin(p.yaw) * .055;
      dash.push(p.x - dx, y + lift + .025, p.z - dz, p.x + dx, y + lift + .025, p.z + dz);
    } else if (dash.length) {
      strip(dash, line);
      dash = [];
    }
  }
  flush();
  strip(dash, line);

  return walls;
}

export function addNorthWorld(T, scene, continueUp = false) {
  const group = new T.Group();
  group.name = 'North basement trial';
  scene.add(group);
  const boxes = [];
  const paint = color => new T.MeshLambertMaterial({ color, side: T.DoubleSide });
  const retaining = paint('#97a3a3');
  const hallWall = paint('#ece5d9'), trim = paint('#f2f3f0');
  function mesh(geometry, material) {
    const object = new T.Mesh(geometry, material);
    group.add(object);
    return object;
  }
  function box(material, w, h, d, x, y, z, solid = true) {
    const object = mesh(new T.BoxGeometry(w, h, d), material);
    object.position.set(x, y, z);
    if (solid) boxes.push({ x1: x - w / 2, x2: x + w / 2, y1: y - h / 2, y2: y + h / 2, z1: z - d / 2, z2: z + d / 2 });
    return object;
  }
  const walls = addRibbonGeometry(T, group, NORTH_SAMPLES, {
    omitRoad: p => p.groundHeight === HALL.y && p.x >= west && p.x <= east,
    roof: p => p.groundHeight < 0 ? Math.max(.10, p.groundHeight + .5) : p.groundHeight + .5,
  });

  // Reuse the campus table-tennis furniture, retaining the real columns as
  // obstacles. Keep the existing door centres and widen the clear openings for karts.
  const hallX = (west + east) / 2;
  const furniture = new T.Group();
  furniture.name = 'Table-tennis classroom furniture';
  group.add(furniture);
  tableTennisHall((material, du, dv, h, u, v, y) => {
    const object = box(material, dv, h, du, hallX + v, HALL.y + h / 2 + y, north + u, h + y > .085);
    furniture.add(object);
  }, { L: south - north, W: east - west });
  prepareStaticScene(T, furniture);
  const h = 2.36;
  for (const z of [north, south]) box(hallWall, east - west, h, .22, hallX, HALL.y + h / 2, z);
  for (const [x, z] of [[west, westDoor], [east, eastDoor]]) {
    for (const [a, b] of [[north, z - doorWidth / 2], [z + doorWidth / 2, south]]) {
      box(hallWall, .25, h, b - a, x, HALL.y + h / 2, (a + b) / 2);
    }
    const header = .30;
    box(trim, .30, header, doorWidth, x, HALL.y + h - header / 2, z);
    for (const sign of [-1, 1]) box(trim, .29, h - header, .05, x, HALL.y + (h - header) / 2, z + sign * (doorWidth / 2 + .026));
  }
  if (!continueUp) box(retaining, .22, .72, 3.4, NORTH_SAMPLES.at(-1).x, UPPER_Y + .35, westDoor);
  prepareStaticScene(T,group,true);
  return { group, boxes, walls, markers: addTrialMarkers(T, group, NORTH_GATES) };
}
