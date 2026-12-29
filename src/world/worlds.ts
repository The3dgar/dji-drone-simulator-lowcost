import { PARK_COURSES, type Courses } from '../game/ringCourse';
import type { MapId } from '../game/storage';
import { FLAT, type Collider } from '../sim/collisions';
import { DINOS } from '../sim/dinosaurs';
import type { Fauna } from '../sim/herd';
import { HUNTERS } from '../sim/hunter';
import { SKY_HUNTERS } from '../sim/skyHunter';
import { PARK_COLLIDERS } from './parkLayout';
import {
  SNOW_COLLIDERS, SNOW_COURSES, SNOW_DINOS, SNOW_HUNTERS, SNOW_SKIES, snowGround, snowSlide,
} from './snowLayout';

export type { MapId };

/** Todo lo que cambia de un mapa a otro, menos los gráficos. */
export interface World extends Fauna {
  id: MapId;
  colliders: readonly Collider[];
  courses: Courses;
  /** Lo que tardan (s) las ruedas del carrito en agarrar en cada lugar. */
  slide: (x: number, z: number) => number;
}

export const WORLDS: Record<MapId, World> = {
  park: {
    id: 'park',
    ground: FLAT, colliders: PARK_COLLIDERS, dinos: DINOS, hunters: HUNTERS, skies: SKY_HUNTERS,
    courses: PARK_COURSES,
    slide: () => 0.05,
  },
  snow: {
    id: 'snow',
    ground: snowGround, colliders: SNOW_COLLIDERS, dinos: SNOW_DINOS, hunters: SNOW_HUNTERS, skies: SNOW_SKIES,
    courses: SNOW_COURSES, slide: snowSlide,
  },
};
