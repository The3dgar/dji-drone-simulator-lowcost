import { EASY_COURSE, HARD_COURSE } from '../game/ringCourse';
import type { Collider, Vec3 } from '../sim/collisions';
import { DINOS, dinoReach } from '../sim/dinosaurs';
import { PARK_LIMIT } from '../sim/flightModel';

/** Posiciones y obstáculos del parque. No depende de los gráficos. */

export interface Tree {
  x: number;
  z: number;
  trunk: number;
  crown: number;
  crownY: number;
}

export type HouseStyle = 'brick' | 'wood' | 'colonial' | 'modern';

export interface House {
  x: number;
  z: number;
  style: HouseStyle;
  /** 1 si el frente mira hacia +z; -1 si la casa está girada media vuelta. */
  facing: 1 | -1;
}

/** Caja en medidas de la casa: centro y tamaño, con `bottom` como altura de abajo. */
export interface Block {
  x: number;
  z: number;
  width: number;
  depth: number;
  bottom: number;
  height: number;
}

/** Medidas de cada estilo. Las usan los gráficos y los choques. El frente mira hacia +z. */
export interface HousePlan {
  /** Cuerpo de la casa. El primero sostiene el techo a dos aguas, si lo hay. */
  walls: readonly Block[];
  /** Techo a dos aguas con la cumbrera a lo largo de x. `z` y `depth` incluyen los aleros. */
  gable?: { z: number; depth: number; width: number; bottom: number; height: number };
  /** Techos planos. */
  slabs: readonly Block[];
  chimney?: Block;
  porch?: Block;
  posts?: readonly Block[];
  balcony?: Block;
}

export const TRUNK_RADIUS = 0.25;
/** Espacio máximo que ocupa una casa, con aleros. */
export const HOUSE_FOOTPRINT = { width: 6.8, depth: 5.8 };

const block = (x: number, z: number, width: number, depth: number, bottom: number, height: number): Block =>
  ({ x, z, width, depth, bottom, height });

export const HOUSE_PLANS: Record<HouseStyle, HousePlan> = {
  brick: {
    walls: [block(0, 0, 6, 4.8, 0, 2.7)],
    gable: { z: 0, depth: 5.6, width: 6.6, bottom: 2.6, height: 2.6 },
    slabs: [],
    chimney: block(2, -0.9, 0.8, 0.7, 2.7, 3),
  },
  wood: {
    walls: [block(0, -0.7, 6.2, 3.8, 0, 2.9)],
    gable: { z: 0, depth: 5.8, width: 6.8, bottom: 2.8, height: 1.5 },
    slabs: [],
    porch: block(0, 2, 6.2, 1.6, 0, 0.3),
    posts: [-2.8, -1, 1, 2.8].map((x) => block(x, 2.55, 0.3, 0.3, 0.3, 2.6)),
  },
  colonial: {
    walls: [block(0, -0.4, 6, 4.4, 0, 4.6)],
    gable: { z: -0.2, depth: 5.4, width: 6.6, bottom: 4.5, height: 1.2 },
    slabs: [],
    balcony: block(0, 2.2, 3.6, 0.8, 2.45, 1.05),
  },
  modern: {
    walls: [block(-0.8, 0, 4.6, 4.8, 0, 3), block(2.2, -0.5, 2, 3.8, 0, 2.5)],
    slabs: [block(-0.8, 0, 5.2, 5.6, 3, 0.25), block(2.4, -0.5, 1.9, 4.2, 2.5, 0.2)],
  },
};

export const HOUSES: House[] = [
  { x: -22, z: -8, style: 'brick', facing: 1 },
  { x: 24, z: -36, style: 'wood', facing: 1 },
  { x: 16, z: 16, style: 'colonial', facing: -1 },
  { x: -10, z: 12, style: 'modern', facing: -1 },
];

/** Cercas: centro, ancho (x) y largo (z). */
export const FENCES = [
  { x: -8, z: -3, width: 0.2, depth: 8 },
  { x: 30, z: -22, width: 8, depth: 0.2 },
  { x: -24, z: 32, width: 8, depth: 0.2 },
];
export const FENCE_HEIGHT = 1.2;

