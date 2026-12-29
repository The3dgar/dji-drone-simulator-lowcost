import { InputManager } from '../input/inputManager';
import { Keyboard } from '../input/keyboard';
import type { WebSerialRc } from '../input/webSerialRc';
import { CarModel } from '../sim/carModel';
import type { Collider } from '../sim/collisions';
import { DinoHerd } from '../sim/herd';
import { FLIGHT_MODES } from '../sim/flightModes';
import { FixedStepper, FlightModel, STEP, type FlightContext, type FlightEvent } from '../sim/flightModel';
import { PlaneModel } from '../sim/planeModel';
import { mountDiagnostics } from '../ui/diagnostics';
import { Hud, type HudButton, type HudState } from '../ui/hud';
import { Menu, type MenuAction, type Screen } from '../ui/menu';
import { GameScene } from '../world/scene';
import { WORLDS, type MapId, type World } from '../world/worlds';
import { GameAudio } from './audio';
import { Copilot } from './copilot';
import { courseFor, RingRun } from './ringCourse';
import { formatTime, loadBest, loadSettings, saveBest, saveSettings } from './storage';
import { Voice } from './voice';

type State = 'menu' | 'playing' | 'paused' | 'lost' | 'center' | 'finished';

const SCREENS: Record<State, Screen | null> = {
  menu: 'menu',
  playing: null,
  paused: 'pause',
  lost: 'lost',
  center: 'center',
  finished: 'result',
};

/** Tiempo que los sticks deben estar centrados antes de seguir. */
const CENTER_SECONDS = 0.4;

export class Game {
  private readonly drone = new FlightModel();
  private readonly plane = new PlaneModel();
  private readonly car = new CarModel();
  /** Lo que se está manejando. Solo cambia al empezar una partida. */
  flight: FlightModel = this.drone;
  /** Los dinosaurios de cada mapa se crean la primera vez que se elige. */
  private readonly herds = new Map<MapId, DinoHerd>();
  world: World = WORLDS.park;
  herd!: DinoHerd;
  state: State = 'menu';
  run: RingRun | null = null;

  private readonly settings = loadSettings();
  private readonly keyboard = new Keyboard();
  private readonly input: InputManager;
  private readonly audio = new GameAudio();
  private readonly voice = new Voice();
  private readonly copilot = new Copilot((cue, now) => this.voice.say(cue, now));
  private readonly stepper = new FixedStepper();
  private readonly scene: GameScene;
  private readonly hud: Hud;
  private readonly menu: Menu;

  private colliders: readonly Collider[] = [];
  /** Segundos jugados, y cuándo empezó la última persecución. */
  private now = 0;
  private spottedAt = -Infinity;
  private watchedAt = 0;
  private centeredFor = 0;
  private alpha = 1;
  private lastFrame = performance.now();
  private fps = { value: 0, frames: 0, since: performance.now() };
  private diagnosticsReady = false;

  constructor(
    canvas: HTMLCanvasElement,
    ui: HTMLElement,
    private readonly diagnostics: HTMLElement,
    private readonly rc: WebSerialRc,
  ) {
    this.scene = new GameScene(canvas);
    this.input = new InputManager(rc, this.keyboard);
    this.hud = new Hud(ui, (button) => this.onHudButton(button));
    this.menu = new Menu(ui, this.settings, {
      onAction: (action) => this.onMenuAction(action),
      onSettings: () => this.applySettings(),
    });
    this.keyboard.onAction = (code) => this.onKey(code);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    // En pantalla completa, el navegador usa Esc para salir: al salir, también se pausa.
    document.addEventListener('fullscreenchange', () => {
      this.menu.updateFullscreen();
      if (!document.fullscreenElement) this.pause();
    });
    this.menu.updateFullscreen();

    this.applySettings();
    this.setState('menu');
    requestAnimationFrame((now) => this.frame(now));
  }

