import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slopeAt } from '../sim/collisions';
import { PARK_LIMIT } from '../sim/flightModel';
import { createHouse } from './houses';
import { matteGround, plain } from './materials';
import { createPad, instances } from './park';
import { HOUSE_PLANS, seededRandom } from './parkLayout';
import {
  CABIN, LAKE, PINES, PINE_SKIRT, PINE_TRUNK, ROCKS, SNOWMAN, snowGround, type Pine, type Rock,
} from './snowLayout';

const SNOW = new THREE.Color(0xf4f8ff);
const STONE = new THREE.Color(0x6f7c8c);
const LEAF = new THREE.Color(0x1f5a48);

/** Pinta cada punto de una forma según su lugar. */
function paint(
  geometry: THREE.BufferGeometry, colorAt: (point: THREE.Vector3, normal: THREE.Vector3) => THREE.Color,
): THREE.BufferGeometry {
  const { position, normal } = geometry.attributes;
  const [point, direction] = [new THREE.Vector3(), new THREE.Vector3()];
  const colors: number[] = [];
  for (let i = 0; i < position!.count; i++) {
    const { r, g, b } = colorAt(point.fromBufferAttribute(position!, i), direction.fromBufferAttribute(normal!, i));
    colors.push(r, g, b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

/** Suelo: cuadros de 1 m donde se juega, y cada vez más grandes hacia las montañas del fondo. */
function createTerrain(): THREE.Mesh {
  const lines: number[] = [];
  for (let at = -PARK_LIMIT - 4; at <= PARK_LIMIT + 4; at++) lines.push(at);
  for (let at = PARK_LIMIT + 6, step = 2.5; at < 440; at += step, step = Math.min(9, step * 1.12)) {
    lines.push(at);
    lines.unshift(-at);
  }
  const side = lines.length;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  for (const z of lines) {
    for (const x of lines) {
      const far = Math.max(Math.abs(x), Math.abs(z)) > PARK_LIMIT + 4;
      const slope = slopeAt(snowGround, x, z, far ? 3 : 0.5);
      const steep = Math.hypot(slope.x, slope.z);
      const up = 1 / Math.hypot(steep, 1);
      positions.push(x, snowGround(x, z), z);
      normals.push(-slope.x * up, up, -slope.z * up);
      uvs.push(x / 5, z / 5);
      // En las paredes empinadas asoma la piedra.
      color.copy(SNOW).lerp(STONE, THREE.MathUtils.smoothstep(steep, 0.85, 1.5) * 0.85);
      colors.push(color.r, color.g, color.b);
    }
  }
  for (let row = 0; row < side - 1; row++) {
    for (let column = 0; column < side - 1; column++) {
      const a = row * side + column;
      indices.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const material = matteGround(0xdde3ea, 1, 'snow');
  material.vertexColors = true;
  const terrain = new THREE.Mesh(geometry, material);
  terrain.receiveShadow = true;
  // Se dibuja al final: así no se calcula lo que queda tapado.
  terrain.renderOrder = 1;
  return terrain;
}

/** Pino de altura y radio 1: conos encimados, con nieve arriba de cada uno. */
function pineGeometry(): THREE.BufferGeometry {
  const layers = [[PINE_SKIRT, 1, 0.34], [0.39, 0.8, 0.3], [0.56, 0.59, 0.26], [0.72, 0.38, 0.28]];
  return mergeGeometries(layers.map(([bottom, radius, height], i) => {
    const cone = new THREE.ConeGeometry(radius, height, 11, 3).rotateY(i * 0.4);
    return paint(cone, (point, normal) => {
      const up = point.y / height! + 0.5;
      return LEAF.clone().lerp(SNOW, normal.y < 0 ? 0 : THREE.MathUtils.smoothstep(up, 0.1, 0.55));
    }).translate(0, bottom! + height! / 2, 0);
  }));
}

function rockGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const position = geometry.attributes.position!;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    // Sin salir nunca de la esfera de los choques.
    point.multiplyScalar(0.87 + 0.12 * Math.sin(point.x * 5 + point.y * 3) * Math.sin(point.z * 4 - point.y * 2));
    position.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  return paint(geometry, (_, normal) => STONE.clone().lerp(SNOW, THREE.MathUtils.smoothstep(normal.y, 0.35, 0.6)));
}

const matte = () => new THREE.MeshLambertMaterial({ vertexColors: true });

function createSnowman(): THREE.Group {
  const snowman = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    snowman.add(mesh);
    return mesh;
  };
  const white = plain(0xf2f7ff, 0.8);
  const coal = plain(0x22262c, 0.6);
  const red = plain(0xe23d4b, 0.7);
  for (const [radius, y] of SNOWMAN.balls) add(new THREE.SphereGeometry(radius, 24, 18), white, 0, y, 0);
  const [head, neck] = [SNOWMAN.balls[2]![1], SNOWMAN.balls[2]![1] - 0.27];
  for (const side of [-1, 1]) add(new THREE.SphereGeometry(0.04, 8, 6), coal, side * 0.11, head + 0.08, 0.28);
  for (const y of [1.15, 1.35, 1.52]) add(new THREE.SphereGeometry(0.04, 8, 6), coal, 0, y, 0.41);
  add(new THREE.ConeGeometry(0.05, 0.32, 10).rotateX(Math.PI / 2), plain(0xff8a2b, 0.6), 0, head, 0.43);
  add(new THREE.TorusGeometry(0.28, 0.07, 10, 24).rotateX(Math.PI / 2), red, 0, neck, 0);
  add(new THREE.BoxGeometry(0.13, 0.42, 0.06), red, 0.17, neck - 0.2, 0.32).rotation.x = -0.25;
  add(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 20), coal, 0, head + 0.25, 0);
  add(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 20), coal, 0, head + 0.4, 0);
  // Mira hacia la salida.
  snowman.position.set(SNOWMAN.x, 0, SNOWMAN.z);
  snowman.rotation.y = Math.atan2(-SNOWMAN.x, -SNOWMAN.z);
  return snowman;
}

/** Nieve sobre las dos aguas del techo. */
function createRoofSnow(): THREE.Group {
  const { z, depth, width, bottom, height } = HOUSE_PLANS[CABIN.style].gable!;
  const roof = new THREE.Group();
  const material = plain(0xf2f7ff, 0.85);
  const half = depth / 2;
  const angle = Math.atan2(height, half);
  for (const side of [-1, 1]) {
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.2, Math.hypot(half, height) + 0.1), material);
    sheet.position.set(0, bottom + height / 2 + 0.16, z + (side * half) / 2);
    sheet.rotation.x = side * angle;
    sheet.castShadow = sheet.receiveShadow = true;
    roof.add(sheet);
  }
  roof.position.set(CABIN.x, 0, CABIN.z);
  return roof;
}

