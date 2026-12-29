import { describe, expect, it } from 'vitest';
import { EASY_COURSE, HARD_COURSE } from '../src/game/ringCourse';
import { surfaceOf, type Collider, type Vec3 } from '../src/sim/collisions';
import { DINOS, SPECIES, Dinosaur, dinoPose, dinoZones, type DinoKind } from '../src/sim/dinosaurs';
import { DinoHerd } from '../src/sim/herd';
import { FLIGHT_MODES } from '../src/sim/flightModes';
import {
  ASSIST_CEILING, ASSIST_LIMIT, DRONE_RADIUS, FlightModel, NEUTRAL, PARK_LIMIT, STEP, type FlightContext,
} from '../src/sim/flightModel';
import { PARK_COLLIDERS } from '../src/world/parkLayout';

const FAR: Vec3 = { x: 0, y: 500, z: 0 };
const find = (kind: DinoKind) => new Dinosaur(DINOS.find((spec) => spec.kind === kind)!);
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

/** Recorre 100 segundos, con el drone lejos. Alcanza para una vuelta completa de cada uno. */
function everyPose(herd: DinoHerd, check: () => void) {
  for (let time = 0; time < 100; time += 0.5) {
    herd.step(0.5, FAR);
    check();
  }
}

describe('cápsula', () => {
  it('mide la distancia al costado, a las puntas y por dentro', () => {
    const capsule: Collider = { type: 'capsule', a: { x: 0, y: 1, z: 0 }, b: { x: 0, y: 3, z: 0 }, radius: 0.5 };
    expect(surfaceOf(capsule, { x: 1.5, y: 2, z: 0 })).toMatchObject({ distance: 1, normal: { x: 1, y: 0, z: 0 } });
    expect(surfaceOf(capsule, { x: 0, y: 4.5, z: 0 }).distance).toBeCloseTo(1);
    expect(surfaceOf(capsule, { x: 0.2, y: 2, z: 0 }).distance).toBeCloseTo(-0.3);
  });
});

describe('ubicación', () => {
  it('hay de los tres tipos, y Peque puede acercarse a un T-rex y a cuellos largos', () => {
    const near = (kind: DinoKind) =>
      DINOS.filter((d) => {
        if (d.kind !== kind) return false;
        const spots = d.route ? dinoZones(d) : [d];
        return spots.some(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) < ASSIST_LIMIT - 2);
      });
    expect(near('trex').length).toBeGreaterThanOrEqual(1);
    expect(near('longneck').length).toBeGreaterThanOrEqual(2);
    expect(DINOS.filter((d) => d.kind === 'pterosaur').length).toBeGreaterThanOrEqual(2);
  });

  it('nunca invaden el camino de los aros, los aros ni la plataforma', () => {
    const herd = new DinoHerd(PARK_COLLIDERS);
    const points: Vec3[] = [{ x: 0, y: 0.3, z: 0 }];
    for (const course of [EASY_COURSE, HARD_COURSE]) {
      const path = [{ x: 0, y: 1.5, z: 0 }, ...course.map((ring) => ring.center)];
      path.slice(1).forEach((to, i) => {
        for (let t = 0; t <= 1; t += 0.05) points.push(lerp(path[i]!, to, t));
      });
    }
    const rings = [...EASY_COURSE, ...HARD_COURSE];
    let path = Infinity;
    let ringGap = Infinity;
    everyPose(herd, () => {
      for (const collider of herd.colliders) {
        for (const p of points) path = Math.min(path, surfaceOf(collider, p).distance);
        for (const ring of rings) {
          ringGap = Math.min(ringGap, surfaceOf(collider, ring.center).distance - ring.radius - ring.tube);
        }
      }
    });
    expect(path).toBeGreaterThan(DRONE_RADIUS + 1);
    expect(ringGap).toBeGreaterThan(0.5);
  });

  it('no atraviesan árboles, casas, cercas ni a otros dinosaurios, y no salen del parque', () => {
    const herd = new DinoHerd(PARK_COLLIDERS);
    let obstacle = Infinity;
    let neighbor = Infinity;
    let farthest = 0;
    let lowestFlyer = Infinity;
    let lowestWalker = Infinity;
    everyPose(herd, () => {
      herd.dinos.forEach((dino, index) => {
        for (const { a, b, radius } of dino.colliders) {
          for (const t of [0, 0.5, 1]) {
            const p = lerp(a, b, t);
            farthest = Math.max(farthest, Math.abs(p.x) + radius, Math.abs(p.z) + radius);
            if (dino.spec.altitude > 0) lowestFlyer = Math.min(lowestFlyer, p.y - radius);
            else lowestWalker = Math.min(lowestWalker, p.y - radius);
            for (const c of PARK_COLLIDERS) obstacle = Math.min(obstacle, surfaceOf(c, p).distance - radius);
            for (const other of herd.dinos.slice(index + 1)) {
              neighbor = Math.min(neighbor, other.distanceTo(p) - radius);
            }
          }
        }
      });
    });
    expect(obstacle).toBeGreaterThan(0.3);
    expect(neighbor).toBeGreaterThan(0.5);
    expect(farthest).toBeLessThan(PARK_LIMIT);
    expect(lowestFlyer).toBeGreaterThan(ASSIST_CEILING + DRONE_RADIUS + 1);
    expect(lowestWalker).toBeGreaterThan(-0.05);
  });
});

