import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ring } from '../game/ringCourse';
import { PARK_LIMIT } from '../sim/flightModel';
import { createHouse } from './houses';
import { matteGround, plain, textured } from './materials';
import { FENCES, FENCE_HEIGHT, HOUSES, TREES, TRUNK_RADIUS, seededRandom } from './parkLayout';
import { WASH_GLSL, type Wind } from './wind';

/** Dibuja muchas copias de una forma en una sola pasada. */
export function instances<T>(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: readonly T[],
  place: (object: THREE.Object3D, item: T, index: number) => void,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const helper = new THREE.Object3D();
  items.forEach((item, i) => {
    helper.position.set(0, 0, 0);
    helper.rotation.set(0, 0, 0);
    helper.scale.set(1, 1, 1);
    place(helper, item, i);
    helper.updateMatrix();
    mesh.setMatrixAt(i, helper.matrix);
  });
  return mesh;
}

export function createPark(wind: Wind): THREE.Group {
  const park = new THREE.Group();
  const random = seededRandom(21);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), matteGround(0x78b856, 520));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  // Se dibuja al final: así no se calcula lo que queda tapado.
  ground.renderOrder = 1;
  park.add(ground);

  // Manchas de césped: ayudan a notar el movimiento y la altura.
  const patches = instances(
    new THREE.CircleGeometry(1, 20),
    matteGround(0x6ba94c),
    Array.from({ length: 70 }, () => [random(), random(), random()] as const),
    (object, [x, z, size]) => {
      object.position.set((x - 0.5) * PARK_LIMIT * 2, 0.01, (z - 0.5) * PARK_LIMIT * 2);
      object.rotation.x = -Math.PI / 2;
      object.scale.setScalar(1 + size * 3);
    },
  );
  patches.receiveShadow = true;
  patches.renderOrder = 1;
  park.add(patches);

  const flowers = instances(
    new THREE.SphereGeometry(0.1, 8, 6),
    plain(0xffffff, 0.5),
    Array.from({ length: 260 }, () => [random(), random()] as const),
    (object, [x, z]) => object.position.set((x - 0.5) * PARK_LIMIT * 2, 0.1, (z - 0.5) * PARK_LIMIT * 2),
  );
  const flowerColors = [0xff5d8f, 0xffd23f, 0xffffff, 0x9d6bff].map((color) => new THREE.Color(color));
  for (let i = 0; i < flowers.count; i++) flowers.setColorAt(i, flowerColors[i % flowerColors.length]!);
  park.add(flowers);

  const trunks = instances(
    new THREE.CylinderGeometry(TRUNK_RADIUS * 0.8, TRUNK_RADIUS, 1, 10),
    textured('bark', { color: 0x8a5a3b }),
    TREES,
    (object, tree) => {
      object.position.set(tree.x, tree.trunk / 2, tree.z);
      object.scale.y = tree.trunk;
    },
  );
  const crowns = instances(crownGeometry(), leavesMaterial(wind), TREES, (object, tree) => {
    object.position.set(tree.x, tree.crownY, tree.z);
    object.scale.setScalar(tree.crown);
  });
  const crownColors = [0x3f9b4f, 0x55ad4c, 0x2f8a56, 0x86b83f].map((color) => new THREE.Color(color));
  TREES.forEach((_, i) => crowns.setColorAt(i, crownColors[i % crownColors.length]!));
  trunks.castShadow = crowns.castShadow = true;
  park.add(trunks, crowns);

  for (const house of HOUSES) park.add(createHouse(house));

  park.add(createFences());
  park.add(createPad());
  // Nada de esto se mueve: no hace falta recalcular su posición en cada cuadro.
  park.updateMatrixWorld(true);
  park.traverse((object) => {
    object.matrixAutoUpdate = object.matrixWorldAutoUpdate = false;
  });

  return park;
}

