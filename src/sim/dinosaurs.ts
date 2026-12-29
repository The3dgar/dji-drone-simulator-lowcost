import { FLAT, surfaceOf, type Collider, type Ground, type Vec3 } from './collisions';

/** Movimiento y choques de los dinosaurios. No depende de los gráficos. */

export type DinoKind = 'trex' | 'longneck' | 'pterosaur' | 'raptor' | 'ornithocheirus' | 'spinosaurus' | 'giganotosaurus';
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
  /** El más grande de los que comen carne: cabeza larga y lomo con cresta. */
  giganotosaurus: {
    sections: [
      {
        name: 'body', sway: 0, swaySpeed: 0,
        nodes: [[3, 1.1, 0.72], [3.05, 0.3, 0.95], [3.1, -0.9, 1], [3.4, -1.9, 0.8]],
      },
      {
        name: 'neck', sway: 0.13, swaySpeed: 0.7,
        nodes: [
          [3.4, -1.8, 0.76], [3.95, -2.6, 0.58], [4.4, -3.2, 0.68], [4.36, -4.1, 0.55], [4.24, -5, 0.36],
        ],
      },
      {
        name: 'tail', sway: 0.17, swaySpeed: 0.9,
        nodes: [[3, 0.9, 0.78], [3.05, 2.1, 0.58], [3.2, 3.4, 0.38], [3.4, 4.7, 0.2], [3.5, 5.7, 0.07]],
      },
    ],
    limbs: [{ from: { x: 0.85, y: 2.6, z: 0 }, to: { x: 0.85, y: 0.45, z: 0 }, radius: 0.44 }],
  },
  /** Más chico que un cuello largo, con hocico de cocodrilo y una vela en el lomo. */
  spinosaurus: {
    sections: [
      {
        name: 'body', sway: 0, swaySpeed: 0,
        nodes: [[1.7, 0.8, 0.5], [1.8, 0.1, 0.66], [1.85, -0.7, 0.66], [2, -1.4, 0.48]],
      },
      {
        name: 'neck', sway: 0.16, swaySpeed: 1,
        nodes: [[2, -1.3, 0.46], [2.35, -1.9, 0.36], [2.6, -2.4, 0.4], [2.5, -3.1, 0.24], [2.42, -3.9, 0.14]],
      },
      {
        name: 'tail', sway: 0.2, swaySpeed: 1.3,
        nodes: [[1.7, 0.7, 0.5], [1.65, 1.7, 0.37], [1.7, 2.8, 0.22], [1.8, 4, 0.07]],
      },
    ],
    limbs: [
      { from: { x: 0.5, y: 1.5, z: 0 }, to: { x: 0.5, y: 0.27, z: 0 }, radius: 0.26 },
      // La vela.
      { from: { x: 0.02, y: 2.75, z: 0.45 }, to: { x: 0.02, y: 2.95, z: -0.85 }, radius: 0.4 },
    ],
  },
  /** Gigante: 13 m de punta a punta de las alas. */
  ornithocheirus: {
    sections: [
      {
        name: 'body', sway: 0, swaySpeed: 0,
        nodes: [[0, 1.5, 0.22], [0, 0.6, 0.55], [0.1, -0.7, 0.62], [0.3, -1.5, 0.4]],
      },
      {
        name: 'neck', sway: 0.12, swaySpeed: 0.6,
        nodes: [[0.25, -1.3, 0.42], [0.6, -2.1, 0.32], [0.85, -2.8, 0.45], [0.75, -3.7, 0.27], [0.6, -5.2, 0.12]],
      },
    ],
    limbs: [{ from: { x: 0.4, y: 0, z: -0.45 }, to: { x: 5.8, y: 0, z: -0.45 }, radius: 0.35 }],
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

/** Recorrido largo y cerrado: una curva suave que pasa por todos los puntos. */
export class Route {
  readonly length: number;
  private readonly points: { x: number; z: number }[] = [];
  private readonly step: number;

  constructor(corners: readonly (readonly [x: number, z: number])[]) {
    const fine: { x: number; z: number; at: number }[] = [];
    const count = corners.length;
    let length = 0;
    for (let i = 0; i < count; i++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map((k) => corners[(i + k + count) % count]!) as [
        readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number],
      ];
      for (let n = 0; n < 40; n++) {
        const t = n / 40;
        const curve = (k: 0 | 1) =>
          0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
            (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
        const point = { x: curve(0), z: curve(1), at: 0 };
        const last = fine[fine.length - 1];
        if (last) length += Math.hypot(point.x - last.x, point.z - last.z);
        point.at = length;
        fine.push(point);
      }
    }
    const [first, last] = [fine[0]!, fine[fine.length - 1]!];
    this.length = length + Math.hypot(first.x - last.x, first.z - last.z);

    // Puntos a la misma distancia, para que la velocidad no dependa de la curva.
    const total = Math.round(this.length * 2);
    this.step = this.length / total;
    fine.push({ ...first, at: this.length });
    let next = 1;
    for (let i = 0; i < total; i++) {
      const at = i * this.step;
      while (fine[next]!.at < at) next++;
      const [from, to] = [fine[next - 1]!, fine[next]!];
      const t = (at - from.at) / Math.max(1e-9, to.at - from.at);
      this.points.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t });
    }
  }

  /** Punto a cierta distancia del inicio. Da la vuelta al llegar al final. */
  at(distance: number): { x: number; z: number } {
    const total = this.points.length;
    const place = (((distance / this.step) % total) + total) % total;
    const index = Math.floor(place);
    const from = this.points[index % total]!;
    const to = this.points[(index + 1) % total]!;
    const t = place - index;
    return { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
  }
}

