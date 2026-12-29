import { describe, expect, it } from 'vitest';
import { RingRun, courseFor } from '../src/game/ringCourse';
import type { Collider } from '../src/sim/collisions';
import { DinoHerd } from '../src/sim/dinosaurs';
import { FLIGHT_MODES, type ModeId } from '../src/sim/flightModes';
import {
  ASSIST_CEILING, ASSIST_LIMIT, DRONE_RADIUS, NEUTRAL, PARK_LIMIT, STEP, type FlightInput,
} from '../src/sim/flightModel';
import { PLANE_LIMITS, PlaneModel } from '../src/sim/planeModel';
import { PARK_COLLIDERS } from '../src/world/parkLayout';

const MODES = Object.keys(FLIGHT_MODES) as ModeId[];

function pilot(id: ModeId, colliders: readonly Collider[] = []) {
  const plane = new PlaneModel();
  plane.reset();
  const context = { mode: FLIGHT_MODES[id], assist: id === 'peque', colliders };
  const events: string[] = [];
  const fly = (seconds: number, input: Partial<FlightInput> = {}, each: () => void = () => undefined) => {
    for (let i = 0; i < seconds / STEP; i++) {
      plane.step(STEP, { ...NEUTRAL, ...input }, context);
      events.push(...plane.takeEvents());
      each();
    }
  };
  return { plane, fly, events };
}

describe('avión en el suelo', () => {
  it.each(MODES)('%s: sin velocidad suficiente anda como un carrito, aunque se pida subir', (id) => {
    const { plane, fly } = pilot(id);
    const slow = (PLANE_LIMITS[id].lift / PLANE_LIMITS[id].top) * 0.8;
    fly(6, { throttle: slow, forward: -1, yaw: 0.5 }, () => expect(plane.height).toBe(0));
    expect(plane.phase).toBe('landed');
    expect(plane.speed).toBeGreaterThan(1);
    expect(plane.yaw).toBeLessThan(-0.5);
  });

  it('se detiene solo, frena y da marcha atrás', () => {
    const { plane, fly } = pilot('n');
    fly(3, { throttle: 0.3 });
    const start = plane.forwardSpeed;
    fly(1);
    expect(plane.forwardSpeed).toBeLessThan(start);
    fly(5, { throttle: -1 });
    expect(plane.forwardSpeed).toBeCloseTo(-1.5, 1);
    expect(plane.phase).toBe('landed');
  });

  it('quieto no gira', () => {
    const { plane, fly } = pilot('n');
    fly(2, { yaw: 1 });
    expect(plane.yaw).toBe(0);
  });

  it('contra una pared se frena y puede salir marcha atrás', () => {
    const wall: Collider = { type: 'box', min: { x: -5, y: 0, z: -6 }, max: { x: 5, y: 3, z: -5 } };
    const { plane, fly } = pilot('peque', [wall]);
    fly(6, { throttle: 0.4 });
    expect(plane.position.z).toBeGreaterThan(-5 + DRONE_RADIUS - 0.01);
    const stuck = plane.position.z;
    fly(2, { throttle: -1 });
    expect(plane.position.z).toBeGreaterThan(stuck + 1);
  });
});