  private frame(now: number): void {
    requestAnimationFrame((next) => this.frame(next));
    const seconds = Math.min(0.1, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.countFps(now);

    this.input.update();
    this.menu.updateRc(this.rc.status, this.rc.message);
    this.updateConnection(seconds);
    if (!this.diagnostics.hidden) return;

    const input = this.input.read();
    if (this.state === 'playing') {
      this.alpha = this.stepper.advance(seconds, () => this.step(input));
    }

    // step() puede haber terminado el circuito, así que hay que volver a mirar el estado.
    const playing = this.isPlaying();
    const wheel = playing ? input.wheel * (this.settings.invertWheel ? -1 : 1) : 0;
    this.updateMotor(playing);
    this.scene.render(
      this.flight,
      this.colliders,
      this.alpha,
      wheel,
      playing ? seconds : 0,
      this.run?.next ?? 0,
    );
    if (playing) this.hud.update(this.hudState());
  }

  private isPlaying(): boolean {
    return this.state === 'playing';
  }

  private step(input: ReturnType<InputManager['read']>): void {
    if (!this.isPlaying()) return;
    if (this.settings.dinos) {
      // En Peque nadie persigue.
      const { roar, spotted } = this.herd.step(STEP, this.flight.position, this.settings.mode !== 'peque');
      if (roar) this.audio.roar();
      if (spotted) {
        this.audio.spotted();
        this.spottedAt = this.now;
      }
    }
    this.now += STEP;
    this.flight.step(STEP, input, this.context());
    for (const event of this.flight.takeEvents()) this.onFlightEvent(event);
    if (this.now - this.watchedAt >= 0.1) {
      this.watchedAt = this.now;
      const { dinos } = this.settings;
      this.copilot.watch({
        now: this.now, flight: this.flight, vehicle: this.settings.vehicle,
        dinos: dinos ? this.herd.dinos : [], chaser: dinos ? this.herd.chaser : null,
      });
    }

    const { run, flight } = this;
    if (!run) return;
    // El tiempo empieza con el primer despegue o, en el carrito, al arrancar.
    const started = flight === this.car ? flight.speed > 0.2 : flight.phase !== 'landed';
    if (run.time > 0 || started) run.time += STEP;
    if (flight.phase === 'crashed' || !run.advance(flight.previous, flight.position)) return;
    if (run.finished) this.finishCourse(run);
    else this.audio.ring();
  }

  private context(): FlightContext {
    const { mode, assist } = this.settings;
    return { mode: FLIGHT_MODES[mode], assist: assist && mode === 'peque', colliders: this.colliders };
  }

  /** Si se corta el control, pausa. Para seguir, los sticks tienen que estar centrados. */
  private updateConnection(seconds: number): void {
    if ((this.state === 'playing' || this.state === 'center') && this.input.lost) {
      this.flight.stop();
      this.setState('lost');
    } else if (this.state === 'lost' && !this.input.lost) {
      this.setState('center');
    } else if (this.state === 'center') {
      this.centeredFor = this.input.centered ? this.centeredFor + seconds : 0;
      if (this.centeredFor >= CENTER_SECONDS) this.setState('playing');
    }
  }

  private setState(state: State): void {
    this.state = state;
    if (state !== 'playing') this.voice.stop();
    this.centeredFor = 0;
    this.keyboard.enabled = state === 'playing';
    this.keyboard.clear();
    this.hud.visible = state === 'playing';
    this.menu.show(SCREENS[state]);
    if (state === 'menu') this.showBest();
  }

  private pause(): void {
    if (this.state === 'playing' || this.state === 'center') this.setState('paused');
  }

  private play(): void {
    this.audio.start();
    this.setState(this.input.source === 'rc' ? 'center' : 'playing');
  }

  /** Prepara el mapa elegido. Solo cambia desde el menú, nunca durante una partida. */
  private loadWorld(): void {
    const world = WORLDS[this.settings.map];
    if (this.herd && world === this.world) return;
    this.world = world;
    this.herd = this.herds.get(world.id) ?? new DinoHerd(world.colliders, world);
    this.herds.set(world.id, this.herd);
    this.herd.reset();
    this.colliders = world.colliders;
    this.run = null;
    this.scene.rings.show([]);
    this.scene.setWorld(world, this.herd);
    for (const vehicle of [this.drone, this.plane, this.car]) {
      vehicle.ground = world.ground;
      vehicle.reset();
    }
    this.car.slide = world.slide;
  }

  private startGame(withRings: boolean): void {
    const rings = withRings ? courseFor(this.settings.mode, this.world.courses, this.settings.vehicle === 'car') : [];
    this.run = withRings ? new RingRun(rings) : null;
    this.herd.reset();
    const dinos = this.settings.dinos ? this.herd.colliders : [];
    this.colliders = [...this.world.colliders, ...dinos, ...rings];
    this.scene.rings.show(rings);
    this.flight = this.chosen();
    this.flight.reset();
    this.copilot.reset(this.now);
    this.alpha = 1;
    this.scene.cameras.gimbal = 0;
    this.scene.cameras.snap(0);
    this.play();
  }

  private chosen(): FlightModel {
    const { vehicle } = this.settings;
    return vehicle === 'car' ? this.car : vehicle === 'plane' ? this.plane : this.drone;
  }

  private finishCourse(run: RingRun): void {
    const { mode, vehicle, map } = this.settings;
    if (mode === 'peque') {
      this.menu.text('result', vehicle === 'car' ? '¡Pasaste por todos los arcos!' : '¡Pasaste por todos los aros!');
    } else {
      const record = saveBest(mode, run.time, vehicle, map);
      const best = formatTime(loadBest(mode, vehicle, map) ?? run.time);
      const time = formatTime(run.time);
      this.menu.text('result', record ? `⏱️ ${time} · 🏆 ¡Nuevo récord!` : `⏱️ ${time} · 🏆 Mejor: ${best}`);
    }
    this.audio.finish();
    this.setState('finished');
    this.voice.say('finish', this.now);
    this.menu.confetti();
  }

  private onFlightEvent(event: FlightEvent): void {
    this.copilot.event(event, this.now);
    if (event === 'bump') this.audio.bump();
    else if (event === 'crash') this.audio.crash();
    else if (event === 'stall') this.audio.stall();
    else if (event === 'horn') this.audio.horn();
    else if (event === 'respawn') this.scene.cameras.snap(this.flight.yaw);
  }

  private onKey(code: string): void {
    if (code === 'Space') this.flight.toggleFlight();
    else if (code === 'KeyV') this.scene.cameras.toggle();
    else if (code === 'KeyR') this.flight.respawn();
    else if (code === 'Escape') this.setState('paused');
  }

  private onHudButton(button: HudButton): void {
    if (button === 'camera') this.scene.cameras.toggle();
    else if (button === 'respawn') this.flight.respawn();
    else if (button === 'pause') this.setState('paused');
    else {
      this.settings.muted = !this.settings.muted;
      this.applySettings();
    }
  }

  private onMenuAction(action: MenuAction): void {
    switch (action) {
      case 'free':
        return this.startGame(false);
      case 'course':
        return this.startGame(true);
      case 'restart':
        return this.startGame(this.run !== null);
      case 'resume':
        return this.play();
      case 'menu':
        return this.setState('menu');
      case 'fullscreen':
        return void this.toggleFullscreen();
      case 'connect':
        return void this.rc.connect();
      case 'keyboard':
        void this.rc.disconnect();
        this.input.useKeyboard();
        return this.play();
      case 'settings':
        return this.menu.show('settings');
      case 'back':
        return this.menu.show(SCREENS[this.state]);
      case 'diagnostics':
        return this.openDiagnostics();
    }
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      console.warn('No se pudo cambiar la pantalla completa.', error);
    }
  }

