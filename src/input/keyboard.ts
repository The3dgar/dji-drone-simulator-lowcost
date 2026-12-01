const FLIGHT_KEYS = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE',
]);
const ACTION_KEYS = new Set(['Space', 'KeyV', 'KeyR', 'Escape']);

export class Keyboard {
  /** Solo captura teclas mientras se juega, para no interferir con los menús. */
  enabled = false;
  onAction: (code: string) => void = () => undefined;
  private pressed = new Set<string>();

  constructor() {
    addEventListener('keydown', (event) => {
      if (!this.enabled || event.ctrlKey || event.altKey || event.metaKey) return;
      if (FLIGHT_KEYS.has(event.code)) this.pressed.add(event.code);
      else if (!ACTION_KEYS.has(event.code)) return;
      else if (!event.repeat) this.onAction(event.code);
      event.preventDefault();
    });
    addEventListener('keyup', (event) => this.pressed.delete(event.code));
    addEventListener('blur', () => this.clear());
  }

  axis(negative: string, positive: string): number {
    return Number(this.pressed.has(positive)) - Number(this.pressed.has(negative));
  }

  clear(): void {
    this.pressed.clear();
  }
}
