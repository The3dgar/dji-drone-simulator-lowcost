export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Altura del suelo (m) en cada punto. Nunca es negativa. */
export type Ground = (x: number, z: number) => number;

export const FLAT: Ground = () => 0;

export type Collider =
  | { type: 'box'; min: Vec3; max: Vec3 }
  | { type: 'cylinder'; x: number; z: number; radius: number; bottom: number; top: number }
  | { type: 'sphere'; center: Vec3; radius: number }
  /** Parte de un dinosaurio. Se puede mover, así que no se puede aterrizar encima. */
  | { type: 'capsule'; a: Vec3; b: Vec3; radius: number }
  /** Suelo con lomas y montañas. */
  | { type: 'terrain'; height: Ground }
  /** Aro vertical: `axis` es la dirección horizontal (unitaria) en la que se cruza. */
  | { type: 'ring'; center: Vec3; radius: number; tube: number; axis: { x: number; z: number } };

export interface Surface {
  /** Distancia a la superficie. Es negativa si el punto está adentro. */
  distance: number;
  /** Dirección unitaria desde el obstáculo hacia el punto. */
  normal: Vec3;
}

export const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

export function addScaled(target: Vec3, direction: Vec3, amount: number): void {
  target.x += direction.x * amount;
  target.y += direction.y * amount;
  target.z += direction.z * amount;
}

/** Cuánto sube el suelo por metro hacia +x y hacia +z. */
export function slopeAt(ground: Ground, x: number, z: number, reach = 0.35): { x: number; z: number } {
  if (ground === FLAT) return { x: 0, z: 0 };
  return {
    x: (ground(x + reach, z) - ground(x - reach, z)) / (reach * 2),
    z: (ground(x, z + reach) - ground(x, z - reach)) / (reach * 2),
  };
}

function fromPoint(p: Vec3, center: Vec3, radius: number): Surface {
  const d = { x: p.x - center.x, y: p.y - center.y, z: p.z - center.z };
  const length = Math.hypot(d.x, d.y, d.z);
  const normal =
    length > 1e-9 ? { x: d.x / length, y: d.y / length, z: d.z / length } : { x: 0, y: 1, z: 0 };
  return { distance: length - radius, normal };
}

/** Descarte rápido: true si seguro está a más de `reach` metros. Si da false, hay que medir con `surfaceOf`. */
export function isFar(c: Collider, { x, z }: { x: number; z: number }, reach: number): boolean {
  switch (c.type) {
    case 'terrain':
    case 'ring':
      return false;
    case 'box':
      return x < c.min.x - reach || x > c.max.x + reach || z < c.min.z - reach || z > c.max.z + reach;
    case 'capsule': {
      const { a, b } = c;
      const far = reach + c.radius;
      return (x < a.x - far && x < b.x - far) || (x > a.x + far && x > b.x + far) ||
        (z < a.z - far && z < b.z - far) || (z > a.z + far && z > b.z + far);
    }
    default: {
      const center = c.type === 'sphere' ? c.center : c;
      const far = reach + c.radius;
      return Math.abs(x - center.x) > far || Math.abs(z - center.z) > far;
    }
  }
}

