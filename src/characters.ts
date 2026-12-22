import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { angleDiff, WEAPONS, ZOMBIES, type Player, type WeaponId, type Zombie, type ZType } from '../shared/sim.ts';

interface Kit { scene: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; height: number }

/** Los clips llegan como «CharacterArmature|Run»: nos quedamos con el último trozo. */
async function load(loader: GLTFLoader, name: string): Promise<Kit> {
  const g = await loader.loadAsync(`/modelos/${name}.glb`);
  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of g.animations) { const n = c.name.split('|').pop()!; if (!clips.has(n)) clips.set(n, c); }
  g.scene.updateMatrixWorld(true);
  const height = new THREE.Box3().setFromObject(g.scene, true).max.y;
  return { scene: g.scene, clips, height };
}

const Y = new THREE.Vector3(0, 1, 0);
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), grip = new THREE.Vector3(), v4 = new THREE.Vector3();
/** Gira un hueso para que `tip` quede en la dirección de `target` (en coordenadas del mundo). */
function pointBone(bone: THREE.Object3D, tip: THREE.Object3D, target: THREE.Vector3) {
  bone.getWorldPosition(v1); tip.getWorldPosition(v2).sub(v1).normalize();
  q2.setFromUnitVectors(v2, v3.subVectors(target, v1).normalize());
  bone.parent!.getWorldQuaternion(q1);
  bone.quaternion.premultiply(q1.clone().invert().multiply(q2).multiply(q1));
  bone.updateMatrixWorld(true);
}
const yaw = (ang: number) => Math.PI / 2 - ang;

class Body {
  readonly root = new THREE.Group();
  readonly model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current = '';
  readonly materials: THREE.MeshStandardMaterial[] = [];

  constructor(kit: Kit, height: number, tint: number) {
    this.model = SkeletonUtils.clone(kit.scene);
    this.model.scale.multiplyScalar(height / kit.height);
    this.root.add(this.model);
    this.model.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      if (/^(Knife|Eyelid)/.test(o.name)) { o.visible = false; return; }
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      const m = (o.material as THREE.MeshStandardMaterial).clone();
      m.color.multiply(new THREE.Color(tint)); m.roughness = 0.75; m.metalness = 0;
      o.material = m; this.materials.push(m);
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const [n, c] of kit.clips) this.actions.set(n, this.mixer.clipAction(c));
  }
  bone(name: string) { const b = this.model.getObjectByName(name); if (!b) throw new Error(`Falta el hueso ${name}`); return b; }
  play(name: string, speed = 1, fade = 0.14) {
    const a = this.actions.get(name)!;
    a.timeScale = speed;
    if (this.current === name) return;
    this.actions.get(this.current)?.fadeOut(fade);
    a.reset().fadeIn(this.current ? fade : 0).play();
    this.current = name;
  }
  /** Una sola vez, en `len` segundos, y se queda en la última postura. */
  once(name: string, len: number) {
    this.current = this.current === name ? '' : this.current;
    const a = this.actions.get(name)!;
    a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
    this.play(name, a.getClip().duration / len, 0.06);
  }
  update(dt: number) { this.mixer.update(dt); }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model); this.root.removeFromParent(); for (const m of this.materials) m.dispose(); }
}

const LOOKS: Record<ZType, { height: number; wide: number; tint: number; stride: number }> = {
  walker: { height: 1.78, wide: 1, tint: 0xc09a9c, stride: 1.25 },
  runner: { height: 1.66, wide: 0.88, tint: 0xe08a80, stride: 4.4 },
  brute: { height: 2.45, wide: 1.4, tint: 0x9c8084, stride: 1.5 },
};

