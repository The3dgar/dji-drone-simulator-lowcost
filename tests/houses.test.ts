import { describe, expect, it } from 'vitest';
import { surfaceHeight, surfaceOf } from '../src/sim/collisions';
import { DRONE_RADIUS } from '../src/sim/flightModel';
import { HOUSES, HOUSE_FOOTPRINT, HOUSE_PLANS, houseColliders, type HouseStyle } from '../src/world/parkLayout';

const styles = Object.keys(HOUSE_PLANS) as HouseStyle[];

describe('casas', () => {
  it('cada una tiene un estilo distinto', () => {
    expect(HOUSES.map((house) => house.style).sort()).toEqual([...styles].sort());
  });

  it.each(styles)('%s: los choques no salen del espacio reservado, aunque la casa esté girada', (style) => {
    for (const facing of [1, -1] as const) {
      for (const collider of houseColliders({ x: 10, z: -20, style, facing })) {
        if (collider.type !== 'box') throw new Error('se esperaba una caja');
        const { min, max } = collider;
        expect(Math.max(10 - min.x, max.x - 10)).toBeLessThanOrEqual(HOUSE_FOOTPRINT.width / 2 + 1e-9);
        expect(Math.max(-20 - min.z, max.z + 20)).toBeLessThanOrEqual(HOUSE_FOOTPRINT.depth / 2 + 1e-9);
        expect(min.y).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it.each(styles.filter((style) => HOUSE_PLANS[style].gable))('%s: los choques siguen la forma del techo', (style) => {
    const colliders = houseColliders({ x: 0, z: 0, style, facing: 1 });
    const gable = HOUSE_PLANS[style].gable!;
    for (let t = -0.9; t <= 0.9; t += 0.1) {
      const point = {
        x: -2.5,
        y: gable.bottom + gable.height * (1 - Math.abs(t)),
        z: gable.z + (t * gable.depth) / 2,
      };
      const gap = Math.min(...colliders.map((collider) => surfaceOf(collider, point).distance));
      expect(Math.abs(gap)).toBeLessThan(DRONE_RADIUS);
    }
  });

  it('se puede aterrizar en el techo plano de la casa moderna', () => {
    const colliders = houseColliders({ x: 0, z: 0, style: 'modern', facing: 1 });
    expect(surfaceHeight(colliders, -1, 0, 10)).toBeCloseTo(3.25);
  });
});
