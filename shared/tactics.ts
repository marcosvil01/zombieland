/**
 * Reglas del modo historia: turnos, casillas, ruido y zombis. Sin nada de pantalla.
 * La casilla (x, z) ocupa de x a x+1; su centro está en x+0,5. Todo el estado es JSON,
 * con el azar dentro: cargar una partida no cambia lo que iba a pasar.
 */
import { BOXES, type Box } from './map.ts';

export type FoeType = 'walker' | 'runner' | 'brute';
export type GunId = 'pistol' | 'shotgun';
export type LootKind = 'medkit' | 'ammo' | 'bottle' | 'note';
export interface Tile { x: number; z: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }

export const FOES: Record<FoeType, { name: string; hp: number; move: number; dmg: number; door: number }> = {
  walker: { name: 'Caminante', hp: 4, move: 3, dmg: 2, door: 1 },
  runner: { name: 'Corredor', hp: 3, move: 7, dmg: 2, door: 1 },
  brute: { name: 'Bruto', hp: 10, move: 3, dmg: 4, door: 4 },
};
export const GUNS: Record<GunId, { name: string; dmg: number; mag: number; range: number; drop: number; noise: number }> = {
  pistol: { name: 'Pistola', dmg: 4, mag: 6, range: 16, drop: 5, noise: 20 },
  shotgun: { name: 'Escopeta', dmg: 6, mag: 2, range: 9, drop: 8, noise: 30 },
};
export const AP = 2, STRIDE = 5, CROUCH = 3, SIGHT = 4, CHASE_SIGHT = 9, VIEW = 18, THROW = 9, WATCH = 10;
export const NOISE = { quiet: 2, walk: 4, bat: 5, door: 3, bottle: 10, alarm: 25 };
export const LOUD = 15, ALERT_MAX = 100, DOWN_TURNS = 3, ALARM_TURNS = 3;

export interface UnitSpec extends Tile { id: string; name: string; hp: number; bat: number; cleave: number; silent: boolean; gun: GunId; mag: number; reserve: number; joined: boolean }
export interface Unit extends UnitSpec { max: number; ap: number; moved: boolean; watch: boolean; down: number; dead: boolean }
/** `idle`: quieto. `drawn`: va a un ruido. `chase`: ha visto a alguien. */
export interface Foe extends Tile { id: number; type: FoeType; hp: number; mode: 'idle' | 'drawn' | 'chase'; gx: number; gz: number }
export interface Door { id: string; tiles: Tile[]; open: boolean; hp: number }
export interface Loot extends Tile { id: string; kind: LootKind; n: number; taken: boolean }
export interface Alarm extends Tile { id: string; left: number; used: boolean }
export interface Line { who: string; text: string }
export interface Mission {
  id: string; title: string; goal: string; goal2: string; extra: string;
  area: Rect; exit: Rect; units: UnitSpec[]; bag: { medkit: number; bottle: number };
  foes: (Tile & { type: FoeType; to?: Tile })[]; doors: Door[]; loot: Omit<Loot, 'taken'>[]; alarms: Tile[];
  edges: Tile[]; horde: FoeType[];
  talk: Record<'start' | 'joined' | 'note' | 'horde' | 'won' | 'lost', Line[]>;
}
export interface State {
  v: 1; mission: string; rng: number; turn: number; alert: number; horde: number; next: number;
  units: Unit[]; foes: Foe[]; doors: Door[]; loot: Loot[]; alarms: Alarm[]; bag: { medkit: number; bottle: number };
  note: boolean; shots: number; kills: number; status: 'play' | 'won' | 'lost';
}
export type Action =
  | { t: 'move'; x: number; z: number; quiet?: boolean } | { t: 'shoot' | 'hit'; foe: number } | { t: 'reload' | 'watch' }
  | { t: 'throw'; x: number; z: number } | { t: 'heal' | 'lift'; unit: string } | { t: 'use'; id: string };