export interface DinoSpec {
  kind: DinoKind;
  scale: number;
  /** Centro del recorrido, o lugar donde está parado si `walk` es 0. */
  x: number;
  z: number;
  altitude: number;
  /** Radio del recorrido circular en metros. No se usa si hay `route`. */
  walk: number;
  /** Velocidad media en m/s. */
  speed: number;
  /** Ángulo inicial del círculo. Si está parado, es hacia dónde mira. En una ruta, solo desfasa el vaivén. */
  start: number;
  /** Recorrido cerrado. Los que lo comparten van separados por `behind` (m) y `lane` (m al costado). */
  route?: Route;
  behind?: number;
  lane?: number;
  /** Los de la misma manada se detienen y siguen todos juntos. */
  pack?: string;
}

/** Por el oeste del parque, alrededor de la casa de ladrillo y junto a la cerca. */
const WEST_ROUTE = new Route([
  [-27, 4], [-32, -8], [-33, -22], [-39, -37], [-50, -42], [-54, -24], [-53, -2],
  [-54, 18], [-46, 33], [-34, 30], [-26, 21], [-21, 13],
]);
/** Por el sur, entre los árboles y por detrás del cuello largo rosa. */
const SOUTH_ROUTE = new Route([
  [-8, 28], [2, 28.5], [13, 28], [24, 32], [28, 42], [18, 51], [0, 54], [-15, 51], [-20, 43], [-16, 34],
]);
/** Por el norte, alrededor de la casa de madera. */
const NORTH_ROUTE = new Route([
  [-5, -33], [5, -28], [17, -27], [31, -29], [40, -37], [36, -49], [21, -51], [5, -50], [-9, -47], [-14, -39],
]);
/** Del claro del noroeste hasta cerca de la casa de ladrillo, por debajo de los aros altos. */
const NORTHWEST_ROUTE = new Route([
  [-38, -52], [-29, -54.5], [-21, -51], [-21, -42], [-19, -32], [-15, -21], [-18, -16],
  [-24, -19], [-25.5, -28], [-28, -38], [-34, -44.5],
]);
const EAST_ROUTE = new Route([[40, 27], [51, 24], [55, 38], [51, 52], [39, 53], [37, 40]]);

