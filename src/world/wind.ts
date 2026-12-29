import * as THREE from 'three';
import type { FlightModel } from '../sim/flightModel';

/** Hasta qué altura (m) el aire del drone llega al pasto. */
const WASH_REACH = 5;
const TRAIL_TIME = 0.45;

/** Aire del parque: brisa y viento de las hélices. Lo comparten el pasto, las hojas y los árboles. */
export class Wind {
  readonly uniforms = {
    windTime: { value: 0 },
    washAt: { value: new THREE.Vector3() },
    /** Punto que persigue al drone: el pasto se levanta de a poco detrás de él. */
    washTrail: { value: new THREE.Vector3() },
    washPower: { value: 0 },
  };

  /** `clearance` es la distancia del drone a lo que tiene debajo. */
  update(model: FlightModel, position: THREE.Vector3, clearance: number, time: number, seconds: number): void {
    const { windTime, washAt, washTrail, washPower } = this.uniforms;
    windTime.value = time;
    washAt.value.copy(position);
    if (washTrail.value.distanceTo(position) > 12) washTrail.value.copy(position);
    washTrail.value.lerp(position, 1 - Math.exp(-seconds / TRAIL_TIME));

    const spinning = model.phase !== 'landed' && model.phase !== 'crashed';
    // Sobre un techo, el aire no llega al pasto.
    const blocked = position.y - clearance > 0.6;
    const near = Math.max(0, 1 - position.y / WASH_REACH);
    const target = spinning && !blocked ? near : 0;
    washPower.value += (target - washPower.value) * (1 - Math.exp(-seconds / 0.2));
  }
}

/** Empuje del aire en un punto del suelo. Hay que declarar los uniforms de `Wind`. */
export const WASH_GLSL = /* glsl */ `
uniform float windTime;
uniform vec3 washAt;
uniform vec3 washTrail;
uniform float washPower;

vec2 washPush(vec2 ground) {
  vec2 path = washTrail.xz - washAt.xz;
  float t = clamp(dot(ground - washAt.xz, path) / max(dot(path, path), 0.0001), 0.0, 1.0);
  vec2 away = ground - washAt.xz - path * t;
  float radius = 1.0 + washAt.y * 0.4;
  float reach = length(away) / radius;
  float ripple = 0.8 + 0.2 * sin(length(away) * 7.0 - windTime * 22.0);
  return normalize(away + 0.0001) * washPower * (1.0 - 0.6 * t) * ripple
    * smoothstep(0.0, 0.25, reach) * exp(-reach * reach * 0.7);
}

vec2 breeze(vec2 ground) {
  float gust = sin(dot(ground, vec2(0.21, 0.13)) - windTime * 1.1) * 0.5 + 0.5;
  return vec2(0.8, 0.45) * (0.08 + 0.16 * gust)
    * (1.0 + 0.5 * sin(windTime * 3.1 + ground.x * 1.7 + ground.y * 2.3));
}
`;
