import type { MapId, Settings, VehicleId } from '../game/storage';
import { FLIGHT_MODES, type ModeId } from '../sim/flightModes';

export type Screen = 'menu' | 'settings' | 'pause' | 'lost' | 'center' | 'result';
export type MenuAction =
  | 'free' | 'course' | 'fullscreen' | 'connect' | 'diagnostics' | 'settings' | 'back'
  | 'resume' | 'restart' | 'menu' | 'keyboard';

type Toggle = 'dinos' | 'assist' | 'motor' | 'voice' | 'invertWheel' | 'lowQuality' | 'motionBlur' | 'showFps';

const TOGGLES: [key: Toggle, label: string][] = [
  ['assist', 'Ayudas del modo Peque (frenar cerca de las cosas, límite de altura y de zona)'],
  ['motor', 'Ruido del motor (drone, avioncito y carrito)'],
  ['voice', 'Voz que avisa y anima (usa una voz en español instalada en la compu)'],
  ['invertWheel', 'Invertir la rueda de la cámara'],
  ['motionBlur', 'Desenfoque al moverse rápido (con gráficos livianos no se usa)'],
  ['lowQuality', 'Gráficos livianos (si va lento)'],
  ['showFps', 'Mostrar los fps'],
];

export class Menu {
  private readonly root = document.createElement('div');