describe('movimiento', () => {
  it('los que caminan o vuelan avanzan hacia donde miran', () => {
    for (const spec of DINOS.filter((d) => d.walk > 0 || d.route)) {
      const from = dinoPose(spec, 10);
      const to = dinoPose(spec, 10.01);
      const distance = Math.hypot(to.x - from.x, to.z - from.z);
      const forward = -(to.x - from.x) * Math.sin(from.yaw) - (to.z - from.z) * Math.cos(from.yaw);
      // Va derecho hacia adelante, sin patinar de costado.
      expect(forward / distance).toBeGreaterThan(0.98);
      expect(distance / 0.01).toBeGreaterThan(spec.speed * 0.4);
      expect(distance / 0.01).toBeLessThan(spec.speed * 1.8);
    }
  });

  it.each(['trex', 'pterosaur'] as const)('%s: se detiene antes de tocar un drone quieto y después sigue', (kind) => {
    const dino = find(kind);
    // Un punto más adelante en su recorrido, a la altura del cuerpo.
    const ahead = dinoPose(dino.spec, 8 / dino.spec.speed);
    for (const height of kind === 'trex' ? [DRONE_RADIUS, 2.8, 4] : [0]) {
      dino.reset();
      const drone = { x: ahead.x, y: ahead.y + height, z: ahead.z };
      let closest = Infinity;
      for (let i = 0; i < 40 / STEP; i++) {
        dino.step(STEP, drone);
        closest = Math.min(closest, dino.distanceTo(drone));
      }
      expect(closest).toBeGreaterThan(DRONE_RADIUS + 0.5);
      const stopped = dino.clock;
      dino.step(STEP, drone);
      expect(dino.clock).toBe(stopped);

      for (let i = 0; i < 2 / STEP; i++) dino.step(STEP, FAR);
      expect(dino.clock).toBeGreaterThan(stopped + 1.5);
    }
  });

  it('la manada de raptors se detiene junta, sin tocarse, y después sigue', () => {
    const herd = new DinoHerd(PARK_COLLIDERS);
    const raptors = herd.dinos.filter((dino) => DINOS.includes(dino.spec) && dino.spec.pack);
    expect(raptors.length).toBeGreaterThanOrEqual(9);
    for (const visited of raptors) {
      const pack = raptors.filter((dino) => dino.spec.pack === visited.spec.pack);
      herd.reset();
      const { x, y, z } = dinoPose(visited.spec, 4);
      const drone = { x, y: y + 1, z };
      let gap = Infinity;
      for (let i = 0; i < 12 / STEP; i++) {
        herd.step(STEP, drone);
        if (i % 12) continue;
        pack.forEach((dino, index) => {
          for (const { a, b, radius } of dino.colliders) {
            for (const other of pack.slice(index + 1)) {
              gap = Math.min(gap, other.distanceTo(a) - radius, other.distanceTo(b) - radius);
            }
          }
        });
      }
      expect(gap).toBeGreaterThan(0.5);
      const stopped = pack[0]!.clock;
      herd.step(STEP, drone);
      for (const dino of pack) expect(dino.clock).toBe(stopped);

      for (let i = 0; i < 2 / STEP; i++) herd.step(STEP, FAR);
      for (const dino of pack) expect(dino.clock).toBeGreaterThan(stopped + 1.5);
    }
  });

  it('los recorridos son largos: tardan más de 40 segundos en repetirse', () => {
    for (const spec of DINOS.filter((d) => d.route)) {
      expect(spec.route!.length / spec.speed).toBeGreaterThan(40);
    }
  });

  it('el espinosaurio es más chico que un cuello largo y más rápido que un T-rex', () => {
    const length = (kind: DinoKind) => {
      const places = SPECIES[kind].sections.flatMap(({ nodes }) => nodes.map(([, z]) => z));
      return Math.max(...places) - Math.min(...places);
    };
    const speeds = (kind: DinoKind) => DINOS.filter((d) => d.kind === kind).map((d) => d.speed);
    expect(length('spinosaurus')).toBeLessThan(length('longneck') * 0.8);
    expect(Math.min(...speeds('spinosaurus'))).toBeGreaterThan(Math.max(...speeds('trex')));
  });

  it('el T-rex ruge una vez por visita', () => {
    const dino = find('trex');
    const near = () => {
      const { a } = dino.colliders[0]!;
      return { x: a.x, y: a.y + 5, z: a.z };
    };
    const count = (seconds: number, drone: () => Vec3) => {
      let roars = 0;
      for (let i = 0; i < seconds / STEP; i++) if (dino.step(STEP, drone())) roars++;
      return roars;
    };
    expect(count(20, near)).toBe(1);
    expect(count(1, () => FAR)).toBe(0);
    expect(count(5, near)).toBe(1);
  });

  it('reset vuelve todo al inicio', () => {
    const herd = new DinoHerd(PARK_COLLIDERS);
    const before = structuredClone(herd.colliders);
    herd.step(5, FAR);
    expect(herd.colliders).not.toEqual(before);
    herd.reset();
    expect(herd.colliders).toEqual(before);
  });
});

