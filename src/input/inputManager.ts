import { NEUTRAL, type FlightInput } from '../sim/flightModel';
import { normalizeAxis, type RawSticks } from './duml';
import type { Keyboard } from './keyboard';

export const DEAD_ZONE = 0.04;
const CENTERED = 0.08;

/** Quita la zona muerta y suaviza cerca del centro, sin perder el máximo. */
export function shapeAxis(value: number): number {
  const size = Math.abs(value);
  if (size <= DEAD_ZONE) return 0;
  const scaled = (size - DEAD_ZONE) / (1 - DEAD_ZONE);
  return Math.sign(value) * (0.6 * scaled + 0.4 * scaled ** 3);
}

/** Lo que se necesita del control. Así se puede probar sin USB. */
export interface StickSource {
  readonly status: string;
  readonly sticks: RawSticks | null;
}

export interface GameInput extends FlightInput {
  wheel: number;
}

/** Usa el control si está conectado; si no, el teclado. */
export class InputManager {
  private usingRc = false;

  constructor(
    private readonly rc: StickSource,
    private readonly keyboard: Pick<Keyboard, 'axis'>,
  ) {}

  /** Hay que llamarlo en cada cuadro. */
  update(): void {
    if (this.rc.sticks) this.usingRc = true;
    // 'idle' es una desconexión pedida por el usuario: no es un corte.
    else if (this.rc.status === 'idle') this.usingRc = false;
  }

  /** Pasa al teclado aunque el control se haya cortado. */
  useKeyboard(): void {
    this.usingRc = false;
  }

  get source(): 'rc' | 'keyboard' {
    return this.usingRc ? 'rc' : 'keyboard';
  }

  /** Se estaba usando el control y dejó de mandar datos. */
  get lost(): boolean {
    return this.usingRc && !this.rc.sticks;
  }

  get centered(): boolean {
    if (!this.usingRc) return true;
    const sticks = this.rc.sticks;
    if (!sticks) return false;
    return [sticks.leftH, sticks.leftV, sticks.rightH, sticks.rightV].every(
      (raw) => Math.abs(normalizeAxis(raw)) <= CENTERED,
    );
  }

  read(): GameInput {
    if (!this.usingRc) {
      const { keyboard } = this;
      return {
        throttle: keyboard.axis('KeyS', 'KeyW'),
        yaw: keyboard.axis('KeyA', 'KeyD'),
        forward: keyboard.axis('ArrowDown', 'ArrowUp'),
        right: keyboard.axis('ArrowLeft', 'ArrowRight'),
        wheel: keyboard.axis('KeyQ', 'KeyE'),
      };
    }
    const sticks = this.rc.sticks;
    if (!sticks) return { ...NEUTRAL, wheel: 0 };
    const axis = (raw: number) => shapeAxis(normalizeAxis(raw));
    return {
      throttle: axis(sticks.leftV),
      yaw: axis(sticks.leftH),
      forward: axis(sticks.rightV),
      right: axis(sticks.rightH),
      wheel: axis(sticks.wheel),
    };
  }
}
