const mix = (a, b, f) => a + (b - a) * f;

export function buildRibbonCourse(points, describe) {
  const corners = points.map(([x, z, setback, half], i) => {
    const adjacent = [points[i - 1], points[i + 1]];
    const distance = p => p ? Math.hypot(p[0] - x, p[1] - z) : 0;
    const available = Math.min(setback, ...adjacent.map(p => distance(p) * (p?.[2] ? .48 : .90)));
    function toward(p) {
      if (!p || !available) return { x, z, half };
      const fraction = available / distance(p);
      return { x: mix(x, p[0], fraction), z: mix(z, p[1], fraction), half: mix(half, p[3], fraction) };
    }
    return { entry: toward(points[i - 1]), center: { x, z, half }, exit: toward(points[i + 1]) };
  });

  const base = [];
  let station = 0;
  const controls = [];
  function append(p) {
    const last = base.at(-1);
    const length = last ? Math.hypot(p.x - last.x, p.z - last.z) : 0;
    if (last && length < 1e-5) return;
    station += length;
    base.push({ ...p, s: station });
  }
  function sample(a, b, middle = null) {
    const chord = Math.hypot(b.x - a.x, b.z - a.z);
    if (chord < 1e-5) return;
    let arc;
    if (middle) {
      const d = Math.hypot(middle.x - a.x, middle.z - a.z);
      const ux = (middle.x - a.x) / d, uz = (middle.z - a.z) / d;
      const vx = (b.x - middle.x) / d, vz = (b.z - middle.z) / d;
      const angle = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
      if (Math.abs(angle) > .001) {
        const r = d / Math.tan(angle / 2);
        arc = { angle, cx: a.x - uz * r, cz: a.z + ux * r, radius: Math.abs(r) };
      }
    }
    const steps = Math.ceil((arc ? arc.radius * Math.abs(arc.angle) : chord) / .12);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const half = mix(a.half, b.half, t);
      if (arc) {
        const cs = Math.cos(arc.angle * t), sn = Math.sin(arc.angle * t);
        append({ x: arc.cx + (a.x - arc.cx) * cs - (a.z - arc.cz) * sn,
          z: arc.cz + (a.x - arc.cx) * sn + (a.z - arc.cz) * cs, half });
      } else append({ x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), half });
    }
  }
  append(corners[0].exit);
  controls.push(0);
  for (let i = 1; i < corners.length; i++) {
    const corner = corners[i];
    sample(corners[i - 1].exit, corner.entry);
    controls.push(station);
    sample(corner.entry, corner.exit, corner.center);
  }
  const { ends, gates: markers, rooms = [], interpolateHeight = false } = describe(controls);
  const surfaces = ends.map(([end, id, floor, label, elevation], i) =>
    ({ end, start: ends[i - 1]?.[0] ?? 0, id, floor, label, elevation }));
  const byId = new Map(surfaces.map(surface => [surface.id, surface]));
  const length = base.at(-1).s;

  function at(s) {
    return surfaces.find(surface => s <= surface.end + 1e-6) ?? surfaces.at(-1);
  }
  function height(surface, x, z, s) {
    return surface.elevation(x, z, s);
  }
  function heightAt(surfaceId, x) {
    return height(byId.get(surfaceId), x);
  }
  function surfaceById(id) {
    return byId.get(id);
  }
  const samples = base.map((p, i) => {
    const a = base[i - 1] ?? p, b = base[i + 1] ?? p;
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const surface = at(p.s);
    return { ...p, yaw, surface: surface.id, groundHeight: height(surface, p.x, p.z, p.s) };
  });
  function sampleIndex(s) {
    let lo = 0, hi = samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].s < s) lo = mid + 1; else hi = mid;
    }
    return lo;
  }
  function poseAt(s) {
    return samples[sampleIndex(s)];
  }

  const openRooms = rooms.map(room => {
    const first = sampleIndex(room.start), last = sampleIndex(room.end);
    const direction = Math.sign(samples[last].x - samples[first].x);
    return { ...room, first, last, direction };
  });
  function openRoomAt(x, z, current, nearby) {
    const room = openRooms.find(r => r.surfaces.includes(current) &&
      x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && !r.leave?.(x, z, nearby));
    if (!room) return null;
    // Room position along the course follows the travel axis. Lateral movement
    // across the floor does not change the room or select a neighbouring floor.
    let lo = room.first, hi = room.last;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((samples[mid].x - x) * room.direction < 0) lo = mid + 1;
      else hi = mid;
    }
    const b = samples[lo], a = samples[Math.max(room.first, lo - 1)];
    const t = a.x === b.x ? 0 : Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x)));
    return { surface: room.surface, groundHeight: room.y, s: mix(a.s, b.s, t), room };
  }

  // Search only around the previous station, so roads on different floors
  // can share the same horizontal coordinates.
  function project(x, z, previous) {
    let best = null, distance = Infinity;
    const start = Math.max(0, sampleIndex(previous - .95) - 1);
    for (let i = start; i + 1 < samples.length; i++) {
      const a = samples[i], b = samples[i + 1];
      if (a.s > previous + .95) break;
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      const error = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      if (error >= distance) continue;
      const s = mix(a.s, b.s, t);
      best = { s, half: mix(a.half, b.half, t), error, sampleHeight: mix(a.groundHeight, b.groundHeight, t) };
      distance = error;
    }
    if (!best) return null;
    const surface = at(best.s);
    const { sampleHeight, ...projection } = best;
    return { ...projection, surface: surface.id, groundHeight: interpolateHeight ? sampleHeight : height(surface, x, z, best.s) };
  }

  function checkpoint(station, label, halfWidth) {
    const p = poseAt(station), reset = poseAt(station + .34);
    return { ...p, fx: Math.sin(p.yaw), fz: Math.cos(p.yaw), halfWidth, label, reset: { ...reset } };
  }
  return { samples, length, surfaces, heightAt, surfaceById, poseAt, project, openRoomAt,
    gates: markers.map(marker => checkpoint(...marker)) };
}
