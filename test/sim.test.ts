import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, NO_INPUT, WEAPONS, BOX_COST, type Input, type WeaponId } from '../shared/sim.ts';
import { BOX_SPOTS, BOXES, CHUNKS, HALF_D, HALF_W, HOUSES, PROPS, type Box } from '../shared/map.ts';

const run = (s: Sim, n: number, input: Partial<Input> = {}, waves = false) => {
  const ev = [];
  for (let i = 0; i < n; i++) { s.step(new Map([['a', { ...NO_INPUT, ...input }]]), waves); ev.push(...s.events); }
  return ev;
};
const wall: Box = { x: 5, z: 0, w: 0.4, d: 6, kind: 'wall' };

test('la bala para en la pared y no toca al zombi de detrás', () => {
  const s = new Sim(1, [wall]); s.addPlayer('a'); const z = s.addZombie('walker', 8, 0);
  const shot = run(s, 1, { fire: true, ads: true }).find(e => e.t === 'shot');
  assert.ok(shot?.t === 'shot' && shot.rays[0].hit === 'wall');
  assert.equal(z.hp, 70);
});

test('por encima de una caja baja sí se dispara', () => {
  const s = new Sim(1, [{ ...wall, low: true }]); const p = s.addPlayer('a'); const z = s.addZombie('walker', 8, 0);
  run(s, 60, { ads: true });
  z.x = 8; z.z = 0; p.aim = 0;
  run(s, 1, { fire: true, ads: true });
  assert.ok(z.hp < 70);
});

test('un clic es un disparo, y gasta una bala', () => {
  const s = new Sim(1, []); const p = s.addPlayer('a');
  run(s, 60, { fire: true });
  assert.equal(p.mag[0], 11);
});

test('recargar no crea ni pierde munición, con ninguna arma', () => {
  for (const id of Object.keys(WEAPONS) as WeaponId[]) {
    const w = WEAPONS[id];
    if (!w.mag) continue;
    const s = new Sim(1, []); const p = s.addPlayer('a');
    s.give(p, id); p.mag[1] = 1; const total = 1 + p.reserve[1];
    run(s, 30); run(s, 1, { reload: true }); run(s, 600);
    assert.equal(p.mag[1], w.mag, id);
    assert.equal(p.mag[1] + p.reserve[1], total, id);
  }
});

test('todas las armas matan, y las automáticas disparan con el clic mantenido', () => {
  for (const id of Object.keys(WEAPONS) as WeaponId[]) {
    const s = new Sim(1, []); const p = s.addPlayer('a');
    if (id === 'bat') p.slot = 2; else s.give(p, id);
    const z = s.addZombie('walker', id === 'bat' ? 1.2 : 5, 0);
    for (let i = 0; i < 600 && z.hp > 0; i++) { p.hp = 100; run(s, 1, { ads: true, aim: Math.atan2(z.z - p.z, z.x - p.x), fire: i > 40 && (WEAPONS[id].auto || i % 20 === 0) }); }
    assert.ok(z.hp <= 0, id);
    assert.equal(p.kills, 1, id);
    assert.ok(p.points > 500, id);
  }
  const s = new Sim(1, []); const p = s.addPlayer('a'); s.give(p, 'smg');
  run(s, 14); run(s, 60, { fire: true });
  assert.ok(p.mag[1] < 32 - 10);
});

test('el fusil atraviesa a dos, la pistola a uno, y la granada alcanza al grupo', () => {
  const hit = (id: WeaponId) => {
    const s = new Sim(1, []); const p = s.addPlayer('a'); if (id !== 'pistol') s.give(p, id);
    const zs = [6, 7, 8].map(x => s.addZombie('brute', x, 0)), hp = zs[0].hp;
    run(s, 60, { ads: true }); zs.forEach((z, i) => { z.x = 6 + i * 1.3; z.z = 0; });
    run(s, 1, { ads: true, fire: true }); run(s, 40, { ads: true });
    return zs.filter(z => z.hp < hp).length;
  };
  assert.deepEqual([hit('pistol'), hit('rifle'), hit('launcher')], [1, 2, 3]);
});

const atBox = (points: number) => {
  const s = new Sim(7), b = BOX_SPOTS[0], p = s.addPlayer('a', b.x, b.z + 1.2);
  p.points = points;
  return { s, p };
};