  constructor(
    parent: HTMLElement,
    private readonly settings: Settings,
    handlers: { onAction: (action: MenuAction) => void; onSettings: () => void },
  ) {
    this.root.className = 'overlay';
    this.root.innerHTML = `
      <section class="panel" data-screen="menu">
        <h1>¡A jugar! 🚁</h1>
        <div class="vehicles" role="group" aria-label="Qué manejar">
          <button data-vehicle="drone"><span>🚁</span> Drone</button>
          <button data-vehicle="plane"><span>🛩️</span> Avioncito</button>
          <button data-vehicle="car"><span>🚙</span> Carrito</button>
        </div>
        <div class="vehicles maps" role="group" aria-label="Dónde jugar">
          <button data-map="park"><span>🌳</span> Parque</button>
          <button data-map="snow"><span>🏔️</span> Montaña nevada</button>
        </div>
        <div class="modes" role="group" aria-label="Velocidad">
          ${Object.values(FLIGHT_MODES)
            .map(({ id, icon, name }) => `<button data-mode="${id}"><span>${icon}</span>${name}</button>`)
            .join('')}
        </div>
        <label class="dinos"><input type="checkbox" data-toggle="dinos" /> 🦖 Mostrar dinosaurios 🦕</label>
        <div class="games">
          <button class="primary" data-action="free"><span>🧭</span>Paseo libre</button>
          <button class="primary" data-action="course"><span>⭕</span>Circuito de aros</button>
        </div>
        <p data-text="best"></p>
        <div class="actions">
          <button data-action="connect">🎮 Conectar control</button>
          <button data-action="fullscreen"></button>
          <button data-action="settings">⚙️ Para papá</button>
        </div>
        <p class="status" data-text="rc" role="status"></p>
        <p class="safety">El drone real va <strong>apagado y guardado</strong>. Aquí chocar es gratis 😄</p>
        <details>
          <summary>⌨️ Teclado</summary>
          <p><b>🚁 Drone:</b> <b>W/S</b> subir y bajar · <b>A/D</b> girar · <b>Flechas</b> mover · <b>Espacio</b> despegar y aterrizar ·
            <b>Q/E</b> inclinar la cámara · <b>V</b> cambiar de cámara · <b>R</b> reiniciar · <b>Esc</b> pausa</p>
          <p><b>🛩️ Avioncito:</b> <b>W/S</b> acelerar y frenar · <b>A/D</b> o <b>←/→</b> doblar · <b>↓</b> subir la nariz ·
            <b>↑</b> bajarla · <b>Espacio</b> despegar y aterrizar solo</p>
          <p><b>🚙 Carrito:</b> <b>↑</b> acelerar · <b>↓</b> frenar y marcha atrás · <b>←/→</b> doblar · <b>Espacio</b> bocina ·
            <b>R</b> volver a la salida</p>
        </details>
      </section>

      <section class="panel" data-screen="settings">
        <h1>⚙️ Para papá</h1>
        ${TOGGLES.map(
          ([key, label]) => `<label><input type="checkbox" data-toggle="${key}" /> ${label}</label>`,
        ).join('')}
        <p>El Mini 2 real <strong>no esquiva obstáculos</strong>: las ayudas son solo del juego.
          Al terminar, apaga y enciende el control. Antes de volar de verdad, comprueba en DJI Fly que responda normal.</p>
        <div class="actions">
          <button data-action="diagnostics">🎮 Probar control</button>
          <button class="primary" data-action="back">Listo</button>
        </div>
      </section>

      <section class="panel" data-screen="pause">
        <h1>⏸️ Pausa</h1>
        <div class="stack">
          <button class="primary" data-action="resume">▶️ Seguir</button>
          <button data-action="restart">🔄 Empezar de nuevo</button>
          <button data-action="settings">⚙️ Para papá</button>
          <button data-action="menu">🏠 Menú</button>
        </div>
      </section>

      <section class="panel" data-screen="lost">
        <h1>🔌 Se cortó el control</h1>
        <p>El juego está en pausa. Revisa el cable.</p>
        <p class="status" data-text="rc" role="status"></p>
        <div class="stack">
          <button class="primary" data-action="connect">🎮 Reconectar</button>
          <button data-action="keyboard">⌨️ Seguir con el teclado</button>
          <button data-action="menu">🏠 Menú</button>
        </div>
      </section>

      <section class="panel" data-screen="center">
        <h1>🎮 Suelta los sticks</h1>
        <p>Cuando estén en el centro, ¡empezamos!</p>
        <button data-action="menu">🏠 Menú</button>
      </section>

      <section class="panel" data-screen="result">
        <h1>¡Lo lograste!</h1>
        <p class="stars">⭐⭐⭐</p>
        <p class="result" data-text="result"></p>
        <div class="stack">
          <button class="primary" data-action="restart">🔄 Otra vez</button>
          <button data-action="menu">🏠 Menú</button>
        </div>
      </section>`;
    parent.append(this.root);

    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-action]')) {
      button.onclick = () => {
        button.blur();
        handlers.onAction(button.dataset.action as MenuAction);
      };
    }
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
      button.onclick = () => {
        this.settings.mode = button.dataset.mode as ModeId;
        this.refresh();
        handlers.onSettings();
      };
    }
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-vehicle]')) {
      button.onclick = () => {
        this.settings.vehicle = button.dataset.vehicle as VehicleId;
        this.refresh();
        handlers.onSettings();
      };
    }
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-map]')) {
      button.onclick = () => {
        this.settings.map = button.dataset.map as MapId;
        this.refresh();
        handlers.onSettings();
      };
    }
    for (const input of this.root.querySelectorAll<HTMLInputElement>('[data-toggle]')) {
      input.onchange = () => {
        this.settings[input.dataset.toggle as Toggle] = input.checked;
        handlers.onSettings();
      };
    }
    this.refresh();
  }

  show(screen: Screen | null): void {
    this.root.hidden = screen === null;
    for (const panel of this.root.querySelectorAll<HTMLElement>('[data-screen]')) {
      panel.hidden = panel.dataset.screen !== screen;
    }
  }

  text(name: 'best' | 'result', value: string): void {
    this.root.querySelector(`[data-text="${name}"]`)!.textContent = value;
  }

  updateRc(status: string, message: string): void {
    for (const element of this.root.querySelectorAll<HTMLElement>('[data-text="rc"]')) {
      if (element.textContent !== message) element.textContent = message;
      element.dataset.status = status;
    }
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-action="connect"]')) {
      button.disabled = !['idle', 'error'].includes(status);
    }
  }

  updateFullscreen(): void {
    const button = this.root.querySelector<HTMLButtonElement>('[data-action="fullscreen"]')!;
    button.hidden = !document.fullscreenEnabled;
    button.textContent = document.fullscreenElement ? '↙️ Salir de pantalla completa' : '⛶ Pantalla completa';
  }

  confetti(): void {
    const colors = ['#ff5d8f', '#ffd23f', '#4d8fd1', '#4caf50', '#9d6bff'];
    const box = document.createElement('div');
    box.className = 'confetti';
    for (let i = 0; i < 80; i++) {
      const piece = document.createElement('i');
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length]!;
      piece.style.animationDelay = `${Math.random() * 1.2}s`;
      piece.style.animationDuration = `${2.2 + Math.random() * 1.6}s`;
      box.append(piece);
    }
    this.root.append(box);
    setTimeout(() => box.remove(), 5500);
  }

  private refresh(): void {
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === this.settings.mode));
    }
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-vehicle]')) {
      button.setAttribute('aria-pressed', String(button.dataset.vehicle === this.settings.vehicle));
    }
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-map]')) {
      button.setAttribute('aria-pressed', String(button.dataset.map === this.settings.map));
    }
    for (const input of this.root.querySelectorAll<HTMLInputElement>('[data-toggle]')) {
      input.checked = this.settings[input.dataset.toggle as Toggle];
    }
  }
}
