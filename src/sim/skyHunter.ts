import { Dinosaur, SPECIES, type DinoSpec, type Pose } from './dinosaurs';
import { FLAT, type Ground, type Vec3 } from './collisions';

/** Uno da vueltas por encima de todo el parque, y el otro, más bajo, por el sureste. */
export const SKY_HUNTERS: readonly DinoSpec[] = [
  { kind: 'ornithocheirus', scale: 1, x: 0, z: 0, altitude: 19, walk: 34, speed: 6, start: 2.2 },
  { kind: 'ornithocheirus', scale: 0.9, x: 38, z: 36, altitude: 12, walk: 12, speed: 5, start: 0.5 },
];

export const SKY_CHASE_SPEED = 7.5;
/** Persigue si el drone le pasa así de cerca (m), medido desde su centro. */
export const SKY_NOTICE = 16;
const LOSE_DISTANCE = 40;
/** También se rinde si el drone se queda bajo, donde él no puede bajar. */
const HIDE_HEIGHT = 5;
const HIDE_SECONDS = 5;
/** Tan lejos se queda del drone: acompaña, pero no ataca. */
export const SKY_KEEP = 8.5;
const TURN_SPEED = 1.5;
const CLIMB_SPEED = 5;
/** Vuela siempre por encima de árboles y casas. */
export const SKY_FLOOR = 9;
const TOP = 36;
/** Entre dos gigantes: a lo ancho (m) y a lo alto (m). */
const WING_ROOM = 15;
const HEIGHT_ROOM = 4;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Ornitoqueiro gigante: persigue al que le pasa cerca. */
export class SkyHunter extends Dinosaur {
  chasing = false;
  private place: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  private before: Pose = { ...this.place };
  private speed = 0;
  private hidden = 0;
  /** Lo que no puede cruzar: centro, radio y altura libre por encima. */
  private readonly tall: () => { x: number; z: number; radius: number; top: number }[];

  /** `flock` son todos los gigantes, en orden: si se cruzan, el que está después pasa por arriba. */
  constructor(spec: DinoSpec, others: readonly Dinosaur[], private readonly flock: () => readonly SkyHunter[], ground: Ground = FLAT) {
    super(spec, ground);
    // Los otros voladores y las cabezas de los cuellos largos.
    const high = others.filter(({ spec }) => spec.kind === 'pterosaur' || spec.kind === 'longneck');
    this.tall = () => high.map((dino) => {
      const { x, y, z } = dino.pose();
      const { kind, scale } = dino.spec;
      const reach = Math.max(...SPECIES[kind].sections.flatMap(({ nodes }) => nodes.map(([h]) => h)));
      return { x, z, radius: 10, top: y + reach * scale + 3 };
    });
    this.reset();
  }

  override reset(): void {
    const { x, z, altitude, walk, start } = this.spec;
    this.place = { x: x + Math.cos(start) * walk, y: altitude, z: z + Math.sin(start) * walk, yaw: Math.PI - start, pitch: 0 };
    this.before = { ...this.place };
    this.chasing = false;
    this.speed = this.spec.speed;
    this.hidden = 0;
    super.reset();
  }

  override pose(alpha = 1): Pose {
    // La clase base la usa antes de que existan los campos de esta.
    if (!this.place) return { x: this.spec.x, y: this.spec.altitude, z: this.spec.z, yaw: 0, pitch: 0 };
    const { before, place } = this;
    const mix = (a: number, b: number) => a + (b - a) * alpha;
    return {
      x: mix(before.x, place.x), y: mix(before.y, place.y), z: mix(before.z, place.z),
      yaw: before.yaw + angleTo(before.yaw, place.yaw) * alpha, pitch: 0,
    };
  }

  /** Devuelve true cuando empieza a perseguir. Si `chase` es false, solo da vueltas. */
  hunt(dt: number, drone: Vec3, chase: boolean): boolean {
    const { place } = this;
    this.before = { ...place };
    this.previousClock = this.clock;
    this.clock += dt;

    const away = Math.hypot(drone.x - place.x, drone.y - place.y, drone.z - place.z);
    const low = drone.y - this.ground(drone.x, drone.z) < HIDE_HEIGHT;
    this.hidden = low ? this.hidden + dt : 0;
    const spotted = chase && !this.chasing && away < SKY_NOTICE && !low;
    if (spotted) this.chasing = true;
    else if (!chase || away > LOSE_DISTANCE || this.hidden > HIDE_SECONDS) this.chasing = false;

    const goal = this.chasing ? drone : this.patrolGoal();
    const flat = Math.hypot(goal.x - place.x, goal.z - place.z);
    const turn = flat > 0.5 ? angleTo(place.yaw, Math.atan2(place.x - goal.x, place.z - goal.z)) : 0;
    place.yaw += clamp(turn, -TURN_SPEED * dt, TURN_SPEED * dt);

    // Cerca del drone se queda aleteando en el lugar. Para doblar mucho, afloja.
    const wanted = this.chasing
      ? clamp((away - SKY_KEEP) * 1.5, 0, SKY_CHASE_SPEED) * Math.max(0.15, Math.cos(turn))
      : this.spec.speed;
    this.speed += clamp((away < SKY_KEEP && this.chasing ? 0 : wanted) - this.speed, -10 * dt, 4 * dt);

    const [fx, fz] = [-Math.sin(place.yaw), -Math.cos(place.yaw)];
    let floor = this.floorAt(place.x + fx * 3, place.z + fz * 3);
    const flock = this.flock();
    const near = flock.filter((other) => other !== this).map((other) => {
      const { x, y, z } = other.place;
      return { x: x - place.x, y, z: z - place.z, first: flock.indexOf(other) < flock.indexOf(this) };
    }).filter(({ x, z }) => Math.hypot(x, z) < WING_ROOM);
    for (const { y, first } of near) if (first) floor = Math.max(floor, y + HEIGHT_ROOM + 1);
    const height = clamp(this.chasing ? goal.y + 1 : this.spec.altitude, floor, TOP);
    const rise = clamp(height - place.y, -CLIMB_SPEED * dt, CLIMB_SPEED * dt);
    const closer = near.some(({ y }) =>
      Math.abs(y - place.y - rise) < HEIGHT_ROOM && Math.abs(y - place.y - rise) < Math.abs(y - place.y));
    if (!closer) place.y += rise;
    // Si todavía no subió lo suficiente, espera antes de avanzar.
    const blocked = near.some(({ x, y, z }) => Math.abs(y - place.y) < HEIGHT_ROOM && x * fx + z * fz > 0);
    const step = blocked ? 0 : this.speed * (place.y < floor - 0.5 ? 0.2 : 1) * dt;
    place.x += fx * step;
    place.z += fz * step;
    this.placeColliders();
    return spotted;
  }

  /** Un punto un poco más adelante en su vuelta. */
  private patrolGoal(): Vec3 {
    const { x, z, altitude, walk } = this.spec;
    const angle = Math.atan2(this.place.z - z, this.place.x - x) + 0.35;
    return { x: x + Math.cos(angle) * walk, y: altitude, z: z + Math.sin(angle) * walk };
  }

  /** La altura mínima en un lugar. Sube de a poco al acercarse a algo alto. */
  private floorAt(x: number, z: number): number {
    let floor = SKY_FLOOR + this.ground(x, z);
    for (const { x: tx, z: tz, radius, top } of this.tall()) {
      const near = clamp(1 - (Math.hypot(tx - x, tz - z) - radius) / 10, 0, 1);
      floor = Math.max(floor, SKY_FLOOR + (top - SKY_FLOOR) * near);
    }
    return floor;
  }
}