const onRoute = (kind: DinoKind, route: Route, spec: Partial<DinoSpec> & { speed: number }): DinoSpec => ({
  kind, route, scale: 1, ...route.at(0), altitude: 0, walk: 0, start: 0, ...spec,
});

/** Manada de a dos, con lugar para que ninguno pise la cola del otro. */
export const pack = (name: string, route: Route, count: number, speed: number): DinoSpec[] =>
  Array.from({ length: count }, (_, i) =>
    onRoute('raptor', route, {
      speed, pack: name, start: i * 1.7, scale: 0.92 + ((i * 3) % 5) * 0.05,
      behind: Math.floor(i / 2) * 5 + (i % 2) * 1.6, lane: i % 2 ? 1.3 : -1.3,
    }),
  );

/** Lejos de los caminos de los aros. Los árboles también dejan libres estas zonas. */
export const DINOS: readonly DinoSpec[] = [
  onRoute('trex', NORTH_ROUTE, { speed: 1.8 }),
  onRoute('trex', EAST_ROUTE, { speed: 1.9, scale: 1.15, start: 2 }),
  onRoute('spinosaurus', NORTHWEST_ROUTE, { speed: 2.4, start: 1 }),
  { kind: 'longneck', scale: 1, x: 10, z: -9, altitude: 0, walk: 0, speed: 0, start: Math.PI / 4 },
  { kind: 'longneck', scale: 0.8, x: 0, z: 22, altitude: 0, walk: 0, speed: 0, start: Math.PI / 2 },
  { kind: 'longneck', scale: 1.35, x: 46, z: -14, altitude: 0, walk: 0, speed: 0, start: Math.PI },
  { kind: 'pterosaur', scale: 1, x: 0, z: -22, altitude: 11, walk: 15, speed: 3.5, start: -2 },
  { kind: 'pterosaur', scale: 1.2, x: 4, z: -14, altitude: 14, walk: 22, speed: 4, start: 1 },
  { kind: 'pterosaur', scale: 0.8, x: -18, z: 12, altitude: 11, walk: 14, speed: 3, start: 3 },
  ...pack('oeste', WEST_ROUTE, 6, 2.6),
  ...pack('sur', SOUTH_ROUTE, 5, 2.3),
];

/** Distancia (m) al drone a partir de la cual el dinosaurio se detiene. */
export const PERSONAL_SPACE = 2.5;
const PACE_TIME = 0.4;
const ROAR_DISTANCE = 7;
const ROAR_REARM_DISTANCE = 11;
export const ROAR_SECONDS = 1.4;

type Capsule = Extract<Collider, { type: 'capsule' }>;

/** Largo del cuerpo desde su centro hasta la punta más lejana. */
function bodyReach({ kind, scale }: DinoSpec): number {
  const { sections, limbs } = SPECIES[kind];
  const body = sections.flatMap(({ nodes }) => nodes.map(([, z, radius]) => Math.abs(z) + radius));
  const sides = limbs.map(({ to, radius }) => Math.hypot(to.x, to.z) + radius);
  return Math.max(...body, ...sides) * scale;
}

/** Zonas por las que pasa un dinosaurio: ahí no se plantan árboles. */
export function dinoZones(spec: DinoSpec): { x: number; z: number; radius: number }[] {
  const { route, lane = 0 } = spec;
  if (!route) return [{ x: spec.x, z: spec.z, radius: Math.hypot(spec.walk, bodyReach(spec)) + 2.5 }];
  // En una ruta, el cuerpo va a lo largo: no hace falta dejar libre todo su largo a los costados.
  const radius = Math.abs(lane) + bodyReach(spec) * 0.45 + 2;
  return Array.from({ length: Math.ceil(route.length / 2) }, (_, i) => ({ ...route.at(i * 2), radius }));
}

/** Cuánto avanzó. Acelera y afloja por ratos, sin ir nunca hacia atrás. */
export function travelled({ speed, route }: DinoSpec, clock: number): number {
  if (!route) return clock * speed;
  const wave = (size: number, rate: number) => (size / rate) * (1 - Math.cos(clock * rate));
  return speed * (clock + wave(0.35, 0.31) + wave(0.2, 0.83));
}

