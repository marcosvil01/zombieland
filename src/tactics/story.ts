import * as THREE from 'three';
import { HOUSES, type House } from '../../shared/map.ts';
import type { Player, Zombie } from '../../shared/sim.ts';
import { ALERT_MAX, AP, Battle, FOES, GUNS, NOISE, inside, loadState, type Action, type Ev, type Foe, type Line, type LootKind, type Mission, type Tile, type Unit } from '../../shared/tactics.ts';
import type { Cast, PlayerView, ZombieView } from '../characters.ts';
import type { Fx } from '../fx.ts';
import type { Sound } from '../audio.ts';
import type { World } from '../world.ts';

interface Ctx {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; canvas: HTMLCanvasElement; world: World; cast: Cast; fx: Fx; sound: Sound;
  torch: THREE.SpotLight; halo: THREE.PointLight; finish(won: boolean, text: string): void;
}
const $ = (id: string) => document.getElementById(id)!;
const ui = { root: $('story'), goal: $('goal'), extra: $('extra'), alert: $('alert'), bar: $('alertbar'), turn: $('turn'), squad: $('squad'), acts: $('acts'), end: $('endturn') as HTMLButtonElement, tip: $('tip'), talk: $('talk'), who: $('who'), line: $('line'), tags: $('tags'), news: $('news') };
const put = (el: Element, text: string) => { if (el.textContent !== text) el.textContent = text; };
const TICK = 1 / 60, ANG = (55 * Math.PI) / 180, UP = new THREE.Vector3(0, 1, 0);
const LOOT: Record<LootKind, (n: number) => string> = { medkit: () => 'Un botiquín', ammo: n => `${n} balas`, bottle: n => `${n} botellas`, note: () => 'La nota de Sam' };
const TINT: Record<string, number> = { shaun: 0x8fb4ff }; // provisional hasta el paso 4: mismo cuerpo, otra ropa
const SPEED = { walker: 3.2, runner: 6.5, brute: 3 };
const mid = (t: Tile) => ({ x: t.x + 0.5, z: t.z + 0.5 });
const times = (n: number) => (n === 1 ? '1 acción' : `${n} acciones`);
const key = (m: Mission) => `zombieland:${m.id}`;

export function savedRun(m: Mission) { try { return loadState(localStorage.getItem(key(m)), m); } catch { return null; } }

/** Un muñeco que recorre un camino: lo que se ve va por detrás de las reglas. */
interface Doll { path: { x: number; z: number }[]; speed: number }
interface UnitDoll extends Doll { p: Player; view: PlayerView; hp: number; swing: number; out: boolean; stepped: number }
interface FoeDoll extends Doll { z: Zombie; view: ZombieView; hp: number; mode: Foe['mode']; seen: boolean }

export class Story {
  b!: Battle;
  private c: Ctx; private m!: Mission;
  private units = new Map<string, UnitDoll>(); private foes = new Map<number, FoeDoll>(); private corpses: ZombieView[] = [];
  private sel = 'matt'; private quiet = false; private throwing = false; private marked = 0;
  private hover: Tile | null = null; private hoverFoe = 0; private mouse = { x: -1, y: -1, on: false }; private held = false;
  private show: Generator<number | (() => boolean), void> | null = null; private wait: number | (() => boolean) = 0;
  private lines: Line[] = []; private keys = new Set<string>();
  private focus = new THREE.Vector3(); private goTo: THREE.Vector3 | null = null; private yaw = 0; private turnTo = 0; private dist = 21;
  private acc = 0; private dirty = true; private newsFor = 0; private live = false;
  private stuff = new THREE.Group();
  private tiles: Record<'near' | 'far' | 'seen' | 'path' | 'exit', THREE.InstancedMesh>;
  private ring: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>; private pick: THREE.Mesh; private bottle: THREE.Mesh;
  private doors = new Map<string, THREE.Object3D>();
  private tags = new Map<string, HTMLElement>(); private used = new Set<string>();
  private ray = new THREE.Raycaster(); private v = new THREE.Vector3(); private mat4 = new THREE.Matrix4();
  private plane = new THREE.Plane(UP, 0);

