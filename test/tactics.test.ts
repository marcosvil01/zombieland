import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AP, Battle, DOWN_TURNS, FOES, GUNS, gap, inside, loadState, type Foe, type FoeType, type State } from '../shared/tactics.ts';
import { CRUCE } from '../shared/missions/cruce.ts';
import { playOut, STYLES } from './bot.ts';

/** La misión con solo los zombis que pida la prueba, en la calle despejada. */
function field(foes: [FoeType, number, number, Foe['mode']?][] = [], seed = 1) {
  const b = new Battle(CRUCE, seed);
  b.s.foes = foes.map(([type, x, z, mode], i) => ({ id: i + 1, type, x, z, hp: FOES[type].hp, mode: mode ?? 'idle', gx: x, gz: z }));
  Object.assign(b.unit('matt'), { x: -20, z: -2 });
  return b;
}

test('cada acción cuesta y no se puede hacer más de la cuenta', () => {
  const b = field(), matt = b.unit('matt');
  b.act('matt', { t: 'move', x: -15, z: -2 });
  assert.equal(matt.ap, AP - 1);
  assert.equal(b.why('matt', { t: 'move', x: -5, z: -2 }), 'No llega hasta ahí');
  b.act('matt', { t: 'move', x: -10, z: -2 });
  assert.match(b.why('matt', { t: 'watch' })!, /no tiene acciones/);
  assert.throws(() => b.act('matt', { t: 'watch' }));
  b.endTurn();
  assert.equal(matt.ap, AP);
});

test('ninguna casilla alcanzable está dentro de una pared ni al otro lado de una puerta cerrada', () => {
  const b = field(), matt = b.unit('matt'), indoors = (t: { x: number; z: number }) => t.x > 9 && t.x < 21 && t.z > 8 && t.z < 18;
  Object.assign(matt, { x: 14, z: 6 });
  const before = b.reach(matt, false).tiles();
  assert.ok(before.every(t => b.free(t)) && !before.some(indoors));
  Object.assign(matt, { x: 14, z: 7 });
  b.act('matt', { t: 'use', id: 'tienda' });
  assert.ok(b.reach(matt, false).tiles().some(indoors));
});

test('las paredes tapan la vista y las puertas cerradas también', () => {
  const b = field();
  assert.equal(b.sees({ x: 15, z: 6 }, { x: 15, z: 10 }, 10), false);
  b.s.doors[0].open = true;
  assert.equal(b.sees({ x: 15, z: 6 }, { x: 15, z: 10 }, 10), true);
  assert.equal(b.sees({ x: 10, z: 6 }, { x: 10, z: 10 }, 10), false);
});

test('los zombis van al último ruido, no a ti', () => {
  const b = field([['walker', -12, -2]]), [z] = b.s.foes;
  b.act('matt', { t: 'throw', x: -14, z: 1 });
  assert.deepEqual([z.mode, z.gx, z.gz], ['drawn', -14, 1]);
  b.endTurn();
  assert.ok(gap(z, { x: -14, z: 1 }) < 2.3 && z.mode === 'idle');
});

test('Matt da un primer paso sin ruido; el segundo ya se oye', () => {
  const b = field([['walker', -12, -5]]), [z] = b.s.foes;
  b.act('matt', { t: 'move', x: -16, z: -2 });
  assert.equal(z.mode, 'idle');
  b.act('matt', { t: 'move', x: -15, z: -4 });
  assert.equal(z.mode, 'drawn');
});

test('por sorpresa el bate hace el doble', () => {
  const b = field([['walker', -19, -2], ['walker', -21, -2, 'chase']]);
  b.act('matt', { t: 'hit', foe: 1 }); b.act('matt', { t: 'hit', foe: 2 });
  assert.equal(b.foe(1), undefined);
  assert.equal(b.foe(2)!.hp, FOES.walker.hp - 2);
});

