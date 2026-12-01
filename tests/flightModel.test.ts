import { describe, expect, it } from 'vitest';
import type { Collider } from '../src/sim/collisions';
import { FLIGHT_MODES, type ModeId } from '../src/sim/flightModes';
import {
  ASSIST_CEILING, ASSIST_LIMIT, DRONE_RADIUS, FixedStepper, FlightModel, NEUTRAL, PARK_LIMIT, STEP,
  type FlightContext, type FlightInput,
} from '../src/sim/flightModel';

const context = (mode: ModeId, colliders: Collider[] = [], assist = mode === 'peque'): FlightContext => ({
  mode: FLIGHT_MODES[mode],
  assist,
  colliders,
});

function run(model: FlightModel, seconds: number, input: Partial<FlightInput>, ctx: FlightContext) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) model.step(STEP, { ...NEUTRAL, ...input }, ctx);
}

function airborne(ctx: FlightContext): FlightModel {
  const model = new FlightModel();
  model.toggleFlight();
  run(model, 4, {}, ctx);
  expect(model.phase).toBe('flying');
  model.takeEvents();
  return model;
}

const wall = (z: number): Collider => ({
  type: 'box',
  min: { x: -20, y: 0, z: z - 0.1 },
  max: { x: 20, y: 20, z: z + 0.1 },
});

describe('despegue y aterrizaje', () => {
  it('despega al mantener el stick arriba 1 segundo, no antes', () => {
    const ctx = context('peque');
    const model = new FlightModel();
    run(model, 0.9, { throttle: 1 }, ctx);
    expect(model.phase).toBe('landed');
    run(model, 0.2, { throttle: 1 }, ctx);
    expect(model.phase).toBe('takeoff');
    run(model, 4, {}, ctx);
    expect(model.height).toBeGreaterThan(1);
  });

  it.each(['peque', 'c', 'n', 's'] as const)('%s: aterriza al mantener el stick abajo, sin golpear', (id) => {
    const ctx = context(id);
    const model = airborne(ctx);
    run(model, 2, { throttle: 1 }, ctx);
    run(model, 25, { throttle: -1 }, ctx);
    expect(model.phase).toBe('landed');
    expect(model.position.y).toBeCloseTo(DRONE_RADIUS, 1);
    expect(model.takeEvents()).toEqual(['landed']);
  });

  it('aterriza en un techo y vuelve a despegar', () => {
    const roof: Collider = { type: 'box', min: { x: -3, y: 0, z: -13 }, max: { x: 3, y: 3, z: -7 } };
    const ctx = context('c', [roof]);
    const model = airborne(ctx);
    model.position = { x: 0, y: 6, z: -10 };
    model.toggleFlight();
    run(model, 12, {}, ctx);
    expect(model.phase).toBe('landed');
    expect(model.height).toBeCloseTo(3, 1);
    model.toggleFlight();
    run(model, 4, {}, ctx);
    expect(model.phase).toBe('flying');
    expect(model.height).toBeGreaterThan(4);
  });
});

describe('vuelo', () => {
  it.each(['peque', 'c', 'n', 's'] as const)('%s: respeta sus límites y frena al soltar', (id) => {
    const ctx = context(id);
    const { mode } = ctx;
    const model = airborne(ctx);
    let maxSpeed = 0;
    let maxTilt = 0;
    for (let i = 0; i < 3 / STEP; i++) {
      model.step(STEP, { ...NEUTRAL, forward: 1, right: 1 }, ctx);
      maxSpeed = Math.max(maxSpeed, model.speed);
      maxTilt = Math.max(maxTilt, Math.hypot(Math.tan(model.tilt.pitch), Math.tan(model.tilt.roll)));
    }
    expect(maxSpeed).toBeGreaterThan(mode.speed * 0.8);
    expect(maxSpeed).toBeLessThan(mode.speed * 1.05);
    expect(maxTilt).toBeLessThanOrEqual(Math.tan(mode.tilt) + 1e-6);

    run(model, 6, {}, ctx);
    expect(model.speed).toBeLessThan(0.05);
    expect(Math.abs(model.velocity.y)).toBeLessThan(0.05);
  });

  it('sube, baja y gira a la velocidad de cada modo', () => {
    for (const id of ['c', 'n', 's'] as const) {
      const ctx = context(id);
      const { mode } = ctx;
      const model = airborne(ctx);
      run(model, 3, { throttle: 1 }, ctx);
      expect(model.velocity.y).toBeCloseTo(mode.up, 1);
      model.position.y = 30;
      run(model, 2, { throttle: -1 }, ctx);
      expect(model.velocity.y).toBeCloseTo(-mode.down, 1);

      run(model, 1, { yaw: 1 }, ctx);
      const before = model.yaw;
      run(model, 1, { yaw: 1 }, ctx);
      expect(before - model.yaw).toBeCloseTo(mode.yawRate, 1);
    }
  });

  it('cada eje mueve el drone hacia el lado correcto', () => {
    const ctx = context('n');
    const ahead = airborne(ctx);
    run(ahead, 1, { forward: 1 }, ctx);
    expect(ahead.position.z).toBeLessThan(-1);
    expect(ahead.tilt.pitch).toBeLessThan(0);

    const side = airborne(ctx);
    run(side, 1, { right: 1 }, ctx);
    expect(side.position.x).toBeGreaterThan(1);

    // Después de girar 90° a la derecha, adelante es +x.
    const turned = airborne(ctx);
    turned.yaw = -Math.PI / 2;
    run(turned, 1, { forward: 1 }, ctx);
    expect(turned.position.x).toBeGreaterThan(1);
    expect(Math.abs(turned.position.z)).toBeLessThan(0.1);
  });

  it('da el mismo resultado a 30 y a 144 fps', () => {
    const fly = (fps: number) => {
      const ctx = context('s');
      const model = airborne(ctx);
      const stepper = new FixedStepper();
      const input = { throttle: 0.3, yaw: 0.5, forward: 1, right: -0.4 };
      for (let i = 0; i < fps * 3; i++) stepper.advance(1 / fps, () => model.step(STEP, input, ctx));
      return { ...model.position, yaw: model.yaw };
    };
    expect(fly(30)).toEqual(fly(144));
  });
});

