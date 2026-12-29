import { addScaled, resolveCollisions, surfaceHeight, surfaceOf, type Collider } from './collisions';
import type { ModeId } from './flightModes';
import {
  ASSIST_CEILING, ASSIST_LIMIT, CEILING, CRASH_SPEED, DRONE_RADIUS, FlightModel, PARK_LIMIT,
  type FlightContext, type FlightInput,
} from './flightModel';

interface PlaneLimits {
  /** Velocidades en m/s: para despegar, sin tocar el acelerador y a fondo. */
  lift: number;
  cruise: number;
  top: number;
}

/** Ajustadas a mano: es un avión de juguete, no la copia de uno real. */
export const PLANE_LIMITS: Record<ModeId, PlaneLimits> = {
  peque: { lift: 3, cruise: 4, top: 5 },
  c: { lift: 4, cruise: 6.5, top: 8.5 },
  n: { lift: 5, cruise: 9, top: 12.5 },
  s: { lift: 5.5, cruise: 12, top: 17 },
};

const GRAVITY = 9.81;
/** Segundos para llegar a la velocidad máxima sobre las ruedas. */
const RUN_UP = 2.4;
const REVERSE_SPEED = 1.5;
const BRAKING = 5;
const ROLLING_DRAG = 0.9;
const GROUND_TURN = 1.7;
/** Agarre de las ruedas (m/s²): a más velocidad, dobla menos. */
const GRIP = 6;
const MAX_PITCH = 0.55;
const MAX_BANK = 0.95;
const MAX_TURN = 1.5;
const MAX_DEFLECTION = 0.25;
/** Un golpe contra algo, o una caída, más fuerte que esto lo rompe. */
const PLANE_CRASH_SPEED = CRASH_SPEED * 1.5;
/** Altura (m) que busca solo el avión de Peque: la de los aros. */
const EASY_HEIGHT = 2.5;

const blend = (dt: number, time: number) => 1 - Math.exp(-dt / time);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * Avión de ala fija con ruedas. Sin velocidad no hay sustentación: en el suelo anda como un carrito
 * y, si en el aire va muy lento, baja planeando.
 * En fase `landed` está sobre las ruedas, quieto o andando.
 */
export class PlaneModel extends FlightModel {
  /** Velocidad hacia donde apunta la nariz. Es negativa en marcha atrás. */
  forwardSpeed = 0;
  /** Giro de la rueda de adelante, de -1 (derecha) a 1 (izquierda). */
  steering = 0;
  private pitch = 0;
  private bank = 0;
  private engine = 0;
  private onWheels = true;
  /** Da la vuelta por el borde: -1 a la izquierda, 1 a la derecha y 0 si no hace falta. */
  private returning = 0;
  /** Velocidad con la que reaparece en el aire. */
  private safeSpeed = 4;

  override get tilt(): { pitch: number; roll: number } {
    return { pitch: this.pitch, roll: -this.bank };
  }

  override get spinning(): boolean {
    return this.phase !== 'crashed' && (this.phase !== 'landed' || this.engine > 0.05 || Math.abs(this.forwardSpeed) > 0.3);
  }

  /** El juego se pausa, pero al volver tiene que conservar la velocidad para no caerse. */
  override stop(): void {}

  /** En el suelo acelera y despega solo. En el aire, baja a aterrizar. */
  override toggleFlight(): void {
    if (this.phase === 'landed') {
      this.setPhase('takeoff');
      this.events.push('takeoff');
    } else if (this.phase === 'takeoff' && this.onWheels) this.setPhase('landed');
    else if (this.phase === 'flying') this.setPhase('landing');
    else if (this.phase === 'landing') this.setPhase('flying');
  }

  override reset(): void {
    super.reset();
    this.settle(0);
  }

  /** Desde el aire vuelve al último lugar con camino libre. Desde el suelo, a la plataforma. */
  override respawn(): void {
    if (this.phase === 'landed') {
      this.place({ x: 0, y: DRONE_RADIUS, z: 0 }, 0);
      this.settle(0);
    } else {
      this.place(this.safe.position, this.safe.yaw);
      this.settle(this.safeSpeed);
      this.setPhase('flying');
    }
    this.events.push('respawn');
  }