  constructor(c: Ctx) {
    this.c = c;
    const flat = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);
    const mesh = (color: number, opacity: number, g: THREE.BufferGeometry = flat) => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, fog: false }), 1600);
      m.count = 0; m.frustumCulled = false; this.stuff.add(m); return m;
    };
    this.tiles = { far: mesh(0xe8e2d0, 0.035), near: mesh(0xe8e2d0, 0.1), seen: mesh(0xff6a55, 0.15), exit: mesh(0xffb454, 0.16), path: mesh(0xffb454, 0.9, new THREE.CircleGeometry(0.13, 12).rotateX(-Math.PI / 2)) };
    this.ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 96 }, (_, i) => new THREE.Vector3(Math.cos((i / 48) * Math.PI), 0, Math.sin((i / 48) * Math.PI)))), new THREE.LineBasicMaterial({ color: 0xffb454, transparent: true, depthTest: false }));
    this.pick = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb454, transparent: true, depthWrite: false }));
    this.bottle = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.2, 4, 8), new THREE.MeshStandardMaterial({ color: 0x4f8a5a, emissive: 0x1d4026 }));
    this.bottle.visible = false;
    this.stuff.add(this.ring, this.pick, this.bottle);
    this.listen();
  }

  // ---- entrar y salir
  begin(m: Mission, resume: boolean) {
    this.leave();
    const saved = resume ? savedRun(m) : null;
    this.m = m; this.b = new Battle(m, Math.floor(Math.random() * 2 ** 32), saved ?? undefined);
    this.live = true; this.sel = this.b.squad.find(u => !u.down)?.id ?? this.b.squad[0].id; this.quiet = this.throwing = false; this.marked = 0;
    this.build(); this.c.scene.add(this.stuff);
    const me = mid(this.b.unit(this.sel)); this.focus.set(me.x, 0, me.z); this.goTo = null;
    ui.root.hidden = false; document.body.classList.add('story');
    this.say(saved ? [] : m.talk.start);
    if (saved) this.tell(`Turno ${this.b.s.turn}`);
    this.save(); this.dirty = true;
  }
  leave() {
    if (!this.live) return;
    this.live = false; this.show = null; this.lines = []; ui.root.hidden = true; ui.talk.hidden = true; document.body.classList.remove('story');
    for (const d of this.units.values()) d.view.dispose();
    for (const v of [...[...this.foes.values()].map(f => f.view), ...this.corpses]) v.body.dispose();
    for (const d of this.doors.values()) d.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    for (const d of this.doors.values()) d.removeFromParent();
    this.units.clear(); this.foes.clear(); this.doors.clear(); this.corpses.length = 0;
    this.stuff.removeFromParent();
    for (const t of this.tags.values()) t.remove();
    this.tags.clear();
  }
  hide(on: boolean) { ui.root.hidden = on; document.body.classList.toggle('story', !on); this.keys.clear(); this.held = false; }
  private save() { try { localStorage.setItem(key(this.m), JSON.stringify(this.b.s)); } catch { /* sin almacenamiento se juega igual */ } }

  /** Pone la escena tal como dicen las reglas: al empezar, al cargar y al deshacer. */
  private build() {
    const s = this.b.s;
    for (const u of s.units) if (!this.units.has(u.id)) {
      const p = { id: u.id, ...mid(u), vx: 0, vz: 0, aim: Math.PI / 2, hp: 1, slot: 0, reloading: 0, guns: [u.gun, 'bat'] } as unknown as Player;
      this.units.set(u.id, { p, view: this.c.cast.survivor(p, this.c.scene, [u.gun, 'bat'], TINT[u.id] ?? 0xffffff), path: [], speed: 4.6, hp: u.hp, swing: 0, out: false, stepped: 0 });
    }
    for (const u of s.units) {
      const d = this.units.get(u.id)!;
      Object.assign(d.p, mid(u)); d.path = []; d.hp = u.hp;
      if ((u.down || u.dead) && !d.out) { d.out = true; d.p.hp = 0; d.view.die(); }
    }
    for (const f of s.foes) if (!this.foes.has(f.id)) this.addFoe(f);
    for (const d of s.doors) if (!this.doors.has(d.id)) {
      const t = mid(d.tiles[0]), h = HOUSES.flatMap(k => (['n', 's'] as const).filter(e => k.door.includes(e)).map(e => ({ x: k.x, z: k.z + ((e === 's' ? 1 : -1) * k.d) / 2 }))).sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))[0];
      const hinge = new THREE.Group(), leaf = new THREE.Mesh(new THREE.BoxGeometry(2.36, 2.2, 0.12).translate(1.18, 1.1, 0), new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.8 }));
      leaf.castShadow = leaf.receiveShadow = true;
      hinge.position.set(h.x - 1.18, 0, h.z); hinge.add(leaf); this.c.scene.add(hinge); this.doors.set(d.id, hinge);
      this.swing(d.id, 1);
    }
    this.fill('exit', Array.from({ length: (this.m.exit.x1 - this.m.exit.x0 + 1) * (this.m.exit.z1 - this.m.exit.z0 + 1) }, (_, i) => ({ x: this.m.exit.x0 + (i % (this.m.exit.x1 - this.m.exit.x0 + 1)), z: this.m.exit.z0 + Math.floor(i / (this.m.exit.x1 - this.m.exit.x0 + 1)) })).filter(t => this.b.free(t)));
  }
  private addFoe(f: Foe) {
    const z = { id: f.id, type: f.type, ...mid(f), face: (f.id * 2.4) % 6.28, state: 'wander', cooldown: 0 } as Zombie;
    this.foes.set(f.id, { z, view: this.c.cast.zombie(z, this.c.scene), path: [], speed: SPEED[f.type], hp: f.hp, mode: f.mode, seen: false });
  }
  private swing(id: string, k: number) {
    const d = this.b.s.doors.find(v => v.id === id)!, o = this.doors.get(id)!;
    const y = d.open && d.hp > 0 ? -1.75 : 0, x = d.hp <= 0 ? -1.5 : 0;
    o.rotation.y += (y - o.rotation.y) * k; o.rotation.x += (x - o.rotation.x) * k;
  }

  // ---- entrada
  private get idle() { return this.live && !ui.root.hidden && !this.show && !this.lines.length && this.b.s.status === 'play'; }
  private listen() {
    const cv = this.c.canvas;
    addEventListener('pointermove', e => { this.mouse = { x: e.clientX, y: e.clientY, on: e.target === cv }; });
    cv.addEventListener('pointerdown', e => {
      if (!this.live || ui.root.hidden) return;
      this.mouse = { x: e.clientX, y: e.clientY, on: true };
      if (e.button === 2) { this.cancel(); return; }
      if (e.button !== 0) return;
      this.held = true;
      if (this.lines.length) { this.next(); return; }
      if (!this.idle) return;
      const old = JSON.stringify([this.hover, this.hoverFoe]);
      this.point();
      // Con el dedo no hay «pasar por encima»: el primer toque enseña y el segundo confirma.
      if (e.pointerType === 'touch' && old !== JSON.stringify([this.hover, this.hoverFoe])) return;
      this.click();
    });
    addEventListener('pointerup', () => { this.held = false; });
    addEventListener('blur', () => { this.keys.clear(); this.held = false; });
    cv.addEventListener('wheel', e => { if (this.live && !ui.root.hidden) this.dist = THREE.MathUtils.clamp(this.dist + Math.sign(e.deltaY) * 2, 13, 27); }, { passive: true });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('keydown', e => {
      if (!this.live || ui.root.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
      this.keys.add(e.code);
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (this.lines.length) { if (['Space', 'Enter'].includes(e.code)) { e.preventDefault(); this.next(); } return; }
      if (e.code === 'KeyQ') this.turnTo -= Math.PI / 2;
      if (e.code === 'KeyE') this.turnTo += Math.PI / 2;
      if (!this.idle) return;
      if (e.code === 'Tab') this.cycle();
      else if (e.code === 'Space') this.endTurn();
      else { const a = this.acts().find(k => k.code === e.code); if (a) { if (a.why) { this.tell(a.why); this.c.sound.no(); } else a.go(); } }
    });
    ui.end.addEventListener('click', () => { ui.end.blur(); if (this.idle) this.endTurn(); });
    $('skip').addEventListener('click', () => { this.lines.length = 1; this.next(); });
    $('next').addEventListener('click', () => this.next());
  }
  private cancel() { this.throwing = false; this.marked = 0; this.dirty = true; }
  private cycle() {
    const up = this.b.squad.filter(u => !u.down), i = up.findIndex(u => u.id === this.sel);
    if (up.length) this.select(up[(i + 1) % up.length].id);
  }
  private select(id: string) { this.sel = id; this.cancel(); this.look(this.b.unit(id)); }
  private look(t: Tile) { const p = mid(t); this.goTo = new THREE.Vector3(p.x, 0, p.z); }
  private do(a: Action) {
    const evs = this.b.act(this.sel, a);
    this.cancel(); this.run(evs);
  }
  private endTurn() { this.cancel(); this.run(this.b.endTurn()); }
  private run(evs: Ev[]) { this.show = this.play(evs); this.wait = 0; }

  private acts() {
    const u = this.b.unit(this.sel), bag = this.b.s.bag, why = (a: Action) => this.b.why(u.id, a);
    const hurt = [u, ...this.b.squad.filter(k => k !== u)].find(k => !why({ t: 'heal', unit: k.id }));
    const go = (a: Action) => () => this.do(a);
    return [
      { code: 'KeyC', key: 'C', name: this.quiet ? 'Agachado' : 'De pie', on: this.quiet, why: null as string | null, go: () => { this.quiet = !this.quiet; this.dirty = true; } },
      { code: 'KeyV', key: 'V', name: 'Vigilar', on: false, why: why({ t: 'watch' }), go: go({ t: 'watch' }) },
      { code: 'KeyB', key: 'B', name: `Botella (${bag.bottle})`, on: this.throwing, why: u.ap < 1 ? `${u.name} ya no tiene acciones` : bag.bottle ? null : 'No quedan botellas', go: () => { this.throwing = !this.throwing; this.dirty = true; } },
      { code: 'KeyR', key: 'R', name: 'Recargar', on: false, why: why({ t: 'reload' }), go: go({ t: 'reload' }) },
      { code: 'KeyF', key: 'F', name: `Curar (${bag.medkit})`, on: false, why: hurt ? null : why({ t: 'heal', unit: u.id }), go: () => { if (hurt) this.do({ t: 'heal', unit: hurt.id }); } },
      { code: 'KeyZ', key: 'Z', name: 'Deshacer', on: false, why: this.b.canUndo ? null : 'Solo se deshace un paso que no ha cambiado nada', go: () => { this.b.undo(); this.build(); this.dirty = true; } },
    ];
  }

  // ---- qué hay bajo el cursor y qué haría el clic
  private point() {
    const { x, y } = this.mouse, cam = this.c.camera;
    this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), cam);
    const p = this.ray.ray.intersectPlane(this.plane, this.v), old = `${this.hover?.x},${this.hover?.z},${this.hoverFoe}`;
    this.hover = p ? { x: Math.floor(p.x), z: Math.floor(p.z) } : null;
    if (this.hover && !inside(this.m.area, this.hover)) this.hover = null;
    // Los cuerpos son altos y la cámara va inclinada: al zombi se le elige por lo cerca que queda en pantalla.
    let best = 34; this.hoverFoe = 0;
    if (!this.throwing) for (const [id, f] of this.foes) if (f.seen) {
      this.v.set(f.z.x, 0.95, f.z.z).project(cam);
      const d = Math.hypot(((this.v.x + 1) / 2) * innerWidth - x, (((1 - this.v.y) / 2) * innerHeight - y) * 0.7);
      if (d < best) { best = d; this.hoverFoe = id; }
    }
    if (old !== `${this.hover?.x},${this.hover?.z},${this.hoverFoe}`) this.dirty = true;
  }
  private thing(t: Tile): { id: string; name: string; at: Tile } | null {
    const s = this.b.s, near = (k: Tile, n: number) => Math.abs(k.x - t.x) <= n && Math.abs(k.z - t.z) <= n;
    const d = s.doors.find(k => k.hp > 0 && k.tiles.some(v => near(v, 0))); if (d) return { id: d.id, name: d.open ? 'Cerrar la puerta' : 'Abrir la puerta', at: d.tiles[0] };
    if (!this.b.solid(t)) return null;
    const l = s.loot.find(k => !k.taken && near(k, 1)); if (l) return { id: l.id, name: 'Registrar', at: l };
    const c = s.alarms.find(k => !k.used && near(k, 2)); return c ? { id: c.id, name: 'Hacer saltar la alarma', at: c } : null;
  }
  private intent(): { a: Action | null; text: string[]; bad?: string; noise?: { at: Tile; r: number }; path?: Tile[]; extra?: number; pick?: string } | null {
    const b = this.b, u = b.unit(this.sel), t = this.hover;
    const wake = (at: Tile[], r: number, but = 0) => { const seen = b.visible().map(f => f.id), n = b.hearers(at, r).filter(f => f.id !== but && seen.includes(f.id)).length; return r ? `Ruido ${r}${n ? `: ${n === 1 ? 'lo oye uno' : `lo oyen ${n}`} a la vista` : ''}` : 'Sin ruido'; };
    const f = this.hoverFoe ? b.foe(this.hoverFoe) : undefined;
    if (f) {
      const head = `${FOES[f.type].name} · ${f.hp} de vida`, hit: Action = { t: 'hit', foe: f.id }, shoot: Action = { t: 'shoot', foe: f.id }, no = b.why(u.id, hit), g = GUNS[u.gun];
      if (!no) return { a: hit, text: [head, `Bate · daño ${b.batDamage(u, f)}${f.mode === 'chase' ? '' : ' por sorpresa'}`, wake([u], NOISE.bat, f.id)], noise: { at: u, r: NOISE.bat } };
      const bad = b.why(u.id, shoot);
      if (bad) return { a: null, text: [head], bad };
      return { a: shoot, text: [head, `${g.name} · ${b.chance(u, f)} % · daño ${g.dmg}`, `${wake([u], g.noise)} · alerta +${g.noise}`, this.marked === f.id ? 'Clic otra vez para disparar' : 'Clic para apuntar'], noise: { at: u, r: g.noise }, extra: g.noise };
    }
    if (!t) return null;
    if (this.throwing) { const a: Action = { t: 'throw', ...t }, bad = b.why(u.id, a); return { a: bad ? null : a, text: ['Lanzar botella', wake([t], NOISE.bottle)], bad: bad ?? undefined, noise: { at: t, r: NOISE.bottle } }; }
    const mate = b.squad.find(k => k.x === t.x && k.z === t.z);
    if (mate?.down) { const a: Action = { t: 'lift', unit: mate.id }, bad = b.why(u.id, a); return { a: bad ? null : a, text: [`Levantar a ${mate.name} · quedan ${mate.down} turnos`], bad: bad ?? undefined }; }
    if (mate) return mate.id === this.sel ? null : { a: null, pick: mate.id, text: [`Elegir a ${mate.name}`] };
    const th = this.thing(t);
    if (th) {
      const a: Action = { t: 'use', id: th.id }, bad = b.why(u.id, a), alarm = th.id.startsWith('alarma'), door = b.s.doors.some(d => d.id === th.id);
      // Con la puerta abierta se pasa por ella; solo se cierra estando al lado.
      if (!(door && bad && b.free(t))) return { a: bad ? null : a, text: [th.name, ...(alarm ? [wake([th.at], NOISE.alarm), 'Suena 3 turnos · alerta +25'] : door ? [wake([u], NOISE.door)] : [])], bad: bad ?? undefined, noise: alarm ? { at: th.at, r: NOISE.alarm } : undefined, extra: alarm ? NOISE.alarm : 0 };
    }
    if (!b.free(t)) return null;
    const r = b.reach(u, this.quiet), cost = r.cost(t), a: Action = { t: 'move', ...t, quiet: this.quiet };
    if (!cost) return { a: null, text: [], bad: u.ap ? 'No llega hasta ahí' : `${u.name} ya no tiene acciones` };
    const path = r.path(t), n = b.moveNoise(u, this.quiet, cost);
    return { a, path, text: [`Mover · ${times(cost)}`, wake(path, n), ...(b.watched(t, this.unaware()) ? ['Aquí te verían'] : [])], noise: { at: t, r: n } };
  }
  /** Los que aún no te han visto: de los que ya te persiguen no hay que esconderse. */
  private unaware() { return this.b.visible().filter(f => f.mode !== 'chase'); }
  private click() {
    const i = this.intent();
    if (!i) return;
    if (i.pick) { this.select(i.pick); return; }
    if (!i.a) { if (i.bad) { this.tell(i.bad); this.c.sound.no(); } return; }
    // Un disparo no tiene vuelta atrás y se oye en todo el barrio: pide un segundo clic.
    if (i.a.t === 'shoot' && this.marked !== i.a.foe) { this.marked = i.a.foe; this.dirty = true; this.aim(this.units.get(this.sel)!, this.foes.get(i.a.foe)!.z); return; }
    this.do(i.a);
  }

  // ---- enseñar lo que ha pasado
  private aim(d: UnitDoll, at: { x: number; z: number }) { d.p.aim = Math.atan2(at.z - d.p.z, at.x - d.p.x); }
  private *play(evs: Ev[]): Generator<number | (() => boolean), void> {
    const { fx, sound, cast } = this.c, moving: Doll[] = [], b = this.b;
    const still = () => moving.every(d => !d.path.length);
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      // Los zombis andan todos a la vez; se espera solo cuando pasa otra cosa.
      if (e.t !== 'step' && moving.length) { yield still; moving.length = 0; }
      switch (e.t) {
        case 'walk': { const d = this.units.get(e.unit)!; d.speed = e.quiet ? 2 : 4.6; d.path = e.path.slice(1).map(mid); this.look(e.path[e.path.length - 1]); yield () => !d.path.length; break; }
        case 'step': {
          const d = this.foes.get(e.foe)!, pts = e.path.slice(1).map(mid);
          if (d.seen || e.path.some(t => this.inSight(t))) { d.path.push(...pts); moving.push(d); } else if (!d.path.length) Object.assign(d.z, pts[pts.length - 1]); else d.path.push(...pts);
          break;
        }
        case 'noise': this.wave(e.x + 0.5, e.z + 0.5, e.r); this.sync(); break;
        case 'shot': {
          const d = this.units.get(e.unit)!, f = this.foes.get(e.foe)!, big = b.unit(e.unit).gun === 'shotgun' ? 0.7 : 0.25;
          if (e.watch) this.look(b.unit(e.unit));
          this.aim(d, f.z); yield 0.22;
          const ang = d.p.aim + (e.hit ? 0 : 0.12), far = Math.hypot(f.z.x - d.p.x, f.z.z - d.p.z);
          d.view.kick(0.07 + big * 0.14); fx.muzzle(d.view.muzzle, 0.6 + big * 0.6); sound.shot(d.p.x, d.p.z, big, big > 0.5);
          fx.tracer(d.view.muzzle, ang, e.hit ? far - 0.5 : far + 4); fx.casing(d.p.x, 1.1, d.p.z, d.p.aim, big > 0.5);
          if (!e.hit) this.tell('Ha fallado');
          yield 0.3; break;
        }
        case 'swing': { const d = this.units.get(e.unit)!, f = this.foes.get(e.foe)!; this.aim(d, f.z); d.p.slot = 1; d.swing = 0.5; d.view.slash(); yield 0.16; sound.swing(d.p.x, d.p.z, true); break; }
        case 'hurt': {
          const f = this.foes.get(e.foe)!, d = this.units.get(this.sel)!, ang = Math.atan2(f.z.z - d.p.z, f.z.x - d.p.x);
          f.hp -= e.dmg; f.view.hurt(); fx.blood(f.z.x, 1.2, f.z.z, ang, e.sneak ? 14 : 7); sound.flesh(f.z.x, f.z.z, e.sneak); yield 0.12; break;
        }
        case 'die': {
          const f = this.foes.get(e.foe)!, d = this.units.get(this.sel)!, ang = Math.atan2(f.z.z - d.p.z, f.z.x - d.p.x);
          f.view.die(ang); fx.blot(f.z.x + Math.cos(ang) * 0.9, f.z.z + Math.sin(ang) * 0.9, 1.7);
          f.view.body.root.visible = f.seen; this.corpses.push(f.view); this.foes.delete(e.foe); yield 0.25; break;
        }
        case 'bite': {
          const f = this.foes.get(e.foe)!, d = this.units.get(e.unit)!;
          this.look(b.unit(e.unit)); f.z.face = Math.atan2(d.p.z - f.z.z, d.p.x - f.z.x); f.z.state = 'attack'; yield 0.32;
          f.z.state = 'wander'; d.hp -= e.dmg; sound.bite(d.p.x, d.p.z); fx.blood(d.p.x, 1.2, d.p.z, f.z.face, 8); yield 0.3; break;
        }
        case 'down': { const d = this.units.get(e.unit)!; d.hp = 0; d.p.hp = 0; d.out = true; d.view.die(); this.tell(`${b.unit(e.unit).name} ha caído: tienes 3 turnos`, 3); yield 0.9; break; }
        case 'dead': this.tell(`${b.unit(e.unit).name} ha muerto`, 3); yield 1.2; break;
        case 'lifted': { // la animación de caer no tiene vuelta: se cambia el cuerpo por uno en pie
          const d = this.units.get(e.unit)!, u = b.unit(e.unit); d.view.dispose(); d.p.hp = 1; d.out = false; d.hp = u.hp;
          d.view = cast.survivor(d.p, this.c.scene, [u.gun, 'bat'], TINT[u.id] ?? 0xffffff); sound.pickup(); yield 0.3; break;
        }
        case 'healed': this.units.get(e.unit)!.hp = b.unit(e.unit).hp; sound.pickup(); this.tell(`${b.unit(e.unit).name}, curado`); yield 0.3; break;
        case 'reload': { const d = this.units.get(e.unit)!; d.p.reloading = 0.7; sound.reload(d.p.x, d.p.z, false); yield 0.7; d.p.reloading = 0; sound.reloaded(d.p.x, d.p.z); break; }
        case 'watch': this.tell(`${b.unit(e.unit).name} vigila`); yield 0.3; break;
        case 'joined': sound.pickup(); this.say(this.m.talk.joined); yield () => !this.lines.length; break;
        case 'throw': {
          const d = this.units.get(e.unit)!, to = mid(e); this.aim(d, to); sound.swing(d.p.x, d.p.z, false); this.bottle.visible = true;
          for (let k = 0; k < 1; k += 0.05) { this.bottle.position.set(d.p.x + (to.x - d.p.x) * k, 1.4 * (1 - k) + Math.sin(k * Math.PI) * 2.2, d.p.z + (to.z - d.p.z) * k); this.bottle.rotation.z = k * 14; yield 0.025; }
          this.bottle.visible = false; sound.glass(to.x, to.z); fx.impact(to.x, 0.1, to.z, 0); break;
        }
        case 'door': {
          const at = this.doors.get(e.id)!.position;
          if (e.what === 'bash' || e.what === 'break') { const f = this.foes.get(e.foe!)!; if (!f.seen && e.what === 'bash') break; f.z.face = Math.atan2(at.z - f.z.z, at.x + 1.18 - f.z.x); f.z.state = 'attack'; yield 0.12; f.z.state = 'wander'; }
          sound.thump(at.x + 1.2, at.z); if (e.what === 'break') { this.tell('Han echado abajo la puerta', 2.5); yield 0.5; } break;
        }
        case 'loot': { const l = LOOT[e.kind](e.n); sound.pickup(); this.tell(l, 2); if (e.kind === 'note') { this.say(this.m.talk.note); yield () => !this.lines.length; } else yield 0.4; break; }
        case 'alarm': sound.alarm(this.m.alarms[0].x, this.m.alarms[0].z); yield 0.5; break;
        case 'warn': sound.wave(); this.say(this.m.talk.horde); yield () => !this.lines.length; break;
        case 'horde': for (const id of e.foes) { const f = b.foe(id); if (f) this.addFoe(f); } { const f = b.foe(e.foes[0]); if (f) this.look(f); } sound.growl(this.focus.x, this.focus.z, 0.7); this.tell('Ha llegado la horda', 2.5); yield 1.1; break;
        case 'turn': {
          this.sync(); this.save();
          if (b.unit(this.sel).down || b.unit(this.sel).dead) this.sel = b.squad.find(u => !u.down)?.id ?? this.sel;
          this.look(b.unit(this.sel)); this.tell(`Turno ${e.n}`, 1.2);
          for (const c of b.s.alarms) if (c.left) sound.alarm(c.x, c.z);
          break;
        }
        case 'end': {
          try { localStorage.removeItem(key(this.m)); } catch { /* nada que borrar */ }
          yield 0.5; this.say(e.won ? this.m.talk.won : this.m.talk.lost); yield () => !this.lines.length;
          const s = b.s;
          this.c.finish(e.won, e.won ? `Habéis salido en ${s.turn} turnos, con ${s.shots} disparos y ${s.kills} zombis menos. ${s.note ? 'Llevas la nota de Sam.' : 'La nota de Sam sigue en su casa.'}` : `Hasta aquí, en el turno ${s.turn}. El ruido los trae; también se los puede llevar.`);
          return;
        }
      }
    }
    if (moving.length) yield still;
    this.sync();
  }
  /** Al acabar de enseñar, los muñecos quedan exactamente donde dicen las reglas. */
  private sync() { for (const f of this.b.s.foes) { const d = this.foes.get(f.id); if (d) d.mode = f.mode; } this.dirty = true; }
  private inSight(t: Tile) { return this.b.squad.some(u => { const p = this.units.get(u.id)!.p; return this.b.sees({ x: Math.floor(p.x), z: Math.floor(p.z) }, t, 18); }); }

  private waveAge = 1; private waveR = 0;
  private wave(x: number, z: number, r: number) { this.waveAge = 0; this.waveR = r; this.ring.position.set(x, 0.12, z); }
  private tell(text: string, time = 1.6) { put(ui.news, text); ui.news.classList.add('on'); this.newsFor = time; }
  private say(lines: Line[]) { this.lines = [...lines]; this.drawTalk(); }
  private next() { this.lines.shift(); this.drawTalk(); this.dirty = true; if (!this.lines.length && this.b.s.turn === 1 && !this.show) this.tell('Clic en una casilla para mover a Matt', 4); }
  private drawTalk() { const l = this.lines[0]; ui.talk.hidden = !l; if (l) { put(ui.who, l.who); put(ui.line, l.text); } }

  // ---- dibujar
  private fill(k: keyof Story['tiles'], list: Tile[]) {
    const m = this.tiles[k]; m.count = Math.min(1600, list.length);
    for (let i = 0; i < m.count; i++) m.setMatrixAt(i, this.mat4.makeTranslation(list[i].x + 0.5, k === 'path' ? 0.09 : 0.07, list[i].z + 0.5));
    m.instanceMatrix.needsUpdate = true;
  }
  private shownAlert = -1;
  private drawBoard() {
    this.dirty = false;
    const b = this.b, on = this.idle, u = b.unit(this.sel), i = on && this.mouse.on ? this.intent() : null;
    const tiles = on && u.ap && !this.throwing ? b.reach(u, this.quiet).tiles() : [], foes = this.unaware(), risky = tiles.filter(t => b.watched(t, foes));
    const bad = new Set(risky.map(t => `${t.x},${t.z}`));
    this.fill('near', tiles.filter(t => t.ap === 1 && !bad.has(`${t.x},${t.z}`))); this.fill('far', tiles.filter(t => t.ap > 1 && !bad.has(`${t.x},${t.z}`))); this.fill('seen', risky);
    this.fill('path', i?.path?.slice(1) ?? []);
    if (this.waveAge >= 1) { this.ring.visible = !!i?.noise?.r; if (i?.noise?.r) { this.ring.position.set(i.noise.at.x + 0.5, 0.12, i.noise.at.z + 0.5); this.ring.scale.setScalar(i.noise.r); this.ring.material.opacity = 0.7; } }
    ui.tip.hidden = !i || (!i.text.length && !i.bad);
    if (i) { ui.tip.replaceChildren(...i.text.map((t, n) => { const p = document.createElement(n ? 'span' : 'strong'); p.textContent = t; if (t === 'Aquí te verían') p.className = 'low'; return p; }), ...(i.bad ? [Object.assign(document.createElement('span'), { className: 'low', textContent: i.bad })] : [])); }
    const s = b.s;
    put(ui.goal, b.s.units.every(k => k.joined) ? this.m.goal2 : this.m.goal); put(ui.extra, s.note ? 'Nota de Sam encontrada' : this.m.extra); put(ui.turn, `Turno ${s.turn}`);
    const now = `${s.alert},${i?.extra ?? 0},${s.horde}`;
    if (now !== String(this.shownAlert)) {
      this.shownAlert = now as unknown as number;
      put(ui.alert, s.horde ? `Horda en ${s.horde === 1 ? '1 turno' : `${s.horde} turnos`}` : `Alerta ${s.alert} %`);
      ui.bar.style.setProperty('--now', String(s.horde ? 1 : s.alert / ALERT_MAX)); ui.bar.style.setProperty('--next', String(s.horde ? 1 : Math.min(1, (s.alert + (i?.extra ?? 0)) / ALERT_MAX)));
    }
    ui.squad.replaceChildren(...b.squad.map(k => this.card(k)));
    ui.acts.replaceChildren(...this.acts().map(a => {
      const el = document.createElement('button'), kbd = document.createElement('kbd'); kbd.textContent = a.key;
      el.type = 'button'; el.append(kbd, a.name); el.setAttribute('aria-pressed', String(a.on)); el.setAttribute('aria-disabled', String(!!a.why || !on));
      // El botón gris dice por qué: al pasar por encima y al pulsarlo.
      if (a.why) el.title = a.why;
      el.onclick = () => { if (!this.idle) return; if (a.why) { this.tell(a.why); this.c.sound.no(); } else a.go(); };
      return el;
    }));
    ui.end.disabled = !on; put(ui.end.querySelector('span')!, on || this.lines.length ? 'Terminar turno' : 'Un momento');
    ui.end.classList.toggle('ready', on && b.squad.every(k => k.ap < 1 || k.down > 0));
  }
  private card(u: Unit) {
    const el = document.createElement('button'), name = document.createElement('strong'), info = document.createElement('span'), ap = document.createElement('i'), d = this.units.get(u.id)!;
    el.type = 'button'; name.textContent = u.name; info.textContent = u.down ? `en el suelo, ${u.down} turnos` : `${Math.max(0, d.hp)}/${u.max} vida · ${u.mag}+${u.reserve} balas`;
    if (d.hp <= 3) info.className = 'low';
    ap.textContent = '●'.repeat(u.ap) + '○'.repeat(AP - u.ap); ap.setAttribute('aria-label', times(u.ap)); el.append(name, ap, info);
    el.setAttribute('aria-pressed', String(u.id === this.sel)); el.onclick = () => { if (this.idle && !u.down) this.select(u.id); };
    return el;
  }
  private tag(id: string, text: string, x: number, y: number, z: number, cls = '', far = false) {
    this.v.set(x, y, z).project(this.c.camera);
    // Los objetivos no se pierden: si quedan fuera, se pegan al borde y dicen a cuánto están.
    const out = Math.max(Math.abs(this.v.x) / 0.9, this.v.y > 0 ? this.v.y / 0.72 : -this.v.y / 0.62);
    if (far && out > 1) { this.v.x /= out; this.v.y /= out; text += ` ${Math.round(Math.hypot(x - this.focus.x, z - this.focus.z))} m`; }
    if (Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05 || this.v.z > 1) return;
    let el = this.tags.get(id);
    if (!el) { el = document.createElement('span'); this.tags.set(id, el); ui.tags.append(el); }
    put(el, text); if (el.className !== cls) el.className = cls;
    el.style.transform = `translate(${(((this.v.x + 1) / 2) * innerWidth).toFixed(1)}px, ${(((1 - this.v.y) / 2) * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
    this.used.add(id);
  }
  private drawTags() {
    this.used.clear();
    const s = this.b.s;
    for (const [id, f] of this.foes) if (f.seen) this.tag(`z${id}`, `${f.hp}${f.mode === 'chase' ? ' !' : f.mode === 'drawn' ? ' ?' : ''}`, f.z.x, f.view.type === 'brute' ? 2.7 : 2.05, f.z.z, f.mode === 'chase' ? 'low' : '');
    const note = s.loot.find(l => l.kind === 'note' && !l.taken);
    if (this.idle) {
      const u = this.b.unit(this.sel), close = (t: Tile) => Math.hypot(t.x - u.x, t.z - u.z) < 9;
      for (const l of s.loot) if (!l.taken && l !== note && close(l)) this.tag(l.id, 'Registrar', l.x + 0.5, 1.5, l.z + 0.5, 'thing');
      for (const c of s.alarms) if (!c.used && close(c)) this.tag(c.id, 'Alarma', c.x + 0.5, 1.9, c.z + 0.5, 'thing');
      for (const d of s.doors) if (d.hp > 0 && !d.open && close(d.tiles[0])) this.tag(d.id, `Puerta ${d.hp}`, this.doors.get(d.id)!.position.x + 1.18, 2.5, this.doors.get(d.id)!.position.z, 'thing');
    }
    const lost = s.units.find(u => !u.joined && !u.dead);
    if (lost) this.tag('lost', lost.name, lost.x + 0.5, 3.2, lost.z + 0.5, 'thing', true);
    if (note && lost) this.tag(note.id, 'Casa de Sam', note.x + 0.5, 1.5, note.z + 0.5, 'thing', true);
    if (!lost) this.tag('exit', 'Salida', (this.m.exit.x0 + this.m.exit.x1 + 1) / 2, 0.3, (this.m.exit.z0 + this.m.exit.z1 + 1) / 2, 'thing', true);
    for (const [id, el] of this.tags) if (!this.used.has(id)) { el.remove(); this.tags.delete(id); }
  }

  private walk(d: Doll, o: { x: number; z: number }, face: (a: number) => void): number {
    const p = d.path[0]; if (!p) return 0;
    const dx = p.x - o.x, dz = p.z - o.z, l = Math.hypot(dx, dz), step = d.speed * TICK;
    if (l <= step) { o.x = p.x; o.z = p.z; d.path.shift(); } else { o.x += (dx / l) * step; o.z += (dz / l) * step; }
    if (l > 0.01) face(Math.atan2(dz, dx));
    return d.speed;
  }
  private tick() {
    for (const [id, d] of this.units) {
      const v = this.walk(d, d.p, a => { d.p.aim = a; });
      d.p.vx = Math.cos(d.p.aim) * v; d.p.vz = Math.sin(d.p.aim) * v;
      if (v) { d.stepped += v * TICK; if (d.stepped > 1.1) { d.stepped = 0; this.c.sound.step(d.p.x, d.p.z, v > 3 && id === this.sel); } }
      if (d.swing > 0 && (d.swing -= TICK) <= 0) d.p.slot = 0;
      d.view.tick();
    }
    for (const f of this.foes.values()) { this.walk(f, f.z, a => { f.z.face = a; }); f.view.tick(f.z, TICK); f.seen = this.inSight({ x: Math.floor(f.z.x), z: Math.floor(f.z.z) }); }
  }

  /** `paused`: se sigue viendo la escena, pero no avanza nada. */
  frame(dt: number, t: number, paused: boolean) {
    const { camera, world, torch, halo, fx, sound } = this.c;
    if (!paused) {
      // Mantener pulsado acelera lo que se está enseñando.
      const pace = this.show && (this.held || this.keys.has('Space')) ? 3 : 1;
      this.acc += dt * pace;
      while (this.acc >= TICK) {
        this.acc -= TICK; this.tick();
        if (this.show) {
          if (typeof this.wait === 'number' ? (this.wait -= TICK) <= 0 : this.wait()) {
            const n = this.show.next(); this.dirty = true;
            if (!this.live) return;
            if (n.done) this.show = null; else this.wait = n.value;
          }
        }
      }
      const k = (...c: string[]) => (c.some(v => this.keys.has(v)) ? 1 : 0), px = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), pz = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp');
      if (px || pz) {
        this.goTo = null; const s = Math.sin(this.yaw), c = Math.cos(this.yaw), v = this.dist * 0.8 * dt, a = this.m.area;
        this.focus.x = THREE.MathUtils.clamp(this.focus.x + (px * c + pz * s) * v, a.x0, a.x1); this.focus.z = THREE.MathUtils.clamp(this.focus.z + (pz * c - px * s) * v, a.z0, a.z1);
      }
    }
    if (this.goTo) { this.focus.lerp(this.goTo, 1 - Math.exp(-5 * dt)); if (this.focus.distanceTo(this.goTo) < 0.05) this.goTo = null; }
    this.yaw = THREE.MathUtils.damp(this.yaw, this.turnTo, 9, dt);
    camera.position.set(this.focus.x + Math.sin(this.yaw) * Math.cos(ANG) * this.dist, Math.sin(ANG) * this.dist, this.focus.z + Math.cos(this.yaw) * Math.cos(ANG) * this.dist);
    camera.lookAt(this.focus.x, 0.6, this.focus.z); camera.updateMatrixWorld();

    const alpha = this.acc / TICK, step = paused ? 0 : dt;
    for (const d of this.units.values()) d.view.draw(alpha, step);
    for (const f of this.foes.values()) { f.view.draw(alpha, step, this.focus); f.view.body.root.visible &&= f.seen; }
    for (let i = this.corpses.length - 1; i >= 0; i--) if (!this.corpses[i].draw(0, step, this.focus)) this.corpses.splice(i, 1);
    for (const d of this.b.s.doors) this.swing(d.id, 1 - Math.exp(-10 * dt));
    fx.update(step);
    const me = this.units.get(this.sel)!.p, c = Math.cos(me.aim), s = Math.sin(me.aim);
    torch.position.set(me.x + c * 0.6, 2.3, me.z + s * 0.6); torch.target.position.set(me.x + c * 6.5, 0, me.z + s * 6.5); halo.position.set(me.x, 3, me.z + 1.4);
    this.pick.position.set(me.x, 0.1, me.z); this.pick.visible = !this.b.unit(this.sel).down;
    // Se abre el tejado de toda casa con alguien a la vista dentro, pegado a ella o bajo el cursor.
    const eyes = [...this.units.values()].map(d => d.p as { x: number; z: number }).concat([...this.foes.values()].filter(f => f.seen).map(f => f.z), this.hover && this.mouse.on ? [mid(this.hover)] : []);
    world.update(dt, t, this.focus.x, this.focus.z, (h: House) => eyes.some(p => Math.abs(p.x - h.x) < h.w / 2 + 1.6 && Math.abs(p.z - h.z) < h.d / 2 + 1.6));
    sound.listen(this.focus.x, this.focus.z);
    if (this.waveAge < 1) { this.waveAge = Math.min(1, this.waveAge + step * 1.8); this.ring.visible = this.waveAge < 1; this.ring.scale.setScalar(Math.max(0.01, this.waveR * (1 - (1 - this.waveAge) ** 3))); this.ring.material.opacity = 1 - this.waveAge; if (this.waveAge >= 1) this.dirty = true; }
    if (paused) return;
    this.newsFor -= dt; if (this.newsFor <= 0) ui.news.classList.remove('on');
    if (this.idle && this.mouse.on) this.point();
    if (!this.mouse.on) ui.tip.hidden = true;
    if (this.dirty) this.drawBoard();
    ui.tip.style.transform = `translate(${Math.min(this.mouse.x + 22, innerWidth - 270)}px, ${Math.min(this.mouse.y + 18, innerHeight - 220)}px)`;
    this.drawTags();
  }
}
