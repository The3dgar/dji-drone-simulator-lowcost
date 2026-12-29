import type { Collider, Vec3 } from './collisions';
import { DINOS, Dinosaur } from './dinosaurs';
import { HUNTERS, Hunter, hunterMap } from './hunter';
import { SKY_HUNTERS, SkyHunter } from './skyHunter';

/** Todos los dinosaurios del parque. */
export class DinoHerd {
  private readonly walkers = DINOS.map((spec) => new Dinosaur(spec));
  /** Los que persiguen: raptors negros y ornitoqueiros. */
  readonly hunters: readonly Hunter[];
  readonly skies: readonly SkyHunter[];
  readonly dinos: readonly Dinosaur[];
  /** Los objetos son siempre los mismos: en cada paso solo cambia su posición. */
  readonly colliders: readonly Collider[];

  /** `obstacles` es lo que los raptors negros tienen que rodear. */
  constructor(obstacles: readonly Collider[] = []) {
    const map = hunterMap(obstacles, this.walkers);
    this.hunters = HUNTERS.map((spec) => new Hunter(spec, obstacles, map, () => this.dinos));
    this.skies = SKY_HUNTERS.map((spec) => new SkyHunter(spec, this.walkers, () => this.skies));
    this.dinos = [...this.walkers, ...this.hunters, ...this.skies];
    this.colliders = this.dinos.flatMap((dino) => dino.colliders);
  }

  reset(): void {
    for (const dino of this.dinos) dino.reset();
  }

  /** Quién persigue al drone. Si son varios, gana el raptor. */
  get chaser(): 'raptor' | 'sky' | null {
    if (this.hunters.some((hunter) => hunter.chasing)) return 'raptor';
    return this.skies.some((sky) => sky.chasing) ? 'sky' : null;
  }

  /** Avisa si algún T-rex empieza a rugir y si alguien acaba de ver al drone. */
  step(dt: number, drone: Vec3, chase = false): { roar: boolean; spotted: boolean } {
    const before = this.chaser;
    for (const hunter of this.hunters) {
      if (!hunter.hunt(dt, drone, chase)) continue;
      // La pareja sale junta.
      const { pack } = hunter.spec;
      for (const mate of this.hunters) if (pack && mate.spec.pack === pack && !mate.chasing) mate.join();
    }
    for (const sky of this.skies) sky.hunt(dt, drone, chase);
    // Avisa una vez por persecución, aunque después se sumen otros del mismo tipo.
    const spotted = this.chaser !== null && this.chaser !== before && before !== 'raptor';
    const hunters = this.hunters.map((hunter) => hunter.pose());
    // Comparten recorrido: si uno se detuviera solo, el de atrás lo atravesaría.
    const nearest = new Map<string, number>();
    const distances = this.walkers.map((dino) => {
      // También esperan a que pasen los raptors negros.
      const { x, z } = dino.colliders[0]!.a;
      const near = hunters.filter((hunter) => Math.hypot(x - hunter.x, z - hunter.z) < 14);
      const distance = Math.min(dino.distanceTo(drone), ...near.map((h) => dino.distanceTo({ ...h, y: 1 }) - 1.2));
      const { pack } = dino.spec;
      if (pack) nearest.set(pack, Math.min(distance, nearest.get(pack) ?? Infinity));
      return distance;
    });
    let roar = false;
    this.walkers.forEach((dino, i) => {
      const { pack } = dino.spec;
      if (dino.step(dt, drone, pack ? nearest.get(pack) : distances[i])) roar = true;
    });
    return { roar, spotted };
  }
}
