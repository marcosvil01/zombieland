/**
 * Simulación completa de la partida, sin nada de pantalla. La usa el navegador
 * para jugar solo y la usará el servidor para el multijugador.
 */
import { BOX_SPOTS, BOXES, HALF_D, HALF_W, randomFrom, type Box } from './map.ts';

export const TICK = 1 / 60;

export type WeaponId = 'pistol' | 'revolver' | 'smg' | 'shotgun' | 'sawedoff' | 'rifle' | 'sniper' | 'lmg' | 'launcher' | 'coil' | 'bat';
export interface Weapon {
  name: string; dmg: number; rate: number; range: number; push: number; noise: number;
  mag: number; reload: number; pellets: number;
  /** Munición de reserva al conseguirla. */
  ammo: number;
  /** Apertura de la mira en radianes: apuntando y sin apuntar. */
  tight: number; loose: number; kick: number;
  /** Dispara mientras se mantiene el clic. */
  auto?: boolean;
  /** Zombis que atraviesa cada bala. */
  pierce?: number;
  /** Carga de uno en uno: se puede cortar a medias para disparar. */
  single?: boolean;
  /** Radio de la explosión. */
  boom?: number;
  /** Zombis entre los que salta el rayo. */
  chain?: number;
  /** Lo que pesa: multiplica la velocidad al andar. */
  move?: number;
  /** Veces que sale en la caja, en proporción. Sin valor, no sale. */
  odds?: number;
}
export const WEAPONS: Record<WeaponId, Weapon> = {
  pistol: { name: 'Pistola', dmg: 36, rate: 0.17, range: 32, push: 3.2, noise: 20, mag: 12, reload: 1.15, pellets: 1, ammo: 60, tight: 0.012, loose: 0.075, kick: 0.045 },
  revolver: { name: 'Revólver', dmg: 88, rate: 0.4, range: 34, push: 7, noise: 26, mag: 6, reload: 1.8, pellets: 1, ammo: 36, tight: 0.008, loose: 0.085, kick: 0.11, pierce: 2, odds: 3 },
  smg: { name: 'Subfusil', dmg: 21, rate: 0.072, range: 24, push: 1.6, noise: 20, mag: 32, reload: 1.45, pellets: 1, ammo: 160, tight: 0.035, loose: 0.095, kick: 0.016, auto: true, odds: 3 },
  shotgun: { name: 'Escopeta', dmg: 17, rate: 0.78, range: 15, push: 5.5, noise: 30, mag: 6, reload: 0.5, pellets: 8, ammo: 30, tight: 0.1, loose: 0.17, kick: 0.12, single: true, odds: 3 },
  sawedoff: { name: 'Recortada', dmg: 21, rate: 0.2, range: 11, push: 8, noise: 32, mag: 2, reload: 1.35, pellets: 12, ammo: 32, tight: 0.2, loose: 0.27, kick: 0.16, odds: 3 },
  rifle: { name: 'Fusil', dmg: 35, rate: 0.105, range: 36, push: 2.6, noise: 26, mag: 30, reload: 1.9, pellets: 1, ammo: 150, tight: 0.014, loose: 0.09, kick: 0.022, auto: true, pierce: 2, odds: 2.5 },
  sniper: { name: 'Francotirador', dmg: 240, rate: 0.95, range: 45, push: 10, noise: 34, mag: 5, reload: 2.3, pellets: 1, ammo: 30, tight: 0.002, loose: 0.13, kick: 0.2, pierce: 6, move: 0.92, odds: 2 },
  lmg: { name: 'Ametralladora', dmg: 36, rate: 0.088, range: 36, push: 3, noise: 30, mag: 80, reload: 3.6, pellets: 1, ammo: 240, tight: 0.035, loose: 0.12, kick: 0.016, auto: true, pierce: 2, move: 0.82, odds: 1.5 },
  launcher: { name: 'Lanzagranadas', dmg: 300, rate: 0.7, range: 26, push: 12, noise: 40, mag: 6, reload: 0.62, pellets: 1, ammo: 18, tight: 0.02, loose: 0.08, kick: 0.12, boom: 3.8, single: true, move: 0.88, odds: 1 },
  coil: { name: 'Bobina', dmg: 170, rate: 0.55, range: 15, push: 4, noise: 24, mag: 10, reload: 2.2, pellets: 1, ammo: 40, tight: 0.03, loose: 0.06, kick: 0.04, chain: 6, odds: 0.6 },
  bat: { name: 'Bate', dmg: 75, rate: 0.52, range: 2.1, push: 9, noise: 4, mag: 0, reload: 0, pellets: 0, ammo: 0, tight: 0, loose: 0, kick: 0 },
};
/** Lo que cuesta abrir la caja, y lo cerca que hay que estar. */
export const BOX_COST = 950, BOX_REACH = 1.9;

export type ZType = 'walker' | 'runner' | 'brute';
export const ZOMBIES: Record<ZType, { hp: number; speed: number; r: number; dmg: number; windup: number; mass: number }> = {
  walker: { hp: 70, speed: 2.7, r: 0.38, dmg: 22, windup: 0.45, mass: 1 },
  runner: { hp: 45, speed: 5.3, r: 0.34, dmg: 16, windup: 0.28, mass: 0.8 },
  brute: { hp: 320, speed: 2.1, r: 0.62, dmg: 45, windup: 0.7, mass: 4 },
};

