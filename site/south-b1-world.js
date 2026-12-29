import { prepareStaticScene } from './scene-utils.js';
import { trafficBasement } from './campus/js/basement.js?build=20261116-south-b1';
import { BLEND, DOOR, GATES, GRADE, HALF_LANE, HALL, RAMP_RUN, SURFACES, UPPER_Y, surfaceHeight } from './south-b1-route.js?build=20261219-manual10';

const [westLanding, westRamp, westFoot, , eastFoot, eastRamp, eastLanding] = SURFACES;
const cutHalfWidth = HALF_LANE + .06;
const openingHeight = 2.4;
const seam = .22;

function opening(x) {
  if (x > westLanding.x0 - seam && x < HALL.west + seam) return westRamp;
  if (x > HALL.east - seam && x < eastLanding.x1 + seam) return eastRamp;
  return null;
}

export function inRampOpening({ x, y, z }) {
  const ramp = opening(x);
  return !!ramp && Math.abs(z - DOOR.z) < cutHalfWidth && y < surfaceHeight(ramp.id, x) + openingHeight;
}

// Remove the parts of the inherited stairs, foundations and outdoor fixtures
// that enter the kart opening. The remaining campus and stair flights stay visible.
export function openSouthApproaches(T, scene, cuts = [], indoorCuts = []) {
  const indoor = { value: true };
  const openings = [...cuts, ...indoorCuts];
  const materials = new Set();
  const bounds = new T.Box3();
  scene.updateMatrixWorld(true);
  scene.traverseVisible(o => {
    if (!o.isMesh) return;
    if (o.isInstancedMesh) {
      if (!o.boundingBox) o.computeBoundingBox();
      bounds.copy(o.boundingBox);
    } else {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      bounds.copy(o.geometry.boundingBox);
    }
    bounds.applyMatrix4(o.matrixWorld);
    const south = bounds.max.z >= DOOR.z - cutHalfWidth && bounds.min.z <= DOOR.z + cutHalfWidth
      && bounds.min.y <= UPPER_Y + openingHeight
      && (bounds.min.x < HALL.west + seam && bounds.max.x > westLanding.x0 - seam
        || bounds.min.x < eastLanding.x1 + seam && bounds.max.x > HALL.east - seam);
    const north = openings.some(c => bounds.min.x < c.x1 && bounds.max.x > c.x0 && bounds.min.z < c.z1
      && bounds.max.z > c.z0 && bounds.min.y < c.y1 && bounds.max.y > c.y0);
    if (south || north) for (const material of [o.material].flat()) materials.add(material);
  });
  const n = value => value.toFixed(7);
  function cutSlope(ramp) {
    const upper = ramp.start !== undefined;
    const foot = upper ? ramp.start : ramp.foot;
    const direction = upper ? Math.sign(ramp.end - ramp.start) : ramp.direction;
    const low = upper ? ramp.low : HALL.y;
    const rise = upper ? ramp.rise : UPPER_Y - HALL.y;
    const run = upper ? Math.abs(ramp.end - ramp.start) : RAMP_RUN;
    const blend = upper ? ramp.blend : BLEND;
    const grade = rise / (run - blend);
    return `
      float d = clamp((kartX - ${n(foot)}) * ${n(direction)}, 0.0, ${n(run)});
      float tail = ${n(run)} - d;
      float y = ${n(low)} + ${n(grade)} * (d - ${n(blend / 2)});
      if (d <= ${n(blend)}) y = ${n(low)} + ${n(grade / (2 * blend))} * d * d;
      if (tail <= ${n(blend)}) y = ${n(low + rise)} - ${n(grade / (2 * blend))} * tail * tail;
      if (vKartCutWorld.y < y + ${n(openingHeight)} ${upper ? '&& vKartCutWorld.y > y - 0.14' : ''}) discard;
    `;
  }
  for (const material of materials) {
    const compile = material.onBeforeCompile.bind(material);
    const cacheKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => cacheKey + (openings.length ? '|campus-b1-approaches' : '|south-approaches');
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      shader.vertexShader = 'varying vec3 vKartCutWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vec4 kartPoint = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
          kartPoint = batchingMatrix * kartPoint;
        #endif
        #ifdef USE_INSTANCING
          kartPoint = instanceMatrix * kartPoint;
        #endif
        vKartCutWorld = (modelMatrix * kartPoint).xyz;
      `);
      shader.uniforms.kartIndoor = indoor;
      shader.fragmentShader = 'uniform bool kartIndoor;\nvarying vec3 vKartCutWorld;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        float kartX = vKartCutWorld.x;
        bool westCut = kartX > ${n(westLanding.x0 - seam)} && kartX < ${n(HALL.west + seam)};
        bool eastCut = kartX > ${n(HALL.east - seam)} && kartX < ${n(eastLanding.x1 + seam)};
        if (kartIndoor && (westCut || eastCut) && abs(vKartCutWorld.z - ${n(DOOR.z)}) < ${n(cutHalfWidth)}) {
          float d = clamp(westCut ? ${n(westFoot.x0)} - kartX : kartX - ${n(eastFoot.x1)}, 0.0, ${n(RAMP_RUN)});
          float tail = ${n(RAMP_RUN)} - d;
          float ceiling = ${n(HALL.y + openingHeight)} + ${n(GRADE)} * (d - ${n(BLEND / 2)});
          if (d <= ${n(BLEND)}) ceiling = ${n(HALL.y + openingHeight)} + ${n(GRADE / (2 * BLEND))} * d * d;
          if (tail <= ${n(BLEND)}) ceiling = ${n(UPPER_Y + openingHeight)} - ${n(GRADE / (2 * BLEND))} * tail * tail;
          if (vKartCutWorld.y < ceiling) discard;
        }
        ${openings.map((c, index) => `
          ${index === cuts.length ? 'if (kartIndoor) {' : ''}
          if (kartX > ${n(c.x0)} && kartX < ${n(c.x1)} &&
              vKartCutWorld.z > ${n(c.z0)} && vKartCutWorld.z < ${n(c.z1)} &&
              vKartCutWorld.y > ${n(c.y0)} && vKartCutWorld.y < ${n(c.y1)}) {
            ${c.ramp ? cutSlope(c.ramp) : 'discard;'}
          }
        `).join('')}
        ${indoorCuts.length ? '}' : ''}
      `);
    };
  }
  return indoor;
}

