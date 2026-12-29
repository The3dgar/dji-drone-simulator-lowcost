import { addScaled, dot, isFar, resolveCollisions, slopeAt, surfaceHeight, surfaceOf, type Collider } from './collisions';
import type { ModeId } from './flightModes';
import {
  ASSIST_LIMIT, DRONE_RADIUS, FlightModel, type FlightContext, type FlightInput,
} from './flightModel';

interface CarLimits {
  /** Velocidad máxima (m/s) hacia adelante y hacia atrás. */
  top: number;
  reverse: number;
  /** Fuerza del motor (m/s²). Alcanza para subir las montañas en todos los modos. */
  power: number;
}

/** Ajustadas a mano: es un carrito de juguete. En C, N y S le gana a todos los que persiguen. */
export const CAR_LIMITS: Record<ModeId, CarLimits> = {
  peque: { top: 4, reverse: 2, power: 4.5 },
  c: { top: 7, reverse: 3, power: 5 },
  n: { top: 9.5, reverse: 3.5, power: 6 },
  s: { top: 12, reverse: 4, power: 7.5 },
};

const GRAVITY = 9.81;
/** Parte de la gravedad que se nota en las subidas y bajadas. */
const HILL = 0.5;
const BRAKING = 14;
/** Lo que frena solo al soltar todo. También lo deja quieto en una subida suave. */
const ROLLING_DRAG = 3;
const TURN = 2.3;
/** Agarre de las ruedas (m/s²): a más velocidad, dobla menos. */
const GRIP = 15;
const BODY_RADIUS = 0.36;
/** El choque se mide un poco por encima del centro, para no engancharse con los bordes bajos. */
const BODY_LIFT = 0.1;
/** Si el suelo baja menos que esto en un paso, las ruedas siguen apoyadas. */
const SUSPENSION = 0.04;
const HARD_LANDING = 3.5;

const blend = (dt: number, time: number) => 1 - Math.exp(-dt / time);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Carrito a control remoto. Siempre está en fase `landed`: no despega ni se rompe, pero puede saltar en las lomas. */
export class CarModel extends FlightModel {
  /** Giro de las ruedas de adelante, de -1 (derecha) a 1 (izquierda). */
  steering = 0;
  /** Lo que tardan (s) las ruedas en dejar de patinar de costado en cada lugar. */
  slide: (x: number, z: number) => number = () => 0.05;
  /** Está en el aire, después de un salto. */
  airborne = false;
  /** Cuánto se está usando el motor, de 0 a 1. */
  engine = 0;
  private pitch = 0;
  private roll = 0;
  private lean = 0;
  private squat = 0;
  private known: readonly Collider[] = [];
  private solid: readonly Collider[] = [];

  /** Velocidad hacia donde apunta. Es negativa en marcha atrás. */
  get forwardSpeed(): number {
    return -this.velocity.x * Math.sin(this.yaw) - this.velocity.z * Math.cos(this.yaw);
  }

  override get tilt(): { pitch: number; roll: number } {
    return { pitch: this.pitch + this.squat, roll: this.roll + this.lean };
  }

  override get spinning(): boolean {
    return false;
  }

  override get height(): number {
    // Las lomas chicas no cuentan: solo si de verdad está saltando.
    return this.airborne ? super.height : 0;
  }

  override toggleFlight(): void {
    this.events.push('horn');
  }

  override reset(): void {
    super.reset();
    this.settle();
  }

  /** Vuelve a la plataforma. */
  override respawn(): void {
    this.place({ x: 0, y: DRONE_RADIUS + this.ground(0, 0), z: 0 }, 0);
    this.settle();
    this.events.push('respawn');
  }

  private settle(): void {
    this.steering = this.engine = this.pitch = this.roll = this.lean = this.squat = 0;
    this.airborne = false;
  }

  override step(dt: number, input: FlightInput, { mode, assist, colliders }: FlightContext): void {
    this.previous = { ...this.position };
    this.previousYaw = this.yaw;
    this.phaseTime += dt;
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);