export interface Input {
  mx: number; mz: number; aim: number;
  fire: boolean; ads: boolean; run: boolean; reload: boolean; use: boolean; slot: number;
  dodge: boolean; melee: boolean;
}
export const NO_INPUT: Input = { mx: 0, mz: 0, aim: 0, fire: false, ads: false, run: false, reload: false, use: false, slot: 0, dodge: false, melee: false };

export interface Player {
  id: string; x: number; z: number; vx: number; vz: number; aim: number;
  hp: number; stamina: number; slot: number; spread: number; ads: boolean; running: boolean;
  mag: number[]; reserve: number[]; cooldown: number; reloading: number; triggerHeld: boolean; useHeld: boolean; lastSlot: number;
  kills: number; points: number;
  /** Esquiva: lo que le queda, hacia dónde va y cuánto falta para la siguiente. Mientras dura no te tocan. */
  dash: number; dashX: number; dashZ: number; dashWait: number; meleeWait: number;
  /** Segundos desde el último golpe recibido: a los REST la vida vuelve sola. */
  calm: number;
  /** Bajas seguidas y segundos que quedan para no perder la racha. */
  streak: number; streakFor: number;
  /** Dos huecos para armas de fuego y el bate. */
  guns: (WeaponId | null)[];
}
export interface Zombie {
  id: number; type: ZType; x: number; z: number; kx: number; kz: number; face: number; hp: number;
  state: 'wander' | 'search' | 'chase' | 'attack';
  tx: number; tz: number; stun: number; windup: number; cooldown: number; think: number; speed: number; paid: number;
}
export interface Grenade { id: number; x: number; z: number; vx: number; vz: number; life: number; by: string }
export interface MysteryBox {
  /** Posición en BOX_SPOTS. */
  spot: number; state: 'idle' | 'roll' | 'offer' | 'gone'; t: number; weapon: WeaponId | null; by: string; uses: number;
}
/** Premios que sueltan los zombis: matar de un golpe, puntos dobles, limpiar la zona y munición a tope. */
export type Power = 'fury' | 'double' | 'blast' | 'full';
export interface Pickup { id: number; x: number; z: number; kind: 'ammo' | 'medkit' | Power; life: number }
export const DASH = 0.24, DASH_SPEED = 13.5, DASH_WAIT = 0.85, REST = 4, STREAK = 3, POWER_TIME = 15;
/** Con diez bajas seguidas, los puntos por matar se doblan. */
export const streakBonus = (n: number) => (n >= 10 ? 2 : 1);

export type GameEvent =
  | { t: 'shot'; id: string; weapon: WeaponId; x: number; z: number; rays: { ang: number; dist: number; hit: 'none' | 'wall' | 'flesh' }[] }
  | { t: 'swing'; id: string; x: number; z: number; hit: boolean }
  | { t: 'hurt'; id: number; x: number; z: number; ang: number; crit: boolean; dmg: number }
  | { t: 'die'; id: number; type: ZType; x: number; z: number; ang: number; by: string }
  | { t: 'bite'; id: string; dmg: number; x: number; z: number }
  | { t: 'dead'; id: string }
  | { t: 'reload' | 'reloaded' | 'empty' | 'swap'; id: string; weapon: WeaponId }
  | { t: 'pickup'; id: string; kind: Pickup['kind'] }
  | { t: 'dash'; id: string }
  | { t: 'growl'; x: number; z: number; type: ZType }
  | { t: 'wave'; n: number }
  | { t: 'boom'; x: number; z: number; r: number }
  | { t: 'arc'; id: string; points: [number, number][] }
  | { t: 'box'; what: 'open' | 'offer' | 'take' | 'lost' | 'moved' | 'poor'; id: string; x: number; z: number };

const PLAYER_R = 0.36;
const CELL = 0.5;
const GW = Math.round((HALF_W * 2) / CELL);
const GD = Math.round((HALF_D * 2) / CELL);

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** Las cajas se reparten en casillas para no repasar la ciudad entera en cada paso. */
const B = 8, BW = Math.ceil((HALF_W * 2) / B), BD = Math.ceil((HALF_D * 2) / B);
const col = (x: number) => clamp(Math.floor((x + HALF_W) / B), 0, BW - 1), line = (z: number) => clamp(Math.floor((z + HALF_D) / B), 0, BD - 1);
const STEPS = [-1, 1, -GW, GW];
const cellOf = (x: number, z: number) =>
  clamp(Math.floor((z + HALF_D) / CELL), 0, GD - 1) * GW + clamp(Math.floor((x + HALF_W) / CELL), 0, GW - 1);

/** Distancia a la que el rayo entra en la caja, o Infinity. */
export function rayBox(x: number, z: number, dx: number, dz: number, b: Box, pad = 0): number {
  let near = 0, far = Infinity;
  for (const [o, d, c, half] of [[x, dx, b.x, b.w / 2 + pad], [z, dz, b.z, b.d / 2 + pad]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(o - c) > half) return Infinity; continue; }
    const a = (c - half - o) / d, e = (c + half - o) / d;
    near = Math.max(near, Math.min(a, e));
    far = Math.min(far, Math.max(a, e));
  }
  return near <= far ? near : Infinity;
}

