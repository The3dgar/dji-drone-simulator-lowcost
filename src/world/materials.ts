import * as THREE from 'three';
import { seededRandom } from './parkLayout';

/**
 * Materiales con textura, relieve y brillo hechos con código.
 * Las texturas se repiten sin que se note la unión.
 */

const SIZE = 256;

/** Un punto de la textura: claridad (multiplica al color), altura del relieve y rugosidad. */
interface Texel {
  shade: number;
  height: number;
  rough: number;
}

type Pattern = (u: number, v: number) => Texel;

/** Ruido suave de 0 a 1 que se repite cada `cells` celdas. */
function tileNoise(cells: number, seed: number): (u: number, v: number) => number {
  const random = seededRandom(seed);
  const grid = Array.from({ length: cells * cells }, random);
  const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)]!;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = (u - Math.floor(u)) * cells;
    const y = (v - Math.floor(v)) * cells;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return top + (bottom - top) * smooth(y - y0);
  };
}

const fract = (value: number) => value - Math.floor(value);
const step = THREE.MathUtils.smoothstep;
/** 0 en el borde de cada pieza y 1 adentro. */
const inside = (t: number, border: number) => step(Math.min(t, 1 - t), 0, border);

const coarse = tileNoise(8, 3);
const medium = tileNoise(24, 5);
const fine = tileNoise(96, 9);

const PATTERNS = {
  brick: (u, v) => {
    const row = Math.floor(v * 12);
    const x = u * 4 + (row % 2) * 0.5;
    const face = inside(fract(x), 0.06) * inside(fract(v * 12), 0.16);
    const tone = fract(Math.sin((Math.floor(x) % 4) * 12.9 + row * 78.2) * 437.5);
    const grain = fine(u, v);
    return {
      shade: THREE.MathUtils.lerp(1.25, 0.72 + tone * 0.35 + grain * 0.1, face),
      height: face * 0.8 + grain * 0.12,
      rough: 0.9 - face * 0.15,
    };
  },
  /** Tejas de barro: medias cañas en filas que se pisan. */
  tiles: (u, v) => {
    const column = fract(u * 5);
    const row = fract(v * 3);
    const bulge = Math.abs(Math.sin(column * Math.PI));
    const tone = fract(Math.sin(Math.floor(u * 5) * 41.3 + Math.floor(v * 3) * 17.7) * 91.7);
    return {
      shade: 0.6 + bulge * 0.3 + tone * 0.18 - step(row, 0.88, 1) * 0.25,
      height: bulge * 1.5 + (1 - row) * 0.5,
      rough: 0.7 + medium(u, v) * 0.15,
    };
  },
  shingles: (u, v) => {
    const row = Math.floor(v * 6);
    const x = u * 4 + (row % 2) * 0.5;
    const down = fract(v * 6);
    const tone = fract(Math.sin((Math.floor(x) % 4) * 31.7 + row * 57.1) * 213.3);
    return {
      shade: (0.72 + tone * 0.3) * (0.75 + 0.25 * inside(fract(x), 0.05)) - step(down, 0.85, 1) * 0.25,
      height: (1 - down) * 0.9 + inside(fract(x), 0.05) * 0.4 + fine(u, v) * 0.15,
      rough: 0.85,
    };
  },
  /** Tablas horizontales: cada una tapa el borde de la de abajo. */
  siding: (u, v) => {
    const board = fract(v * 6);
    return {
      shade: 0.94 + fine(u * 0.25, v) * 0.06 - step(board, 0.9, 1) * 0.3,
      height: (1 - board) * 1.3 + fine(u * 0.25, v) * 0.05,
      rough: 0.55,
    };
  },
  wood: (u, v) => {
    const plank = fract(u * 4);
    const grain = fine(u, v * 0.0625) * 0.6 + medium(u, v * 0.125) * 0.4;
    return {
      shade: (0.72 + grain * 0.4) * (0.65 + 0.35 * inside(plank, 0.05)),
      height: inside(plank, 0.06) * 0.7 + grain * 0.25,
      rough: 0.6 + grain * 0.2,
    };
  },
  stucco: (u, v) => {
    const bumps = fine(u, v) * 0.6 + medium(u, v) * 0.4;
    return { shade: 0.9 + coarse(u, v) * 0.08 + bumps * 0.04, height: bumps * 0.35, rough: 0.85 };
  },
  bark: (u, v) => {
    const ridge = Math.abs(fract(u * 8 + medium(u, v * 0.5) * 1.4) - 0.5) * 2;
    return { shade: 0.6 + ridge * 0.5, height: ridge * 0.9, rough: 0.9 };
  },
  leaves: (u, v) => {
    const clump = medium(u, v) * 0.6 + fine(u, v) * 0.4;
    return { shade: 0.62 + clump * 0.6, height: clump * 1.4, rough: 0.75 };
  },
  /** Escamas redondeadas, apenas marcadas. */
  skin: (u, v) => {
    const row = Math.floor(v * 16);
    const x = fract(u * 16 + (row % 2) * 0.5) - 0.5;
    const y = fract(v * 16) - 0.5;
    const scale = Math.max(0, 1 - Math.hypot(x, y) * 1.7);
    return { shade: 0.94 + scale * 0.1, height: Math.sqrt(scale) * 0.3, rough: 0.62 - scale * 0.14 };
  },
  ground: (u, v) => {
    const blades = fine(u, v) * 0.5 + medium(u, v) * 0.3 + coarse(u, v) * 0.2;
    return { shade: 0.72 + blades * 0.5, height: blades, rough: 1 };
  },
  /** Nieve barrida por el viento: casi lisa. */
  snow: (u, v) => {
    const drift = coarse(u, v) * 0.5 + medium(u, v * 0.5) * 0.35 + fine(u, v) * 0.15;
    return { shade: 1.06 + drift * 0.18, height: drift * 0.4, rough: 1 };
  },
} satisfies Record<string, Pattern>;

