import { describe, expect, it } from 'vitest';
import { surfaceOf, type Vec3 } from '../src/sim/collisions';
import { DRONE_RADIUS, STEP } from '../src/sim/flightModel';
import { DinoHerd } from '../src/sim/herd';
import { SKY_CHASE_SPEED, type SkyHunter } from '../src/sim/skyHunter';
import { PARK_COLLIDERS } from '../src/world/parkLayout';

const HIGH: Vec3 = { x: 30, y: 16, z: 10 };

function fly(seconds: number, drone: (time: number, herd: DinoHerd) => Vec3, enabled = true) {
  const herd = new DinoHerd(PARK_COLLIDERS);
  const result = { herd, spotted: 0, touch: Infinity, obstacle: Infinity, neighbor: Infinity, fastest: 0 };
  let was = herd.skies[0]!.pose();
  let chasing = false;
  for (let i = 0; i < seconds / STEP; i++) {
    const at = drone(i * STEP, herd);
    herd.step(STEP, at, enabled);
    if (herd.skies[0]!.chasing && !chasing) result.spotted++;
    chasing = herd.skies[0]!.chasing;
    result.touch = Math.min(result.touch, herd.skies[0]!.distanceTo(at));
    const now = herd.skies[0]!.pose();
    result.fastest = Math.max(result.fastest, Math.hypot(now.x - was.x, now.z - was.z) / STEP);
    was = now;
    if (i % 30) continue;
    for (const { a, b, radius } of herd.skies[0]!.colliders) {
      for (const p of [a, b, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }]) {
        for (const c of PARK_COLLIDERS) result.obstacle = Math.min(result.obstacle, surfaceOf(c, p).distance - radius);
        for (const dino of herd.dinos) {
          if (dino !== herd.skies[0]) result.neighbor = Math.min(result.neighbor, dino.distanceTo(p) - radius);
        }
      }
    }
  }
  return result;
}

describe('ornitoqueiro gigante', () => {
  it('persigue al drone que le pasa cerca, sin tocarlo', () => {
    const result = fly(50, () => HIGH);
    expect(result.spotted).toBe(1);
    const { x, z } = result.herd.skies[0]!.pose();
    expect(Math.hypot(x - HIGH.x, z - HIGH.z)).toBeLessThan(11);
    expect(result.touch).toBeGreaterThan(DRONE_RADIUS + 0.3);
    expect(result.fastest).toBeLessThan(SKY_CHASE_SPEED + 0.1);
  });

  it('hay otro más bajo en el sureste, y si persiguen los dos no se chocan', () => {
    const herd = new DinoHerd(PARK_COLLIDERS);
    const [one, two] = herd.skies as [SkyHunter, SkyHunter];
    let [gap, both] = [Infinity, 0];
    for (let i = 0; i < 100 / STEP; i++) {
      const time = i * STEP;
      const at = { x: 30 + 14 * Math.sin(time * 0.3), y: 13 + 4 * Math.sin(time * 0.2), z: 28 + 14 * Math.cos(time * 0.23) };
      herd.step(STEP, at, true);
      if (one.chasing && two.chasing) both += STEP;
      if (i % 20) continue;
      for (const { a, b, radius } of one.colliders) {
        for (const p of [a, b]) gap = Math.min(gap, two.distanceTo(p) - radius);
      }
    }
    expect(both).toBeGreaterThan(10);
    expect(gap).toBeGreaterThan(0.5);
  });

  it('en Peque solo da vueltas, y no nota al que vuela bajo', () => {
    expect(fly(50, () => HIGH, false).spotted).toBe(0);
    expect(fly(50, () => ({ ...HIGH, y: 3 })).spotted).toBe(0);
  });

  it('se rinde si el drone se esconde entre los árboles', () => {
    const result = fly(60, (_, herd) => (herd.skies[0]!.chasing || herd.skies[0]!.clock > 45 ? { ...HIGH, y: 2 } : HIGH));
    expect(result.spotted).toBeGreaterThanOrEqual(1);
    expect(result.herd.skies[0]!.chasing).toBe(false);
  });

  it('persigue por todo el parque sin atravesar nada ni a nadie', () => {
    const result = fly(90, (time) => ({
      x: 42 * Math.sin(time * 0.13 + 0.6), y: 12 + 6 * Math.sin(time * 0.21), z: 42 * Math.sin(time * 0.17),
    }));
    expect(result.spotted).toBeGreaterThanOrEqual(1);
    expect(result.obstacle).toBeGreaterThan(0.5);
    expect(result.neighbor).toBeGreaterThan(0.2);
  });
});
