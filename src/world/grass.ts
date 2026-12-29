import * as THREE from 'three';
import { seededRandom } from './parkLayout';
import { WASH_GLSL, type Wind } from './wind';

/** Matas de tres hojas cada una. */
const TUFTS = 10_000;
/** Lado del cuadrado de pasto (m) que acompaña a la cámara. */
const FIELD = 26;
const HEIGHT = 0.2;

function tuftGeometry(): THREE.InstancedBufferGeometry {
  const random = seededRandom(51);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let blade = 0; blade < 3; blade++) {
    const angle = (blade / 3) * Math.PI * 2 + random();
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const root = blade * 5;
    const height = 0.7 + random() * 0.3;
    // Dos puntos abajo, dos al medio y la punta. `y` va de 0 a 1.
    for (const [side, up, lean] of [[-1, 0, 0], [1, 0, 0], [-0.75, 0.55, 0.05], [0.75, 0.55, 0.05], [0, 1, 0.13]]) {
      const width = side! * 0.017;
      const out = 0.045 + lean! * 0.7;
      positions.push(cos * out - sin * width, up! * height, sin * out + cos * width);
    }
    indices.push(root, root + 1, root + 2, root + 1, root + 3, root + 2, root + 2, root + 3, root + 4);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  // El shader las reemplaza, pero Three.js las necesita para la luz suave.
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3));
  geometry.setIndex(indices);
  const spots = new Float32Array(TUFTS * 4);
  for (let i = 0; i < TUFTS; i++) {
    spots.set([random() * FIELD, random() * FIELD, random() * Math.PI * 2, 0.6 + random() * 0.6], i * 4);
  }
  geometry.setAttribute('spot', new THREE.InstancedBufferAttribute(spots, 4));
  geometry.instanceCount = TUFTS;
  return geometry;
}

/** Pasto en la GPU: el cuadrado se repite al avanzar y se dobla con la brisa y las hélices. */
export class Grass {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshLambertMaterial>;
  private readonly center = { value: new THREE.Vector2() };
  private readonly ahead = new THREE.Vector3();

  constructor(wind: Wind) {
    const material = new THREE.MeshLambertMaterial({ color: 0x86c653, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, wind.uniforms, { fieldCenter: this.center });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec4 spot;
          uniform vec2 fieldCenter;
          varying float vBlade;
          varying float vTone;
          ${WASH_GLSL}`)
        // Mira hacia arriba, como el suelo: así los dos reciben la misma luz.
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', /* glsl */ `
          const float field = ${FIELD.toFixed(1)};
          vec2 root = fieldCenter + mod(spot.xy - fieldCenter, field) - field * 0.5;
          vec2 edge = abs(root - fieldCenter) / (field * 0.5);
          float grow = 1.0 - smoothstep(0.65, 1.0, max(edge.x, edge.y));
          grow *= smoothstep(1.65, 1.8, length(root));
          float tall = spot.w * grow * ${HEIGHT};
          vec2 push = washPush(root);
          vec2 bend = breeze(root) + push * 1.5;
          float amount = min(length(bend), 1.35);
          vec2 toward = bend / max(length(bend), 0.0001);
          float curve = amount * position.y;
          float c = cos(spot.z), s = sin(spot.z);
          vec2 flat2 = mat2(c, s, -s, c) * position.xz * min(1.0, grow * 3.0);
          vec3 transformed = vec3(root.x + flat2.x, position.y * tall * cos(curve), root.y + flat2.y);
          transformed.xz += toward * position.y * tall * sin(curve);
          vBlade = position.y + length(push) * 0.35;
          vTone = fract(spot.w * 37.0);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vBlade;\nvarying float vTone;')
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          diffuseColor.rgb *= mix(0.62, 1.2, vBlade) * mix(vec3(0.9, 1.0, 0.85), vec3(1.12, 1.03, 0.9), vTone);`)
        // Las dos caras de la hoja reciben la luz desde arriba.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    };
    this.mesh = new THREE.Mesh(tuftGeometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  setLowQuality(low: boolean): void {
    this.mesh.geometry.instanceCount = low ? TUFTS / 4 : TUFTS;
  }

  update(camera: THREE.Camera): void {
    // El cuadrado va delante de la cámara: atrás no se ve.
    camera.getWorldDirection(this.ahead).setY(0);
    this.ahead.multiplyScalar(FIELD * 0.4).add(camera.position);
    this.center.value.set(this.ahead.x, this.ahead.z);
    // Desde muy alto no se distingue: no se dibuja.
    this.mesh.visible = camera.position.y < 14;
  }
}