test('caja: cobra, sortea un arma que no tienes y te la llevas', () => {
  const { s, p } = atBox(1000);
  run(s, 1, { use: true });
  assert.equal(p.points, 1000 - BOX_COST);
  assert.equal(s.box.state, 'roll');
  run(s, 60, { use: true });
  assert.equal(p.guns[1], null, 'no se coge antes de que acabe el sorteo');
  run(s, 60 * 3);
  assert.equal(s.box.state, 'offer');
  const id = s.box.weapon!;
  assert.ok(id !== 'pistol' && id !== 'bat');
  run(s, 1, { use: true });
  assert.equal(p.guns[1], id);
  assert.equal(p.slot, 1);
  run(s, 30);
  assert.equal(p.slot, 1, 'sigue en la mano aunque el teclado siga en la 1');
});

test('caja: sin puntos no abre, otro no te roba el arma, y si no la coges se pierde', () => {
  const poor = atBox(BOX_COST - 1);
  assert.ok(run(poor.s, 1, { use: true }).some(e => e.t === 'box' && e.what === 'poor'));
  assert.equal(poor.p.points, BOX_COST - 1);
  const { s, p } = atBox(1000); const thief = s.addPlayer('b', p.x, p.z);
  run(s, 1, { use: true }); run(s, 60 * 4);
  s.step(new Map([['b', { ...NO_INPUT, use: true }]]), false);
  assert.equal(thief.guns[1], null);
  assert.ok(run(s, 60 * 9).some(e => e.t === 'box' && e.what === 'lost'));
  assert.equal(p.guns[1], null);
});

test('caja: tras varios usos se cambia de sitio, y con dos armas sustituye la de la mano', () => {
  const { s, p } = atBox(0), first = s.box.spot;
  for (let i = 0; i < 6 && s.box.spot === first; i++) {
    p.points = 1000; run(s, 1, { use: true }); run(s, 60 * 4);
    const before = [...p.guns], held = p.slot; run(s, 1, { use: true });
    if (i > 0) assert.equal(p.guns[1 - held], before[1 - held], 'la otra no se toca');
    run(s, 200);
  }
  assert.notEqual(s.box.spot, first);
  assert.equal(p.guns[2], 'bat');
  assert.ok(p.guns.every(Boolean));
});

test('apuntar cierra la mira y disparar la abre', () => {
  const s = new Sim(1, []); const p = s.addPlayer('a');
  run(s, 60); const loose = p.spread;
  run(s, 60, { ads: true }); const tight = p.spread;
  assert.ok(tight < loose / 3);
  run(s, 1, { ads: true, fire: true });
  assert.ok(p.spread > tight * 2);
});

test('el ruido atrae a quien no te ve', () => {
  const s = new Sim(1, [wall]); s.addPlayer('a'); const z = s.addZombie('walker', 9, 0);
  run(s, 1, { fire: true });
  assert.equal(z.state, 'search');
});

test('el zombi rodea el muro y muerde; al morir no se sigue jugando', () => {
  const s = new Sim(2, [wall]); const p = s.addPlayer('a'); const z = s.addZombie('walker', 8, 0);
  z.state = 'search'; z.tx = 0; z.tz = 0;
  const ev = run(s, 60 * 40);
  assert.ok(ev.some(e => e.t === 'bite'));
  assert.equal(p.hp, 0);
  assert.equal(ev.filter(e => e.t === 'dead').length, 1);
});

test('ciudad: se llega a todos los edificios y a todas las cajas, y cada cosa está en un solo trozo', () => {
  const s = new Sim(3);
  for (const h of HOUSES) assert.ok(s.reachable(h.x, h.z), `edificio en ${h.x},${h.z}`);
  for (const b of BOX_SPOTS) assert.ok([[0, 1.3], [0, -1.3], [1.7, 0], [-1.7, 0]].some(([x, z]) => s.reachable(b.x + x, b.z + z)), `caja en ${b.x},${b.z}`);
  assert.equal(CHUNKS.reduce((n, c) => n + c.props.length, 0), PROPS.length);
  assert.equal(CHUNKS.reduce((n, c) => n + c.houses.length, 0), HOUSES.length);
});

test('un zombi llega andando desde la calle al interior de cada edificio', () => {
  for (const h of HOUSES) {
    const s = new Sim(3), out = h.door.includes('n') ? -1 : 1;
    const zb = s.addZombie('brute', h.x, h.z - out * -1 * (h.d / 2 + 1.5));
    let min = Infinity;
    for (let i = 0; i < 60 * 25 && min > 1; i++) { zb.state = 'search'; zb.tx = h.x; zb.tz = h.z; run(s, 1); min = Math.min(min, Math.hypot(zb.x - h.x, zb.z - h.z)); }
    assert.ok(min <= 1, `edificio en ${h.x.toFixed(0)},${h.z.toFixed(0)}: se queda a ${min.toFixed(1)} m`);
  }
});