type Point2 = { x: number; z: number };

function distanceToSegment(p: Point2, a: Point2, b: Point2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

/** Números pseudoaleatorios con semilla (mulberry32): el parque siempre sale igual. */
export function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function plantTrees(count: number): Tree[] {
  const random = seededRandom(7);
  const start: Vec3 = { x: 0, y: 0, z: 0 };
  const paths = [EASY_COURSE, HARD_COURSE].map((course) => [start, ...course.map((ring) => ring.center)]);
  const trees: Tree[] = [];
  // Estas zonas quedan libres aunque no se muestren los dinosaurios: el parque es siempre el mismo.
  const clearings = DINOS.filter((dino) => dino.altitude === 0).map((dino) => ({
    x: dino.x,
    z: dino.z,
    radius: dinoReach(dino) + 2.5,
  }));

  for (let tries = 0; trees.length < count && tries < 5000; tries++) {
    const spot = {
      x: (random() * 2 - 1) * (PARK_LIMIT - 3),
      z: (random() * 2 - 1) * (PARK_LIMIT - 3),
    };
    const blocked =
      Math.hypot(spot.x, spot.z) < 8 ||
      clearings.some((c) => Math.hypot(c.x - spot.x, c.z - spot.z) < c.radius) ||
      HOUSES.some((h) => Math.hypot(h.x - spot.x, h.z - spot.z) < 8) ||
      FENCES.some((f) => Math.hypot(f.x - spot.x, f.z - spot.z) < 7) ||
      trees.some((t) => Math.hypot(t.x - spot.x, t.z - spot.z) < 4.5) ||
      paths.some((path) => path.slice(1).some((to, i) => distanceToSegment(spot, path[i]!, to) < 5));
    if (blocked) continue;

    const trunk = 2 + random();
    const crown = 1.2 + random() * 0.7;
    trees.push({ ...spot, trunk, crown, crownY: trunk + crown * 0.7 });
  }
  return trees;
}

export const TREES = plantTrees(75);

function box(x: number, z: number, width: number, depth: number, bottom: number, top: number): Collider {
  return {
    type: 'box',
    min: { x: x - width / 2, y: bottom, z: z - depth / 2 },
    max: { x: x + width / 2, y: top, z: z + depth / 2 },
  };
}

const ROOF_LAYERS = 6;

/** Obstáculos de una casa. El techo a dos aguas se arma con capas cada vez más angostas. */
export function houseColliders({ x, z, style, facing }: House): Collider[] {
  const { walls, gable, slabs, chimney, porch, posts = [], balcony } = HOUSE_PLANS[style];
  const blocks = [...walls, ...slabs, ...posts, chimney, porch, balcony].filter((b) => b !== undefined);
  const colliders = blocks.map((b) =>
    box(x + b.x * facing, z + b.z * facing, b.width, b.depth, b.bottom, b.bottom + b.height),
  );
  if (gable) {
    for (let i = 0; i < ROOF_LAYERS; i++) {
      const size = 1 - (i + 0.5) / ROOF_LAYERS;
      const layer = (n: number) => gable.bottom + (gable.height * n) / ROOF_LAYERS;
      colliders.push(box(x, z + gable.z * facing, gable.width, gable.depth * size, layer(i), layer(i + 1)));
    }
  }
  return colliders;
}

export const PARK_COLLIDERS: Collider[] = [
  ...TREES.flatMap((t): Collider[] => [
    { type: 'cylinder', x: t.x, z: t.z, radius: TRUNK_RADIUS, bottom: 0, top: t.trunk },
    { type: 'sphere', center: { x: t.x, y: t.crownY, z: t.z }, radius: t.crown },
  ]),
  ...HOUSES.flatMap(houseColliders),
  ...FENCES.map((f) => box(f.x, f.z, f.width, f.depth, 0, FENCE_HEIGHT)),
];
