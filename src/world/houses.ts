import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plain, textured } from './materials';
import { HOUSE_PLANS, type Block, type House, type HousePlan } from './parkLayout';

/**
 * Casas hechas con código. Las proporciones y los materiales se basan en casas reales,
 * y las medidas grandes salen de `HOUSE_PLANS`, igual que los choques.
 */

const brick = textured('brick', { color: 0xb5573f });
const shingles = textured('shingles', { color: 0x59606b, size: 1.4 });
const siding = textured('siding', { color: 0x8fc3dc, size: 1.08 });
const slate = textured('shingles', { color: 0x7a5546, size: 1.4 });
const lime = textured('stucco', { color: 0xf6f0e2, size: 1.5 });
const base = textured('stucco', { color: 0x2f7d5b, size: 1.5 });
const greenWood = textured('wood', { color: 0x2f7d5b, size: 0.8 });
const clay = textured('tiles', { color: 0xc8623c });
const plaster = textured('stucco', { color: 0xc9d3d8, size: 1.5 });
const planks = textured('wood', { color: 0xb5794a });
const darkWood = textured('wood', { color: 0x74462b, size: 0.8 });
const stone = textured('stucco', { color: 0xa79f94, size: 0.8, relief: 2 });
const trim = plain(0xf7f4ec, 0.5);
const graphite = plain(0x3a4148, 0.45);
const glass = plain(0x5f8fa8, 0.08, 0.35);
const brass = plain(0xd8b25a, 0.3, 0.8);
const doorRed = plain(0xa8362f, 0.35);
const doorGreen = plain(0x2f6b57, 0.4);

const DETAILS = new Set<THREE.Material>([glass, brass, doorRed, doorGreen]);

/** Las coordenadas de la textura quedan en metros: el dibujo mide lo mismo en todas las piezas. */
function useMeters(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const { position, normal, uv } = geometry.attributes as Record<string, THREE.BufferAttribute>;
  for (let i = 0; i < position!.count; i++) {
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
    const side = Math.abs(normal!.getX(i));
    const up = Math.abs(normal!.getY(i));
    if (side > 0.7) uv!.setXY(i, z, y);
    else if (up > 0.9) uv!.setXY(i, x, z);
    // En un techo inclinado se mide a lo largo de la caída.
    else uv!.setXY(i, x, up > 0.05 ? y / Math.sqrt(1 - up * up) : y);
  }
  return geometry;
}

/** Junta las piezas por material, para dibujar cada casa en pocas pasadas. */
class Builder {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(material: THREE.Material, geometry: THREE.BufferGeometry): void {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const list = this.parts.get(material);
    if (list) list.push(flat);
    else this.parts.set(material, [flat]);
  }

  /** Caja con centro en x y z, y apoyada en `bottom`. */
  box(material: THREE.Material, x: number, bottom: number, z: number, w: number, h: number, d: number): void {
    this.add(material, useMeters(new THREE.BoxGeometry(w, h, d).translate(x, bottom + h / 2, z)));
  }

