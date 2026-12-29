import { DRIVE } from './drive-config.js?build=20261101-items1';
import { FixedSimulation, SpatialGrid, createState, resetState } from './drive-core.js?build=20261101-items1';
import { crossedGate } from './race-core.js?build=20261101-items1';

const metres = (x, z) => [(x - 1100) / 18, (z - 700) / 18];
const [west, north] = metres(645, 1060);
const [east, south] = metres(1555, 1245);
export const HALL = { west, east, north, south, y: -2.4, headroom: 2.36 };
export const DOOR = { z: north + (south - north) * .23, width: 1.8, height: 2.15, trim: .04 };
export const GRADE = .4;
export const BLEND = 1.8;
export const RAMP_RUN = 3.6 / GRADE + BLEND;
export const HALF_LANE = 1.8;
export const UPPER_Y = 1.2;
export const TRIAL_KART_SCALE = .85;
export const KART_CONFIG = {
  ...DRIVE,
  collisionRadius: .77 * TRIAL_KART_SCALE,
  collisionOffset: DRIVE.collisionOffset * TRIAL_KART_SCALE,
  wheelbase: DRIVE.wheelbase * TRIAL_KART_SCALE,
  carHeight: .055 + (1.92 - .055) * TRIAL_KART_SCALE,
  maxSpeed: 7,
};

const westFoot = west - 3;
const eastFoot = east + 3;
const westCrest = westFoot - RAMP_RUN;
const eastCrest = eastFoot + RAMP_RUN;
const x0 = westCrest - 4.2;
const x1 = eastCrest + 7;
const lane = { z0: DOOR.z - HALF_LANE, z1: DOOR.z + HALF_LANE };
export const SURFACES = [
  { id: 'west-1f', floor: '1F', x0, x1: westCrest, ...lane },
  { id: 'west-ramp', x0: westCrest, x1: westFoot, ...lane, ascending: false },
  { id: 'west-b1', floor: 'B1', x0: westFoot, x1: west, ...lane },
  { id: 'hall-b1', floor: 'B1', x0: west, x1: east, z0: north, z1: south },
  { id: 'east-b1', floor: 'B1', x0: east, x1: eastFoot, ...lane },
  { id: 'east-ramp', x0: eastFoot, x1: eastCrest, ...lane, ascending: true },
  { id: 'east-1f', floor: '1F', x0: eastCrest, x1, ...lane },
];
const surfacesById = new Map(SURFACES.map((surface, index) => [surface.id, { ...surface, index }]));

export function surfaceHeight(surfaceId, x) {
  const surface = surfacesById.get(surfaceId);
  if (surface.floor) return surface.floor === '1F' ? UPPER_Y : HALL.y;
  const d = Math.max(0, Math.min(RAMP_RUN, surface.ascending ? x - surface.x0 : surface.x1 - x));
  if (d <= BLEND) return HALL.y + GRADE * d * d / (2 * BLEND);
  const tail = RAMP_RUN - d;
  if (tail <= BLEND) return UPPER_Y - GRADE * tail * tail / (2 * BLEND);
  return HALL.y + GRADE * (d - BLEND / 2);
}

function contains(s, x, z) {
  return x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1;
}

// Resolve from the current road, with at most one neighbouring transition per physics step.
export function connectedSurface(id, x, z) {
  const current = surfacesById.get(id);
  if (!current) return null;
  if (contains(current, x, z)) return current.id;
  const next = SURFACES[current.index + (x < current.x0 ? -1 : 1)];
  return next && contains(next, x, z) ? next.id : null;
}

export function compatibleSurface(a, b) {
  const first = surfacesById.get(a), second = surfacesById.get(b);
  return !!first && !!second && (a === b || !!first.floor && first.floor === second.floor);
}

export function trialPose(surface, x, z = DOOR.z) {
  return { surface, x, z, yaw: Math.PI / 2, groundHeight: surfaceHeight(surface, x) };
}

export const START = trialPose('west-1f', westCrest - 1.25);
const gate = (surface, x, halfWidth, label, resetX = x + .12) =>
  ({ ...trialPose(surface, x), fx: 1, fz: 0, halfWidth, label, reset: trialPose(surface, resetX) });