export class Sim {
  players = new Map<string, Player>();
  zombies: Zombie[] = [];
  pickups: Pickup[] = [];
  grenades: Grenade[] = [];
  box: MysteryBox = { spot: 0, state: 'idle', t: 0, weapon: null, by: '', uses: 0 };
  events: GameEvent[] = [];
  time = 0;
  wave = 0;
  private toSpawn = 0;
  private spawnIn = 0;
  private nextWave = 2;
  private ids = 1;
  private waves = false;
  /** Segundos que quedan de cada premio con duración. */
  power = { fury: 0, double: 0 };
  private prizes = 0;
  random: () => number;
  private near: Box[][] = Array.from({ length: BW * BD }, () => []);
  /** Casillas a las que se llega andando desde el centro. */
  private open: Uint16Array;
  private solid = new Uint8Array(GW * GD);
  private queue = new Int32Array(GW * GD);
  private fields = new Map<number, Uint16Array>();

  constructor(seed = 1, boxes: readonly Box[] = BOXES) {
    this.random = randomFrom(seed);
    for (const b of boxes) {
      const m = 1.3; // margen: así basta con mirar la casilla en la que se está
      for (let j = line(b.z - b.d / 2 - m); j <= line(b.z + b.d / 2 + m); j++) for (let i = col(b.x - b.w / 2 - m); i <= col(b.x + b.w / 2 + m); i++) this.near[j * BW + i].push(b);
      const pad = 0.35, cell = (v: number, half: number, n: number) => clamp(Math.ceil((v + half) / CELL - 0.5), 0, n);
      for (let j = cell(b.z - b.d / 2 - pad, HALF_D, GD); j < cell(b.z + b.d / 2 + pad, HALF_D, GD); j++)
        this.solid.fill(1, j * GW + cell(b.x - b.w / 2 - pad, HALF_W, GW), j * GW + cell(b.x + b.w / 2 + pad, HALF_W, GW));
    }
    this.open = this.flood(cellOf(0, 0), 65534);
  }

  addPlayer(id: string, x = 0, z = 0): Player {
    const p: Player = {
      id, x, z, vx: 0, vz: 0, aim: 0, hp: 100, stamina: 1, slot: 0, lastSlot: 0, spread: 0, ads: false, running: false,
      guns: ['pistol', null, 'bat'], mag: [12, 0, 0], reserve: [WEAPONS.pistol.ammo, 0, 0],
      cooldown: 0, reloading: 0, triggerHeld: false, useHeld: false, kills: 0, points: 500,
      dash: 0, dashX: 0, dashZ: 0, dashWait: 0, meleeWait: 0, calm: 0, streak: 0, streakFor: 0,
    };
    this.players.set(id, p);
    return p;
  }

  addZombie(type: ZType, x: number, z: number): Zombie {
    const s = ZOMBIES[type];
    const zb: Zombie = {
      id: this.ids++, type, x, z, kx: 0, kz: 0, face: this.random() * 6.28, paid: -1,
      hp: s.hp * (1 + Math.max(0, this.wave - 1) * 0.1), state: 'wander',
      tx: x, tz: z, stun: 0, windup: 0, cooldown: 0, think: this.random() * 0.3, speed: s.speed * (0.85 + this.random() * 0.3) * (1 + Math.min(0.35, Math.max(0, this.wave - 1) * 0.035)),
    };
    this.zombies.push(zb);
    return zb;
  }

  /** Avanza un tick. Los avisos para pantalla y sonido quedan en `events`. */
  step(inputs: Map<string, Input>, waves = true) {
    this.events = [];
    this.time += TICK;
    this.waves = waves;
    for (const p of this.players.values()) if (p.hp > 0) this.stepPlayer(p, inputs.get(p.id) ?? { ...NO_INPUT, aim: p.aim, slot: p.slot });
    for (const z of this.zombies) if (z.hp > 0) this.stepZombie(z);
    this.power.fury = Math.max(0, this.power.fury - TICK); this.power.double = Math.max(0, this.power.double - TICK);
    this.pickups = this.pickups.filter(k => (k.life -= TICK) > 0);
    this.stepGrenades();
    this.stepBox();
    this.separate();
    this.zombies = this.zombies.filter(z => z.hp > 0);
    if (waves) this.stepWaves();
  }

