import { EASY_RADIUS, HARD_RADIUS, arches, buildCourse } from '../game/ringCourse';
import type { Collider, Ground, Vec3 } from '../sim/collisions';
import { Route, dinoZones, pack, type DinoSpec } from '../sim/dinosaurs';
import { PARK_LIMIT } from '../sim/flightModel';
import { GIANT, hunter, type HunterSpec } from '../sim/hunter';
import { houseColliders, seededRandom, type House } from './parkLayout';

/** Montaña nevada: suelo, obstáculos, aros y animales. No depende de los gráficos. */

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

interface Hill {
  x: number;
  z: number;
  height: number;
  radius: number;
}

/** Las grandes se pueden subir con el carrito. Las chicas sirven de rampa. */
export const HILLS: readonly Hill[] = [
  { x: -42, z: -42, height: 23, radius: 34 },
  { x: 43, z: -42, height: 15, radius: 25 },
  { x: -46, z: 45, height: 9, radius: 20 },
  { x: 16, z: -1, height: 1.5, radius: 6 },
  { x: 5, z: -19, height: 1.8, radius: 7 },
  { x: -3, z: 32, height: 2.2, radius: 8 },
];

/** Lago congelado: es plano y resbala mucho. */
export const LAKE = { x: 29, z: 23, radius: 10.5 };

/** Lugares planos. Nunca se superponen con una loma. */
const PLAINS = [{ x: 0, z: 0, radius: 7 }, { x: -15, z: -6, radius: 7 }, { ...LAKE, radius: 11 }];

/** Subida pareja, con la punta y el pie redondeados. */
function cone(distance: number): number {
  if (distance >= 1.4) return 0;
  const u = 1.03 - Math.sqrt(distance * distance + 0.02);
  const fade = 1 - smooth((distance - 1) / 0.4);
  return ((u + Math.sqrt(u * u + 0.006)) / 2) * fade;
}

/** Ondas suaves que no se repiten a la vista. */
const waves = (x: number, z: number) =>
  Math.sin(x * 0.31 + z * 0.13) * Math.sin(z * 0.27 - x * 0.09 + 1.3) + 0.5 * Math.sin(x * 0.17 - z * 0.36 + 0.7);

/** Cordillera de fondo, detrás del límite: no se puede llegar. */
function horizon(x: number, z: number): number {
  const outside = Math.max(Math.abs(x), Math.abs(z)) - PARK_LIMIT - 3;
  if (outside <= 0) return 0;
  const angle = Math.atan2(z, x);
  const ridge = 0.55 + 0.3 * Math.sin(angle * 5 + 1) + 0.22 * Math.sin(angle * 11 + 2) + 0.12 * Math.sin(angle * 23);
  const crags = 6 * Math.abs(Math.sin(x * 0.07 + z * 0.03)) + 5 * Math.abs(Math.sin(z * 0.083 - x * 0.041 + 1));
  return smooth(outside / 110) * (1 - smooth((outside - 170) / 170)) * (ridge * 62 + crags);
}

export const snowGround: Ground = (x, z) => {
  let hills = 0;
  // Esto se calcula miles de veces por segundo: se saltea lo que queda lejos.
  for (const hill of HILLS) {
    const square = (x - hill.x) ** 2 + (z - hill.z) ** 2;
    if (square < (hill.radius * 1.4) ** 2) hills += hill.height * cone(Math.sqrt(square) / hill.radius);
  }
  let bumps = 0.3 * (waves(x, z) + 1.5);
  for (const plain of PLAINS) {
    const square = (x - plain.x) ** 2 + (z - plain.z) ** 2;
    if (square > (plain.radius + 12) ** 2) continue;
    const outside = Math.sqrt(square) - plain.radius;
    bumps *= smooth(outside / 12);
    hills *= smooth(outside / 5);
  }
  return hills + bumps + horizon(x, z);
};

/** Cuánto tarda en agarrar una rueda: la nieve resbala un poco y el hielo, mucho. */
export const snowSlide = (x: number, z: number) =>
  Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius ? 0.75 : 0.16;

