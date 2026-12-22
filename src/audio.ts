/** Todo el sonido se genera aquí: sin archivos que descargar ni licencias que comprobar. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: AudioNode;
  private noise!: AudioBuffer;
  private ear = { x: 0, z: 0 };

  /** Los navegadores solo dejan sonar tras un clic. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6;
    const master = c.createGain(); master.gain.value = 0.7;
    master.connect(comp).connect(c.destination);
    this.out = master;
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const [type, freq, vol] of [['lowpass', 520, 0.1], ['highpass', 5200, 0.016]] as const) {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; g.gain.value = vol;
      s.connect(f).connect(g).connect(master); s.start();
    }
  }
  pause() { void this.ctx?.suspend(); }
  listen(x: number, z: number) { this.ear = { x, z }; }

  private bus(x: number, z: number, vol: number): AudioNode {
    const c = this.ctx!, g = c.createGain(), p = c.createStereoPanner(), dx = x - this.ear.x, d = Math.hypot(dx, z - this.ear.z);
    g.gain.value = vol / (1 + (d / 9) ** 2); p.pan.value = Math.max(-0.85, Math.min(0.85, dx / 16));
    g.connect(p).connect(this.out);
    return g;
  }
  private burst(to: AudioNode, type: BiquadFilterType, f0: number, f1: number, len: number, vol: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(to); s.start(t, Math.random()); s.stop(t + len);
  }
  private tone(to: AudioNode, type: OscillatorType, f0: number, f1: number, len: number, vol: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(to); o.start(t); o.stop(t + len);
  }

  /** `size` va de 0 (pistola) a 1 (escopeta): más grave, más larga y más fuerte. */
  shot(x: number, z: number, size: number, pump: boolean) {
    if (!this.ctx) return;
    const b = this.bus(x, z, 0.65 + size * 0.5), v = 0.94 + Math.random() * 0.12;
    this.burst(b, 'highpass', 2600 * v, 900, 0.05, 0.8);
    this.burst(b, 'lowpass', (4000 - size * 1500) * v, 180, 0.16 + size * 0.28, 1.3);
    this.tone(b, 'sine', (200 - size * 75) * v, 38, 0.11 + size * 0.18, 1.3);
    this.burst(b, 'lowpass', 900, 120, 0.5 + size * 0.6, 0.16, 0.05); // eco de la calle
    if (pump) for (const t of [0.3, 0.44]) this.click(b, t, 1500);
  }
  boom(x: number, z: number) {
    if (!this.ctx) return;
    const b = this.bus(x, z, 1.5);
    this.burst(b, 'lowpass', 1800, 60, 1.1, 1.6); this.tone(b, 'sine', 95, 24, 0.8, 1.8); this.burst(b, 'highpass', 3000, 600, 0.09, 0.7); this.burst(b, 'lowpass', 500, 80, 2.2, 0.3, 0.1);
  }
  zap(x: number, z: number) {
    if (!this.ctx) return;
    const b = this.bus(x, z, 0.7);
    for (let i = 0; i < 5; i++) this.tone(b, 'sawtooth', 900 + Math.random() * 2400, 120 + Math.random() * 300, 0.05 + Math.random() * 0.07, 0.4, i * 0.035);
    this.burst(b, 'highpass', 5000, 1500, 0.22, 0.6); this.tone(b, 'sine', 140, 45, 0.25, 0.9);
  }
  thump(x: number, z: number) { if (this.ctx) { const b = this.bus(x, z, 0.8); this.tone(b, 'sine', 210, 55, 0.16, 1.3); this.burst(b, 'bandpass', 700, 200, 0.12, 0.9); } }
  /** Musiquilla de la caja: propia, desafinada a posta, y se frena como un juguete sin cuerda. */
  box(x: number, z: number) {
    if (!this.ctx) return;
    const b = this.bus(x, z, 0.5);
    this.burst(b, 'bandpass', 300, 900, 0.5, 0.7);
    [0, 7, 3, 10, 5, 12, 2, 9, 15, 6, 13].forEach((n, i) => { const f = 330 * 2 ** (n / 12) * (1 + (i % 3) * 0.006); this.tone(b, 'triangle', f, f * 0.985, 0.5, 0.5, 0.15 + (i + i * i * 0.055) * 0.19); });
  }
  offer(x: number, z: number) { if (this.ctx) { const b = this.bus(x, z, 0.5); for (const [f, t] of [[440, 0], [554, 0.08], [831, 0.16]]) this.tone(b, 'triangle', f, f * 0.99, 0.9, 0.6, t); } }
  boxGone(x: number, z: number) { if (this.ctx) { const b = this.bus(x, z, 0.7); for (const [f, t] of [[392, 0], [370, 0.22], [311, 0.44]]) this.tone(b, 'triangle', f, f * 0.94, 0.5, 0.6, t); this.tone(b, 'sine', 80, 36, 1.4, 0.9, 0.6); } }
  no() { if (this.ctx) { const b = this.bus(this.ear.x, this.ear.z, 0.3); this.tone(b, 'square', 150, 110, 0.12, 0.5); this.tone(b, 'square', 120, 90, 0.16, 0.5, 0.13); } }
  private click(b: AudioNode, delay: number, f: number) { this.burst(b, 'bandpass', f, f * 0.7, 0.045, 0.9, delay); this.tone(b, 'square', f * 0.5, f * 0.3, 0.02, 0.05, delay); }
  reload(x: number, z: number, shell: boolean) { if (this.ctx) { const b = this.bus(x, z, 0.5); this.click(b, 0, 1900); if (!shell) this.click(b, 0.55, 1300); } }
  reloaded(x: number, z: number) { if (this.ctx) { const b = this.bus(x, z, 0.6); this.click(b, 0, 2300); this.click(b, 0.08, 1500); } }
  empty(x: number, z: number) { if (this.ctx) this.click(this.bus(x, z, 0.4), 0, 3000); }
  swing(x: number, z: number, hit: boolean) {
    if (!this.ctx) return;
    const b = this.bus(x, z, 0.8);
    this.burst(b, 'bandpass', 500, 1500, 0.16, 0.5);
    if (hit) { this.tone(b, 'sine', 160, 50, 0.14, 1.1, 0.03); this.burst(b, 'lowpass', 1400, 200, 0.12, 0.9, 0.03); }
  }
  flesh(x: number, z: number, crit: boolean) {
    if (!this.ctx) return;
    const b = this.bus(x, z, crit ? 0.8 : 0.5);
    this.burst(b, 'lowpass', 1100, 160, 0.1, 1);
    if (crit) this.tone(b, 'triangle', 720, 240, 0.08, 0.6);
  }
  wall(x: number, z: number) { if (this.ctx) this.burst(this.bus(x, z, 0.3), 'bandpass', 3400, 1500, 0.06, 1); }
  growl(x: number, z: number, deep: number) {
    if (!this.ctx) return;
    const c = this.ctx, b = this.bus(x, z, 0.5), t = c.currentTime, len = 0.7 + Math.random() * 0.6;
    const o = c.createOscillator(), wob = c.createOscillator(), wg = c.createGain(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(95 * deep, t); o.frequency.linearRampToValueAtTime(58 * deep, t + len);
    wob.frequency.value = 23 + Math.random() * 12; wg.gain.value = 26 * deep; wob.connect(wg).connect(o.frequency);
    f.type = 'bandpass'; f.frequency.setValueAtTime(420, t); f.frequency.linearRampToValueAtTime(260, t + len); f.Q.value = 1.6;
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(1, t + 0.12); g.gain.linearRampToValueAtTime(0.001, t + len);
    o.connect(f).connect(g).connect(b); o.start(t); wob.start(t); o.stop(t + len); wob.stop(t + len);
  }
  bite(x: number, z: number) { if (this.ctx) { const b = this.bus(x, z, 0.9); this.tone(b, 'sine', 120, 40, 0.2, 1.2); this.burst(b, 'lowpass', 800, 150, 0.16, 1); } }
  step(x: number, z: number, run: boolean) { if (this.ctx) this.burst(this.bus(x, z, run ? 0.2 : 0.11), 'bandpass', 900 + Math.random() * 500, 300, 0.07, 1); }
  alarm(x: number, z: number) { if (this.ctx) { const b = this.bus(x, z, 0.5); for (let i = 0; i < 6; i++) this.tone(b, 'square', i % 2 ? 620 : 830, i % 2 ? 620 : 830, 0.2, 0.35, i * 0.22); } }
  glass(x: number, z: number) { if (this.ctx) { const b = this.bus(x, z, 0.7); this.burst(b, 'highpass', 5200, 3000, 0.22, 1); this.tone(b, 'triangle', 2400, 1700, 0.12, 0.4); } }
  pickup() { if (this.ctx) { const b = this.bus(this.ear.x, this.ear.z, 0.3); this.click(b, 0, 1200); this.click(b, 0.07, 1700); } }
  wave() { if (this.ctx) { const b = this.bus(this.ear.x, this.ear.z, 0.35); this.tone(b, 'sawtooth', 62, 41, 2.6, 0.5); this.tone(b, 'sine', 93, 61, 2.6, 0.7); } }
}
