import { FLAT, type Collider, type Ground, type Vec3 } from './collisions';
import { DINOS, Dinosaur, type DinoSpec } from './dinosaurs';
import type { GroundMap } from './groundMap';
import { HUNTERS, Hunter, hunterMap, type HunterBuild, type HunterSpec } from './hunter';
import { SKY_HUNTERS, SkyHunter } from './skyHunter';

/** Quiénes viven en un mapa y cómo es su suelo. */
export interface Fauna {
  dinos: readonly DinoSpec[];
  hunters: readonly HunterSpec[];
  skies: readonly DinoSpec[];
  ground: Ground;
}

/** Quién persigue. */
export type ChaserKind = HunterBuild['chaser'] | 'sky';

const PARK_FAUNA: Fauna = { dinos: DINOS, hunters: HUNTERS, skies: SKY_HUNTERS, ground: FLAT };
/** Si son varios, gana el más importante. */
const RANK: Record<ChaserKind, number> = { sky: 1, raptor: 2, giant: 3 };

/** Todos los dinosaurios de un mapa. */
export class DinoHerd {
  private readonly walkers: readonly Dinosaur[];
  /** Los que persiguen: raptors, giganotosaurio y ornitoqueiros. */
  readonly hunters: readonly Hunter[];
  readonly skies: readonly SkyHunter[];
  readonly dinos: readonly Dinosaur[];
  /** Los objetos son siempre los mismos: en cada paso solo cambia su posición. */
  readonly colliders: readonly Collider[];

  /** `obstacles` es lo que tienen que rodear los que persiguen. */
  constructor(obstacles: readonly Collider[] = [], { dinos, hunters, skies, ground }: Fauna = PARK_FAUNA) {
    this.walkers = dinos.map((spec) => new Dinosaur(spec, ground));
    const maps = new Map<HunterBuild, GroundMap>();
    this.hunters = hunters.map((spec) => {
      const map = maps.get(spec.build) ?? hunterMap(obstacles, this.walkers, spec.build, ground);
      maps.set(spec.build, map);
      return new Hunter(spec, obstacles, map, () => this.dinos, ground);
    });
    this.skies = skies.map((spec) => new SkyHunter(spec, this.walkers, () => this.skies, ground));
    this.dinos = [...this.walkers, ...this.hunters, ...this.skies];
    this.colliders = this.dinos.flatMap((dino) => dino.colliders);
  }

  reset(): void {
    for (const dino of this.dinos) dino.reset();
  }

  /** Quién persigue al drone. */
  get chaser(): ChaserKind | null {
    const chasing = this.hunters.filter((hunter) => hunter.chasing);
    if (chasing.some(({ build }) => build.chaser === 'giant')) return 'giant';
    if (chasing.length > 0) return 'raptor';
    return this.skies.some((sky) => sky.chasing) ? 'sky' : null;
  }

  /** Avisa si alguno empieza a rugir y si alguien acaba de ver al drone. */
  step(dt: number, drone: Vec3, chase = false): { roar: boolean; spotted: boolean } {
    const before = this.chaser;
    let roar = false;
    for (const hunter of this.hunters) {
      if (hunter.hunt(dt, drone, chase)) {
        // La pareja sale junta.
        const { pack } = hunter.spec;
        for (const mate of this.hunters) if (pack && mate.spec.pack === pack && !mate.chasing) mate.join();
      }
      if (hunter.roars(dt)) roar = true;
    }
    for (const sky of this.skies) sky.hunt(dt, drone, chase);
    // Avisa una vez por persecución, aunque después se sumen otros del mismo tipo.
    const after = this.chaser;
    const spotted = after !== null && (before === null || RANK[after] > RANK[before]);
    const hunters = this.hunters.map((hunter) => ({ at: hunter.pose(), body: hunter.build.body }));
    // Comparten recorrido: si uno se detuviera solo, el de atrás lo atravesaría.
    const nearest = new Map<string, number>();
    const distances = this.walkers.map((dino) => {
      // También esperan a que pasen los que persiguen.
      const { x, z } = dino.colliders[0]!.a;
      const near = hunters.filter(({ at, body }) => Math.hypot(x - at.x, z - at.z) < 12 + body);
      const distance = Math.min(
        dino.distanceTo(drone), ...near.map(({ at, body }) => dino.distanceTo({ ...at, y: at.y + 1 }) - body + 1),
      );
      const { pack } = dino.spec;
      if (pack) nearest.set(pack, Math.min(distance, nearest.get(pack) ?? Infinity));
      return distance;
    });
    this.walkers.forEach((dino, i) => {
      const { pack } = dino.spec;
      if (dino.step(dt, drone, pack ? nearest.get(pack) : distances[i])) roar = true;
    });
    return { roar, spotted };
  }
}
