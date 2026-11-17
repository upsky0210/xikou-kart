import { buildRibbonCourse } from './ribbon-course.js?build=20261117-open-rooms';
import { GRADE, BLEND, RAMP_RUN, UPPER_Y, HALL, DOOR } from './south-b1-route.js?build=20261116-south-b1';

export const JOIN_X = HALL.east + 3 + RAMP_RUN + 3.5;
const wx = px => (px - 1100) / 18;
const wz = px => (px - 700) / 18;
export const NORTH_HALL = {
  west: wx(645), east: wx(1555), north: wz(150), south: wz(560), y: HALL.y,
  eastDoor: wz(150 + 410 * .52), westDoor: wz(150 + 410 * .93), doorWidth: 1.8,
};
const { west, east, eastDoor, westDoor } = NORTH_HALL;
const corridorX = wx((1505 + 1548) / 2);
const descent = { id: 'jia-ramp', crest: 43.5, foot: 43.5 - RAMP_RUN, z: -26.4, direction: 1 };
const ascent = { id: 'yi-ramp', foot: west - 3, crest: west - 3 - RAMP_RUN, z: westDoor, direction: -1 };
export const NORTH_RAMPS = [descent, ascent];

export function rampHeight(ramp, x) {
  const d = Math.min(RAMP_RUN, Math.max(0, (x - ramp.foot) * ramp.direction));
  const tail = RAMP_RUN - d;
  if (d <= BLEND) return HALL.y + GRADE * d * d / (2 * BLEND);
  if (tail <= BLEND) return UPPER_Y - GRADE * tail * tail / (2 * BLEND);
  return HALL.y + GRADE * (d - BLEND / 2);
}

// Each control point supplies a corner setback and a road half-width. Approach
// sections remain straight at the two existing door openings and on both ramps.
export const NORTH_POINTS = [
  [JOIN_X, DOOR.z, 0, 1.8], [46.0, DOOR.z, 2.5, 1.6],
  [46.0, 16.2, 2.8, 1.65], [37.8, 16.2, 2.6, 1.65],
  [31.15, 21.18, 2.2, 1.30], [corridorX, 21.18, 3.0, 1.31],
  [corridorX, 16.2, 0, 1.06], [corridorX, eastDoor, 2.6, 1.25],
  [28.9, eastDoor, 0, 1.45], [45.95, eastDoor, 2.65, 1.65],
  [45.95, descent.z, 2.35, 1.65], [descent.crest, descent.z, 0, 1.65],
  [descent.foot, descent.z, 0, 1.65], [29.9, descent.z, 2.42, 1.75],
  [29.9, eastDoor, 2.42, 1.68], [23.1, eastDoor, 0, 1.48],
  [20.6, -16.46, 2.1, 1.42], [-21.15, -16.46, 2.7, 1.42],
  [-21.45, westDoor, 2.32, 1.50], [-26.75, westDoor, 0, 1.60],
  [ascent.foot, westDoor, 0, 1.7], [ascent.crest, westDoor, 0, 1.7],
  [-43.2, westDoor, 0, 1.7],
];
export function northSections(controls) {
  return [
  [controls[6], 'ding-return-1f', '1F', '丁梯側・回廊'],
  [controls[8], 'zhishan-1f', '1F', '1F・至善樓走廊'],
  [controls[11], 'jia-1f', '1F', '1F・甲梯側平臺'],
  [controls[12], descent.id, null, '甲梯側・下坡', descent],
  [controls[15], 'jia-b1', 'B1', 'B1・甲梯側'],
  [controls[19], 'pingpong-b1', 'B1', 'B1・桌球教室'],
  [controls[20], 'yi-b1', 'B1', 'B1・乙梯側'],
  [controls[21], ascent.id, null, '乙梯側・上坡', ascent],
  [controls[22], 'yi-1f', '1F', '1F・乙梯側'],
].map(([end, id, floor, label, ramp]) =>
    [end, id, floor, label, ramp ? x => rampHeight(ramp, x) : () => floor === '1F' ? UPPER_Y : HALL.y]);
}

export function northCheckpoints(controls) {
  return [
  [controls[6] + 2, '至善樓走廊', 1.08],
  [controls[11] - 2.2, '甲梯坡頂', 1.4],
  [controls[15] + .28, '桌球教室・東門', 1.35],
  [(controls[16] + controls[17]) / 2, '紫色護墊柱', 1.4],
  [controls[20] - .52, '乙梯坡底', 1.5],
  [controls[21] + 2.2, '乙梯・一樓', 1.5],
];
}

export function northRooms(controls) {
  return [{
    x0: west, x1: east, z0: NORTH_HALL.north, z1: NORTH_HALL.south, y: HALL.y,
    surface: 'pingpong-b1', surfaces: ['jia-b1', 'pingpong-b1', 'yi-b1'],
    start: controls[14], end: controls[19],
  }];
}

const course = buildRibbonCourse(NORTH_POINTS, controls =>
  ({ ends: northSections(controls), gates: northCheckpoints(controls), rooms: northRooms(controls) }));
export const { samples: NORTH_SAMPLES, length: NORTH_LENGTH, surfaces: NORTH_SURFACES, heightAt: northHeight,
  surfaceById: northSurface, poseAt: northPose, project: projectNorth, openRoomAt, gates: NORTH_GATES } = course;
