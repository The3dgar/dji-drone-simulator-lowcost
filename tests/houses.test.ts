import { describe, expect, it } from 'vitest';
import { surfaceHeight, surfaceOf } from '../src/sim/collisions';
import { FLIGHT_MODES } from '../src/sim/flightModes';
import { ASSIST_LIMIT, DRONE_RADIUS, FlightModel, NEUTRAL, STEP } from '../src/sim/flightModel';
import { HOUSES, HOUSE_FOOTPRINT, GROVE, HOUSE_PLANS, PARK_COLLIDERS, TREES, houseColliders, type HouseStyle } from '../src/world/parkLayout';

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

  /** Línea por el medio de cada pasillo, en medidas de la casa. */
  const PASSAGES: Record<HouseStyle, [from: [number, number], to: [number, number]]> = {
    brick: [[0, 5], [0, -5]],
    wood: [[-5, 2.4], [5, 2.4]],
    colonial: [[-5, 2.9], [5, 2.9]],
    modern: [[1.35, 5], [1.35, -5]],
  };

  it.each(styles)('%s: tiene un pasillo de unos 2 m de ancho, libre de punta a punta', (style) => {
    const colliders = houseColliders({ x: 0, z: 0, style, facing: 1 });
    const [[x0, z0], [x1, z1]] = PASSAGES[style];
    for (let t = 0; t <= 1; t += 0.02) {
      const point = { x: x0 + (x1 - x0) * t, y: 1.45, z: z0 + (z1 - z0) * t };
      for (const collider of colliders) expect(surfaceOf(collider, point).distance).toBeGreaterThan(0.99);
    }
  });

  it('Peque cruza volando el túnel de la casa de ladrillo', () => {
    const model = new FlightModel();
    const context = { mode: FLIGHT_MODES.peque, assist: true, colliders: PARK_COLLIDERS };
    model.toggleFlight();
    for (let i = 0; i < 4 / STEP; i++) model.step(STEP, NEUTRAL, context);
    model.position = { x: -22, y: 1.4, z: -2 };
    model.velocity = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 9 / STEP; i++) model.step(STEP, { ...NEUTRAL, forward: 1 }, context);
    expect(model.position.z).toBeLessThan(-13);
    expect(model.takeEvents()).not.toContain('bump');
  });

  it('se puede aterrizar en el balcón de la casa colonial', () => {
    const colliders = houseColliders({ x: 0, z: 0, style: 'colonial', facing: 1 });
    expect(surfaceHeight(colliders, 0, 3, 4)).toBeCloseTo(2.74);
  });
});

describe('círculo de árboles', () => {
  const gapAt = (radius: number, angle: number) => {
    const point = { x: GROVE.x + Math.cos(angle) * radius, y: 1.6, z: GROVE.z + Math.sin(angle) * radius };
    return Math.min(...PARK_COLLIDERS.map((c) => surfaceOf(c, point).distance));
  };

  it('el camino redondo entre los árboles queda libre, y Peque llega', () => {
    const middle = (GROVE.inner + GROVE.outer) / 2;
    for (let angle = 0; angle < Math.PI * 2; angle += 0.05) expect(gapAt(middle, angle)).toBeGreaterThan(1);
    expect(Math.abs(GROVE.x) + GROVE.outer).toBeLessThan(ASSIST_LIMIT);
  });

  it('entre los árboles sueltos se puede pasar', () => {
    const loose = TREES.filter((t) => Math.hypot(t.x - GROVE.x, t.z - GROVE.z) > GROVE.radius);
    loose.forEach((tree, i) => {
      for (const other of loose.slice(i + 1)) {
        const gap = Math.hypot(tree.x - other.x, tree.z - other.z) - tree.crown - other.crown;
        expect(gap).toBeGreaterThan(2);
      }
    });
  });
});
