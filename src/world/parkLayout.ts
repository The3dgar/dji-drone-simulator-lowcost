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

export interface House {
  x: number;
  z: number;
  color: number;
}

export const TRUNK_RADIUS = 0.25;
export const HOUSE = { width: 6, depth: 5, walls: 3, roof: 2, eaves: 0.4 };

export const HOUSES: House[] = [
  { x: -22, z: -8, color: 0xf2c078 },
  { x: 24, z: -36, color: 0x8ecae6 },
  { x: 16, z: 16, color: 0xf4978e },
  { x: -10, z: 12, color: 0xcdb4db },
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

export const PARK_COLLIDERS: Collider[] = [
  ...TREES.flatMap((t): Collider[] => [
    { type: 'cylinder', x: t.x, z: t.z, radius: TRUNK_RADIUS, bottom: 0, top: t.trunk },
    { type: 'sphere', center: { x: t.x, y: t.crownY, z: t.z }, radius: t.crown },
  ]),
  ...HOUSES.flatMap(({ x, z }) => {
    const { width, depth, walls, roof, eaves } = HOUSE;
    const layers = 4;
    return [
      box(x, z, width, depth, 0, walls),
      // El techo es una pirámide. Para los choques se usan capas cada vez más chicas.
      ...Array.from({ length: layers }, (_, i) => {
        const size = 1 - (i + 0.5) / layers;
        return box(
          x,
          z,
          (width + eaves * 2) * size,
          (depth + eaves * 2) * size,
          walls + (roof * i) / layers,
          walls + (roof * (i + 1)) / layers,
        );
      }),
    ];
  }),
  ...FENCES.map((f) => box(f.x, f.z, f.width, f.depth, 0, FENCE_HEIGHT)),
];
