import { describe, expect, it } from 'vitest';
import { surfaceOf, type Vec3 } from '../src/sim/collisions';
import { DinoHerd } from '../src/sim/herd';
import { DRONE_RADIUS, STEP } from '../src/sim/flightModel';
import { KEEP_DISTANCE, type Hunter } from '../src/sim/hunter';
import { PARK_COLLIDERS } from '../src/world/parkLayout';

const FAR: Vec3 = { x: 0, y: 500, z: 0 };

function chase(seconds: number, drone: (time: number) => Vec3, enabled = true) {
  const herd = new DinoHerd(PARK_COLLIDERS);
  const hunter = herd.hunters[0]!;
  const result = { herd, hunter, spotted: 0, touch: Infinity, obstacle: Infinity, neighbor: Infinity, chased: 0 };
  for (let i = 0; i < seconds / STEP; i++) {
    const at = drone(i * STEP);
    if (herd.step(STEP, at, enabled).spotted) result.spotted++;
    if (hunter.chasing) result.chased += STEP;
    result.touch = Math.min(result.touch, hunter.distanceTo(at));
    if (i % 24) continue;
    for (const { a, b, radius } of hunter.colliders) {
      for (const p of [a, b]) {
        for (const c of PARK_COLLIDERS) result.obstacle = Math.min(result.obstacle, surfaceOf(c, p).distance - radius);
        for (const dino of herd.dinos) {
          if (dino !== hunter) result.neighbor = Math.min(result.neighbor, dino.distanceTo(p) - radius);
        }
      }
    }
  }
  return result;
}

const gapTo = ({ hunter }: ReturnType<typeof chase>, p: Vec3) =>
  Math.hypot(hunter.pose().x - p.x, hunter.pose().z - p.z);

describe('raptor negro', () => {
  it('ve al drone, lo alcanza y se queda cerca sin tocarlo', () => {
    const drone = { x: 46, y: 1.5, z: 8 };
    const result = chase(15, () => drone);
    expect(result.spotted).toBe(1);
    expect(result.hunter.chasing).toBe(true);
    expect(gapTo(result, drone)).toBeLessThan(KEEP_DISTANCE + 0.5);
    expect(result.touch).toBeGreaterThan(DRONE_RADIUS + 0.3);
  });

  it('la pareja del suroeste pasea junta, sale junta a perseguir y no se choca', () => {
    const herd = new DinoHerd(PARK_COLLIDERS);
    const [, one, two] = herd.hunters as [Hunter, Hunter, Hunter];
    let gap = Infinity;
    const run = (seconds: number, drone: (time: number) => Vec3) => {
      let alone = 0;
      for (let i = 0; i < seconds / STEP; i++) {
        herd.step(STEP, drone(i * STEP), true);
        if (one.chasing !== two.chasing) alone += STEP;
        if (i % 12) continue;
        for (const { a, b, radius } of one.colliders) {
          for (const p of [a, b]) gap = Math.min(gap, two.distanceTo(p) - radius);
        }
      }
      return alone;
    };
    const apart = () => Math.hypot(one.pose().x - two.pose().x, one.pose().z - two.pose().z);
    run(40, () => FAR);
    expect(apart()).toBeLessThan(12);
    // El drone aparece en el claro y después da vueltas alrededor.
    expect(run(8, () => ({ x: -40, y: 1.5, z: 47 }))).toBeLessThan(0.1);
    expect(one.chasing && two.chasing).toBe(true);
    run(40, (time) => ({ x: -40 + 8 * Math.sin(time * 0.5), y: 1.5, z: 47 + 4 * Math.sin(time * 0.8) }));
    expect(gap).toBeGreaterThan(0.2);
    expect(herd.hunters[0]!.chasing).toBe(false);
  });

  it('en Peque no persigue: pasea', () => {
    const result = chase(20, () => ({ x: 46, y: 1.5, z: 8 }), false);
    expect(result.spotted).toBe(0);
    expect(result.hunter.chasing).toBe(false);
    expect(result.hunter.distanceWalked()).toBeGreaterThan(5);
  });

  it('no ve a un drone lejano ni a uno muy alto', () => {
    expect(chase(30, () => FAR).spotted).toBe(0);
    expect(chase(30, () => ({ x: -30, y: 2, z: 0 })).spotted).toBe(0);
  });

  it('se rinde si el drone se escapa, y vuelve a su claro', () => {
    const result = chase(60, (time) => (time < 6 ? { x: 46, y: 1.5, z: 8 } : { x: -50, y: 2, z: 45 }));
    expect(result.spotted).toBe(1);
    expect(result.hunter.chasing).toBe(false);
    expect(gapTo(result, { x: 46, y: 0, z: 8 })).toBeLessThan(14);
  });

  it('persigue por todo el parque sin atravesar árboles, casas ni a otros dinosaurios', () => {
    // El drone va a 4 m/s y pasa entre casas, árboles y manadas.
    const stops = [[46, 8], [24, 5], [10, 12], [-10, 4], [-22, -8], [-34, -20], [-46, 10], [-20, 35], [4, 40], [30, 34], [40, 5]];
    const path: { p: Vec3; at: number }[] = [];
    let at = 5;
    stops.forEach(([x, z], i) => {
      const before = stops[i - 1];
      if (before) at += Math.hypot(x! - before[0]!, z! - before[1]!) / 4;
      path.push({ p: { x: x!, y: 2, z: z! }, at });
    });
    const result = chase(at, (time) => {
      const next = path.findIndex((stop) => stop.at > time);
      if (next <= 0) return path[next === 0 ? 0 : path.length - 1]!.p;
      const [from, to] = [path[next - 1]!, path[next]!];
      const t = (time - from.at) / (to.at - from.at);
      return { x: from.p.x + (to.p.x - from.p.x) * t, y: 2, z: from.p.z + (to.p.z - from.p.z) * t };
    });
    expect(result.obstacle).toBeGreaterThan(0.1);
    expect(result.neighbor).toBeGreaterThan(0);
    expect(result.chased).toBeGreaterThan(30);
  });
});
