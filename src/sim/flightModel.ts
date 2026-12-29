import {
  FLAT, addScaled, dot, resolveCollisions, surfaceHeight, surfaceOf, type Collider, type Ground, type Vec3,
} from './collisions';
import type { FlightMode } from './flightModes';

export const STEP = 1 / 120;
export const DRONE_RADIUS = 0.28;
export const PARK_LIMIT = 60;
export const ASSIST_LIMIT = 32;
export const ASSIST_CEILING = 8;
export const CEILING = 40;
/** Golpe (m/s) a partir del cual el drone se cae, si las ayudas están apagadas. */
export const CRASH_SPEED = 2.5;

const GRAVITY = 9.81;
const DRAG = 0.25;
const VELOCITY_GAIN = 1.8;
const TILT_TIME = 0.18;
const VERTICAL_TIME = 0.25;
const YAW_TIME = 0.12;
const TAKEOFF_HEIGHT = 1.2;
const HOLD = 0.7;
const TAKEOFF_HOLD = 1;
const LANDING_HOLD = 2;
const RESPAWN_TIME = 2;
const MIN_CLEARANCE = 0.15;
const BRAKE_RANGE = 1.8;

/** Los ejes van de -1 a 1. Positivo: subir, girar a la derecha, adelante y derecha. */
export interface FlightInput {
  throttle: number;
  yaw: number;
  forward: number;
  right: number;
}

export const NEUTRAL: FlightInput = { throttle: 0, yaw: 0, forward: 0, right: 0 };

export interface FlightContext {
  mode: FlightMode;
  /** Ayudas del modo Peque. */
  assist: boolean;
  colliders: readonly Collider[];
}

export type FlightPhase = 'landed' | 'takeoff' | 'flying' | 'landing' | 'crashed';
export type FlightEvent = 'takeoff' | 'landed' | 'bump' | 'crash' | 'respawn' | 'stall' | 'horn';

