import { FLAT, isFar, surfaceOf, type Collider, type Ground, type Vec3 } from './collisions';
import { Dinosaur, PERSONAL_SPACE, ROAR_SECONDS, Route, type DinoSpec, type Pose } from './dinosaurs';
import { GroundMap } from './groundMap';

/** Cómo es y cómo persigue. Medidas en metros y segundos. */
export interface HunterBuild {
  chaser: 'raptor' | 'giant';
  /** Espacio que ocupa al girar en el lugar, de la cabeza a la cola, con un poco de margen, y su altura. */
  body: number;
  height: number;
  /** Se queda a esta distancia, medida desde su centro: acompaña, pero no ataca. */
  keep: number;
  speed: number;
  turn: number;
  /** Ve lejos hacia adelante, hasta cierta altura. Por detrás solo nota lo que tiene cerca. */
  sight: number;
  /** Medio ángulo de lo que ve, en radianes. */
  cone: number;
  hearing: number;
  sightHeight: number;
  /** Se rinde si el drone se aleja tanto. */
  lose: number;
  /** La pendiente más fuerte que puede subir. */
  steepest: number;
}

/** Más lentos que el drone en C, N y S: siempre se puede escapar. */
export const RAPTOR: HunterBuild = {
  chaser: 'raptor', body: 2.2, height: 2, keep: 3, speed: 5, turn: 4,
  sight: 20, cone: 1.3, hearing: 7, sightHeight: 12, lose: 30, steepest: 0.6,
};
/** Es enorme: no entra en los bosques ni sube las montañas. */
export const GIANT: HunterBuild = {
  chaser: 'giant', body: 7, height: 6, keep: 8.5, speed: 5, turn: 1.7,
  sight: 26, cone: 1.9, hearing: 13, sightHeight: 14, lose: 45, steepest: 0.55,
};

/** Un raptor negro con su paseo. Empieza a `behind` metros del inicio de la ruta. */
export interface HunterSpec extends DinoSpec {
  route: Route;
  behind: number;
  build: HunterBuild;
}

const EAST = new Route([[41, 1], [49, 0], [53, 8], [50, 15], [43, 15], [39, 8]]);
const SOUTHWEST = new Route([[-49, 43], [-39, 42], [-30, 44], [-30, 51], [-39, 53], [-50, 52]]);

export const hunter = (route: Route, spec: Partial<HunterSpec> = {}): HunterSpec => ({
  kind: 'raptor', scale: 1.1, ...route.at(0), altitude: 0, walk: 0, speed: 1.8, start: 0.5, route, behind: 0, build: RAPTOR, ...spec,
});

/** Uno en el claro del este y una pareja en el suroeste. */
export const HUNTERS: readonly HunterSpec[] = [
  hunter(EAST),
  hunter(SOUTHWEST, { pack: 'negros' }),
  hunter(SOUTHWEST, { pack: 'negros', behind: 6, scale: 1, start: 2 }),
];

export const KEEP_DISTANCE = RAPTOR.keep;
/** También se rinde si lo pierde de vista por un rato. */
const LOSE_SECONDS = 8;
/** Mientras persigue, el gigante ruge de nuevo cada tantos segundos. */
const ROAR_EVERY = 9;
const REPLAN_SECONDS = 0.3;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Por dónde puede caminar uno de ese tamaño. Se arma una vez y lo usan todos los iguales. */
export function hunterMap(
  obstacles: readonly Collider[], others: readonly Dinosaur[], build = RAPTOR, ground: Ground = FLAT,
): GroundMap {
  // Los dinosaurios que están parados también son obstáculos fijos.
  const still = others.filter(({ spec }) => spec.altitude === 0 && spec.walk === 0 && !spec.route).map(
    ({ spec }): Collider => ({ type: 'cylinder', x: spec.x, z: spec.z, radius: 6.5 * spec.scale, bottom: 0, top: 3 }),
  );
  // Al gigante no lo dejan pasar por el camino de una manada: se trabarían.
  const paths = build.chaser !== 'giant' ? [] : others.flatMap(({ spec: { route } }) =>
    Array.from({ length: Math.ceil((route?.length ?? 0) / 2) }, (_, i): Collider => (
      { type: 'cylinder', ...route!.at(i * 2), radius: 3, bottom: 0, top: 3 })));
  return new GroundMap([...obstacles, ...still, ...paths], build.body, build.height, ground, build.steepest);
}

