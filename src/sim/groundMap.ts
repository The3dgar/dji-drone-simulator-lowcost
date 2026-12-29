import { FLAT, slopeAt, type Collider, type Ground } from './collisions';
import { PARK_LIMIT } from './flightModel';

type Point = { x: number; z: number };

const SIZE = PARK_LIMIT * 2;
const TOTAL = SIZE * SIZE;
const FAR = 0xffff;

/** Mapa del suelo, en cuadros de 1 m: por dónde puede pasar alguien de cierto tamaño sin tocar nada. */
export class GroundMap {
  private readonly blocked = new Uint8Array(TOTAL);
  private readonly steps = new Uint16Array(TOTAL);
  private readonly queue = new Int32Array(TOTAL);

  /**
   * `radius` es el espacio que ocupa y `height`, su altura: lo que queda más arriba no estorba.
   * Tampoco pasa por donde el suelo sube más de `steepest` metros por metro.
   */
  constructor(obstacles: readonly Collider[], radius: number, height: number, ground: Ground = FLAT, steepest = 1) {
    const block = (minX: number, maxX: number, minZ: number, maxZ: number, distance: (p: Point) => number) => {
      for (let z = Math.floor(minZ - radius); z <= maxZ + radius; z++) {
        for (let x = Math.floor(minX - radius); x <= maxX + radius; x++) {
          const cell = this.cellAt({ x, z });
          if (cell >= 0 && distance(this.center(cell)) < radius) this.blocked[cell] = 1;
        }
      }
    };
    for (const c of obstacles) {
      if (c.type === 'cylinder' && c.bottom - ground(c.x, c.z) < height) {
        block(c.x - c.radius, c.x + c.radius, c.z - c.radius, c.z + c.radius,
          (p) => Math.hypot(p.x - c.x, p.z - c.z) - c.radius);
      } else if (c.type === 'box' && c.min.y - ground((c.min.x + c.max.x) / 2, (c.min.z + c.max.z) / 2) < height) {
        block(c.min.x, c.max.x, c.min.z, c.max.z, (p) =>
          Math.hypot(p.x - Math.max(c.min.x, Math.min(c.max.x, p.x)), p.z - Math.max(c.min.z, Math.min(c.max.z, p.z))));
      }
    }
    for (let cell = 0; cell < TOTAL; cell++) {
      const { x, z } = this.center(cell);
      if (Math.max(Math.abs(x), Math.abs(z)) > PARK_LIMIT - radius) this.blocked[cell] = 1;
      else if (ground !== FLAT) {
        const slope = slopeAt(ground, x, z, 1);
        if (Math.hypot(slope.x, slope.z) > steepest) this.blocked[cell] = 1;
      }
    }
  }

  free(point: Point): boolean {
    const cell = this.cellAt(point);
    return cell >= 0 && this.blocked[cell] === 0;
  }

  /** Centro del cuadro en el que está. */
  middle(point: Point): Point {
    const cell = this.cellAt(point);
    return cell < 0 ? point : this.center(cell);
  }

  /** Se puede ir derecho de un punto al otro. */
  clear(from: Point, to: Point): boolean {
    const count = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) * 3);
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      if (!this.free({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t })) return false;
    }
    return true;
  }

  /** Hacia dónde caminar para llegar, rodeando los obstáculos. Es null si no hay camino. */
  toward(from: Point, goal: Point): Point | null {
    if (this.free(goal) && this.clear(from, goal)) return goal;
    const start = this.nearestFree(from);
    const end = this.nearestFree(goal);
    if (start < 0 || end < 0) return null;

    // Cuenta los pasos desde la meta hasta encontrar el inicio.
    this.steps.fill(FAR);
    this.steps[end] = 0;
    this.queue[0] = end;
    for (let head = 0, tail = 1; head < tail && this.steps[start] === FAR; head++) {
      const cell = this.queue[head]!;
      for (const next of this.around(cell)) {
        if (this.blocked[next] || this.steps[next] !== FAR) continue;
        this.steps[next] = this.steps[cell]! + 1;
        this.queue[tail++] = next;
      }
    }
    if (this.steps[start] === FAR) return null;

    // Va hacia el punto más lejano del camino al que se llega derecho.
    let best = this.center(start);
    for (let cell = start, i = 0; i < 30 && this.steps[cell]! > 0; i++) {
      const step = this.steps[cell]! - 1;
      cell = this.around(cell).find((next) => this.steps[next] === step)!;
      const point = this.center(cell);
      if (this.clear(from, point)) best = point;
    }
    return best;
  }

  private cellAt({ x, z }: Point): number {
    const [column, row] = [Math.floor(x + PARK_LIMIT), Math.floor(z + PARK_LIMIT)];
    return column < 0 || row < 0 || column >= SIZE || row >= SIZE ? -1 : row * SIZE + column;
  }

  private center(cell: number): Point {
    return { x: (cell % SIZE) + 0.5 - PARK_LIMIT, z: Math.floor(cell / SIZE) + 0.5 - PARK_LIMIT };
  }

  private around(cell: number): number[] {
    const column = cell % SIZE;
    const result: number[] = [];
    if (column > 0) result.push(cell - 1);
    if (column < SIZE - 1) result.push(cell + 1);
    if (cell >= SIZE) result.push(cell - SIZE);
    if (cell < TOTAL - SIZE) result.push(cell + SIZE);
    return result;
  }

  private nearestFree(point: Point): number {
    let best = -1;
    let nearest = Infinity;
    for (let dz = -9; dz <= 9; dz++) {
      for (let dx = -9; dx <= 9; dx++) {
        const cell = this.cellAt({ x: point.x + dx, z: point.z + dz });
        if (cell < 0 || this.blocked[cell]) continue;
        const center = this.center(cell);
        const distance = Math.hypot(center.x - point.x, center.z - point.z);
        if (distance < nearest) [best, nearest] = [cell, distance];
      }
    }
    return best;
  }
}
