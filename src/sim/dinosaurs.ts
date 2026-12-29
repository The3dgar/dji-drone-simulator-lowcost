import { surfaceOf, type Collider, type Vec3 } from './collisions';

/** Movimiento y choques de los dinosaurios. No depende de los gráficos. */

export type DinoKind = 'trex' | 'longneck' | 'pterosaur' | 'raptor';
export type SectionName = 'body' | 'neck' | 'tail';

/** Punto de la columna: altura, posición (negativa hacia adelante) y grosor. */
export type SpineNode = readonly [y: number, z: number, radius: number];

/** Parte del cuerpo que gira de lado a lado desde su primer punto. */
export interface Section {
  name: SectionName;
  nodes: readonly SpineNode[];
  /** Giro máximo en radianes y velocidad del vaivén en rad/s. */
  sway: number;
  swaySpeed: number;
}

/** Pata o ala: se repite a cada lado del cuerpo. */
export interface Limb {
  from: Vec3;
  to: Vec3;
  radius: number;
}

export interface Species {
  sections: readonly Section[];
  limbs: readonly Limb[];
}

/** Medidas en metros, mirando hacia -z. Los gráficos y los choques usan las mismas. */
export const SPECIES: Record<DinoKind, Species> = {
  trex: {
    sections: [
      {
        name: 'body', sway: 0, swaySpeed: 0,
        nodes: [[2.7, 0.9, 0.75], [2.75, 0.2, 0.95], [2.8, -0.8, 1], [3.1, -1.7, 0.8]],
      },
      {
        name: 'neck', sway: 0.14, swaySpeed: 0.8,
        nodes: [
          [3.1, -1.6, 0.75], [3.7, -2.3, 0.58], [4.15, -2.9, 0.66], [4.12, -3.7, 0.52], [4.02, -4.3, 0.36],
        ],
      },
      {
        name: 'tail', sway: 0.18, swaySpeed: 1.1,
        nodes: [[2.7, 0.7, 0.8], [2.75, 1.8, 0.6], [2.9, 3, 0.4], [3.1, 4.2, 0.2], [3.2, 5, 0.07]],
      },
    ],
    limbs: [{ from: { x: 0.8, y: 2.3, z: 0 }, to: { x: 0.8, y: 0.4, z: 0 }, radius: 0.4 }],
  },
  longneck: {
    sections: [
      {
        name: 'body', sway: 0, swaySpeed: 0,
        nodes: [[2.3, 1.75, 0.65], [2.5, 0.6, 1.25], [2.6, -0.6, 1.25], [2.8, -1.5, 0.95]],
      },
      {
        name: 'neck', sway: 0.35, swaySpeed: 0.45,
        nodes: [
          [2.8, -1.2, 0.9], [3.6, -2.2, 0.6], [4.8, -2.9, 0.42], [6, -3.4, 0.34],
          [6.9, -3.8, 0.34], [7.1, -4.2, 0.42], [6.95, -4.85, 0.3],
        ],
      },
      {
        name: 'tail', sway: 0.25, swaySpeed: 0.7,
        nodes: [[2.3, 1.3, 0.85], [2.1, 2.6, 0.55], [1.7, 3.9, 0.33], [1.4, 5, 0.18], [1.3, 6, 0.06]],
      },
    ],
    limbs: [
      { from: { x: 0.75, y: 2.2, z: 1.05 }, to: { x: 0.75, y: 0.38, z: 1.05 }, radius: 0.38 },
      { from: { x: 0.75, y: 2.2, z: -1.1 }, to: { x: 0.75, y: 0.38, z: -1.1 }, radius: 0.38 },
    ],
  },
  pterosaur: {
    sections: [
      {
        name: 'body', sway: 0, swaySpeed: 0,
        nodes: [[0, 0.7, 0.14], [0, 0.2, 0.3], [0.05, -0.4, 0.32], [0.15, -0.8, 0.2]],
      },
      {
        name: 'neck', sway: 0.15, swaySpeed: 0.9,
        nodes: [[0.1, -0.7, 0.22], [0.3, -1.15, 0.17], [0.42, -1.5, 0.24], [0.36, -2, 0.13], [0.3, -2.7, 0.04]],
      },
    ],
    limbs: [{ from: { x: 0.2, y: 0, z: -0.2 }, to: { x: 2.1, y: 0, z: -0.2 }, radius: 0.2 }],
  },
  raptor: {
    sections: [
      {
        name: 'body', sway: 0, swaySpeed: 0,
        nodes: [[0.95, 0.35, 0.22], [0.97, 0.05, 0.28], [1, -0.3, 0.27], [1.08, -0.55, 0.2]],
      },
      {
        name: 'neck', sway: 0.16, swaySpeed: 1.3,
        nodes: [[1.08, -0.5, 0.19], [1.32, -0.68, 0.13], [1.5, -0.82, 0.17], [1.47, -1.04, 0.12], [1.43, -1.25, 0.07]],
      },
      {
        name: 'tail', sway: 0.2, swaySpeed: 1.7,
        nodes: [[0.95, 0.3, 0.21], [0.98, 0.65, 0.13], [1.04, 1.1, 0.08], [1.1, 1.6, 0.03]],
      },
    ],
    limbs: [{ from: { x: 0.2, y: 0.85, z: 0 }, to: { x: 0.2, y: 0.12, z: 0 }, radius: 0.12 }],
  },
};