  private settle(speed: number): void {
    this.forwardSpeed = speed;
    this.pitch = this.bank = this.engine = this.steering = 0;
    this.onWheels = speed === 0;
    this.returning = 0;
  }

  override step(dt: number, input: FlightInput, context: FlightContext): void {
    this.previous = { ...this.position };
    this.previousYaw = this.yaw;
    this.phaseTime += dt;
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    if (this.phase === 'crashed') {
      this.fall(dt, context);
      if (this.phaseTime >= 2) this.respawn();
      return;
    }

    const limits = PLANE_LIMITS[context.mode.id];
    if (this.phase === 'landing' && input.throttle > 0.5) this.setPhase('flying');
    if (this.onWheels) this.roll(dt, input, context, limits);
    else this.glide(dt, input, context, limits);
    this.move(dt, context, limits);
  }

  /** Sobre las ruedas: acelera, frena y dobla como un carrito. */
  private roll(dt: number, input: FlightInput, { assist }: FlightContext, { lift, top }: PlaneLimits): void {
    const throttle = this.phase === 'takeoff' ? 1 : input.throttle;
    this.engine += (Math.max(0, throttle) - this.engine) * blend(dt, 0.3);

    const speed = this.forwardSpeed;
    if (throttle > 0) {
      const target = top * throttle;
      const change = speed < 0 ? BRAKING : speed < target ? top / RUN_UP : -ROLLING_DRAG;
      this.forwardSpeed += clamp(target - speed, -Math.abs(change) * dt, Math.abs(change) * dt);
    } else if (throttle < 0) {
      const change = (speed > 0 ? BRAKING : 1.5) * -throttle * dt;
      this.forwardSpeed = Math.max(speed - change, Math.min(speed, REVERSE_SPEED * throttle));
    } else {
      this.forwardSpeed -= clamp(speed, -ROLLING_DRAG * dt, ROLLING_DRAG * dt);
    }

    // Sirven los dos sticks: para manejar, lo natural es usar cualquiera.
    const steer = -clamp(input.yaw + input.right, -1, 1);
    this.steering += (steer - this.steering) * blend(dt, 0.1);
    const grip = Math.min(GROUND_TURN, GRIP / Math.max(1, Math.abs(this.forwardSpeed)));
    this.yaw += this.steering * grip * clamp(this.forwardSpeed / 1.5, -1, 1) * dt;
    this.bank += (0 - this.bank) * blend(dt, 0.12);

    const pull = Math.max(0, -input.forward);
    const enough = this.forwardSpeed >= lift;
    this.pitch += ((enough ? 0.12 * pull : 0) - this.pitch) * blend(dt, 0.15);
    // Con velocidad de sobra se levanta solo. Antes, hay que pedirlo.
    const eager = assist || this.phase === 'takeoff' || pull > 0.2;
    if (this.forwardSpeed >= lift * (eager ? 1.05 : 1.4) && throttle > 0) {
      this.onWheels = false;
      this.pitch = 0.2;
      if (this.phase === 'landed') {
        this.setPhase('flying');
        this.events.push('takeoff');
      }
    }
  }

