import { describe, expect, it } from 'vitest';
import { RingRun, courseFor } from '../src/game/ringCourse';
import { CAR_LIMITS, CarModel } from '../src/sim/carModel';
import type { Collider, Ground } from '../src/sim/collisions';
import { FLIGHT_MODES, type ModeId } from '../src/sim/flightModes';
import { ASSIST_LIMIT, DRONE_RADIUS, NEUTRAL, PARK_LIMIT, STEP, type FlightInput } from '../src/sim/flightModel';
import { GIANT, RAPTOR } from '../src/sim/hunter';
import { WORLDS, type World } from '../src/world/worlds';

const UP = { ...NEUTRAL, forward: 1 };
const DOWN = { ...NEUTRAL, forward: -1 };

function drive(
  car: CarModel, seconds: number, input: FlightInput | (() => FlightInput),
  { mode = 'n' as ModeId, colliders = [] as readonly Collider[], assist = false } = {},
) {
  for (let i = 0; i < seconds / STEP; i++) {
    car.step(STEP, typeof input === 'function' ? input() : input, { mode: FLIGHT_MODES[mode], assist, colliders });
  }
}

const onHill = (ground: Ground) => {
  const car = new CarModel();
  car.ground = ground;
  car.reset();
  return car;
};

describe('carrito', () => {
  it('acelera con la flecha de arriba hasta la velocidad de cada modo', () => {
    for (const mode of Object.keys(CAR_LIMITS) as ModeId[]) {
      const car = new CarModel();
      drive(car, 2.5, UP, { mode });
      expect(car.position.z).toBeLessThan(-3);
      expect(car.forwardSpeed).toBeCloseTo(CAR_LIMITS[mode].top, 0);
    }
  });

  it('con la flecha de abajo frena y después va marcha atrás', () => {
    const car = new CarModel();
    drive(car, 1, UP);
    const fast = car.forwardSpeed;
    drive(car, 0.3, DOWN);
    expect(car.forwardSpeed).toBeLessThan(fast - 3);
    drive(car, 3, DOWN);
    expect(car.forwardSpeed).toBeCloseTo(-CAR_LIMITS.n.reverse, 1);
  });

  it('al soltar todo se detiene y se queda quieto', () => {
    const car = new CarModel();
    drive(car, 0.8, UP);
    drive(car, 4, NEUTRAL);
    expect(car.speed).toBe(0);
  });

  it('dobla hacia la flecha, y marcha atrás dobla como un auto de verdad', () => {
    for (const [pedal, right, sign] of [[1, 1, -1], [1, -1, 1], [-1, 1, 1], [-1, -1, -1]] as const) {
      const car = new CarModel();
      drive(car, 1, { ...NEUTRAL, forward: pedal, right });
      expect(Math.sign(car.yaw)).toBe(sign);
      expect(Math.abs(car.yaw)).toBeGreaterThan(0.4);
    }
    const still = new CarModel();
    drive(still, 1, { ...NEUTRAL, right: 1 });
    expect(still.yaw).toBeCloseTo(0);
  });

  it('W/A/S/D y el otro stick hacen lo mismo que las flechas', () => {
    const [arrows, letters] = [new CarModel(), new CarModel()];
    drive(arrows, 1, { ...NEUTRAL, forward: 1, right: 1 });
    drive(letters, 1, { ...NEUTRAL, throttle: 1, yaw: 1 });
    expect(letters.position).toEqual(arrows.position);
  });

  it('choca contra una pared sin atravesarla ni romperse', () => {
    const wall: Collider = { type: 'box', min: { x: -5, y: 0, z: -12 }, max: { x: 5, y: 3, z: -11 } };
    const car = new CarModel();
    const events: string[] = [];
    drive(car, 5, () => {
      events.push(...car.takeEvents());
      expect(car.position.z).toBeGreaterThan(-10.7);
      return UP;
    }, { mode: 's', colliders: [wall] });
    expect(events).toContain('bump');
    expect(events).not.toContain('crash');
    expect(car.phase).toBe('landed');
  });

  it('no se sale del mapa ni de la zona de Peque', () => {
    const car = new CarModel();
    drive(car, 12, UP, { mode: 's' });
    expect(car.position.z).toBeCloseTo(-PARK_LIMIT);
    const small = new CarModel();
    drive(small, 12, UP, { mode: 'peque', assist: true });
    expect(small.position.z).toBeCloseTo(-ASSIST_LIMIT);
  });

  it('sube y baja lomas apoyado en el suelo, con la nariz hacia la pendiente', () => {
    const ground: Ground = (_, z) => 0.5 * Math.max(0, -z);
    const car = onHill(ground);
    drive(car, 3, UP, { mode: 'peque' });
    expect(car.forwardSpeed).toBeGreaterThan(2);
    expect(car.position.y).toBeCloseTo(ground(0, car.position.z) + DRONE_RADIUS, 2);
    expect(car.tilt.pitch).toBeCloseTo(Math.atan(0.5), 1);
    expect(car.airborne).toBe(false);
  });

  it('salta si pasa rápido por la punta de una loma, y despacio no', () => {
    const ground: Ground = (_, z) => 2 * Math.exp(-(((z + 14) / 4) ** 2));
    const highest = (mode: ModeId) => {
      const car = onHill(ground);
      let top = 0;
      drive(car, 4, () => {
        top = Math.max(top, car.height);
        return UP;
      }, { mode });
      expect(car.airborne).toBe(false);
      return top;
    };
    expect(highest('s')).toBeGreaterThan(0.4);
    expect(highest('peque')).toBeLessThan(0.05);
  });

  it('en el hielo derrapa más que en el parque', () => {
    const drift = (slide: number) => {
      const car = new CarModel();
      car.slide = () => slide;
      drive(car, 1, UP);
      drive(car, 0.5, { ...UP, right: 1 });
      return Math.abs(car.velocity.x * Math.cos(car.yaw) - car.velocity.z * Math.sin(car.yaw));
    };
    expect(drift(0.75)).toBeGreaterThan(drift(0.05) * 3);
  });

  it('Espacio toca la bocina y R lo devuelve a la salida', () => {
    const car = new CarModel();
    car.toggleFlight();
    expect(car.takeEvents()).toEqual(['horn']);
    drive(car, 2, UP);
    car.respawn();
    expect(car.position).toEqual({ x: 0, y: DRONE_RADIUS, z: 0 });
    expect(car.speed).toBe(0);
  });

  it('en C ya es más rápido que cualquiera que persiga por el suelo', () => {
    for (const { speed } of [RAPTOR, GIANT]) expect(CAR_LIMITS.c.top).toBeGreaterThan(speed + 1);
  });

  /** Maneja como un chico que sigue la flecha: apunta al arco y afloja si tiene que doblar mucho. */
  const complete = (world: World, mode: ModeId) => {
    const rings = courseFor(mode, world.courses, true);
    const run = new RingRun(rings);
    const car = new CarModel();
    car.ground = world.ground;
    car.slide = world.slide;
    car.reset();
    const colliders = [...world.colliders, ...rings];
    let time = 0;
    for (; time < 150 && !run.finished; time += STEP) {
      const { center } = rings[run.next]!;
      const [dx, dz] = [center.x - car.position.x, center.z - car.position.z];
      const turn = Math.atan2(-dx, -dz) - car.yaw;
      const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
      const right = Math.max(-1, Math.min(1, -angle * 3));
      const forward = Math.abs(angle) > 0.7 && car.speed > 3 ? -0.3 : 1;
      drive(car, STEP, { ...NEUTRAL, forward, right }, { mode, colliders, assist: mode === 'peque' });
      run.advance(car.previous, car.position);
    }
    return run;
  };

  it.each([['park', 'peque'], ['park', 'n'], ['snow', 'peque'], ['snow', 'c'], ['snow', 'n']] as const)(
    'se puede completar el circuito andando: %s en %s', (map, mode) => {
      const run = complete(WORLDS[map], mode);
      expect(run.next).toBe(run.rings.length);
    }, 20_000,
  );
});
