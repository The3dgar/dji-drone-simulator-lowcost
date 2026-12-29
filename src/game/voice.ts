import { PHRASES, clipName, type Cue } from './phrases';

/** Frases grabadas con «npm run voces», si las hay. Van dentro del juego: no se pide nada a otros sitios. */
const CLIPS = new Map(
  Object.entries(import.meta.glob<string>('../voz/*.mp3', { eager: true, query: '?url', import: 'default' }))
    .map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -4), url]),
);

/** Estas interrumpen lo que se esté diciendo. */
const URGENT: ReadonlySet<Cue> = new Set<Cue>(['takeoff', 'stall', 'crash', 'spotted', 'spottedGiant', 'spottedSky', 'finish']);
/** Segundos antes de volver a decir algo del mismo tipo. */
const REST: Partial<Record<Cue, number>> = { idleDrone: 20, idlePlane: 20, idleCar: 20, low: 15, chased: 6, chasedGround: 6, chasedSky: 6, bigDino: 8, stall: 4 };

/** Español de América primero y, si no hay, cualquier otro. */
const ACCENTS = ['es-CL', 'es-MX', 'es-419', 'es-US', 'es-AR', 'es-CO', 'es-ES'];

/**
 * Solo sirven las voces instaladas en la compu (`localService`). Las otras, como «Google español»,
 * mandan el texto a internet, y el juego no envía nada.
 */
export function pickVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const rank = ({ lang }: SpeechSynthesisVoice) => {
    const place = ACCENTS.indexOf(lang.replace('_', '-'));
    return place < 0 ? ACCENTS.length : place;
  };
  const local = voices.filter((voice) => voice.localService && /^es\b/i.test(voice.lang.replace('_', '-')));
  return local.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/** La voz del copiloto: usa las grabaciones o una voz en español instalada. Si no hay, no dice nada. */
export class Voice {
  private enabled = true;
  private readonly synth = globalThis.speechSynthesis as SpeechSynthesis | undefined;
  private clip?: HTMLAudioElement;
  private readonly lastTime = new Map<Cue, number>();
  private readonly lastPhrase = new Map<Cue, string>();

  constructor(private readonly clips: ReadonlyMap<string, string> = CLIPS) {
    // Chrome carga la lista de a poco: pedirla ahora hace que esté lista al jugar.
    this.synth?.getVoices();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  stop(): void {
    this.synth?.cancel();
    this.clip?.pause();
  }

  /** `now` son los segundos jugados. Devuelve true si lo dice. */
  say(cue: Cue, now: number): boolean {
    const { synth, clip } = this;
    if (!this.enabled) return false;
    if (now - (this.lastTime.get(cue) ?? -Infinity) < (REST[cue] ?? 0)) return false;
    const busy = Boolean(synth?.speaking || synth?.pending || (clip && !clip.paused && !clip.ended));
    if (busy && !URGENT.has(cue)) return false;

    const all: readonly string[] = PHRASES[cue];
    const fresh = all.filter((phrase) => phrase !== this.lastPhrase.get(cue));
    const options = fresh.length > 0 ? fresh : all;
    const phrase = options[Math.floor(Math.random() * options.length)]!;
    const url = this.clips.get(clipName(phrase));
    const voice = url ? null : pickVoice(synth?.getVoices() ?? []);
    if (!url && !voice) return false;

    this.lastTime.set(cue, now);
    this.lastPhrase.set(cue, phrase);
    if (busy) this.stop();
    if (url) {
      this.clip = new Audio(url);
      // Si el navegador no deja reproducirla, el juego sigue sin esa frase.
      this.clip.play().catch(() => undefined);
    } else if (voice) {
      const speech = new SpeechSynthesisUtterance(phrase);
      speech.voice = voice;
      speech.lang = voice.lang;
      speech.rate = 1.1;
      speech.pitch = 1.2;
      synth!.speak(speech);
    }
    return true;
  }
}
