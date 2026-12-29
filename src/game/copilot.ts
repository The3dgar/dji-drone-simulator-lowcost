import type { DinoKind, Dinosaur } from '../sim/dinosaurs';
import type { FlightEvent, FlightModel, FlightPhase } from '../sim/flightModel';
import type { ChaserKind } from '../sim/herd';
import type { Cue } from './phrases';
import type { VehicleId } from './storage';

/** Lo que el copiloto necesita ver. */
export interface Scene {
  now: number;
  flight: FlightModel;
  vehicle: VehicleId;
  dinos: readonly Dinosaur[];
  chaser: Chaser;
}

/** Quién persigue, si alguien lo hace. */
export type Chaser = ChaserKind | null;

const IDLE: Record<VehicleId, Cue> = { drone: 'idleDrone', plane: 'idlePlane', car: 'idleCar' };
const SPOTTED: Record<ChaserKind, Cue> = { raptor: 'spotted', giant: 'spottedGiant', sky: 'spottedSky' };
const CHASED: Record<ChaserKind, Cue> = { raptor: 'chased', giant: 'chasedGround', sky: 'chasedSky' };

const IDLE_SECONDS = 6;
const LOW_SECONDS = 4;
const LOW_HEIGHT = 0.8;
/** Pasar así de cerca (m) de un dinosaurio grande, en movimiento, merece un grito de vaquero. */
const CLOSE = 4;
/** Hay que alejarse esto para que vuelva a gritar. */
const REARM = 8;

const BIG: ReadonlySet<DinoKind> = new Set<DinoKind>(['trex', 'giganotosaurus', 'longneck', 'spinosaurus', 'ornithocheirus']);

const EVENT_CUES: Partial<Record<FlightEvent, Cue>> = { takeoff: 'takeoff', crash: 'crash', stall: 'stall' };

/** Decide qué decir según lo que pasa en el vuelo. */
export class Copilot {
  private phase: FlightPhase = 'landed';
  private idleSince = 0;
  private lowSince = 0;
  private chaser: Chaser = null;
  private chasedAt = 0;
  private canCheer = true;

  constructor(private readonly say: (cue: Cue, now: number) => boolean) {}

  reset(now: number): void {
    this.phase = 'landed';
    this.idleSince = this.lowSince = now;
    this.chaser = null;
    this.canCheer = true;
  }

  event(event: FlightEvent, now: number): void {
    const cue = EVENT_CUES[event];
    if (cue) this.say(cue, now);
  }

  /** Alcanza con llamarlo unas 10 veces por segundo. */
  watch({ now, flight, vehicle, dinos, chaser }: Scene): void {
    const { phase } = flight;
    if (phase === 'landing' && this.phase !== 'landing') this.say('landing', now);
    this.phase = phase;

    if (chaser !== this.chaser) {
      this.chaser = chaser;
      this.chasedAt = now;
      this.say(chaser ? SPOTTED[chaser] : 'escaped', now);
    } else if (chaser && now - this.chasedAt > 4) {
      this.say(vehicle === 'car' ? 'chasedGround' : CHASED[chaser], now);
    }

    if (phase !== 'landed' || flight.speed > 0.5) this.idleSince = now;
    else if (now - this.idleSince > IDLE_SECONDS) this.say(IDLE[vehicle], now);

    if (phase !== 'flying' || flight.height > LOW_HEIGHT || flight.speed < 1) this.lowSince = now;
    else if (now - this.lowSince > LOW_SECONDS) this.say('low', now);

    const big = dinos.filter(({ spec }) => BIG.has(spec.kind));
    const nearest = Math.min(Infinity, ...big.map((dino) => dino.distanceTo(flight.position)));
    if (nearest > REARM) this.canCheer = true;
    else if (this.canCheer && nearest < CLOSE && (phase === 'flying' || vehicle === 'car') && flight.speed > 1.5) {
      this.canCheer = !this.say('bigDino', now);
    }
  }
}