export interface DinoSpec {
  kind: DinoKind;
  scale: number;
  /** Centro del recorrido, o lugar donde está parado si `walk` es 0. */
  x: number;
  z: number;
  altitude: number;
  /** Radio del recorrido circular en metros y velocidad en m/s. */
  walk: number;
  speed: number;
  /** Ángulo inicial del recorrido. Si está parado, es hacia dónde mira. */
  start: number;
  /** Los de la misma manada se detienen y siguen todos juntos. */
  pack?: string;
}

/** Lejos de los caminos de los aros. Los árboles también dejan libres estas zonas. */
export const DINOS: readonly DinoSpec[] = [
  { kind: 'trex', scale: 1, x: -3, z: -31, altitude: 0, walk: 4.5, speed: 0.9, start: Math.PI / 2 },
  { kind: 'trex', scale: 1.15, x: 47, z: 38, altitude: 0, walk: 4.5, speed: 1, start: 0 },
  { kind: 'longneck', scale: 1, x: 10, z: -9, altitude: 0, walk: 0, speed: 0, start: Math.PI / 4 },
  { kind: 'longneck', scale: 0.8, x: 0, z: 22, altitude: 0, walk: 0, speed: 0, start: Math.PI / 2 },
  { kind: 'longneck', scale: 1.35, x: 46, z: -14, altitude: 0, walk: 0, speed: 0, start: Math.PI },
  { kind: 'pterosaur', scale: 1, x: 0, z: -22, altitude: 11, walk: 15, speed: 3.5, start: -2 },
  { kind: 'pterosaur', scale: 1.2, x: 4, z: -14, altitude: 14, walk: 22, speed: 4, start: 1 },
  { kind: 'pterosaur', scale: 0.8, x: -18, z: 12, altitude: 11, walk: 14, speed: 3, start: 3 },
  ...[0, 1, 2].map((i): DinoSpec => ({
    kind: 'raptor', scale: 1, x: -26, z: 4, altitude: 0,
    walk: 4, speed: 1.6, start: (i / 3) * Math.PI * 2, pack: 'raptors',
  })),
];

/** Distancia (m) al drone a partir de la cual el dinosaurio se detiene. */
export const PERSONAL_SPACE = 2.5;
const PACE_TIME = 0.4;
const ROAR_DISTANCE = 7;
const ROAR_REARM_DISTANCE = 11;
export const ROAR_SECONDS = 1.4;

type Capsule = Extract<Collider, { type: 'capsule' }>;

/** Qué tan lejos de su centro llega un dinosaurio en todo su recorrido. */
export function dinoReach({ kind, scale, walk }: DinoSpec): number {
  const { sections, limbs } = SPECIES[kind];
  const body = sections.flatMap(({ nodes }) => nodes.map(([, z, radius]) => Math.abs(z) + radius));
  const sides = limbs.map(({ to, radius }) => Math.hypot(to.x, to.z) + radius);
  return Math.hypot(walk, Math.max(...body, ...sides) * scale);
}

/** Posición y giro en un momento dado. Con el mismo reloj, siempre da lo mismo. */
export function dinoPose(spec: DinoSpec, clock: number): Vec3 & { yaw: number } {
  const { x, z, altitude: y, walk, speed, start } = spec;
  if (walk === 0) return { x, y, z, yaw: start };
  const angle = start + (clock * speed) / walk;
  return { x: x + Math.cos(angle) * walk, y, z: z + Math.sin(angle) * walk, yaw: Math.PI - angle };
}

/** El desfase según `start` evita que todos se muevan a la vez. */
export const swayAngle = ({ sway, swaySpeed }: Section, { start }: DinoSpec, clock: number) =>
  sway * Math.sin(clock * swaySpeed + start);

