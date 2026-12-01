import * as THREE from 'three';
import type { Ring } from '../game/ringCourse';
import { PARK_LIMIT } from '../sim/flightModel';
import { FENCES, FENCE_HEIGHT, HOUSE, HOUSES, TREES, TRUNK_RADIUS, seededRandom } from './parkLayout';

const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });

/** Dibuja muchas copias de una forma en una sola pasada. */
function instances<T>(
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

export function createPark(): THREE.Group {
  const park = new THREE.Group();
  const random = seededRandom(21);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), lambert(0x7cc66a));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  park.add(ground);

  // Manchas de césped: ayudan a notar el movimiento y la altura.
  const patches = instances(
    new THREE.CircleGeometry(1, 20),
    lambert(0x6fb95f),
    Array.from({ length: 70 }, () => [random(), random(), random()] as const),
    (object, [x, z, size]) => {
      object.position.set((x - 0.5) * PARK_LIMIT * 2, 0.01, (z - 0.5) * PARK_LIMIT * 2);
      object.rotation.x = -Math.PI / 2;
      object.scale.setScalar(1 + size * 3);
    },
  );
  patches.receiveShadow = true;
  park.add(patches);

  const flowers = instances(
    new THREE.SphereGeometry(0.1, 6, 4),
    lambert(0xffffff),
    Array.from({ length: 260 }, () => [random(), random()] as const),
    (object, [x, z]) => object.position.set((x - 0.5) * PARK_LIMIT * 2, 0.1, (z - 0.5) * PARK_LIMIT * 2),
  );
  const flowerColors = [0xff5d8f, 0xffd23f, 0xffffff, 0x9d6bff].map((color) => new THREE.Color(color));
  for (let i = 0; i < flowers.count; i++) flowers.setColorAt(i, flowerColors[i % flowerColors.length]!);
  park.add(flowers);

  const trunks = instances(
    new THREE.CylinderGeometry(TRUNK_RADIUS * 0.8, TRUNK_RADIUS, 1, 8),
    lambert(0x8a5a3b),
    TREES,
    (object, tree) => {
      object.position.set(tree.x, tree.trunk / 2, tree.z);
      object.scale.y = tree.trunk;
    },
  );
  const crowns = instances(new THREE.IcosahedronGeometry(1, 2), lambert(0xffffff), TREES, (object, tree) => {
    object.position.set(tree.x, tree.crownY, tree.z);
    object.scale.setScalar(tree.crown);
  });
  const crownColors = [0x3f9b4f, 0x55ad4c, 0x2f8a56, 0x86b83f].map((color) => new THREE.Color(color));
  TREES.forEach((_, i) => crowns.setColorAt(i, crownColors[i % crownColors.length]!));
  trunks.castShadow = crowns.castShadow = true;
  park.add(trunks, crowns);

  for (const house of HOUSES) park.add(createHouse(house.x, house.z, house.color));

  const wood = lambert(0xc49a6c);
  for (const fence of FENCES) park.add(createFence(fence.x, fence.z, fence.width, fence.depth, wood));
  for (const side of [-1, 1]) {
    const edge = side * (PARK_LIMIT + 1);
    park.add(createFence(edge, 0, 0.2, PARK_LIMIT * 2 + 2, wood));
    park.add(createFence(0, edge, PARK_LIMIT * 2 + 2, 0.2, wood));
  }

  park.add(createPad());

  const clouds = instances(
    new THREE.IcosahedronGeometry(1, 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }),
    Array.from({ length: 42 }, (_, i) => [i, random(), random()] as const),
    (object, [i, a, b]) => {
      const cloud = Math.floor(i / 3);
      const angle = (cloud / 14) * Math.PI * 2;
      const distance = 130 + (cloud % 3) * 18;
      object.position.set(
        Math.cos(angle) * distance + ((i % 3) - 1) * 7,
        50 + (cloud % 4) * 7 + a * 2,
        Math.sin(angle) * distance,
      );
      object.scale.set(8 + b * 3, 3 + a, 5);
    },
  );
  park.add(clouds);
  return park;
}

function createHouse(x: number, z: number, color: number): THREE.Group {
  const { width, depth, walls, roof, eaves } = HOUSE;
  const house = new THREE.Group();
  house.position.set(x, 0, z);

  const body = new THREE.Mesh(new THREE.BoxGeometry(width, walls, depth), lambert(color));
  body.position.y = walls / 2;
  body.castShadow = body.receiveShadow = true;

  // El cono de 4 lados, girado 45°, forma un techo con los mismos bordes que los choques.
  const roofGeometry = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4);
  const top = new THREE.Mesh(roofGeometry, lambert(0xb5524a));
  top.scale.set(width + eaves * 2, roof, depth + eaves * 2);
  top.position.y = walls + roof / 2;
  top.castShadow = true;
  house.add(body, top);

  const glass = lambert(0xd8f3ff);
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2), lambert(0x6b4532));
    door.position.set(0, 1, side * (depth / 2 + 0.01));
    if (side < 0) door.rotation.y = Math.PI;
    house.add(door);
    for (const offset of [-1.9, 1.9]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glass);
      pane.position.set(offset, 1.8, side * (depth / 2 + 0.01));
      pane.rotation.y = door.rotation.y;
      house.add(pane);
    }
  }
  return house;
}

function createFence(x: number, z: number, width: number, depth: number, material: THREE.Material): THREE.Group {
  const fence = new THREE.Group();
  fence.position.set(x, 0, z);
  const alongX = width > depth;
  const length = Math.max(width, depth);
  const posts = Array.from({ length: Math.round(length) + 1 }, (_, i) => i);

  const postMesh = instances(new THREE.BoxGeometry(0.16, FENCE_HEIGHT, 0.16), material, posts, (object, i) => {
    const offset = (i / (posts.length - 1) - 0.5) * (length - 0.16);
    object.position.set(alongX ? offset : 0, FENCE_HEIGHT / 2, alongX ? 0 : offset);
  });
  postMesh.castShadow = true;
  fence.add(postMesh);

  for (const y of [0.45, 0.95]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? length : 0.08, 0.14, alongX ? 0.08 : length),
      material,
    );
    rail.position.y = y;
    rail.castShadow = true;
    fence.add(rail);
  }
  return fence;
}

function createPad(): THREE.Group {
  const pad = new THREE.Group();
  const disc = (radius: number, color: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), lambert(color));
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
  private readonly waiting = new THREE.MeshStandardMaterial({ color: 0x4d8fd1, roughness: 0.5 });
  private readonly done = new THREE.MeshStandardMaterial({ color: 0x4caf50, transparent: true, opacity: 0.35 });
  private readonly next = new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0xff9500 });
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
