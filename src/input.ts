import * as THREE from 'three';
import type { Input } from '../shared/sim.ts';

export class Controls {
  readonly mouse = { x: innerWidth / 2, y: innerHeight / 2 };
  private keys = new Set<string>();
  private down = false;
  /** Un clic más corto que un paso de la simulación tampoco se pierde. */
  private clicked = false;
  private ads = false;
  private reload = false;
  private dodge = false;
  private melee = false;
  /** Qué huecos tienen arma: no se puede elegir uno vacío. */
  filled: boolean[] = [true, false, true];
  slot = 0;
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.15);
  readonly point = new THREE.Vector3(1, 1.15, 0);

  constructor(canvas: HTMLCanvasElement) {
    addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyR') this.reload = true;
      if (e.code === 'Space') this.dodge = true;
      if (e.code === 'KeyQ') this.melee = true;
      const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      if (this.filled[n]) this.slot = n;
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    addEventListener('pointermove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    // Con eventos «pointer», el segundo botón llega como movimiento: apuntando no se podría disparar.
    canvas.addEventListener('mousedown', e => { if (e.button === 0) this.down = this.clicked = true; if (e.button === 2) this.ads = true; });
    addEventListener('mouseup', e => { if (e.button === 0) this.down = false; if (e.button === 2) this.ads = false; });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('wheel', e => { const n = this.filled.length;
      do this.slot = (this.slot + (e.deltaY < 0 ? n - 1 : 1)) % n; while (!this.filled[this.slot]); }, { passive: true });
  }
  clear() { this.keys.clear(); this.down = this.clicked = this.ads = this.reload = this.dodge = this.melee = false; }

  aimFrom(camera: THREE.Camera) {
    this.ndc.set((this.mouse.x / innerWidth) * 2 - 1, 1 - (this.mouse.y / innerHeight) * 2);
    this.ray.setFromCamera(this.ndc, camera);
    this.ray.ray.intersectPlane(this.plane, this.point);
  }
  read(x: number, z: number): Input {
    const k = (...c: string[]) => (c.some(v => this.keys.has(v)) ? 1 : 0);
    const i: Input = {
      mx: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), mz: k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp'),
      aim: Math.atan2(this.point.z - z, this.point.x - x),
      fire: this.down || this.clicked, ads: this.ads, run: !!k('ShiftLeft', 'ShiftRight'), reload: this.reload, use: !!k('KeyE'), slot: this.slot,
      dodge: this.dodge, melee: this.melee,
    };
    this.clicked = this.reload = this.dodge = this.melee = false;
    return i;
  }
}