/** Manada que da vueltas por el oeste, entre los pinos. */
const WEST = new Route([[-20, 8], [-30, 5], [-35, 14], [-32, 25], [-21, 30], [-12, 27], [-9, 19], [-12, 11]]);
/** Entre las dos montañas. */
const PASS = new Route([[-2, -33], [6, -29], [13, -33], [14, -42], [6, -48], [-2, -43]]);
/** Alrededor del lago. */
const SHORE = new Route([[29, 2], [42, 7], [48, 22], [43, 38], [29, 44], [15, 38], [10, 24], [16, 9]]);

export const SNOW_DINOS: readonly DinoSpec[] = [
  ...pack('nieve', WEST, 6, 2.6),
  { kind: 'pterosaur', scale: 1.1, x: 6, z: -6, altitude: 15, walk: 17, speed: 3.6, start: 1 },
  { kind: 'pterosaur', scale: 0.9, x: 26, z: 26, altitude: 13, walk: 15, speed: 3.2, start: 4 },
];

export const SNOW_HUNTERS: readonly HunterSpec[] = [
  hunter(SHORE, { kind: 'giganotosaurus', scale: 1.3, build: GIANT, speed: 2.4, behind: -SHORE.length * 0.55 }),
  hunter(PASS, { pack: 'azules' }),
  hunter(PASS, { pack: 'azules', behind: 6, scale: 1, start: 2 }),
];

export const SNOW_SKIES: readonly DinoSpec[] = [
  { kind: 'ornithocheirus', scale: 1, x: 0, z: 8, altitude: 27, walk: 32, speed: 6, start: 2.2 },
];

export const SNOW_COURSES = {
  easy: buildCourse(
    [[0, 2.5, -9], [7, 2.6, -17], [17, 2.8, -15], [22, 2.6, -5], [11, 2.9, 5], [2, 2.8, 13]], EASY_RADIUS, 0.18, snowGround,
  ),
  /** Pasa por la punta de la montaña grande. */
  hard: buildCourse(
    [
      [0, 3, -13], [-14, 4, -25], [-28, 5, -33], [-42, 4, -42], [-46, 6, -20], [-46, 4, 2],
      [-22, 4, 17], [-3, 5, 32], [29, 4, 23], [39, 5, -6],
    ],
    HARD_RADIUS, 0.12, snowGround,
  ),
  easyArches: arches([[0, -9], [7, -17], [17, -15], [22, -5], [9, 5], [0, 13]], snowGround),
  hardArches: arches(
    [[0, -13], [-14, -25], [-28, -33], [-42, -42], [-46, -20], [-46, 2], [-22, 17], [-3, 32], [29, 23], [40, -6]],
    snowGround,
  ),
};

/** Pino: la copa es un cono que empieza a `skirt` metros del suelo. */
export interface Pine {
  x: number;
  y: number;
  z: number;
  height: number;
  radius: number;
}

export const PINE_TRUNK = 0.22;
/** Dónde empieza la copa, como parte de la altura. */
export const PINE_SKIRT = 0.2;

export const CABIN: House = { x: -15, z: -6, style: 'wood', facing: 1 };

/** Muñeco de nieve: radio y altura del centro de cada bola. */
export const SNOWMAN = { x: -7.5, z: -7, balls: [[0.62, 0.5], [0.44, 1.3], [0.31, 1.9]] as const };

const FORESTS = [
  { x: -49, z: 17, radius: 10, count: 18 },
  { x: -21, z: 18, radius: 6, count: 8 },
  { x: 1, z: 49, radius: 11, count: 22 },
  { x: -23, z: 48, radius: 11, count: 18 },
  { x: 31, z: -18, radius: 8, count: 12 },
  { x: -42, z: -42, radius: 32, count: 46 },
  { x: 43, z: -42, radius: 23, count: 24 },
];

function distanceToSegment(p: { x: number; z: number }, a: Vec3, b: Vec3): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

