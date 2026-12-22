import { Battle, gap, type Action, type Mission, type Tile, type Unit } from '../shared/tactics.ts';

/** Juega una misión con reglas sencillas. No pretende jugar bien: mide si la dificultad tiene sentido. */
export interface Style { shy: boolean; gun: boolean; lure: boolean }
export const STYLES: Record<string, Style> = {
  prudente: { shy: true, gun: false, lure: true },
  tiros: { shy: false, gun: true, lure: false },
  corriendo: { shy: false, gun: false, lure: false },
};

/** Lo siguiente que haría esa persona, o null si se queda como está. */
export function decide(b: Battle, u: Unit, style: Style): Action | null {
  const m: Mission = b.m;
  const ways = (goal: Tile): Int32Array => (b as any).field(goal, true);
  const idx = (t: Tile): number => (b as any).i(t);
  const can = (u: Unit, a: Action) => b.why(u.id, a) === null;
  const foes = b.visible(), fallen = b.squad.find(k => k.down), mate = m.units.find(k => !k.joined)!, shaun = b.unit(mate.id);
  const near = foes.filter(f => can(u, { t: 'hit', foe: f.id })).sort((x, y) => x.hp - y.hp)[0];
  if (fallen && can(u, { t: 'lift', unit: fallen.id })) return { t: 'lift', unit: fallen.id };
  if (u.hp <= 3 && can(u, { t: 'heal', unit: u.id })) return { t: 'heal', unit: u.id };
  if (near && (near.type !== 'brute' || u.hp > 4)) return { t: 'hit', foe: near.id };
  const mark = foes.filter(f => can(u, { t: 'shoot', foe: f.id }) && b.chance(u, f) >= 60 && (style.gun || (f.mode === 'chase' && gap(f, u) < 5))).sort((x, y) => gap(x, u) - gap(y, u))[0];
  if (mark) return { t: 'shoot', foe: mark.id };
  const crowd = b.s.foes.filter(f => gap(f, shaun) < 7).length;
  if (style.lure && !shaun.joined && crowd > 1) {
    const c = b.s.alarms.find(k => can(u, { t: 'use', id: k.id })); if (c) return { t: 'use', id: c.id };
  }
  if (!shaun.joined) for (const d of b.s.doors) if (!d.open && gap(d.tiles[0], shaun) < 6 && can(u, { t: 'use', id: d.id })) return { t: 'use', id: d.id };
  if (style.gun && !foes.some(f => gap(f, u) < 4) && can(u, { t: 'reload' })) return { t: 'reload' };
  const alarm = b.s.alarms[0], goal = shaun.joined ? { x: (m.exit.x0 + m.exit.x1) >> 1, z: (m.exit.z0 + m.exit.z1) >> 1 }
    : style.lure && !alarm.used ? alarm : { x: shaun.x, z: shaun.z };
  const field = ways(goal), risk = (t: Tile) => (style.shy && b.watched(t, foes) ? 60 : 0) + (style.shy ? foes.filter(f => gap(f, t) < 3).length * 40 : 0);
  const here = field[idx(u)] + risk(u);
  const best = b.reach(u, false).tiles().filter(t => t.ap === 1).map(t => ({ t, v: field[idx(t)] + risk(t) })).sort((x, y) => x.v - y.v)[0];
  return !best || best.v >= here ? null : { t: 'move', x: best.t.x, z: best.t.z };
}

export function playOut(m: Mission, seed: number, style: Style, max = 80): Battle {
  const b = new Battle(m, seed);
  while (b.s.status === 'play' && b.s.turn < max) {
    for (const u of b.squad) for (let a; b.s.status === 'play' && u.ap > 0 && !u.down && (a = decide(b, u, style));) b.act(u.id, a);
    b.endTurn();
  }
  return b;
}