export type Ev =
  | { t: 'walk'; unit: string; path: Tile[]; quiet: boolean } | { t: 'step'; foe: number; path: Tile[] }
  | { t: 'noise'; x: number; z: number; r: number } | { t: 'shot'; unit: string; foe: number; hit: boolean; watch: boolean }
  | { t: 'swing'; unit: string; foe: number } | { t: 'hurt'; foe: number; dmg: number; sneak: boolean } | { t: 'die'; foe: number }
  | { t: 'bite'; foe: number; unit: string; dmg: number } | { t: 'down' | 'dead' | 'joined' | 'healed' | 'lifted' | 'reload' | 'watch'; unit: string }
  | { t: 'throw'; unit: string; x: number; z: number } | { t: 'door'; id: string; what: 'open' | 'close' | 'bash' | 'break'; foe?: number }
  | { t: 'loot'; unit: string; kind: LootKind; n: number } | { t: 'alarm'; id: string } | { t: 'warn' } | { t: 'horde'; foes: number[] }
  | { t: 'turn'; n: number } | { t: 'end'; won: boolean };

const DIRS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 15], [1, -1, 15], [-1, 1, 15], [-1, -1, 15]] as const;
const DOOR_COST = 40, FAR = 1e9;
export const gap = (a: Tile, b: Tile) => Math.hypot(a.x - b.x, a.z - b.z);
const same = (a: Tile, b: Tile) => a.x === b.x && a.z === b.z;
export const inside = (r: Rect, p: Tile) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1;

/** ¿Corta esta caja la línea de a a b? */
function cuts(ax: number, az: number, bx: number, bz: number, b: Box): boolean {
  let near = 0, far = 1;
  for (const [o, d, c, half] of [[ax, bx - ax, b.x, b.w / 2], [az, bz - az, b.z, b.d / 2]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(o - c) >= half) return false; continue; }
    const p = (c - half - o) / d, q = (c + half - o) / d;
    near = Math.max(near, Math.min(p, q)); far = Math.min(far, Math.max(p, q));
  }
  return near < far;
}

export class Battle {
  readonly m: Mission;
  s: State;
  private w: number; private h: number;
  private wall: Uint8Array;
  private tall: Box[];
  private undoTo: string | null = null;
  private fields = new Map<string, Int32Array>();

  constructor(m: Mission, seed = 1, saved?: State) {
    this.m = m;
    const a = m.area;
    this.w = a.x1 - a.x0 + 1; this.h = a.z1 - a.z0 + 1;
    const near = BOXES.filter(b => b.x + b.w / 2 > a.x0 - 1 && b.x - b.w / 2 < a.x1 + 2 && b.z + b.d / 2 > a.z0 - 1 && b.z - b.d / 2 < a.z1 + 2);
    this.tall = near.filter(b => !b.low);
    this.wall = new Uint8Array(this.w * this.h);
    // Al menos 1,02 m de grueso: así ninguna pared fina cabe entre dos casillas.
    for (const b of near) for (let i = 0; i < this.wall.length; i++) {
      const t = this.at(i);
      if (Math.abs(t.x + 0.5 - b.x) < Math.max(0.51, b.w / 2 + 0.3) && Math.abs(t.z + 0.5 - b.z) < Math.max(0.51, b.d / 2 + 0.3)) this.wall[i] = 1;
    }
    this.s = saved ?? {
      v: 1, mission: m.id, rng: seed >>> 0, turn: 1, alert: 0, horde: 0, next: m.foes.length + 1,
      units: m.units.map(u => ({ ...u, max: u.hp, ap: u.joined ? AP : 0, moved: false, watch: false, down: 0, dead: false })),
      foes: m.foes.map((f, i) => ({ id: i + 1, type: f.type, x: f.x, z: f.z, hp: FOES[f.type].hp, mode: f.to ? 'drawn' : 'idle', gx: f.to?.x ?? f.x, gz: f.to?.z ?? f.z })),
      doors: structuredClone(m.doors), loot: m.loot.map(l => ({ ...l, taken: false })),
      alarms: m.alarms.map((c, i) => ({ ...c, id: `alarma${i}`, left: 0, used: false })), bag: { ...m.bag },
      note: false, shots: 0, kills: 0, status: 'play',
    };
  }

