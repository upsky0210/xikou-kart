import { buildRibbonCourse } from './ribbon-course.js?build=20261117-full';
import { ROUTES, world } from './track-config.js?build=20261101-items1';
import { courtyardHeightAt, courtyardWidthAt } from './courtyard-route.js?build=20261101-items1';
import { DOOR, SURFACES, UPPER_Y } from './south-b1-route.js?build=20261219-manual10';

const grand = ROUTES.grand.points;
function nearest(points, target) {
  return points.reduce((best, p, i) => Math.hypot(p[0] - target[0], p[1] - target[1]) <
    Math.hypot(points[best][0] - target[0], points[best][1] - target[1]) ? i : best, 0);
}
const entrance = nearest(grand, [393, 1370]);
const lobby = nearest(grand.slice(entrance), [684, 1255]) + entrance;
const fieldJoin = nearest(grand.slice(0, entrance), [1705, 1598]);
const stadium = ROUTES.field.points.slice(0, -1).reverse();
const fieldStart = nearest(stadium, grand[fieldJoin]);
// The original outer route leaves halfway through the east bend. Join one
// complete stadium loop in the same direction before taking that exit.
const [jx, jz] = grand[fieldJoin], [sx, sz] = stadium[fieldStart];
const field = [...stadium.slice(fieldStart + 1), ...stadium.slice(0, fieldStart + 1)]
  .map(([x, z]) => [x + jx - sx, z + jz - sz]);
const track = [...grand.slice(0, fieldJoin + 1), ...field, ...grand.slice(fieldJoin + 1, lobby + 1)];
const join = SURFACES[0].x0;
const [lx, lz] = world(track.at(-1));
const lobbyY = courtyardHeightAt(lx, lz);
const innerStart = entrance + field.length;
const controls = track.map((pixel, i) => {
  const [x, z] = world(pixel);
  const onField = pixel[0] > 470 && pixel[0] < 1715 && pixel[1] > 1320 && pixel[1] < 1845;
  const half = i >= innerStart ? courtyardWidthAt(x, z) / 2 : onField || i < 30 ? 2.15 : 1.24;
  return [x, z, 0, half];
});
// Approach the opening between the gate-side walls squarely before turning
// north toward the entrance hall.
const turnIn = nearest(track.slice(innerStart), [393, 1300]) + innerStart;
const turnOut = nearest(track.slice(turnIn), [487, 1120]) + turnIn;
controls.splice(turnIn + 1, turnOut - turnIn - 1, [-39.28, 29.32, 2.12, .97], [-35.72, 29.32, 1.6, 1.02]);
function buildApproach(controls, innerIndex, direct) {
  const lobbyControl = controls.length - 1;
  if (direct) {
    // The west terrace connects to the foot of the second-floor ramp at grade.
    controls.push([lx - .05, 33.45, 2.45, 1.30], [-46.25, 33.45, 3.4, 1.55],
      [-46.25, -15.25, 2.65, 1.62], [direct.x, direct.z, 0, direct.half]);
  } else controls.push([lx - .05, 33.45, 2.45, 1.30], [-46.70, 33.45, 3.4, 1.55],
    [-46.70, DOOR.z, 3.3, 1.65], [join, DOOR.z, 0, 1.8]);

  return buildRibbonCourse(controls, stations => {
    const courtyardEnd = stations[lobbyControl];
    const climb = stations.at(-3) - 1.1;
    const smooth = t => {
      const u = Math.max(0, Math.min(1, t));
      return u * u * (3 - 2 * u);
    };
    const connectY = (x, z, s) => lobbyY * (1 - smooth((s - courtyardEnd) / 10)) + UPPER_Y * smooth((s - climb) / (direct ? 14 : 9));
    function checkpoints(from, to, step, label) {
      const marks = [];
      for (let s = from; s < to - 4; s += step) marks.push([s, label]);
      return marks;
    }
    const exteriorEnd = stations[innerIndex];
    return {
      interpolateHeight: true,
      ends: [[exteriorEnd, 'outdoor-campus', 'ground', direct ? '操場・南側直線' : '戶外・校園與操場', () => 0],
        [courtyardEnd, 'outdoor-courtyard', '1F', '穿堂與中庭', courtyardHeightAt],
        [stations.at(-1), 'outdoor-entry', '1F', direct ? '一樓・西側連通道' : '丙梯側・接入坡道', connectY]],
      gates: [...checkpoints(9, exteriorEnd, direct ? 21 : 29, direct ? '操場彎道' : '戶外巡迴'),
        ...checkpoints(exteriorEnd + 9, courtyardEnd, 16, '穿堂與中庭'),
        ...(direct ? [[courtyardEnd + 9, '西側連通道'], [climb + 18, '一樓高架道'], [stations.at(-1) - 5, '乙梯入口']]
          : [[courtyardEnd + 9, '丙梯外側接線'], [stations.at(-1) - 5, '丙梯入口']])],
    };
  });
}
const course = buildApproach(controls.slice(), innerStart);
export const { samples: OUTDOOR_SAMPLES, poseAt: outdoorPose, project: projectOutdoor, length: OUTDOOR_LENGTH,
  surfaceById: outdoorSurface } = course;
export const OUTDOOR_GATES = course.gates.map(g => ({ ...g, halfWidth: g.half + .07 }));
function spawnAt(pose, index) {
  const p = pose(index < 2 ? 3.5 : .55);
  const side = index % 2 ? .88 : -.88;
  return { ...p, x: p.x + Math.cos(p.yaw) * side, z: p.z - Math.sin(p.yaw) * side };
}

export function outdoorSpawn(index = 0) { return spawnAt(outdoorPose, index); }

export function climbCourse(upper) {
  const upperJoin = upper.northSurface('yi-2f-ramp').start;
  const joinPose = upper.northPose(upperJoin);
  const inner = controls.slice(innerStart);
  const route = buildApproach([[17, 63.2, 0, 2.15], [inner[0][0], 63.2, 9, 2.15], ...inner], 2, joinPose);
  return {
    upperJoin,joinPose,OUTDOOR_LENGTH:route.length,OUTDOOR_SAMPLES:route.samples,
    OUTDOOR_GATES:route.gates.map(g=>({...g,halfWidth:g.half+.07})),
    outdoorSpawn:(i=0)=>spawnAt(route.poseAt,i),
    outdoorPose:s=>s>route.length?upper.northPose(upperJoin+s-route.length):route.poseAt(s),
    projectOutdoor:route.project,outdoorSurface:route.surfaceById,
  };
}