describe('drone y dinosaurios', () => {
  const fly = (mode: 'peque' | 's', start: Vec3, forward: number, seconds: number, land = false) => {
    const herd = new DinoHerd(PARK_COLLIDERS);
    const context: FlightContext = {
      mode: FLIGHT_MODES[mode],
      assist: mode === 'peque',
      colliders: herd.colliders,
    };
    const model = new FlightModel();
    model.toggleFlight();
    for (let i = 0; i < 4 / STEP; i++) model.step(STEP, NEUTRAL, context);
    model.takeEvents();
    model.position = { ...start };
    if (land) model.toggleFlight();
    const events = [];
    let closest = Infinity;
    for (let i = 0; i < seconds / STEP; i++) {
      herd.step(STEP, model.position);
      model.step(STEP, { ...NEUTRAL, forward }, context);
      events.push(...model.takeEvents());
      for (const collider of herd.colliders) {
        closest = Math.min(closest, surfaceOf(collider, model.position).distance);
      }
    }
    return { model, events, closest };
  };

  it('Peque frena antes de tocar al cuello largo', () => {
    const { events, closest } = fly('peque', { x: 10, y: 2.6, z: 0 }, 1, 12);
    expect(events).toEqual([]);
    expect(closest).toBeGreaterThan(DRONE_RADIUS);
    expect(closest).toBeLessThan(1);
  });

  it('en S, un choque fuerte lo tira sin atravesar al dinosaurio, y después reaparece', () => {
    const { events, closest } = fly('s', { x: 10, y: 2.6, z: 14 }, 1, 6);
    expect(events.slice(0, 2)).toEqual(['crash', 'respawn']);
    expect(closest).toBeGreaterThan(DRONE_RADIUS - 0.05);
  });

  it('no aterriza sobre un dinosaurio: se queda volando', () => {
    const { model, events } = fly('s', { x: 10, y: 6, z: -9 }, 0, 12, true);
    expect(model.phase).toBe('flying');
    expect(events).not.toContain('landed');
    expect(model.position.y).toBeGreaterThan(3);
  });
});