  private glide(dt: number, input: FlightInput, context: FlightContext, { lift, cruise, top }: PlaneLimits): void {
    const { assist } = context;
    const landing = this.phase === 'landing';
    const takeoff = this.phase === 'takeoff';
    if (takeoff && this.height > EASY_HEIGHT) this.setPhase('flying');

    const throttle = takeoff ? 1 : landing ? -1 : input.throttle;
    const target = throttle >= 0 ? cruise + (top - cruise) * throttle : cruise + (cruise - lift * 0.8) * throttle;
    this.engine += ((throttle >= 0 ? 0.6 + 0.4 * throttle : 0.6 * (1 + throttle)) - this.engine) * blend(dt, 0.3);
    this.forwardSpeed += (target - this.forwardSpeed) * blend(dt, 0.9);
    this.forwardSpeed -= GRAVITY * 0.2 * Math.sin(this.pitch) * dt;

    // Como en un avión real: el stick hacia atrás sube la nariz.
    let pitch = -input.forward * MAX_PITCH;
    if (takeoff) pitch = 0.35;
    else if (landing) pitch = this.height > 1 ? -0.16 : 0.04;
    else if (assist && input.forward === 0 && input.throttle >= 0 && this.height < EASY_HEIGHT) {
      pitch = Math.min(0.35, (EASY_HEIGHT - this.height) * 0.5);
    }
    const room = (assist ? ASSIST_CEILING : CEILING) - this.position.y;
    pitch = Math.min(pitch, clamp(room * 0.25, -0.25, MAX_PITCH));
    // Peque no se clava contra el suelo.
    if (assist && !landing) pitch = Math.max(pitch, -Math.max(0, this.height - 0.6) * 0.3);

    let bank = clamp(input.right * MAX_BANK + input.yaw * 0.6, -MAX_BANK, MAX_BANK);
    if (assist) {
      const away = this.avoid(context.colliders);
      bank = clamp(bank + away.bank, -MAX_BANK, MAX_BANK);
      pitch = clamp(pitch + away.pitch, -MAX_PITCH, MAX_PITCH);
    }
    bank = this.turnBack(assist ? ASSIST_LIMIT : PARK_LIMIT) ?? bank;

    this.pitch += (pitch - this.pitch) * blend(dt, 0.28);
    this.bank += (bank - this.bank) * blend(dt, 0.22);
    this.steering = -clamp(input.yaw + input.right, -1, 1);
    const turn = (GRAVITY * Math.tan(this.bank)) / Math.max(2, this.forwardSpeed);
    this.yaw -= clamp(turn, -MAX_TURN, MAX_TURN) * dt;
  }

  /** Cerca del borde da la vuelta solo: un avión no puede frenar y quedarse quieto. */
  private turnBack(limit: number): number | null {
    const { x, z } = this.position;
    // Lo que ocupa la curva, más lo que avanza mientras se inclina. En diagonal hay que girar más.
    const diagonal = Math.abs(Math.sin(2 * this.yaw));
    const curve = this.forwardSpeed ** 2 / (GRAVITY * Math.tan(MAX_BANK));
    const radius = curve * (1.1 + 0.7 * diagonal) + this.forwardSpeed * 0.45 + 1;
    const outward = (place: number, direction: number) =>
      limit - Math.abs(place) < radius && place * direction > 0 && Math.abs(direction) > 0.05;
    if (this.returning === 0) {
      if (!outward(x, -Math.sin(this.yaw)) && !outward(z, -Math.cos(this.yaw))) return null;
      // Positivo si el centro del parque queda a la izquierda.
      const left = x * Math.cos(this.yaw) - z * Math.sin(this.yaw);
      this.returning = left > 0 ? -1 : 1;
    }
    // Sigue girando para el mismo lado hasta mirar hacia adentro: así no se mete en la otra esquina.
    const inward = (x * Math.sin(this.yaw) + z * Math.cos(this.yaw)) / Math.max(1, Math.hypot(x, z));
    if (inward > 0.5) this.returning = 0;
    return this.returning === 0 ? null : this.returning * MAX_BANK;
  }

  /** Ayuda de Peque: se aparta de lo que tiene adelante. */
  private avoid(colliders: readonly Collider[]): { bank: number; pitch: number } {
    const result = { bank: 0, pitch: 0 };
    const reach = this.forwardSpeed * 0.9;
    const [fx, fz] = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    const { x, y, z } = this.position;
    for (const time of [0.4, 1]) {
      const probe = { x: x + fx * reach * time, y, z: z + fz * reach * time };
      for (const collider of colliders) {
        if (collider.type === 'ring') continue;
        const { distance, normal } = surfaceOf(collider, probe);
        const urgency = 1 - (distance - DRONE_RADIUS) / 1.5;
        if (urgency <= 0) continue;
        const right = normal.x * Math.cos(this.yaw) - normal.z * Math.sin(this.yaw);
        result.bank += (right < 0 ? -1 : 1) * Math.min(1, urgency);
        if (normal.y > 0.4) result.pitch += 0.4 * Math.min(1, urgency);
      }
    }
    return result;
  }

