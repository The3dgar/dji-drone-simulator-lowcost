import * as THREE from 'three';
import { FLAT, isFar, surfaceOf, type Collider, type Ground } from '../sim/collisions';

const CHASE_DISTANCE = 4.2;
const CHASE_HEIGHT = 1.5;
/** Lo más cerca (m) que pasa del suelo cuando atrás hay una subida. */
const GROUND_GAP = 0.8;
const GIMBAL_SPEED = 1; // rad/s

export type CameraView = 'chase' | 'fpv';

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.05, 500);
  view: CameraView = 'chase';
  /** Inclinación de la cámara del drone: de 0 (al frente) a -90° (hacia abajo). */
  gimbal = 0;
  /** La cámara saltó de lugar: el desenfoque no debe unir los dos puntos. */
  jumped = true;
  ground: Ground = FLAT;
  private followYaw = 0;
  private lift = CHASE_HEIGHT;
  private readonly desired = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();

  constructor() {
    this.camera.rotation.order = 'YXZ';
  }

  toggle(): void {
    this.view = this.view === 'chase' ? 'fpv' : 'chase';
    this.jumped = true;
  }

  /** Se ubica de inmediato detrás del drone, sin deslizarse. */
  snap(yaw: number): void {
    this.followYaw = yaw;
    this.jumped = true;
  }

  update(
    drone: THREE.Vector3,
    yaw: number,
    wheel: number,
    seconds: number,
    colliders: readonly Collider[],
    /** El carrito mira hacia donde apunta su nariz, y un poco más arriba. */
    nose: number | null = null,
  ): void {
    this.gimbal = THREE.MathUtils.clamp(this.gimbal + wheel * GIMBAL_SPEED * seconds, -Math.PI / 2, 0);
    this.followYaw += (yaw - this.followYaw) * (1 - Math.exp(-seconds / 0.25));

    if (this.view === 'fpv') {
      // Como un gimbal: sigue el giro del drone, pero no su inclinación.
      this.camera.position.set(drone.x - Math.sin(yaw) * 0.26, drone.y - 0.03, drone.z - Math.cos(yaw) * 0.26);
      if (nose !== null) this.camera.position.y += 0.12;
      this.camera.rotation.set(this.gimbal + (nose ?? 0), yaw, 0);
      return;
    }

    const [back, side] = [Math.cos(this.followYaw) * CHASE_DISTANCE, Math.sin(this.followYaw) * CHASE_DISTANCE];
    // Si atrás hay una subida, la cámara se levanta para no quedar enterrada.
    const land = Math.max(this.ground(drone.x + side, drone.z + back), this.ground(drone.x + side / 2, drone.z + back / 2));
    const lift = Math.max(CHASE_HEIGHT, land + GROUND_GAP - drone.y);
    this.lift += (lift - this.lift) * (this.jumped ? 1 : 1 - Math.exp(-seconds / 0.2));
    this.offset.set(side, this.lift, back);
    // Si algo tapa la vista, la cámara se acerca al drone.
    let amount = 1;
    for (let t = 0.2; t <= 1; t += 0.1) {
      this.desired.copy(drone).addScaledVector(this.offset, t);
      const blocked = colliders.some(
        (c) => c.type !== 'ring' && c.type !== 'terrain' && !isFar(c, this.desired, 0.25) && surfaceOf(c, this.desired).distance < 0.25,
      );
      if (blocked) {
        amount = Math.max(0.2, t - 0.1);
        break;
      }
    }
    const eye = this.camera.position.copy(drone).addScaledVector(this.offset, amount);
    eye.y = Math.max(eye.y, this.ground(eye.x, eye.z) + 0.3);
    this.camera.lookAt(drone.x, drone.y + 0.4, drone.z);
  }
}