test('disparar gasta bala y sube la alerta; al llenarse avisa y llega la horda', () => {
  const b = field([['brute', -14, -2]]), matt = b.unit('matt');
  matt.reserve = 20;
  const seen: string[] = [];
  for (let i = 0; i < 12 && !seen.includes('horde'); i++) {
    b.s.foes = b.s.foes.filter(f => f.id > 1); b.s.foes.push({ id: 1, type: 'brute', x: -14, z: -2, hp: 10, mode: 'idle', gx: -14, gz: -2 });
    matt.hp = 8; matt.down = 0; matt.x = -20; matt.z = -2; matt.ap = AP; b.s.status = 'play';
    if (matt.mag && !seen.includes('warn')) b.act('matt', { t: 'shoot', foe: 1 }); else if (!matt.mag) b.act('matt', { t: 'reload' });
    for (const e of b.endTurn()) seen.push(e.t);
  }
  assert.ok(seen.indexOf('warn') >= 0 && seen.indexOf('horde') > seen.indexOf('warn'));
  const late = seen.slice(seen.indexOf('warn'), seen.indexOf('horde')).filter(t => t === 'turn').length;
  assert.ok(late >= 1, 'hay al menos un turno entero para reaccionar');
});

test('vigilar dispara solo una vez y al primero que se mueve', () => {
  const b = field([['walker', -12, -2, 'chase'], ['walker', -12, 0, 'chase']]);
  b.act('matt', { t: 'watch' });
  const shots = b.endTurn().filter(e => e.t === 'shot');
  assert.equal(shots.length, 1);
  assert.equal(b.unit('matt').mag, GUNS.pistol.mag - 1);
});

test('quien cae aguanta tres turnos, y se le puede levantar', () => {
  const b = field(), shaun = b.unit('shaun');
  Object.assign(shaun, { joined: true, x: -19, z: -2, hp: 0, down: DOWN_TURNS });
  b.endTurn();
  assert.equal(shaun.down, DOWN_TURNS - 1);
  b.act('matt', { t: 'lift', unit: 'shaun' });
  assert.deepEqual([shaun.down, shaun.hp], [0, 3]);
  Object.assign(shaun, { hp: 0, down: 1 });
  b.endTurn();
  assert.equal(b.s.status, 'lost');
});

test('los zombis echan abajo la puerta que les corta el paso', () => {
  const b = field([['brute', 14, 7, 'drawn']]);
  Object.assign(b.s.foes[0], { gx: 15, gz: 10 });
  let broke = 0;
  for (let i = 1; i < 12 && !broke; i++) if (b.endTurn().some(e => e.t === 'door' && e.what === 'break')) broke = i;
  assert.equal(broke, 6);
});

test('deshacer vale para un movimiento limpio, y nunca para un disparo', () => {
  const b = field([['walker', -14, -2]]);
  b.act('matt', { t: 'move', x: -20, z: 0 });
  assert.ok(b.canUndo);
  b.undo();
  assert.deepEqual([b.unit('matt').z, b.unit('matt').ap], [-2, AP]);
  b.act('matt', { t: 'shoot', foe: 1 });
  assert.equal(b.canUndo, false);
});

test('guardar y cargar no cambia lo que iba a pasar', () => {
  const a = field([['walker', -13, -2, 'chase'], ['runner', -8, 0, 'chase']], 7), text = JSON.stringify(a.s);
  const b = new Battle(CRUCE, 1, loadState(text, CRUCE)!);
  for (const k of [a, b]) { k.act('matt', { t: 'shoot', foe: 1 }); k.endTurn(); }
  assert.deepEqual(a.s, b.s);
});

test('una partida guardada rota o tocada se descarta', () => {
  const good = new Battle(CRUCE).s;
  assert.ok(loadState(JSON.stringify(good), CRUCE));
  const bad = (f: (s: State) => void) => { const s = structuredClone(good); f(s); return loadState(JSON.stringify(s), CRUCE); };
  for (const r of [loadState(null, CRUCE), loadState('{', CRUCE), loadState('null', CRUCE), bad(s => { s.v = 2 as 1; }), bad(s => { s.units[0].x = 9999; }), bad(s => { s.units[0].hp = 999; }),
    bad(s => { s.foes[0].type = 'x' as FoeType; }), bad(s => { s.units.pop(); }), bad(s => { s.rng = NaN; }), bad(s => { s.foes[0].gx = 1e6; })]) assert.equal(r, null);
});

test('en partidas enteras nadie se solapa ni acaba en una pared', () => {
  for (let seed = 1; seed <= 40; seed++) for (const style of Object.values(STYLES)) {
    const b = playOut(CRUCE, seed, style), all = [...b.s.foes, ...b.s.units.filter(u => !u.dead)];
    assert.ok(all.every(t => inside(CRUCE.area, t) && !b.solid(t)));
    assert.equal(new Set(all.map(t => `${t.x},${t.z}`)).size, all.length);
  }
});
