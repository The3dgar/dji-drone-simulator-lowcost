import { FLIGHT_MODES, type ModeId } from '../sim/flightModes';

export type VehicleId = 'drone' | 'plane' | 'car';
const VEHICLES: readonly VehicleId[] = ['drone', 'plane', 'car'];
export type MapId = 'park' | 'snow';
const MAPS: readonly MapId[] = ['park', 'snow'];

export interface Settings {
  map: MapId;
  vehicle: VehicleId;
  mode: ModeId;
  dinos: boolean;
  assist: boolean;
  muted: boolean;
  /** Ruido del motor. Lo demás sigue sonando. */
  motor: boolean;
  voice: boolean;
  lowQuality: boolean;
  motionBlur: boolean;
  invertWheel: boolean;
  showFps: boolean;
}

const DEFAULTS: Settings = {
  map: 'park',
  vehicle: 'drone',
  mode: 'peque',
  dinos: true,
  assist: true,
  muted: false,
  motor: true,
  voice: true,
  lowQuality: false,
  motionBlur: true,
  invertWheel: false,
  showFps: false,
};

const SETTINGS_KEY = 'drone.settings';
/** Los récords del parque y del drone conservan su nombre de siempre. */
const bestKey = (mode: ModeId, vehicle: VehicleId, map: MapId) =>
  ['drone.best', map === 'park' ? '' : map, vehicle === 'drone' ? '' : vehicle, mode].filter(Boolean).join('.');

/** Si el navegador bloquea el almacenamiento, el juego sigue sin guardar. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // No se pudo guardar.
  }
}

/** Si el sistema pide menos movimiento, el desenfoque viene apagado. */
function defaults(): Settings {
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  return { ...DEFAULTS, motionBlur: !calm };
}

export function loadSettings(): Settings {
  const settings = defaults();
  try {
    const saved = JSON.parse(read(SETTINGS_KEY) ?? '{}') as Partial<Record<keyof Settings, unknown>>;
    for (const key of ['dinos', 'assist', 'muted', 'motor', 'voice', 'lowQuality', 'motionBlur', 'invertWheel', 'showFps'] as const) {
      const value = saved[key];
      if (typeof value === 'boolean') settings[key] = value;
    }
    settings.vehicle = VEHICLES.find((id) => id === saved.vehicle) ?? settings.vehicle;
    settings.map = MAPS.find((id) => id === saved.map) ?? settings.map;
    if (typeof saved.mode === 'string' && Object.hasOwn(FLIGHT_MODES, saved.mode)) {
      settings.mode = saved.mode as ModeId;
    }
  } catch {
    return defaults();
  }
  return settings;
}

export const saveSettings = (settings: Settings) => write(SETTINGS_KEY, JSON.stringify(settings));

export function loadBest(mode: ModeId, vehicle: VehicleId = 'drone', map: MapId = 'park'): number | null {
  const value = Number(read(bestKey(mode, vehicle, map)));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Guarda el tiempo si es el mejor. Devuelve true si es un récord. */
export function saveBest(mode: ModeId, seconds: number, vehicle: VehicleId = 'drone', map: MapId = 'park'): boolean {
  const best = loadBest(mode, vehicle, map);
  if (best !== null && best <= seconds) return false;
  write(bestKey(mode, vehicle, map), String(seconds));
  return true;
}

export function formatTime(seconds: number): string {
  const tenths = Math.floor(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  return `${minutes}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}
