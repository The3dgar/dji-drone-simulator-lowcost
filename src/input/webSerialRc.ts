import { DumlParser, ENABLE_SIMULATOR, POLL_STICKS, parseSticks, type RawSticks } from './duml';

export const STALE_MS = 300;
const NO_DATA_MS = 2000;
const POLL_MS = 20;
const OPEN_TIMEOUT_MS = 8000;
const CLOSE_TIMEOUT_MS = 1000;
const RECENT_BYTES = 96;
const DJI_VENDOR_ID = 0x2ca3;

export type RcStatus = 'idle' | 'connecting' | 'connected' | 'stale' | 'closing' | 'error';

interface Session {
  port: SerialPort;
  openedAt: number;
  lastSticksAt: number | null;
  reader?: ReadableStreamDefaultReader<Uint8Array>;
  writer?: WritableStreamDefaultWriter<Uint8Array>;
  watchdog?: ReturnType<typeof setInterval>;
  loops: Promise<void>[];
}

const emptyStats = () => ({
  portInfo: {} as SerialPortInfo,
  bytes: 0,
  stickFrames: 0,
  crc16Ok: 0,
  crc16Bad: 0,
  /** Veces que pasaron más de 300 ms sin datos, incluida una desconexión. */
  cuts: 0,
  recent: [] as number[],
  lastStickFrame: null as Uint8Array | null,
  /** Otras tramas válidas, agrupadas por "set/comando (tamaño)". */
  otherFrames: new Map<string, number>(),
});

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Espera una limpieza sin que un error o un puerto trabado bloquee la app. */
const settle = (task: Promise<unknown> | undefined) =>
  Promise.race([Promise.resolve(task).catch(() => undefined), delay(CLOSE_TIMEOUT_MS)]);

/** Lee un RC-N1 con Web Serial. */
export class WebSerialRc {
  status: RcStatus = 'idle';
  message = 'Conecta el control y presiona el botón.';
  stats = emptyStats();

  private session: Session | null = null;
  private latest: RawSticks | null = null;
  /** Usa un puerto ya autorizado. Si falla, el siguiente intento muestra la lista. */
  private useKnownPort = true;

  constructor(private readonly serial: Serial | undefined) {}

  /** Los sticks actuales, o null si no hay datos recientes. Con null, los ejes valen cero. */
  get sticks(): RawSticks | null {
    const last = this.session?.lastSticksAt;
    return last != null && performance.now() - last <= STALE_MS ? this.latest : null;
  }

  /** Hay que llamarlo desde un clic: Chrome lo exige para mostrar la lista de puertos. */
  async connect(): Promise<void> {
    if (!this.serial) {
      this.setStatus('error', 'Este navegador no puede usar el control. Abre la página en Chrome o Edge.');
      return;
    }
    if (this.session || this.status === 'connecting' || this.status === 'closing') return;

    this.setStatus('connecting', 'Elige en la ventana el puerto que diga «VCOM For Protocol».');
    let port: SerialPort;
    try {
      port = (await this.findKnownPort()) ?? (await this.serial.requestPort());
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') {
        this.setStatus('idle', 'No elegiste ningún puerto. Si no aparece el de DJI, revisa el cable y el driver.');
      } else {
        this.setStatus('error', `Chrome no pudo mostrar los puertos. (${errorText(error)})`);
      }
      return;
    }

    this.stats = emptyStats();
    this.stats.portInfo = port.getInfo();
    this.latest = null;
    this.setStatus('connecting', 'Abriendo el puerto…');
    try {
      await this.open(port);
    } catch (error) {
      this.useKnownPort = false;
      this.setStatus(
        'error',
        `No se pudo abrir el puerto. Cierra DJI Assistant 2 y otras pestañas del simulador, y prueba de nuevo. (${errorText(error)})`,
      );
      return;
    }

    // Igual que pyserial (usado en los proyectos de referencia), que activa DTR y RTS al abrir.
    await settle(port.setSignals({ dataTerminalReady: true, requestToSend: true }));