export class ZombieView {
  body: Body;
  private x: number; private z: number; private px: number; private pz: number; private face: number;
  private flash = 0; private speed = 0; private attacking = false;
  dead = 0; private fall = { x: 0, z: 0 };
  readonly type: ZType;
  constructor(kit: Kit, s: Zombie, scene: THREE.Scene) {
    const l = LOOKS[s.type];
    this.type = s.type;
    this.body = new Body(kit, l.height, l.tint);
    this.body.root.scale.set(l.wide, 1, l.wide);
    this.x = this.px = s.x; this.z = this.pz = s.z; this.face = s.face;
    scene.add(this.body.root);
  }
  tick(s: Zombie, dt: number) {
    this.px = this.x; this.pz = this.z; this.x = s.x; this.z = s.z; this.face = s.face;
    this.speed += (Math.hypot(this.x - this.px, this.z - this.pz) / dt - this.speed) * 0.15;
    if (s.state === 'attack' && !this.attacking) this.body.once('Punch', ZOMBIES[s.type].windup * 1.7);
    this.attacking = s.state === 'attack' || (this.attacking && s.cooldown > 0.35);
    if (!this.attacking) {
      const stride = LOOKS[s.type].stride;
      if (this.speed < 0.15) this.body.play('Idle', 0.8);
      else if (s.type === 'runner' && this.speed > 2) this.body.play('Run_Arms', Math.min(1.4, this.speed / stride));
      else this.body.play('Walk', THREE.MathUtils.clamp(this.speed / stride, 0.4, 1.8));
    }
  }
  hurt() { this.flash = 1; }
  die(ang: number) {
    this.dead = 1e-6; this.px = this.x; this.pz = this.z;
    this.fall = { x: Math.cos(ang) * 0.9, z: Math.sin(ang) * 0.9 };
    this.body.once('Death', 0.62);
  }
  /** Devuelve false cuando el cuerpo ya se ha hundido y se puede retirar. */
  draw(alpha: number, dt: number, eye: THREE.Vector3): boolean {
    const r = this.body.root;
    r.visible = Math.abs(this.x - eye.x) < 19 && Math.abs(this.z - eye.z) < 15;
    if (this.dead) {
      if (this.dead < 1.2 && this.dead + dt >= 1.2) this.body.model.traverse(o => { o.castShadow = false; }); // ya en el suelo, su sombra no se nota y cuesta dos dibujados
      this.dead += dt;
      const k = 1 - Math.exp(-7 * this.dead);
      r.position.set(this.x + this.fall.x * k, -Math.max(0, this.dead - 14) * 0.25, this.z + this.fall.z * k);
      if (this.dead > 17) { this.body.dispose(); return false; }
    } else {
      r.position.set(this.px + (this.x - this.px) * alpha, 0, this.pz + (this.z - this.pz) * alpha);
      r.rotation.y += angleDiff(yaw(this.face), r.rotation.y) * (1 - Math.exp(-14 * dt));
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 9);
      for (const m of this.body.materials) m.emissive.setRGB(this.flash * 0.5, this.flash * 0.32, this.flash * 0.25);
    }
    if (r.visible && this.dead < 1.2) this.body.update(dt);
    return true;
  }
}

/** Modelo de cada arma. El origen está en la empuñadura y el cañón mira a +x. */
export const GUN_MODEL: Record<WeaponId, string> = {
  pistol: 'pistola', revolver: 'revolver', smg: 'subfusil', shotgun: 'escopeta', sawedoff: 'recortada', rifle: 'fusil',
  sniper: 'francotirador', lmg: 'ametralladora', launcher: 'lanzagranadas', coil: 'bobina', bat: 'bate',
};
export type Guns = Record<WeaponId, { model: THREE.Object3D; length: number }>;

export class PlayerView {
  private body: Body;
  private guns: Guns;
  private torso: THREE.Object3D; private hand: THREE.Object3D; private elbow: THREE.Object3D;
  private support: THREE.Object3D[];
  readonly pos = new THREE.Vector3();
  readonly muzzle = new THREE.Vector3();
  private prev = new THREE.Vector2(); private now = new THREE.Vector2();
  private legs = 0; private recoil = 0; private swing = 0; private p: Player;
  constructor(kit: Kit, guns: Guns, p: Player, scene: THREE.Scene, tint = 0xffffff) {
    this.p = p;
    this.body = new Body(kit, 1.8, tint);
    this.torso = this.body.bone('Torso'); this.hand = this.body.bone('Middle1L'); this.elbow = this.body.bone('LowerArmL');
    this.support = [this.body.bone('UpperArmR'), this.body.bone('LowerArmR'), this.body.bone('Middle1R')];
    this.guns = guns;
    this.prev.set(p.x, p.z); this.now.set(p.x, p.z); this.legs = p.aim;
    scene.add(this.body.root, ...Object.values(guns).map(g => g.model));
  }
  tick() { this.prev.copy(this.now); this.now.set(this.p.x, this.p.z); }
  kick(n: number) { this.recoil = n; }
  slash() { this.swing = 0.4; this.body.once('Slash', 0.42); }
  die() { this.body.once('Death', 0.8); }