  private stepPlayer(p: Player, i: Input) {
    p.aim = i.aim;
    // Solo cuenta cambiar de tecla: así la caja puede poner un arma en la mano sin que la quite el siguiente mensaje.
    if (i.slot !== p.lastSlot) {
      p.lastSlot = i.slot;
      if (i.slot !== p.slot && p.guns[i.slot]) this.hold(p, i.slot, i.fire);
    }
    if (i.use && !p.useHeld) this.use(p);
    p.useHeld = i.use;
    const id = p.guns[p.slot]!, w = WEAPONS[id];
    const len = Math.hypot(i.mx, i.mz);
    p.ads = i.ads && w.mag > 0;
    p.running = i.run && !p.ads && !i.fire && len > 0.1 && p.stamina > 0;
    p.stamina = clamp(p.stamina + (p.running ? -TICK / 4.5 : TICK / 6), 0, 1);
    const speed = (p.running ? 6.4 : p.ads ? 2.3 : 4.1) * (w.move ?? 1);
    p.dashWait = Math.max(0, p.dashWait - TICK); p.meleeWait = Math.max(0, p.meleeWait - TICK);
    if ((p.streakFor -= TICK) <= 0) p.streak = 0;
    if ((p.calm += TICK) > REST) p.hp = Math.min(100, p.hp + 28 * TICK);
    if (i.dodge && !p.dash && !p.dashWait) {
      // Hacia donde vas; si estás quieto, hacia atrás.
      p.dashX = len ? i.mx / len : -Math.cos(p.aim); p.dashZ = len ? i.mz / len : -Math.sin(p.aim);
      p.dash = DASH; p.dashWait = DASH + DASH_WAIT; p.reloading = 0;
      this.events.push({ t: 'dash', id: p.id });
    }
    const k = 1 - Math.exp(-14 * TICK);
    p.vx += ((len ? i.mx / Math.max(1, len) : 0) * speed - p.vx) * k;
    p.vz += ((len ? i.mz / Math.max(1, len) : 0) * speed - p.vz) * k;
    if (p.dash > 0) { p.dash = Math.max(0, p.dash - TICK); p.vx = p.dashX * DASH_SPEED; p.vz = p.dashZ * DASH_SPEED; if (!p.dash) { p.vx *= 0.45; p.vz *= 0.45; } }
    [p.x, p.z] = this.slide(p.x + p.vx * TICK, p.z + p.vz * TICK, PLAYER_R);

    const rest = p.ads ? w.tight : w.loose * (0.75 + Math.hypot(p.vx, p.vz) * 0.14);
    p.spread += (rest - p.spread) * (1 - Math.exp(-(p.ads ? 11 : 7) * TICK));

    p.cooldown = Math.max(0, p.cooldown - TICK);
    if (p.reloading > 0) {
      p.reloading -= TICK;
      if (p.reloading <= 0) this.finishReload(p, id);
    }
    // Golpe rápido con el bate sin soltar el arma: para abrir hueco cuando te rodean.
    if (i.melee && !p.meleeWait && p.dash <= 0) { p.meleeWait = 0.8; p.reloading = 0; p.cooldown = Math.max(p.cooldown, 0.28); this.swing(p, 25, 60); }
    const pressed = i.fire && !p.triggerHeld;
    p.triggerHeld = i.fire;
    if (i.reload) this.startReload(p, id);
    // El bate y las automáticas se pueden mantener; el resto pide un clic por disparo.
    if ((w.mag && !w.auto ? pressed : i.fire) && p.cooldown <= 0) this.attack(p, id);

    this.pickups = this.pickups.filter(k => {
      if (Math.hypot(k.x - p.x, k.z - p.z) > 1) return true;
      if (k.kind === 'medkit') { if (p.hp >= 100) return true; p.hp = Math.min(100, p.hp + 40); }
      else if (k.kind === 'ammo') p.guns.forEach((g, n) => { if (g) p.reserve[n] = Math.min(Math.ceil(WEAPONS[g].ammo * 1.5), p.reserve[n] + WEAPONS[g].mag); });
      else if (k.kind === 'full') p.guns.forEach((g, n) => { if (g) { p.reserve[n] = Math.max(p.reserve[n], WEAPONS[g].ammo); p.mag[n] = WEAPONS[g].mag; } });
      else if (k.kind === 'blast') {
        this.events.push({ t: 'boom', x: p.x, z: p.z, r: 9 });
        for (const z of this.zombies) { const d = Math.hypot(z.x - p.x, z.z - p.z); if (d < 26) this.damage(z, z.hp + 1, Math.atan2(z.z - p.z, z.x - p.x), 12, false, p, 40); }
      } else this.power[k.kind] = POWER_TIME;
      this.events.push({ t: 'pickup', id: p.id, kind: k.kind });
      return false;
    });
  }

  private hold(p: Player, slot: number, fire = false) {
    p.slot = slot; p.reloading = 0; p.cooldown = 0.22; p.triggerHeld = fire;
    this.events.push({ t: 'swap', id: p.id, weapon: p.guns[slot]! });
  }

  /** Al primer hueco libre; si no hay, cambia la que lleva en la mano (nunca el bate). */
  give(p: Player, id: WeaponId) {
    const free = p.guns.indexOf(null), slot = free >= 0 ? free : p.slot < 2 ? p.slot : 0;
    p.guns[slot] = id; p.mag[slot] = WEAPONS[id].mag; p.reserve[slot] = WEAPONS[id].ammo;
    this.hold(p, slot, true);
  }

  private boxEvent(what: Extract<GameEvent, { t: 'box' }>['what'], id = this.box.by) {
    const s = BOX_SPOTS[this.box.spot];
    this.events.push({ t: 'box', what, id, x: s.x, z: s.z });
  }

  private use(p: Player) {
    const b = this.box, s = BOX_SPOTS[b.spot];
    if (Math.hypot(p.x - s.x, p.z - s.z) > BOX_REACH) return;
    if (b.state === 'offer' && b.by === p.id) {
      this.give(p, b.weapon!);
      this.boxEvent('take');
      this.closeBox();
    } else if (b.state === 'idle') {
      if (p.points < BOX_COST) { this.boxEvent('poor', p.id); return; }
      p.points -= BOX_COST;
      const choices = (Object.keys(WEAPONS) as WeaponId[]).filter(w => WEAPONS[w].odds && !p.guns.includes(w));
      let roll = this.random() * choices.reduce((n, w) => n + WEAPONS[w].odds!, 0);
      b.weapon = choices.find(w => (roll -= WEAPONS[w].odds!) < 0) ?? choices[0];
      b.state = 'roll'; b.t = 3.4; b.by = p.id;
      this.noise(s.x, s.z, 14);
      this.boxEvent('open');
    }
  }

