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

/** Azul más vivo y nubes blancas: el modelo original las deja grises o lavanda. */
function brighten(shader: string): string {
  const change = (text: string, from: string, to: string) => {
    if (!text.includes(from)) throw new Error('El cielo de Three.js cambió: revisa atmosphere.ts');
    return text.replace(from, to);
  };
  const vivid = change(shader, '// Clouds', /* glsl */ `
    float skyLight = dot(texColor, vec3(0.2126, 0.7152, 0.0722));
    texColor = max(mix(vec3(skyLight), texColor, 1.25), 0.0) * vec3(0.3, 0.66, 0.78) / (0.75 + 0.45 * skyLight);`);
  // El aire les quitaba el azul a las nubes: por eso se veían rosadas.
  const white = change(vivid, 'mix( texColor, cloudColor, Fex )', 'max( texColor, mix( texColor, cloudColor, 0.4 + 0.6 * Fex.r ) )');
  return change(white, 'cloudColor *= max( dayFactor, 0.03 );', 'cloudColor = vec3(2.0, 2.02, 2.04) * mix(0.8, 1.15, shade);');
}

/** Color del aire en el horizonte, parecido al cielo en esa parte. */
const HAZE = new THREE.Color(0xc6eafc).multiplyScalar(1.12);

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
  uniforms.cloudCoverage!.value = 0.36;
  uniforms.cloudDensity!.value = 0.55;
  uniforms.cloudElevation!.value = 0.5;
  // El disco del sol es tan brillante que ensucia los reflejos: la luz directa ya lo representa.
  uniforms.showSunDisc!.value = 0;

  const studio = new THREE.Scene();
  studio.add(sky);
  const photograph = (size: number) => {
    const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
    new THREE.CubeCamera(1, 2000, target).update(renderer, studio);
    return target;
  };

  // La luz usa el cielo original: con el azul más vivo, las paredes blancas se verían celestes.
  const light = photograph(256);
  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromCubemap(light.texture).texture;
  scene.environmentIntensity = 0.16;
  generator.dispose();
  light.dispose();

  sky.material.fragmentShader = brighten(sky.material.fragmentShader);
  sky.material.needsUpdate = true;
  scene.background = photograph(1024).texture;
  scene.fog = new THREE.FogExp2(0xffffff, 0.0042);
  scene.fog.color.copy(HAZE);
  sky.geometry.dispose();
  sky.material.dispose();
}
