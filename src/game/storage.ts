import { FLIGHT_MODES, type ModeId } from '../sim/flightModes';

export interface Settings {
  mode: ModeId;
  dinos: boolean;
  assist: boolean;
  muted: boolean;
  lowQuality: boolean;
  invertWheel: boolean;
  showFps: boolean;
}

const DEFAULTS: Settings = {
  mode: 'peque',
  dinos: true,
  assist: true,
  muted: false,
  lowQuality: false,
  invertWheel: false,
  showFps: false,
};

const SETTINGS_KEY = 'drone.settings';
const bestKey = (mode: ModeId) => `drone.best.${mode}`;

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

export function loadSettings(): Settings {
  const settings = { ...DEFAULTS };
  try {
    const saved = JSON.parse(read(SETTINGS_KEY) ?? '{}') as Partial<Record<keyof Settings, unknown>>;
    for (const key of ['dinos', 'assist', 'muted', 'lowQuality', 'invertWheel', 'showFps'] as const) {
      const value = saved[key];
      if (typeof value === 'boolean') settings[key] = value;
    }
    if (typeof saved.mode === 'string' && Object.hasOwn(FLIGHT_MODES, saved.mode)) {
      settings.mode = saved.mode as ModeId;
    }
  } catch {
    return { ...DEFAULTS };
  }
  return settings;
}

export const saveSettings = (settings: Settings) => write(SETTINGS_KEY, JSON.stringify(settings));

export function loadBest(mode: ModeId): number | null {
  const value = Number(read(bestKey(mode)));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Guarda el tiempo si es el mejor. Devuelve true si es un récord. */
export function saveBest(mode: ModeId, seconds: number): boolean {
  const best = loadBest(mode);
  if (best !== null && best <= seconds) return false;
  write(bestKey(mode), String(seconds));
  return true;
}

export function formatTime(seconds: number): string {
  const tenths = Math.floor(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  return `${minutes}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}