  private openDiagnostics(): void {
    this.diagnostics.hidden = false;
    if (this.diagnosticsReady) return;
    this.diagnosticsReady = true;
    mountDiagnostics(this.diagnostics, this.rc, () => {
      this.diagnostics.hidden = true;
    });
  }

  private applySettings(): void {
    saveSettings(this.settings);
    if (this.state === 'menu') {
      this.loadWorld();
      // Detrás del menú se ve lo que se eligió.
      if (this.flight !== this.chosen()) {
        this.flight = this.chosen();
        this.flight.reset();
        this.scene.cameras.snap(0);
      }
    }
    this.audio.setMuted(this.settings.muted);
    this.voice.setEnabled(this.settings.voice && !this.settings.muted);
    this.scene.setQuality(this.settings.lowQuality, this.settings.motionBlur);
    this.scene.showDinos(this.settings.dinos);
    this.showBest();
  }

  private showBest(): void {
    const { mode, vehicle, map } = this.settings;
    const best = mode === 'peque' ? null : loadBest(mode, vehicle, map);
    this.menu.text('best', best === null ? '' : `🏆 Mejor tiempo: ${formatTime(best)}`);
  }

  private updateMotor(playing: boolean): void {
    if (!this.settings.motor) return this.audio.setMotor(null);
    if (this.flight === this.car) {
      const { engine, speed } = this.car;
      return this.audio.setMotor(playing ? Math.min(1, engine * 0.4 + speed / 16) : null, 62);
    }
    const { speed, velocity } = this.flight;
    const spinning = playing && this.flight.spinning;
    const { mode } = this.context();
    const effort = Math.min(1, speed / mode.speed + Math.max(0, velocity.y) / mode.up);
    this.audio.setMotor(spinning ? effort : null);
  }

