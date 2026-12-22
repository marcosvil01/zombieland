import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BORDERS, CHUNK_D, CHUNK_W, CHUNKS, HOUSES, PROPS, type Box, type Chunk, type House, type Kind } from '../shared/map.ts';
import { makeGround } from './ground.ts';

const LOW = 1.15, HIGH = 2.9;
const MODEL: Partial<Record<Kind, string>> = {
  car: 'coche', container: 'contenedor', lamp: 'farola', crate: 'caja', fence: 'valla', tree: 'arbol', sofa: 'sofa', table: 'mesa',
  shelf: 'estanteria', barrel: 'barril', dumpster: 'basura', barrier: 'barrera', bench: 'banco', spot: 'pale',
};
/** Se monta lo que esté a menos de LOAD metros y se suelta al pasar de DROP. */
const LOAD = 30, DROP = 38;
const CARS = [0x8c2f26, 0x35626f, 0x8a8570, 0x466350, 0x5b5f66, 0x9a6a2c].map(c => new THREE.Color(c));
const WALLS = [0x7a766a, 0x6b574c, 0x586a6c, 0x776856, 0x5c665e, 0x6e6361];

export interface World { update(dt: number, t: number, x: number, z: number, open?: (h: House) => boolean): void; stats(): { chunks: number; houses: number; props: number } }

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Un modelo de Sculta en una o dos mallas: el color de cada material pasa a los vértices. */
function flatten(model: THREE.Object3D): { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; paint: boolean }[] {
  const groups = new Map<string, { parts: THREE.BufferGeometry[]; source: THREE.MeshStandardMaterial; paint: boolean; glow: boolean }>();
  model.updateMatrixWorld(true);
  model.traverse(m => {
    if (!(m instanceof THREE.Mesh)) return;
    const source = m.material as THREE.MeshStandardMaterial, paint = source.name === 'pintura', glow = source.emissive.getHex() > 0;
    const key = paint ? 'paint' : glow ? source.uuid : 'plain';
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { parts: [], source, paint, glow }));
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, out = new THREE.BufferGeometry(), n = src.getAttribute('position').count;
    const c = paint ? new THREE.Color(1, 1, 1) : source.color, color = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(color, i * 3);
    out.setAttribute('position', src.getAttribute('position').clone()); out.setAttribute('normal', src.getAttribute('normal').clone());
    out.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.parts.push(out.applyMatrix4(m.matrixWorld));
  });
  return [...groups.values()].map(g => ({
    geometry: mergeGeometries(g.parts), paint: g.paint,
    material: new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: g.paint ? 0.4 : 0.72, metalness: 0.15,
      ...(g.glow && { emissive: g.source.emissive, emissiveIntensity: g.source.name === 'bombilla' ? 5 : 1.4 }),
    }),
  }));
}