describe('ayudas y límites', () => {
  it('Peque no pasa de 8 m ni se sale de su zona', () => {
    const ctx = context('peque');
    const model = airborne(ctx);
    run(model, 60, { throttle: 1, forward: 1 }, ctx);
    expect(model.position.y).toBeLessThan(ASSIST_CEILING + 0.1);
    expect(-model.position.z).toBeLessThan(ASSIST_LIMIT + 0.2);
  });

  it('Peque frena antes de la pared', () => {
    const ctx = context('peque', [wall(-8)]);
    const model = airborne(ctx);
    run(model, 15, { forward: 1 }, ctx);
    expect(model.position.z).toBeLessThan(-6);
    expect(model.position.z).toBeGreaterThan(-7.9 + DRONE_RADIUS);
    expect(model.takeEvents()).toEqual([]);
  });

  it('en modo S no se sale del parque', () => {
    const ctx = context('s');
    const model = airborne(ctx);
    run(model, 20, { forward: 1 }, ctx);
    expect(-model.position.z).toBeLessThanOrEqual(PARK_LIMIT);
  });
});

describe('choques', () => {
  it('un golpe leve rebota', () => {
    const ctx = context('c', [wall(-2)]);
    const model = airborne(ctx);
    run(model, 3, { forward: 0.3 }, ctx);
    expect(model.phase).toBe('flying');
    expect(model.takeEvents()).toContain('bump');
  });

  it('un golpe fuerte tira el drone, que reaparece a los 2 segundos, las veces que sea', () => {
    const ctx = context('s', [wall(-25)]);
    const model = airborne(ctx);
    for (let crash = 0; crash < 20; crash++) {
      for (let i = 0; i < 10 / STEP && model.phase !== 'crashed'; i++) {
        model.step(STEP, { ...NEUTRAL, forward: 1 }, ctx);
        expect(model.position.z).toBeGreaterThan(-24.9);
      }
      // Cerca de la pared, quizás no alcance a tomar velocidad: se aleja y vuelve a intentar.
      if (model.phase !== 'crashed') {
        model.respawn();
        run(model, 2, { forward: -1 }, ctx);
        run(model, 3, {}, ctx);
        crash--;
        continue;
      }
      run(model, 1.9, {}, ctx);
      expect(model.phase).toBe('crashed');
      run(model, 0.2, {}, ctx);
      expect(model.phase).toBe('flying');
      expect(model.position.z).toBeGreaterThan(-24.9 + DRONE_RADIUS);
      model.takeEvents();
      run(model, 2, { forward: -1 }, ctx);
      run(model, 3, {}, ctx);
    }
  });

  it('respawn vuelve al instante y no cuenta como recorrido', () => {
    const ctx = context('s');
    const model = airborne(ctx);
    run(model, 1.2, { forward: 1 }, ctx);
    model.respawn();
    expect(model.previous).toEqual(model.position);
    expect(model.speed).toBe(0);
  });

  it('con las ayudas, un golpe fuerte solo rebota', () => {
    const ctx = context('s', [wall(-25)], true);
    const model = airborne(ctx);
    model.position.z = -24;
    model.velocity.z = -10;
    run(model, 1, {}, ctx);
    expect(model.phase).toBe('flying');
    expect(model.takeEvents()).toContain('bump');
  });
});