  private countFps(now: number): void {
    this.fps.frames++;
    if (now - this.fps.since < 500) return;
    this.fps = { value: (this.fps.frames * 1000) / (now - this.fps.since), frames: 0, since: now };
  }

  private hudState(): HudState {
    const { flight, run, settings } = this;
    const ring = run?.rings[run.next];
    let course: HudState['course'] = null;
    if (run && ring) {
      const dx = ring.center.x - flight.position.x;
      const dz = ring.center.z - flight.position.z;
      const rise = ring.center.y - flight.position.y;
      const ahead = -dx * Math.sin(flight.yaw) - dz * Math.cos(flight.yaw);
      const right = dx * Math.cos(flight.yaw) - dz * Math.sin(flight.yaw);
      course = {
        done: run.next,
        total: run.rings.length,
        time: settings.mode === 'peque' ? null : run.time,
        bearing: Math.atan2(right, ahead),
        distance: Math.hypot(dx, rise, dz),
        // El carrito no puede subir ni bajar: solo le sirve la dirección.
        rise: flight === this.car ? 0 : rise,
      };
    }
    return {
      height: flight.height,
      speed: flight.speed,
      muted: settings.muted,
      fps: settings.showFps ? this.fps.value : null,
      hint: this.hint() || this.chaseHint(),
      course,
    };
  }

  private chaseHint(): string {
    if (!this.settings.dinos || this.now - this.spottedAt >= 3) return '';
    const { chaser } = this.herd;
    if (chaser === 'giant') return '🦖 ¡El giganotosaurio te persigue! ¡Escapa!';
    if (chaser === 'raptor') return '🦖 ¡El raptor te vio! ¡Escapa!';
    return chaser === 'sky' ? '🦅 ¡El gigante volador te persigue! ¡Escapa!' : '';
  }

  private planeHint(): string {
    const rc = this.input.source === 'rc';
    switch (this.flight.phase) {
      case 'landed':
        if (this.flight.speed > 1) return rc ? '🛞 Más rápido y stick derecho atrás para volar' : '🛞 Más rápido y ⬇️ para volar';
        return rc ? '🛞 Stick izquierdo arriba para acelerar' : '🛞 W para acelerar · Espacio para despegar solo';
      case 'takeoff':
        return '🛩️ ¡Despegando!';
      case 'landing':
        return '🛬 Aterrizando… busca un lugar libre';
      case 'crashed':
        return '💥 ¡Uy! Ya vuelve…';
      case 'flying':
        if (this.plane.stalled) return rc ? '😵 ¡En pérdida! Suelta el stick derecho y acelera' : '😵 ¡En pérdida! Suelta ⬇️ y acelera con W';
        if (this.plane.tooSlow) return '⚠️ ¡Muy lento! Baja la nariz o acelera';
        return this.plane.turningBack ? '↩️ Borde del mapa: dobla solo' : '';
    }
  }

  private carHint(): string {
    // Solo hace falta al principio.
    if (this.car.speed > 1 || this.car.airborne || this.car.engine > 0.3) return '';
    return this.input.source === 'rc'
      ? '🚙 Cualquier stick: arriba acelera, abajo retrocede'
      : '🚙 ⬆️ acelerar · ⬇️ frenar y retroceder · ⬅️ ➡️ doblar';
  }

  private hint(): string {
    if (this.flight === this.car) return this.carHint();
    if (this.flight === this.plane) return this.planeHint();
    switch (this.flight.phase) {
      case 'landed':
        return this.input.source === 'rc'
          ? '⬆️ Mantén el stick izquierdo arriba para despegar'
          : '⬆️ Presiona Espacio para despegar';
      case 'takeoff':
        return '🚁 ¡Despegando!';
      case 'landing':
        return '🛬 Aterrizando…';
      case 'crashed':
        return '💥 ¡Uy! Ya vuelve…';
      case 'flying':
        return '';
    }
  }
}
