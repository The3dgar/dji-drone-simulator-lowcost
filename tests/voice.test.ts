import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Copilot, type Chaser } from '../src/game/copilot';
import { PHRASES, clipName, type Cue } from '../src/game/phrases';
import type { VehicleId } from '../src/game/storage';
import { Voice, pickVoice } from '../src/game/voice';
import { DINOS, Dinosaur } from '../src/sim/dinosaurs';
import { FlightModel } from '../src/sim/flightModel';

const voiceOf = (name: string, lang: string, localService: boolean) =>
  ({ name, lang, localService }) as SpeechSynthesisVoice;
const HELENA = voiceOf('Helena', 'es-ES', true);
const GOOGLE = voiceOf('Google español', 'es-ES', false);
const ZIRA = voiceOf('Zira', 'en-US', true);

describe('voz', () => {
  let voices: SpeechSynthesisVoice[];
  let spoken: string[];
  const synth = { speaking: false, pending: false, cancel: vi.fn(), getVoices: () => voices, speak: vi.fn() };

  beforeEach(() => {
    voices = [GOOGLE, ZIRA, HELENA];
    spoken = [];
    synth.speaking = false;
    synth.cancel.mockClear();
    synth.speak.mockImplementation((speech: { text: string }) => void spoken.push(speech.text));
    vi.stubGlobal('speechSynthesis', synth);
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      constructor(readonly text: string) {}
    });
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('nunca usa una voz que mande el texto a internet', () => {
    expect(pickVoice([GOOGLE, ZIRA])).toBeNull();
    expect(pickVoice([GOOGLE, HELENA])).toBe(HELENA);
    voices = [GOOGLE, ZIRA];
    expect(new Voice(new Map()).say('takeoff', 0)).toBe(false);
    expect(synth.speak).not.toHaveBeenCalledWith(expect.objectContaining({ voice: GOOGLE }));
    expect(spoken).toEqual([]);
  });

  it('prefiere el español de América', () => {
    const sabina = voiceOf('Sabina', 'es-MX', true);
    expect(pickVoice([HELENA, sabina])).toBe(sabina);
  });

  it('no se repite, no se pisa, y lo urgente interrumpe', () => {
    const voice = new Voice(new Map());
    expect(voice.say('chased', 0)).toBe(true);
    expect(voice.say('chased', 2)).toBe(false);
    expect(voice.say('chased', 7)).toBe(true);
    expect(spoken[0]).not.toBe(spoken[1]);
    synth.speaking = true;
    expect(voice.say('bigDino', 8)).toBe(false);
    expect(voice.say('spotted', 8)).toBe(true);
    expect(synth.cancel).toHaveBeenCalled();
    expect(PHRASES.spotted).toContain(spoken.at(-1));
  });

  it('si hay una frase grabada, la usa en vez de la voz del sistema', () => {
    const played: string[] = [];
    vi.stubGlobal('Audio', class {
      paused = false;
      ended = false;
      constructor(readonly src: string) {}
      play = async () => void played.push(this.src);
      pause = () => void (this.paused = true);
    });
    expect(clipName('¡Guau! ¡Qué grandote!')).toBe('guau-que-grandote');
    const voice = new Voice(new Map([['guau-que-grandote', 'guau.mp3']]));
    expect(voice.say('bigDino', 0)).toBe(true);
    expect(voice.say('low', 1)).toBe(false);
    expect(played).toEqual(['guau.mp3']);
    expect(spoken).toEqual([]);
  });

  it('cada frase grabada tiene su propio archivo', () => {
    const phrases = [...new Set<string>(Object.values(PHRASES).flat())];
    expect(new Set(phrases.map(clipName)).size).toBe(phrases.length);
  });

  it('apagada no habla, y sin la función del navegador tampoco falla', () => {
    const voice = new Voice(new Map());
    voice.setEnabled(false);
    expect(voice.say('takeoff', 0)).toBe(false);
    vi.stubGlobal('speechSynthesis', undefined);
    expect(new Voice(new Map()).say('takeoff', 0)).toBe(false);
  });
});

describe('copiloto', () => {
  const setup = () => {
    const said: Cue[] = [];
    const copilot = new Copilot((cue) => said.push(cue) > 0);
    const flight = new FlightModel();
    const trex = new Dinosaur(DINOS[0]!);
    const look = (now: number, chaser: Chaser = null, vehicle: VehicleId = 'drone') =>
      copilot.watch({ now, flight, vehicle, dinos: [trex], chaser });
    return { said, copilot, flight, trex, look };
  };

  it('avisa del raptor, anima mientras persigue y festeja al escapar', () => {
    const { said, flight, look } = setup();
    flight.phase = 'flying';
    flight.position = { x: 0, y: 5, z: 40 };
    look(0);
    look(1, 'raptor');
    look(3, 'raptor');
    look(6, 'raptor');
    look(7);
    expect(said).toEqual(['spotted', 'chased', 'escaped']);
  });

  it('en el carrito y con el gigante no pide subir', () => {
    const { said, flight, look } = setup();
    flight.velocity = { x: 3, y: 0, z: 0 };
    look(0, 'raptor', 'car');
    look(5, 'raptor', 'car');
    look(6, 'giant');
    look(11, 'giant');
    expect(said).toEqual(['spotted', 'chasedGround', 'spottedGiant', 'chasedGround']);
    expect(PHRASES.chasedGround.join()).not.toMatch(/elévate|baja/i);
  });

  it('grita una vez por visita al pasar cerca de un dinosaurio grande', () => {
    const { said, flight, trex, look } = setup();
    flight.phase = 'flying';
    flight.velocity = { x: 5, y: 0, z: 0 };
    const { a } = trex.colliders[0]!;
    const near = { x: a.x, y: a.y + 3, z: a.z };
    const far = { x: 0, y: 20, z: 40 };
    for (const [now, position] of [[0, far], [1, near], [2, near], [3, far], [4, near]] as const) {
      flight.position = { ...position };
      look(now);
    }
    expect(said).toEqual(['bigDino', 'bigDino']);
  });

  it('invita a volar si está quieto, y a subir si va muy bajo', () => {
    const { said, copilot, flight, look } = setup();
    look(0);
    look(7);
    look(7, null, 'plane');
    look(7, null, 'car');
    expect(said.splice(0)).toEqual(['idleDrone', 'idlePlane', 'idleCar']);
    copilot.reset(10);
    flight.phase = 'flying';
    flight.velocity = { x: 3, y: 0, z: 0 };
    look(10);
    look(15);
    expect(said).toEqual(['low']);
  });
});