describe('avión en el aire', () => {
  it.each(MODES)('%s: despega con velocidad, sigue volando sin tocar nada y aterriza solo', (id) => {
    const { plane, fly, events } = pilot(id);
    fly(3, { throttle: 1, forward: -0.6 });
    expect(plane.phase).toBe('flying');
    fly(3);
    expect(plane.phase).toBe('flying');
    expect(plane.forwardSpeed).toBeGreaterThan(PLANE_LIMITS[id].lift);
    plane.toggleFlight();
    fly(20);
    expect(plane.phase).toBe('landed');
    expect(plane.speed).toBeLessThan(0.1);
    expect(events).toEqual(['takeoff', 'landed']);
  });

  it('muy lento pierde altura', () => {
    const { plane, fly } = pilot('n');
    fly(3, { throttle: 1, forward: -1 });
    const { height } = plane;
    fly(6, { throttle: -1 });
    expect(plane.height).toBeLessThan(height - 1);
  });

  it('el stick derecho dobla a la derecha', () => {
    const { plane, fly } = pilot('n');
    fly(3, { throttle: 1, forward: -0.5 });
    const { yaw } = plane;
    fly(0.8, { right: 1 });
    expect(plane.yaw).toBeLessThan(yaw - 0.4);
    expect(plane.tilt.roll).toBeLessThan(-0.4);
  });

  it.each(MODES)('%s: da la vuelta antes del borde, hacia cualquier lado', (id) => {
    for (const yaw of [0, 0.4, 0.8, 1.2, 2, 2.4, 3.14, -0.79, -1.6]) {
      const { plane, fly } = pilot(id);
      plane.yaw = yaw;
      plane.toggleFlight();
      const limit = id === 'peque' ? ASSIST_LIMIT : PARK_LIMIT;
      fly(40, {}, () => {
        expect(Math.max(Math.abs(plane.position.x), Math.abs(plane.position.z))).toBeLessThan(limit);
      });
      expect(plane.phase).toBe('flying');
    }
  });

  it('en Peque respeta el techo y nunca se rompe, aunque se maneje sin cuidado', () => {
    const herd = new DinoHerd();
    const { plane, fly, events } = pilot('peque', [...PARK_COLLIDERS, ...herd.colliders]);
    let n = 7;
    const random = () => ((n = (n * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let i = 0; i < 60; i++) {
      fly(1, { throttle: Math.max(0.2, random()), right: random(), forward: random() }, () => {
        herd.step(STEP, plane.position);
        expect(plane.position.y).toBeLessThan(ASSIST_CEILING + 0.5);
        expect(plane.position.y).toBeGreaterThanOrEqual(DRONE_RADIUS - 1e-6);
      });
    }
    expect(events).not.toContain('crash');
  });

  it('fuera de Peque, un choque fuerte lo tira y después reaparece volando', () => {
    const wall: Collider = { type: 'box', min: { x: -20, y: 0, z: -41 }, max: { x: 20, y: 30, z: -40 } };
    const { plane, fly, events } = pilot('n', [wall]);
    fly(1.5, { throttle: 1, forward: -0.6 });
    for (let i = 0; i < 20 && !events.includes('respawn'); i++) fly(0.5);
    expect(events).toEqual(['takeoff', 'crash', 'respawn']);
    expect(plane.phase).toBe('flying');
    expect(plane.position.z).toBeGreaterThan(-30);
  });

  it('la pausa no le quita la velocidad', () => {
    const { plane, fly } = pilot('n');
    fly(3, { throttle: 1, forward: -0.5 });
    const speed = plane.forwardSpeed;
    plane.stop();
    expect(plane.forwardSpeed).toBe(speed);
  });
});

/** Un piloto automático simple: si él puede, el circuito se puede hacer. */
it.each(['peque', 'c', 'n'] as const)('%s: el avión puede completar el circuito', (id) => {
  const rings = courseFor(id);
  const run = new RingRun(rings);
  const { plane } = pilot(id);
  const context = { mode: FLIGHT_MODES[id], assist: id === 'peque', colliders: [...PARK_COLLIDERS, ...rings] };
  const limit = (value: number) => Math.max(-1, Math.min(1, value));
  plane.toggleFlight();
  for (let time = 0; time < 90 && !run.finished; time += STEP) {
    const { center } = rings[run.next]!;
    const { x, y, z } = plane.position;
    const turn = Math.atan2(x - center.x, z - center.z) - plane.yaw;
    const error = Math.atan2(Math.sin(turn), Math.cos(turn));
    const distance = Math.hypot(center.x - x, center.z - z);
    plane.step(STEP, {
      yaw: 0,
      right: limit(-error * 2),
      forward: limit(-Math.atan2(center.y - y, Math.max(distance, 2)) / 0.5),
      throttle: distance < 8 && Math.abs(error) > 0.6 ? -1 : 0,
    }, context);
    run.advance(plane.previous, plane.position);
  }
  expect(run.finished).toBe(true);
});
