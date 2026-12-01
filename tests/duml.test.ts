import { describe, expect, it } from 'vitest';
import { DumlParser, ENABLE_SIMULATOR, POLL_STICKS, normalizeAxis, parseSticks } from '../src/input/duml';
import { stickFrame } from './frames';

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');

describe('comandos', () => {
  it('arma los dos paquetes del plan', () => {
    expect(hex(POLL_STICKS)).toBe('55 0d 04 33 0a 06 eb 34 40 06 01 74 24');
    expect(hex(ENABLE_SIMULATOR)).toBe('55 0e 04 66 0a 06 eb 34 40 06 24 01 d9 ec');
  });
});

describe('lectura de respuestas', () => {
  it('lee cada eje en su posición', () => {
    const [frame] = new DumlParser().push(stickFrame([364, 500, 1024, 1500, 1684]));
    expect(frame!.crc16Ok).toBe(true);
    expect(parseSticks(frame!)).toEqual({ rightH: 364, rightV: 500, leftV: 1024, leftH: 1500, wheel: 1684 });
  });

  it('junta una respuesta que llega byte por byte', () => {
    const parser = new DumlParser();
    const frames = [...stickFrame()].flatMap((byte) => parser.push(Uint8Array.of(byte)));
    expect(frames).toHaveLength(1);
  });

  it('separa respuestas pegadas y salta la basura, aunque tenga 0x55', () => {
    const data = [0x00, 0x55, 0xff, 0x55, ...stickFrame(), 0x55, 0x26, ...stickFrame()];
    expect(new DumlParser().push(Uint8Array.from(data))).toHaveLength(2);
  });

  it('descarta un encabezado corrupto y lee la siguiente respuesta', () => {
    const bad = stickFrame();
    bad[3]! ^= 0xff;
    expect(new DumlParser().push(Uint8Array.from([...bad, ...stickFrame()]))).toHaveLength(1);
  });

  it('marca las respuestas dañadas y encuentra la siguiente buena', () => {
    const bad = stickFrame();
    bad[20]! ^= 0xff;
    const frames = new DumlParser().push(Uint8Array.from([...bad, ...stickFrame()]));
    expect(frames.map((frame) => frame.crc16Ok)).toEqual([false, true]);
  });

  it('no confunde otras tramas con los sticks', () => {
    const [short] = new DumlParser().push(POLL_STICKS);
    expect(parseSticks(short!)).toBeNull();

    const other = stickFrame();
    other[10] = 0x27;
    const [frame] = new DumlParser().push(other);
    expect(parseSticks(frame!)).toBeNull();
  });
});

describe('ejes', () => {
  it.each([[364, -1], [1024, 0], [1684, 1], [0, -1], [2047, 1]])('%i → %i', (raw, expected) => {
    expect(normalizeAxis(raw)).toBe(expected);
  });
});