export class Dinosaur {
  readonly colliders: Capsule[] = [];
  /** Tiempo propio: se frena cuando el drone está cerca, y con él todo lo que puede chocar. */
  clock = 0;
  previousClock = 0;
  /** Segundos que le quedan al rugido. */
  roarTime = 0;

  private pace = 1;
  private canRoar = true;

  constructor(readonly spec: DinoSpec) {
    const { sections, limbs } = SPECIES[spec.kind];
    const origin = () => ({ x: 0, y: 0, z: 0 });
    const add = (radius: number) =>
      this.colliders.push({ type: 'capsule', a: origin(), b: origin(), radius: radius * spec.scale });
    for (const { nodes } of sections) {
      for (let i = 1; i < nodes.length; i++) add((nodes[i - 1]![2] + nodes[i]![2]) / 2);
    }
    for (const { radius } of limbs) {
      add(radius);
      add(radius);
    }
    this.placeColliders();
  }

  reset(): void {
    this.clock = this.previousClock = 0;
    this.roarTime = 0;
    this.pace = 1;
    this.canRoar = true;
    this.placeColliders();
  }

  distanceTo(point: Vec3): number {
    return Math.min(...this.colliders.map((collider) => surfaceOf(collider, point).distance));
  }

  /**
   * Devuelve true si empieza a rugir. `distance` es la distancia al drone:
   * en una manada, la del que está más cerca.
   */
  step(dt: number, drone: Vec3, distance = this.distanceTo(drone)): boolean {
    const change = dt / PACE_TIME;
    this.pace =
      distance < PERSONAL_SPACE ? Math.max(0, this.pace - change) : Math.min(1, this.pace + change);
    this.previousClock = this.clock;
    this.clock += dt * this.pace;
    if (this.pace > 0) this.placeColliders();

    this.roarTime = Math.max(0, this.roarTime - dt);
    if (this.spec.kind !== 'trex') return false;
    // Ruge una vez por visita: para que vuelva a rugir, hay que alejarse.
    if (distance > ROAR_REARM_DISTANCE) this.canRoar = true;
    if (!this.canRoar || distance > ROAR_DISTANCE) return false;
    this.canRoar = false;
    this.roarTime = ROAR_SECONDS;
    return true;
  }

  private placeColliders(): void {
    const { spec, clock, colliders } = this;
    const { sections, limbs } = SPECIES[spec.kind];
    const pose = dinoPose(spec, clock);
    const sin = Math.sin(pose.yaw);
    const cos = Math.cos(pose.yaw);
    let next = 0;

    const place = (target: Vec3, x: number, y: number, z: number) => {
      target.x = pose.x + (x * cos + z * sin) * spec.scale;
      target.y = pose.y + y * spec.scale;
      target.z = pose.z + (z * cos - x * sin) * spec.scale;
    };

    for (const section of sections) {
      const pivot = section.nodes[0]![1];
      const angle = swayAngle(section, spec, clock);
      const placeNode = (target: Vec3, [y, z]: SpineNode) =>
        place(target, (z - pivot) * Math.sin(angle), y, pivot + (z - pivot) * Math.cos(angle));
      for (let i = 1; i < section.nodes.length; i++) {
        const capsule = colliders[next++]!;
        placeNode(capsule.a, section.nodes[i - 1]!);
        placeNode(capsule.b, section.nodes[i]!);
      }
    }
    for (const { from, to } of limbs) {
      for (const side of [-1, 1]) {
        const capsule = colliders[next++]!;
        place(capsule.a, from.x * side, from.y, from.z);
        place(capsule.b, to.x * side, to.y, to.z);
      }
    }
  }
}

export class DinoHerd {
  readonly dinos = DINOS.map((spec) => new Dinosaur(spec));
  /** Los objetos son siempre los mismos: en cada paso solo cambia su posición. */
  readonly colliders: readonly Collider[] = this.dinos.flatMap((dino) => dino.colliders);

  reset(): void {
    for (const dino of this.dinos) dino.reset();
  }

  /** Devuelve true si algún T-rex empieza a rugir. */
  step(dt: number, drone: Vec3): boolean {
    // Comparten recorrido: si uno se detuviera solo, el de atrás lo atravesaría.
    const nearest = new Map<string, number>();
    const distances = this.dinos.map((dino) => {
      const distance = dino.distanceTo(drone);
      const { pack } = dino.spec;
      if (pack) nearest.set(pack, Math.min(distance, nearest.get(pack) ?? Infinity));
      return distance;
    });
    let roar = false;
    this.dinos.forEach((dino, i) => {
      const { pack } = dino.spec;
      if (dino.step(dt, drone, pack ? nearest.get(pack) : distances[i])) roar = true;
    });
    return roar;
  }
}
