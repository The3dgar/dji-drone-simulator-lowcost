import { describe, expect, it } from 'vitest';
import { EASY_COURSE, HARD_COURSE, RingRun, courseFor, crossesRing, type Ring } from '../src/game/ringCourse';
import { surfaceOf, type Vec3 } from '../src/sim/collisions';
import { ASSIST_CEILING, ASSIST_LIMIT, DRONE_RADIUS, PARK_LIMIT, STEP } from '../src/sim/flightModel';
import { PARK_COLLIDERS, TREES } from '../src/world/parkLayout';

const offset = ({ center, axis }: Ring, along: number, up = 0): Vec3 => ({
  x: center.x + axis.x * along,
  y: center.y + up,
  z: center.z + axis.z * along,
});

describe('cruce de aros', () => {
  const ring = HARD_COURSE[2]!;

  it('cuenta en las dos direcciones', () => {
    expect(crossesRing(ring, offset(ring, -1), offset(ring, 1))).toBe(true);
    expect(crossesRing(ring, offset(ring, 1), offset(ring, -1))).toBe(true);
  });

  it('no cuenta por fuera, ni si se acerca sin cruzar', () => {
    expect(crossesRing(ring, offset(ring, -1, 1.5), offset(ring, 1, 1.5))).toBe(false);
    expect(crossesRing(ring, offset(ring, -1), offset(ring, -0.01))).toBe(false);
  });

  it('a 16 m/s cuenta una sola vez, sin importar dónde caiga cada paso', () => {
    for (let shift = 0; shift < 1; shift += 0.1) {
      let count = 0;
      for (let i = -20; i < 20; i++) {
        const distance = (step: number) => (step + shift) * 16 * STEP;
        if (crossesRing(ring, offset(ring, distance(i)), offset(ring, distance(i + 1)))) count++;
      }
      expect(count).toBe(1);
    }
  });
});

describe('circuito', () => {
  it('tiene 6 aros en Peque y 10 en los demás modos', () => {
    expect(courseFor('peque')).toHaveLength(6);
    for (const mode of ['c', 'n', 's'] as const) expect(courseFor(mode)).toHaveLength(10);
  });

  it('solo avanza en orden', () => {
    const run = new RingRun(EASY_COURSE);
    const cross = (i: number) => run.advance(offset(EASY_COURSE[i]!, -0.5), offset(EASY_COURSE[i]!, 0.5));
    expect(cross(1)).toBe(false);
    EASY_COURSE.forEach((_, i) => expect(cross(i)).toBe(true));
    expect(run.finished).toBe(true);
    expect(cross(0)).toBe(false);
  });
});

describe('parque', () => {
  it('tiene todos los árboles', () => {
    expect(TREES).toHaveLength(75);
  });

  it('los aros quedan dentro de los límites de su modo', () => {
    for (const { center, radius } of EASY_COURSE) {
      expect(Math.max(Math.abs(center.x), Math.abs(center.z))).toBeLessThan(ASSIST_LIMIT - 2);
      expect(center.y + radius).toBeLessThan(ASSIST_CEILING);
      expect(center.y - radius).toBeGreaterThan(0.3);
    }
    for (const { center } of HARD_COURSE) {
      expect(Math.max(Math.abs(center.x), Math.abs(center.z))).toBeLessThan(PARK_LIMIT - 5);
    }
  });

  it.each([['Peque', EASY_COURSE], ['difícil', HARD_COURSE]])('el camino recto del circuito %s está libre', (_, course) => {
    const points = [{ x: 0, y: 1.5, z: 0 }, ...course.map((ring) => ring.center)];
    points.slice(1).forEach((to, i) => {
      const from = points[i]!;
      for (let t = 0; t <= 1; t += 0.02) {
        const p = {
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
          z: from.z + (to.z - from.z) * t,
        };
        for (const collider of PARK_COLLIDERS) {
          expect(surfaceOf(collider, p).distance).toBeGreaterThan(DRONE_RADIUS + 1);
        }
      }
    });
  });
});
