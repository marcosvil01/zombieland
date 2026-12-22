import * as THREE from 'three';
import { BLOCK_D, BLOCK_W, ROAD, THEMES, WALK } from '../shared/map.ts';

const KIND = { casas: 0, almacen: 1, parking: 2, parque: 3 };

/** El suelo se calcula en la tarjeta gráfica según el sitio: vale para una ciudad de cualquier tamaño y no hay nada que cargar. */
export function makeGround(): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ metalness: 0.05 });
  material.onBeforeCompile = s => {
    s.uniforms.uTheme = { value: THEMES.flat().map(t => KIND[t]) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(transformed, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vG;
      uniform float uTheme[16];
      const vec2 BLOCK = vec2(${BLOCK_W.toFixed(1)}, ${BLOCK_D.toFixed(1)});
      float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + vec2(1, 1)), f.x), f.y); }
      float line(float d, float w) { float a = fwidth(d); return 1.0 - smoothstep(w - a, w + a, abs(d)); }
      float gRough;
      vec3 groundColor() {
        vec2 axis = mod(vG + BLOCK * 0.5, BLOCK) - BLOCK * 0.5, d = abs(axis);
        float m = min(d.x, d.y), grain = noise(vG * 9.0), big = noise(vG * 0.35) * 0.6 + noise(vG * 1.3) * 0.4;
        float spots = noise(vG * 5.0);
        vec3 c; float hard = 1.0; gRough = 0.72;
        if (m < ${ROAD.toFixed(1)}) {
          c = vec3(0.026, 0.030, 0.033) * (0.75 + 0.35 * grain + 0.25 * big);
          vec2 n = d.x < d.y ? vec2(axis.x, vG.y) : vec2(axis.y, vG.x);
          float far = max(d.x, d.y), wear = 0.72 - 0.5 * smoothstep(0.55, 0.85, noise(vG * 17.0)) - 0.2 * big;
          float paint = far > 11.5 ? line(n.x, 0.08) * step(mod(n.y, 5.0), 2.4) : 0.0;
          if (far > 8.4 && far < 10.6 && abs(n.x) < 5.0) paint = step(mod(n.x + 0.3, 1.25), 0.62);
          c = mix(c, vec3(0.36, 0.34, 0.27), paint * wear);
        } else if (m < ${WALK.toFixed(1)}) {
          c = vec3(0.078, 0.080, 0.078) * (0.8 + 0.25 * grain + 0.2 * big);
          vec2 t = mod(vG, 1.5) - 0.75;
          c *= 1.0 - 0.55 * max(line(abs(t.x) - 0.75, 0.025), line(abs(t.y) - 0.75, 0.025));
          c = mix(c, vec3(0.17, 0.165, 0.15), 1.0 - smoothstep(0.1, 0.16, m - ${ROAD.toFixed(1)}));
          gRough = 0.8;
        } else {
          vec2 b = floor(vG / BLOCK) + 2.0;
          float theme = uTheme[int(clamp(b.y, 0.0, 3.0)) * 4 + int(clamp(b.x, 0.0, 3.0))];
          vec3 dirt = vec3(0.050, 0.040, 0.028), grass = vec3(0.026, 0.044, 0.020);
          if (theme < 0.5) { c = mix(grass, dirt, smoothstep(0.42, 0.62, big)) * (0.6 + 0.6 * grain); hard = 0.35; gRough = 0.95; }
          else if (theme < 1.5) {
            c = vec3(0.060, 0.060, 0.056) * (0.7 + 0.3 * grain + 0.3 * big);
            vec2 t = mod(vG, 4.0) - 2.0; c *= 1.0 - 0.5 * max(line(abs(t.x) - 2.0, 0.03), line(abs(t.y) - 2.0, 0.03));
          } else if (theme < 2.5) {
            c = vec3(0.030, 0.033, 0.036) * (0.75 + 0.35 * grain + 0.25 * big);
            float bay = line(mod(vG.x, 3.5) - 1.75, 0.05) * step(mod(axis.y + 40.0, 9.5), 5.0);
            c = mix(c, vec3(0.25, 0.25, 0.23), bay * smoothstep(0.35, 0.6, spots));
          } else {
            c = mix(grass * 1.15, dirt, smoothstep(0.62, 0.72, big)) * (0.6 + 0.6 * grain); hard = 0.3; gRough = 0.95;
            vec2 q = abs(mod(vG, BLOCK) - BLOCK * 0.5);
            float path = 1.0 - smoothstep(1.2, 1.7, min(q.x, q.y) + (spots - 0.5) * 0.5);
            c = mix(c, vec3(0.085, 0.076, 0.058) * (0.75 + 0.4 * grain), path);
          }
        }
        float wet = smoothstep(0.62, 0.72, noise(vG * 0.23 + 17.0)) * hard;
        c = mix(c, c * 0.45 + vec3(0.004, 0.007, 0.010), wet);
        gRough = mix(gRough, 0.3, wet);
        return c;
      }`)
      .replace('#include <map_fragment>', 'diffuseColor.rgb = groundColor();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;');
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(150, 130).rotateX(-Math.PI / 2), material);
  mesh.receiveShadow = true;
  return mesh;
}