export const GATES = [
  gate('west-b1', west - 1.05, 1.45, '丙梯坡底'),
  gate('hall-b1', west + 2.45, 1.12, '交通安全教室・西門'),
  gate('hall-b1', east - 5.1, 1.3, '溪口巴士'),
  gate('east-b1', east + 1.45, 1.45, '丁梯坡前平臺'),
  gate('east-1f', eastCrest + 2.5, 1.45, '丁梯・一樓'),
];

export function crossedTrialGate(from, to, target) {
  if (target.s !== undefined) {
    return from.surface === target.surface && to.surface === target.surface
      && Math.abs(from.s - target.s) < 1.2 && Math.abs(to.s - target.s) < 1.2
      && Math.abs(from.groundHeight - target.groundHeight) < .2
      && Math.abs(to.groundHeight - target.groundHeight) < .2
      && crossedGate(from, to, target) !== null;
  }
  return compatibleSurface(from.surface, target.surface)
    && compatibleSurface(to.surface, target.surface)
    && Math.abs(from.groundHeight - target.groundHeight) < .2
    && Math.abs(to.groundHeight - target.groundHeight) < .2
    && crossedGate(from, to, target) !== null;
}

export function createTrial(boxes, continuation = null, walls = [], {
  initialPassed = 0, manual = false, stopAtFinish = false, outdoor = null, spawn = 0, spatial = new SpatialGrid(boxes, walls),
} = {}) {
  const direct = outdoor?.upperJoin !== undefined;
  const gates = direct ? [...outdoor.OUTDOOR_GATES, ...continuation.STAGE_GATES]
    : [...outdoor?.OUTDOOR_GATES ?? [], ...GATES, ...continuation?.NORTH_GATES ?? []];
  function onOutdoor(id) { return id.startsWith('outdoor-'); }
  function resolveRoad(state) {
    if (outdoor && onOutdoor(state.surface)) {
      const start = SURFACES[0];
      // Switch at the common tangent, never by nearest floor in world space.
      if (direct && state.s > outdoor.OUTDOOR_LENGTH - .7 && state.x >= outdoor.joinPose.x) {
        const p = continuation.projectNorth(state.x, state.z, outdoor.upperJoin);
        return p && p.error < p.half - .07 ? p : null;
      }
      if (!direct && state.s > outdoor.OUTDOOR_LENGTH - 1 && contains(start, state.x, state.z)) {
        return { surface: start.id, groundHeight: UPPER_Y };
      }
      const projected = outdoor.projectOutdoor(state.x, state.z, state.s);
      if (projected && (projected.surface === 'outdoor-campus' || projected.error < projected.half - .04)) return projected;
      return null;
    }
    if (outdoor && state.surface === 'west-1f' && state.x < SURFACES[0].x0) {
      const projected = outdoor.projectOutdoor(state.x, state.z, outdoor.OUTDOOR_LENGTH);
      if (projected && projected.error < projected.half - .04) return projected;
    }
    if (direct && state.s < outdoor.upperJoin + .7 && state.x < outdoor.joinPose.x) {
      const p = outdoor.projectOutdoor(state.x, state.z, outdoor.OUTDOOR_LENGTH);
      return p && p.error < p.half - .07 ? p : null;
    }
    if (continuation) {
      const start = continuation.JOIN_X;
      if (state.s !== undefined) {
        if (!(state.s < .28 && state.x < start)) {
          const projected = continuation.projectNorth(state.x, state.z, state.s);
          const open = continuation.openRoomAt(state.x, state.z, state.surface, projected);
          if (open) return open;
          return projected && projected.error < projected.half - .07 ? projected : null;
        }
        const south = SURFACES.at(-1);
        return contains(south, state.x, state.z) ? { s: undefined, surface: south.id, groundHeight: UPPER_Y } : null;
      }
      if (state.surface === 'east-1f' && state.x >= start) {
        const projected = continuation.projectNorth(state.x, state.z, 0);
        return projected && projected.error < projected.half - .07 ? projected : null;
      }
    }
    const id = connectedSurface(state.surface, state.x, state.z);
    return id ? { surface: id, groundHeight: surfaceHeight(id, state.x) } : null;
  }
  let lastRoad;
  function road(state) {
    const { x, z, s, surface } = state;
    if (!lastRoad || x !== lastRoad.x || z !== lastRoad.z || s !== lastRoad.s || surface !== lastRoad.surface) {
      lastRoad = { x, z, s, surface, pose: resolveRoad(state) };
    }
    return lastRoad.pose;
  }
  const grid = {
    nearby(x, z, radius, state) {
      const resolved = road(state);
      const ground = resolved?.groundHeight ?? state.groundHeight;
      const surface = resolved?.surface ?? state.surface;
      const course = onOutdoor(surface) ? 'outdoor' : (resolved ? resolved.s : state.s) === undefined ? 'south' : 'north';
      return [...spatial.nearby(x, z, radius)].filter(box =>
        (!box.course || box.course === course || box.course === 'outdoor-entry' && surface === 'outdoor-entry'
          || box.course === 'outdoor-base' && course === 'outdoor' && surface !== 'outdoor-entry')
        && !box.driveOverOn?.includes(surface)
        && box.y2 > ground + .085 && box.y1 < ground + KART_CONFIG.carHeight);
    },
  };
  const initialPose = initialPassed ? gates[initialPassed - 1].reset : outdoor?.outdoorSpawn(spawn) ?? START;
  const state = Object.assign(createState(initialPose), initialPose);
  const connectorConfig = continuation && { ...KART_CONFIG, maxSpeed: 5.6 };
  const exteriorConfig = { ...KART_CONFIG, maxSpeed: 11 };
  const cfg = continuation ? { ...KART_CONFIG, atState: s => onOutdoor(s.surface)
    ? (s.surface === 'outdoor-campus' ? exteriorConfig : connectorConfig)
    : s.s === undefined ? KART_CONFIG : connectorConfig } : KART_CONFIG;
  const simulation = new FixedSimulation(state, grid, null, cfg);
  let previousPose = null;
  let blockedTime = 0, recoveries = 0, anchor = null;
  // The outdoor base also contains raised paths from later in the lap.
  // Guide a departing kart along its current ribbon before it reaches those paths.
  function guideEdge(next, projection, previous) {
    const margin = projection.half - projection.error;
    if (margin > .8) return;
    const center = outdoor.outdoorPose(projection.s);
    const side = (next.x - center.x) * Math.cos(center.yaw) - (next.z - center.z) * Math.sin(center.yaw);
    const heading = next.yaw - center.yaw;
    if (side * Math.sin(heading) <= 0) return;
    const target = center.yaw - Math.sign(side) * .16;
    const delta = Math.atan2(Math.sin(target - next.yaw), Math.cos(target - next.yaw));
    const turn = cfg.fixedStep * 3.2;
    next.yaw += Math.max(-turn, Math.min(turn, delta));
    if (margin < .25) {
      // Cancel outward motion without pushing the kart through a solid wall.
      next.x = previous.x;
      next.z = previous.z;
      next.speed = Math.min(next.speed, 5);
      next.steering = 0;
    }
  }
  let passed = initialPassed;
  let gateDistance = 0;
  function place(pose) {
    previousPose = null;
    blockedTime = 0;anchor = null;
    simulation.clear();
    resetState(state, pose);
    Object.assign(state, { s: undefined, room: undefined }, pose);
    gateDistance = 0;
  }
  return {
    state, grid, gates, spatial,
    // Interpolate between physics ticks on high-refresh displays. The chase
    // camera and kart must use exactly the same position.
    renderPose() {
      if (!previousPose || previousPose.surface !== state.surface) return state;
      const t = Math.min(1, simulation.accumulator / cfg.fixedStep);
      const mix = key => previousPose[key] + (state[key] - previousPose[key]) * t;
      return { ...state, x: mix('x'), z: mix('z'), yaw: mix('yaw'), groundHeight: mix('groundHeight'),
        s: state.s === undefined ? undefined : mix('s') };
    },
    get passed() { return passed; },
    setManual(value) { manual = !!value; },
    get recoveries() { return recoveries; },
    get complete() { return passed === gates.length; },
    get distanceSinceGate() { return state.distance - gateDistance; },
    reset() { place(passed ? gates[passed - 1].reset : initialPose); },
    restart() { passed = initialPassed; recoveries = 0; place(initialPose); },
    advance(seconds, input) {
      const braking = { handbrake: true };
      const resolveInput = stopAtFinish
        ? current => passed === gates.length ? braking : typeof input === 'function' ? input(current) : input
        : input;
      let controls;
      simulation.advance(seconds, current => {
        const { x, z, yaw, groundHeight, surface, s } = current;
        previousPose = { x, z, yaw, groundHeight, surface, s };
        controls = typeof resolveInput === 'function' ? resolveInput(current) : resolveInput;
        return controls;
      }, (previous, next) => {
        const steering = controls.manual && (controls.left || controls.right);
        // Slide along narrow outdoor edges instead of rejecting all motion.
        if (outdoor && (next.surface === 'outdoor-courtyard' || next.surface === 'outdoor-entry')) {
          const p = road(next) ?? outdoor.projectOutdoor(next.x, next.z, next.s);
          if (p && p.error > p.half - .32 && next.speed > 0) {
            const center = outdoor.outdoorPose(p.s);
            const nx = Math.cos(center.yaw), nz = -Math.sin(center.yaw);
            const side = Math.sign((next.x - center.x) * nx + (next.z - center.z) * nz);
            const outward = side * ((next.x - previous.x) * nx + (next.z - previous.z) * nz);
            if (outward > 0 && !manual) {
              const correction = Math.min(outward, p.error - p.half + .32);
              next.x -= side * nx * correction;
              next.z -= side * nz * correction;
              if (!steering) {
                const delta = center.yaw - side * .12 - next.yaw;
                const turn = cfg.fixedStep * 3.2;
                next.yaw += Math.max(-turn, Math.min(turn, Math.atan2(Math.sin(delta), Math.cos(delta))));
                if (side * next.steering > 0) next.steering = 0;
              }
            }
          }
        }
        let result = road(next);
        if (outdoor && controls.throttle && !controls.brake && !controls.handbrake) {
          if (!manual && !steering && next.surface === 'outdoor-campus' && result?.surface === 'outdoor-campus' && next.speed > 0 && result.error > result.half - .8) {
            guideEdge(next, result, previous);
            result = road(next);
          }
          // Count rejected moves and pillar jitter too. A kart moving along
          // the rail quickly leaves this small neighbourhood.
          if (!result || next.collisionPulse > 0) {
            if (!anchor || Math.hypot(previous.x-anchor.x,previous.z-anchor.z)>.23) {
              anchor = previous;
              blockedTime = 0;
            }
            blockedTime += cfg.fixedStep;
          } else {anchor = null;blockedTime = 0;}
          if (blockedTime >= 1.2) {
            recoveries++;
            place(passed ? gates[passed - 1].reset : initialPose);
            return false;
          }
        } else {anchor = null;blockedTime = 0;}
        if (!result) {
          next.distance -= Math.hypot(next.x-previous.x,next.z-previous.z);
          Object.assign(next, previous, { speed: 0 });
          next.collisionPulse = .22;
          return;
        }
        const from = { ...previous, surface: next.surface, groundHeight: next.groundHeight, s: next.s };
        next.surface = result.surface;
        next.groundHeight = result.groundHeight;
        next.s = result.s;
        next.room = result.room;
        if (gates[passed] && crossedTrialGate(from, next, gates[passed])) {
          passed++;
          gateDistance = state.distance;
        }
      });
    },
  };
}

export function groundCut() {
  return [
    [x0, lane.z0], [west, lane.z0], [west, north], [east, north],
    [east, lane.z0], [x1, lane.z0], [x1, lane.z1], [east, lane.z1],
    [east, south], [west, south], [west, lane.z1], [x0, lane.z1],
  ];
}
