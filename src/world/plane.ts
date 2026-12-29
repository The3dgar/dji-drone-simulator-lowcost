import * as THREE from 'three';
import { DRONE_RADIUS, type FlightModel } from '../sim/flightModel';
import { PlaneModel } from '../sim/planeModel';
import { plain } from './materials';
import { mergeParts } from './merge';

const WHEEL = 0.055;
/** Lo máximo que se mueven el elevador, el timón y los alerones, en radianes. */
const MAX_DEFLECTION = 0.6;

/** Ala con bordes redondeados, vista desde arriba: x a lo ancho y z a lo largo. */
function wingGeometry(span: number, root: number, tip: number, thickness: number): THREE.BufferGeometry {
  const half = span / 2;
  const shape = new THREE.Shape([
    new THREE.Vector2(-half, -tip / 2), new THREE.Vector2(0, -root / 2), new THREE.Vector2(half, -tip / 2),
    new THREE.Vector2(half, tip / 2), new THREE.Vector2(0, root / 2), new THREE.Vector2(-half, tip / 2),
  ]);
  return new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.008, bevelSegments: 2,
  }).rotateX(Math.PI / 2).translate(0, thickness / 2, 0);
}

/** Avioncito genérico, del tamaño del drone: 0,9 m de punta a punta. Mira hacia -z. */
export class PlaneView {
  readonly group = new THREE.Group();
  private readonly propeller = new THREE.Group();
  private readonly noseGear = new THREE.Group();
  /** Superficies que se mueven, cada una desde su bisagra. */
  private readonly rudder = new THREE.Group();
  private readonly elevator = new THREE.Group();
  private readonly ailerons: THREE.Group[] = [];
  private readonly wheels: THREE.Object3D[] = [];
  private readonly disc: THREE.Mesh;
  private spin = 0;

