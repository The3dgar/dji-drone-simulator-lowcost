import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENABLE_SIMULATOR, POLL_STICKS } from '../src/input/duml';
import { WebSerialRc } from '../src/input/webSerialRc';
import { stickFrame } from './frames';

/** Puerto falso que usa streams reales. Responde a cada pedido de sticks. */
class FakePort extends EventTarget {
  readable: ReadableStream<Uint8Array> | null = null;
  writable: WritableStream<Uint8Array> | null = null;
  written: Uint8Array[] = [];
  reply: Uint8Array | null = stickFrame();
  closed = 0;
  private output!: ReadableStreamDefaultController<Uint8Array>;

  getInfo = () => ({ usbVendorId: 1, usbProductId: 2 });
  setSignals = vi.fn(async () => undefined);

  async open(): Promise<void> {
    if (this.readable) throw new Error('ya estaba abierto');
    this.createReadable();
    this.writable = new WritableStream({
      write: (chunk) => {
        this.written.push(chunk);
        if (chunk === POLL_STICKS && this.reply) this.output.enqueue(this.reply);
      },
    });
  }

  async close(): Promise<void> {
    if (this.readable?.locked || this.writable?.locked) throw new Error('hay un stream en uso');
    this.readable = this.writable = null;
    this.closed++;
  }

  /** Error de lectura: si es recuperable, el puerto ofrece un stream nuevo. */
  failRead(recoverable: boolean): void {
    const broken = this.output;
    if (recoverable) this.createReadable();
    else this.readable = null;
    broken.error(new Error('error de lectura'));
  }

  private createReadable(): void {
    this.readable = new ReadableStream({ start: (controller) => void (this.output = controller) });
  }
}

const setup = () => {
  const port = new FakePort();
  const requestPort = vi.fn(async () => port as unknown as SerialPort);
  const getPorts = vi.fn(async (): Promise<SerialPort[]> => []);
  const rc = new WebSerialRc({ requestPort, getPorts } as unknown as Serial);
  return { port, rc, requestPort, getPorts };
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('WebSerialRc', () => {
  it('activa el modo simulador una sola vez, pide los sticks y se desconecta bien', async () => {
    const { port, rc } = setup();
    await rc.connect();
    await vi.advanceTimersByTimeAsync(1000);

    expect(rc.status).toBe('connected');
    expect(rc.sticks?.leftV).toBe(1024);
    expect(port.written[0]).toBe(ENABLE_SIMULATOR);
    expect(port.written.slice(1).every((packet) => packet === POLL_STICKS)).toBe(true);
    expect(port.written.length).toBeGreaterThan(40);
    expect(port.written.length).toBeLessThan(60);

    const disconnecting = rc.disconnect();
    await vi.advanceTimersByTimeAsync(4000);
    await disconnecting;
    expect(rc.status).toBe('idle');
    expect(rc.sticks).toBeNull();
    expect(port.closed).toBe(1);
  });

  it('ignora los sticks con CRC16 incorrecto', async () => {
    const { port, rc } = setup();
    port.reply = stickFrame();
    port.reply[20]! ^= 0xff;
    await rc.connect();
    await vi.advanceTimersByTimeAsync(200);
    expect(rc.sticks).toBeNull();
    expect(rc.stats.crc16Bad).toBeGreaterThan(0);
  });

  it('usa el único puerto DJI autorizado y, si no responde, vuelve a mostrar la lista', async () => {
    const { port, rc, requestPort, getPorts } = setup();
    port.getInfo = () => ({ usbVendorId: 0x2ca3, usbProductId: 0x1020 });
    port.reply = null;
    getPorts.mockResolvedValue([port as unknown as SerialPort]);
    await rc.connect();
    expect(requestPort).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6000);
    expect(rc.status).toBe('error');

    await rc.connect();
    expect(requestPort).toHaveBeenCalledOnce();
  });

  it('cierra un puerto que no responde y permite volver a intentar', async () => {
    const { port, rc } = setup();
    port.reply = null;
    await rc.connect();
    await vi.advanceTimersByTimeAsync(6000);
    expect(rc.status).toBe('error');
    expect(rc.message).toContain('no responde');
    expect(port.closed).toBe(1);

    port.reply = stickFrame();
    await rc.connect();
    await vi.advanceTimersByTimeAsync(100);
    expect(rc.status).toBe('connected');
  });

  it('avisa si llegan datos que no son de los sticks', async () => {
    const { port, rc } = setup();
    port.reply = POLL_STICKS;
    await rc.connect();
    await vi.advanceTimersByTimeAsync(6000);
    expect(rc.status).toBe('error');
    expect(rc.message).toContain('no son los de los sticks');
    expect(rc.stats.otherFrames.get('06/01 (13 bytes)')).toBeGreaterThan(0);
  });

  it('deja de dar valores tras 300 ms sin datos, cuenta un corte y se recupera', async () => {
    const { port, rc } = setup();
    await rc.connect();
    await vi.advanceTimersByTimeAsync(200);
    port.reply = null;
    await vi.advanceTimersByTimeAsync(500);
    expect(rc.status).toBe('stale');
    expect(rc.sticks).toBeNull();
    expect(rc.stats.cuts).toBe(1);

    port.reply = stickFrame();
    await vi.advanceTimersByTimeAsync(100);
    expect(rc.status).toBe('connected');
    expect(rc.sticks).not.toBeNull();
    expect(rc.stats.cuts).toBe(1);
  });

  it('cierra todo si se desconecta el cable', async () => {
    const { port, rc } = setup();
    await rc.connect();
    await vi.advanceTimersByTimeAsync(200);
    port.dispatchEvent(new Event('disconnect'));
    expect(rc.sticks).toBeNull();
    await vi.advanceTimersByTimeAsync(4000);
    expect(rc.status).toBe('error');
    expect(rc.stats.cuts).toBe(1);
    expect(port.closed).toBe(1);
  });

  it('sigue tras un error de lectura recuperable y cierra si es grave', async () => {
    const { port, rc } = setup();
    await rc.connect();
    await vi.advanceTimersByTimeAsync(200);
    port.failRead(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(rc.status).toBe('connected');

    port.failRead(false);
    await vi.advanceTimersByTimeAsync(4000);
    expect(rc.status).toBe('error');
    expect(port.closed).toBe(1);
  });

  it('si el puerto tarda demasiado, avisa y lo cierra cuando por fin abre', async () => {
    const { port, rc } = setup();
    const open = port.open.bind(port);
    port.open = () => new Promise((resolve) => setTimeout(() => resolve(open()), 10_000));
    const connecting = rc.connect();
    await vi.advanceTimersByTimeAsync(8000);
    await connecting;
    expect(rc.status).toBe('error');
    await vi.advanceTimersByTimeAsync(3000);
    expect(port.closed).toBe(1);
  });

  it('explica si se cancela la lista o el navegador no sirve', async () => {
    const { rc, requestPort } = setup();
    requestPort.mockRejectedValueOnce(new DOMException('', 'NotFoundError'));
    await rc.connect();
    expect(rc.status).toBe('idle');

    const unsupported = new WebSerialRc(undefined);
    await unsupported.connect();
    expect(unsupported.message).toContain('Chrome o Edge');
  });
});
