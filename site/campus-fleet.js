import {CUP_PACE} from './drive-config.js';
import { DOOR, KART_CONFIG } from './south-b1-route.js?build=20261219-manual10';

const angle = value => Math.atan2(Math.sin(value), Math.cos(value));
export function campusDriver(outdoor, upper, index = 0) {
  return state => {
    const outside = !!outdoor.outdoorSurface(state.surface);
    const path = outside ? outdoor.outdoorPose : upper.northPose;
    const fast = state.surface === 'outdoor-campus';
    const look = fast ? Math.max(1.5, Math.min(3, 1 + state.speed * .21)) : 1.26;
    let target = { x: state.x + 2, z: DOOR.z };
    let pace = index===0 ? CUP_PACE.basement : 5.0;
    if (state.s !== undefined) {
      target = path(state.s + look);
      const here = path(state.s), future = path(state.s + (fast ? 5.8 : 2.2));
      pace = fast ? [CUP_PACE.outdoor, 8.5, 8.9, 8.25][index] : [3.6, 3.55, 3.69, 3.5][index];
      if (!fast && index === 0) {
        // Carry speed up straight ramps and ease off ahead of real bends.
        const bend = Math.max(Math.abs(angle(future.yaw - here.yaw)),
          Math.abs(angle(path(state.s + 3.6).yaw - here.yaw)));
        pace = 5.55 - 2.45 * Math.min(1, bend / .68);
        if (outdoor.upperJoin && outside && state.s > outdoor.OUTDOOR_LENGTH - 8) pace = Math.min(pace, 3.6);
      }
      if (fast) {
        const turning = Math.abs(angle(future.yaw - here.yaw));
        if(index!==0||turning>CUP_PACE.straightLimit)pace = Math.min(pace, 4.6 / (.51 + turning));
        if (here.half >= 1.85 && future.half >= 1.85 && turning < .09) {
          const side = [-.25, .58, -.62, .20][index];
          target = { x: target.x + Math.cos(target.yaw) * side, z: target.z - Math.sin(target.yaw) * side };
        }
      }
    }
    const desired = Math.atan2(target.x - state.x, target.z - state.z);
    const error = angle(desired - state.yaw);
    const steering = Math.atan(2 * KART_CONFIG.wheelbase * Math.sin(error) / Math.max(.7, Math.hypot(target.x - state.x, target.z - state.z)));
    if (Math.abs(steering) > .19) pace = Math.min(pace, fast ? 4 : 2.6);
    return { throttle: state.speed < pace, brake: state.speed > pace + .18,
      left: steering > Math.max(.007, state.steering + .007), right: steering < Math.min(-.007, state.steering - .007) };
  };
}

export function createCampusFleet(player, rivals) {
  const entries = [{ trial: player }, ...rivals];
  let remaining = 3, elapsed = 0;
  const finishes = [];
  return {
    entries, finishes,
    get time() { return elapsed; },
    get countdown() { return remaining; },
    get position() {
      const rank = finishes.indexOf(0);
      if (rank >= 0) return rank + 1;
      return 1 + entries.slice(1).filter(({ trial }) =>
        trial.passed > player.passed || trial.passed === player.passed && trial.distanceSinceGate > player.distanceSinceGate).length;
    },
    restart() {
      remaining = 3;
      elapsed = 0;
      finishes.length = 0;
      for (const entry of entries) {
        entry.trial.restart();
        entry.finishTime = null;
      }
    },
    advance(dt, input) {
      const paused = Math.min(remaining, dt);
      remaining -= paused;
      const driven = dt - paused;
      if (!driven) return;
      elapsed += driven;
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (entry.trial.complete && !entry.trial.state.speed) continue;
        entry.trial.advance(driven, i ? entry.input : input);
        if (entry.trial.complete && entry.finishTime == null) {
          finishes.push(i);
          entry.finishTime = elapsed;
        }
      }
    },
  };
}
