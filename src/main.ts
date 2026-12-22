import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/700.css';
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BOX_SPOTS } from '../shared/map.ts';
import { BOX_COST, BOX_REACH, Sim, streakBonus, TICK, WEAPONS, type GameEvent, type Player } from '../shared/sim.ts';
import { BoxView } from './box.ts';
import { loadCast, type PlayerView, type ZombieView } from './characters.ts';
import { Controls } from './input.ts';
import { Fx } from './fx.ts';
import { Sound } from './audio.ts';
import { buildWorld } from './world.ts';
import { CRUCE } from '../shared/missions/cruce.ts';
import { savedRun, Story } from './tactics/story.ts';

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const canvas = $<HTMLCanvasElement>('game'), hud = $('hud'), aim = $<SVGElement>('aim'), menu = $('menu'), play = $<HTMLButtonElement>('play'), tale = $<HTMLButtonElement>('tale'), again = $<HTMLButtonElement>('again');
const [life, gunName, gunMag, gunRest] = [...hud.querySelectorAll<HTMLElement>('#life strong, #gun span, #gun strong, #gun em')];
const [points, waveNo] = [...hud.querySelectorAll<HTMLElement>('#score strong, #score em')];
const ask = $('ask'), where = $('where'), whereText = where.querySelector('span')!, whereArrow = where.querySelector('svg')!;
const ticks = [...aim.querySelectorAll<SVGPathElement>('#ticks path')], ring = $<SVGElement>('ring');
const power = $('power'), chain = $('chain'), note = $('note'), danger = $('danger'), lead = $('lead');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ME = 'yo';

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 1, 90);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.38, 0.5, 1));
composer.addPass(new OutputPass());
let ratio = Math.min(devicePixelRatio, 1.75);
function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(ratio); composer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize); resize();

const torch = new THREE.SpotLight(0xfff0d2, 46, 26, 0.52, 0.6, 0.5);
torch.castShadow = true; torch.shadow.mapSize.set(1024, 1024); torch.shadow.bias = -0.002; torch.shadow.camera.near = 0.6;
// Un poco de luz pegada al jugador: siempre se le tiene que encontrar de un vistazo.
const halo = new THREE.PointLight(0xcfe0ea, 6, 6, 1.6);
scene.add(torch, torch.target, halo);

const controls = new Controls(canvas), sound = new Sound(), fx = new Fx(scene);
const [world, cast] = await Promise.all([buildWorld(scene), loadCast()]).catch(e => {
  lead.textContent = 'No se ha podido cargar el juego. Revisa la conexión y recarga la página.';
  play.hidden = tale.hidden = true;
  throw e;
});

const gemGeo = new THREE.OctahedronGeometry(0.34);
const boxGeo = new THREE.BoxGeometry(0.34, 0.2, 0.24);
const pickupMat = Object.fromEntries(([['ammo', 0xffb454], ['medkit', 0xe8e2d0], ['fury', 0xff4a35], ['double', 0xffd75a], ['blast', 0xff8a3a], ['full', 0x8fd08a]] as const)
  .map(([k, c]) => [k, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: k === 'ammo' || k === 'medkit' ? 0.7 : 1.6, roughness: 0.6 })]));
const FOUND = { ammo: 'Munición', medkit: '+40 de vida', fury: 'Furia: cada golpe mata', double: 'Puntos dobles', blast: 'Zona limpia', full: 'Munición a tope' };
const boxView = await BoxView.load(scene, cast.guns);
const shells = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshStandardMaterial({ color: 0x3d4a30, emissive: 0xff7a30, emissiveIntensity: 0.8 }), 16);
shells.frustumCulled = false; scene.add(shells);
const mat = new THREE.Matrix4();

let sim!: Sim, me!: Player, view!: PlayerView;
const zombies = new Map<number, ZombieView>(), corpses: ZombieView[] = [], pickups = new Map<number, THREE.Mesh>();
let state: 'menu' | 'play' | 'pause' | 'over' = 'menu';
let shake = 0, freeze = 0, hitTimer = 0, noteTimer = 0, stepDist = 0, acc = 0, seconds = 0;
const focus = new THREE.Vector3(), v = new THREE.Vector3();

