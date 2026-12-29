import * as THREE from 'three';
import { GPUComputationRenderer, type Variable } from 'three/addons/misc/GPUComputationRenderer.js';
import { seededRandom } from './parkLayout';
import { WASH_GLSL, type Wind } from './wind';

const SIDE = 64;
const FIELD = 30;

/** Posición, y en `w` la fase de cada hoja. */
const POSITION_SHADER = /* glsl */ `
uniform float seconds;
uniform vec2 fieldCenter;
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 leaf = texture2D(leafPosition, uv);
  leaf.xyz += texture2D(leafVelocity, uv).xyz * seconds;
  leaf.y = max(leaf.y, 0.03);
  const float field = ${FIELD.toFixed(1)};
  vec2 wrapped = fieldCenter + mod(leaf.xz - fieldCenter + field * 0.5, field) - field * 0.5;
  // Al pasar al otro lado del campo, vuelve a empezar en el suelo.
  if (distance(wrapped, leaf.xz) > 1.0) leaf.y = 0.03;
  leaf.xz = wrapped;
  gl_FragColor = leaf;
}`;

/** Velocidad, y en `w` cuánto giró. */
const VELOCITY_SHADER = /* glsl */ `
uniform float seconds;
${WASH_GLSL}
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 leaf = texture2D(leafPosition, uv);
  vec4 move = texture2D(leafVelocity, uv);
  float phase = leaf.w * 6.283;
  vec2 push = washPush(leaf.xz) * exp(-leaf.y * 0.5);
  float power = length(push);
  bool resting = leaf.y < 0.04;
  // Una hoja quieta necesita un soplido fuerte para despegar.
  if (resting && power < 0.12) {
    move.xyz *= exp(-seconds * 9.0);
  } else {
    vec3 air = vec3(push.x, 0.0, push.y) * 7.0;
    air.y = power * (2.4 + 1.6 * sin(phase * 5.0)) - 0.75;
    air.xz += breeze(leaf.xz) * 1.6;
    air.xz += vec2(sin(windTime * 2.7 + phase), cos(windTime * 2.3 + phase * 1.7)) * 0.5;
    move.xyz = mix(air, move.xyz, exp(-seconds * 3.5));
    move.w += seconds * (3.0 + 5.0 * leaf.w);
  }
  if (resting) move.y = max(move.y, 0.0);
  gl_FragColor = move;
}`;

/** Hojas y pétalos simulados en la GPU: el aire del drone los levanta y después caen. */
export class Leaves {
  readonly mesh: THREE.Mesh;
  private readonly compute: GPUComputationRenderer;
  private readonly position: Variable;
  private readonly velocity: Variable;
  private readonly center = { value: new THREE.Vector2() };
  private readonly seconds = { value: 0 };
  private readonly texture = { value: null as THREE.Texture | null };
  private readonly turns = { value: null as THREE.Texture | null };

  /** Devuelve null si la GPU no permite esta simulación: el juego sigue sin hojas. */
  static create(renderer: THREE.WebGLRenderer, wind: Wind): Leaves | null {
    const leaves = new Leaves(renderer, wind);
    const error = leaves.compute.init();
    if (error === null) return leaves;
    console.warn('No se pueden mostrar las hojas.', error);
    return null;
  }

  private constructor(renderer: THREE.WebGLRenderer, wind: Wind) {
    this.compute = new GPUComputationRenderer(SIDE, SIDE, renderer);
    const start = this.compute.createTexture();
    const random = seededRandom(77);
    const data = start.image.data as Float32Array;
    for (let i = 0; i < data.length; i += 4) {
      data.set([(random() - 0.5) * FIELD, 0.03, (random() - 0.5) * FIELD, random()], i);
    }
    this.position = this.compute.addVariable('leafPosition', POSITION_SHADER, start);
    this.velocity = this.compute.addVariable('leafVelocity', VELOCITY_SHADER, this.compute.createTexture());
    for (const variable of [this.position, this.velocity]) {
      this.compute.setVariableDependencies(variable, [this.position, this.velocity]);
    }
    Object.assign(this.position.material.uniforms, { seconds: this.seconds, fieldCenter: this.center });
    Object.assign(this.velocity.material.uniforms, { seconds: this.seconds }, wind.uniforms);

    const geometry = new THREE.InstancedBufferGeometry();
    // Un rombo: con dos triángulos ya parece una hoja.
    geometry.setAttribute(
      'position', new THREE.Float32BufferAttribute([-0.055, 0, 0, 0, 0, 0.028, 0.055, 0, 0, 0, 0, -0.028], 3),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const cells = new Float32Array(SIDE * SIDE * 2);
    for (let i = 0; i < SIDE * SIDE; i++) {
      cells.set([((i % SIDE) + 0.5) / SIDE, (Math.floor(i / SIDE) + 0.5) / SIDE], i * 2);
    }
    geometry.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 2));
    geometry.instanceCount = SIDE * SIDE;

    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        leafPosition: this.texture, leafVelocity: this.turns, fieldCenter: this.center,
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec2 cell;
          uniform sampler2D leafPosition;
          uniform sampler2D leafVelocity;
          uniform vec2 fieldCenter;
          varying float vLeaf;`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', /* glsl */ `
          vec4 leaf = texture2D(leafPosition, cell);
          float turn = texture2D(leafVelocity, cell).w + leaf.w * 6.283;
          vLeaf = leaf.w;
          // En el aire da vueltas. En el suelo queda casi plana, apoyada sobre el pasto.
          float tilt = mix(0.35, turn * 1.7, smoothstep(0.05, 0.3, leaf.y));
          vec3 petal = position * (0.7 + 0.6 * fract(leaf.w * 13.0));
          petal = vec3(petal.x * cos(tilt), petal.x * sin(tilt), petal.z);
          petal.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * petal.xz;
          float edge = distance(leaf.xz, fieldCenter) / ${(FIELD / 2).toFixed(1)};
          petal *= 1.0 - smoothstep(0.75, 1.0, edge);
          petal *= smoothstep(1.7, 1.9, length(leaf.xz) + leaf.y * 4.0);
          vec3 transformed = leaf.xyz + petal + vec3(0.0, 0.11, 0.0);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vLeaf;')
        .replace('#include <color_fragment>', /* glsl */ `
          float kind = fract(vLeaf * 7.0);
          diffuseColor.rgb = kind < 0.35 ? vec3(0.8, 0.36, 0.06)
            : kind < 0.6 ? vec3(0.86, 0.6, 0.08)
            : kind < 0.8 ? vec3(0.32, 0.45, 0.08) : vec3(0.95, 0.42, 0.55);`);
    };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  update(center: THREE.Vector3, seconds: number): void {
    if (!this.mesh.visible) return;
    this.center.value.set(center.x, center.z);
    if (seconds > 0 || !this.texture.value) {
      this.seconds.value = Math.min(seconds, 1 / 30);
      this.compute.compute();
    }
    this.texture.value = this.compute.getCurrentRenderTarget(this.position).texture;
    this.turns.value = this.compute.getCurrentRenderTarget(this.velocity).texture;
  }
}
