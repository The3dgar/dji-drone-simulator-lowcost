import * as THREE from 'three';
import { seededRandom } from './parkLayout';
import type { Wind } from './wind';

/** Recorrido de cada bandada: centro, radio, altura, velocidad angular y color. */
const FLOCKS = [
  { x: -6, z: -10, radius: 26, height: 17, turn: 0.2, count: 20, color: 0xffffff },
  { x: 14, z: 8, radius: 34, height: 21, turn: -0.16, count: 18, color: 0x3f6f9f },
  { x: -10, z: 14, radius: 20, height: 24, turn: 0.24, count: 14, color: 0xe8794a },
];

/** Pájaro mirando hacia -z. `x` indica qué tan lejos del cuerpo está cada punto del ala. */
function birdGeometry(): THREE.InstancedBufferGeometry {
  const [nose, left, right, top, tailLeft, tailRight] = [
    [0, 0, -0.38], [-0.09, 0, -0.05], [0.09, 0, -0.05], [0, 0.09, -0.08], [-0.1, 0, 0.42], [0.1, 0, 0.42],
  ];
  const body = [
    nose, left, top, nose, top, right, top, left, tailLeft, top, tailLeft, tailRight, top, tailRight, right,
    nose, right, left, left, right, tailRight, left, tailRight, tailLeft,
  ];
  const wing = [
    [0.05, 0.03, -0.17], [0.05, 0.03, 0.12], [0.42, 0.03, -0.22],
    [0.42, 0.03, -0.22], [0.05, 0.03, 0.12], [0.45, 0.03, 0.07],
    [0.42, 0.03, -0.22], [0.45, 0.03, 0.07], [0.9, 0.03, 0.06],
  ];
  const points = [...body, ...wing, ...wing.map(([x, y, z]) => [-x!, y, z])].flat() as number[];
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));

  const random = seededRandom(91);
  const flock: number[] = [];
  const place: number[] = [];
  const color: number[] = [];
  for (const { x, z, radius, height, turn, count, color: hex } of FLOCKS) {
    const tint = new THREE.Color(hex);
    for (let i = 0; i < count; i++) {
      flock.push(x, z, radius, turn);
      place.push(-i * 0.05 - random() * 0.06, height + (random() - 0.5) * 3, (random() - 0.5) * 6, random());
      const light = 0.8 + random() * 0.3;
      color.push(tint.r * light, tint.g * light, tint.b * light);
    }
  }
  geometry.setAttribute('flock', new THREE.InstancedBufferAttribute(new Float32Array(flock), 4));
  geometry.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(place), 4));
  geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(color), 3));
  geometry.instanceCount = place.length / 4;
  return geometry;
}

/** Bandadas que dan vueltas por el parque. Son solo visuales: se apartan y no se puede chocar con ellas. */
export class Birds {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private readonly total: number;

  constructor(wind: Wind) {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, wind.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec4 flock;
          attribute vec4 place;
          attribute vec3 tint;
          uniform float windTime;
          uniform vec3 washAt;
          varying vec3 vTint;
          vec3 birdAt(float time) {
            float angle = place.x * sign(flock.w) + time * flock.w + flock.z;
            float radius = flock.z + place.z + sin(time * 0.6 + place.w * 9.0) * 0.8;
            vec3 spot = vec3(
              flock.x + cos(angle) * radius,
              place.y + sin(time * 0.45 + place.w * 6.0) * 1.2 + sin(angle * 2.0) * 1.5,
              flock.y + sin(angle) * radius * 0.8);
            // Se abren alrededor del drone, sin saltos.
            vec3 away = spot - washAt;
            float gap = length(away);
            return spot + away / max(gap, 0.01) * 5.0 * exp(-gap * gap / 40.0);
          }`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 here = birdAt(windTime);
          vec3 back = normalize(here - birdAt(windTime + 0.1));
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), back));
          vec3 up = cross(back, side);
          // Aletean por ratos y después planean.
          float effort = 0.35 + 0.65 * smoothstep(-0.2, 0.5, sin(windTime * 0.8 + place.w * 20.0));
          float flap = sin(windTime * (11.0 + place.w * 3.0) + place.w * 40.0) * effort;
          vec3 shape = position;
          float span = abs(position.x) * step(0.03, position.y) * step(position.y, 0.031);
          shape.y += span * flap * 0.75 + span * span * (0.15 - flap * 0.3);
          vec3 transformed = here + side * shape.x + up * shape.y + back * shape.z;
          vTint = tint * (0.62 + 0.38 * smoothstep(-0.3, 0.3, shape.y + position.y * 3.0));`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;');
    };
    this.mesh = new THREE.Mesh(birdGeometry(), material);
    this.mesh.frustumCulled = false;
    this.total = this.mesh.geometry.instanceCount;
  }

  setLowQuality(low: boolean): void {
    // La primera bandada queda completa.
    this.mesh.geometry.instanceCount = low ? FLOCKS[0]!.count : this.total;
  }
}
