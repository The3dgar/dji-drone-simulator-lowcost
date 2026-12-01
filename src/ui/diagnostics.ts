import { normalizeAxis, type RawSticks } from '../input/duml';
import { DEAD_ZONE } from '../input/inputManager';
import type { WebSerialRc } from '../input/webSerialRc';

const REACHED = 0.9;
const TEST_MS = 5 * 60 * 1000;

const AXES: { key: keyof RawSticks; name: string; low: string; high: string }[] = [
  { key: 'leftV', name: 'Izquierdo vertical', low: 'Abajo', high: 'Arriba' },
  { key: 'leftH', name: 'Izquierdo horizontal', low: 'Izquierda', high: 'Derecha' },
  { key: 'rightV', name: 'Derecho vertical', low: 'Abajo', high: 'Arriba' },
  { key: 'rightH', name: 'Derecho horizontal', low: 'Izquierda', high: 'Derecha' },
  { key: 'wheel', name: 'Rueda', low: 'Un lado', high: 'Otro lado' },
];

const toHex = (bytes: Iterable<number>) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' ');

export function mountDiagnostics(root: HTMLElement, rc: WebSerialRc, onBack: () => void): void {
  root.innerHTML = `
    <header>
      <button id="back">← Volver</button>
      <h1>Prueba del control</h1>
      <p class="safety"><strong>El drone real va apagado y guardado.</strong> Conecta solo el control.</p>
    </header>

    <section class="card">
      <ol>
        <li>Instala DJI Assistant 2 (Consumer Drones Series) para tener el driver, y cierra esa app.</li>
        <li>Conecta el <strong>USB-C de abajo</strong> del control a la PC con un cable de datos, y enciéndelo.</li>
        <li>Presiona el botón y elige el puerto que diga <strong>VCOM For Protocol</strong> (no «For Debug»).</li>
      </ol>
      <div class="actions">
        <button id="connect" class="primary">Conectar control</button>
        <button id="disconnect">Desconectar</button>
      </div>
      <p id="status" class="status" role="status"></p>
    </section>

    <section class="card">
      <h2>Mueve todo hasta el tope</h2>
      <p>El punto debe ir hacia el mismo lado que el stick y volver al centro cuando lo sueltas.
        Gira también la rueda hacia los dos lados.</p>
      <div class="sticks">
        <figure><div class="pad"><i id="dot-left"></i></div><figcaption>Izquierdo</figcaption></figure>
        <figure><div class="pad"><i id="dot-right"></i></div><figcaption>Derecho</figcaption></figure>
        <figure><div class="pad wheel"><i id="dot-wheel"></i></div><figcaption>Rueda</figcaption></figure>
      </div>
      <div class="scroll"><table>
        <thead><tr><th>Eje</th><th>Crudo</th><th>Valor</th><th>Centro</th><th>Topes alcanzados</th></tr></thead>
        <tbody>${AXES.map(
          (axis) => `<tr data-axis="${axis.key}">
            <td>${axis.name}</td><td data-cell="raw">–</td><td data-cell="value">0.00</td>
            <td data-cell="center">–</td><td data-cell="ends"></td></tr>`,
        ).join('')}</tbody>
      </table></div>
      <button id="reset">Reiniciar prueba</button>
    </section>

    <section class="card">
      <h2>Estabilidad: 5 minutos sin cortes</h2>
      <p>Deja esta pestaña visible. Si la ocultas, Chrome la frena y el tiempo vuelve a empezar.</p>
      <dl>
        <div><dt>Tiempo sin cortes</dt><dd id="time">0:00</dd></div>
        <div><dt>Respuestas por segundo</dt><dd id="rate">0</dd></div>
        <div><dt>Cortes en esta conexión</dt><dd id="cuts">0</dd></div>
        <div><dt>CRC16 bien / mal</dt><dd id="crc">0 / 0</dd></div>
      </dl>
    </section>

    <details class="card" open>
      <summary>Datos técnicos</summary>
      <pre id="report"></pre>
      <button id="copy">Copiar diagnóstico</button>
    </details>`;

  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const connect = get<HTMLButtonElement>('connect');
  const disconnect = get<HTMLButtonElement>('disconnect');
  const copy = get<HTMLButtonElement>('copy');

  const ranges = new Map<keyof RawSticks, { min: number; max: number }>();
  let stableSince: number | null = null;
  let bestMs = 0;
  let seenCuts = 0;
  let rate = 0;
  let rateFrames = 0;
  let rateAt = performance.now();

  const resetTest = () => {
    ranges.clear();
    stableSince = null;
    bestMs = 0;
  };

  connect.onclick = () => {
    resetTest();
    void rc.connect();
  };
  disconnect.onclick = () => void rc.disconnect();
  get('reset').onclick = resetTest;
  get('back').onclick = onBack;
  document.addEventListener('visibilitychange', () => {
    stableSince = null;
  });

  const report = () => {
    const { stats } = rc;
    const usbId = (id?: number) => (id === undefined ? '–' : `0x${id.toString(16).padStart(4, '0')}`);
    const others = [...stats.otherFrames].map(([key, count]) => `${key} ×${count}`).join(', ');
    const axes = AXES.map(({ key }) => {
      const range = ranges.get(key);
      return `${key} ${range ? `${range.min}–${range.max}` : '–'}`;
    }).join(', ');
    return [
      `Estado: ${rc.status}. ${rc.message}`,
      `USB: vendor ${usbId(stats.portInfo.usbVendorId)}, product ${usbId(stats.portInfo.usbProductId)}`,
      `Bytes recibidos: ${stats.bytes}`,
      `Respuestas de sticks: ${stats.stickFrames} (${rate.toFixed(0)}/s), cortes: ${stats.cuts}`,
      `CRC16 bien / mal: ${stats.crc16Ok} / ${stats.crc16Bad}`,
      `Mejor tiempo sin cortes: ${Math.floor(bestMs / 1000)} s`,
      `Rangos: ${axes}`,
      `Otras respuestas: ${others || 'ninguna'}`,
      `Última de sticks: ${stats.lastStickFrame ? toHex(stats.lastStickFrame) : '–'}`,
      `Últimos bytes: ${toHex(stats.recent) || '–'}`,
    ].join('\n');
  };

  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(report());
      copy.textContent = '¡Copiado!';
    } catch {
      copy.textContent = 'No se pudo copiar: selecciona el texto';
    }
    setTimeout(() => (copy.textContent = 'Copiar diagnóstico'), 2000);
  };

  const moveDot = (id: string, x: number, y: number) => {
    get(id).style.translate = `${x * 60}px ${-y * 60}px`;
  };

  const updateAxes = (sticks: RawSticks | null) => {
    const value = (key: keyof RawSticks) => (sticks ? normalizeAxis(sticks[key]) : 0);
    moveDot('dot-left', value('leftH'), value('leftV'));
    moveDot('dot-right', value('rightH'), value('rightV'));
    moveDot('dot-wheel', value('wheel'), 0);

    for (const { key, low, high } of AXES) {
      if (sticks) {
        const raw = sticks[key];
        const range = ranges.get(key);
        ranges.set(key, { min: Math.min(range?.min ?? raw, raw), max: Math.max(range?.max ?? raw, raw) });
      }
      const range = ranges.get(key);
      const lowDone = range !== undefined && normalizeAxis(range.min) <= -REACHED;
      const highDone = range !== undefined && normalizeAxis(range.max) >= REACHED;
      const cell = (name: string) =>
        root.querySelector<HTMLElement>(`[data-axis="${key}"] [data-cell="${name}"]`)!;
      cell('raw').textContent = sticks ? String(sticks[key]) : '–';
      cell('value').textContent = value(key).toFixed(2);
      cell('center').textContent = !sticks ? '–' : Math.abs(value(key)) <= DEAD_ZONE ? '✓' : 'Fuera';
      cell('ends').textContent = `${lowDone ? '✓' : '○'} ${low}   ${highDone ? '✓' : '○'} ${high}`;
    }
  };

  const updateStability = (now: number) => {
    const { stats } = rc;
    if (stats.cuts !== seenCuts || rc.status !== 'connected' || document.hidden) {
      stableSince = null;
      seenCuts = stats.cuts;
    } else {
      stableSince ??= now;
    }
    const elapsed = stableSince === null ? 0 : now - stableSince;
    bestMs = Math.max(bestMs, elapsed);

    if (stats.stickFrames < rateFrames) rateFrames = 0; // Empezó otra conexión.
    if (now - rateAt >= 1000) {
      rate = ((stats.stickFrames - rateFrames) * 1000) / (now - rateAt);
      rateFrames = stats.stickFrames;
      rateAt = now;
    }

    const seconds = Math.floor(elapsed / 1000);
    get('time').textContent =
      `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}${bestMs >= TEST_MS ? ' ✓' : ''}`;
    get('rate').textContent = rate.toFixed(0);
    get('cuts').textContent = String(stats.cuts);
    get('crc').textContent = `${stats.crc16Ok} / ${stats.crc16Bad}`;
  };

  let reportAt = -Infinity;
  const render = () => {
    requestAnimationFrame(render);
    if (root.hidden) {
      stableSince = null;
      return;
    }
    const now = performance.now();
    const status = get('status');
    if (status.textContent !== rc.message) status.textContent = rc.message;
    status.dataset.status = rc.status;
    connect.disabled = !['idle', 'error'].includes(rc.status);
    disconnect.disabled = !['connected', 'stale'].includes(rc.status);

    updateAxes(rc.sticks);
    updateStability(now);

    // Se actualiza dos veces por segundo, y nunca mientras haya texto seleccionado.
    const pre = get('report');
    const selection = getSelection();
    const selecting = selection !== null && !selection.isCollapsed && pre.contains(selection.anchorNode);
    if (now - reportAt > 500 && !selecting) {
      pre.textContent = report();
      reportAt = now;
    }
  };
  render();
}
