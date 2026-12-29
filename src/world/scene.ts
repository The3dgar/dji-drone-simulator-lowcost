import * as THREE from 'three';
import { slopeAt, surfaceHeight, type Collider } from '../sim/collisions';
import { CarModel } from '../sim/carModel';
import type { DinoHerd } from '../sim/herd';
import { DRONE_RADIUS, type FlightModel } from '../sim/flightModel';
import { PlaneModel } from '../sim/planeModel';
import { SUN_DIRECTION, createAtmosphere } from './atmosphere';
import { Birds } from './birds';
import { CameraRig } from './cameras';
import { CarView } from './car';
import { HerdView } from './dinosaurs';
import { DroneView } from './drone';
import { Grass } from './grass';
import { Leaves } from './leaves';
import { MotionBlur } from './motionBlur';
import { createPark, RingsView } from './park';
import { PlaneView } from './plane';
import { Snowfall, createSnow } from './snow';
import { Wind } from './wind';
import { WORLDS, type MapId, type World } from './worlds';

/** Distancia de la luz al punto que ilumina. */
const SUN_OFFSET = SUN_DIRECTION.clone().multiplyScalar(45);
/** Luz que rebota en el suelo de cada mapa, y fuerza del sol: la nieve ya es muy clara. */
const LIGHTS: Record<MapId, { bounce: number; sky: number; sun: number }> = {
  park: { bounce: 0x8a9a5b, sky: 1.15, sun: 2.9 },
  snow: { bounce: 0xc4cedb, sky: 1.05, sun: 2.8 },
};
const FORWARD = new THREE.Vector3(0, 0, 1);

/** Los gráficos de un mapa. Se arman la primera vez que se elige. */
interface WorldView {
  group: THREE.Group;
  dinos: HerdView;
}

export class GameScene {
  readonly cameras = new CameraRig();
  readonly rings = new RingsView();

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly drone = new DroneView();
  private readonly plane = new PlaneView();
  private readonly car = new CarView();
  private readonly views = new Map<MapId, WorldView>();
  private world: World = WORLDS.park;
  private dinosVisible = true;
  private readonly sky = new THREE.HemisphereLight(0xfff8ec, 0x8a9a5b, 1.15);
  private readonly sun = new THREE.DirectionalLight(0xfff0d2, 2.9);
  private readonly blob: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly position = new THREE.Vector3();
  private readonly wind = new Wind();
  private readonly grass = new Grass(this.wind);
  private readonly birds = new Birds(this.wind);
  private readonly leaves: Leaves | null;
  private readonly snowfall = new Snowfall();
  /** Lo que solo existe en el parque: pasto, hojas y pájaros. */
  private readonly meadow = new THREE.Group();
  private readonly normal = new THREE.Vector3();
  private readonly blur: MotionBlur;
  private useBlur = false;
  private time = 0;

  constructor(canvas: HTMLCanvasElement) {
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

    this.meadow.add(this.grass.mesh, this.birds.mesh);
    this.scene.add(
      this.sky,
      this.sun,
      this.sun.target,
      this.meadow,
      this.snowfall.mesh,
      this.rings.group,
      this.drone.group,
      this.plane.group,
      this.car.group,
      this.blob,
    );
    this.leaves = Leaves.create(this.renderer, this.wind);
    if (this.leaves) this.meadow.add(this.leaves.mesh);
    this.blur = new MotionBlur(this.renderer);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** Cambia de mapa. La primera vez lo arma, así que tarda un poco. */
  setWorld(world: World, herd: DinoHerd): void {
    this.world = world;
    let view = this.views.get(world.id);
    const isNew = !view;
    if (!view) {
      view = {
        group: world.id === 'snow' ? createSnow() : createPark(this.wind),
        dinos: new HerdView(herd, world.id),
      };
      this.views.set(world.id, view);
      this.scene.add(view.group, view.dinos.group);
    }
    for (const [id, { group }] of this.views) group.visible = id === world.id;
    this.showDinos(this.dinosVisible);
    this.meadow.visible = world.id === 'park';
    this.snowfall.mesh.visible = world.id === 'snow';
    const { bounce, sky, sun } = LIGHTS[world.id];
    this.sky.groundColor.set(bounce);
    this.sky.intensity = sky;
    this.sun.intensity = sun;
    this.cameras.ground = world.ground;
    this.cameras.jumped = true;
    // Prepara los shaders en el menú, para que no haya tirones al empezar.
    if (isNew) this.renderer.compile(this.scene, this.cameras.camera);
  }

  setQuality(low: boolean, motionBlur: boolean): void {
    this.useBlur = motionBlur && !low;
    this.grass.setLowQuality(low);
    this.birds.setLowQuality(low);
    this.snowfall.setLowQuality(low);
    if (this.leaves) this.leaves.mesh.visible = !low;
    this.renderer.setPixelRatio(low ? 1 : Math.min(devicePixelRatio, 1.5));
    this.sun.castShadow = !low;
    this.resize();
  }

  showDinos(visible: boolean): void {
    this.dinosVisible = visible;
    for (const [id, { dinos }] of this.views) dinos.group.visible = visible && id === this.world.id;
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

    const isCar = model instanceof CarModel;
    const vehicle = isCar ? this.car : model instanceof PlaneModel ? this.plane : this.drone;
    const chasing = this.cameras.view === 'chase';
    vehicle.update(model, this.position, yaw, seconds);
    for (const { group } of [this.drone, this.plane, this.car]) group.visible = chasing && group === vehicle.group;
    this.cameras.update(this.position, yaw, wheel, seconds, colliders, isCar ? model.tilt.pitch : null);
    this.rings.update(nextRing, this.time);
    this.views.get(this.world.id)?.dinos.update(alpha, this.time);

    // Sombra redonda justo debajo: muestra dónde está el drone y qué tan alto va.
    const bottom = this.position.y - DRONE_RADIUS;
    const floor = surfaceHeight(colliders, this.position.x, this.position.z, bottom + 0.05);
    this.blob.position.set(this.position.x, floor + 0.06, this.position.z);
    const { ground } = this.world;
    const slope = floor > ground(this.position.x, this.position.z) + 0.01
      ? { x: 0, z: 0 } : slopeAt(ground, this.position.x, this.position.z);
    this.blob.quaternion.setFromUnitVectors(FORWARD, this.normal.set(-slope.x, 1, -slope.z).normalize());
    this.blob.scale.setScalar(0.35 + Math.min(0.5, (bottom - floor) * 0.05));
    this.blob.material.opacity = Math.max(0.22, 0.5 - (bottom - floor) * 0.03);

    // La luz sigue al drone, pero se mueve de a 2 m para que no tiemblen las sombras.
    const snap = (value: number) => Math.round(value / 2) * 2;
    const [sunX, sunZ] = [snap(this.position.x), snap(this.position.z)];
    this.sun.target.position.set(sunX, snap(ground(sunX, sunZ)), sunZ);
    this.sun.position.copy(this.sun.target.position).add(SUN_OFFSET);

    this.wind.update(model, this.position, bottom - floor, this.time, seconds);
    if (this.meadow.visible) {
      this.grass.update(this.cameras.camera);
      this.leaves?.update(this.position, seconds);
    } else this.snowfall.update(this.time, this.renderer.domElement.height);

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