export function addSouthWorld(T, scene, joinX = null, openStart = false) {
  const group = new T.Group();
  group.name = 'South basement trial';
  scene.add(group);
  const boxes = [];
  const concrete = new T.MeshLambertMaterial({ color: '#a6afac', side: T.DoubleSide });
  const asphalt = new T.MeshLambertMaterial({ color: '#414e58', side: T.DoubleSide });
  const stripes = new T.MeshBasicMaterial({ color: '#f6d271', side: T.DoubleSide });
  const white = new T.MeshBasicMaterial({ color: '#ecf7eb', side: T.DoubleSide });

  function mesh(geometry, material, x = 0, y = 0, z = 0, parent = group) {
    const object = new T.Mesh(geometry, material);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }
  function box(material, w, h, d, x, y, z) {
    return mesh(new T.BoxGeometry(w, h, d), material, x, y, z);
  }
  function capture(object) {
    object.updateMatrixWorld(true);
    const { min, max } = new T.Box3().setFromObject(object);
    boxes.push({ x1: min.x, y1: min.y, z1: min.z, x2: max.x, y2: max.y, z2: max.z });
  }
  function strip(positions, material) {
    const indices = [];
    for (let i = 0; i < positions.length / 3 - 2; i += 2) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return mesh(geometry, material);
  }
  function road(s, from, to, z0, z1, lift, material) {
    const samples = Math.max(1, Math.ceil((to - from) / .16));
    const vertices = [];
    for (let i = 0; i <= samples; i++) {
      const x = from + (to - from) * i / samples;
      const y = surfaceHeight(s.id, x) + lift;
      vertices.push(x, y, z0, x, y, z1);
    }
    strip(vertices, material);
  }

  for (const surface of SURFACES) {
    const s = joinX !== null && surface.id === 'east-1f' ? { ...surface, x1: joinX } : surface;
    const isHall = s.id === 'hall-b1';
    if (!isHall) {
      road(s, s.x0, s.x1, s.z0, s.z1, 0, asphalt);
      for (const z of [s.z0, s.z1]) {
        const vertices = [];
        const samples = Math.ceil((s.x1 - s.x0) / .16);
        for (let i = 0; i <= samples; i++) {
          const x = s.x0 + (s.x1 - s.x0) * i / samples;
          const y = surfaceHeight(s.id, x);
          vertices.push(x, y - .13, z, x, Math.max(.16, y + .55), z);
        }
        strip(vertices, concrete);
        boxes.push({ x1: s.x0, x2: s.x1, z1: z - .035, z2: z + .035, y1: HALL.y - .25, y2: 1.76, course: 'south' });
        const inner = z === s.z0 ? z + .14 : z - .14;
        road(s, s.x0, s.x1, inner - .043, inner + .043, .019, stripes);
      }
    }
    for (let x = s.x0 + .5; x + .8 < s.x1; x += isHall ? 2.45 : 1.65) {
      road(s, x, x + .8, DOOR.z - .044, DOOR.z + .044, isHall ? .045 : .025, isHall ? stripes : white);
    }
  }

  // Reuse the classroom model in its original local axes. Only physical furniture
  // and trim enter the driving grid. Floor graphics remain flush with the road.
  const center = (HALL.north + HALL.south) / 2;
  const L = HALL.east - HALL.west, W = HALL.south - HALL.north;
  function put(material, w, d, h, u, v, y) {
    const object = box(material, w, h, d, HALL.west + u, HALL.y + y + h / 2, center + v);
    if (y + h > .085) capture(object);
  }
  put.geo = (material, geometry, u, v, y, yaw = 0) => {
    const object = mesh(geometry, material, HALL.west + u, HALL.y + y, center + v);
    object.rotation.y = yaw;
    if (y > .085) capture(object);
  };
  trafficBasement(put, { L, W, toLocal: (x, z) => [x - HALL.west, z - center] }, {
    doorPts: [{ x: HALL.west, z: DOOR.z }, { x: HALL.east, z: DOOR.z }],
  });
  const caps = [];
  if (!openStart) caps.push(SURFACES[0].x0);
  if (joinX === null) caps.push(SURFACES.at(-1).x1);
  for (const x of caps) {
    for (let i = 0; i < 6; i++) {
      capture(box(i % 2 ? concrete : stripes, .23, .8, .6, x, 1.6, DOOR.z - 1.5 + .6 * i));
    }
  }
  prepareStaticScene(T,group,true);
  return { group, boxes, markers: addTrialMarkers(T, group, GATES) };
}

export function addTrialMarkers(T, group, gates) {
  const lamp = new T.MeshBasicMaterial({ color: '#ffeba6' });
  return gates.map(gate => {
    const marker = new T.Group();
    marker.rotation.y = Math.atan2(gate.fx, gate.fz);
    marker.position.set(gate.x, gate.groundHeight, gate.z);
    group.add(marker);
    const h = 1.96, w = gate.halfWidth;
    const glow = new T.MeshBasicMaterial({ color: '#6bffd3', transparent: true, opacity: .13, side: T.DoubleSide, depthWrite: false });
    function part(geometry, material, x, y) {
      const mesh = new T.Mesh(geometry, material);
      mesh.position.set(x, y, 0);
      marker.add(mesh);
    }
    part(new T.PlaneGeometry(w * 2, h), glow, 0, h / 2);
    for (const x of [-w, w]) part(new T.BoxGeometry(.033, h, .038), lamp, x, h / 2);
    part(new T.BoxGeometry(w * 2, .034, .038), lamp, 0, h);
    return marker;
  });
}