  // ---- terreno
  private i(t: Tile) { return (t.z - this.m.area.z0) * this.w + t.x - this.m.area.x0; }
  private at(i: number): Tile { return { x: this.m.area.x0 + (i % this.w), z: this.m.area.z0 + Math.floor(i / this.w) }; }
  private shut(t: Tile) { return this.s.doors.find(d => !d.open && d.tiles.some(k => same(k, t))); }
  solid(t: Tile) { return !inside(this.m.area, t) || !!this.wall[this.i(t)]; }
  free(t: Tile) { return !this.solid(t) && !this.shut(t); }
  /** Se puede pasar de una casilla a la de al lado: en diagonal, sin rozar esquinas. */
  private pass(a: Tile, dx: number, dz: number, doors: boolean) {
    const ok = (t: Tile) => (doors ? !this.solid(t) : this.free(t));
    if (!ok({ x: a.x + dx, z: a.z + dz })) return false;
    return !dx || !dz || (this.free({ x: a.x + dx, z: a.z }) && this.free({ x: a.x, z: a.z + dz }));
  }
  touch(a: Tile, b: Tile) { return Math.abs(a.x - b.x) <= 1 && Math.abs(a.z - b.z) <= 1 && (same(a, b) || this.pass(a, b.x - a.x, b.z - a.z, false)); }
  /** Para usar cosas sólidas (puertas, muebles, coches): basta con estar pegado. */
  beside(a: Tile, tiles: Tile[]) { return tiles.some(t => Math.abs(a.x - t.x) + Math.abs(a.z - t.z) === 1); }
  sees(a: Tile, b: Tile, range: number): boolean {
    if (gap(a, b) > range) return false;
    const ax = a.x + 0.5, az = a.z + 0.5, bx = b.x + 0.5, bz = b.z + 0.5;
    if (this.tall.some(k => cuts(ax, az, bx, bz, k))) return false;
    return !this.s.doors.some(d => !d.open && d.tiles.some(t => !same(t, a) && !same(t, b) && cuts(ax, az, bx, bz, { x: t.x + 0.5, z: t.z + 0.5, w: 1, d: 0.4, kind: 'wall' })));
  }
  /** Distancias desde `from` (10 por casilla, 15 en diagonal) y de dónde se viene. */
  private flood(from: Tile, max: number, doors: boolean, stop?: (t: Tile) => boolean) {
    const n = this.w * this.h, w = this.w, dist = new Int32Array(n).fill(FAR), prev = new Int32Array(n).fill(-1);
    if (!inside(this.m.area, from)) return { dist, prev };
    // 0 libre, 1 puerta cerrada, 2 no se pasa.
    const cell = Uint8Array.from(this.wall, v => v * 2);
    for (const d of this.s.doors) if (!d.open) for (const t of d.tiles) cell[this.i(t)] = doors ? 1 : 2;
    const start = this.i(from), rings: number[][] = [[start]];
    dist[start] = 0;
    for (let c = 0; c < rings.length && c <= max; c += 5) for (const i of rings[c] ?? []) {
      if (dist[i] !== c) continue;
      const x = i % w;
      for (const [dx, dz, step] of DIRS) {
        const j = i + dz * w + dx;
        if (x + dx < 0 || x + dx >= w || j < 0 || j >= n || cell[j] === 2 || (dx && dz && (cell[i + dx] || cell[i + dz * w]))) continue;
        const d = c + step + (cell[j] ? DOOR_COST : 0);
        if (d > max || d >= dist[j] || stop?.(this.at(j))) continue;
        dist[j] = d; prev[j] = i; (rings[d] ??= []).push(j);
      }
    }
    return { dist, prev };
  }

  /** Distancia de cada casilla a un destino. Solo cambia si se abre o se cierra una puerta, así que se guarda. */
  private field(goal: Tile, doors: boolean) {
    const key = `${goal.x},${goal.z},${doors},${this.s.doors.map(d => +d.open)}`;
    let f = this.fields.get(key);
    if (!f) { if (this.fields.size > 80) this.fields.clear(); this.fields.set(key, (f = this.flood(goal, FAR - 1, doors).dist)); }
    return f;
  }

