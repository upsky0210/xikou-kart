import { buildRibbonCourse } from './ribbon-course.js?build=20261117-open-rooms';
import { JOIN_X, NORTH_GATES as BASE_GATES, NORTH_HALL, NORTH_LENGTH, NORTH_POINTS, northSections, northCheckpoints, northRooms } from './north-b1-route.js?build=20261219-manual10';
import { GRADE, BLEND, RAMP_RUN } from './south-b1-route.js?build=20261219-manual10';

export { JOIN_X, NORTH_HALL };
export const UPPER_START = NORTH_LENGTH;
const x = px => (px - 1100) / 18;
const z = px => (px - 700) / 18;
const west = x(675);
const east = x(1532);
const stationZ = z(364);
const courtyardZ = z(565);
const gymDoor = z(150 + 435 * .82);
export const THIRD_COURTYARD = {
  east, west, south: z(1082.5), returnZ: courtyardZ,
  eastEdges: [x(1510), x(1555)],
  southEdges: [z(1060), z(1105)],
  westEdges: [x(645), x(705)],
};
export const GYM = {
  x0: x(705), x1: x(1510), z0: z(150), z1: z(585), y: 12, door: gymDoor,
  stageZ: z(367.5), lip: x(1510) - .17 - 4.8, finish: x(1510) - .17 - 3.45,
};
const extra = [], index = new Map();
function add(tag, ...point) {
  index.set(tag, NORTH_POINTS.length + extra.length);
  extra.push(point);
}
function flat(x0, z0, corner = 0, half = 1.6) {
  add(Symbol(), x0, z0, corner, half);
}

flat(-46.25, NORTH_HALL.westDoor, 2.65);
flat(-46.25, -15.25, 2.65);
add('yi2-base', -43.5, -15.25, 0, 1.62);
add('yi2-top', -43.5 + RAMP_RUN, -15.25, 0, 1.62);
flat(-29.05, -15.25, 2.65);
flat(-29.05, -9.1, 2.55);
flat(west, -9.1, 2.62, 1.35);
flat(west, stationZ, 2.58, 1.38);
add('station', -19.1, stationZ, 0, 1.45);
add('station-east', 20.1, stationZ, 0, 1.45);
flat(45.95, stationZ, 2.7);
flat(45.95, -26.4, 2.35);
add('jia3-base', 43.5, -26.4, 0, 1.65);
add('jia3-top', 43.5 - RAMP_RUN, -26.4, 0, 1.65);
flat(29.9, -26.4, 2.42, 1.7);
flat(29.9, stationZ, 2.42, 1.68);
flat(east, stationZ, 2.7, 1.30);
add('east-3f', east, courtyardZ - 3.5, 0, 1.08);
add('east-straight', east, 9.6, 0, 1.08);
flat(east, THIRD_COURTYARD.south, 2.55, 1.20);
add('south-3f', 19.0, THIRD_COURTYARD.south, 0, 1.13);
add('south-middle', 0, THIRD_COURTYARD.south, 0, 1.13);
flat(west, THIRD_COURTYARD.south, 2.60, 1.23);
add('west-3f', west, 16.9, 0, 1.30);
add('west-straight', west, 7.3, 0, 1.30);
flat(west, courtyardZ, 2.55, 1.16);
add('court-west', -27.6, courtyardZ, 0, 1.10);
flat(-46.25, courtyardZ, 2.65);
flat(-46.25, -15.25, 2.65);
add('yi4-base', -43.5, -15.25, 0, 1.62);
add('yi4-top', -43.5 + RAMP_RUN, -15.25, 0, 1.62);
flat(-29.1, -15.25, 2.03);
flat(-29.1, gymDoor, 2.12);
add('gym-door', GYM.x0 + 2.2, gymDoor, 0, 1.24);
flat(-12.5, GYM.stageZ, 4.2, 3.6);
add('court', 3, GYM.stageZ, 0, 4.15);
add('stage-base', GYM.lip - 4.6, GYM.stageZ, 0, 2.25);
add('stage-top', GYM.lip, GYM.stageZ, 0, 2.25);
add('stage-end', GYM.x1 - .45, GYM.stageZ, 0, 2.0);

export function slopeHeight(ramp, position) {
  const run = Math.abs(ramp.end - ramp.start);
  const distance = Math.max(0, Math.min(run, (position - ramp.start) * Math.sign(ramp.end - ramp.start)));
  const slope = ramp.rise / (run - ramp.blend);
  if (distance < ramp.blend) return ramp.low + slope * distance ** 2 / (2 * ramp.blend);
  const tail = run - distance;
  if (tail < ramp.blend) return ramp.low + ramp.rise - slope * tail ** 2 / (2 * ramp.blend);
  return ramp.low + slope * (distance - ramp.blend / 2);
}