const story = new Story({ scene, camera, canvas, world, cast, fx, sound, torch, halo, finish(won, text) { end = { won, text }; setState('over'); } });
/** Qué se está jugando; el menú de inicio tiene de fondo la calle del modo zombis. */
let mode: 'zombies' | 'story' = 'zombies', end = { won: false, text: '' };
const LEAD = lead.textContent!;

function clearGame() {
  view?.dispose();
  for (const z of [...zombies.values(), ...corpses]) z.body.dispose();
  zombies.clear(); corpses.length = 0;
  for (const m of pickups.values()) m.removeFromParent();
  pickups.clear();
}
function newGame() {
  clearGame();
  sim = new Sim(Math.random() * 2 ** 32);
  me = sim.addPlayer(ME, 1, 0);
  controls.filled = me.guns.map(Boolean);
  view = cast.player(me, scene);
  controls.slot = 0; controls.clear();
  seconds = acc = freeze = shake = 0;
  focus.set(me.x, 0, me.z);
}

function say(text: string, time = 1.6) { note.textContent = text; note.classList.add('on'); noteTimer = time; }
function setState(s: typeof state) {
  state = s;
  const on = s === 'play';
  const tactic = mode === 'story';
  menu.hidden = on; hud.hidden = !on || tactic; aim.toggleAttribute('hidden', !on || tactic); danger.hidden = tactic; shells.visible = !tactic;
  document.body.classList.toggle('playing', on && !tactic);
  if (tactic) story.hide(!on);
  $('keys').hidden = tactic && s !== 'menu'; $('storykeys').hidden = !tactic || s === 'menu';
  tale.textContent = s === 'menu' ? (savedRun(CRUCE) ? 'Seguir la historia' : 'Historia') : 'Salir al menú';
  tale.classList.toggle('main', s === 'menu'); play.classList.toggle('main', s !== 'menu');
  again.hidden = !(tactic && s === 'pause');
  if (on) { sound.start(); controls.clear(); (document.activeElement as HTMLElement | null)?.blur(); return; }
  if (s === 'pause') { sound.pause(); lead.textContent = 'En pausa.'; play.textContent = 'Seguir'; }
  if (s === 'menu') { lead.textContent = LEAD; play.textContent = 'Zombis'; }
  if (s === 'over' && tactic) { lead.textContent = end.text; play.textContent = 'Repetir la misión'; }
  else if (s === 'over') {
    const m = Math.floor(seconds / 60), r = Math.floor(seconds % 60);
    lead.textContent = `Has aguantado ${m ? `${m} min y ` : ''}${r} s y has tumbado a ${me.kills}.${sim.wave ? ` Llegaste a la oleada ${sim.wave}.` : ''}`;
    play.textContent = 'Volver a salir';
  }
  (s === 'menu' ? tale : play).focus();
}
function startStory(resume: boolean) { clearGame(); boxView.hide(); mode = 'story'; setState('play'); story.begin(CRUCE, resume); }
play.addEventListener('click', () => {
  if (state === 'over' && mode === 'story') { startStory(false); return; }
  if (state !== 'pause') newGame();
  setState('play');
});
tale.addEventListener('click', () => {
  if (state === 'menu') { startStory(true); return; }
  story.leave(); mode = 'zombies'; newGame(); setState('menu');
});
again.addEventListener('click', () => startStory(false));
addEventListener('keydown', e => { if (e.code === 'Escape' && state === 'play') setState('pause'); });
addEventListener('blur', () => { if (state === 'play' && mode === 'zombies') setState('pause'); });

function mark(kind: 'hit' | 'crit') { aim.classList.remove('hit', 'crit'); aim.classList.add(kind); hitTimer = kind === 'crit' ? 0.2 : 0.1; }