  private move(dt: number, { assist, colliders }: FlightContext, { lift, cruise }: PlaneLimits): void {
    const { position, velocity } = this;
    const flat = Math.cos(this.pitch) * this.forwardSpeed;
    velocity.x = -Math.sin(this.yaw) * flat;
    velocity.z = -Math.cos(this.yaw) * flat;
    if (this.onWheels) {
      velocity.y = 0;
    } else {
      // Cuando le falta velocidad, le falta sustentación y se hunde.
      const lack = clamp(1 - this.forwardSpeed / lift, 0, 1);
      const climb = Math.sin(this.pitch) * this.forwardSpeed - lack * 9;
      velocity.y += (climb - velocity.y) * blend(dt, 0.15);
    }

    addScaled(position, velocity, dt);
    const edge = Math.max(Math.abs(position.x), Math.abs(position.z)) > PARK_LIMIT;
    this.keepInsidePark();
    if (edge && this.onWheels) this.forwardSpeed = 0;

    let impact = 0;
    let wall = false;
    resolveCollisions(position, velocity, DRONE_RADIUS, colliders, 0.3, (speed, normal, collider) => {
      // Tocar un techo plano con las ruedas no es un choque: es el piso.
      if (collider.type !== 'capsule' && normal.y > 0.7) return;
      impact = Math.max(impact, speed);
      wall = true;
    });
    if (wall) this.bounce();

    const bottom = position.y - DRONE_RADIUS;
    const floor = surfaceHeight(colliders, position.x, position.z, bottom + 0.15);
    const falling = this.previous.y > position.y ? (this.previous.y - position.y) / dt : 0;
    if (this.onWheels) {
      if (bottom > floor + 0.08) {
        // Se terminó el techo: sigue en el aire, y si va lento se hunde.
        this.onWheels = false;
        this.setPhase('flying');
      } else position.y = floor + DRONE_RADIUS;
    } else if (bottom <= floor + 0.005 && velocity.y <= 0) {
      position.y = floor + DRONE_RADIUS;
      if (falling > PLANE_CRASH_SPEED) impact = Math.max(impact, falling);
      this.touchDown();
    }

    if (impact > PLANE_CRASH_SPEED && !assist) {
      this.setPhase('crashed');
      this.events.push('crash');
      return;
    }
    if (impact > 0.4 && this.bumpCooldown === 0) {
      this.bumpCooldown = 0.3;
      this.events.push('bump');
    }
    this.rememberSafePoint(dt, colliders, cruise);
  }

  /** Después de un golpe sigue hacia donde rebotó, más lento. */
  private bounce(): void {
    const { velocity } = this;
    const along = -velocity.x * Math.sin(this.yaw) - velocity.z * Math.cos(this.yaw);
    if (this.onWheels) {
      this.forwardSpeed = along;
      if (this.phase === 'takeoff') this.setPhase('landed');
      return;
    }
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed > 0.5) {
      const turn = Math.atan2(-velocity.x, -velocity.z) - this.yaw;
      // Solo se desvía un poco por golpe: darse vuelta de una vez marearía.
      this.yaw += clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -MAX_DEFLECTION, MAX_DEFLECTION);
    }
    this.forwardSpeed = Math.max(0.5, speed);
  }

  private touchDown(): void {
    this.onWheels = true;
    this.returning = 0;
    this.velocity.y = 0;
    this.setPhase('landed');
    this.events.push('landed');
  }

  /** Solo sirve un lugar con camino libre adelante. Si no, volvería a chocar enseguida. */
  private rememberSafePoint(dt: number, colliders: readonly Collider[], cruise: number): void {
    this.safeSpeed = cruise;
    this.safeTime += dt;
    if (this.phase !== 'flying' || this.safeTime < 0.5 || this.height < 1.2) return;
    this.safeTime = 0;
    const { x, y, z } = this.position;
    for (let ahead = 0; ahead <= cruise * 2.5; ahead += 1.5) {
      const spot = { x: x - Math.sin(this.yaw) * ahead, y, z: z - Math.cos(this.yaw) * ahead };
      if (Math.max(Math.abs(spot.x), Math.abs(spot.z)) > PARK_LIMIT) return;
      if (colliders.some((c) => c.type !== 'ring' && surfaceOf(c, spot).distance < DRONE_RADIUS + 1)) return;
    }
    this.safe = { position: { x, y, z }, yaw: this.yaw };
  }
}