  // ---- lo que se consulta antes de confirmar
  unit(id: string) { const u = this.s.units.find(k => k.id === id); if (!u) throw new Error(`No existe ${id}`); return u; }
  foe(id: number) { return this.s.foes.find(f => f.id === id); }
  get squad() { return this.s.units.filter(u => u.joined && !u.dead); }
  private standing() { return this.s.units.filter(u => !u.dead && !u.down); }
  visible(): Foe[] { const eyes = this.squad; return this.s.foes.filter(f => eyes.some(u => this.sees(u, f, VIEW))); }
  /** Casillas a las que llega: acciones que cuesta cada una y cómo sacar el camino. */
  reach(u: Unit, quiet: boolean) {
    const per = (quiet ? CROUCH : STRIDE) * 10;
    const { dist, prev } = this.flood(u, per * u.ap, false, t => this.s.foes.some(f => same(f, t)));
    const taken = (t: Tile) => this.s.units.some(k => !k.dead && same(k, t));
    return {
      cost: (t: Tile) => { if (!inside(this.m.area, t) || taken(t)) return 0; const d = dist[this.i(t)]; return d >= FAR ? 0 : Math.ceil(d / per); },
      path: (t: Tile) => { const p: Tile[] = []; for (let i = this.i(t); i >= 0; i = prev[i]) p.unshift(this.at(i)); return p; },
      tiles: () => { const out: (Tile & { ap: number })[] = []; dist.forEach((d, i) => { const t = this.at(i); if (d > 0 && d < FAR && !taken(t)) out.push({ ...t, ap: Math.ceil(d / per) }); }); return out; },
    };
  }
  moveNoise(u: Unit, quiet: boolean, cost: number) { return u.silent && !u.moved && cost === 1 ? 0 : quiet ? NOISE.quiet : NOISE.walk; }
  /** A quién despierta un ruido: los que ya persiguen a alguien no hacen caso. */
  hearers(points: Tile[], r: number) { return r ? this.s.foes.filter(f => f.mode !== 'chase' && points.some(p => gap(p, f) <= r)) : []; }
  chance(u: Unit, f: Tile, watch = false) {
    const g = GUNS[u.gun], d = gap(u, f);
    return Math.max(25, Math.min(95, Math.round(95 - Math.max(0, d - 3) * g.drop - (watch ? 10 : 0))));
  }
  batDamage(u: Unit, f: Foe) { return u.bat * (f.mode === 'chase' ? 1 : 2); }
  /** Casillas donde algún zombi a la vista te vería al acabar el turno. */
  watched(t: Tile, foes: Foe[]) { return foes.some(f => this.sees(f, t, f.mode === 'chase' ? CHASE_SIGHT : SIGHT)); }