export function surfaceOf(collider: Collider, p: Vec3): Surface {
  switch (collider.type) {
    case 'sphere':
      return fromPoint(p, collider.center, collider.radius);

    case 'capsule': {
      const { a, b, radius } = collider;
      const line = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
      const toPoint = { x: p.x - a.x, y: p.y - a.y, z: p.z - a.z };
      const t = Math.max(0, Math.min(1, dot(toPoint, line) / Math.max(1e-9, dot(line, line))));
      const nearest = { x: a.x, y: a.y, z: a.z };
      addScaled(nearest, line, t);
      return fromPoint(p, nearest, radius);
    }

    case 'terrain': {
      const slope = slopeAt(collider.height, p.x, p.z);
      const up = 1 / Math.hypot(slope.x, 1, slope.z);
      return {
        distance: (p.y - collider.height(p.x, p.z)) * up,
        normal: { x: -slope.x * up, y: up, z: -slope.z * up },
      };
    }

    case 'box': {
      const { min, max } = collider;
      const nearest = {
        x: Math.max(min.x, Math.min(max.x, p.x)),
        y: Math.max(min.y, Math.min(max.y, p.y)),
        z: Math.max(min.z, Math.min(max.z, p.z)),
      };
      const outside = fromPoint(p, nearest, 0);
      if (outside.distance > 1e-9) return outside;

      // Adentro: se sale por la cara más cercana.
      const faces: Surface[] = [
        { distance: min.x - p.x, normal: { x: -1, y: 0, z: 0 } },
        { distance: p.x - max.x, normal: { x: 1, y: 0, z: 0 } },
        { distance: min.y - p.y, normal: { x: 0, y: -1, z: 0 } },
        { distance: p.y - max.y, normal: { x: 0, y: 1, z: 0 } },
        { distance: min.z - p.z, normal: { x: 0, y: 0, z: -1 } },
        { distance: p.z - max.z, normal: { x: 0, y: 0, z: 1 } },
      ];
      return faces.reduce((best, face) => (face.distance > best.distance ? face : best));
    }

    case 'cylinder': {
      const dx = p.x - collider.x;
      const dz = p.z - collider.z;
      const length = Math.hypot(dx, dz);
      const out = length > 1e-9 ? { x: dx / length, z: dz / length } : { x: 1, z: 0 };
      const side = length - collider.radius;
      const above = p.y - collider.top;
      const below = collider.bottom - p.y;
      const cap = Math.max(above, below);
      const capDirection = above >= below ? 1 : -1;

      if (side <= 0 && cap <= 0) {
        return side > cap
          ? { distance: side, normal: { x: out.x, y: 0, z: out.z } }
          : { distance: cap, normal: { x: 0, y: capDirection, z: 0 } };
      }
      const h = Math.max(side, 0);
      const v = Math.max(cap, 0);
      const distance = Math.hypot(h, v);
      return {
        distance,
        normal: { x: (out.x * h) / distance, y: (capDirection * v) / distance, z: (out.z * h) / distance },
      };
    }

    case 'ring': {
      const { center, axis, radius, tube } = collider;
      const d = { x: p.x - center.x, y: p.y - center.y, z: p.z - center.z };
      const along = d.x * axis.x + d.z * axis.z;
      let radial: Vec3 = { x: d.x - axis.x * along, y: d.y, z: d.z - axis.z * along };
      let length = Math.hypot(radial.x, radial.y, radial.z);
      if (length < 1e-9) {
        radial = { x: 0, y: 1, z: 0 };
        length = 1;
      }
      const nearest = { x: center.x, y: center.y, z: center.z };
      addScaled(nearest, radial, radius / length);
      return fromPoint(p, nearest, tube);
    }
  }
}

/**
 * Saca la esfera de los obstáculos y hace rebotar su velocidad.
 * `onContact` recibe la velocidad del golpe, la dirección de salida y el obstáculo.
 */
export function resolveCollisions(
  position: Vec3,
  velocity: Vec3,
  radius: number,
  colliders: readonly Collider[],
  bounce: number,
  onContact: (impact: number, normal: Vec3, collider: Collider) => void,
): void {
  for (let pass = 0; pass < 3; pass++) {
    let touched = false;
    for (const collider of colliders) {
      if (isFar(collider, position, radius)) continue;
      const { distance, normal } = surfaceOf(collider, position);
      if (distance >= radius) continue;
      touched = true;
      addScaled(position, normal, radius - distance + 1e-6);
      const speed = dot(velocity, normal);
      if (speed < 0) addScaled(velocity, normal, -(1 + bounce) * speed);
      onContact(Math.max(0, -speed), normal, collider);
    }
    if (!touched) return;
  }
}

/** Altura del piso o techo plano que hay justo debajo de un punto, hasta `below`. */
export function surfaceHeight(colliders: readonly Collider[], x: number, z: number, below: number): number {
  let height = 0;
  for (const c of colliders) {
    if (c.type === 'box') {
      const inside = x >= c.min.x && x <= c.max.x && z >= c.min.z && z <= c.max.z;
      if (inside && c.max.y <= below) height = Math.max(height, c.max.y);
    } else if (c.type === 'terrain') {
      height = Math.max(height, c.height(x, z));
    } else if (c.type === 'cylinder') {
      const inside = Math.hypot(x - c.x, z - c.z) <= c.radius;
      if (inside && c.top <= below) height = Math.max(height, c.top);
    }
  }
  return height;
}