/** Raptor negro o giganotosaurio: persigue al drone cuando lo ve. No sigue una ruta fija, sino que esquiva los obstáculos. */
export class Hunter extends Dinosaur {
  chasing = false;
  private place: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  private before: Pose = { ...this.place };
  private walked = 0;
  private walkedBefore = 0;
  private speed = 0;
  private roarIn = 0;
  private unseen = 0;
  private planTime = 0;
  private plan: { x: number; z: number } | null = null;
  private lap = 0;
  private readonly walls: readonly Collider[];

  /** `others` son los demás dinosaurios, también los otros raptors negros. */
  constructor(
    private readonly home: HunterSpec,
    obstacles: readonly Collider[],
    private readonly map: GroundMap,
    private readonly others: () => readonly Dinosaur[],
    ground: Ground = FLAT,
  ) {
    super(home, ground);
    this.walls = obstacles.filter((c) => c.type === 'box' || c.type === 'cylinder');
    this.reset();
  }

  get build(): HunterBuild {
    return this.home.build;
  }

  override reset(): void {
    // La clase base llama a `reset` solo desde afuera: aquí ya existen todos los campos.
    const { route, behind } = this.home;
    const { x, z } = route.at(-behind);
    const next = route.at(1 - behind);
    this.place = { x, y: 0, z, yaw: Math.atan2(x - next.x, z - next.z), pitch: 0 };
    this.before = { ...this.place };
    this.chasing = false;
    this.walked = this.walkedBefore = this.speed = this.unseen = this.planTime = 0;
    this.lap = -behind;
    this.plan = null;
    super.reset();
  }

  override pose(alpha = 1): Pose {
    // La clase base la usa antes de que existan los campos de esta.
    if (!this.place) return { x: this.spec.x, y: 0, z: this.spec.z, yaw: 0, pitch: 0 };
    const { before, place } = this;
    const mix = (a: number, b: number) => a + (b - a) * alpha;
    return this.onGround({
      x: mix(before.x, place.x), y: 0, z: mix(before.z, place.z),
      yaw: before.yaw + angleTo(before.yaw, place.yaw) * alpha, pitch: 0,
    });
  }

  override distanceWalked(alpha = 1): number {
    return this.walkedBefore + (this.walked - this.walkedBefore) * alpha;
  }

  /** Devuelve true cuando ve al drone y empieza a perseguirlo. Si `chase` es false, solo pasea. */
  hunt(dt: number, drone: Vec3, chase: boolean): boolean {
    this.before = { ...this.place };
    this.walkedBefore = this.walked;
    this.previousClock = this.clock;
    this.clock += dt;
    this.roarTime = Math.max(0, this.roarTime - dt);
    const { build } = this;

    const away = Math.hypot(drone.x - this.place.x, drone.z - this.place.z);
    const sees = chase && this.sees(drone, away);
    this.unseen = sees ? 0 : this.unseen + dt;
    const spotted = sees && !this.chasing;
    if (spotted) {
      this.chasing = true;
      this.planTime = 0;
    } else if (this.chasing && (!chase || away > build.lose || this.unseen > LOSE_SECONDS)) {
      this.chasing = false;
      this.planTime = 0;
    }

    const goal = this.chasing ? drone : this.homeGoal();
    this.planTime -= dt;
    if (this.planTime <= 0) {
      this.planTime = REPLAN_SECONDS;
      this.plan = this.map.toward(this.place, goal);
    }
    const waiting = this.chasing ? away < build.keep : this.distanceTo(drone) < PERSONAL_SPACE;
    // Frena de a poco al llegar, para no pasarse.
    const chaseSpeed = Math.min(build.speed, 0.3 + (away - build.keep) * 2);
    this.walk(dt, waiting ? 0 : this.chasing ? chaseSpeed : this.home.speed, waiting ? (this.chasing ? drone : null) : this.plan);
    this.placeColliders();
    return spotted;
  }

  /** Devuelve true cuando el gigante empieza a rugir: al ver al drone y cada tanto mientras lo sigue. */
  roars(dt: number): boolean {
    if (!this.chasing || this.build.chaser !== 'giant') {
      this.roarIn = 0;
      return false;
    }
    this.roarIn -= dt;
    if (this.roarIn > 0) return false;
    this.roarIn = ROAR_EVERY;
    this.roarTime = ROAR_SECONDS;
    return true;
  }

  /** Su compañero vio al drone: también lo persigue. */
  join(): void {
    this.chasing = true;
    this.unseen = this.planTime = 0;
  }

