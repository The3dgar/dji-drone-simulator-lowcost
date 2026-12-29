import * as THREE from 'three';
import {
  ROAR_SECONDS, SPECIES, swayAngle,
  type DinoKind, type Dinosaur, type Section, type SectionName, type SpineNode,
} from '../sim/dinosaurs';
import type { DinoHerd } from '../sim/herd';
import { plain, textured } from './materials';
import { mergeParts } from './merge';
import type { MapId } from './worlds';

interface Palette {
  skin: number;
  stripe: number;
  belly: number;
}

/** Se turnan entre los dinosaurios del mismo tipo. */
const PALETTES: Record<DinoKind, Palette[]> = {
  trex: [
    { skin: 0xe07a3f, stripe: 0xa94a2a, belly: 0xffe0ac },
    { skin: 0x9a6fd0, stripe: 0x6a45a0, belly: 0xeadcff },
  ],
  giganotosaurus: [{ skin: 0x8a3b2c, stripe: 0x33201f, belly: 0xe6c39a }],
  spinosaurus: [{ skin: 0x3f9d6b, stripe: 0xf0703a, belly: 0xf3efc4 }],
  longneck: [
    { skin: 0x4fb3bf, stripe: 0x2f8592, belly: 0xd9f5e5 },
    { skin: 0xf291b2, stripe: 0xd0648c, belly: 0xffe6ee },
    { skin: 0x6f8fe0, stripe: 0x4967b8, belly: 0xdfe8ff },
  ],
  raptor: [
    { skin: 0x46b38a, stripe: 0xff8a5c, belly: 0xf4f7d0 },
    { skin: 0xf2a93b, stripe: 0x3d8fb5, belly: 0xfff1cf },
    { skin: 0x6aa5e8, stripe: 0xffd257, belly: 0xe8f4ff },
  ],
  // Negro y rojo, como el raptor que persigue.
  ornithocheirus: [{ skin: 0x23262e, stripe: 0xd8323c, belly: 0x4a4f5c }],
  pterosaur: [
    { skin: 0xe8574f, stripe: 0xffc94d, belly: 0xffe3c2 },
    { skin: 0x3f7fc9, stripe: 0xffa23f, belly: 0xdceeff },
    { skin: 0x8a5cc4, stripe: 0x7fe0c3, belly: 0xefe2ff },
  ],
};

/** Los raptors negros, que persiguen. */
const HUNTER_PALETTE: Palette = { skin: 0x23262e, stripe: 0xd8323c, belly: 0x4a4f5c };

/** Raptors de la montaña: azul oscuro y gris. */
const SNOW_PALETTES: Palette[] = [
  { skin: 0x152f61, stripe: 0x9ba4af, belly: 0xb4bbc4 },
  { skin: 0x1b386d, stripe: 0x87909c, belly: 0xa7afba },
];
const SNOW_HUNTER_PALETTE: Palette = { skin: 0x0e2048, stripe: 0x9aa5b3, belly: 0x8e98a6 };

const SIDES = 14;
const RINGS_PER_NODE = 5;

const white = plain(0xffffff, 0.15);
const black = plain(0x1a1a1a, 0.1);
const mouth = plain(0xc94f5d, 0.35);
/** Piezas lisas, como ojos y garras, con el color en cada punto. */
const glossy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 });
const painted = textured('skin', { vertexColors: true });