  draw(alpha: number, dt: number) {
    const p = this.p, id = this.swing > 0 ? 'bat' : p.guns[p.slot]!, bat = id === 'bat', alive = p.hp > 0;
    const speed = Math.hypot(p.vx, p.vz);
    this.pos.set(this.prev.x + (this.now.x - this.prev.x) * alpha, 0, this.prev.y + (this.now.y - this.prev.y) * alpha);
    this.body.root.position.copy(this.pos);

    // Las piernas siguen al paso y el torso a la mira. Al ir hacia atrás, el paso se invierte.
    let legs = p.aim, back = 1;
    if (speed > 0.4) {
      legs = Math.atan2(p.vz, p.vx);
      if (Math.abs(angleDiff(legs, p.aim)) > 1.75) { legs += Math.PI; back = -1; }
    }
    if (alive) this.legs += angleDiff(legs, this.legs) * (1 - Math.exp(-13 * dt));
    this.body.root.rotation.y = yaw(this.legs);
    this.body.root.scale.y += ((p.dash > 0 ? 0.72 : 1) - this.body.root.scale.y) * (1 - Math.exp(-25 * dt)); // se agacha al esquivar

    this.swing = Math.max(0, this.swing - dt);
    if (alive && !this.swing) {
      if (speed < 0.4) this.body.play(bat ? 'Idle' : 'Idle_Gun');
      else if (speed < 3) this.body.play(bat ? 'Walk' : 'Walk_Gun', back * speed / 1.9);
      else this.body.play(bat ? 'Run' : 'Run_Gun', back * speed / 4.6);
    }
    this.body.update(dt);
    this.recoil *= Math.exp(-16 * dt);
    if (alive) {
      this.body.root.updateMatrixWorld(true);
      const twist = THREE.MathUtils.clamp(angleDiff(p.aim, this.legs), -1.9, 1.9);
      this.torso.parent!.getWorldQuaternion(q1);
      q2.setFromAxisAngle(Y, -twist);
      this.torso.quaternion.premultiply(q1.clone().invert().multiply(q2).multiply(q1));
    }
    this.body.root.updateMatrixWorld(true);
    this.hand.getWorldPosition(v1);
    for (const [w, { model }] of Object.entries(this.guns)) model.visible = w === id && alive;
    const { model: g, length: len } = this.guns[id], long = len > 0.4;
    if (bat) {
      this.elbow.getWorldPosition(v2);
      v2.subVectors(v1, v2).normalize(); v2.y += this.swing ? 0.1 : 0.9; v2.normalize();
      g.position.copy(v1); g.quaternion.setFromUnitVectors(Y, v2);
    } else {
      const reload = p.reloading > 0 ? 0.55 : 0;
      g.position.set(v1.x - Math.cos(p.aim) * this.recoil, v1.y + 0.03, v1.z - Math.sin(p.aim) * this.recoil);
      g.rotation.set(0, -p.aim, this.recoil * 2.4 - reload, 'YXZ');
    }
    if (alive && !bat) {
      // La otra mano sujeta el arma por delante, o baja al cargador mientras recarga.
      const ahead = (long ? len * 0.45 : 0.02) - (p.reloading > 0 ? 0.12 + Math.sin(p.reloading * 9) * 0.08 : 0);
      grip.set(g.position.x + Math.cos(p.aim) * ahead, g.position.y - 0.03, g.position.z + Math.sin(p.aim) * ahead);
      const [upper, lower, tip] = this.support;
      pointBone(upper, lower, v4.copy(grip).setY(grip.y - 0.25));
      pointBone(lower, tip, grip);
    }
    this.muzzle.set(g.position.x + Math.cos(p.aim) * len, g.position.y + 0.04, g.position.z + Math.sin(p.aim) * len);
  }
  dispose() { this.body.dispose(); for (const g of Object.values(this.guns)) g.model.removeFromParent(); }
}

export type Cast = Awaited<ReturnType<typeof loadCast>>;
export async function loadCast() {
  const loader = new GLTFLoader(), guns = {} as Guns;
  const [survivor, zombie] = await Promise.all([
    load(loader, 'superviviente'), load(loader, 'zombi'),
    ...Object.entries(GUN_MODEL).map(async ([id, name]) => {
      const model = (await loader.loadAsync(`/modelos/${name}.glb`)).scene;
      const real = new THREE.Box3().setFromObject(model).max.x;
      // Desde arriba, un arma a tamaño real casi no se ve; las cortas, menos.
      model.scale.setScalar(id === 'bat' ? 1.15 : real < 0.3 ? 1.5 : 1.25);
      guns[id as WeaponId] = { model, length: real * model.scale.x };
    }),
  ]) as [Kit, Kit];
  for (const id of Object.keys(WEAPONS)) if (!guns[id as WeaponId]) throw new Error(`Falta el modelo de ${id}`);
  return {
    guns,
    player: (p: Player, scene: THREE.Scene) => new PlayerView(survivor, guns, p, scene),
    /** Alguien del modo historia: lleva sus propias copias de las armas. */
    survivor: (p: Player, scene: THREE.Scene, ids: WeaponId[], tint: number) =>
      new PlayerView(survivor, Object.fromEntries(ids.map(id => [id, { ...guns[id], model: guns[id].model.clone() }])) as Guns, p, scene, tint),
    zombie: (z: Zombie, scene: THREE.Scene) => new ZombieView(zombie, z, scene),
  };
}