const courseLines = [SNOW_COURSES.easy, SNOW_COURSES.hard].flatMap((course) => {
  const points = [{ x: 0, y: 0, z: 0 }, ...course.map((ring) => ring.center)];
  return points.slice(1).map((to, i) => [points[i]!, to] as const);
});
const clearings = [
  ...[...SNOW_DINOS, ...SNOW_HUNTERS].filter((dino) => dino.altitude === 0).flatMap(dinoZones),
  { x: 0, z: 0, radius: 9 }, { x: CABIN.x, z: CABIN.z, radius: 9 },
];

/** Lugar libre: lejos de los caminos de los aros, de los animales y de la salida. */
const isOpen = (x: number, z: number, margin: number) =>
  Math.max(Math.abs(x), Math.abs(z)) < PARK_LIMIT - 2 &&
  clearings.every((c) => Math.hypot(c.x - x, c.z - z) > c.radius + margin) &&
  courseLines.every(([from, to]) => distanceToSegment({ x, z }, from, to) > 3.4 + margin);

function plantPines(): Pine[] {
  const random = seededRandom(11);
  const pines: Pine[] = [];
  for (const forest of FORESTS) {
    for (let tries = 0, planted = 0; planted < forest.count && tries < 900; tries++) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * forest.radius;
      const [x, z] = [forest.x + Math.cos(angle) * distance, forest.z + Math.sin(angle) * distance];
      const y = snowGround(x, z);
      // Más arriba solo hay nieve y rocas.
      if (y > 15 || !isOpen(x, z, 0) || pines.some((p) => Math.hypot(p.x - x, p.z - z) < 4.6)) continue;
      const height = 5 + random() * 3;
      pines.push({ x, y, z, height, radius: height * 0.21 });
      planted++;
    }
  }
  return pines;
}

export const PINES = plantPines();

export interface Rock {
  x: number;
  y: number;
  z: number;
  radius: number;
}

/** Rocas medio enterradas, casi todas en las laderas. */
export const ROCKS: Rock[] = (() => {
  const random = seededRandom(29);
  const rocks: Rock[] = [];
  for (let tries = 0; rocks.length < 26 && tries < 4000; tries++) {
    const [x, z] = [(random() * 2 - 1) * (PARK_LIMIT - 3), (random() * 2 - 1) * (PARK_LIMIT - 3)];
    const radius = 0.7 + random() * 1.1;
    const y = snowGround(x, z);
    if (y < 3 || !isOpen(x, z, radius)) continue;
    if ([...PINES, ...rocks].some((other) => Math.hypot(other.x - x, other.z - z) < other.radius + radius + 2)) continue;
    rocks.push({ x, y: y + radius * 0.15, z, radius });
  }
  return rocks;
})();

/** La copa se arma con cuatro esferas, de mayor a menor. */
export function pineColliders({ x, y, z, height, radius }: Pine): Collider[] {
  return [
    { type: 'cylinder', x, z, radius: PINE_TRUNK, bottom: y - 0.5, top: y + height * 0.4 },
    ...[[0.36, 0.72], [0.55, 0.55], [0.72, 0.38], [0.86, 0.22]].map(([up, size]): Collider => (
      { type: 'sphere', center: { x, y: y + height * up!, z }, radius: radius * size! })),
  ];
}

/** El suelo va primero. Las rocas también tapan el paso de los que caminan, por eso llevan un cilindro adentro. */
export const SNOW_COLLIDERS: Collider[] = [
  { type: 'terrain', height: snowGround },
  ...PINES.flatMap(pineColliders),
  ...ROCKS.flatMap(({ x, y, z, radius }): Collider[] => [
    { type: 'sphere', center: { x, y, z }, radius },
    { type: 'cylinder', x, z, radius: radius * 0.6, bottom: y - radius, top: y + radius * 0.7 },
  ]),
  ...houseColliders(CABIN),
  ...SNOWMAN.balls.map(([radius, y]): Collider => ({ type: 'sphere', center: { x: SNOWMAN.x, y, z: SNOWMAN.z }, radius })),
];