    // Sirven las flechas, W/A/S/D o cualquiera de los dos sticks.
    const pedal = clamp(input.throttle + input.forward, -1, 1);
    const wheel = -clamp(input.yaw + input.right, -1, 1);
    this.engine += (Math.abs(pedal) - this.engine) * blend(dt, 0.15);
    this.steering += (wheel - this.steering) * blend(dt, 0.09);
    this.drive(dt, pedal, CAR_LIMITS[mode.id]);
    if (assist) this.brakeNearObstacles(colliders);
    this.move(dt, assist, colliders);
  }

  private drive(dt: number, pedal: number, { top, reverse, power }: CarLimits): void {
    const { velocity, position } = this;
    // La velocidad de costado se pierde de a poco: si el suelo es resbaloso, derrapa.
    let speed = this.forwardSpeed;
    const right = velocity.x * Math.cos(this.yaw) - velocity.z * Math.sin(this.yaw);
    if (this.airborne) return;

    const slope = slopeAt(this.ground, position.x, position.z);
    const uphill = -slope.x * Math.sin(this.yaw) - slope.z * Math.cos(this.yaw);
    speed -= GRAVITY * HILL * (uphill / Math.hypot(1, uphill)) * dt;
    const before = speed;
    if (pedal !== 0) {
      const target = pedal > 0 ? top * pedal : reverse * pedal;
      const braking = speed * pedal < 0;
      // Cerca de la máxima acelera menos, y si se pasó en una bajada frena suave.
      const over = speed * pedal > 0 && Math.abs(speed) > Math.abs(target);
      const change = braking ? BRAKING * Math.abs(pedal) : over ? ROLLING_DRAG * 1.5 : power;
      speed += clamp(target - speed, -change * dt, change * dt);
    } else speed -= clamp(speed, -ROLLING_DRAG * dt, ROLLING_DRAG * dt);

    const turn = Math.min(TURN, GRIP / Math.max(1, Math.abs(speed)));
    const yawRate = this.steering * turn * clamp(speed / 1.8, -1, 1);
    // Primero gira y después reparte la velocidad: así, lo que sobra de costado es el derrape.
    const [vx, vz] = [
      -Math.sin(this.yaw) * speed + Math.cos(this.yaw) * right,
      -Math.cos(this.yaw) * speed - Math.sin(this.yaw) * right,
    ];
    this.yaw += yawRate * dt;
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const along = -vx * sin - vz * cos;
    const aside = (vx * cos - vz * sin) * Math.exp(-dt / this.slide(position.x, position.z));
    velocity.x = -sin * along + cos * aside;
    velocity.z = -cos * along - sin * aside;

    this.lean += (clamp(-yawRate * speed * 0.012, -0.12, 0.12) - this.lean) * blend(dt, 0.12);
    this.squat += (clamp(((speed - before) / dt) * 0.007, -0.09, 0.07) - this.squat) * blend(dt, 0.12);
  }

  /** Ayuda de Peque: llega despacio a las cosas. */
  private brakeNearObstacles(colliders: readonly Collider[]): void {
    for (const collider of this.solids(colliders)) {
      if (collider.type === 'ring' || isFar(collider, this.position, 1.8 + BODY_RADIUS)) continue;
      const { distance, normal } = surfaceOf(collider, this.position);
      const gap = distance - BODY_RADIUS;
      if (gap > 1.8 || normal.y > 0.7) continue;
      const toward = -dot(this.velocity, normal);
      const allowed = Math.max(0.5, gap * 2.2);
      if (toward > allowed) addScaled(this.velocity, { ...normal, y: 0 }, toward - allowed);
    }
  }

  /** Todo menos el suelo, que se resuelve con las ruedas. */
  private solids(colliders: readonly Collider[]): readonly Collider[] {
    if (this.known !== colliders) {
      this.known = colliders;
      this.solid = colliders.filter((c) => c.type !== 'terrain');
    }
    return this.solid;
  }

  private move(dt: number, assist: boolean, colliders: readonly Collider[]): void {
    const { position, velocity } = this;
    velocity.y -= GRAVITY * dt;
    addScaled(position, velocity, dt);
    this.keepInsidePark();
    if (assist) {
      for (const axis of ['x', 'z'] as const) {
        if (Math.abs(position[axis]) <= ASSIST_LIMIT) continue;
        position[axis] = Math.sign(position[axis]) * ASSIST_LIMIT;
        velocity[axis] = 0;
      }
    }

    let impact = 0;
    const falling = velocity.y;
    const body = { x: position.x, y: position.y + BODY_LIFT, z: position.z };
    resolveCollisions(body, velocity, BODY_RADIUS, this.solids(colliders), 0.35, (speed, normal) => {
      if (normal.y < 0.7) impact = Math.max(impact, speed);
    });
    // Un golpe lo mueve de costado, nunca hacia arriba ni hacia abajo del piso.
    position.x = body.x;
    position.z = body.z;
    position.y = Math.max(position.y, body.y - BODY_LIFT);
    velocity.y = Math.min(velocity.y, Math.max(falling, 1.5));

    const bottom = position.y - DRONE_RADIUS;
    const land = this.ground(position.x, position.z);
    const floor = Math.max(land, surfaceHeight(colliders, position.x, position.z, bottom + 0.15));
    const slope = floor > land ? { x: 0, z: 0 } : slopeAt(this.ground, position.x, position.z);
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    if (bottom <= floor + (this.airborne ? 0 : SUSPENSION)) {
      const rise = slope.x * velocity.x + slope.z * velocity.z;
      // Con velocidad, en la punta de una loma las ruedas se despegan.
      if (!this.airborne && bottom > floor && velocity.y > rise + 0.02) this.airborne = true;
      else {
        if (velocity.y < rise - HARD_LANDING) impact = Math.max(impact, 1);
        position.y = floor + DRONE_RADIUS;
        velocity.y = rise;
        this.airborne = false;
      }
    } else this.airborne = true;

    // En el aire, la nariz sigue el arco del salto.
    const pitch = this.airborne
      ? clamp(Math.atan2(velocity.y, Math.max(3, this.speed)) * 0.6, -0.5, 0.5)
      : Math.atan(-slope.x * sin - slope.z * cos);
    const roll = this.airborne ? 0 : Math.atan(slope.x * cos - slope.z * sin);
    this.pitch += (pitch - this.pitch) * blend(dt, this.airborne ? 0.3 : 0.06);
    this.roll += (roll - this.roll) * blend(dt, this.airborne ? 0.3 : 0.06);

    if (impact > 0.4 && this.bumpCooldown === 0) {
      this.bumpCooldown = 0.3;
      this.events.push('bump');
    }
  }
}
