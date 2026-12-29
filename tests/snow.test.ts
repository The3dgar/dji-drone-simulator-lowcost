import { describe, expect, it } from 'vitest';
import { surfaceOf, slopeAt, type Vec3 } from '../src/sim/collisions';
import { DinoHerd } from '../src/sim/herd';
import { GIANT, type Hunter } from '../src/sim/hunter';
import { FLIGHT_MODES } from '../src/sim/flightModes';
import {
  ASSIST_CEILING, ASSIST_LIMIT, DRONE_RADIUS, FlightModel, NEUTRAL, PARK_LIMIT, STEP,
} from '../src/sim/flightModel';
import { PlaneModel } from '../src/sim/planeModel';
import { CABIN, LAKE, PINES, SNOW_COLLIDERS, SNOW_COURSES, snowGround } from '../src/world/snowLayout';
import { WORLDS } from '../src/world/worlds';

const FAR: Vec3 = { x: 0, y: 500, z: 0 };
const solid = SNOW_COLLIDERS.filter((c) => c.type !== 'terrain');
const above = (x: number, z: number, height: number): Vec3 => ({ x, y: snowGround(x, z) + height, z });
const newHerd = () => new DinoHerd(SNOW_COLLIDERS, WORLDS.snow);

describe('montaña nevada', () => {
  it('es plana en la salida, la cabaña y el lago, y tiene montañas que se pueden subir', () => {
    for (const { x, z } of [{ x: 0, z: 0 }, CABIN, LAKE]) {
      for (const [dx, dz] of [[0, 0], [4, 0], [0, 4], [-4, -4]] as const) expect(snowGround(x + dx, z + dz)).toBeCloseTo(0);
    }
    let [top, steepest, lowest] = [0, 0, Infinity];
    for (let x = -PARK_LIMIT; x <= PARK_LIMIT; x++) {
      for (let z = -PARK_LIMIT; z <= PARK_LIMIT; z++) {
        const slope = slopeAt(snowGround, x, z);
        top = Math.max(top, snowGround(x, z));
        lowest = Math.min(lowest, snowGround(x, z));
        steepest = Math.max(steepest, Math.hypot(slope.x, slope.z));
      }
    }
    expect(top).toBeGreaterThan(16);
    expect(lowest).toBeGreaterThanOrEqual(0);
    expect(steepest).toBeLessThan(0.9);
  });

  it('tiene bosques, con lugar para pasar volando entre los pinos', () => {
    expect(PINES.length).toBeGreaterThan(90);
    PINES.forEach((pine, i) => {
      for (const other of PINES.slice(i + 1)) {
        const gap = Math.hypot(pine.x - other.x, pine.z - other.z) - 0.72 * (pine.radius + other.radius);
        expect(gap).toBeGreaterThan(DRONE_RADIUS * 4);
      }
    });
  });

  it('los aros están sobre el suelo y sus caminos rectos quedan libres', () => {
    for (const ring of SNOW_COURSES.easy) {
      expect(Math.max(Math.abs(ring.center.x), Math.abs(ring.center.z))).toBeLessThan(ASSIST_LIMIT - 2);
      const height = ring.center.y - snowGround(ring.center.x, ring.center.z);
      expect(height - ring.radius).toBeGreaterThan(0.3);
      expect(height + ring.radius).toBeLessThan(ASSIST_CEILING);
    }
    for (const course of [SNOW_COURSES.easy, SNOW_COURSES.hard]) {
      const points = [{ x: 0, y: 1.5, z: 0 }, ...course.map((ring) => ring.center)];
      points.slice(1).forEach((to, i) => {
        const from = points[i]!;
        let gap = Infinity;
        for (let t = 0; t <= 1; t += 0.02) {
          const p = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t };
          for (const c of SNOW_COLLIDERS) gap = Math.min(gap, surfaceOf(c, p).distance);
        }
        expect(gap).toBeGreaterThan(DRONE_RADIUS + 1);
      });
    }
  });

  it('el drone aterriza en una ladera y no la atraviesa', () => {
    const drone = new FlightModel();
    drone.ground = snowGround;
    drone.reset();
    drone.position = above(-30, -30, 3);
    drone.phase = 'landing';
    const context = { mode: FLIGHT_MODES.n, assist: false, colliders: SNOW_COLLIDERS };
    for (let i = 0; i < 12 / STEP; i++) drone.step(STEP, NEUTRAL, context);
    expect(drone.phase).toBe('landed');
    expect(drone.height).toBeLessThan(0.15);
    expect(drone.position.y).toBeGreaterThan(5);
  });

  it('en Peque, el drone sube solo por la ladera en vez de chocar', () => {
    const drone = new FlightModel();
    drone.ground = snowGround;
    drone.position = above(-18, -18, 1.2);
    drone.yaw = Math.PI / 4;
    drone.phase = 'flying';
    const context = { mode: FLIGHT_MODES.peque, assist: true, colliders: [SNOW_COLLIDERS[0]!] };
    let lowest = Infinity;
    for (let i = 0; i < 9 / STEP; i++) {
      drone.step(STEP, { ...NEUTRAL, forward: 1 }, context);
      lowest = Math.min(lowest, drone.height);
    }
    expect(drone.position.y).toBeGreaterThan(5);
    expect(lowest).toBeGreaterThan(0.1);
  });

  it('el avioncito despega y vuela derecho en Peque', () => {
    const plane = new PlaneModel();
    plane.ground = snowGround;
    plane.reset();
    plane.toggleFlight();
    const context = { mode: FLIGHT_MODES.peque, assist: true, colliders: SNOW_COLLIDERS };
    for (let i = 0; i < 6 / STEP; i++) plane.step(STEP, NEUTRAL, context);
    expect(plane.phase).toBe('flying');
    expect(plane.height).toBeGreaterThan(1);
  });
});

