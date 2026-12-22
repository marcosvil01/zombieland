/**
 * La ciudad: 216 × 168 m en manzanas de cuatro tipos. Se genera con semilla fija, así
 * navegador y servidor tienen exactamente la misma sin enviarla. En metros; centro en (0, 0).
 */
export const HALF_W = 108;
export const HALF_D = 84;
/** Las calles se repiten cada BLOCK_W / BLOCK_D metros, y hay cruce en el centro. */
export const BLOCK_W = 72, BLOCK_D = 56, ROAD = 5.6, WALK = 7.8;
export const CHUNK_W = 36, CHUNK_D = 28;

export type Kind = 'wall' | 'border' | 'car' | 'container' | 'crate' | 'fence' | 'lamp' | 'tree' | 'sofa' | 'table'
  | 'shelf' | 'barrel' | 'dumpster' | 'barrier' | 'bench' | 'spot';
/** `low`: frena el paso, pero las balas pasan por encima. `rot`: giro sobre la vertical. */
export interface Box { x: number; z: number; w: number; d: number; kind: Kind; low?: boolean; rot?: number }
export interface House { x: number; z: number; w: number; d: number; door: 'n' | 's' | 'ns'; walls: Box[]; paint: number }
export type Theme = 'casas' | 'almacen' | 'parking' | 'parque';
export const THEMES: Theme[][] = [
  ['casas', 'almacen', 'casas', 'parque'],
  ['parking', 'casas', 'almacen', 'casas'],
  ['casas', 'parque', 'casas', 'almacen'],
  ['almacen', 'casas', 'parking', 'casas'],
];

