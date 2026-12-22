import * as THREE from 'three';

let smokeMap: THREE.CanvasTexture | null = null;
function smokeTexture() {
  if (smokeMap) return smokeMap;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 9; i++) {
    const x = 32 + Math.cos(i * 2.4) * 11, y = 32 + Math.sin(i * 2.4) * 11, f = g.createRadialGradient(x, y, 0, x, y, 19);
    f.addColorStop(0, '#ffffff55'); f.addColorStop(1, '#ffffff00'); g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  }
  return (smokeMap = new THREE.CanvasTexture(c));
}

interface Spec { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; color: number; bounce?: number; long?: number }

/** Trocitos que saltan y caen: casquillos, sangre y chispas. Todos en un solo dibujado. */
class Bits {
  private mesh: THREE.InstancedMesh;
  private live: (Spec & { rot: number; age: number } | null)[];
  private next = 0;
  private o = new THREE.Object3D();
  private c = new THREE.Color();
  constructor(scene: THREE.Scene, n: number, material: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, n);
    this.mesh.frustumCulled = false;
    this.live = Array(n).fill(null);
    this.o.scale.setScalar(0); this.o.updateMatrix();
    for (let i = 0; i < n; i++) { this.mesh.setMatrixAt(i, this.o.matrix); this.mesh.setColorAt(i, this.c); }
    scene.add(this.mesh);
  }
  add(s: Spec) {
    this.live[this.next] = { ...s, rot: Math.random() * 6, age: 0 };
    this.mesh.setColorAt(this.next, this.c.setHex(s.color));
    this.mesh.instanceColor!.needsUpdate = true;
    this.next = (this.next + 1) % this.live.length;
  }
  update(dt: number) {
    for (let i = 0; i < this.live.length; i++) {
      const p = this.live[i];
      if (!p) continue;
      p.age += dt;
      p.vy -= 14 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.03) {
        p.y = 0.03; p.vy = Math.abs(p.vy) * (p.bounce ?? 0);
        const f = p.bounce ? 0.55 : 0; p.vx *= f; p.vz *= f;
        if (p.vy < 0.6) p.vy = 0;
      } else p.rot += dt * 16;
      const k = p.size * Math.min(1, (p.life - p.age) * 5);
      this.o.position.set(p.x, p.y, p.z);
      this.o.rotation.set(p.rot, p.rot * 0.7, 0);
      this.o.scale.set(k * (p.long ?? 1), k, k);
      if (p.age >= p.life) { this.live[i] = null; this.o.scale.setScalar(0); }
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function blotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * 6.28, d = Math.random() ** 1.6 * 52, r = 3 + (1 - d / 54) * 17 * Math.random();
    g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, 0, 7); g.fill();
  }
  return new THREE.CanvasTexture(c);
}

function flashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, '#fff'); f.addColorStop(0.25, '#ffd890'); f.addColorStop(1, '#ff8a2000');
  g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const HOT = new THREE.Color(3, 2.2, 1.2), COLD = new THREE.Color(1.2, 3, 4);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Fx {
  private solid: Bits;
  private sparks: Bits;
  private blots: THREE.InstancedMesh;
  private nextBlot = 0;
  private o = new THREE.Object3D();
  private tracers: { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number }[];
  private nextTracer = 0;
  private flash: THREE.Sprite;
  private light: THREE.PointLight;
  private flashAge = 1;
  private power = 1;
  private smoke: { m: THREE.Sprite; age: number; size: number }[];
  private nextSmoke = 0;

  constructor(scene: THREE.Scene) {
    this.solid = new Bits(scene, 420, new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.2 }));
    this.sparks = new Bits(scene, 120, new THREE.MeshBasicMaterial());
    this.blots = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x4a0906, map: blotTexture(), transparent: true, opacity: 0.85, depthWrite: false, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }), 260);
    this.blots.frustumCulled = false; this.blots.receiveShadow = true;
    this.o.scale.setScalar(0); this.o.updateMatrix();
    for (let i = 0; i < 260; i++) this.blots.setMatrixAt(i, this.o.matrix);
    const g = new THREE.BoxGeometry(1, 0.025, 0.025).translate(0.5, 0, 0);
    this.tracers = Array.from({ length: 72 }, () => {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 1.2), transparent: true, depthWrite: false }));
      m.visible = false; scene.add(m);
      return { m, age: 1 };
    });
    this.smoke = Array.from({ length: 24 }, () => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTexture(), color: 0xb5aa98, transparent: true, depthWrite: false }));
      m.visible = false; scene.add(m);
      return { m, age: 9, size: 1 };
    });
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture(), color: new THREE.Color(4, 3, 2), blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flash.visible = false;
    this.light = new THREE.PointLight(0xffb060, 0, 13, 1.6);
    scene.add(this.blots, this.flash, this.light);
  }

  muzzle(p: THREE.Vector3, size: number) {
    this.flash.position.copy(p); this.flash.scale.setScalar(size); this.flash.material.rotation = Math.random() * 6;
    this.light.position.copy(p); this.light.position.y += 0.3;
    this.flash.visible = true; this.flashAge = 0; this.power = 1;
  }
  tracer(from: { x: number; y: number; z: number }, ang: number, dist: number, color = HOT, thick = 1) {
    const t = this.tracers[this.nextTracer++ % this.tracers.length];
    t.m.position.set(from.x, from.y, from.z); t.m.rotation.y = -ang; t.m.scale.set(Math.max(0.1, dist), thick, thick); t.m.material.color.copy(color);
    t.m.visible = true; t.age = 0;
  }
  /** Rayo quebrado que pasa por todos los puntos. */
  arc(from: THREE.Vector3, points: [number, number][]) {
    let x = from.x, z = from.z;
    for (const [tx, tz] of points.slice(1)) {
      const sx = x, sz = z;
      for (let k = 1; k <= 4; k++) {
        const j = k < 4 ? 0.35 : 0, nx = sx + ((tx - sx) * k) / 4 + rnd(-j, j), nz = sz + ((tz - sz) * k) / 4 + rnd(-j, j);
        this.tracer({ x, y: from.y, z }, Math.atan2(nz - z, nx - x), Math.hypot(nx - x, nz - z), COLD, 2.2);
        x = nx; z = nz;
      }
      for (let i = 0; i < 6; i++) this.sparks.add({ x, y: 1.2, z, vx: rnd(-3, 3), vy: rnd(0, 4), vz: rnd(-3, 3), life: rnd(0.15, 0.4), size: 0.04, color: 0x8fe9ff, bounce: 0.4 });
    }
  }
  boom(x: number, z: number, r: number) {
    this.flash.position.set(x, 0.8, z); this.flash.scale.setScalar(r * 1.35); this.light.position.set(x, 2, z);
    this.flash.visible = true; this.flashAge = -0.05; this.power = 1.9;
    for (let i = 0; i < 34; i++) { const a = rnd(0, 6.28), v = rnd(3, 13); this.sparks.add({ x, y: 0.5, z, vx: Math.cos(a) * v, vy: rnd(2, 9), vz: Math.sin(a) * v, life: rnd(0.25, 0.8), size: rnd(0.04, 0.09), long: 1.8, color: 0xffb050, bounce: 0.4 }); }
    for (let i = 0; i < 22; i++) { const a = rnd(0, 6.28), v = rnd(1, 7); this.solid.add({ x, y: 0.3, z, vx: Math.cos(a) * v, vy: rnd(3, 8), vz: Math.sin(a) * v, life: rnd(1.2, 2.6), size: rnd(0.05, 0.15), color: 0x3a3733, bounce: 0.25 }); }
    for (let i = 0; i < 6; i++) { const s = this.smoke[this.nextSmoke++ % this.smoke.length]; s.age = -i * 0.03; s.m.position.set(x + rnd(-1, 1) * r * 0.35, rnd(0.6, 1.6), z + rnd(-1, 1) * r * 0.35); s.m.material.rotation = rnd(0, 6); s.size = rnd(0.7, 1.1) * r; }
  }
  casing(x: number, y: number, z: number, ang: number, shell: boolean) {
    const a = ang + Math.PI / 2 + rnd(-0.4, 0.4), v = rnd(1.6, 2.8);
    this.solid.add({ x, y, z, vx: Math.cos(a) * v, vy: rnd(2, 3.2), vz: Math.sin(a) * v, life: 9, size: shell ? 0.045 : 0.028, long: 2.4, color: shell ? 0xa02418 : 0xc9963c, bounce: 0.42 });
  }
  impact(x: number, y: number, z: number, ang: number) {
    for (let i = 0; i < 7; i++) {
      const a = ang + Math.PI + rnd(-1, 1), v = rnd(1.5, 6);
      this.sparks.add({ x, y, z, vx: Math.cos(a) * v, vy: rnd(0, 4), vz: Math.sin(a) * v, life: rnd(0.12, 0.35), size: 0.035, long: 1.8, color: 0xffc070, bounce: 0.4 });
    }
    for (let i = 0; i < 4; i++) this.solid.add({ x, y, z, vx: Math.cos(ang + Math.PI) * rnd(0, 2), vy: rnd(1, 3), vz: Math.sin(ang + Math.PI) * rnd(0, 2), life: 1.4, size: rnd(0.03, 0.07), color: 0x6b675e, bounce: 0.2 });
  }
  blood(x: number, y: number, z: number, ang: number, amount: number) {
    for (let i = 0; i < amount; i++) {
      const a = ang + rnd(-0.6, 0.6), v = rnd(1, 7);
      this.solid.add({ x, y: y + rnd(-0.2, 0.2), z, vx: Math.cos(a) * v, vy: rnd(0.4, 4), vz: Math.sin(a) * v, life: rnd(0.7, 1.7), size: rnd(0.03, 0.09), color: 0x5e0b08 });
    }
    this.blot(x + Math.cos(ang) * rnd(0.4, 1.6), z + Math.sin(ang) * rnd(0.4, 1.6), rnd(0.4, 0.5 + amount * 0.05));
  }
  blot(x: number, z: number, size: number) {
    this.o.position.set(x, 0.045 + (this.nextBlot % 20) * 0.0004, z); this.o.rotation.set(0, Math.random() * 6, 0); this.o.scale.setScalar(size);
    this.o.updateMatrix();
    this.blots.setMatrixAt(this.nextBlot, this.o.matrix); this.blots.instanceMatrix.needsUpdate = true;
    this.nextBlot = (this.nextBlot + 1) % 260;
  }
  update(dt: number) {
    this.solid.update(dt); this.sparks.update(dt);
    this.flashAge += dt;
    this.flash.visible = this.flashAge < 0.045;
    this.light.intensity = 70 * this.power * Math.max(0, 1 - Math.max(0, this.flashAge) / 0.09);
    for (const s of this.smoke) {
      s.age += dt;
      const k = s.age / 1.5;
      s.m.visible = k > 0 && k < 1;
      if (!s.m.visible) continue;
      s.m.position.y += dt * 0.7; s.m.scale.setScalar(s.size * (0.5 + Math.sqrt(k) * 0.9)); s.m.material.opacity = 0.75 * (1 - k) ** 1.5;
    }
    for (const t of this.tracers) if (t.m.visible) { t.age += dt; t.m.material.opacity = 1 - t.age / 0.07; t.m.visible = t.age < 0.07; }
  }
}
