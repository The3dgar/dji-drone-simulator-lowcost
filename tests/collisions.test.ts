import { describe, expect, it } from 'vitest';
import { resolveCollisions, surfaceHeight, surfaceOf, type Collider, type Vec3 } from '../src/sim/collisions';
import { DRONE_RADIUS, STEP } from '../src/sim/flightModel';

const box: Collider = { type: 'box', min: { x: -1, y: 0, z: -0.1 }, max: { x: 1, y: 2, z: 0.1 } };
const cylinder: Collider = { type: 'cylinder', x: 0, z: 0, radius: 0.25, bottom: 0, top: 2 };
const sphere: Collider = { type: 'sphere', center: { x: 0, y: 1, z: 0 }, radius: 0.5 };
const ring: Collider = { type: 'ring', center: { x: 0, y: 3, z: 0 }, radius: 1.3, tube: 0.12, axis: { x: 0, z: 1 } };

describe('distancias', () => {
  it('mide la distancia por fuera', () => {
    expect(surfaceOf(box, { x: 0, y: 1, z: 1.1 }).distance).toBeCloseTo(1);
    expect(surfaceOf(cylinder, { x: 1.25, y: 1, z: 0 }).distance).toBeCloseTo(1);
    expect(surfaceOf(cylinder, { x: 0, y: 3, z: 0 })).toEqual({ distance: 1, normal: { x: 0, y: 1, z: 0 } });
    expect(surfaceOf(sphere, { x: 0, y: 2.5, z: 0 }).distance).toBeCloseTo(1);
  });

  it('mide la distancia por dentro y sale por el lado más cercano', () => {
    expect(surfaceOf(box, { x: 0, y: 1, z: 0.05 })).toMatchObject({ normal: { x: 0, y: 0, z: 1 } });
    expect(surfaceOf(box, { x: 0, y: 1, z: 0.05 }).distance).toBeCloseTo(-0.05);
    expect(surfaceOf(cylinder, { x: 0.2, y: 1, z: 0 }).normal.x).toBeCloseTo(1);
  });

  it('el aro tiene borde sólido y centro libre', () => {
    expect(surfaceOf(ring, { x: 0, y: 3, z: 0 }).distance).toBeCloseTo(1.18);
    expect(surfaceOf(ring, { x: 1.3, y: 3, z: 0 }).distance).toBeCloseTo(-0.12);
    expect(surfaceOf(ring, { x: 0, y: 4.3, z: 0.5 }).distance).toBeCloseTo(0.38);
  });
});

describe('choques a velocidad máxima', () => {
  const cases: [string, Collider, number][] = [
    ['cerca', box, 1],
    ['tronco', cylinder, 1],
    ['copa', sphere, 1],
    ['borde del aro', ring, 4.3],
  ];

  it.each(cases)('%s: no la atraviesa, sin importar dónde caiga cada paso', (_, collider, y) => {
    for (let offset = 0; offset < 1; offset += 0.1) {
      const position: Vec3 = { x: 0, y, z: 3 + offset * 16 * STEP };
      const velocity: Vec3 = { x: 0, y: 0, z: -16 };
      let impact = 0;
      for (let i = 0; i < 60; i++) {
        position.z += velocity.z * STEP;
        resolveCollisions(position, velocity, DRONE_RADIUS, [collider], 0.4, (speed) => {
          impact = Math.max(impact, speed);
        });
      }
      expect(impact).toBeGreaterThan(10);
      expect(position.z).toBeGreaterThan(0);
    }
  });
});

describe('altura de apoyo', () => {
  it('solo usa superficies que están debajo', () => {
    expect(surfaceHeight([box, cylinder], 0, 0, 5)).toBe(2);
    expect(surfaceHeight([box, cylinder], 0, 0, 1)).toBe(0);
    expect(surfaceHeight([box, cylinder], 5, 0, 5)).toBe(0);
  });
});
