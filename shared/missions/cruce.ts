import type { Mission } from '../tactics.ts';

/** Misión 1. Enseña a moverse, golpear por sorpresa y usar el ruido a favor. */
export const CRUCE: Mission = {
  id: 'cruce', title: 'El cruce',
  goal: 'Llega hasta Shaun, encerrado en la tienda', goal2: 'Salid los dos por la calle del norte', extra: 'Encuentra la nota de Sam en su casa',
  area: { x0: -34, z0: -26, x1: 33, z1: 25 },
  exit: { x0: -5, z0: -26, x1: 4, z1: -22 },
  units: [
    { id: 'matt', name: 'Matt', x: -31, z: -2, hp: 8, bat: 2, cleave: 1, silent: true, gun: 'pistol', mag: 6, reserve: 0, joined: true },
    { id: 'shaun', name: 'Shaun', x: 15, z: 12, hp: 12, bat: 3, cleave: 2, silent: false, gun: 'shotgun', mag: 2, reserve: 2, joined: false },
  ],
  bag: { medkit: 0, bottle: 2 },
  foes: [
    { type: 'walker', x: -13, z: -5 },
    { type: 'walker', x: 14, z: 7, to: { x: 15, z: 10 } }, { type: 'walker', x: 15, z: 7, to: { x: 15, z: 10 } }, { type: 'walker', x: 12, z: 6, to: { x: 15, z: 10 } },
    { type: 'walker', x: 3, z: 1 }, { type: 'runner', x: 25, z: -4 },
    { type: 'brute', x: 1, z: -15 }, { type: 'walker', x: -6, z: -17 },
  ],
  doors: [
    { id: 'tienda', tiles: [{ x: 14, z: 8 }, { x: 15, z: 8 }], open: false, hp: 24 },
    { id: 'casa', tiles: [{ x: -28, z: -9 }, { x: -27, z: -9 }], open: false, hp: 12 },
  ],
  loot: [
    { id: 'nota', x: -31, z: -14, kind: 'note', n: 1 },
    { id: 'mesa', x: 12, z: 13, kind: 'medkit', n: 1 },
    { id: 'estante', x: 13, z: 17, kind: 'ammo', n: 4 },
    { id: 'basura', x: -12, z: -18, kind: 'bottle', n: 2 },
  ],
  alarms: [{ x: -4, z: 6 }, { x: 17, z: 3 }],
  edges: [{ x: -33, z: 0 }, { x: 32, z: -1 }, { x: 0, z: 24 }],
  horde: ['walker', 'walker', 'walker', 'runner'],
  talk: {
    start: [
      { who: 'Matt', text: 'La casa de Sam es la de ahí arriba. Dijo que me esperaría.' },
      { who: 'Shaun', text: '¡Eh! ¡El de la calle! Estoy en la tienda y tengo a tres clientes que no aceptan un no.' },
      { who: 'Matt', text: 'Baja la voz. Van a donde suena algo: si hago ruido en otro sitio, te dejan la puerta libre.' },
    ],
    joined: [
      { who: 'Shaun', text: 'Shaun. Encargado de turno. Bueno, ya solo Shaun.' },
      { who: 'Matt', text: 'Busco a mi hermana, Sam. Médica, terca, chaqueta roja.' },
      { who: 'Shaun', text: 'Pasó ayer y se llevó todas las vendas. Dejó dinero. Salgamos por el norte y te cuento.' },
    ],
    note: [{ who: 'Nota de Sam', text: '«Matt: no me esperes aquí. Hay heridos en el parque y alguien tiene que ir. Trae vendas. Y cena algo.»' }],
    horde: [{ who: 'Matt', text: 'Demasiado ruido. Vienen más, y no son tres.' }],
    won: [
      { who: 'Shaun', text: '¿Siempre sales así a la calle, con un bate y sin plan?' },
      { who: 'Matt', text: 'Tenía un plan. Era el bate.' },
    ],
    lost: [{ who: 'Shaun', text: 'Esto en el folleto de la tienda no venía.' }],
  },
};