test('la horda te sigue por la ciudad: quien queda lejos reaparece cerca y sin verse', () => {
  const s = new Sim(9); const p = s.addPlayer('a', 90, -56); const z = s.addZombie('walker', -90, 56);
  run(s, 60, {}, true);
  const d = Math.hypot(z.x - p.x, z.z - p.z);
  assert.ok(d < 25 && d > 13, `a ${d.toFixed(0)} m`);
});

test('horda de 60: todos dentro del mapa, fuera de las cajas y a tiempo', () => {
  const s = new Sim(4); const p = s.addPlayer('a');
  for (let i = 0; i < 60; i++) { const [x, z] = s.spawnPoint()!; const zb = s.addZombie(i % 10 ? 'walker' : 'brute', x, z); zb.state = 'search'; zb.tx = 0; zb.tz = 0; }
  const t = performance.now();
  s.give(p, 'lmg');
  for (let i = 0; i < 600; i++) { p.hp = 100; run(s, 1, { aim: i / 20, fire: true, mx: Math.sin(i / 90) }, true); }
  const ms = (performance.now() - t) / 600;
  for (const z of s.zombies) {
    assert.ok(Number.isFinite(z.x) && Math.abs(z.x) <= HALF_W && Math.abs(z.z) <= HALF_D);
    assert.ok(!BOXES.some(b => Math.abs(z.x - b.x) < b.w / 2 && Math.abs(z.z - b.z) < b.d / 2));
  }
  assert.ok(ms < 4, `${ms.toFixed(2)} ms por tick`);
  console.log(`# ${ms.toFixed(2)} ms por tick con 60 zombis`);
});

test('las oleadas arrancan solas y crecen', () => {
  const s = new Sim(5); const p = s.addPlayer('a');
  const ev = [];
  for (let i = 0; i < 60 * 60 && s.wave < 3; i++) { p.hp = 100; ev.push(...run(s, 1, {}, true)); for (const z of s.zombies) if (i % 60 === 0) z.hp = 0; }
  assert.ok(s.wave >= 2);
});

test('esquivar te saca del sitio, no te tocan mientras dura y no se puede encadenar', () => {
  const s = new Sim(1, []); const p = s.addPlayer('a'); const z = s.addZombie('walker', 0.9, 0);
  z.state = 'attack'; z.windup = 0.05;
  const ev = run(s, 12, { dodge: true, mz: 1 });
  assert.equal(p.hp, 100);
  assert.ok(p.z > 2 && !ev.some(e => e.t === 'bite'));
  assert.equal(run(s, 30, { dodge: true }).filter(e => e.t === 'dash').length, 0);
});

test('el golpe rápido no cambia el arma de la mano ni gasta balas', () => {
  const s = new Sim(1, []); const p = s.addPlayer('a'); const z = s.addZombie('walker', 1.2, 0);
  const ev = run(s, 1, { melee: true });
  assert.ok(ev.some(e => e.t === 'swing' && e.hit) && z.hp === 45);
  run(s, 10); assert.ok(z.x > 1.6, 'lo aparta');
  assert.deepEqual([p.slot, p.mag[0]], [0, 12]);
});

test('la vida vuelve sola tras un rato sin golpes, y la racha se paga', () => {
  const s = new Sim(1, []); const p = s.addPlayer('a'); p.hp = 40;
  run(s, 60 * 3); assert.equal(p.hp, 40);
  run(s, 60 * 4); assert.equal(p.hp, 100);
  p.streak = 9; p.streakFor = 1; const before = p.points; s.addZombie('walker', 1.2, 0).hp = 1;
  run(s, 1, { melee: true });
  assert.equal(p.points - before, 10 + 60 * 2);
  run(s, 60 * 4); assert.equal(p.streak, 0);
});

test('premios: cada uno hace lo suyo', () => {
  const s = new Sim(1, []); const p = s.addPlayer('a');
  const drop = (kind: 'fury' | 'double' | 'blast' | 'full') => { s.pickups.push({ id: 900, x: p.x, z: p.z, kind, life: 5 }); run(s, 1); };
  p.mag[0] = 0; p.reserve[0] = 0; drop('full'); assert.deepEqual([p.mag[0], p.reserve[0]], [12, WEAPONS.pistol.ammo]);
  s.addZombie('walker', 5, 0); s.addZombie('brute', -9, 0); drop('blast'); assert.equal(s.zombies.length, 0);
  drop('fury'); drop('double'); assert.ok(s.power.fury > 14 && s.power.double > 14);
  run(s, 60 * 16); assert.deepEqual(s.power, { fury: 0, double: 0 });
});
