/** Frases que dice la voz. En cada momento se elige una al azar. */
export const PHRASES = {
  takeoff: ['¡Despegando!', '¡A volar!', '¡Allá vamos!'],
  landing: ['Aterrizando.', 'Bajando, con cuidado.'],
  idleDrone: ['¡Vamos, elévate!', '¡Elévate, que te espero!'],
  idlePlane: ['¡Acelera, y a volar!', '¡Dale, acelera!'],
  idleCar: ['¡Dale, acelera!', '¡Arranca, vamos a pasear!'],
  low: ['¡Elévate!', '¡Más arriba, elévate!'],
  stall: ['¡Baja la nariz y acelera!', '¡Nos caemos! ¡Acelera!'],
  crash: ['¡Uy! No pasa nada.', '¡Ups! Otra vez.'],
  finish: ['¡Lo lograste!', '¡Bravo! ¡Qué buen piloto!'],
  spotted: ['¡Corre del raptor!', '¡Te vio el raptor! ¡Corre!', '¡Cuidado! ¡El raptor!'],
  chased: ['¡Acelera, que ahí viene el raptor!', '¡Corre!', '¡Más rápido, más rápido!', '¡Elévate, que te alcanza!'],
  /** Sirve para el carrito y para el gigante, que no se pierde subiendo un poco. */
  chasedGround: ['¡Corre!', '¡Más rápido, más rápido!', '¡Dale, que nos alcanza!'],
  spottedGiant: ['¡Cuidado! ¡El giganotosaurio!', '¡Te vio el giganotosaurio! ¡Corre!'],
  spottedSky: ['¡Cuidado! ¡El gigante volador!', '¡Te vio el gigante! ¡Corre!'],
  chasedSky: ['¡Acelera, que ahí viene el gigante!', '¡Corre!', '¡Baja, escóndete entre los árboles!'],
  escaped: ['¡Uf! Lo perdimos.', '¡Te escapaste! ¡Bien hecho!'],
  bigDino: ['¡Guau! ¡Qué grandote!'],
} as const;

export type Cue = keyof typeof PHRASES;

/** Nombre del archivo de una frase grabada: «¡Corre del raptor!» es «corre-del-raptor». */
export const clipName = (phrase: string) =>
  phrase.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
