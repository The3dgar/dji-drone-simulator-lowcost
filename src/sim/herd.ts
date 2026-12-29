import type { Collider, Vec3 } from './collisions';
import { DINOS, Dinosaur } from './dinosaurs';
import { Hunter } from './hunter';
import { SkyHunter } from './skyHunter';

/** Todos los dinosaurios del parque. */
export class DinoHerd {
  private readonly walkers = DINOS.map((spec) => new Dinosaur(spec));
  readonly hunter: Hunter;
  readonly sky: SkyHunter;
  readonly dinos: readonly Dinosaur[];
  /** Los objetos son siempre los mismos: en cada paso solo cambia su posición. */
  readonly colliders: readonly Collider[];

  /** `obstacles` es lo que el raptor negro tiene que rodear. */
  constructor(obstacles: readonly Collider[] = []) {
    this.hunter = new Hunter(obstacles, this.walkers);
    this.sky = new SkyHunter(this.walkers);
    this.dinos = [...this.walkers, this.hunter, this.sky];
    this.colliders = this.dinos.flatMap((dino) => dino.colliders);
  }

  reset(): void {
    for (const dino of this.dinos) dino.reset();
  }

  /** Quién persigue al drone. Si son los dos, gana el raptor. */
  get chaser(): 'raptor' | 'sky' | null {
    return this.hunter.chasing ? 'raptor' : this.sky.chasing ? 'sky' : null;
  }

  /** Avisa si algún T-rex empieza a rugir y si alguien acaba de ver al drone. */
  step(dt: number, drone: Vec3, chase = false): { roar: boolean; spotted: boolean } {
    const seen = this.hunter.hunt(dt, drone, chase);
    const spotted = this.sky.hunt(dt, drone, chase) || seen;
    const hunter = this.hunter.pose();
    // Comparten recorrido: si uno se detuviera solo, el de atrás lo atravesaría.
    const nearest = new Map<string, number>();
    const distances = this.walkers.map((dino) => {
      // También esperan a que pase el raptor negro.
      const { x, z } = dino.colliders[0]!.a;
      const near = Math.hypot(x - hunter.x, z - hunter.z) < 14;
      const distance = Math.min(dino.distanceTo(drone), near ? dino.distanceTo({ ...hunter, y: 1 }) - 1.2 : Infinity);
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
