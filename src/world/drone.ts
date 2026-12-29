import * as THREE from 'three';
import { DRONE_RADIUS, type FlightModel } from '../sim/flightModel';
import { mergeParts } from './merge';

/** Drone genérico hecho con formas simples. Las luces blancas marcan el frente. */
export class DroneView {
  readonly group = new THREE.Group();
  private readonly props: THREE.Object3D[] = [];
  private readonly discs: THREE.Mesh[] = [];
  private spin = 0;

  constructor() {
    const gray = new THREE.MeshStandardMaterial({ color: 0x8b98a5, roughness: 0.32 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x35404a, roughness: 0.4 });
    const blade = new THREE.MeshBasicMaterial({ color: 0x222a31 });
    const front = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const back = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      this.group.add(mesh);
      return mesh;
    };

    add(new THREE.BoxGeometry(0.2, 0.11, 0.4), gray, 0, 0, 0);
    add(new THREE.BoxGeometry(0.14, 0.04, 0.26), dark, 0, 0.07, 0.03);
    add(new THREE.SphereGeometry(0.055, 12, 8), dark, 0, -0.04, -0.22);

    const armGeometry = new THREE.BoxGeometry(0.3, 0.04, 0.05);
    const motorGeometry = new THREE.CylinderGeometry(0.035, 0.04, 0.09, 10);
    const legGeometry = new THREE.BoxGeometry(0.03, DRONE_RADIUS, 0.03);
    const bladeGeometry = new THREE.BoxGeometry(0.3, 0.008, 0.025);
    const lightGeometry = new THREE.SphereGeometry(0.025, 8, 6);

    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        const arm = add(armGeometry, gray, x * 0.18, 0.01, z * 0.17);
        arm.rotation.y = -x * z * 0.5;
        add(motorGeometry, dark, x * 0.3, 0.04, z * 0.24);
        add(legGeometry, dark, x * 0.3, -DRONE_RADIUS / 2, z * 0.24);
        add(lightGeometry, z < 0 ? front : back, x * 0.3, 0.02, z * 0.29);
        this.props.push(add(bladeGeometry, blade, x * 0.3, 0.095, z * 0.24));
      }
    }
    mergeParts(this.group, new Set(this.props));

    // Al girar rápido, las hélices se ven como un disco translúcido.
    const blur = new THREE.MeshBasicMaterial({
      color: 0x222a31, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
    });
    const discGeometry = new THREE.CircleGeometry(0.15, 28).rotateX(-Math.PI / 2);
    for (const prop of this.props) {
      const disc = new THREE.Mesh(discGeometry, blur);
      disc.position.copy(prop.position);
      this.discs.push(disc);
      this.group.add(disc);
    }
    this.group.rotation.order = 'YXZ';
  }

  update(model: FlightModel, position: THREE.Vector3, yaw: number, seconds: number): void {
    const { pitch, roll } = model.tilt;
    const crashed = model.phase === 'crashed';
    this.group.position.copy(position);
    this.group.rotation.set(
      crashed ? pitch + model.tumble * 0.6 : pitch,
      yaw,
      crashed ? roll + model.tumble : roll,
    );
    const spinning = model.phase !== 'landed' && !crashed;
    if (spinning) this.spin += seconds * 38;
    for (const disc of this.discs) disc.visible = spinning;
    this.props.forEach((prop, i) => {
      prop.rotation.y = (i % 2 ? 1 : -1) * this.spin + i;
    });
  }
}
