/**
 * Protocolo serie (DUML) del control RC-N1. No depende del navegador.
 *
 * Implementación propia, a partir de lo documentado por (Apache 2.0):
 * - https://github.com/usatenko/DjiMini2RCasJoystick
 * - https://github.com/IvanYaky/DJI_RC-N1_SIMULATOR_FLY_DCL
 */

const START = 0x55;
const MIN_FRAME = 13;
const STICK_FRAME = 38;
const VERSION = 1;

export const RAW_MIN = 364;
export const RAW_CENTER = 1024;
export const RAW_MAX = 1684;

function reflectedCrc(bytes: ArrayLike<number>, length: number, seed: number, poly: number): number {
  let crc = seed;
  for (let i = 0; i < length; i++) {
    crc ^= bytes[i]!;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ poly : crc >>> 1;
  }
  return crc;
}

export const crc8 = (bytes: ArrayLike<number>, length = bytes.length) =>
  reflectedCrc(bytes, length, 0x77, 0x8c);

export const crc16 = (bytes: ArrayLike<number>, length = bytes.length) =>
  reflectedCrc(bytes, length, 0x3692, 0x8408);

function buildCommand(id: number, payload: number[] = []): Uint8Array<ArrayBuffer> {
  const length = MIN_FRAME + payload.length;
  const header = [START, length & 0xff, (length >> 8) | (VERSION << 2)];
  const body = [...header, crc8(header), 0x0a, 0x06, 0xeb, 0x34, 0x40, 0x06, id, ...payload];
  const crc = crc16(body);
  return Uint8Array.from([...body, crc & 0xff, crc >> 8]);
}

/** Los dos únicos comandos que la app le envía al control. */
export const ENABLE_SIMULATOR = buildCommand(0x24, [0x01]);
export const POLL_STICKS = buildCommand(0x01);

/** Valores crudos del control, normalmente entre 364 y 1684. */
export interface RawSticks {
  rightH: number;
  rightV: number;
  leftV: number;
  leftH: number;
  wheel: number;
}

export interface DumlFrame {
  bytes: Uint8Array;
  commandSet: number;
  commandId: number;
  /** Con un RC-N1 real, 14.133 de 14.133 respuestas de sticks pasaron este control. */
  crc16Ok: boolean;
}

/** Junta los bloques y devuelve las tramas con encabezado válido. Quien las usa debe revisar `crc16Ok`. */
export class DumlParser {
  private buffer: number[] = [];

  push(chunk: Uint8Array): DumlFrame[] {
    for (const byte of chunk) this.buffer.push(byte);

    const frames: DumlFrame[] = [];
    let pos = 0;
    while (pos < this.buffer.length) {
      if (this.buffer[pos] !== START) {
        pos++;
        continue;
      }
      if (this.buffer.length - pos < 4) break;

      const header = this.buffer.slice(pos, pos + 4);
      const word = header[1]! | (header[2]! << 8);
      const length = word & 0x3ff;
      if (word >> 10 !== VERSION || length < MIN_FRAME || crc8(header, 3) !== header[3]) {
        pos++; // Era un 0x55 suelto: seguimos buscando desde el byte siguiente.
        continue;
      }
      if (this.buffer.length - pos < length) break;

      const bytes = Uint8Array.from(this.buffer.slice(pos, pos + length));
      const crc16Ok = crc16(bytes, length - 2) === (bytes[length - 2]! | (bytes[length - 1]! << 8));
      frames.push({ bytes, commandSet: bytes[9]!, commandId: bytes[10]!, crc16Ok });
      // Si está dañada, puede haber una trama buena más adelante, dentro de estos mismos bytes.
      pos += crc16Ok ? length : 1;
    }
    this.buffer.splice(0, pos);
    return frames;
  }
}

export function parseSticks({ bytes, commandSet, commandId }: DumlFrame): RawSticks | null {
  if (bytes.length !== STICK_FRAME || commandSet !== 0x06 || commandId !== 0x01) return null;
  const u16 = (offset: number) => bytes[offset]! | (bytes[offset + 1]! << 8);
  return { rightH: u16(13), rightV: u16(16), leftV: u16(19), leftH: u16(22), wheel: u16(25) };
}

/** Convierte un valor crudo a un número entre -1 y 1. */
export function normalizeAxis(raw: number): number {
  const value = (raw - RAW_CENTER) / (RAW_MAX - RAW_CENTER);
  return Math.max(-1, Math.min(1, value));
}
