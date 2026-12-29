import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Junta las piezas que comparten grupo y material: se ven igual y se dibujan en una sola pasada.
 * Los grupos quedan como están, así que lo que se mueve se sigue moviendo.
 */
export function mergeParts(root: THREE.Object3D, keep: ReadonlySet<THREE.Object3D> = new Set()): void {
  for (const child of [...root.children]) {
    if (!(child instanceof THREE.Mesh)) mergeParts(child, keep);
  }
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  for (const child of root.children) {
    if (!(child instanceof THREE.Mesh) || keep.has(child)) continue;
    const bucket = buckets.get(child.material);
    if (bucket) bucket.push(child);
    else buckets.set(child.material, [child]);
  }
  for (const [material, meshes] of buckets) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((mesh) => {
      mesh.updateMatrix();
      // Solo se pueden juntar si ninguna usa índice, o si lo usan todas.
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      return geometry.applyMatrix4(mesh.matrix);
    });
    const merged = new THREE.Mesh(mergeGeometries(parts), material);
    merged.castShadow = true;
    root.remove(...meshes);
    root.add(merged);
  }
}
