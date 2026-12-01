import { crc8, crc16 } from '../src/input/duml';

/** Respuesta de sticks inventada, en el orden: derecho H, derecho V, izquierdo V, izquierdo H y rueda. */
export function stickFrame(values = [1024, 1024, 1024, 1024, 1024]): Uint8Array {
  const frame = new Uint8Array(38);
  frame.set([0x55, 38, 0x04]);
  frame[3] = crc8(frame, 3);
  frame.set([0x06, 0x0a, 0xeb, 0x34, 0x80, 0x06, 0x01], 4);
  values.forEach((value, i) => {
    frame[13 + i * 3] = value & 0xff;
    frame[14 + i * 3] = value >> 8;
  });
  const crc = crc16(frame, 36);
  frame[36] = crc & 0xff;
  frame[37] = crc >> 8;
  return frame;
}