function onEvent(e: GameEvent) {
  switch (e.t) {
    case 'shot': {
      const w = WEAPONS[e.weapon], big = Math.min(1, w.kick * 5 + (w.boom ? 0.3 : 0)), shell = w.pellets > 1;
      view.kick(0.07 + big * 0.14);
      if (w.chain) { shake = Math.max(shake, 0.3); break; }
      if (w.boom) { sound.thump(e.x, e.z); shake = Math.max(shake, 0.3); break; }
      fx.muzzle(view.muzzle, 0.6 + big * 0.6);
      const ahead = Math.hypot(view.muzzle.x - e.x, view.muzzle.z - e.z);
      for (const r of e.rays) {
        fx.tracer(view.muzzle, r.ang, r.dist - ahead);
        if (r.hit === 'wall') {
          const x = e.x + Math.cos(r.ang) * r.dist, z = e.z + Math.sin(r.ang) * r.dist;
          fx.impact(x, view.muzzle.y, z, r.ang);
          if (Math.random() < 1 / e.rays.length + 0.15) sound.wall(x, z);
        }
      }
      fx.casing(view.muzzle.x - Math.cos(me.aim) * 0.35, view.muzzle.y, view.muzzle.z - Math.sin(me.aim) * 0.35, me.aim, shell);
      sound.shot(e.x, e.z, big, e.weapon === 'shotgun'); shake = Math.max(shake, 0.14 + big * 0.4);
      break;
    }
    case 'arc': fx.arc(view.muzzle, e.points); sound.zap(me.x, me.z); break;
    case 'boom': fx.boom(e.x, e.z, e.r); sound.boom(e.x, e.z); shake = Math.max(shake, 0.95 - Math.hypot(e.x - me.x, e.z - me.z) * 0.025); break;
    case 'box':
      if (e.what === 'open') sound.box(e.x, e.z);
      else if (e.what === 'offer') sound.offer(e.x, e.z);
      else if (e.what === 'poor') sound.no();
      else if (e.what === 'take') { controls.filled = me.guns.map(Boolean); controls.slot = me.slot; sound.reloaded(me.x, me.z); say(WEAPONS[me.guns[me.slot]!].name, 1.4); }
      else if (e.what === 'moved') say('La caja se ha ido a otra parte', 2.6);
      if (sim.box.state === 'gone') sound.boxGone(e.x, e.z);
      break;
    case 'swing': view.slash(); sound.swing(e.x, e.z, e.hit); if (e.hit) { shake = Math.max(shake, 0.3); freeze = 0.05; } break;
    case 'hurt':
      zombies.get(e.id)?.hurt();
      fx.blood(e.x, 1.2, e.z, e.ang, e.crit ? 16 : 6); sound.flesh(e.x, e.z, e.crit); mark(e.crit ? 'crit' : 'hit');
      break;
    case 'die': {
      const z = zombies.get(e.id);
      if (z) { z.die(e.ang); corpses.push(z); zombies.delete(e.id); }
      fx.blot(e.x + Math.cos(e.ang) * 0.9, e.z + Math.sin(e.ang) * 0.9, 1.7);
      if (e.type === 'brute') { freeze = 0.08; shake = 0.6; } else freeze = Math.max(freeze, 0.025);
      break;
    }
    case 'bite': sound.bite(e.x, e.z); fx.blood(e.x, 1.2, e.z, Math.random() * 6, 7); shake = 0.7; hurtFlash = 1; break;
    case 'dead': view.die(); setTimeout(() => { if (state === 'play') setState('over'); }, 1300); break;
    case 'reload': sound.reload(me.x, me.z, !!WEAPONS[e.weapon].single); break;
    case 'reloaded': sound.reloaded(me.x, me.z); break;
    case 'empty': sound.empty(me.x, me.z); if (me.reserve[me.slot] <= 0) say('Sin munición'); break;
    case 'swap': sound.pickup(); break;
    case 'pickup': sound.pickup(); say(FOUND[e.kind], e.kind === 'ammo' || e.kind === 'medkit' ? 1 : 2); break;
    case 'dash': sound.swing(me.x, me.z, false); break;
    case 'growl': sound.growl(e.x, e.z, e.type === 'brute' ? 0.6 : e.type === 'runner' ? 1.5 : 1); break;
    case 'wave': say(`Oleada ${e.n}`, 2.4); sound.wave(); break;
  }
}
let hurtFlash = 0;

function tick() {
  sim.step(new Map([[ME, controls.read(me.x, me.z)]]));
  seconds += me.hp > 0 ? TICK : 0;
  view.tick();
  for (const z of sim.zombies) {
    let zv = zombies.get(z.id);
    if (!zv) zombies.set(z.id, (zv = cast.zombie(z, scene)));
    zv.tick(z, TICK);
  }
  for (const e of sim.events) onEvent(e);
  const ids = new Set(sim.pickups.map(p => p.id));
  for (const p of sim.pickups) if (!pickups.has(p.id)) {
    const m = new THREE.Mesh(p.kind === 'ammo' || p.kind === 'medkit' ? boxGeo : gemGeo, pickupMat[p.kind]);
    m.position.set(p.x, 0.3, p.z); scene.add(m); pickups.set(p.id, m);
  }
  for (const p of sim.pickups) pickups.get(p.id)!.visible = p.life > 5 || p.life % 0.4 > 0.15; // parpadea antes de irse
  for (const [id, m] of pickups) if (!ids.has(id)) { m.removeFromParent(); pickups.delete(id); }
  const s = Math.hypot(me.vx, me.vz);
  stepDist += s * TICK;
  if (stepDist > (me.running ? 1.7 : 1.15)) { stepDist = 0; sound.step(me.x, me.z, me.running); }
}

