import './ui/styles.css';
import { Game } from './game/game';
import { WebSerialRc } from './input/webSerialRc';

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const rc = new WebSerialRc(navigator.serial);

try {
  const game = new Game(find<HTMLCanvasElement>('scene'), find('ui'), find('diagnostics'), rc);
  // Solo con `npm run dev`: permite revisar el juego desde la consola.
  if (import.meta.env.DEV) Object.assign(window, { game });
} catch (error) {
  console.error(error);
  find('ui').innerHTML = `<div class="overlay"><section class="panel"><h1>No se pudo abrir el juego</h1>
    <p>Activa la aceleración por hardware en los ajustes de Chrome y vuelve a cargar la página.</p></section></div>`;
}