/** `pitch` es la inclinación por la pendiente: positiva si el suelo sube hacia adelante. */
export type Pose = Vec3 & { yaw: number; pitch: number };

/** Posición y giro en un momento dado. Con el mismo reloj, siempre da lo mismo. */
export function dinoPose(spec: DinoSpec, clock: number): Pose {
  const { x, z, altitude: y, walk, start, route, behind = 0, lane = 0 } = spec;
  if (route) {
    const distance = travelled(spec, clock) - behind;
    const here = route.at(distance);
    // Mira hacia un punto un poco más adelante: así gira suave.
    const back = route.at(distance - 0.8);
    const ahead = route.at(distance + 0.8);
    const yaw = Math.atan2(back.x - ahead.x, back.z - ahead.z);
    return { x: here.x + Math.cos(yaw) * lane, y, z: here.z - Math.sin(yaw) * lane, yaw, pitch: 0 };
  }
  if (walk === 0) return { x, y, z, yaw: start, pitch: 0 };
  const angle = start + travelled(spec, clock) / walk;
  return { x: x + Math.cos(angle) * walk, y, z: z + Math.sin(angle) * walk, yaw: Math.PI - angle, pitch: 0 };
}

/** Dos vaivenes mezclados, para que no se note cuándo se repite. El desfase evita que todos se muevan a la vez. */
export const swayAngle = ({ sway, swaySpeed }: Section, { start }: DinoSpec, clock: number) =>
  sway * (0.65 * Math.sin(clock * swaySpeed + start) + 0.35 * Math.sin(clock * swaySpeed * 0.37 + start * 2));

export class Dinosaur {
  readonly colliders: Capsule[] = [];
  /** Tiempo propio: se frena cuando el drone está cerca, y con él todo lo que puede chocar. */
  clock = 0;
  previousClock = 0;
  /** Segundos que le quedan al rugido. */
  roarTime = 0;

  private pace = 1;
  private canRoar = true;

  constructor(readonly spec: DinoSpec, protected readonly ground: Ground = FLAT) {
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

  /** Posición para dibujar: `alpha` va del paso anterior (0) al actual (1). */
  pose(alpha = 1): Pose {
    return this.onGround(dinoPose(this.spec, this.clockAt(alpha)));
  }

  /** Lo apoya en el suelo del mapa, inclinado según la pendiente. A los que vuelan no los cambia. */
  protected onGround(pose: Pose): Pose {
    if (this.ground === FLAT || this.spec.altitude > 0) return pose;
    const { x, z, yaw } = pose;
    const reach = SPECIES[this.spec.kind].sections[0]!.nodes[0]![0] * this.spec.scale;
    const [sin, cos] = [Math.sin(yaw) * reach, Math.cos(yaw) * reach];
    const pitch = Math.atan((this.ground(x - sin, z - cos) - this.ground(x + sin, z + cos)) / (reach * 2));
    return { x, y: this.ground(x, z), z, yaw, pitch };
  }

  /** Metros recorridos: mueven las patas. */
  distanceWalked(alpha = 1): number {
    return travelled(this.spec, this.clockAt(alpha));
  }

  clockAt(alpha: number): number {
    return this.previousClock + (this.clock - this.previousClock) * alpha;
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

  protected placeColliders(): void {
    const { spec, clock, colliders } = this;
    const { sections, limbs } = SPECIES[spec.kind];
    const pose = this.pose();
    const sin = Math.sin(pose.yaw);
    const cos = Math.cos(pose.yaw);
    const [up, level] = [Math.sin(pose.pitch), Math.cos(pose.pitch)];
    let next = 0;

    const place = (target: Vec3, x: number, localY: number, localZ: number) => {
      const y = localY * level - localZ * up;
      const z = localY * up + localZ * level;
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