/** Qué se puede hacer con la caja si la tienes delante, y hacia dónde está si no la ves. */
function drawBox() {
  const b = sim.box, s = BOX_SPOTS[b.spot], d = Math.hypot(s.x - me.x, s.z - me.z);
  let text = '';
  if (d < BOX_REACH && me.hp > 0) {
    if (b.state === 'idle') text = me.points < BOX_COST ? `La caja cuesta ${BOX_COST}: te faltan ${BOX_COST - me.points}` : `E · Abrir la caja por ${BOX_COST}`;
    else if (b.state === 'offer') {
      const swap = me.guns.includes(null) ? '' : ` y soltar ${WEAPONS[me.guns[me.slot < 2 ? me.slot : 0]!].name}`;
      text = `E · Coger ${WEAPONS[b.weapon!].name}${swap}`;
    }
  }
  put(ask, text);
  v.set(s.x, 0.8, s.z).project(camera);
  const behind = v.z > 1 ? -1 : 1, x = v.x * behind, y = v.y * behind, out = Math.max(Math.abs(x) / 0.9, y > 0 ? y / 0.8 : -y / 0.5);
  where.hidden = b.state === 'gone' || (out < 1 && behind > 0);
  if (where.hidden) return;
  const px = ((x / out + 1) / 2) * innerWidth, py = ((1 - y / out) / 2) * innerHeight;
  where.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`;
  whereArrow.style.transform = `rotate(${Math.atan2(-y * innerHeight, x * innerWidth)}rad)`;
  put(whereText, `Caja ${Math.round(d)} m`);
}

/** Escribe en la página solo si algo ha cambiado. */
const put = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
function drawHud(dt: number) {
  const w = WEAPONS[me.guns[me.slot]!];
  put(points, String(me.points)); put(waveNo, sim.wave ? `Oleada ${sim.wave}` : '');
  drawBox();
  put(power, [sim.power.fury > 0 ? `Furia ${Math.ceil(sim.power.fury)}` : '', sim.power.double > 0 ? `Puntos dobles ${Math.ceil(sim.power.double)}` : ''].filter(Boolean).join('  ·  '));
  put(chain, me.streak > 1 ? `${me.streak} seguidos${streakBonus(me.streak) > 1 ? ` · puntos ×${streakBonus(me.streak)}` : ''}` : '');
  put(life, String(Math.ceil(me.hp))); life.classList.toggle('low', me.hp <= 30);
  put(gunName, w.name); put(gunMag, w.mag ? String(me.mag[me.slot]) : ''); put(gunRest, w.mag ? `/ ${me.reserve[me.slot]}` : '');
  gunMag.classList.toggle('low', me.mag[me.slot] <= w.mag / 4);
  hurtFlash = Math.max(0, hurtFlash - dt * 2.5);
  danger.style.opacity = String(Math.max(hurtFlash * 0.8, me.hp < 35 ? (1 - me.hp / 35) * 0.75 : 0));
  noteTimer -= dt; if (noteTimer <= 0) note.classList.remove('on');
  hitTimer -= dt; if (hitTimer <= 0) aim.classList.remove('hit', 'crit');

  aim.style.transform = `translate(${controls.mouse.x}px, ${controls.mouse.y}px)`;
  // La separación es la dispersión real, medida en píxeles a la distancia del cursor.
  const dist = Math.hypot(controls.point.x - me.x, controls.point.z - me.z);
  const pxPerMeter = innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360) * CAM_DIST);
  const gap = w.mag ? THREE.MathUtils.clamp(Math.tan(me.spread) * dist * pxPerMeter, 5, 90) : 9;
  ticks.forEach((t, i) => t.setAttribute('transform', `rotate(${i * 90}) translate(0 ${-gap})`));
  const total = w.reload || 1, done = me.reloading > 0 ? 1 - me.reloading / total : 0;
  ring.style.strokeDasharray = `${done} 1`; ring.style.opacity = done ? '1' : '0';
}

const CAM_DIST = 18, CAM_ANG = (55 * Math.PI) / 180;
const timer = new THREE.Timer(); timer.connect(document);
let slow = 0;
function frame() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1), t = timer.getElapsed();
  if (mode === 'story') { story.frame(dt, t, state !== 'play'); composer.render(); keepUp(dt); return; }
  if (state === 'play') {
    camera.updateMatrixWorld(); controls.aimFrom(camera);
    if (freeze > 0) freeze -= dt; else acc += dt;
    while (acc >= TICK) { tick(); acc -= TICK; }
  }
  const alpha = acc / TICK, live = state === 'play' || state === 'over' || state === 'menu', adt = live && freeze <= 0 ? dt : 0;
  view.draw(alpha, adt);
  for (const z of zombies.values()) z.draw(alpha, adt, focus);
  for (let i = corpses.length - 1; i >= 0; i--) if (!corpses[i].draw(alpha, adt, focus) || corpses.length - i > 45) { if (corpses[i].dead <= 17) corpses[i].body.dispose(); corpses.splice(i, 1); }
  for (const m of pickups.values()) { m.rotation.y = t * 1.6; m.position.y = 0.32 + Math.sin(t * 3) * 0.05; }
  fx.update(adt);
  boxView.draw(sim.box, t, dt);
  shells.count = Math.min(16, sim.grenades.length);
  for (let i = 0; i < shells.count; i++) { const g = sim.grenades[i]; shells.setMatrixAt(i, mat.makeTranslation(g.x + g.vx * TICK * alpha, 1.15, g.z + g.vz * TICK * alpha)); }
  shells.instanceMatrix.needsUpdate = true;

  const p = view.pos, c = Math.cos(me.aim), s = Math.sin(me.aim);
  torch.position.set(p.x + c * 0.6, 2.3, p.z + s * 0.6);
  torch.target.position.set(p.x + c * 6.5, 0, p.z + s * 6.5);
  halo.position.set(p.x, 3, p.z + 1.4);
  world.update(dt, t, p.x, p.z);

  // La cámara se adelanta hacia donde apuntas, y más si apuntas con clic derecho.
  const look = state === 'play' ? (me.ads ? (WEAPONS[me.guns[me.slot]!].range > 40 ? 0.55 : 0.36) : 0.2) : 0;
  v.set(p.x + THREE.MathUtils.clamp(controls.point.x - p.x, -16, 16) * look, 0, p.z + THREE.MathUtils.clamp(controls.point.z - p.z, -12, 12) * look);
  focus.lerp(v, 1 - Math.exp(-6 * dt));
  shake = Math.max(0, shake - dt * 2.6);
  const k = calm.matches ? 0 : shake * shake * 0.5;
  camera.position.set(focus.x + Math.sin(t * 71) * k, Math.sin(CAM_ANG) * CAM_DIST + Math.sin(t * 83) * k, focus.z + Math.cos(CAM_ANG) * CAM_DIST);
  camera.lookAt(focus.x + Math.sin(t * 71) * k, 0.6, focus.z);
  sound.listen(p.x, p.z);
  if (state === 'play') drawHud(dt);
  composer.render();
  keepUp(dt);
}
/** Si el equipo no llega, baja la resolución antes que los fotogramas. */
function keepUp(dt: number) {
  slow = dt > 1 / 42 ? slow + dt : Math.max(0, slow - dt * 2);
  if (slow > 1.5 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.82); slow = 0; resize(); }
}

newGame();
await renderer.compileAsync(scene, camera);
renderer.setAnimationLoop(frame);
if (matchMedia('(any-pointer: fine)').matches) { play.disabled = tale.disabled = false; setState('menu'); }
else { play.hidden = tale.hidden = true; lead.textContent = 'De momento se juega con teclado y ratón. Ábrelo en un ordenador.'; }

if (import.meta.env.DEV) Object.assign(window, { zl: { story, get mode() { return mode; }, get sim() { return sim; }, get me() { return me; }, get state() { return state; }, controls, world, renderer, scene, camera, zombies, get ratio() { return ratio; } } });
