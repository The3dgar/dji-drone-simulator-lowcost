export type ModeId = 'peque' | 'c' | 'n' | 's';

export interface FlightMode {
  id: ModeId;
  name: string;
  icon: string;
  /** Velocidades en m/s. */
  speed: number;
  up: number;
  down: number;
  /** Giro en rad/s e inclinación en radianes. */
  yawRate: number;
  tilt: number;
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** C, N y S usan los límites publicados del Mini 2. Peque es un modo propio del juego. */
export const FLIGHT_MODES: Record<ModeId, FlightMode> = {
  peque: { id: 'peque', name: 'Peque', icon: '🐣', speed: 2, up: 1, down: 0.8, yawRate: rad(30), tilt: rad(10) },
  c: { id: 'c', name: 'C · Suave', icon: '🐢', speed: 6, up: 2, down: 1.5, yawRate: rad(30), tilt: rad(25) },
  n: { id: 'n', name: 'N · Normal', icon: '🚁', speed: 10, up: 3, down: 3, yawRate: rad(60), tilt: rad(25) },
  s: { id: 's', name: 'S · Rápido', icon: '🚀', speed: 16, up: 5, down: 3.5, yawRate: rad(130), tilt: rad(40) },
};
