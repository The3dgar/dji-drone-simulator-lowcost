/** Sonidos generados con Web Audio, sin archivos. */
export class GameAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private motor?: { oscillators: OscillatorNode[]; gain: GainNode };
  private muted = false;

  /** Hay que llamarlo después de un clic: el navegador no permite sonido antes. */
  start(): void {
    if (this.context) {
      void this.context.resume();
      return;
    }
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = this.muted ? 0 : 1;
    master.connect(context.destination);

    const gain = context.createGain();
    gain.gain.value = 0;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.connect(gain).connect(master);
    // Dos tonos casi iguales suenan como varias hélices.
    const oscillators = [0, 9].map((detune) => {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = 130;
      oscillator.detune.value = detune;
      oscillator.connect(filter);
      oscillator.start();
      return oscillator;
    });

    this.context = context;
    this.master = master;
    this.motor = { oscillators, gain };
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.context) this.master?.gain.setTargetAtTime(muted ? 0 : 1, this.context.currentTime, 0.02);
  }

  /** `effort` va de 0 a 1. Con null, el motor está apagado. `pitch` es el tono más grave, en Hz. */
  setMotor(effort: number | null, pitch = 130): void {
    if (!this.context || !this.motor) return;
    const now = this.context.currentTime;
    this.motor.gain.gain.setTargetAtTime(effort === null ? 0 : 0.016 + effort * 0.014, now, 0.08);
    for (const oscillator of this.motor.oscillators) {
      oscillator.frequency.setTargetAtTime(pitch * (1 + (effort ?? 0) * 0.7), now, 0.1);
    }
  }

  /** Bocina del carrito: «pi-piii». */
  horn(): void {
    for (const [delay, length] of [[0, 0.1], [0.15, 0.3]] as const) {
      this.tone(440, delay, length, 'square', 0.07);
      this.tone(554, delay, length, 'square', 0.07);
    }
  }

  ring(): void {
    this.notes([880, 1320], 0.09);
  }

  finish(): void {
    this.notes([523, 659, 784, 1047, 784, 1047], 0.14);
  }

  bump(): void {
    this.tone(150, 0, 0.12, 'triangle', 0.25, 70);
  }

  crash(): void {
    this.tone(220, 0, 0.5, 'triangle', 0.35, 50);
  }

  /** Aviso de pérdida: tres pitidos cortos. */
  stall(): void {
    for (const delay of [0, 0.16, 0.32]) this.tone(620, delay, 0.12, 'triangle', 0.16);
  }

  /** Chillido corto del raptor negro. */
  spotted(): void {
    this.tone(520, 0, 0.18, 'triangle', 0.2, 900);
    this.tone(900, 0.18, 0.35, 'triangle', 0.2, 420);
  }

  /** Rugido grave y suave, para no asustar. */
  roar(): void {
    this.tone(95, 0, 1.2, 'sawtooth', 0.1, 48);
    this.tone(142, 0.05, 1, 'triangle', 0.2, 62);
    this.tone(101, 0.1, 1.1, 'triangle', 0.2, 45);
  }

  private notes(frequencies: number[], gap: number): void {
    frequencies.forEach((frequency, i) => this.tone(frequency, i * gap, 0.25, 'sine', 0.18));
  }

  private tone(
    frequency: number, delay: number, length: number, type: OscillatorType, volume: number, end = frequency,
  ): void {
    if (!this.context || !this.master) return;
    const at = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    oscillator.frequency.exponentialRampToValueAtTime(end, at + length);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(at);
    oscillator.stop(at + length);
  }
}