/** mulberry32: azar repetible. */
export function randomFrom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    let t = (s = (s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SIZE: Record<Exclude<Kind, 'wall' | 'border'>, [number, number, boolean]> = {
  car: [4.4, 2, false], container: [2.6, 6.2, false], crate: [1.1, 1.1, true], fence: [3, 0.3, true], lamp: [0.3, 0.3, true],
  tree: [0.5, 0.5, false], sofa: [2, 0.9, true], table: [1.6, 0.9, true], shelf: [1.8, 0.5, false], barrel: [0.7, 0.7, true],
  dumpster: [2, 1.1, true], barrier: [2, 0.5, true], bench: [1.8, 0.6, true], spot: [1.6, 0.8, true],
};
type Prop = keyof typeof SIZE;
interface Rect { x: number; z: number; w: number; d: number }

const T = 0.4; // grosor de pared
const DOOR = 2.4;
const Q = Math.PI / 2;
const rnd = randomFrom(20261222);
const range = (a: number, b: number) => a + rnd() * (b - a);
const pick = <V>(a: readonly V[]): V => a[Math.floor(rnd() * a.length)];
const hits = (a: Rect, b: Rect, m: number) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + m && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + m;

export const HOUSES: House[] = [];
const props: Box[] = [];
/** Sitios que tienen que quedar despejados: la salida y delante de cada puerta. */
const keep: Rect[] = [{ x: 0, z: 0, w: 9, d: 9 }];

function put(kind: Prop, x: number, z: number, rot = 0, margin = 0.6, inside: House | null = null): boolean {
  const [a, b, low] = SIZE[kind], turned = Math.abs(Math.sin(rot)) > 0.5;
  const box: Box = { x, z, w: turned ? b : a, d: turned ? a : b, kind, ...(low && { low }), ...(rot && { rot }) };
  if (Math.abs(x) + box.w / 2 > HALF_W - 1 || Math.abs(z) + box.d / 2 > HALF_D - 1) return false;
  if (props.some(p => hits(p, box, margin)) || keep.some(k => hits(k, box, 0))) return false;
  if (inside ? inside.walls.some(w => hits(w, box, -0.05)) : HOUSES.some(h => hits(h, box, margin + T))) return false;
  props.push(box);
  return true;
}

function house(x: number, z: number, w: number, d: number, door: House['door']): House {
  const wall = (wx: number, wz: number, ww: number, wd: number): Box => ({ x: wx, z: wz, w: ww, d: wd, kind: 'wall' });
  const walls = [wall(x - w / 2, z, T, d + T), wall(x + w / 2, z, T, d + T)];
  const side = (w - DOOR) / 2;
  for (const [s, fz] of [['n', z - d / 2], ['s', z + d / 2]] as const) {
    if (!door.includes(s)) { walls.push(wall(x, fz, w, T)); continue; }
    walls.push(wall(x - (DOOR + side) / 2, fz, side, T), wall(x + (DOOR + side) / 2, fz, side, T));
    keep.push({ x, z: fz, w: DOOR + 0.4, d: 5 });
  }
  const h: House = { x, z, w, d, door, walls, paint: HOUSES.length };
  HOUSES.push(h);
  return h;
}

function home(x: number, z: number, w: number, d: number, door: 'n' | 's') {
  const h = house(x, z, w, d, door), back = door === 's' ? -1 : 1, rot = door === 's' ? 0 : Math.PI;
  if (w >= 12.5) h.walls.push({ x: x + w * 0.22, z: z + back * 1.3, w: T, d: d - 2.6, kind: 'wall' });
  for (let px = x - w / 2 + 1.5; px < x + w / 2 - 1.2; px += range(2.3, 3.4)) {
    const kind = pick(['sofa', 'shelf', 'shelf', 'table', 'crate'] as const);
    put(kind, px, z + back * (d / 2 - T / 2 - SIZE[kind][1] / 2 - 0.05), rot, 0.15, h);
  }
  put('table', x - w * 0.27, z + 0.4, 0, 1, h);
}

function row(x0: number, x1: number, edge: number, door: 'n' | 's') {
  for (let x = x0 + 1; ;) {
    const w = range(10, 15.5), d = range(8.5, 10.5);
    if (x + w > x1 - 0.5) break;
    home(x + w / 2, door === 'n' ? edge + 0.9 + d / 2 : edge - 0.9 - d / 2, w, d, door);
    x += w + range(2.6, 5);
  }
}

function scatter(n: number, kinds: readonly Prop[], x0: number, x1: number, z0: number, z1: number, margin: number) {
  for (let i = 0; i < n; i++) put(pick(kinds), range(x0, x1), range(z0, z1), pick([0, Q, Math.PI, -Q]), margin);
}

/** La caja misteriosa salta entre estos sitios. El primero está al lado de la salida. */
put('spot', 10, -6.9);

for (const road of [-BLOCK_D, 0, BLOCK_D]) for (let x = -100; x <= 100; x += 20) {
  if (Math.abs(x - Math.round(x / BLOCK_W) * BLOCK_W) < 9) continue;
  put('lamp', x, road - 6.7, 0, 0); put('lamp', x + (Math.abs(x + 8 - Math.round((x + 8) / BLOCK_W) * BLOCK_W) < 9 ? 0 : 8), road + 6.7, Math.PI, 0);
}
for (const road of [-BLOCK_W, 0, BLOCK_W]) for (let z = -72; z <= 72; z += 16) {
  if (Math.abs(z - Math.round(z / BLOCK_D) * BLOCK_D) < 9) continue;
  put('lamp', road - 6.7, z, Q, 0); put('lamp', road + 6.7, z, -Q, 0);
}

for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
  const x0 = Math.max((i - 2) * BLOCK_W + WALK, -HALF_W + 1.5), x1 = Math.min((i - 1) * BLOCK_W - WALK, HALF_W - 1.5);
  const z0 = Math.max((j - 2) * BLOCK_D + WALK, -HALF_D + 1.5), z1 = Math.min((j - 1) * BLOCK_D - WALK, HALF_D - 1.5);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, deep = z1 - z0 > 30, wide = x1 - x0 > 40, north = j > 0, south = j < 3;
  const theme = THEMES[j][i];
  if (theme === 'casas') {
    if (north) row(x0, x1, z0, 'n');
    if (south) row(x0, x1, z1, 's');
    scatter(wide ? 34 : 16, ['barrel', 'crate', 'fence', 'tree', 'dumpster', 'bench'], x0, x1, z0, z1, 1.4);
  } else if (theme === 'almacen') {
    const w = wide ? 27 : 17, d = deep ? 14 : 11;
    const h = house(cx + (wide ? range(-10, 10) : 0), south ? z1 - 1 - d / 2 : z0 + 1 + d / 2, w, d, 'ns');
    for (let x = h.x - w / 2 + 2; x < h.x + w / 2 - 1.5; x += 3.4) for (const dz of [-d * 0.22, d * 0.22]) if (rnd() < 0.75) put(rnd() < 0.7 ? 'shelf' : 'crate', x, h.z + dz, 0, 0.9, h);
    for (let x = x0 + 3; x < x1 - 2; x += 6.2) for (let z = z0 + 4.5; z < z1 - 3; z += 9) if (rnd() < 0.72) put('container', x + range(-0.6, 0.6), z, rnd() < 0.2 ? Q : 0, 1.5);
    scatter(wide ? 22 : 12, ['barrel', 'crate', 'crate', 'dumpster', 'barrier'], x0, x1, z0, z1, 1.4);
  } else if (theme === 'parking') {
    for (let z = z0 + 4; z < z1 - 2; z += 9.5) for (let x = x0 + 3; x < x1 - 2; x += 3.5) if (rnd() < 0.5) put('car', x, z + range(-0.3, 0.3), pick([Q, -Q]), 1.3);
    scatter(14, ['barrier', 'fence', 'dumpster', 'barrel'], x0, x1, z0, z1, 1.4);
  } else {
    house(cx, cz, 7.5, 7, 'ns');
    scatter(wide ? 60 : 30, ['tree', 'tree', 'tree', 'bench'], x0, x1, z0, z1, 2.2);
  }
  // Media ciudad tiene sitio para la caja, repartido.
  if ((i + j) % 2 === 0) for (let n = 0; n < 60 && !put('spot', range(x0 + 2, x1 - 2), range(z0 + 2, z1 - 2), 0, 1.6); n++);
}

for (const road of [-BLOCK_D, 0, BLOCK_D]) for (let x = -99; x < 100; x += range(11, 19)) put('car', x, road + pick([-3, 3]), pick([0, Math.PI]), 1.4);
for (const road of [-BLOCK_W, 0, BLOCK_W]) for (let z = -76; z < 77; z += range(11, 19)) put('car', road + pick([-3, 3]), z, pick([Q, -Q]), 1.4);
for (const x of [-BLOCK_W, 0, BLOCK_W]) for (const z of [-BLOCK_D, 0, BLOCK_D]) for (const s of [-1, 1]) if (rnd() < 0.6) put('barrier', x + s * range(1.5, 3.5), z + pick([-7, 7]), 0, 1);

export const PROPS: readonly Box[] = props;
export const BOX_SPOTS: readonly Box[] = props.filter(p => p.kind === 'spot');
const edge = (x: number, z: number, w: number, d: number): Box => ({ x, z, w, d, kind: 'border' });
export const BORDERS: readonly Box[] = [
  edge(0, -HALF_D - 0.5, HALF_W * 2 + 2, 1), edge(0, HALF_D + 0.5, HALF_W * 2 + 2, 1),
  edge(-HALF_W - 0.5, 0, 1, HALF_D * 2), edge(HALF_W + 0.5, 0, 1, HALF_D * 2),
];
export const BOXES: readonly Box[] = [...HOUSES.flatMap(h => h.walls), ...props, ...BORDERS];

/** La ciudad por trozos: lo que la pantalla va montando y soltando según te mueves. */
export interface Chunk { x: number; z: number; props: Box[]; houses: House[] }
export const CHUNKS: readonly Chunk[] = Array.from({ length: 36 }, (_, n) => {
  const x = -HALF_W + ((n % 6) + 0.5) * CHUNK_W, z = -HALF_D + (Math.floor(n / 6) + 0.5) * CHUNK_D;
  const here = (o: Rect) => o.x >= x - CHUNK_W / 2 && o.x < x + CHUNK_W / 2 && o.z >= z - CHUNK_D / 2 && o.z < z + CHUNK_D / 2;
  return { x, z, props: props.filter(here), houses: HOUSES.filter(here) };
});
