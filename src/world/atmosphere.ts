import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

/** Hacia dónde está el sol. La luz y las sombras usan la misma dirección. */
export const SUN_DIRECTION = new THREE.Vector3(14, 26, 10).normalize();

const { x, y, z } = SUN_DIRECTION;

/**
 * Perspectiva aérea: el aire tapa lo lejano y le suma luz dispersada.
 * El azul se pierde antes (Rayleigh) y hacia el sol la bruma es más cálida (Mie).
 * Reemplaza la niebla de Three.js, así que hay que importarlo antes de crear los materiales.
 */
THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vAirRay;
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vAirRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogDensity;
  varying vec3 vAirRay;
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  float airDistance = length(vAirRay);
  float towardSun = max(dot(vAirRay / max(airDistance, 0.001), vec3(${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)})), 0.0);
  vec3 airLeft = exp(-fogDensity * airDistance * vec3(0.75, 1.0, 1.35));
  vec3 airLight = fogColor * (0.85 + 0.15 * towardSun * towardSun)
    + vec3(0.32, 0.22, 0.1) * pow(towardSun, 6.0);
  gl_FragColor.rgb = gl_FragColor.rgb * airLeft + airLight * (1.0 - airLeft);
#endif`;

/** Color del aire en el horizonte: un poco más claro que el blanco azulado, como el cielo ahí. */
const HAZE = new THREE.Color(0xe2f3fb).multiplyScalar(1.2);

/**
 * Cielo con dispersión de Rayleigh y Mie, y nubes. Se dibuja una sola vez en un cubo:
 * después, usarlo de fondo y para los reflejos casi no cuesta.
 */
export function createAtmosphere(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  const sky = new Sky();
  sky.scale.setScalar(1000);
  const { uniforms } = sky.material;
  uniforms.turbidity!.value = 1.6;
  uniforms.rayleigh!.value = 1.5;
  uniforms.mieCoefficient!.value = 0.003;
  uniforms.mieDirectionalG!.value = 0.78;
  uniforms.sunPosition!.value.copy(SUN_DIRECTION);
  uniforms.cloudCoverage!.value = 0.42;
  uniforms.cloudDensity!.value = 0.55;
  uniforms.cloudElevation!.value = 0.5;
  // El disco del sol es tan brillante que ensucia los reflejos: la luz directa ya lo representa.
  uniforms.showSunDisc!.value = 0;

  const studio = new THREE.Scene();
  studio.add(sky);
  const target = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType });
  new THREE.CubeCamera(1, 2000, target).update(renderer, studio);

  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromCubemap(target.texture).texture;
  scene.environmentIntensity = 0.16;
  generator.dispose();
  scene.background = target.texture;
  scene.fog = new THREE.FogExp2(0xffffff, 0.0042);
  scene.fog.color.copy(HAZE);
  sky.geometry.dispose();
  sky.material.dispose();
}