  /** Por qué no se puede hacer algo, en palabras para el jugador; null si se puede. */
  why(id: string, a: Action): string | null {
    const s = this.s, u = s.units.find(k => k.id === id);
    if (s.status !== 'play') return 'La misión ha terminado';
    if (!u || !u.joined || u.dead) return 'No está en tu grupo';
    if (u.down) return `${u.name} está en el suelo: hay que levantarle`;
    if (u.ap < 1) return `${u.name} ya no tiene acciones`;
    switch (a.t) {
      case 'move': { const c = this.reach(u, !!a.quiet).cost(a); return c ? null : 'No llega hasta ahí'; }
      case 'shoot': {
        const f = this.foe(a.foe), g = GUNS[u.gun];
        if (!f) return 'Elige un zombi';
        if (!u.mag) return u.reserve ? 'Cargador vacío: recarga' : 'Sin munición';
        if (gap(u, f) > g.range) return `Demasiado lejos para la ${g.name.toLowerCase()}`;
        return this.sees(u, f, VIEW) ? null : 'No tiene línea de tiro';
      }
      case 'hit': { const f = this.foe(a.foe); return !f ? 'Elige un zombi' : this.touch(u, f) ? null : 'Tiene que estar al lado'; }
      case 'reload': return u.mag >= GUNS[u.gun].mag ? 'El cargador está lleno' : u.reserve ? null : 'Sin munición';
      case 'watch': return u.watch ? 'Ya está vigilando' : u.mag ? null : 'Para vigilar hace falta munición';
      case 'throw': return !s.bag.bottle ? 'No quedan botellas' : !this.free(a) ? 'Ahí no puede caer' : this.sees(u, a, THROW) ? null : `Se lanza a la vista y a ${THROW} casillas como mucho`;
      case 'heal': { const k = s.units.find(v => v.id === a.unit); return !s.bag.medkit ? 'No quedan botiquines' : !k || k.dead || k.down || !k.joined ? 'Elige a alguien del grupo' : k.hp >= k.max ? `${k.name} no está herido` : same(k, u) || this.touch(u, k) ? null : 'Tiene que estar al lado'; }
      case 'lift': { const k = s.units.find(v => v.id === a.unit); return !k || !k.down || k.dead ? 'No hay nadie que levantar' : this.touch(u, k) ? null : 'Tiene que estar al lado'; }
      case 'use': {
        const d = s.doors.find(k => k.id === a.id);
        if (d) return d.hp <= 0 ? 'La puerta está rota' : !this.beside(u, d.tiles) ? 'Acércate a la puerta' : d.open && [...s.units.filter(k => !k.dead), ...s.foes].some(k => d.tiles.some(t => same(t, k))) ? 'Hay alguien en medio' : null;
        const l = s.loot.find(k => k.id === a.id);
        if (l) return l.taken ? 'Ya está vacío' : this.beside(u, [l]) || this.touch(u, l) ? null : 'Acércate para registrar';
        const c = s.alarms.find(k => k.id === a.id);
        return !c ? 'Ahí no hay nada' : c.used ? 'Esa alarma ya ha sonado' : this.beside(u, [c]) ? null : 'Acércate al coche';
      }
    }
  }