  constructor() {
    const red = plain(0xe2382e, 0.28);
    const cream = plain(0xfff4dc, 0.32);
    const dark = plain(0x2c343b, 0.55);
    const glass = plain(0x4f93b8, 0.08, 0.3);
    const metal = plain(0xb9c2c9, 0.3, 0.6);
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // Fuselaje: radio en cada punto, de la nariz a la cola.
    const profile = [[0, -0.38], [0.06, -0.375], [0.085, -0.33], [0.095, -0.2], [0.095, -0.02], [0.07, 0.18], [0.035, 0.4], [0, 0.42]];
    const body = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), 18).rotateX(Math.PI / 2);
    // Se dibuja por los dos lados: así no importa hacia dónde quedaron las caras al girarlo.
    red.side = THREE.DoubleSide;
    add(this.group, body, red);
    add(this.group, new THREE.TorusGeometry(0.083, 0.012, 8, 20), cream, 0, 0, -0.31);
    add(this.group, new THREE.SphereGeometry(0.085, 16, 12), glass, 0, 0.065, -0.07).scale.set(0.75, 0.85, 1.5);
    add(this.group, wingGeometry(0.88, 0.21, 0.15, 0.022), cream, 0, 0.015, -0.08);
    for (const side of [-1, 1]) {
      add(this.group, wingGeometry(0.1, 0.17, 0.165, 0.026), red, side * 0.385, 0.015, -0.08);
    }
    add(this.group, wingGeometry(0.36, 0.12, 0.09, 0.016), cream, 0, 0.02, 0.33);
    // Elevador en dos partes, para dejar lugar al timón.
    this.elevator.position.set(0, 0.02, 0.385);
    for (const side of [-1, 1]) {
      add(this.elevator, new THREE.BoxGeometry(0.155, 0.013, 0.075), red, side * 0.1, 0, 0.04);
      const aileron = new THREE.Group();
      aileron.position.set(side * 0.26, 0.015, 0.008);
      add(aileron, new THREE.BoxGeometry(0.24, 0.014, 0.065), red, 0, 0, 0.034);
      this.ailerons.push(aileron);
    }

    const fin = new THREE.Shape([
      new THREE.Vector2(-0.1, 0), new THREE.Vector2(0.02, 0.17), new THREE.Vector2(0.06, 0.17), new THREE.Vector2(0.06, 0),
    ]);
    const finGeometry = new THREE.ExtrudeGeometry(fin, { depth: 0.014, bevelEnabled: false })
      .rotateY(-Math.PI / 2).translate(0.007, 0, 0);
    add(this.group, finGeometry, red, 0, 0.02, 0.32);
    this.rudder.position.set(0, 0.03, 0.385);
    add(this.rudder, new THREE.BoxGeometry(0.014, 0.16, 0.085), cream, 0, 0.08, 0.043);

    // Tren fijo: dos ruedas atrás y una adelante, que dobla.
    const wheel = (parent: THREE.Object3D, x: number, y: number, z: number) => {
      const group = new THREE.Group();
      group.position.set(x, y, z);
      add(group, new THREE.CylinderGeometry(WHEEL, WHEEL, 0.035, 18).rotateZ(Math.PI / 2), dark);
      add(group, new THREE.CylinderGeometry(0.024, 0.024, 0.04, 10).rotateZ(Math.PI / 2), metal);
      add(group, new THREE.BoxGeometry(0.042, 0.07, 0.012), metal);
      parent.add(group);
      this.wheels.push(group);
    };
    const axle = -DRONE_RADIUS + WHEEL;
    for (const side of [-1, 1]) {
      const strut = add(this.group, new THREE.CylinderGeometry(0.01, 0.012, 0.21, 8), metal, side * 0.1, axle + 0.085, 0.03);
      strut.rotation.z = side * 0.6;
      wheel(this.group, side * 0.17, axle, 0.03);
    }
    this.noseGear.position.set(0, 0, -0.27);
    add(this.noseGear, new THREE.CylinderGeometry(0.01, 0.01, 0.17, 8), metal, 0.026, axle + 0.08, 0);
    wheel(this.noseGear, 0, axle, 0);

    this.propeller.position.set(0, 0, -0.4);
    add(this.propeller, new THREE.BoxGeometry(0.3, 0.03, 0.008), dark);
    add(this.propeller, new THREE.ConeGeometry(0.028, 0.06, 12).rotateX(-Math.PI / 2), cream, 0, 0, -0.02);
    this.disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.15, 28),
      new THREE.MeshBasicMaterial({
        color: 0x222a31, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    this.disc.position.z = -0.4;

    this.group.add(this.rudder, this.elevator, ...this.ailerons, this.noseGear, this.propeller);
    mergeParts(this.group);
    this.group.add(this.disc);
    this.group.rotation.order = 'YXZ';
  }

  update(model: FlightModel, position: THREE.Vector3, yaw: number, seconds: number): void {
    if (!(model instanceof PlaneModel)) return;
    const { pitch, roll } = model.tilt;
    const crashed = model.phase === 'crashed';
    this.group.position.copy(position);
    // La plataforma sobresale un poco del suelo: así no tapa las ruedas.
    if (model.phase === 'landed') this.group.position.y += 0.045;
    this.group.rotation.set(
      crashed ? pitch + model.tumble * 0.6 : pitch, yaw, crashed ? roll + model.tumble : roll,
    );
    if (model.spinning) this.spin += seconds * 34;
    this.propeller.rotation.z = this.spin;
    this.disc.visible = model.spinning;
    this.noseGear.rotation.y = model.steering * 0.45;
    // Se exagera un poco el movimiento para que se note desde atrás.
    const { elevator, aileron, rudder } = model.surfaces;
    this.elevator.rotation.x = -elevator * MAX_DEFLECTION;
    this.rudder.rotation.y = rudder * MAX_DEFLECTION;
    // Los alerones van al revés uno del otro: sube el del lado hacia el que se inclina.
    this.ailerons.forEach((surface, i) => {
      surface.rotation.x = (i === 0 ? aileron : -aileron) * MAX_DEFLECTION;
    });
    // Las ruedas solo giran si tocan el piso.
    if (model.phase === 'landed') {
      for (const wheel of this.wheels) wheel.rotation.x -= (model.forwardSpeed / WHEEL) * seconds;
    }
  }
}
