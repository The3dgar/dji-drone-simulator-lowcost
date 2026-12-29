import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatTime, loadBest, loadSettings, saveBest, saveSettings } from '../src/game/storage';

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  });
});
afterEach(() => void vi.unstubAllGlobals());

describe('récords y ajustes', () => {
  it('guarda el mejor tiempo de cada modo por separado', () => {
    expect(saveBest('n', 40)).toBe(true);
    expect(saveBest('n', 45)).toBe(false);
    expect(saveBest('n', 35)).toBe(true);
    expect(loadBest('n')).toBe(35);
    expect(loadBest('s')).toBeNull();
  });

  it('el avión tiene sus propios récords', () => {
    saveBest('n', 40);
    expect(loadBest('n', 'plane')).toBeNull();
    expect(saveBest('n', 50, 'plane')).toBe(true);
    expect(loadBest('n')).toBe(40);
    expect(loadBest('n', 'plane')).toBe(50);
  });

  it('cada mapa tiene sus propios récords, y los del parque no cambian de nombre', () => {
    localStorage.setItem('drone.best.n', '40');
    localStorage.setItem('drone.best.plane.n', '50');
    expect(loadBest('n')).toBe(40);
    expect(loadBest('n', 'plane')).toBe(50);
    expect(saveBest('n', 60, 'car', 'snow')).toBe(true);
    expect(loadBest('n', 'car', 'snow')).toBe(60);
    expect(loadBest('n', 'car')).toBeNull();
    expect(loadBest('n', 'drone', 'snow')).toBeNull();
  });

  it('recuerda el mapa y el carrito', () => {
    expect(loadSettings().map).toBe('park');
    saveSettings({ ...loadSettings(), map: 'snow', vehicle: 'car' });
    expect(loadSettings()).toMatchObject({ map: 'snow', vehicle: 'car' });
    localStorage.setItem('drone.settings', '{"map":"luna"}');
    expect(loadSettings().map).toBe('park');
  });

  it('recuerda si el ruido del motor está apagado', () => {
    expect(loadSettings().motor).toBe(true);
    saveSettings({ ...loadSettings(), motor: false });
    expect(loadSettings()).toMatchObject({ motor: false, muted: false });
  });

  it('recuerda el vehículo', () => {
    expect(loadSettings().vehicle).toBe('drone');
    saveSettings({ ...loadSettings(), vehicle: 'plane' });
    expect(loadSettings().vehicle).toBe('plane');
    localStorage.setItem('drone.settings', '{"vehicle":"barco"}');
    expect(loadSettings().vehicle).toBe('drone');
  });

  it('guarda los ajustes e ignora los datos dañados', () => {
    saveSettings({ ...loadSettings(), mode: 's', assist: false, dinos: false });
    expect(loadSettings()).toMatchObject({ mode: 's', assist: false, dinos: false });

    for (const bad of ['{"mode":"toString","muted":"x","dinos":"no"}', 'no es json', 'null']) {
      localStorage.setItem('drone.settings', bad);
      expect(loadSettings()).toMatchObject({ mode: 'peque', assist: true, muted: false, dinos: true });
    }
  });

  it('recuerda el desenfoque y respeta si el sistema pide menos movimiento', () => {
    expect(loadSettings().motionBlur).toBe(true);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(loadSettings().motionBlur).toBe(false);
    localStorage.setItem('drone.settings', '{"motionBlur":"x"}');
    expect(loadSettings().motionBlur).toBe(false);
    saveSettings({ ...loadSettings(), motionBlur: true });
    expect(loadSettings().motionBlur).toBe(true);
  });

  it('sigue funcionando si el navegador no deja guardar', () => {
    const blocked = () => {
      throw new Error('bloqueado');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(loadSettings().mode).toBe('peque');
    expect(saveBest('n', 10)).toBe(true);
    expect(loadBest('n')).toBeNull();
  });

  it('muestra bien el tiempo', () => {
    expect(formatTime(5.04)).toBe('0:05.0');
    expect(formatTime(59.99)).toBe('0:59.9');
    expect(formatTime(75.3)).toBe('1:15.3');
  });
});