  // ---- hacer cosas
  /** mulberry32, con la semilla dentro del estado. */
  private roll() {
    let t = (this.s.rng = (this.s.rng + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 100;
  }
  private noise(points: Tile[], r: number, ev: Ev[]) {
    if (!r) return;
    const last = points[points.length - 1];
    ev.push({ t: 'noise', x: last.x, z: last.z, r });
    for (const f of this.hearers(points, r)) {
      const p = points.reduce((a, b) => (gap(b, f) <= gap(a, f) ? b : a));
      f.mode = 'drawn'; f.gx = p.x; f.gz = p.z;
    }
    if (r >= LOUD) this.s.alert = Math.min(ALERT_MAX, this.s.alert + r);
  }
  private hurt(f: Foe, dmg: number, sneak: boolean, ev: Ev[]) {
    f.hp -= dmg; ev.push({ t: 'hurt', foe: f.id, dmg, sneak });
    if (f.hp > 0) return;
    this.s.foes.splice(this.s.foes.indexOf(f), 1); this.s.kills++;
    ev.push({ t: 'die', foe: f.id });
  }
  private fire(u: Unit, f: Foe, watch: boolean, ev: Ev[]) {
    const g = GUNS[u.gun], hit = this.roll() < this.chance(u, f, watch);
    u.mag--; this.s.shots++;
    ev.push({ t: 'shot', unit: u.id, foe: f.id, hit, watch });
    if (hit) this.hurt(f, g.dmg, false, ev);
    this.noise([u], g.noise, ev);
  }

  act(id: string, a: Action): Ev[] {
    const no = this.why(id, a);
    if (no) throw new Error(no);
    const s = this.s, u = this.unit(id), ev: Ev[] = [];
    const before = a.t === 'move' ? { state: JSON.stringify(s), seen: this.visible().map(f => f.id).join() } : null;
    this.undoTo = null;
    let cost = 1;
    switch (a.t) {
      case 'move': {
        const r = this.reach(u, !!a.quiet); cost = r.cost(a);
        const path = r.path(a), loud = this.moveNoise(u, !!a.quiet, cost), woken = this.hearers(path, loud).length;
        u.x = a.x; u.z = a.z; u.moved = true;
        ev.push({ t: 'walk', unit: id, path, quiet: !!a.quiet });
        this.noise(path, loud, ev);
        const met = s.units.filter(k => !k.joined && !k.dead && !k.down && this.touch(u, k));
        for (const k of met) { k.joined = true; k.ap = AP; ev.push({ t: 'joined', unit: k.id }); }
        if (!woken && !met.length && this.visible().map(f => f.id).join() === before!.seen) this.undoTo = before!.state;
        break;
      }
      case 'shoot': this.fire(u, this.foe(a.foe)!, false, ev); break;
      case 'hit': {
        const f = this.foe(a.foe)!, more = s.foes.filter(k => k !== f && this.touch(u, k)).slice(0, u.cleave - 1);
        ev.push({ t: 'swing', unit: id, foe: f.id });
        for (const k of [f, ...more]) this.hurt(k, this.batDamage(u, k), k.mode !== 'chase', ev);
        this.noise([u], NOISE.bat, ev);
        break;
      }
      case 'reload': { const n = Math.min(GUNS[u.gun].mag - u.mag, u.reserve); u.mag += n; u.reserve -= n; ev.push({ t: 'reload', unit: id }); break; }
      case 'watch': u.watch = true; cost = u.ap; ev.push({ t: 'watch', unit: id }); break;
      case 'throw': s.bag.bottle--; ev.push({ t: 'throw', unit: id, x: a.x, z: a.z }); this.noise([a], NOISE.bottle, ev); break;
      case 'heal': { const k = this.unit(a.unit); s.bag.medkit--; k.hp = Math.min(k.max, k.hp + 5); ev.push({ t: 'healed', unit: k.id }); break; }
      case 'lift': { const k = this.unit(a.unit); k.down = 0; k.hp = 3; ev.push({ t: 'lifted', unit: k.id }); break; }
      case 'use': {
        const d = s.doors.find(k => k.id === a.id), l = s.loot.find(k => k.id === a.id), c = s.alarms.find(k => k.id === a.id);
        if (d) { d.open = !d.open; ev.push({ t: 'door', id: d.id, what: d.open ? 'open' : 'close' }); this.noise([u], NOISE.door, ev); }
        if (l) {
          l.taken = true; ev.push({ t: 'loot', unit: id, kind: l.kind, n: l.n });
          if (l.kind === 'note') s.note = true; else if (l.kind === 'ammo') u.reserve += l.n; else s.bag[l.kind] += l.n;
        }
        if (c) { c.used = true; c.left = ALARM_TURNS; ev.push({ t: 'alarm', id: c.id }); this.noise([c], NOISE.alarm, ev); }
        break;
      }
    }
    u.ap -= cost;
    this.check(ev);
    return ev;
  }
  get canUndo() { return this.undoTo !== null; }
  undo() { if (this.undoTo) { this.s = JSON.parse(this.undoTo) as State; this.undoTo = null; } }

  private check(ev: Ev[]) {
    const s = this.s, alive = s.units.filter(u => !u.dead);
    if (s.status !== 'play') return;
    if (s.units.some(u => u.dead) || !this.standing().some(u => u.joined)) s.status = 'lost';
    else if (alive.every(u => u.joined && !u.down && inside(this.m.exit, u))) s.status = 'won';
    if (s.status !== 'play') ev.push({ t: 'end', won: s.status === 'won' });
  }

  // ---- turno de los zombis
  private look(f: Foe) {
    const range = f.mode === 'chase' ? CHASE_SIGHT : SIGHT;
    const prey = this.standing().filter(u => this.sees(f, u, range)).sort((a, b) => gap(a, f) - gap(b, f))[0];
    if (prey) { f.mode = 'chase'; f.gx = prey.x; f.gz = prey.z; }
    else if (f.mode === 'chase') f.mode = 'drawn'; // lo último que vio
  }
  private walkFoe(f: Foe, ev: Ev[]) {
    const field = this.field({ x: f.gx, z: f.gz }, true), path: Tile[] = [{ x: f.x, z: f.z }];
    const flush = () => { if (path.length > 1) ev.push({ t: 'step', foe: f.id, path: path.splice(0, path.length, { x: f.x, z: f.z }) }); };
    for (let left = FOES[f.type].move * 10; left >= 10;) {
      if (this.standing().some(u => this.touch(f, u))) break;
      let best: Tile | null = null, bestD = field[this.i(f)], price = 0;
      for (const [dx, dz, c] of DIRS) {
        const n = { x: f.x + dx, z: f.z + dz };
        if (c > left || !this.pass(f, dx, dz, true) || this.s.foes.some(k => same(k, n)) || this.s.units.some(u => !u.dead && same(u, n))) continue;
        const d = field[this.i(n)];
        if (d < bestD) { bestD = d; best = n; price = c; }
      }
      if (!best || this.shut(best)) break;
      f.x = best.x; f.z = best.z; left -= price; path.push(best);
      for (const u of this.standing()) {
        if (!u.watch || !u.mag || !this.sees(u, f, WATCH)) continue;
        u.watch = false; flush(); this.fire(u, f, true, ev);
        if (f.hp <= 0) return;
      }
    }
    flush();
  }
  private bite(f: Foe, ev: Ev[]) {
    const spec = FOES[f.type], u = this.standing().filter(k => this.touch(f, k)).sort((a, b) => a.hp - b.hp)[0];
    if (u) {
      f.mode = 'chase'; f.gx = u.x; f.gz = u.z;
      u.hp = Math.max(0, u.hp - spec.dmg); ev.push({ t: 'bite', foe: f.id, unit: u.id, dmg: spec.dmg });
      if (!u.hp) { u.down = DOWN_TURNS; u.watch = false; ev.push({ t: 'down', unit: u.id }); }
      return;
    }
    if (f.mode === 'idle') return;
    const d = this.s.doors.find(k => !k.open && this.beside(f, k.tiles));
    // Solo aporrea la puerta si su destino queda al otro lado: por fuera el camino no la cruza.
    if (d && !this.reachable(f)) {
      d.hp -= spec.door;
      if (d.hp > 0) ev.push({ t: 'door', id: d.id, what: 'bash', foe: f.id });
      else { d.hp = 0; d.open = true; ev.push({ t: 'door', id: d.id, what: 'break', foe: f.id }); }
    } else if (gap(f, { x: f.gx, z: f.gz }) <= 2.3) f.mode = 'idle';
  }
  private reachable(f: Foe) { return this.field({ x: f.gx, z: f.gz }, false)[this.i(f)] < FAR; }

  endTurn(): Ev[] {
    const s = this.s, ev: Ev[] = [];
    if (s.status !== 'play') return ev;
    this.undoTo = null;
    for (const c of s.alarms) if (c.left > 0) { c.left--; const loud = s.alert; this.noise([c], NOISE.alarm, ev); s.alert = loud; }
    for (const f of s.foes) this.look(f);
    for (const f of [...s.foes].sort((a, b) => gap(a, { x: a.gx, z: a.gz }) - gap(b, { x: b.gx, z: b.gz }))) if (f.mode !== 'idle' && f.hp > 0) this.walkFoe(f, ev);
    for (const f of [...s.foes]) this.bite(f, ev);
    for (const f of s.foes) this.look(f);
    for (const u of s.units) if (u.down && !u.dead && !ev.some(e => e.t === 'down' && e.unit === u.id) && --u.down <= 0) { u.down = 0; u.dead = true; ev.push({ t: 'dead', unit: u.id }); }
    this.check(ev);
    if (s.status !== 'play') return ev;
    if (s.horde && --s.horde === 0) this.arrive(ev);
    s.alert = Math.min(ALERT_MAX, s.alert + 2);
    if (s.alert >= ALERT_MAX && !s.horde) { s.horde = 2; s.alert = 0; ev.push({ t: 'warn' }); }
    s.turn++;
    for (const u of s.units) { u.ap = u.joined && !u.dead && !u.down ? AP : 0; u.moved = false; u.watch = false; }
    ev.push({ t: 'turn', n: s.turn });
    return ev;
  }
  private arrive(ev: Ev[]) {
    const prey = this.standing().filter(u => u.joined), foes: number[] = [];
    // Entra por el borde más alejado del grupo: nunca aparece encima.
    const from = [...this.m.edges].sort((a, b) => Math.min(...prey.map(u => gap(u, b))) - Math.min(...prey.map(u => gap(u, a))))[0];
    const spots = this.flood(from, 60, false).dist, open = [...spots.keys()].filter(i => spots[i] < FAR).sort((a, b) => spots[a] - spots[b]).map(i => this.at(i));
    for (const type of this.m.horde) {
      const t = open.find(k => !this.s.foes.some(f => same(f, k)) && !this.s.units.some(u => !u.dead && same(u, k))); if (!t) break;
      const goal = [...prey].sort((a, b) => gap(a, t) - gap(b, t))[0], id = this.s.next++;
      this.s.foes.push({ id, type, x: t.x, z: t.z, hp: FOES[type].hp, mode: 'drawn', gx: goal.x, gz: goal.z }); foes.push(id);
    }
    ev.push({ t: 'horde', foes });
  }
}

/** Lee una partida guardada. Lo que venga del navegador puede estar roto o tocado: ante la duda, null. */
export function loadState(text: string | null, m: Mission): State | null {
  try {
    const s = JSON.parse(text ?? '') as State, fresh = new Battle(m).s;
    const whole = (...n: unknown[]) => n.every(v => Number.isInteger(v) && Math.abs(v as number) < 2 ** 32);
    const flag = (...n: unknown[]) => n.every(v => typeof v === 'boolean');
    const names = (a: { id: unknown }[], b: { id: unknown }[]) => a.length === b.length && a.every((k, i) => k.id === b[i].id);
    const ok = s.v === 1 && s.mission === m.id && s.status === 'play'
      && whole(s.rng, s.turn, s.alert, s.horde, s.next, s.shots, s.kills, s.bag.medkit, s.bag.bottle) && flag(s.note)
      && names(s.units, fresh.units) && names(s.doors, fresh.doors) && names(s.loot, fresh.loot) && names(s.alarms, fresh.alarms)
      && s.units.every(u => whole(u.x, u.z, u.hp, u.ap, u.mag, u.reserve, u.down) && flag(u.joined, u.dead, u.moved, u.watch) && inside(m.area, u) && u.hp <= u.max && u.ap <= AP)
      && s.foes.length <= 200 && s.foes.every(f => f.type in FOES && ['idle', 'drawn', 'chase'].includes(f.mode) && whole(f.id, f.x, f.z, f.hp, f.gx, f.gz) && inside(m.area, f) && inside(m.area, { x: f.gx, z: f.gz }))
      && s.doors.every(d => flag(d.open) && whole(d.hp)) && s.loot.every(l => flag(l.taken)) && s.alarms.every(c => flag(c.used) && whole(c.left));
    if (!ok) return null;
    // Lo que no cambia en la partida se toma de la misión, no del archivo.
    s.units = s.units.map((u, i) => ({ ...fresh.units[i], x: u.x, z: u.z, hp: u.hp, ap: u.ap, mag: Math.min(u.mag, GUNS[fresh.units[i].gun].mag), reserve: u.reserve, down: u.down, joined: u.joined, dead: u.dead, moved: u.moved, watch: u.watch }));
    s.doors = s.doors.map((d, i) => ({ ...fresh.doors[i], open: d.open, hp: d.hp }));
    s.loot = s.loot.map((l, i) => ({ ...fresh.loot[i], taken: l.taken }));
    s.alarms = s.alarms.map((c, i) => ({ ...fresh.alarms[i], left: c.left, used: c.used }));
    return s;
  } catch { return null; }
}