const blend = (dt: number, time: number) => 1 - Math.exp(-dt / time);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export class FlightModel {
  position: Vec3 = { x: 0, y: DRONE_RADIUS, z: 0 };
  velocity: Vec3 = { x: 0, y: 0, z: 0 };
  yaw = 0;
  phase: FlightPhase = 'landed';
  /** Posición y giro del paso anterior: se usan para dibujar suave y detectar aros. */
  previous: Vec3 = { ...this.position };
  previousYaw = 0;
  /** Vuelta del drone al caer, en radianes. */
  tumble = 0;
  /** El suelo del mapa. Los choques con él van aparte, en `colliders`. */
  ground: Ground = FLAT;

  private tiltAccel: Vec3 = { x: 0, y: 0, z: 0 };
  private yawVelocity = 0;
  protected phaseTime = 0;
  private holdTime = 0;
  protected takeoffTarget = 0;
  protected bumpCooldown = 0;
  protected safeTime = 0;
  protected safe = { position: { x: 0, y: 1.5, z: 0 }, yaw: 0 };
  protected events: FlightEvent[] = [];

  /** Devuelve los eventos pendientes y vacía la lista. */
  takeEvents(): FlightEvent[] {
    return this.events.splice(0);
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  /** Las hélices están girando. */
  get spinning(): boolean {
    return this.phase !== 'landed' && this.phase !== 'crashed';
  }

  get height(): number {
    const { x, y, z } = this.position;
    return Math.max(0, y - DRONE_RADIUS - this.ground(x, z));
  }

  /** Inclinación en radianes: negativa hacia adelante y hacia la derecha. */
  get tilt(): { pitch: number; roll: number } {
    const { x, z } = this.tiltAccel;
    const forward = -x * Math.sin(this.yaw) - z * Math.cos(this.yaw);
    const right = x * Math.cos(this.yaw) - z * Math.sin(this.yaw);
    return { pitch: -Math.atan(forward / GRAVITY), roll: -Math.atan(right / GRAVITY) };
  }

  reset(): void {
    this.place({ x: 0, y: DRONE_RADIUS, z: 0 }, 0);
    this.setPhase('landed');
    this.safe = { position: { x: 0, y: 1.5, z: 0 }, yaw: 0 };
    this.safeTime = 0;
    this.events = [];
  }

  /** Vuelve al último punto seguro. Si está en el piso, no hace nada. */
  respawn(): void {
    if (this.phase === 'landed') return;
    this.place(this.safe.position, this.safe.yaw);
    this.setPhase('flying');
    this.events.push('respawn');
  }

  /** Frena en seco: se usa si se corta el control. */
  stop(): void {
    if (this.phase === 'crashed') return;
    this.velocity = { x: 0, y: 0, z: 0 };
    this.tiltAccel = { x: 0, y: 0, z: 0 };
    this.yawVelocity = 0;
    this.holdTime = 0;
  }

  /** Despega, aterriza o cancela el aterrizaje. */
  toggleFlight(): void {
    if (this.phase === 'landed') this.startTakeoff();
    else if (this.phase === 'flying') this.setPhase('landing');
    else if (this.phase === 'landing') this.setPhase('flying');
  }

  step(dt: number, input: FlightInput, context: FlightContext): void {
    this.previous = { ...this.position };
    this.previousYaw = this.yaw;
    this.phaseTime += dt;
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);

    if (this.phase === 'landed') {
      this.holdTime = input.throttle > HOLD ? this.holdTime + dt : 0;
      if (this.holdTime >= TAKEOFF_HOLD) this.startTakeoff();
    } else if (this.phase === 'crashed') {
      this.fall(dt, context);
      if (this.phaseTime >= RESPAWN_TIME) this.respawn();
    } else {
      this.fly(dt, input, context);
    }
  }

  private fly(dt: number, input: FlightInput, context: FlightContext): void {
    const { mode, assist, colliders } = context;
    const { position, velocity } = this;
    const clearance = this.clearance(colliders);

    if (this.phase === 'takeoff' && (position.y >= this.takeoffTarget || this.phaseTime > 3)) {
      this.setPhase('flying');
    }
    if (this.phase === 'landing' && input.throttle > 0.5) this.setPhase('flying');
    if (this.phase === 'flying') {
      const holding = input.throttle < -HOLD && clearance < 0.6;
      this.holdTime = holding ? this.holdTime + dt : 0;
      if (this.holdTime >= LANDING_HOLD) this.setPhase('landing');
    }

    const target = this.targetVelocity(input, context, clearance);

    // Los sticks piden una velocidad. Para alcanzarla, el drone se inclina y compensa el aire.
    const desired = {
      x: VELOCITY_GAIN * (target.x - velocity.x) + DRAG * velocity.x,
      y: 0,
      z: VELOCITY_GAIN * (target.z - velocity.z) + DRAG * velocity.z,
    };
    const limit = GRAVITY * Math.tan(mode.tilt);
    const scale = Math.min(1, limit / Math.max(1e-9, Math.hypot(desired.x, desired.z)));
    const tiltBlend = blend(dt, TILT_TIME);
    this.tiltAccel.x += (desired.x * scale - this.tiltAccel.x) * tiltBlend;
    this.tiltAccel.z += (desired.z * scale - this.tiltAccel.z) * tiltBlend;
    velocity.x += (this.tiltAccel.x - DRAG * velocity.x) * dt;
    velocity.z += (this.tiltAccel.z - DRAG * velocity.z) * dt;
    velocity.y += (target.y - velocity.y) * blend(dt, VERTICAL_TIME);

    // Cerca del piso baja más lento, para no golpearlo.
    const slowest = this.phase === 'landing' ? 0.4 : 0;
    const room = this.phase === 'landing' ? clearance : clearance - MIN_CLEARANCE;
    velocity.y = Math.max(velocity.y, -Math.max(slowest, room * 2.5));

    const yawInput = this.phase === 'flying' ? input.yaw : 0;
    this.yawVelocity += (-yawInput * mode.yawRate - this.yawVelocity) * blend(dt, YAW_TIME);
    this.yaw += this.yawVelocity * dt;

    addScaled(position, velocity, dt);
    this.keepInsidePark();

    let impact = 0;
    let onTop = false;
    let onDinosaur = false;
    resolveCollisions(position, velocity, DRONE_RADIUS, colliders, 0.4, (speed, normal, collider) => {
      impact = Math.max(impact, speed);
      if (collider.type === 'capsule') onDinosaur ||= normal.y > 0;
      else onTop ||= normal.y > 0.7;
      const push = dot(this.tiltAccel, normal);
      if (push < 0) addScaled(this.tiltAccel, normal, -push);
      this.tiltAccel.y = 0;
    });
    if (position.y < DRONE_RADIUS) {
      position.y = DRONE_RADIUS;
      velocity.y = Math.max(0, velocity.y);
    }

    // Sobre un dinosaurio no se aterriza: el drone se queda volando.
    if (this.phase === 'landing' && onDinosaur) this.setPhase('flying');

    if (this.phase === 'landing' && (onTop || this.clearance(colliders) <= 0.02)) {
      this.stop();
      this.setPhase('landed');
      this.events.push('landed');
    } else if (impact > CRASH_SPEED && !assist && this.phase !== 'takeoff') {
      this.setPhase('crashed');
      this.events.push('crash');
    } else {
      if (impact > 0.4 && this.bumpCooldown === 0) {
        this.bumpCooldown = 0.3;
        this.events.push('bump');
      }
      this.saveSafePoint(dt, colliders);
    }
  }

  private targetVelocity(input: FlightInput, context: FlightContext, clearance: number): Vec3 {
    const { mode, assist, colliders } = context;
    const { position } = this;
    const target = { x: 0, y: 0, z: 0 };

    if (this.phase === 'takeoff') {
      target.y = Math.min(mode.up, 1);
    } else {
      const amount = this.phase === 'landing' ? 0.3 : 1;
      // Así, en diagonal no va más rápido que en línea recta.
      const length = Math.max(1, Math.hypot(input.forward, input.right));
      const forward = (input.forward / length) * mode.speed * amount;
      const right = (input.right / length) * mode.speed * amount;
      target.x = -Math.sin(this.yaw) * forward + Math.cos(this.yaw) * right;
      target.z = -Math.cos(this.yaw) * forward - Math.sin(this.yaw) * right;
      if (this.phase === 'landing') target.y = clearance > 1 ? -Math.min(mode.down, 1) : -0.4;
      else target.y = input.throttle * (input.throttle > 0 ? mode.up : mode.down);
    }

    if (assist && this.phase === 'flying') {
      for (const collider of colliders) {
        if (collider.type === 'ring') continue; // Si no, frenaría al pasar por el medio.
        const { distance, normal } = surfaceOf(collider, position);
        const gap = distance - DRONE_RADIUS;
        if (gap > BRAKE_RANGE) continue;
        const allowed = Math.max(0, gap - MIN_CLEARANCE) * 0.9;
        const toward = -dot(target, normal);
        if (toward > allowed) addScaled(target, normal, toward - allowed);
      }
    }

    // Frena suave antes del borde y del techo. Si ya los pasó, vuelve despacio.
    const edge = assist ? ASSIST_LIMIT : PARK_LIMIT;
    const toEdge = (room: number) => Math.max(-mode.speed, room * 0.8);
    target.x = clamp(target.x, -toEdge(edge + position.x), toEdge(edge - position.x));
    target.z = clamp(target.z, -toEdge(edge + position.z), toEdge(edge - position.z));
    target.y = Math.min(target.y, Math.max(-mode.down, this.headroom(assist) * 1.5));
    return target;
  }

  /** Lo que falta para llegar al límite de altura. Con ayudas, se mide desde el suelo. */
  protected headroom(assist: boolean): number {
    const { x, y, z } = this.position;
    return assist ? ASSIST_CEILING + this.ground(x, z) - y : CEILING - y;
  }

  protected fall(dt: number, { colliders }: FlightContext): void {
    const { position, velocity } = this;
    velocity.y -= GRAVITY * dt;
    this.tumble += Math.min(8, this.speed * 2 + Math.abs(velocity.y)) * dt;
    addScaled(position, velocity, dt);
    this.keepInsidePark();
    resolveCollisions(position, velocity, DRONE_RADIUS, colliders, 0.3, () => undefined);
    if (position.y < DRONE_RADIUS) {
      position.y = DRONE_RADIUS;
      velocity.y = velocity.y < -0.5 ? -velocity.y * 0.3 : 0;
      velocity.x *= 0.9;
      velocity.z *= 0.9;
    }
  }

  protected keepInsidePark(): void {
    for (const axis of ['x', 'z'] as const) {
      if (Math.abs(this.position[axis]) <= PARK_LIMIT) continue;
      this.position[axis] = Math.sign(this.position[axis]) * PARK_LIMIT;
      this.velocity[axis] = 0;
    }
  }

  protected clearance(colliders: readonly Collider[]): number {
    const bottom = this.position.y - DRONE_RADIUS;
    return bottom - surfaceHeight(colliders, this.position.x, this.position.z, bottom + 0.05);
  }

  private saveSafePoint(dt: number, colliders: readonly Collider[]): void {
    this.safeTime += dt;
    if (this.phase !== 'flying' || this.safeTime < 0.5 || this.height < 0.8) return;
    this.safeTime = 0;
    if (colliders.some((c) => surfaceOf(c, this.position).distance < DRONE_RADIUS + 1)) return;
    this.safe = { position: { ...this.position }, yaw: this.yaw };
  }

  private startTakeoff(): void {
    this.takeoffTarget = this.position.y + TAKEOFF_HEIGHT;
    this.setPhase('takeoff');
    this.events.push('takeoff');
  }

  protected setPhase(phase: FlightPhase): void {
    this.phase = phase;
    this.phaseTime = 0;
    this.holdTime = 0;
  }

  /** Mueve el drone sin que cuente como recorrido. */
  protected place(position: Vec3, yaw: number): void {
    this.position = { ...position };
    this.previous = { ...position };
    this.yaw = this.previousYaw = yaw;
    this.velocity = { x: 0, y: 0, z: 0 };
    this.tiltAccel = { x: 0, y: 0, z: 0 };
    this.yawVelocity = 0;
    this.tumble = 0;
  }
}

/** Convierte el tiempo entre cuadros en pasos fijos, para que la física no dependa de los fps. */
export class FixedStepper {
  private pending = 0;

  /** Devuelve qué parte del siguiente paso ya pasó (de 0 a 1), para dibujar suave. */
  advance(seconds: number, step: () => void): number {
    this.pending += Math.min(seconds, 0.1);
    while (this.pending >= STEP - 1e-9) {
      step();
      this.pending -= STEP;
    }
    return clamp(this.pending / STEP, 0, 1);
  }
}