/** Las copas se mecen con la brisa y se apartan un poco del drone. Los choques no cambian. */
function leavesMaterial(wind: Wind): THREE.Material {
  const material = textured('leaves', { size: 0.4 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wind.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + WASH_GLSL)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vec3 tree = instanceMatrix[3].xyz;
        vec3 fromDrone = tree - washAt;
        vec2 sway = breeze(tree.xz) * 0.25
          + normalize(fromDrone.xz + 0.0001) * 0.12 * exp(-dot(fromDrone, fromDrone) * 0.12);
        float flutter = sin(windTime * 6.0 + dot(position, vec3(9.0, 7.0, 8.0))) * 0.012;
        transformed.xz += sway * (position.y * 0.5 + 0.5);
        transformed += normal * flutter;`);
  };
  return material;
}

/** Copa con bultos, como un montón de hojas. Nunca sale de la esfera de los choques. */
function crownGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 4);
  const random = seededRandom(33);
  const bumps = Array.from({ length: 26 }, () => {
    const y = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const side = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(angle) * side, y, Math.sin(angle) * side);
  });
  const position = geometry.attributes.position!;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).normalize();
    const nearest = Math.max(...bumps.map((bump) => bump.dot(point)));
    point.multiplyScalar(0.72 + 0.28 * THREE.MathUtils.smoothstep(nearest, 0.72, 1));
    position.setXYZ(i, point.x, point.y, point.z);
  }
  // Se unen los puntos repetidos para que la luz quede suave.
  geometry.deleteAttribute('normal');
  const crown = mergeVertices(geometry);
  crown.computeVertexNormals();
  return crown;
}

/** Todas las cercas en dos pasadas: una para los postes y otra para las tablas. */
function createFences(): THREE.Group {
  const edges = [-1, 1].flatMap((side) => {
    const edge = side * (PARK_LIMIT + 1);
    const length = PARK_LIMIT * 2 + 2;
    return [
      { x: edge, z: 0, width: 0.2, depth: length },
      { x: 0, z: edge, width: length, depth: 0.2 },
    ];
  });
  const posts: { x: number; z: number }[] = [];
  const rails: THREE.BufferGeometry[] = [];
  for (const { x, z, width, depth } of [...FENCES, ...edges]) {
    const alongX = width > depth;
    const length = Math.max(width, depth);
    const last = Math.round(length);
    for (let i = 0; i <= last; i++) {
      const offset = (i / last - 0.5) * (length - 0.16);
      posts.push({ x: x + (alongX ? offset : 0), z: z + (alongX ? 0 : offset) });
    }
    for (const y of [0.45, 0.95]) {
      const size = [alongX ? length : 0.08, 0.14, alongX ? 0.08 : length] as const;
      rails.push(new THREE.BoxGeometry(...size).translate(x, y, z));
    }
  }
  // Cada malla tiene su propio material: si una instanciada y una normal lo comparten,
  // Three.js vuelve a preparar el shader varias veces por cuadro.
  const wood = () => textured('wood', { color: 0xc49a6c });
  const postMesh = instances(new THREE.BoxGeometry(0.16, FENCE_HEIGHT, 0.16), wood(), posts, (object, post) => {
    object.position.set(post.x, FENCE_HEIGHT / 2, post.z);
  });
  const railMesh = new THREE.Mesh(mergeGeometries(rails), wood());
  postMesh.castShadow = railMesh.castShadow = true;
  return new THREE.Group().add(postMesh, railMesh);
}

export function createPad(): THREE.Group {
  const pad = new THREE.Group();
  const disc = (radius: number, color: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), plain(color, 0.45));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.receiveShadow = true;
    pad.add(mesh);
  };
  disc(1.6, 0xff8c42, 0.02);
  disc(1.35, 0x2f4858, 0.03);
  disc(0.5, 0xff8c42, 0.04);
  return pad;
}

/** Aros del circuito. El siguiente brilla y se agranda apenas. */
export class RingsView {
  readonly group = new THREE.Group();
  private readonly waiting = new THREE.MeshStandardMaterial({ color: 0x4d8fd1, roughness: 0.25 });
  private readonly done = new THREE.MeshStandardMaterial({ color: 0x4caf50, transparent: true, opacity: 0.35 });
  private readonly next = new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0xff9500, roughness: 0.25 });
  private meshes: THREE.Mesh[] = [];

  show(rings: readonly Ring[]): void {
    for (const mesh of this.meshes) mesh.geometry.dispose();
    this.group.clear();
    this.meshes = rings.map((ring) => {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(ring.radius, ring.tube, 12, 48), this.waiting);
      mesh.position.set(ring.center.x, ring.center.y, ring.center.z);
      mesh.rotation.y = Math.atan2(ring.axis.x, ring.axis.z);
      mesh.castShadow = true;
      this.group.add(mesh);
      return mesh;
    });
  }

  update(next: number, time: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    this.next.emissiveIntensity = 0.35 + pulse * 0.6;
    this.meshes.forEach((mesh, i) => {
      mesh.material = i < next ? this.done : i === next ? this.next : this.waiting;
      mesh.scale.setScalar(i === next ? 1 + pulse * 0.03 : 1);
    });
  }
}