/** Cuerpo redondeado que sigue la columna, con panza clara y rayas en el lomo. */
function spineGeometry(nodes: readonly SpineNode[], palette: Palette): THREE.BufferGeometry {
  // x guarda el grosor: así, la curva lo suaviza junto con la posición.
  const curve = new THREE.CatmullRomCurve3(nodes.map(([y, z, radius]) => new THREE.Vector3(radius, y, z)));
  const count = (nodes.length - 1) * RINGS_PER_NODE;
  const belly = nodes[nodes.length - 1]![1] < nodes[0]![1] ? 1 : -1;
  const skin = new THREE.Color(palette.skin);
  const stripe = new THREE.Color(palette.stripe);
  const light = new THREE.Color(palette.belly);
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= count; i++) {
    const point = curve.getPoint(i / count);
    const tangent = curve.getTangent(i / count).setX(0).normalize();
    const radius = Math.max(0.01, point.x);
    for (let j = 0; j < SIDES; j++) {
      const angle = (j / SIDES) * Math.PI * 2;
      const side = Math.sin(angle);
      positions.push(
        Math.cos(angle) * radius,
        point.y + side * tangent.z * radius,
        point.z - side * tangent.y * radius,
      );
      // La textura va y vuelve alrededor del cuerpo: así no se ve una costura.
      uvs.push((1 - Math.abs((2 * j) / SIDES - 1)) * 2, i * 0.25);
      // Hacia adelante (z negativa), los puntos con `side` positivo quedan abajo.
      const down = side * belly;
      const color = down > 0.45 ? light : down < -0.35 && i % 4 === 2 ? stripe : skin;
      colors.push(color.r, color.g, color.b);
    }
  }
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j;
      const b = i * SIDES + ((j + 1) % SIDES);
      indices.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
  }

  // Puntas redondeadas.
  for (const end of [0, count]) {
    const point = curve.getPoint(end / count);
    const outward = curve.getTangent(end / count).setX(0).normalize().multiplyScalar(end === 0 ? -1 : 1);
    const center = positions.length / 3;
    positions.push(0, point.y + outward.y * point.x * 0.5, point.z + outward.z * point.x * 0.5);
    colors.push(skin.r, skin.g, skin.b);
    uvs.push(0, end * 0.25);
    for (let j = 0; j < SIDES; j++) {
      const a = end * SIDES + j;
      const b = end * SIDES + ((j + 1) % SIDES);
      if (end === 0) indices.push(center, b, a);
      else indices.push(center, a, b);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addMesh(
  parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Tubo entre dos puntos: sirve para patas y brazos. */
function addTube(
  parent: THREE.Object3D, material: THREE.Material,
  from: THREE.Vector3, to: THREE.Vector3, start: number, end: number,
): void {
  const direction = to.clone().sub(from);
  const tube = addMesh(parent, new THREE.CylinderGeometry(end, start, direction.length(), 10), material);
  tube.position.copy(from).add(to).multiplyScalar(0.5);
  tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  addMesh(parent, new THREE.SphereGeometry(end, 10, 8), material, to.x, to.y, to.z);
}

function addEyes(parent: THREE.Object3D, x: number, y: number, z: number, size: number): void {
  for (const side of [-1, 1]) {
    addMesh(parent, new THREE.SphereGeometry(size, 12, 10), white, side * x, y, z);
    addMesh(
      parent, new THREE.SphereGeometry(size * 0.6, 10, 8), black,
      side * (x + size * 0.38), y + size * 0.08, z - size * 0.45,
    );
  }
}

class DinoView {
  readonly group = new THREE.Group();
  private readonly sections: { section: Section; pivot: THREE.Group }[] = [];
  private readonly parts = {} as Record<SectionName, THREE.Group>;
  /** Marca las piezas del color de la piel. */
  private readonly skin = plain(0xffffff);
  private readonly legs: THREE.Group[] = [];
  private readonly wings: THREE.Group[] = [];
  private jaw?: THREE.Group;
  private membrane?: THREE.Material;
  /** Apertura del paso en radianes y avance de las patas en radianes por metro. */
  private stride = 0.3;
  private pace = 2.1;
  private flap = 0.28;
  private flapSpeed = 4;

  constructor(private readonly dino: Dinosaur, private readonly palette: Palette, private readonly fangs = false) {
    const { kind, scale } = dino.spec;
    this.group.rotation.order = 'YXZ';
    this.group.scale.setScalar(scale);

    for (const section of SPECIES[kind].sections) {
      // El giro va en el primer punto. Adentro se usan las mismas medidas que en el cuerpo.
      const pivot = new THREE.Group();
      const part = new THREE.Group();
      pivot.position.z = section.nodes[0]![1];
      part.position.z = -pivot.position.z;
      pivot.add(part);
      this.group.add(pivot);
      addMesh(part, spineGeometry(section.nodes, palette), painted);
      this.sections.push({ section, pivot });
      this.parts[section.name] = part;
    }

    if (kind === 'trex') this.buildTrex();
    else if (kind === 'giganotosaurus') this.buildGiganotosaurus();
    else if (kind === 'longneck') this.buildLongneck();
    else if (kind === 'raptor') this.buildRaptor();
    else if (kind === 'spinosaurus') this.buildSpinosaurus();
    else if (kind === 'ornithocheirus') this.buildOrnithocheirus();
    else this.buildPterosaur();
    this.paintParts();
    mergeParts(this.group);
    // Ojos, garras y plumas son chicos: su sombra no se nota y así se dibuja menos.
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh && object.material === glossy) object.castShadow = false;
    });
  }

  update(alpha: number, time: number): void {
    const { dino } = this;
    const clock = dino.clockAt(alpha);
    const pose = dino.pose(alpha);
    this.group.position.set(pose.x, pose.y, pose.z);
    this.group.rotation.set(pose.pitch, pose.yaw, 0);
    for (const { section, pivot } of this.sections) {
      pivot.rotation.y = swayAngle(section, dino.spec, clock);
    }
    this.legs.forEach((leg, i) => {
      leg.rotation.x = (i % 2 ? 1 : -1) * this.stride * Math.sin(dino.distanceWalked(alpha) * this.pace);
    });
    // Las alas usan el tiempo del juego: siguen aleteando aunque el pterosaurio se detenga.
    this.wings.forEach((wing, i) => {
      wing.rotation.z = (i % 2 ? 1 : -1) * this.flap * Math.sin(time * this.flapSpeed + dino.spec.start);
    });
    if (this.jaw) {
      const open = Math.sin((dino.roarTime / ROAR_SECONDS) * Math.PI);
      this.jaw.rotation.x = -0.08 - open * 0.4;
    }
  }

  /** Pasa el color de cada pieza a sus puntos: con solo dos materiales, se juntan casi todas. */
  private paintParts(): void {
    this.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.material.vertexColors || object.material === this.membrane) return;
      const isSkin = object.material === this.skin;
      const { r, g, b } = isSkin ? new THREE.Color(this.palette.skin) : object.material.color;
      const geometry = object.geometry.clone() as THREE.BufferGeometry;
      const colors = Array.from({ length: geometry.attributes.position!.count }, () => [r, g, b]).flat();
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      object.geometry = geometry;
      object.material = isSkin ? painted : glossy;
    });
  }

  private buildTrex(): void {
    const { neck, body } = this.parts;
    addEyes(neck, 0.5, 4.62, -3.1, 0.2);
    for (const side of [-1, 1]) {
      addMesh(neck, new THREE.SphereGeometry(0.05, 8, 6), black, side * 0.16, 4.32, -4.3);

      addTube(
        body, this.skin,
        new THREE.Vector3(side * 0.6, 2.75, -1.6), new THREE.Vector3(side * 0.75, 2.3, -2), 0.15, 0.11,
      );
      addTube(
        body, this.skin,
        new THREE.Vector3(side * 0.75, 2.3, -2), new THREE.Vector3(side * 0.68, 2.2, -2.35), 0.1, 0.08,
      );

      this.buildLeg(side, 0.8, 2.4, 1);
    }

    this.jaw = new THREE.Group();
    this.jaw.position.set(0, 3.72, -2.95);
    neck.add(this.jaw);
    const jawNodes: SpineNode[] = [[0, 0.1, 0.3], [-0.05, -0.6, 0.28], [0.02, -1.25, 0.2]];
    addMesh(this.jaw, spineGeometry(jawNodes, { ...this.palette, stripe: this.palette.skin }), painted);
    addMesh(this.jaw, new THREE.BoxGeometry(0.34, 0.05, 0.95), mouth, 0, 0.21, -0.65);

    const tooth = new THREE.ConeGeometry(0.05, 0.16, 6);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const upper = addMesh(neck, tooth, white, side * (0.38 - i * 0.04), 3.74, -3.4 - i * 0.24);
        upper.rotation.x = Math.PI;
      }
    }
  }

  /** El más grande: mandíbula larga con muchos dientes y una cresta baja en el lomo. */
  private buildGiganotosaurus(): void {
    const { neck, body, tail } = this.parts;
    this.stride = 0.34;
    this.pace = 1.45;
    addEyes(neck, 0.5, 4.88, -3.45, 0.17);
    const horn = plain(this.palette.stripe, 0.6);
    for (const side of [-1, 1]) {
      // Ceja marcada: lo hace ver serio, sin dar miedo.
      const brow = addMesh(neck, new THREE.SphereGeometry(1, 12, 8), horn, side * 0.44, 4.98, -3.42);
      brow.scale.set(0.17, 0.07, 0.3);
      brow.rotation.set(-0.12, 0, side * -0.6);
      addMesh(neck, new THREE.SphereGeometry(0.055, 8, 6), black, side * 0.17, 4.5, -5.05);
      const elbow = new THREE.Vector3(side * 0.82, 2.62, -2.15);
      addTube(body, this.skin, new THREE.Vector3(side * 0.62, 3.05, -1.75), elbow, 0.16, 0.12);
      addTube(body, this.skin, elbow, new THREE.Vector3(side * 0.72, 2.5, -2.55), 0.11, 0.08);
      this.buildLeg(side, 0.85, 2.72, 1.13);
    }
    const spike = (parent: THREE.Object3D, y: number, z: number, size: number) => {
      const plate = addMesh(parent, new THREE.ConeGeometry(0.2, 0.55, 6), horn, 0, y, z);
      plate.scale.set(size * 0.45, size, size * 1.3);
      plate.rotation.x = 0.35;
    };
    for (const [y, z, size] of [[4.45, -2.3, 0.7], [4.72, -2.75, 0.75]]) spike(neck, y!, z!, size!);
    for (const [y, z, size] of [[4.18, -1.7, 0.85], [4.13, -1.05, 1], [4.08, -0.4, 1], [4.0, 0.25, 0.95]]) spike(body, y!, z!, size!);
    for (const [y, z, size] of [[3.85, 1.1, 0.85], [3.72, 1.8, 0.7], [3.64, 2.5, 0.6]]) spike(tail, y!, z!, size!);

    this.jaw = new THREE.Group();
    this.jaw.position.set(0, 3.93, -3.2);
    neck.add(this.jaw);
    const jawNodes: SpineNode[] = [[0, 0.1, 0.32], [-0.05, -0.8, 0.31], [0.02, -1.65, 0.21]];
    addMesh(this.jaw, spineGeometry(jawNodes, { ...this.palette, stripe: this.palette.skin }), painted);
    addMesh(this.jaw, new THREE.BoxGeometry(0.38, 0.05, 1.3), mouth, 0, 0.23, -0.85);
    const tooth = new THREE.ConeGeometry(0.055, 0.2, 6);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        addMesh(neck, tooth, white, side * (0.41 - i * 0.035), 3.95, -3.7 - i * 0.23).rotation.x = Math.PI;
      }
      for (let i = 0; i < 4; i++) addMesh(this.jaw, tooth, white, side * (0.25 - i * 0.025), 0.27, -0.75 - i * 0.24);
    }
  }

  /** Pata grande de dos segmentos, con garras. Sirve para los que caminan en dos patas. */
  private buildLeg(side: number, x: number, hip: number, scale: number): void {
    const leg = new THREE.Group();
    leg.position.set(side * x, hip, 0);
    leg.scale.setScalar(scale);
    this.group.add(leg);
    addMesh(leg, new THREE.SphereGeometry(0.62, 14, 10), this.skin, 0, -0.1, 0).scale.set(0.75, 1.15, 1);
    addTube(leg, this.skin, new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, -1.15, -0.3), 0.45, 0.28);
    addTube(leg, this.skin, new THREE.Vector3(0, -1.15, -0.3), new THREE.Vector3(0, -2.15, 0.1), 0.27, 0.19);
    addMesh(leg, new THREE.BoxGeometry(0.5, 0.22, 0.85), this.skin, 0, -2.29, -0.2);
    for (const toe of [-0.17, 0, 0.17]) {
      const claw = addMesh(leg, new THREE.ConeGeometry(0.07, 0.22, 8), white, toe, -2.32, -0.7);
      claw.rotation.x = -Math.PI / 2;
    }
    this.legs.push(leg);
  }

  /** Vela con varillas en el lomo, hocico largo y brazos fuertes. */
  private buildSpinosaurus(): void {
    const { neck, body } = this.parts;
    this.stride = 0.42;
    this.pace = 2.9;
    addEyes(neck, 0.27, 2.86, -2.5, 0.12);
    this.addFangs(neck, [[2.32, 0.17, -3.05], [2.3, 0.14, -3.35], [2.3, 0.11, -3.65]], 0.13);
    for (const side of [-1, 1]) {
      addMesh(neck, new THREE.SphereGeometry(0.03, 8, 6), black, side * 0.08, 2.54, -3.86);
      const elbow = new THREE.Vector3(side * 0.6, 1.45, -1.25);
      addTube(body, this.skin, new THREE.Vector3(side * 0.42, 1.8, -1.15), elbow, 0.15, 0.11);
      addTube(body, this.skin, elbow, new THREE.Vector3(side * 0.52, 1.2, -1.6), 0.1, 0.07);
      this.buildLeg(side, 0.5, 1.55, 0.645);
    }

    // La vela: una hoja fina, vista de costado. En la forma, x va hacia atrás.
    const outline = [[-1.5, 2.2], [-1.3, 2.75], [-0.85, 3.2], [-0.2, 3.36], [0.45, 3.15], [0.85, 2.7], [1.05, 1.95]];
    const shape = new THREE.Shape([[-1.3, 1.9], ...outline, [0.6, 1.8]].map(([z, y]) => new THREE.Vector2(z!, y!)));
    const place = (geometry: THREE.BufferGeometry) => geometry.rotateY(-Math.PI / 2);
    const sail = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }).translate(0, 0, -0.025);
    addMesh(body, place(sail), plain(this.palette.stripe, 0.5));
    const rod = plain(0xffc77a, 0.5);
    for (const [z, y] of outline.slice(1, -1)) {
      addTube(body, rod, new THREE.Vector3(0, 2.1, z! * 0.75), new THREE.Vector3(0, y! - 0.05, z), 0.05, 0.035);
    }
  }

  private buildLongneck(): void {
    const { neck } = this.parts;
    addEyes(neck, 0.31, 7.28, -4.3, 0.14);
    for (const side of [-1, 1]) {
      addMesh(neck, new THREE.SphereGeometry(0.035, 8, 6), black, side * 0.14, 7.2, -4.84);
      for (const { from, to, radius } of SPECIES.longneck.limbs) {
        addTube(
          this.group, this.skin,
          new THREE.Vector3(from.x * side, from.y, from.z),
          new THREE.Vector3(to.x * side, 0.12, to.z),
          radius * 1.15, radius * 0.85,
        );
        // Redondea la unión de la pata con el cuerpo.
        addMesh(
          this.group, new THREE.SphereGeometry(radius * 1.15, 14, 10), this.skin,
          from.x * side, from.y, from.z,
        );
        addMesh(
          this.group, new THREE.CylinderGeometry(radius, radius * 1.1, 0.24, 14), this.skin,
          to.x * side, 0.12, to.z,
        );
        for (const toe of [-0.2, 0, 0.2]) {
          addMesh(
            this.group, new THREE.SphereGeometry(0.09, 8, 6), white,
            to.x * side + toe, 0.09, to.z - Math.sqrt(radius ** 2 - toe ** 2) - 0.02,
          );
        }
      }
    }
  }

  /** Pequeño y con plumas en los brazos, la cabeza y la punta de la cola. */
  private buildRaptor(): void {
    const { neck, body, tail } = this.parts;
    this.stride = 0.55;
    this.pace = 3.6;
    addEyes(neck, 0.12, 1.57, -0.9, 0.065);
    if (this.fangs) this.addFangs(neck, [[1.4, 0.085, -1.0], [1.385, 0.065, -1.11], [1.375, 0.045, -1.21]], 0.1);
    const feathers = plain(this.palette.stripe, 0.7);
    const feather = new THREE.SphereGeometry(1, 8, 6);
    const addFeather = (parent: THREE.Object3D, x: number, y: number, z: number, length: number, up: number) => {
      const mesh = addMesh(parent, feather, feathers, x, y, z);
      mesh.scale.set(0.025, 0.05, length);
      mesh.rotation.x = up;
      return mesh;
    };
    for (let i = 0; i < 4; i++) addFeather(neck, 0, 1.66 - i * 0.07, -0.76 + i * 0.05, 0.13, -0.7 + i * 0.12);
    for (const turn of [-0.5, -0.25, 0, 0.25, 0.5]) {
      const mesh = addFeather(tail, turn * 0.22, 1.11, 1.6, 0.24, 0);
      mesh.rotation.y = turn;
      mesh.scale.set(0.05, 0.02, 0.24);
    }

    for (const side of [-1, 1]) {
      addMesh(neck, new THREE.SphereGeometry(0.014, 6, 5), black, side * 0.04, 1.48, -1.26);
      const shoulder = new THREE.Vector3(side * 0.18, 1.02, -0.48);
      const elbow = new THREE.Vector3(side * 0.26, 0.84, -0.36);
      addTube(body, this.skin, shoulder, elbow, 0.055, 0.04);
      addTube(body, this.skin, elbow, new THREE.Vector3(side * 0.24, 0.8, -0.62), 0.038, 0.026);
      for (let i = 0; i < 4; i++) {
        addFeather(body, side * 0.27, 0.84 - i * 0.015, -0.34 - i * 0.07, 0.17 - i * 0.02, 0.45);
      }

      const leg = new THREE.Group();
      leg.position.set(side * 0.2, 0.88, 0);
      this.group.add(leg);
      addMesh(leg, new THREE.SphereGeometry(0.19, 12, 9), this.skin, 0, -0.02, 0).scale.set(0.7, 1.15, 1);
      addTube(leg, this.skin, new THREE.Vector3(0, -0.08, 0), new THREE.Vector3(0, -0.4, -0.12), 0.12, 0.065);
      addTube(leg, this.skin, new THREE.Vector3(0, -0.4, -0.12), new THREE.Vector3(0, -0.68, 0.08), 0.06, 0.04);
      addTube(leg, this.skin, new THREE.Vector3(0, -0.68, 0.08), new THREE.Vector3(0, -0.83, 0), 0.04, 0.035);
      addMesh(leg, new THREE.BoxGeometry(0.14, 0.05, 0.24), this.skin, 0, -0.85, -0.07);
      for (const toe of [-0.045, 0.045]) {
        addMesh(leg, new THREE.ConeGeometry(0.02, 0.07, 6), white, toe, -0.855, -0.21).rotation.x = -Math.PI / 2;
      }
      this.legs.push(leg);
    }
  }

  /** Colmillos a los dos lados del hocico, hacia abajo. El de adelante es el más corto. */
  private addFangs(parent: THREE.Object3D, places: [y: number, x: number, z: number][], length: number): void {
    places.forEach(([y, x, z], i) => {
      const size = length * (1 - i * 0.15);
      for (const side of [-1, 1]) {
        const fang = addMesh(parent, new THREE.ConeGeometry(size * 0.24, size, 8), white, side * x, y - size * 0.35, z);
        fang.rotation.x = Math.PI;
      }
    });
  }

  private buildPterosaur(): void {
    const { neck } = this.parts;
    addEyes(neck, 0.17, 0.5, -1.55, 0.08);
    const accent = plain(this.palette.stripe, 0.4);
    const crest = addMesh(neck, new THREE.ConeGeometry(0.15, 1, 10), accent, 0, 0.78, -1.02);
    crest.scale.x = 0.5;
    crest.rotation.x = 1.05;

    this.buildWings(
      [[0, -0.5], [1.1, -0.65], [2.4, -0.1], [2.2, 0.15], [1.4, 0.25], [0.6, 0.5], [0, 0.6]],
      [[0, -0.5], [1.1, -0.65], [2.4, -0.1]], [0.09, 0.06, 0.03], 0.15,
    );
    for (const side of [1, -1]) {
      addTube(
        this.group, this.skin,
        new THREE.Vector3(side * 0.12, -0.05, 0.5), new THREE.Vector3(side * 0.2, -0.12, 1.2), 0.07, 0.04,
      );
    }
  }

  /** Gigante de alas largas, con una cresta redonda arriba y otra abajo en la punta del pico. */
  private buildOrnithocheirus(): void {
    const { neck } = this.parts;
    this.flap = 0.2;
    this.flapSpeed = 2.3;
    addEyes(neck, 0.32, 1.06, -3, 0.13);
    this.addFangs(neck, [[0.54, 0.17, -3.85], [0.52, 0.14, -4.2], [0.51, 0.11, -4.55], [0.5, 0.08, -4.9]], 0.26);
    const accent = plain(this.palette.stripe, 0.4);
    for (const side of [-1, 1]) {
      const crest = addMesh(neck, new THREE.SphereGeometry(1, 18, 12), accent, 0, 0.64 + side * 0.2, -4.65);
      crest.scale.set(0.07, 0.34, 0.5);
    }
    this.buildWings(
      [[0, -0.8], [2.2, -1.15], [3.2, -0.95], [6.5, 0.1], [5.2, 0.15], [3.4, 0.45], [1.6, 1.1], [0, 1.35]],
      [[0, -0.75], [2.2, -1.1], [3.2, -0.9], [6.4, 0.05]], [0.24, 0.17, 0.12, 0.04], 0.3, 0x343842,
    );
    for (const side of [1, -1]) {
      addTube(
        this.group, this.skin,
        new THREE.Vector3(side * 0.28, -0.12, 1.1), new THREE.Vector3(side * 0.45, -0.25, 2.6), 0.15, 0.08,
      );
    }
  }

  /** Alas planas: x va hacia la punta y z hacia atrás. `bones` son las articulaciones del brazo. */
  private buildWings(outline: number[][], bones: number[][], thickness: number[], root: number, color = this.palette.stripe): void {
    const wingShape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x!, z!)));
    const wingGeometry = new THREE.ShapeGeometry(wingShape).rotateX(Math.PI / 2);
    // Con un poco de luz propia, las alas no se ven oscuras desde abajo.
    const membrane = this.membrane = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.45,
      side: THREE.DoubleSide,
    });

    for (const side of [1, -1]) {
      const wing = new THREE.Group();
      wing.position.x = side * root;
      this.group.add(wing);
      addMesh(wing, wingGeometry, membrane).scale.x = side;
      bones.slice(1).forEach(([x, z], i) => {
        const [fromX, fromZ] = bones[i]!;
        addTube(
          wing, this.skin, new THREE.Vector3(side * fromX!, 0.02, fromZ), new THREE.Vector3(side * x!, 0.02, z),
          thickness[i]!, thickness[i + 1]!,
        );
      });
      this.wings.push(wing);
    }
  }
}

/** Todos los dinosaurios de un mapa. */
export class HerdView {
  readonly group = new THREE.Group();
  private readonly views: DinoView[];

  constructor(herd: DinoHerd, map: MapId) {
    const used = new Map<DinoKind, number>();
    this.views = herd.dinos.map((dino) => {
      const { kind } = dino.spec;
      const snowy = map === 'snow';
      if (kind === 'raptor' && herd.hunters.some((hunter) => hunter === dino)) {
        return new DinoView(dino, snowy ? SNOW_HUNTER_PALETTE : HUNTER_PALETTE, true);
      }
      const palettes = kind === 'raptor' && snowy ? SNOW_PALETTES : PALETTES[kind];
      const count = used.get(kind) ?? 0;
      used.set(kind, count + 1);
      return new DinoView(dino, palettes[count % palettes.length]!);
    });
    this.group.add(...this.views.map((view) => view.group));
  }

  update(alpha: number, time: number): void {
    if (!this.group.visible) return;
    for (const view of this.views) view.update(alpha, time);
  }
}