class HouseView {
  private solid: THREE.Mesh[];
  private fading: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
  private a = 1;
  constructor(h: House, scene: THREE.Scene) {
    const paint = new THREE.MeshStandardMaterial({ color: WALLS[h.paint % WALLS.length], roughness: 0.92 });
    const big = h.w > 16, roofPaint = new THREE.MeshStandardMaterial({ color: big ? 0x3a4448 : 0x2b3032, roughness: 0.75, transparent: true });
    const upperPaint = paint.clone(); upperPaint.transparent = true;
    const upper = h.walls.map(b => box(b.w, HIGH - LOW, b.d, b.x, (HIGH + LOW) / 2, b.z));
    const dark: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [];
    for (const [side, s] of [['n', -1], ['s', 1]] as const) {
      const z = h.z + (s * h.d) / 2;
      if (h.door.includes(side)) upper.push(box(2.6, 0.6, 0.4, h.x, HIGH - 0.3, z));
      // Una ventana de cada tres con luz: la calle no puede parecer un decorado vacío.
      for (const [n, k] of [-1, 1].entries()) ((h.paint + n + (s > 0 ? 1 : 0)) % 3 === 0 ? lit : dark).push(box(1.5, 0.95, 0.06, h.x + k * (h.w / 4 + 0.6), 1.85, z + s * 0.22));
    }
    const parts = [box(h.w + 0.9, 0.22, h.d + 0.9, h.x, HIGH + 0.11, h.z)];
    for (const [w, d, x, z] of [[h.w + 0.9, 0.2, 0, 1], [h.w + 0.9, 0.2, 0, -1], [0.2, h.d + 0.9, 1, 0], [0.2, h.d + 0.9, -1, 0]])
      parts.push(box(w, 0.3, d, h.x + x * (h.w / 2 + 0.35), HIGH + 0.35, h.z + z * (h.d / 2 + 0.35)));
    // Cacharros del tejado: desde arriba es lo que más se ve de una casa.
    for (let i = 0; i < (big ? 5 : 2); i++) {
      const u = Math.sin(h.paint * 7.3 + i * 2.1) * 0.36, v = Math.cos(h.paint * 3.7 + i * 4.3) * 0.3;
      parts.push(box(1.1 + (i % 2) * 0.9, 0.55 + (i % 3) * 0.2, 1.1, h.x + u * h.w, HIGH + 0.5, h.z + v * h.d));
    }
    this.solid = [
      new THREE.Mesh(mergeGeometries(h.walls.map(b => box(b.w, LOW, b.d, b.x, LOW / 2, b.z))), paint),
      new THREE.Mesh(box(h.w, 0.04, h.d, h.x, 0.02, h.z), new THREE.MeshStandardMaterial({ color: big ? 0x5d5f5c : 0x7a5636, roughness: 0.8 })),
    ];
    this.solid[0].castShadow = true;
    this.fading = [new THREE.Mesh(mergeGeometries(upper), upperPaint), new THREE.Mesh(mergeGeometries(parts), roofPaint)];
    for (const m of this.fading) m.castShadow = true;
    if (dark.length) this.fading.push(new THREE.Mesh(mergeGeometries(dark), new THREE.MeshStandardMaterial({ color: 0x0a1012, roughness: 0.15, transparent: true })));
    if (lit.length) this.fading.push(new THREE.Mesh(mergeGeometries(lit), new THREE.MeshStandardMaterial({ color: 0x201508, emissive: 0xff9a3d, emissiveIntensity: 0.9, transparent: true })));
    for (const m of [...this.solid, ...this.fading]) { m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); }
  }
  update(dt: number, inside: boolean) {
    const next = THREE.MathUtils.damp(this.a, inside ? 0 : 1, 9, dt);
    if (Math.abs(next - this.a) < 1e-4) return;
    this.a = next;
    this.fading.forEach((m, i) => { m.material.opacity = next; m.visible = next > 0.02; m.castShadow = i < 2 && next > 0.5; });
  }
  dispose() { for (const m of [...this.solid, ...this.fading]) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}