export function createSnow(): THREE.Group {
  const world = new THREE.Group();
  world.add(createTerrain());

  const ice = new THREE.Mesh(new THREE.CircleGeometry(LAKE.radius, 64), plain(0x8fcdea, 0.12, 0.1));
  ice.rotation.x = -Math.PI / 2;
  ice.position.set(LAKE.x, 0.02, LAKE.z);
  ice.receiveShadow = true;
  world.add(ice);

  const trunks = instances(
    new THREE.CylinderGeometry(PINE_TRUNK * 0.8, PINE_TRUNK, 1, 8), plain(0x5b4032, 0.9), PINES,
    (object, { x, y, z, height }: Pine) => {
      object.position.set(x, y + height * 0.12, z);
      object.scale.y = height * 0.3;
    },
  );
  const crowns = instances(pineGeometry(), matte(), PINES, (object, { x, y, z, height, radius }: Pine, i) => {
    object.position.set(x, y, z);
    object.scale.set(radius, height, radius);
    object.rotation.y = i;
  });
  const rocks = instances(rockGeometry(), matte(), ROCKS, (object, { x, y, z, radius }: Rock) => {
    object.position.set(x, y, z);
    object.scale.setScalar(radius);
  });
  // Postes naranjas en el borde, como en una pista de esquí.
  const edge = Array.from({ length: 64 }, (_, i) => {
    const along = ((i % 16) / 16) * 2 - 1;
    const limit = PARK_LIMIT + 1;
    const [a, b] = [along * limit, limit];
    return [[a, -b], [b, a], [-a, b], [-b, -a]][Math.floor(i / 16)]! as [number, number];
  });
  const poles = instances(new THREE.CylinderGeometry(0.07, 0.07, 1.8, 8), plain(0xff7a1f, 0.5), edge, (object, [x, z]) => {
    object.position.set(x, snowGround(x, z) + 0.8, z);
  });
  for (const mesh of [trunks, crowns, rocks, poles]) mesh.castShadow = true;
  rocks.receiveShadow = true;
  world.add(trunks, crowns, rocks, poles, createHouse(CABIN), createRoofSnow(), createSnowman(), createPad());

  // Nada de esto se mueve: no hace falta recalcular su posición en cada cuadro.
  world.updateMatrixWorld(true);
  world.traverse((object) => {
    object.matrixAutoUpdate = object.matrixWorldAutoUpdate = false;
  });
  return world;
}

const FLAKES = 3500;
const FIELD = new THREE.Vector3(36, 20, 36);

/** Copos en la GPU: una caja de nieve que acompaña a la cámara. */
export class Snowfall {
  readonly mesh: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly time = { value: 0 };
  private readonly scale = { value: 1 };

  constructor() {
    const random = seededRandom(63);
    const geometry = new THREE.BufferGeometry();
    const spots = Array.from({ length: FLAKES }, () => [random() * FIELD.x, random() * FIELD.y, random() * FIELD.z]).flat();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
    const material = new THREE.ShaderMaterial({
      uniforms: { time: this.time, scale: this.scale },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float time;
        uniform float scale;
        varying float vFade;
        void main() {
          const vec3 field = vec3(${FIELD.toArray().map((n) => n.toFixed(1)).join(', ')});
          float own = fract(position.x * 7.31);
          vec3 flake = position + time * vec3(0.7, -1.1 - own * 0.7, 0.35);
          flake.xz += vec2(sin(time * 0.9 + own * 40.0), cos(time * 0.7 + own * 23.0)) * 0.5;
          flake = cameraPosition + mod(flake - cameraPosition, field) - field * 0.5;
          vec4 view = viewMatrix * vec4(flake, 1.0);
          float away = length(view.xyz);
          vFade = smoothstep(0.6, 2.0, away) * (1.0 - smoothstep(12.0, 18.0, away));
          gl_PointSize = scale * (0.035 + 0.03 * own) / max(0.5, -view.z);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        varying float vFade;
        void main() {
          float edge = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(1.0, 1.0, 1.0, (1.0 - smoothstep(0.2, 0.5, edge)) * 0.85 * vFade);
        }`,
    });
    this.mesh = new THREE.Points(geometry, material);
    this.mesh.frustumCulled = false;
  }

  setLowQuality(low: boolean): void {
    this.mesh.geometry.setDrawRange(0, low ? FLAKES / 4 : FLAKES);
  }

  /** `height` es el alto de la imagen en píxeles. */
  update(time: number, height: number): void {
    this.time.value = time;
    this.scale.value = height * 0.87;
  }
}