  private stepBox() {
    const b = this.box;
    if (b.state === 'idle' || (b.t -= TICK) > 0) return;
    if (b.state === 'roll') { b.state = 'offer'; b.t = 9; this.boxEvent('offer'); }
    else if (b.state === 'offer') { this.boxEvent('lost'); this.closeBox(); }
    else {
      b.spot = (b.spot + 1 + Math.floor(this.random() * (BOX_SPOTS.length - 1))) % BOX_SPOTS.length;
      b.state = 'idle'; b.uses = 0;
      this.boxEvent('moved', '');
    }
  }

  /** Tras unos cuantos usos, la caja se va a otra parte de la ciudad. */
  private closeBox() {
    const b = this.box;
    b.uses++; b.weapon = null;
    b.state = b.uses >= 3 && (this.random() < 0.35 || b.uses >= 6) ? 'gone' : 'idle';
    b.t = 2.5;
  }

  private startReload(p: Player, id: WeaponId) {
    const w = WEAPONS[id];
    if (p.reloading > 0 || !w.mag || p.mag[p.slot] >= w.mag || p.reserve[p.slot] <= 0) return;
    p.reloading = w.reload;
    this.events.push({ t: 'reload', id: p.id, weapon: id });
  }

  private finishReload(p: Player, id: WeaponId) {
    const w = WEAPONS[id];
    const n = Math.min(w.single ? 1 : w.mag, w.mag - p.mag[p.slot], p.reserve[p.slot]);
    p.mag[p.slot] += n;
    p.reserve[p.slot] -= n;
    p.reloading = 0;
    this.events.push({ t: 'reloaded', id: p.id, weapon: id });
    if (w.single) this.startReload(p, id);
  }

  private swing(p: Player, dmg = WEAPONS.bat.dmg, prize = 130) {
    const w = WEAPONS.bat;
    let hit = false;
    for (const z of this.zombies) {
      const d = Math.hypot(z.x - p.x, z.z - p.z), a = Math.atan2(z.z - p.z, z.x - p.x);
      if (z.hp <= 0 || d > w.range + ZOMBIES[z.type].r || Math.abs(angleDiff(a, p.aim)) > 0.95 || !this.clear(p.x, p.z, z.x, z.z)) continue;
      this.damage(z, dmg, a, w.push, false, p, prize);
      hit = true;
    }
    this.noise(p.x, p.z, w.noise);
    this.events.push({ t: 'swing', id: p.id, x: p.x, z: p.z, hit });
  }

  private attack(p: Player, id: WeaponId) {
    const w = WEAPONS[id];
    if (!w.mag) { p.cooldown = w.rate; this.swing(p); return; }
    if (p.mag[p.slot] <= 0) {
      p.cooldown = 0.2;
      this.events.push({ t: 'empty', id: p.id, weapon: id });
      this.startReload(p, id);
      return;
    }
    p.reloading = 0;
    p.mag[p.slot]--;
    p.cooldown = w.rate;
    if (w.chain) this.arc(p, w);
    const rays: Extract<GameEvent, { t: 'shot' }>['rays'] = [];
    for (let n = 0; n < w.pellets && !w.chain; n++) {
      const ang = p.aim + (this.random() + this.random() - 1) * p.spread;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      if (w.boom) { this.grenades.push({ id: this.ids++, x: p.x + dx * 0.5, z: p.z + dz * 0.5, vx: dx * 24, vz: dz * 24, life: w.range / 24, by: p.id }); continue; }
      let dist = this.wallDistance(p.x, p.z, dx, dz, w.range);
      let hit: 'none' | 'wall' | 'flesh' = dist < w.range ? 'wall' : 'none';
      const found: { z: Zombie; enter: number; off: number }[] = [];
      for (const z of this.zombies) {
        if (z.hp <= 0) continue;
        const rx = z.x - p.x, rz = z.z - p.z, along = rx * dx + rz * dz, side = Math.abs(rx * dz - rz * dx), r = ZOMBIES[z.type].r;
        if (along <= 0 || side > r) continue;
        const enter = Math.max(0, along - Math.sqrt(r * r - side * side));
        if (enter < dist) found.push({ z, enter, off: side / r });
      }
      found.sort((a, b) => a.enter - b.enter);
      const pierce = w.pierce ?? 1;
      if (found.length >= pierce) { dist = found[pierce - 1].enter; hit = 'flesh'; }
      found.slice(0, pierce).forEach((f, k) => {
        const crit = w.pellets === 1 && f.off < 0.28;
        const falloff = (w.pellets > 1 ? 1 - 0.6 * (f.enter / w.range) : 1) * 0.8 ** k;
        this.damage(f.z, w.dmg * falloff * (crit ? 2 : 1), ang, w.push / Math.sqrt(w.pellets), crit, p);
      });
      rays.push({ ang, dist, hit });
    }
    p.spread += w.kick;
    this.noise(p.x, p.z, w.noise);
    this.events.push({ t: 'shot', id: p.id, weapon: id, x: p.x, z: p.z, rays });
  }