export async function buildWorld(scene: THREE.Scene): Promise<World> {
  scene.background = new THREE.Color(0x0a1215);
  scene.fog = new THREE.Fog(0x0a1215, 26, 58);
  const ground = makeGround();
  scene.add(ground, new THREE.HemisphereLight(0x86a9bd, 0x3a3630, 2.1));

  const moon = new THREE.DirectionalLight(0x9cc0e0, 1.7);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 70 });
  moon.shadow.normalBias = 0.04;
  scene.add(moon, moon.target);

  const concrete = new THREE.MeshStandardMaterial({ color: 0x4d5250, roughness: 0.95 });
  const border = new THREE.Mesh(mergeGeometries(BORDERS.map(b => box(b.w, 3.4, b.d, b.x, 1.7, b.z))), concrete);
  border.receiveShadow = true;
  scene.add(border);

  // Cada tipo de objeto se dibuja de una vez, con todas sus copias cercanas.
  const loader = new GLTFLoader();
  const kinds = new Map<Kind, { meshes: THREE.InstancedMesh[]; paint: number }>();
  await Promise.all(Object.entries(MODEL).map(async ([kind, name]) => {
    const max = PROPS.filter(p => p.kind === kind).length;
    const parts = flatten((await loader.loadAsync(`/modelos/${name}.glb`)).scene);
    const meshes = parts.map(p => {
      const m = new THREE.InstancedMesh(p.geometry, p.material, max);
      m.castShadow = p.material.emissiveIntensity !== 5; m.receiveShadow = true;
      m.frustumCulled = false; m.count = 0;
      if (p.paint) for (let i = 0; i < max; i++) m.setColorAt(i, CARS[0]);
      scene.add(m);
      return m;
    });
    kinds.set(kind as Kind, { meshes, paint: parts.findIndex(p => p.paint) });
  }));

  const loaded = new Set<Chunk>();
  const views = new Map<House, HouseView>();
  const queue: House[] = [];
  const tint = new Map(PROPS.filter(p => p.kind === 'car').map((p, i) => [p, CARS[(i * 7) % CARS.length]]));
  const o = new THREE.Object3D();
  let shown = 0;
  function refresh() {
    const near = new Map<Kind, Box[]>();
    shown = 0;
    for (const c of loaded) for (const p of c.props) { shown++; if (!near.has(p.kind)) near.set(p.kind, []); near.get(p.kind)!.push(p); }
    for (const [kind, { meshes, paint }] of kinds) {
      const list = near.get(kind) ?? [];
      list.forEach((p, i) => {
        o.position.set(p.x, 0, p.z); o.rotation.y = p.rot ?? 0; o.updateMatrix();
        for (const m of meshes) m.setMatrixAt(i, o.matrix);
        if (paint >= 0) meshes[paint].setColorAt(i, tint.get(p)!);
      });
      for (const m of meshes) { m.count = list.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    }
  }
  function stream(x: number, z: number) {
    let changed = false;
    for (const c of CHUNKS) {
      const d = Math.hypot(Math.max(0, Math.abs(x - c.x) - CHUNK_W / 2), Math.max(0, Math.abs(z - c.z) - CHUNK_D / 2));
      if (d < LOAD && !loaded.has(c)) { loaded.add(c); queue.push(...c.houses); changed = true; }
      else if (d > DROP && loaded.delete(c)) {
        changed = true;
        for (const h of c.houses) { views.get(h)?.dispose(); views.delete(h); const i = queue.indexOf(h); if (i >= 0) queue.splice(i, 1); }
      }
    }
    if (changed) refresh();
    // Una casa por fotograma: moverse no da tirones. Si es la primera vez o un salto, la más cercana va antes.
    if (queue.length > 1) queue.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    const h = queue.shift();
    if (h) views.set(h, new HouseView(h, scene));
  }

  // Solo se encienden de verdad las farolas cercanas: unas pocas luces que cambian de sitio.
  const lamps = PROPS.filter(b => b.kind === 'lamp').map((b, i) => ({ x: b.x + Math.sin(b.rot ?? 0) * 1.7, z: b.z + Math.cos(b.rot ?? 0) * 1.7, broken: i % 5 === 2, d: 0 }));
  const pool = Array.from({ length: 5 }, () => {
    const l = new THREE.SpotLight(0xffa757, 0, 17, 0.98, 0.7, 1.5);
    l.position.y = 4.9;
    scene.add(l, l.target);
    return l;
  });

  const rain = makeRain();
  scene.add(rain.mesh);

  return {
    stats: () => ({ chunks: loaded.size, houses: views.size, props: shown }),
    update(dt, t, x, z, open = h => Math.abs(x - h.x) < h.w / 2 + 0.3 && Math.abs(z - h.z) < h.d / 2 + 0.3) {
      stream(x, z);
      for (const [h, v] of views) v.update(dt, open(h));
      ground.position.set(x, 0, z);
      moon.position.set(x - 14, 30, z + 10);
      moon.target.position.set(x, 0, z);
      for (const l of lamps) l.d = Math.hypot(l.x - x, l.z - z);
      lamps.sort((a, b) => a.d - b.d);
      const limit = Math.min(30, lamps[pool.length].d); // la que está a punto de salir de la lista ya está apagada
      pool.forEach((l, i) => {
        const s = lamps[i];
        l.position.set(s.x, 4.9, s.z);
        l.target.position.set(s.x, 0, s.z);
        const flicker = s.broken ? (Math.sin(t * 31) * Math.sin(t * 7.3) > -0.25 && Math.sin(t * 1.7) > -0.6 ? 1 : 0.12) : 1;
        l.intensity = 72 * THREE.MathUtils.clamp((limit - s.d) / 4, 0, 1) * flicker;
      });
      const home = HOUSES.find(h => Math.abs(x - h.x) < h.w / 2 + 0.3 && Math.abs(z - h.z) < h.d / 2 + 0.3);
      if (home) rain.uniforms.uDry.value.set(home.x, home.z, home.w / 2, home.d / 2); else rain.uniforms.uDry.value.set(0, 0, 0, 0);
      rain.uniforms.uTime.value = t;
      rain.uniforms.uCenter.value.set(x, 0, z);
    },
  };
}

function makeRain() {
  const N = 2600, pos = new Float32Array(N * 6), end = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const p = [Math.random() * 44, Math.random() * 16, Math.random() * 44];
    pos.set([...p, ...p], i * 6);
    end[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('end', new THREE.BufferAttribute(end, 1));
  const uniforms = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uDry: { value: new THREE.Vector4() } };
  const mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime; uniform vec3 uCenter; uniform vec4 uDry; attribute float end; varying float vA;
      void main() { vec3 p = position; p.y = mod(p.y - uTime * 19.0, 16.0);
        p.xz = mod(p.xz - uCenter.xz, 44.0) - 22.0 + uCenter.xz; p.y += end * 0.55; p.x += end * 0.06;
        vec2 d = abs(p.xz - uDry.xy); vA = d.x < uDry.z && d.y < uDry.w ? 0.0 : end; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying float vA; void main() { gl_FragColor = vec4(0.62, 0.74, 0.8, 0.2 * vA); }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