const before = tag => extra[index.get(tag) - NORTH_POINTS.length][0];
const ramp = (start, end, low, rise = GRADE * (RAMP_RUN - BLEND), blend = BLEND) =>
  ({ start: before(start), end: before(end), low, rise, blend });
export const UPPER_RAMPS = {
  'yi-2f-ramp': ramp('yi2-base', 'yi2-top', 1.2),
  'jia-3f-ramp': ramp('jia3-base', 'jia3-top', 4.8),
  'yi-4f-ramp': ramp('yi4-base', 'yi4-top', 8.4),
  'stage-ramp': ramp('stage-base', 'stage-top', 12, 1, .7),
};

const spans = [
  ['yi2-base', 'yi-1f-return', '1F', '乙梯側・一樓折返', 1.2],
  ['yi2-top', 'yi-2f-ramp', null, '乙梯側・上二樓'],
  ['station', 'yi-2f', '2F', '2F・乙梯側西走廊', 4.8],
  ['station-east', 'station-2f', '2F', '2F・溪仔口捷運站', 4.8],
  ['jia3-base', 'jia-2f', '2F', '2F・甲梯側折返', 4.8],
  ['jia3-top', 'jia-3f-ramp', null, '甲梯側・上三樓'],
  ['south-3f', 'zhishan-3f', '3F', '3F・至善樓東走廊', 8.4],
  ['west-3f', 'courtyard-south-3f', '3F', '3F・勤學樓中庭側走廊', 8.4],
  ['court-west', 'courtyard-west-3f', '3F', '3F・思源樓中庭側走廊', 8.4],
  ['yi4-base', 'yi-3f', '3F', '3F・乙梯側折返', 8.4],
  ['yi4-top', 'yi-4f-ramp', null, '乙梯側・上四樓'],
  ['gym-door', 'west-4f', '4F', '4F・活動中心西走廊', 12],
  ['stage-base', 'gym-4f', '4F', '4F・活動中心球場', 12],
  ['stage-top', 'stage-ramp', null, '活動中心・舞台坡道'],
  ['stage-end', 'stage-4f', '4F', '4F・紅布幕舞台', 13],
];

const course = buildRibbonCourse([...NORTH_POINTS, ...extra], controls => {
  const at = tag => controls[index.get(tag)];
  return {
    ends: [...northSections(controls), ...spans.map(([tag, id, floor, label, y]) =>
      [at(tag), id, floor, label, UPPER_RAMPS[id] ? x0 => slopeHeight(UPPER_RAMPS[id], x0) : () => y])],
    rooms: [...northRooms(controls), {
      x0: GYM.x0, x1: GYM.x1, z0: GYM.z0, z1: GYM.z1, y: GYM.y,
      surface: 'gym-4f', surfaces: ['west-4f', 'gym-4f'], start: at('gym-door') - 2.4, end: at('stage-base'),
      leave: (x0, z0, nearby) => nearby?.surface === 'stage-ramp' &&
        x0 <= UPPER_RAMPS['stage-ramp'].start + .15 && Math.abs(z0 - GYM.stageZ) <= nearby.half,
    }, {
      x0: GYM.lip, x1: GYM.x1 - .17, z0: GYM.stageZ - 5.5, z1: GYM.stageZ + 5.5, y: 13,
      surface: 'stage-4f', surfaces: ['stage-ramp', 'stage-4f'], start: at('stage-top'), end: at('stage-end'),
    }],
    gates: [...northCheckpoints(controls),
      [at('yi2-top') + 1.1, '乙梯・二樓', 1.48],
      [at('station') + 14, '溪仔口捷運站', 1.42],
      [at('jia3-top') + 1.2, '甲梯・三樓', 1.46],
      [at('east-straight'), '至善樓東走廊', 1.02],
      [at('south-middle'), '勤學樓南走廊', 1.08],
      [at('west-straight'), '思源樓西走廊', 1.23],
      [at('yi4-top') + 1.2, '乙梯・四樓', 1.48],
      [at('court') - 2, '活動中心球場', 8.75],
      [at('stage-top') + GYM.finish - GYM.lip, '紅布幕舞台終點', 1.85]],
  };
});
export const { samples: NORTH_SAMPLES, length: NORTH_LENGTH_WITH_STAGE, surfaces: NORTH_SURFACES,
  heightAt: northHeight, surfaceById: northSurface, poseAt: northPose, project: projectNorth, openRoomAt, gates: NORTH_GATES } = course;
export const STAGE_GATES = NORTH_GATES.slice(BASE_GATES.length);