  private sees(drone: Vec3, away: number): boolean {
    const { sight, cone, hearing, sightHeight } = this.build;
    if (away > sight || drone.y - this.ground(drone.x, drone.z) > sightHeight) return false;
    if (this.chasing && away < hearing) return true;
    const { x, z, yaw } = this.place;
    const ahead = (-(drone.x - x) * Math.sin(yaw) - (drone.z - z) * Math.cos(yaw)) / Math.max(0.01, away);
    if (away > hearing && !this.chasing && ahead < Math.cos(cone)) return false;
    // Las casas, los troncos y las montañas tapan la vista.
    const eyes = this.ground(x, z) + 1.6;
    const count = Math.ceil(away);
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const point = { x: x + (drone.x - x) * t, y: eyes + (drone.y - eyes) * t, z: z + (drone.z - z) * t };
      if (this.ground(point.x, point.z) > point.y) return false;
      if (this.walls.some((wall) => !isFar(wall, point, 0) && surfaceOf(wall, point).distance < 0)) return false;
    }
    return true;
  }

  /** El siguiente punto de su paseo. */
  private homeGoal(): { x: number; z: number } {
    const { route } = this.home;
    let goal = route.at(this.lap);
    const near = this.build.body + 0.8;
    while (Math.hypot(goal.x - this.place.x, goal.z - this.place.z) < near) goal = route.at(this.lap += 0.5);
    return goal;
  }

  private walk(dt: number, topSpeed: number, goal: { x: number; z: number } | null): void {
    const { place } = this;
    const { body, turn: turnSpeed } = this.build;
    let wanted = topSpeed;
    if (goal) {
      let dx = goal.x - place.x;
      let dz = goal.z - place.z;
      const length = Math.max(0.01, Math.hypot(dx, dz));
      [dx, dz] = [dx / length, dz / length];
      // Se aparta de los dinosaurios que pasan cerca.
      for (const { x, z, gap } of topSpeed > 0 ? this.neighbors() : []) {
        const push = clamp((body + 0.8 - gap) / 1.5, 0, 2);
        dx += x * push;
        dz += z * push;
      }
      const turn = angleTo(place.yaw, Math.atan2(-dx, -dz));
      place.yaw += clamp(turn, -turnSpeed * dt, turnSpeed * dt);
      // Para doblar mucho, primero afloja.
      wanted *= Math.max(0, Math.cos(turn)) ** 2;
    } else wanted = 0;
    this.speed += clamp(wanted - this.speed, -12 * dt, 6 * dt);

    const step = this.speed * dt;
    const next = { x: place.x - Math.sin(place.yaw) * step, z: place.z - Math.cos(place.yaw) * step };
    const crowded = this.neighbors().some(({ x, z, gap }) =>
      gap < body + 0.4 && (next.x - place.x) * x + (next.z - place.z) * z < 0);
    if (crowded) {
      this.speed = 0;
      return;
    }
    // Si roza un obstáculo, se desliza por el costado en vez de trabarse.
    const middle = this.map.middle(place);
    const pull = Math.min(1, (Math.max(step, 0.01) / Math.max(0.01, Math.hypot(middle.x - place.x, middle.z - place.z))));
    const options = [
      next, { x: next.x, z: place.z }, { x: place.x, z: next.z },
      { x: place.x + (middle.x - place.x) * pull, z: place.z + (middle.z - place.z) * pull },
    ];
    const inside = this.map.free(place);
    const spot = options.find((option) => !inside || this.map.free(option)) ?? place;
    this.walked += Math.hypot(spot.x - place.x, spot.z - place.z);
    place.x = spot.x;
    place.z = spot.z;
  }

  /** Los dinosaurios cercanos: hacia dónde apartarse y a cuánto están de su centro. */
  private neighbors(): { x: number; z: number; gap: number }[] {
    const { place } = this;
    const { body, height } = this.build;
    const floor = this.ground(place.x, place.z);
    const result: { x: number; z: number; gap: number }[] = [];
    for (const other of this.others()) {
      const { spec, colliders } = other;
      if (other === this || spec.altitude > 0) continue;
      if (other instanceof Hunter) {
        // Los dos pueden girar en el lugar: se mide de centro a centro, con lo que ocupa el otro.
        const at = other.pose();
        const [dx, dz] = [place.x - at.x, place.z - at.z];
        const apart = Math.max(0.01, Math.hypot(dx, dz));
        if (apart < body + other.build.body + 2) result.push({ x: dx / apart, z: dz / apart, gap: apart - other.build.body });
        continue;
      }
      const first = colliders[0]!.a;
      if (Math.hypot(first.x - place.x, first.z - place.z) > 12 + body) continue;
      for (const part of colliders) {
        if (Math.min(part.a.y, part.b.y) - part.radius > floor + height + 0.5) continue;
        const { distance, normal } = surfaceOf(part, { x: place.x, y: Math.min(part.a.y, part.b.y), z: place.z });
        if (distance < body + 2) result.push({ x: normal.x, z: normal.z, gap: distance });
      }
    }
    return result;
  }
}
