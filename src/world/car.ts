import * as THREE from 'three';
import { CarModel } from '../sim/carModel';
import { DRONE_RADIUS, type FlightModel } from '../sim/flightModel';
import { plain } from './materials';
import { mergeParts } from './merge';

const WHEEL = 0.095;
const MAX_STEER = 0.5;

/** Carrito todoterreno genérico, de unos 0,75 m de largo. Mira hacia -z. */
export class CarView {
  readonly group = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];
  private readonly steering: THREE.Group[] = [];
  private readonly flag = new THREE.Group();
  private time = 0;

  constructor() {
    const yellow = plain(0xffb71b, 0.25);
    const blue = plain(0x1f62c9, 0.3);
    const dark = plain(0x23292f, 0.6);
    const glass = plain(0x7cc4e8, 0.08, 0.3);
    const metal = plain(0xc3ccd3, 0.25, 0.6);
    const lamp = new THREE.MeshBasicMaterial({ color: 0xfffbe0 });
    const brake = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // Carrocería: el perfil visto de costado, con bordes redondeados. En la forma, x va hacia atrás.
    const profile = (points: number[][], width: number, bevel: number) =>
      new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z!, y!))), {
        depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3,
      }).translate(0, 0, -width / 2).rotateY(-Math.PI / 2);
    add(this.group, profile(
      [[-0.33, -0.15], [-0.34, -0.08], [-0.28, -0.045], [-0.1, -0.02], [0.3, -0.01], [0.33, -0.05], [0.33, -0.15]], 0.24, 0.02,
    ), yellow);
    // Cabina con vidrios, y el techo arriba.
    add(this.group, profile([[-0.13, -0.02], [-0.03, 0.12], [0.15, 0.12], [0.21, -0.01]], 0.2, 0.012), glass);
    add(this.group, new THREE.BoxGeometry(0.24, 0.025, 0.21), yellow, 0, 0.14, 0.06);
    for (const x of [-0.055, 0.055]) {
      add(this.group, new THREE.BoxGeometry(0.035, 0.006, 0.2), blue, x, 0.155, 0.06);
      add(this.group, new THREE.BoxGeometry(0.035, 0.006, 0.18), blue, x, -0.012, -0.2).rotation.x = 0.13;
    }
    // Paragolpes, faros y luces de atrás.
    add(this.group, new THREE.BoxGeometry(0.3, 0.05, 0.04), dark, 0, -0.15, -0.37);
    add(this.group, new THREE.BoxGeometry(0.3, 0.05, 0.04), dark, 0, -0.15, 0.365);
    add(this.group, new THREE.BoxGeometry(0.2, 0.05, 0.5), dark, 0, -0.17, 0);
    for (const side of [-1, 1]) {
      add(this.group, new THREE.SphereGeometry(0.032, 12, 8), lamp, side * 0.09, -0.085, -0.352);
      add(this.group, new THREE.BoxGeometry(0.06, 0.03, 0.012), brake, side * 0.09, -0.06, 0.352);
      // Guardabarros.
      for (const z of [-0.225, 0.225]) add(this.group, new THREE.BoxGeometry(0.1, 0.02, 0.23), blue, side * 0.185, -0.07, z);
      add(this.group, new THREE.CylinderGeometry(0.008, 0.008, 0.11, 6), metal, side * 0.1, 0.03, 0.31);
    }
    add(this.group, new THREE.BoxGeometry(0.32, 0.014, 0.09), blue, 0, 0.09, 0.32);

    const axle = -DRONE_RADIUS + WHEEL;
    const tire = new THREE.CylinderGeometry(WHEEL, WHEEL, 0.085, 20).rotateZ(Math.PI / 2);
    const rim = new THREE.CylinderGeometry(0.05, 0.05, 0.092, 12).rotateZ(Math.PI / 2);
    for (const z of [-0.225, 0.225]) {
      for (const side of [-1, 1]) {
        const mount = new THREE.Group();
        const wheel = new THREE.Group();
        mount.position.set(side * 0.19, axle, z);
        add(wheel, tire, dark);
        add(wheel, rim, metal);
        add(wheel, new THREE.BoxGeometry(0.097, 0.085, 0.02), yellow);
        // Tacos: hacen que se note que la rueda gira.
        for (let i = 0; i < 10; i++) {
          const angle = (i / 10) * Math.PI * 2;
          add(wheel, new THREE.BoxGeometry(0.088, 0.016, 0.022), dark, 0, Math.sin(angle) * WHEEL, Math.cos(angle) * WHEEL)
            .rotation.x = -angle + Math.PI / 2;
        }
        mount.add(wheel);
        this.group.add(mount);
        this.wheels.push(wheel);
        if (z < 0) this.steering.push(mount);
      }
    }

    // Antena con banderita.
    this.flag.position.set(0.11, 0, 0.27);
    add(this.flag, new THREE.CylinderGeometry(0.004, 0.005, 0.36, 6), dark, 0, 0.18, 0);
    const pennant = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.13, 0.04), new THREE.Vector2(0, 0.08)]);
    add(this.flag, new THREE.ExtrudeGeometry(pennant, { depth: 0.006, bevelEnabled: false }).rotateY(-Math.PI / 2),
      plain(0xff4d6d, 0.5), 0, 0.28, 0);
    this.group.add(this.flag);

    mergeParts(this.group);
    this.group.rotation.order = 'YXZ';
  }

  update(model: FlightModel, position: THREE.Vector3, yaw: number, seconds: number): void {
    if (!(model instanceof CarModel)) return;
    const { pitch, roll } = model.tilt;
    this.group.position.copy(position);
    this.group.position.y += 0.02;
    this.group.rotation.set(pitch, yaw, roll);
    for (const mount of this.steering) mount.rotation.y = model.steering * MAX_STEER;
    for (const wheel of this.wheels) wheel.rotation.x -= (model.forwardSpeed / WHEEL) * seconds;
    this.time += seconds * (2 + model.speed);
    this.flag.rotation.x = Math.min(0.5, model.speed * 0.03) + Math.sin(this.time * 2) * 0.05;
  }
}
