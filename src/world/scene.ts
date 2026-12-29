import * as THREE from 'three';
import { surfaceHeight, type Collider } from '../sim/collisions';
import type { DinoHerd } from '../sim/dinosaurs';
import { DRONE_RADIUS, type FlightModel } from '../sim/flightModel';
import { PlaneModel } from '../sim/planeModel';
import { SUN_DIRECTION, createAtmosphere } from './atmosphere';
import { Birds } from './birds';
import { CameraRig } from './cameras';
import { HerdView } from './dinosaurs';
import { DroneView } from './drone';
import { Grass } from './grass';
import { Leaves } from './leaves';
import { MotionBlur } from './motionBlur';
import { createPark, RingsView } from './park';
import { PlaneView } from './plane';
import { Wind } from './wind';

/** Distancia de la luz al punto que ilumina. */
const SUN_OFFSET = SUN_DIRECTION.clone().multiplyScalar(31);

export class GameScene {
  readonly cameras = new CameraRig();
  readonly rings = new RingsView();

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly drone = new DroneView();
  private readonly plane = new PlaneView();
  private readonly dinos: HerdView;
  private readonly sun = new THREE.DirectionalLight(0xfff0d2, 2.9);
  private readonly blob: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly position = new THREE.Vector3();
  private readonly wind = new Wind();
  private readonly grass = new Grass(this.wind);
  private readonly birds = new Birds(this.wind);
  private readonly leaves: Leaves | null;
  private readonly blur: MotionBlur;
  private useBlur = false;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, herd: DinoHerd) {
    this.dinos = new HerdView(herd);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    createAtmosphere(this.renderer, this.scene);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    const { camera } = this.sun.shadow;
    camera.left = camera.bottom = -22;
    camera.right = camera.top = 22;
    camera.far = 90;

    this.blob = new THREE.Mesh(
      new THREE.CircleGeometry(1, 28),
      new THREE.MeshBasicMaterial({ color: 0x0b2018, transparent: true, depthWrite: false }),
    );
    this.blob.rotation.x = -Math.PI / 2;

    this.scene.add(
      new THREE.HemisphereLight(0xfff8ec, 0x8a9a5b, 1.15),
      this.sun,
      this.sun.target,
      createPark(this.wind),
      this.grass.mesh,
      this.birds.mesh,
      this.rings.group,
      this.dinos.group,
      this.drone.group,
      this.plane.group,
      this.blob,
    );
    this.leaves = Leaves.create(this.renderer, this.wind);
    if (this.leaves) this.scene.add(this.leaves.mesh);
    this.blur = new MotionBlur(this.renderer);
    addEventListener('resize', () => this.resize());
    this.resize();
    // Prepara los shaders en el menú, para que no haya tirones al despegar.
    this.renderer.compile(this.scene, this.cameras.camera);
  }

  setQuality(low: boolean, motionBlur: boolean): void {
    this.useBlur = motionBlur && !low;
    this.grass.setLowQuality(low);
    this.birds.setLowQuality(low);
    if (this.leaves) this.leaves.mesh.visible = !low;
    this.renderer.setPixelRatio(low ? 1 : Math.min(devicePixelRatio, 1.5));
    this.sun.castShadow = !low;
    this.resize();
  }

  showDinos(visible: boolean): void {
    this.dinos.group.visible = visible;
  }

  /** `alpha` es la parte del siguiente paso de física que ya pasó. */
  render(
    model: FlightModel,
    colliders: readonly Collider[],
    alpha: number,
    wheel: number,
    seconds: number,
    nextRing: number,
  ): void {
    this.time += seconds;
    const { previous, position: current } = model;
    this.position.set(
      THREE.MathUtils.lerp(previous.x, current.x, alpha),
      THREE.MathUtils.lerp(previous.y, current.y, alpha),
      THREE.MathUtils.lerp(previous.z, current.z, alpha),
    );
    const yaw = THREE.MathUtils.lerp(model.previousYaw, model.yaw, alpha);

    const isPlane = model instanceof PlaneModel;
    const chasing = this.cameras.view === 'chase';
    (isPlane ? this.plane : this.drone).update(model, this.position, yaw, seconds);
    this.drone.group.visible = chasing && !isPlane;
    this.plane.group.visible = chasing && isPlane;
    this.cameras.update(this.position, yaw, wheel, seconds, colliders);
    this.rings.update(nextRing, this.time);
    this.dinos.update(alpha, this.time);

    // Sombra redonda justo debajo: muestra dónde está el drone y qué tan alto va.
    const bottom = this.position.y - DRONE_RADIUS;
    const floor = surfaceHeight(colliders, this.position.x, this.position.z, bottom + 0.05);
    this.blob.position.set(this.position.x, floor + 0.06, this.position.z);
    this.blob.scale.setScalar(0.35 + Math.min(0.5, (bottom - floor) * 0.05));
    this.blob.material.opacity = Math.max(0.22, 0.5 - (bottom - floor) * 0.03);

    // La luz sigue al drone, pero se mueve de a 2 m para que no tiemblen las sombras.
    const snap = (value: number) => Math.round(value / 2) * 2;
    this.sun.target.position.set(snap(this.position.x), 0, snap(this.position.z));
    this.sun.position.copy(this.sun.target.position).add(SUN_OFFSET);

    this.wind.update(model, this.position, bottom - floor, this.time, seconds);
    this.grass.update(this.cameras.camera);
    this.leaves?.update(this.position, seconds);

    if (this.cameras.jumped) this.blur.reset();
    this.cameras.jumped = false;
    this.renderer.render(this.scene, this.cameras.camera);
    if (this.useBlur) {
      this.blur.apply(this.cameras.camera, chasing ? this.position : null, seconds);
    }
  }

  private resize(): void {
    this.renderer.setSize(innerWidth, innerHeight);
    const { width, height } = this.renderer.domElement;
    this.blur.resize(width, height);
    this.cameras.camera.aspect = innerWidth / innerHeight;
    this.cameras.camera.updateProjectionMatrix();
  }
}