  /** El rayo busca al zombi más cercano hacia donde apuntas y salta de uno a otro. */
  private arc(p: Player, w: Weapon) {
    const points: [number, number][] = [[p.x, p.z]], done = new Set<Zombie>();
    for (let n = 0; n < w.chain!; n++) {
      const [x, z] = points[points.length - 1];
      let best: Zombie | null = null, min = n ? 4.5 : w.range;
      for (const o of this.zombies) {
        const d = Math.hypot(o.x - x, o.z - z);
        if (o.hp <= 0 || done.has(o) || d >= min || (!n && Math.abs(angleDiff(Math.atan2(o.z - z, o.x - x), p.aim)) > 0.3) || !this.clear(x, z, o.x, o.z)) continue;
        best = o; min = d;
      }
      if (!best) break;
      done.add(best); points.push([best.x, best.z]);
      this.damage(best, w.dmg * 0.88 ** n, Math.atan2(best.z - z, best.x - x), w.push, false, p);
      best.stun = Math.max(best.stun, 0.7);
    }
    if (points.length < 2) {
      const d = this.wallDistance(p.x, p.z, Math.cos(p.aim), Math.sin(p.aim), 7);
      points.push([p.x + Math.cos(p.aim) * d, p.z + Math.sin(p.aim) * d]);
    }
    this.events.push({ t: 'arc', id: p.id, points });
  }

  private stepGrenades() {
    this.grenades = this.grenades.filter(g => {
      const v = Math.hypot(g.vx, g.vz), step = v * TICK;
      const free = this.wallDistance(g.x, g.z, g.vx / v, g.vz / v, step);
      g.life -= TICK;
      const touch = this.zombies.some(z => z.hp > 0 && Math.hypot(z.x - g.x, z.z - g.z) < ZOMBIES[z.type].r + 0.25);
      if (free < step || touch || g.life <= 0) { this.explode(g.x, g.z, WEAPONS.launcher, g.by); return false; }
      g.x += g.vx * TICK; g.z += g.vz * TICK;
      return true;
    });
  }

  private explode(x: number, z: number, w: Weapon, by: string) {
    const p = this.players.get(by), r = w.boom!;
    this.events.push({ t: 'boom', x, z, r });
    this.noise(x, z, w.noise);
    if (!p) return;
    for (const o of this.zombies) {
      const d = Math.hypot(o.x - x, o.z - z);
      if (o.hp > 0 && d < r && this.clear(x, z, o.x, o.z)) this.damage(o, w.dmg * (1 - 0.6 * (d / r)), Math.atan2(o.z - z, o.x - x), w.push, false, p);
    }
    const d = Math.hypot(p.x - x, p.z - z);
    if (p.hp > 0 && d < r * 0.65 && this.clear(x, z, p.x, p.z)) this.bite(p, Math.round(38 * (1 - d / r)));
  }

  private damage(z: Zombie, dmg: number, ang: number, push: number, crit: boolean, by: Player, prize = crit ? 100 : 60) {
    const s = ZOMBIES[z.type];
    if (z.hp <= 0) return; // otro perdigón del mismo disparo ya lo ha tumbado
    const twice = this.power.double > 0 ? 2 : 1;
    z.hp -= this.power.fury > 0 ? Math.max(dmg, z.type === 'brute' ? z.hp / 3 + 1 : z.hp) : dmg;
    if (z.paid !== this.time) { z.paid = this.time; by.points += 10 * twice; }
    z.kx += (Math.cos(ang) * push) / s.mass;
    z.kz += (Math.sin(ang) * push) / s.mass;
    if (z.type !== 'brute') { z.stun = Math.max(z.stun, crit ? 0.32 : 0.13); z.windup = 0; }
    z.state = 'chase'; z.tx = by.x; z.tz = by.z;
    this.events.push({ t: 'hurt', id: z.id, x: z.x, z: z.z, ang, crit, dmg });
    if (z.hp > 0) return;
    by.kills++; by.streak++; by.streakFor = STREAK;
    by.points += prize * twice * streakBonus(by.streak);
    this.events.push({ t: 'die', id: z.id, type: z.type, x: z.x, z: z.z, ang, by: by.id });
    const roll = this.random();
    // Como mucho dos premios por oleada: si sobran, dejan de alegrar.
    let kind: Pickup['kind'] | null = roll < 0.12 ? 'ammo' : roll < 0.15 ? 'medkit' : null;
    if (roll > 0.93 && this.prizes > 0) { this.prizes--; kind = (['fury', 'double', 'blast', 'full'] as const)[Math.floor(this.random() * 4)]; }
    if (kind) this.pickups.push({ id: this.ids++, x: z.x, z: z.z, kind, life: kind === 'ammo' || kind === 'medkit' ? 40 : 18 });
  }

  /** El ruido no revela al jugador: manda a los zombis a mirar de dónde vino. */
  noise(x: number, z: number, radius: number) {
    for (const zb of this.zombies) {
      if (zb.hp <= 0 || zb.state === 'chase' || zb.state === 'attack' || Math.hypot(zb.x - x, zb.z - z) > radius) continue;
      zb.state = 'search'; zb.tx = x; zb.tz = z;
    }
  }

