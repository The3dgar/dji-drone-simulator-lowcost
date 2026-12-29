import { FLAT, type Collider, type Ground, type Vec3 } from '../sim/collisions';
import type { ModeId } from '../sim/flightModes';

export type Ring = Extract<Collider, { type: 'ring' }>;

type Point = [x: number, y: number, z: number];

/** Cada aro mira hacia el recorrido: del punto anterior al siguiente. */
export function buildCourse(points: Point[], radius: number, tube: number, ground: Ground = FLAT): Ring[] {
  return points.map(([x, height, z], i) => {
    const y = height + ground(x, z);
    const before = points[i - 1] ?? [0, 0, 0];
    const after = points[i + 1] ?? [x, height, z];
    const dx = after[0] - before[0];
    const dz = after[2] - before[2];
    const length = Math.hypot(dx, dz);
    return { type: 'ring', center: { x, y, z }, radius, tube, axis: { x: dx / length, z: dz / length } };
  });
}

export const EASY_RADIUS = 1.8;
export const HARD_RADIUS = 1.3;

export const EASY_COURSE = buildCourse(
  [[0, 2.5, -8], [5, 3, -16], [13, 3, -20], [20, 3.2, -13], [19, 2.8, -3], [10, 2.5, 4]],
  EASY_RADIUS,
  0.18,
);

export const HARD_COURSE = buildCourse(
  [
    [0, 3, -12], [-12, 5, -24], [-28, 7, -30], [-42, 4, -18], [-44, 3, 2],
    [-32, 8, 16], [-14, 5, 28], [8, 3, 36], [30, 6, 24], [34, 4, 0],
  ],
  HARD_RADIUS,
  0.12,
);

/** Aros del carrito: grandes y medio enterrados, como arcos por los que se pasa andando. */
export const arches = (points: readonly (readonly [x: number, z: number])[], ground: Ground = FLAT): Ring[] =>
  buildCourse(points.map(([x, z]) => [x, 1.3, z]), 2.2, 0.16, ground);

export const EASY_ARCHES = arches([[0, -8], [5, -16], [13, -20], [20, -13], [19, -3], [10, 4]]);
export const HARD_ARCHES = arches([
  [0, -12], [-8, -21], [-32, -35], [-42, -18], [-44, 2], [-32, 16], [-19, 25], [8, 36], [30, 24], [34, 0],
]);

/** Los circuitos de un mapa: aros para volar y arcos para el carrito. */
export interface Courses {
  easy: Ring[];
  hard: Ring[];
  easyArches: Ring[];
  hardArches: Ring[];
}

export const PARK_COURSES: Courses = {
  easy: EASY_COURSE, hard: HARD_COURSE, easyArches: EASY_ARCHES, hardArches: HARD_ARCHES,
};

export function courseFor(mode: ModeId, courses = PARK_COURSES, car = false): Ring[] {
  if (mode === 'peque') return car ? courses.easyArches : courses.easy;
  return car ? courses.hardArches : courses.hard;
}

/** Indica si el tramo entre dos puntos cruza el hueco del aro, en cualquier dirección. */
export function crossesRing(ring: Ring, from: Vec3, to: Vec3): boolean {
  const { center, axis, radius, tube } = ring;
  const along = (p: Vec3) => (p.x - center.x) * axis.x + (p.z - center.z) * axis.z;
  const a = along(from);
  const b = along(to);
  if (!((a < 0 && b >= 0) || (a > 0 && b <= 0))) return false;

  const t = a / (a - b);
  const dx = from.x + (to.x - from.x) * t - center.x;
  const dy = from.y + (to.y - from.y) * t - center.y;
  const dz = from.z + (to.z - from.z) * t - center.z;
  return Math.hypot(dx, dy, dz) < radius - tube;
}

/** Un intento del circuito. */
export class RingRun {
  next = 0;
  time = 0;

  constructor(readonly rings: readonly Ring[]) {}

  get finished(): boolean {
    return this.next >= this.rings.length;
  }

  /** Devuelve true si el tramo cruza el aro que toca. */
  advance(from: Vec3, to: Vec3): boolean {
    const ring = this.rings[this.next];
    if (!ring || !crossesRing(ring, from, to)) return false;
    this.next++;
    return true;
  }
}