    const session: Session = { port, openedAt: performance.now(), lastSticksAt: null, loops: [] };
    this.session = session;
    this.setStatus('connecting', 'Puerto abierto. Esperando la respuesta del control…');
    port.addEventListener('disconnect', () => this.fail(session, 'Se desconectó el cable del control.'));
    session.loops.push(this.readLoop(session), this.pollLoop(session));
    session.watchdog = setInterval(() => this.checkData(session), 100);
  }

  async disconnect(): Promise<void> {
    if (this.session) await this.shutdown(this.session, 'idle', 'Control desconectado de la página.');
  }

  /** «For Protocol» y «For Debug» tienen el mismo id USB: solo se elige si hay uno autorizado. */
  private async findKnownPort(): Promise<SerialPort | undefined> {
    if (!this.useKnownPort) return undefined;
    const ports = (await this.serial!.getPorts()).filter(
      (port) => port.getInfo().usbVendorId === DJI_VENDOR_ID,
    );
    return ports.length === 1 ? ports[0] : undefined;
  }

  private async open(port: SerialPort): Promise<void> {
    const opening = port.open({ baudRate: 115200 });
    let timedOut = false;
    // Si el puerto abre tarde (pasa con Bluetooth), se cierra para no dejarlo ocupado.
    opening.then(
      () => {
        if (timedOut) port.close().catch(() => undefined);
      },
      () => undefined,
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(new Error('el puerto no respondió'));
      }, OPEN_TIMEOUT_MS);
    });
    try {
      await Promise.race([opening, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async readLoop(session: Session): Promise<void> {
    let parser = new DumlParser();
    // Tras un error recuperable, el navegador crea otro `readable`. Si el error es grave, queda en null.
    while (this.session === session && session.port.readable) {
      const reader: ReadableStreamDefaultReader<Uint8Array> = session.port.readable.getReader();
      session.reader = reader;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done || this.session !== session) return;
          this.receive(session, parser, value);
        }
      } catch {
        parser = new DumlParser();
      } finally {
        reader.releaseLock();
        session.reader = undefined;
      }
      await delay(0);
    }
    this.fail(session, 'Se cortó la conexión con el control.');
  }

  private receive(session: Session, parser: DumlParser, chunk: Uint8Array): void {
    const stats = this.stats;
    stats.bytes += chunk.length;
    stats.recent = [...stats.recent, ...chunk.slice(-RECENT_BYTES)].slice(-RECENT_BYTES);

    for (const frame of parser.push(chunk)) {
      if (!frame.crc16Ok) {
        stats.crc16Bad++;
        continue;
      }
      const sticks = parseSticks(frame);
      if (!sticks) {
        const hex = (n: number) => n.toString(16).padStart(2, '0');
        const key = `${hex(frame.commandSet)}/${hex(frame.commandId)} (${frame.bytes.length} bytes)`;
        stats.otherFrames.set(key, (stats.otherFrames.get(key) ?? 0) + 1);
        continue;
      }
      stats.stickFrames++;
      stats.crc16Ok++;
      stats.lastStickFrame = frame.bytes;
      this.countCutIfNeeded(session);
      this.latest = sticks;
      session.lastSticksAt = performance.now();
      this.useKnownPort = true;
      if (this.status !== 'connected') this.setStatus('connected', '¡Control conectado!');
    }
  }

  private async pollLoop(session: Session): Promise<void> {
    try {
      const writer = session.port.writable!.getWriter();
      session.writer = writer;
      await writer.write(ENABLE_SIMULATOR);
      while (this.session === session) {
        // Espera cada escritura, para que no se acumulen si el puerto se pone lento.
        await writer.write(POLL_STICKS);
        await delay(POLL_MS);
      }
    } catch (error) {
      this.fail(session, `No se pudo enviar datos al control. (${errorText(error)})`);
    }
  }

  private checkData(session: Session): void {
    if (this.session !== session) return;
    const silence = performance.now() - (session.lastSticksAt ?? session.openedAt);

    if (silence > NO_DATA_MS) {
      const reason =
        session.lastSticksAt !== null
          ? 'El control dejó de responder.'
          : this.stats.bytes > 0
            ? 'Llegan datos, pero no son los de los sticks. Elige otro puerto o copia el diagnóstico.'
            : 'Este puerto no responde. Revisa que el control esté encendido y elige «For Protocol».';
      this.fail(session, reason);
    } else {
      this.countCutIfNeeded(session);
    }
  }

  private countCutIfNeeded(session: Session): void {
    if (this.status !== 'connected' || session.lastSticksAt === null) return;
    if (performance.now() - session.lastSticksAt <= STALE_MS) return;
    this.stats.cuts++;
    this.setStatus('stale', 'Sin datos del control. Los ejes se pusieron en cero.');
  }

  /** No se espera: los bucles llaman a fail() y shutdown() espera a esos bucles. */
  private fail(session: Session, message: string): void {
    if (this.session !== session) return;
    if (this.status === 'connected') this.stats.cuts++;
    void this.shutdown(session, 'error', message);
  }

  private async shutdown(session: Session, status: RcStatus, message: string): Promise<void> {
    if (this.session !== session) return;
    this.session = null;
    this.latest = null;
    if (session.lastSticksAt === null) this.useKnownPort = false;
    clearInterval(session.watchdog);
    this.setStatus('closing', 'Cerrando el puerto…');

    await Promise.all([settle(session.reader?.cancel()), settle(session.writer?.abort())]);
    await settle(Promise.all(session.loops));
    session.writer?.releaseLock();
    await settle(session.port.close());
    this.setStatus(status, message);
  }

  private setStatus(status: RcStatus, message: string): void {
    this.status = status;
    this.message = message;
  }
}