  private stepZombie(z: Zombie) {
    const s = ZOMBIES[z.type];
    z.cooldown = Math.max(0, z.cooldown - TICK);
    z.stun = Math.max(0, z.stun - TICK);
    const drag = Math.exp(-9 * TICK);
    z.kx *= drag; z.kz *= drag;
    let vx = z.kx, vz = z.kz;

    let near: Player | null = null, best = Infinity;
    for (const p of this.players.values()) {
      const d = Math.hypot(p.x - z.x, p.z - z.z);
      if (p.hp > 0 && d < best) { near = p; best = d; }
    }
    z.think -= TICK;
    if (z.think <= 0) {
      z.think = 0.25;
      if (near) {
        const facing = Math.abs(angleDiff(Math.atan2(near.z - z.z, near.x - z.x), z.face)) < 1.2;
        const sight = near.running ? 17 : 13;
        if ((best < 3 || (best < sight && (facing || z.state === 'chase'))) && this.clear(z.x, z.z, near.x, near.z)) {
          if (z.state === 'wander' || z.state === 'search') this.events.push({ t: 'growl', x: z.x, z: z.z, type: z.type });
          if (z.state !== 'attack') z.state = 'chase';
          z.tx = near.x; z.tz = near.z;
        }
      }
      if (this.waves && near && best > 32) {
        // La ciudad es grande: quien se queda atrás reaparece cerca, fuera de la vista.
        const at = this.spawnPoint();
        if (at) { [z.x, z.z] = at; z.state = 'search'; z.tx = near.x; z.tz = near.z; }
      } else if (this.waves && near && (z.state === 'wander' || z.state === 'search')) {
        z.state = 'search'; z.tx = near.x; z.tz = near.z; // en las oleadas vienen a por ti, siempre
      } else if (z.state === 'wander' && this.random() < 0.08) {
        z.tx = clamp(z.x + (this.random() - 0.5) * 10, -HALF_W + 1, HALF_W - 1);
        z.tz = clamp(z.z + (this.random() - 0.5) * 10, -HALF_D + 1, HALF_D - 1);
      }
    }

    if (z.state === 'attack') {
      z.windup -= TICK;
      if (z.stun > 0) { z.state = 'chase'; z.cooldown = 0.4; }
      else if (z.windup <= 0) {
        if (near && best < s.r + PLAYER_R + 0.75) this.bite(near, s.dmg);
        z.state = 'chase'; z.cooldown = 0.65;
      }
    } else if (z.stun <= 0) {
      if (near && z.state === 'chase' && best < s.r + PLAYER_R + 0.45 && this.clear(z.x, z.z, near.x, near.z)) {
        z.face = Math.atan2(near.z - z.z, near.x - z.x);
        if (z.cooldown <= 0) { z.state = 'attack'; z.windup = s.windup; }
      } else {
        const d = Math.hypot(z.tx - z.x, z.tz - z.z);
        if (d < 0.7) { if (z.state !== 'wander') z.state = 'wander'; }
        else {
          const [dx, dz] = this.steer(z);
          const v = z.speed * (z.state === 'wander' ? 0.35 : z.state === 'search' && !this.waves ? 0.75 : 1);
          vx += dx * v; vz += dz * v;
          if (dx || dz) z.face += angleDiff(Math.atan2(dz, dx), z.face) * (1 - Math.exp(-9 * TICK));
        }
      }
    }
    [z.x, z.z] = this.slide(z.x + vx * TICK, z.z + vz * TICK, s.r);
  }

  private bite(p: Player, dmg: number) {
    if (p.dash > 0) return;
    p.calm = 0;
    p.hp = Math.max(0, p.hp - dmg);
    this.events.push({ t: 'bite', id: p.id, dmg, x: p.x, z: p.z });
    if (p.hp <= 0) this.events.push({ t: 'dead', id: p.id });
  }

