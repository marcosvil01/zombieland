import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BOX_SPOTS } from '../shared/map.ts';
import { WEAPONS, type MysteryBox, type WeaponId } from '../shared/sim.ts';
import type { Guns } from './characters.ts';

const PRIZES = (Object.keys(WEAPONS) as WeaponId[]).filter(w => WEAPONS[w].odds);

/** La caja misteriosa: arcón, tapa, columna de luz que la delata de lejos y el arma que va cambiando. */
export class BoxView {
  private root = new THREE.Group();
  private lid = new THREE.Group();
  private beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private light = new THREE.PointLight(0x8fe3ff, 0, 11, 1.4);
  private prizes = new Map<WeaponId, THREE.Object3D>();
  private open = 0;
  private sink = 0;

  static async load(scene: THREE.Scene, guns: Guns) {
    const loader = new GLTFLoader();
    const [base, lid] = await Promise.all(['caja_base', 'caja_tapa'].map(async n => (await loader.loadAsync(`/modelos/${n}.glb`)).scene));
    return new BoxView(scene, base, lid, guns);
  }
  private constructor(scene: THREE.Scene, base: THREE.Object3D, lid: THREE.Object3D, guns: Guns) {
    for (const o of [base, lid]) o.traverse(m => { if (m instanceof THREE.Mesh) { m.castShadow = m.receiveShadow = true; if (m.material.name === 'brillo') m.material.emissiveIntensity = 0.55; } });
    this.lid.position.set(0, 0.6, -0.4); this.lid.add(lid);
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.45, 14, 20, 1, true).translate(0, 7, 0),
      new THREE.MeshBasicMaterial({ color: 0x5fcfff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, alphaMap: fade() }),
    );
    this.light.position.set(0, 2.9, 0.9);
    this.root.add(base, this.lid, this.beam, this.light);
    for (const id of PRIZES) {
      const m = guns[id].model.clone(); // comparte geometría con el arma de la mano
      m.scale.multiplyScalar(2.1); m.position.set(0, 0, 0); m.visible = false;
      this.prizes.set(id, m); this.root.add(m);
    }
    scene.add(this.root);
  }
  /** Fuera del modo zombis se esconde bajo tierra: quitar su luz obligaría a recompilar los materiales. */
  hide() { this.root.position.y = -60; }
  draw(b: MysteryBox, t: number, dt: number) {
    const s = BOX_SPOTS[b.spot];
    this.sink = b.state === 'gone' ? Math.min(1, this.sink + dt / 2.2) : 0;
    this.root.position.set(s.x, 0.12 - this.sink * 1.2, s.z);
    this.root.rotation.y = this.sink * this.sink * 9;
    const busy = b.state === 'roll' || b.state === 'offer';
    this.open = THREE.MathUtils.damp(this.open, busy ? 1 : 0, 8, dt);
    this.lid.rotation.x = -this.open * 1.9;
    let show: WeaponId | null = null, up = 1;
    if (b.state === 'roll') {
      // Cambia rápido al principio y se va frenando hasta la que toca.
      const k = 1 - b.t / 3.4;
      show = k > 0.93 ? b.weapon : PRIZES[Math.floor(22 * (1 - (1 - k) ** 2.2)) * 4 % PRIZES.length];
      up = Math.min(1, k * 1.6);
    } else if (b.state === 'offer') { show = b.weapon; up = Math.min(1, 0.15 + b.t / 9); }
    for (const [id, m] of this.prizes) {
      m.visible = id === show;
      if (m.visible) { m.position.set(-0.4, 0.5 + up * 1.3 + Math.sin(t * 2.5) * 0.04, 0.15); m.rotation.set(0.95, 0, Math.sin(t * 1.3) * 0.12, 'XYZ'); }
    }
    const pulse = 0.8 + Math.sin(t * 2.2) * 0.2;
    this.light.intensity = (busy ? 9 : 8 * pulse) * (1 - this.sink);
    this.beam.material.opacity = (busy ? 0.035 : 0.075 * pulse) * (1 - this.sink);
  }
}

function fade() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 128;
  const g = c.getContext('2d')!, f = g.createLinearGradient(0, 0, 0, 128);
  f.addColorStop(0, '#000'); f.addColorStop(0.55, '#555'); f.addColorStop(1, '#fff');
  g.fillStyle = f; g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}