describe('animales de la montaña', () => {
  it('los que caminan van pegados al suelo y no atraviesan nada', () => {
    const herd = newHerd();
    let gap = Infinity;
    for (let i = 0; i < 160; i++) {
      for (let k = 0; k < 6; k++) herd.step(1 / 12, FAR);
      for (const dino of herd.dinos) {
        if (dino.spec.altitude > 0) continue;
        const { x, y, z } = dino.pose();
        expect(y).toBeCloseTo(snowGround(x, z));
        for (const { a, b, radius } of dino.colliders) {
          for (const p of [a, b]) for (const c of solid) gap = Math.min(gap, surfaceOf(c, p).distance - radius);
        }
      }
    }
    expect(gap).toBeGreaterThan(0.1);
  });

  it('los que vuelan pasan por encima de las montañas y los pinos', () => {
    const herd = newHerd();
    let gap = Infinity;
    for (let i = 0; i < 200; i++) {
      for (let k = 0; k < 6; k++) herd.step(1 / 12, FAR);
      for (const { spec, colliders } of herd.dinos) {
        if (spec.altitude === 0) continue;
        for (const { a, b, radius } of colliders) {
          for (const p of [a, b]) for (const c of SNOW_COLLIDERS) gap = Math.min(gap, surfaceOf(c, p).distance - radius);
        }
      }
    }
    expect(gap).toBeGreaterThan(0.5);
  });
});

describe('giganotosaurio', () => {
  const start = () => {
    const herd = newHerd();
    const giant = herd.hunters.find(({ build }) => build === GIANT)!;
    return { herd, giant };
  };
  const distance = (giant: Hunter, p: Vec3) => Math.hypot(giant.pose().x - p.x, giant.pose().z - p.z);

  it('es el más grande y no ve a nadie en la salida apenas se empieza', () => {
    const { herd, giant } = start();
    const size = (dino: Hunter) => Math.max(...dino.colliders.map(({ a, b }) => Math.max(a.y, b.y)));
    expect(size(giant)).toBeGreaterThan(5);
    for (let i = 0; i < 5 / STEP; i++) herd.step(STEP, { x: 0, y: 0.3, z: 0 }, true);
    expect(giant.chasing).toBe(false);
  });

  it('ve al jugador, ruge, lo persigue y se queda cerca sin tocarlo', () => {
    const { herd, giant } = start();
    const at = above(LAKE.x, LAKE.z, 0.3);
    let [spotted, roars, touch] = [0, 0, Infinity];
    for (let i = 0; i < 25 / STEP; i++) {
      const event = herd.step(STEP, at, true);
      if (event.spotted) spotted++;
      if (event.roar) roars++;
      touch = Math.min(touch, giant.distanceTo(at));
    }
    expect(spotted).toBe(1);
    expect(roars).toBeGreaterThanOrEqual(2);
    expect(herd.chaser).toBe('giant');
    expect(distance(giant, at)).toBeLessThan(GIANT.keep + 1);
    expect(touch).toBeGreaterThan(DRONE_RADIUS + 0.3);
  });

  it('en Peque solo pasea', () => {
    const { herd, giant } = start();
    let events = 0;
    for (let i = 0; i < 20 / STEP; i++) {
      const { roar, spotted } = herd.step(STEP, above(LAKE.x, LAKE.z, 0.3), false);
      if (roar || spotted) events++;
    }
    expect(events).toBe(0);
    expect(giant.chasing).toBe(false);
    expect(giant.distanceWalked()).toBeGreaterThan(10);
  });

  it('persigue por el valle sin atravesar nada, y se rinde si uno se escapa', () => {
    const { herd, giant } = start();
    const stops = [[29, 23], [16, 26], [14, 8], [2, 3], [4, -10], [8, -26], [6, -36], [-30, -34]] as const;
    let [gap, neighbor, chased, time, leg] = [Infinity, Infinity, 0, 0, 0];
    const at = above(29, 23, 0.4);
    let i = 0;
    for (; time < 75; time += STEP, i++) {
      // Espera al principio, después va a 4 m/s y al final escapa por la montaña.
      const [x, z] = stops[leg]!;
      const far = Math.hypot(x - at.x, z - at.z);
      if (time > 8 && far > 0.1) {
        const speed = leg === stops.length - 1 ? 8 : 4;
        Object.assign(at, above(at.x + ((x - at.x) / far) * speed * STEP, at.z + ((z - at.z) / far) * speed * STEP, 0.4));
      } else if (time > 8 && leg < stops.length - 1) leg++;
      herd.step(STEP, at, true);
      if (giant.chasing) chased += STEP;
      if (i % 24) continue;
      for (const { a, b, radius } of giant.colliders) {
        for (const p of [a, b]) {
          for (const c of solid) gap = Math.min(gap, surfaceOf(c, p).distance - radius);
          for (const dino of herd.dinos) if (dino !== giant) neighbor = Math.min(neighbor, dino.distanceTo(p) - radius);
        }
      }
    }
    expect(chased).toBeGreaterThan(20);
    expect(gap).toBeGreaterThan(0);
    expect(neighbor).toBeGreaterThan(0);
    expect(giant.chasing).toBe(false);
  });

});