export type PatternName = keyof typeof PATTERNS;

interface TextureSet {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

const cache = new Map<PatternName, TextureSet>();

function textureSet(name: PatternName): TextureSet {
  const saved = cache.get(name);
  if (saved) return saved;

  const texels: Texel[] = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) texels.push(PATTERNS[name](x / SIZE, y / SIZE));
  }
  const heightAt = (x: number, y: number) =>
    texels[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]!.height;

  const color = new Uint8Array(SIZE * SIZE * 4);
  const normal = new Uint8Array(SIZE * SIZE * 4);
  const rough = new Uint8Array(SIZE * SIZE * 4);
  const direction = new THREE.Vector3();
  texels.forEach((texel, i) => {
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    // El color va hasta 1.25 y se compensa en el material, para que algunas partes sean más claras.
    color.fill(THREE.MathUtils.clamp(texel.shade / MAX_SHADE, 0, 1) * 255, i * 4, i * 4 + 3);
    direction
      .set(heightAt(x - 1, y) - heightAt(x + 1, y), heightAt(x, y - 1) - heightAt(x, y + 1), 0.7)
      .normalize();
    normal.set([(direction.x * 0.5 + 0.5) * 255, (direction.y * 0.5 + 0.5) * 255, direction.z * 255], i * 4);
    rough.fill(texel.rough * 255, i * 4, i * 4 + 3);
    color[i * 4 + 3] = normal[i * 4 + 3] = rough[i * 4 + 3] = 255;
  });

  const texture = (data: Uint8Array<ArrayBuffer>) => {
    const result = new THREE.DataTexture(data, SIZE, SIZE);
    result.wrapS = result.wrapT = THREE.RepeatWrapping;
    result.magFilter = THREE.LinearFilter;
    result.minFilter = THREE.LinearMipmapLinearFilter;
    result.generateMipmaps = true;
    result.anisotropy = 4;
    result.needsUpdate = true;
    return result;
  };
  const set = { map: texture(color), normalMap: texture(normal), roughnessMap: texture(rough) };
  cache.set(name, set);
  return set;
}

const MAX_SHADE = 1.25;

interface TexturedOptions {
  color?: number;
  /** Cuánto mide la textura en unidades de `uv` (en metros para las casas). */
  size?: number;
  relief?: number;
  roughness?: number;
  vertexColors?: boolean;
}

/** Material con textura. `roughness` multiplica la rugosidad del dibujo. */
export function textured(name: PatternName, options: TexturedOptions = {}): THREE.MeshStandardMaterial {
  const { color = 0xffffff, size = 1, relief = 1, roughness = 1, vertexColors = false } = options;
  const set = textureSet(name);
  const maps = Object.fromEntries(
    Object.entries(set).map(([key, texture]) => {
      if (size === 1) return [key, texture];
      const copy = texture.clone();
      copy.repeat.setScalar(1 / size);
      return [key, copy];
    }),
  );
  const material = new THREE.MeshStandardMaterial({ ...maps, roughness, vertexColors });
  material.color.set(color).multiplyScalar(MAX_SHADE);
  material.normalScale.setScalar(relief);
  return material;
}

/** Material liso. */
export const plain = (color: number, roughness = 0.6, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

/**
 * Suelo mate: sin reflejos ni relieve. Cubre casi toda la pantalla, y así se dibuja mucho más rápido.
 * `repeat` es cuántas veces entra la textura.
 */
export function matteGround(color: number, repeat = 1, pattern: PatternName = 'ground'): THREE.MeshLambertMaterial {
  const map = textureSet(pattern).map.clone();
  map.repeat.setScalar(repeat);
  const material = new THREE.MeshLambertMaterial({ map });
  material.color.set(color).multiplyScalar(MAX_SHADE);
  return material;
}
