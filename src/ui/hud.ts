import { formatTime } from '../game/storage';

export type HudButton = 'camera' | 'respawn' | 'sound' | 'pause';

export interface HudState {
  height: number;
  speed: number;
  hint: string;
  muted: boolean;
  fps: number | null;
  /** Solo en el circuito. `time` es null en Peque. */
  course: {
    done: number;
    total: number;
    time: number | null;
    /** Ángulo hacia el aro en radianes: 0 es adelante y positivo es a la derecha. */
    bearing: number;
    distance: number;
    /** Cuánto más alto (+) o más bajo (-) está el aro, en metros. */
    rise: number;
  } | null;
}

export class Hud {
  private readonly root = document.createElement('div');
  private readonly parts: Record<string, HTMLElement> = {};

  constructor(parent: HTMLElement, onButton: (button: HudButton) => void) {
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="hud-info">
        <span>↕️ <b data-part="height"></b> m</span>
        <span>💨 <b data-part="speed"></b> m/s</span>
        <small data-part="fps"></small>
      </div>
      <div class="hud-course" data-part="course">
        <div class="hud-count">⭕ <b data-part="count"></b> <span data-part="time"></span></div>
        <div class="hud-arrow" data-part="arrow" aria-hidden="true">⬆</div>
        <div data-part="distance"></div>
      </div>
      <div class="hud-buttons">
        <button data-button="camera" title="Cambiar cámara (V)" aria-label="Cambiar cámara">📷</button>
        <button data-button="respawn" title="Reiniciar (R)" aria-label="Volver a un lugar seguro">🔄</button>
        <button data-button="sound" data-part="sound" title="Sonido" aria-label="Sonido"></button>
        <button data-button="pause" title="Pausa (Esc)" aria-label="Pausa">⏸️</button>
      </div>
      <div class="hud-hint" data-part="hint" role="status"></div>`;
    parent.append(this.root);

    for (const part of this.root.querySelectorAll<HTMLElement>('[data-part]')) {
      this.parts[part.dataset.part!] = part;
    }
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-button]')) {
      button.onclick = () => {
        button.blur(); // Si no, Espacio volvería a presionar el botón.
        onButton(button.dataset.button as HudButton);
      };
    }
  }

  set visible(visible: boolean) {
    this.root.hidden = !visible;
  }

  update({ height, speed, hint, muted, fps, course }: HudState): void {
    this.text('height', height.toFixed(1));
    this.text('speed', speed.toFixed(1));
    this.text('fps', fps === null ? '' : `${fps.toFixed(0)} fps`);
    this.text('sound', muted ? '🔇' : '🔊');
    this.text('hint', hint);
    this.parts.hint!.hidden = hint === '';
    this.parts.course!.hidden = course === null;
    if (!course) return;

    const level = course.rise > 1 ? ' · sube 🔼' : course.rise < -1 ? ' · baja 🔽' : '';
    this.text('count', `${course.done} / ${course.total}`);
    this.text('time', course.time === null ? '' : `⏱️ ${formatTime(course.time)}`);
    this.text('distance', `${course.distance.toFixed(0)} m${level}`);
    this.parts.arrow!.style.rotate = `${course.bearing}rad`;
  }

  private text(part: string, value: string): void {
    const element = this.parts[part]!;
    if (element.textContent !== value) element.textContent = value;
  }
}