  /** Dirección hacia el objetivo: recta si se ve, y si no, por el camino más corto. */
  private steer(z: Zombie): [number, number] {
    const d = Math.hypot(z.tx - z.x, z.tz - z.z) || 1;
    if (this.clear(z.x, z.z, z.tx, z.tz, ZOMBIES[z.type].r, true)) return [(z.tx - z.x) / d, (z.tz - z.z) / d];
    if (z.state === 'wander') { z.tx = z.x; z.tz = z.z; return [0, 0]; } // pasear no merece calcular un camino
    const f = this.field(cellOf(z.tx, z.tz));
    const c = cellOf(z.x, z.z), cx = c % GW, cz = Math.floor(c / GW);
    let best = Infinity, bx = 0, bz = 0;
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const nx = cx + ox, nz = cz + oz;
      if ((!ox && !oz) || nx < 0 || nz < 0 || nx >= GW || nz >= GD) continue;
      // En diagonal, los dos lados tienen que estar libres para no morder esquinas.
      if (ox && oz && (this.solid[cz * GW + nx] || this.solid[nz * GW + cx])) continue;
      const v = f[nz * GW + nx] + (ox && oz ? 0.4 : 0);
      if (v < best) { best = v; bx = ox; bz = oz; }
    }
    if (best >= 65535) return [0, 0];
    const gx = (cx + bx + 0.5) * CELL - HALF_W - z.x, gz = (cz + bz + 0.5) * CELL - HALF_D - z.z, g = Math.hypot(gx, gz) || 1;
    return [gx / g, gz / g];
  }

  /** Distancia en casillas desde cualquier punto hasta `goal`. Se guardan las últimas. */
  private field(goal: number): Uint16Array {
    const saved = this.fields.get(goal);
    if (saved) { this.fields.delete(goal); this.fields.set(goal, saved); return saved; }
    const f = this.flood(goal, 160);
    this.fields.set(goal, f);
    if (this.fields.size > 32) this.fields.delete(this.fields.keys().next().value!);
    return f;
  }

  private flood(goal: number, max: number): Uint16Array {
    const f = new Uint16Array(GW * GD).fill(65535), queue = this.queue;
    let head = 0, tail = 0;
    f[goal] = 0; queue[tail++] = goal;
    while (head < tail) {
      const c = queue[head++], cx = c % GW, v = f[c] + 1;
      if (v > max) break;
      for (let k = 0; k < 4; k++) {
        const n = c + STEPS[k];
        if ((k === 0 && cx === 0) || (k === 1 && cx === GW - 1) || n < 0 || n >= f.length || this.solid[n] || f[n] !== 65535) continue;
        f[n] = v; queue[tail++] = n;
      }
    }
    return f;
  }

  reachable(x: number, z: number) { return this.open[cellOf(x, z)] !== 65535; }

  /** Un sitio pisable alrededor de un jugador, fuera de lo que se ve en pantalla. */
  spawnPoint(): [number, number] | null {
    const alive = [...this.players.values()].filter(p => p.hp > 0);
    for (let n = 0; n < 16 && alive.length; n++) {
      const p = alive[Math.floor(this.random() * alive.length)], a = this.random() * Math.PI * 2, d = 16 + this.random() * 7;
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (Math.abs(x) > HALF_W - 1.5 || Math.abs(z) > HALF_D - 1.5 || !this.reachable(x, z)) continue;
      if (alive.every(o => Math.hypot(o.x - x, o.z - z) > 15.5)) return [x, z];
    }
    return null;
  }

  private separate() {
    for (let i = 0; i < this.zombies.length; i++) {
      const a = this.zombies[i], ra = ZOMBIES[a.type].r;
      for (let j = i + 1; j < this.zombies.length; j++) {
        const b = this.zombies[j], min = ra + ZOMBIES[b.type].r, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d >= min || d < 1e-6) continue;
        const push = (min - d) * 0.25, nx = (dx / d) * push, nz = (dz / d) * push;
        [a.x, a.z] = this.slide(a.x - nx, a.z - nz, ra);
        [b.x, b.z] = this.slide(b.x + nx, b.z + nz, min - ra);
      }
      for (const p of this.players.values()) {
        const min = ra + PLAYER_R, dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz);
        if (p.hp > 0 && p.dash <= 0 && d < min && d > 1e-6) [a.x, a.z] = this.slide(a.x - (dx / d) * (min - d), a.z - (dz / d) * (min - d), ra);
      }
    }
  }

  private slide(x: number, z: number, r: number): [number, number] {
    for (const b of this.near[line(z) * BW + col(x)]) {
      const hw = b.w / 2, hd = b.d / 2, dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx) > hw + r || Math.abs(dz) > hd + r) continue;
      const nx = dx - clamp(dx, -hw, hw), nz = dz - clamp(dz, -hd, hd), d = Math.hypot(nx, nz);
      if (d >= r) continue;
      if (d > 1e-6) { x += (nx / d) * (r - d); z += (nz / d) * (r - d); }
      else if (hw - Math.abs(dx) < hd - Math.abs(dz)) x = b.x + Math.sign(dx || 1) * (hw + r);
      else z = b.z + Math.sign(dz || 1) * (hd + r);
    }
    return [clamp(x, -HALF_W + r, HALF_W - r), clamp(z, -HALF_D + r, HALF_D - r)];
  }

  wallDistance(x: number, z: number, dx: number, dz: number, max: number): number {
    const x2 = x + dx * max, z2 = z + dz * max;
    for (let j = line(Math.min(z, z2)); j <= line(Math.max(z, z2)); j++) for (let i = col(Math.min(x, x2)); i <= col(Math.max(x, x2)); i++)
      for (const b of this.near[j * BW + i]) if (!b.low) max = Math.min(max, rayBox(x, z, dx, dz, b));
    return max;
  }

  /** ¿Hay línea libre entre dos puntos? `pad` ensancha las cajas; `low` cuenta también las bajas. */
  clear(x: number, z: number, tx: number, tz: number, pad = 0, low = false): boolean {
    const d = Math.hypot(tx - x, tz - z);
    if (d < 1e-6) return true;
    if (d > 45) return false;
    const dx = (tx - x) / d, dz = (tz - z) / d;
    for (let j = line(Math.min(z, tz)); j <= line(Math.max(z, tz)); j++) for (let i = col(Math.min(x, tx)); i <= col(Math.max(x, tx)); i++)
      for (const b of this.near[j * BW + i]) if ((low || !b.low) && rayBox(x, z, dx, dz, b, pad) < d) return false;
    return true;
  }

  private stepWaves() {
    if (this.toSpawn > 0) {
      this.spawnIn -= TICK;
      if (this.spawnIn > 0 || this.zombies.length >= 60) return;
      this.spawnIn = Math.max(0.12, 0.6 - this.wave * 0.05);
      const alive = [...this.players.values()].filter(p => p.hp > 0), at = this.spawnPoint();
      if (!at) return;
      const roll = this.random();
      const type: ZType = this.wave >= 3 && roll < 0.07 ? 'brute' : this.wave >= 2 && roll < 0.32 ? 'runner' : 'walker';
      const zb = this.addZombie(type, at[0], at[1]);
      const target = alive[Math.floor(this.random() * alive.length)];
      zb.state = 'search'; zb.tx = target.x; zb.tz = target.z;
      this.toSpawn--;
      return;
    }
    if (this.zombies.length > 4) return;
    this.nextWave -= TICK;
    if (this.nextWave > 0) return;
    this.wave++;
    this.toSpawn = 8 + this.wave * 6;
    this.nextWave = 4; this.prizes = 2;
    this.events.push({ t: 'wave', n: this.wave });
  }
}
