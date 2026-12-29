/** Frases que dice la voz. En cada momento se elige una al azar. */
export const PHRASES = {
  takeoff: ['¡Despegando!', '¡A volar!', '¡Allá vamos!'],
  landing: ['Aterrizando.', 'Bajando, con cuidado.'],
  idleDrone: ['¡Vamos, elévate!', '¡Elévate, que te espero!'],
  idlePlane: ['¡Acelera, y a volar!', '¡Dale, acelera!'],
  low: ['¡Elévate!', '¡Más arriba, elévate!'],
  stall: ['¡Baja la nariz y acelera!', '¡Nos caemos! ¡Acelera!'],
  crash: ['¡Uy! No pasa nada.', '¡Ups! Otra vez.'],
  finish: ['¡Lo lograste!', '¡Bravo! ¡Qué buen piloto!'],
  spotted: ['¡Corre del raptor!', '¡Te vio el raptor! ¡Corre!', '¡Cuidado! ¡El raptor negro!'],
  chased: ['¡Acelera, que ahí viene el raptor!', '¡Corre!', '¡Más rápido, más rápido!', '¡Elévate, que te alcanza!'],
  spottedSky: ['¡Cuidado! ¡El gigante volador!', '¡Te vio el gigante! ¡Corre!'],
  chasedSky: ['¡Acelera, que ahí viene el gigante!', '¡Corre!', '¡Baja, escóndete entre los árboles!'],
  escaped: ['¡Uf! Lo perdimos.', '¡Te escapaste! ¡Bien hecho!'],
  bigDino: ['¡Guau! ¡Qué grandote!'],
} as const;

export type Cue = keyof typeof PHRASES;

/** Nombre del archivo de una frase grabada: «¡Corre del raptor!» es «corre-del-raptor». */
export const clipName = (phrase: string) =>
  phrase.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