  block(material: THREE.Material, b: Block): void {
    this.box(material, b.x, b.bottom, b.z, b.width, b.height, b.depth);
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [material, geometries] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      // Los detalles finos casi no dan sombra, y así se dibujan menos piezas.
      mesh.castShadow = !DETAILS.has(material);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

const THICKNESS = 0.14;

/** Techo a dos aguas: dos planchas inclinadas, y los triángulos de los costados. */
function addGable(b: Builder, plan: HousePlan, roof: THREE.Material, wall: THREE.Material, edge: THREE.Material): void {
  const { gable } = plan;
  if (!gable) return;
  const half = gable.depth / 2;
  const slope = Math.atan2(gable.height, half);
  const length = Math.hypot(gable.height, half);
  for (const side of [-1, 1]) {
    const place = (geometry: THREE.BufferGeometry) =>
      geometry
        .rotateX(side * slope)
        .translate(0, gable.bottom + gable.height / 2 - THICKNESS / 2, gable.z + (side * half) / 2);
    b.add(roof, useMeters(place(new THREE.BoxGeometry(gable.width, THICKNESS, length))));
    for (const end of [-1, 1]) {
      const board = new THREE.BoxGeometry(0.07, 0.24, length).translate((end * gable.width) / 2, -0.02, 0);
      b.add(edge, place(board));
    }
  }
  b.box(roof, 0, gable.bottom + gable.height - 0.12, gable.z, gable.width, 0.16, 0.26);

  const width = gable.width - 0.6;
  const triangle = new THREE.Shape([
    new THREE.Vector2(-half + 0.12, 0),
    new THREE.Vector2(half - 0.12, 0),
    new THREE.Vector2(0, gable.height - 0.12),
  ]);
  const attic = new THREE.ExtrudeGeometry(triangle, { depth: width - 0.02, bevelEnabled: false })
    .rotateY(Math.PI / 2)
    .translate(-width / 2 + 0.01, gable.bottom, gable.z);
  b.add(wall, useMeters(attic));
}

interface WindowOptions {
  /** Cruces del vidrio: columnas y filas. */
  columns?: number;
  rows?: number;
  frame?: THREE.Material;
}

/** Ventana en una pared que mira hacia +z o -z (`side`). */
function addWindow(
  b: Builder, x: number, bottom: number, wall: number, side: number, w: number, h: number,
  { columns = 2, rows = 2, frame = trim }: WindowOptions = {},
): void {
  const z = (out: number) => wall + side * out;
  b.box(glass, x, bottom, z(0.02), w, h, 0.05);
  const bar = 0.07;
  for (const edge of [-1, 1]) b.box(frame, x + (edge * w) / 2, bottom - bar, z(0.05), bar * 1.4, h + bar * 2, 0.12);
  b.box(frame, x, bottom + h, z(0.05), w + bar, bar * 1.4, 0.12);
  b.box(frame, x, bottom - bar * 1.4, z(0.09), w + 0.26, bar * 1.4, 0.2);
  for (let i = 1; i < columns; i++) b.box(frame, x - w / 2 + (w * i) / columns, bottom, z(0.05), 0.035, h, 0.05);
  for (let i = 1; i < rows; i++) b.box(frame, x, bottom + (h * i) / rows - 0.018, z(0.05), w, 0.035, 0.05);
}

function addDoor(
  b: Builder, x: number, bottom: number, wall: number, side: number, w: number, h: number,
  leaf: THREE.Material, frame: THREE.Material = trim,
): void {
  const z = (out: number) => wall + side * out;
  b.box(leaf, x, bottom, z(0.03), w, h, 0.07);
  for (const [px, py] of [[-1, 0.12], [1, 0.12], [-1, 0.56], [1, 0.56]] as const) {
    b.box(leaf, x + px * w * 0.22, bottom + h * py, z(0.08), w * 0.32, h * 0.34, 0.04);
  }
  for (const edge of [-1, 1]) b.box(frame, x + edge * (w / 2 + 0.06), bottom, z(0.06), 0.12, h, 0.14);
  b.box(frame, x, bottom + h, z(0.06), w + 0.24, 0.14, 0.14);
  b.add(brass, new THREE.SphereGeometry(0.045, 8, 6).translate(x + w * 0.38, bottom + h * 0.47, z(0.12)));
}

/** Casita de ladrillo: techo empinado, chimenea alta y ventanas con dintel. */
function buildBrick(b: Builder, plan: HousePlan): void {
  const [left, right, bridge] = plan.walls as [Block, Block, Block];
  for (const body of plan.walls) b.block(brick, body);
  for (const body of [left, right]) b.box(stone, body.x, 0, 0, body.width + 0.06, 0.3, body.depth + 0.12);
  addGable(b, plan, shingles, brick, trim);
  const front = left.depth / 2;
  for (const [x, side] of [[left.x, 1], [left.x, -1], [right.x, -1]] as const) {
    addWindow(b, x, 0.95, side * front, side, 1.3, 1.2, { columns: 3 });
    b.box(stone, x, 2.25, side * front, 1.6, 0.2, 0.1);
  }
  addDoor(b, right.x, 0.2, front, 1, 1, 2.05, doorGreen);
  b.box(stone, right.x, 0, front + 0.35, 1.5, 0.18, 0.7);
  // El túnel: piso de piedra y un marco en cada boca.
  b.box(stone, 0, 0, 0, bridge.width, 0.04, left.depth + 0.6);
  for (const side of [-1, 1]) {
    b.box(stone, 0, bridge.bottom, side * front, bridge.width + 0.3, 0.2, 0.12);
    for (const x of [-1, 1]) b.box(stone, x * (bridge.width / 2 + 0.08), 0.3, side * front, 0.16, 2.2, 0.12);
  }

  const chimney = plan.chimney!;
  b.block(brick, chimney);
  const top = chimney.bottom + chimney.height;
  b.box(stone, chimney.x, top - 0.28, chimney.z, chimney.width + 0.16, 0.14, chimney.depth + 0.16);
  for (const x of [-0.18, 0.18]) {
    b.add(clay, new THREE.CylinderGeometry(0.1, 0.13, 0.3, 10).translate(chimney.x + x, top + 0.14, chimney.z));
  }
}

/** Casa de tablas: techo bajo y porche muy ancho, con columnas sobre bases de piedra. */
function buildWood(b: Builder, plan: HousePlan): void {
  const body = plan.walls[0]!;
  const front = body.z + body.depth / 2;
  const back = body.z - body.depth / 2;
  b.block(siding, body);
  addGable(b, plan, slate, siding, trim);
  for (const x of [-1, 1]) {
    for (const z of [front, back]) b.box(trim, (x * body.width) / 2, 0, z, 0.16, body.height, 0.16);
  }
  addDoor(b, 0, 0.3, front, 1, 1, 2.05, doorRed);
  for (const x of [-1.9, 1.9]) {
    addWindow(b, x, 1, front, 1, 1.4, 1.25, { rows: 2 });
    addWindow(b, x, 1, back, -1, 1.1, 1.25);
  }

  const porch = plan.porch!;
  b.block(planks, porch);
  b.box(stone, 0, 0, porch.z + porch.depth / 2 + 0.02, porch.width, 0.18, 0.05);
  for (const post of plan.posts!) {
    b.box(stone, post.x, post.bottom, post.z, 0.42, 0.75, 0.42);
    b.box(trim, post.x, post.bottom + 0.75, post.z, 0.5, 0.08, 0.5);
    // Columna que se afina hacia arriba.
    const column = new THREE.CylinderGeometry(0.16, 0.26, post.height - 0.83, 4)
      .rotateY(Math.PI / 4)
      .translate(post.x, post.bottom + 0.83 + (post.height - 0.83) / 2, post.z);
    b.add(trim, column);
  }
  b.box(trim, 0, 2.78, plan.posts![0]!.z, body.width, 0.2, 0.2);
}

/** Casa colonial de dos pisos: tejas, zócalo y carpintería de color, rejas de madera, y balcón sobre una galería. */
function buildColonial(b: Builder, plan: HousePlan): void {
  const body = plan.walls[0]!;
  const front = body.z + body.depth / 2;
  const back = body.z - body.depth / 2;
  b.block(lime, body);
  b.box(base, body.x, 0, body.z, body.width + 0.08, 0.7, body.depth + 0.08);
  addGable(b, plan, clay, lime, darkWood);
  // Puntas de las vigas bajo el alero.
  for (let x = -2.8; x <= 2.81; x += 0.56) b.box(darkWood, x, 4.32, front + 0.2, 0.12, 0.14, 0.44);

  addDoor(b, 0, 0, front, 1, 1.4, 2.3, greenWood, darkWood);
  const barred = (x: number, wall: number, side: number) => {
    addWindow(b, x, 0.8, wall, side, 0.9, 1.45, { frame: greenWood, rows: 1 });
    // La ventana sobresale: repisa abajo, tejadito arriba y barrotes adelante.
    b.box(base, x, 0.55, wall + side * 0.14, 1.25, 0.16, 0.34);
    b.box(clay, x, 2.36, wall + side * 0.15, 1.3, 0.1, 0.4);
    for (let i = -2; i <= 2; i++) b.box(greenWood, x + i * 0.2, 0.7, wall + side * 0.26, 0.045, 1.66, 0.045);
    for (const y of [1.1, 1.85]) b.box(greenWood, x, y, wall + side * 0.26, 0.95, 0.045, 0.05);
  };
  for (const x of [-2, 2]) {
    barred(x, front, 1);
    barred(x, back, -1);
    addWindow(b, x, 2.95, back, -1, 0.9, 1.1, { frame: greenWood });
  }

  const balcony = plan.balcony!;
  const edge = balcony.z + balcony.depth / 2 - 0.05;
  const rail = balcony.bottom + balcony.height;
  b.box(darkWood, 0, balcony.bottom, balcony.z, balcony.width, 0.14, balcony.depth);
  b.box(darkWood, 0, rail - 0.08, edge, balcony.width, 0.08, 0.1);
  for (let x = -balcony.width / 2 + 0.05; x <= balcony.width / 2; x += 0.175) {
    b.box(darkWood, x, balcony.bottom, edge, 0.05, balcony.height, 0.05);
  }
  for (const x of [-1, 1]) {
    b.box(darkWood, x * (balcony.width / 2 - 0.05), rail - 0.08, balcony.z, 0.1, 0.08, balcony.depth);
  }
  for (const post of plan.posts!) {
    b.box(base, post.x, 0, post.z, 0.4, 0.45, 0.4);
    b.block(darkWood, post);
    b.box(darkWood, post.x, balcony.bottom - 0.16, post.z, 0.7, 0.16, 0.3);
  }
  b.box(stone, 0, 0, balcony.z, balcony.width, 0.04, balcony.depth);
  for (const x of [-0.95, 0.95]) addDoor(b, x, 2.74, front, 1, 0.9, 1.75, greenWood, darkWood);
}

/** Casa moderna: un paso techado entre dos volúmenes rectos, techos planos y ventanas grandes. */
function buildModern(b: Builder, plan: HousePlan): void {
  const [main, wing] = plan.walls as [Block, Block];
  b.block(plaster, main);
  b.block(planks, wing);
  for (const slab of plan.slabs) {
    b.block(graphite, slab);
    b.box(trim, slab.x, slab.bottom - 0.05, slab.z, slab.width - 0.2, 0.06, slab.depth - 0.2);
  }
  const front = main.depth / 2;
  addWindow(b, -2.6, 0.25, front, 1, 3, 2.35, { columns: 3, rows: 1, frame: graphite });
  addDoor(b, -0.45, 0, front, 1, 0.95, 2.3, doorRed, graphite);
  addWindow(b, 3.55, 0.9, wing.z + wing.depth / 2, 1, 1.2, 0.9, { rows: 1, frame: graphite });
  addWindow(b, -2.1, 1.2, -front, -1, 3.4, 1, { columns: 4, rows: 1, frame: graphite });
  b.box(planks, -4.42, 0, front - 0.8, 0.06, 3, 1.4);
  b.box(stone, 1.35, 0, -0.5, 2.3, 0.04, 4.4);
  b.box(stone, -1.8, 0, front + 0.3, 4, 0.1, 0.55);
}

const BUILDERS = { brick: buildBrick, wood: buildWood, colonial: buildColonial, modern: buildModern };

export function createHouse({ x, z, style, facing }: House): THREE.Group {
  const builder = new Builder();
  BUILDERS[style](builder, HOUSE_PLANS[style]);
  const house = builder.build();
  house.position.set(x, 0, z);
  if (facing < 0) house.rotation.y = Math.PI;
  return house;
}
