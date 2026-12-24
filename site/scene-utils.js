import { mergeGeometries } from './campus/vendor/three/examples/jsm/utils/BufferGeometryUtils.js?build=20261102-features1';
export function prepareStaticScene(T,scene,keepIndices=false) {
  // M0 freezes the inherited scene. Batch visible opaque meshes by material,
  // applying world transforms before moving them out of their original parents.
  // Transparent meshes retain their original sorting and scene hierarchy.
  scene.updateMatrixWorld(true);
  const bins=new Map();
  scene.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh||Array.isArray(o.material)||o.material.transparent)return;
    for(let p=o;p;p=p.parent)if(!p.visible)return;
    const key=[o.material.uuid,o.castShadow,o.receiveShadow,o.renderOrder].join('|');
    if(!bins.has(key))bins.set(key,[]);bins.get(key).push(o);
  });
  let mergedMeshes=0,removedMeshes=0;
  for(const list of bins.values()){
    if(list.length<2)continue;
    let geometry = keepIndices ? mergeStaticBuffers(T, list) : null;
    if (!geometry) {
      const needColor=list.some(o=>o.geometry.attributes.color);
      const geometries=list.map(o=>{
        const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
        for(const k of Object.keys(g.attributes))if(!['position','normal','uv','color'].includes(k))g.deleteAttribute(k);
        g.clearGroups();g.morphAttributes={};g.applyMatrix4(o.matrixWorld);
        const n=g.attributes.position.count;
        if(!g.attributes.normal)g.computeVertexNormals();
        if(!g.attributes.uv)g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(n*2),2));
        if(needColor&&!g.attributes.color)g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(n*3).fill(1),3));
        return g;
      });
      geometry=mergeGeometries(geometries,false);geometries.forEach(g=>g.dispose());
    }
    if(!geometry)continue;
    const mesh=new T.Mesh(geometry,list[0].material);mesh.castShadow=list[0].castShadow;mesh.receiveShadow=list[0].receiveShadow;mesh.renderOrder=list[0].renderOrder;
    scene.add(mesh);for(const o of list)o.removeFromParent();mergedMeshes++;removedMeshes+=list.length;
  }
  return {mergedMeshes,removedMeshes};
}

// Write into the final buffers directly. Keep the source indices so each
// shared vertex is transformed once, even on the high-detail campus meshes.
function mergeStaticBuffers(T, meshes) {
  const usable = meshes.every(({ geometry: g }) => {
    const { position, normal, uv, color } = g.attributes;
    return normal && position.itemSize === 3 && normal.itemSize === 3
      && (!uv || uv.itemSize === 2) && (!color || color.itemSize === 3)
      && [position, normal, uv, color].every(a => !a ||
        (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && !a.normalized));
  });
  if (!usable) return null;
  let vertices = 0, indices = 0;
  for (const {geometry} of meshes) {
    vertices += geometry.attributes.position.count;
    indices += geometry.index?.count ?? geometry.attributes.position.count;
  }
  const result = new T.BufferGeometry();
  // Fully expanded batches already have one vertex per triangle corner.
  const index = !meshes.some(o=>o.geometry.index) ? null : vertices < 65535 ? new Uint16Array(indices) : new Uint32Array(indices);
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2);
  const color = meshes.some(o => o.geometry.attributes.color) ? new Float32Array(vertices * 3).fill(1) : null;
  const normalMatrix = new T.Matrix3();
  let offset = 0, cursor = 0;
  for (const {geometry, matrixWorld} of meshes) {
    const a = geometry.attributes;
    const count = a.position.count;
    const source = geometry.index?.array;
    const length = source?.length ?? count;
    if (index) for (let i = 0; i < length; i++) index[cursor++] = offset + (source ? source[i] : i);
    const p = position.subarray(offset * 3, (offset + count) * 3);
    const n = normal.subarray(offset * 3, (offset + count) * 3);
    p.set(a.position.array);
    n.set(a.normal.array);
    new T.BufferAttribute(p, 3).applyMatrix4(matrixWorld);
    new T.BufferAttribute(n, 3).applyNormalMatrix(normalMatrix.getNormalMatrix(matrixWorld));
    if (a.uv) uv.set(a.uv.array, offset * 2);
    if (a.color) color.set(a.color.array, offset * 3);
    offset += count;
  }
  if (index) result.setIndex(new T.BufferAttribute(index, 1));
  result.setAttribute('position', new T.BufferAttribute(position, 3));
  result.setAttribute('normal', new T.BufferAttribute(normal, 3));
  result.setAttribute('uv', new T.BufferAttribute(uv, 2));
  if (color) result.setAttribute('color', new T.BufferAttribute(color, 3));
  return result;
}
