// Every sound is synthesised: steps, breath, wind, cloth, impacts, distant city.
export class Audio {
  constructor() { this.ctx = null; this.volume = 0.8; this.breathT = 0; }
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    try { this.ctx = new C(); } catch { return; }
    const c = this.ctx, comp = c.createDynamicsCompressor(); this.out = c.createGain(); this.out.gain.value = this.volume; this.out.connect(comp); comp.connect(c.destination);
    const len = c.sampleRate * 3, buf = this.white = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const pink = this.pink = c.createBuffer(1, len, c.sampleRate), q = pink.getChannelData(0); let b = 0; for (let i = 0; i < len; i++) { b = b * 0.985 + d[i] * 0.12; q[i] = b; } for (let i = 0; i < 4000; i++) q[i] = q[i] * (i / 4000) + q[len - 4000 + i] * (1 - i / 4000);
    const loop = (buf, type, f, Q) => { const s = c.createBufferSource(), n = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; n.type = type; n.frequency.value = f; n.Q.value = Q; g.gain.value = 0; s.connect(n); n.connect(g); g.connect(this.out); s.start(0, Math.random() * 2); return { n, g }; };
    this.wind = loop(this.white, 'bandpass', 420, 0.6); this.rush = loop(this.white, 'highpass', 2600, 0.3); this.city = loop(pink, 'lowpass', 240, 0.4); this.scrape = loop(this.white, 'bandpass', 1500, 0.8); this.city.g.gain.value = 0.5; this.nextHorn = c.currentTime + 6;
  }
  setVolume(v) { this.volume = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  mute(m) { if (this.out) this.out.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.12); }
  noise(t, dur, type, f0, f1, Q, gain, attack = 0.002, buf = this.white, pan = 0) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null; s.buffer = buf; f.type = type; f.Q.value = Q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(this.out); } else g.connect(this.out); s.start(t, Math.random() * 2.2, dur + 0.05);
  }
  tone(t, dur, f0, f1, gain, type = 'sine', attack = 0.003) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.05); }
  step(surface, k, pan = 0) {
    const t = this.ctx.currentTime, r = 0.9 + Math.random() * 0.2; this.tone(t, 0.09, 120 * r, 48, 0.2 * k);
    if (surface === 'gravel') { this.noise(t, 0.11, 'bandpass', 2600 * r, 1500, 0.7, 0.26 * k, 0.004, this.white, pan); this.noise(t + 0.03, 0.09, 'bandpass', 4300 * r, 3000, 1.2, 0.12 * k, 0.01, this.white, pan); }
    else if (surface === 'metal') { this.noise(t, 0.07, 'bandpass', 1700 * r, 900, 1.5, 0.24 * k, 0.002, this.white, pan); for (const f of [212, 347, 561]) this.tone(t, 0.24, f * r, f * r * 0.98, 0.05 * k, 'triangle'); }
    else if (surface === 'wood') { this.tone(t, 0.12, 190 * r, 95, 0.24 * k, 'triangle'); this.noise(t, 0.06, 'bandpass', 900 * r, 500, 1.2, 0.26 * k, 0.002, this.white, pan); }
    else { this.noise(t, 0.075, 'bandpass', 1300 * r, 620, 0.8, 0.27 * k, 0.002, this.white, pan); this.noise(t + 0.035, 0.05, 'highpass', 3800, 3000, 0.5, 0.045 * k, 0.01, this.white, pan); }
  }
  thud(k) { const t = this.ctx.currentTime; this.tone(t, 0.28, 95, 32, Math.min(0.8, 0.5 * k)); this.noise(t, 0.16, 'lowpass', 1200, 200, 0.5, 0.4 * k); }
  swish(k = 1) { this.noise(this.ctx.currentTime, 0.22, 'bandpass', 900, 2400, 0.8, 0.09 * k, 0.06); }
  grunt(k = 1) { const t = this.ctx.currentTime; this.noise(t, 0.2, 'bandpass', 620, 420, 3, 0.26 * k, 0.03, this.white); this.noise(t, 0.18, 'bandpass', 1350, 1000, 4, 0.12 * k, 0.03, this.white); }
  chime(up) { const t = this.ctx.currentTime; (up ? [523, 784, 1047, 1568] : [659, 988]).forEach((f, i) => { this.tone(t + i * 0.09, 0.9, f, f, 0.075, 'sine', 0.01); this.tone(t + i * 0.09, 0.5, f * 2, f * 2, 0.018, 'sine', 0.01); }); }
  event(e) {
    if (!this.ctx) return; const s = e.surface;
    switch (e.type) {
      case 'step': this.step(s, 0.45 + e.speed * 0.065, e.side ? 0.22 : -0.22); break;
      case 'jump': this.step(s, 0.8); this.swish(0.8); break; case 'walljump': this.step('concrete', 1.1); this.swish(1.2); break;
      case 'land': if (e.kind === 'soft') { this.step(s, 1 + e.impact * 0.06); this.thud(0.18 + e.impact * 0.04); } else if (e.kind === 'roll') { this.thud(0.6); this.noise(this.ctx.currentTime, 0.5, 'bandpass', 700, 380, 0.7, 0.24, 0.08); this.swish(1.4); } else { this.thud(1.1); this.step(s, 1.6); this.grunt(1.2); } break;
      case 'vault': this.step('wood', 0.7); this.swish(1.3); break; case 'mantle': case 'climb': this.grunt(0.7); this.swish(0.8); break; case 'grab': this.step('concrete', 1); this.thud(0.4); break;
      case 'wallrun': case 'wallclimb': this.step('concrete', 1); break; case 'bump': this.thud(Math.min(1, e.force * 0.12)); this.grunt(0.5); break;
      case 'checkpoint': this.chime(false); break; case 'finish': this.chime(true); break; case 'dead': if (e.how === 'impact') { this.thud(1.6); this.noise(this.ctx.currentTime, 0.3, 'lowpass', 900, 120, 0.6, 0.8); } break;
    }
  }
  update(p, dt, live) {
    if (!this.ctx) return; const t = this.ctx.currentTime, v = live ? Math.hypot(p.speed, p.vel.y) : 2, to = (g, x, k = 0.12) => g.gain.setTargetAtTime(x, t, k), gust = 1 + 0.35 * Math.sin(t * 0.7) * Math.sin(t * 0.31 + 2);
    to(this.wind.g, (0.045 + Math.min(0.42, v * v * 0.0019)) * gust); this.wind.n.frequency.setTargetAtTime(320 + v * 42, t, 0.2); to(this.rush.g, Math.min(0.12, Math.max(0, v - 6) ** 2 * 0.0009)); const sl = live && p.state === 'slide'; to(this.scrape.g, sl ? 0.05 + p.speed * 0.022 : 0, 0.04); this.scrape.n.frequency.setTargetAtTime(p.ground?.box.tag === 'gravel' ? 2400 : 1200, t, 0.05);
    if (t > this.nextHorn) { this.nextHorn = t + 9 + Math.random() * 22; const f = 290 + Math.random() * 130; for (const m of [1, 1.26]) this.tone(t, 0.35 + Math.random() * 0.5, f * m, f * m, 0.007, 'triangle', 0.04); }
    if (!live) return; this.breathT -= dt; const x = p.exertion; if (this.breathT <= 0 && x > 0.12) { const inn = this.inhale = !this.inhale; this.breathT = (inn ? 0.42 : 0.5) * (1.7 - x); const g = 0.03 + x * 0.12; this.noise(t, this.breathT * 0.85, 'bandpass', inn ? 1500 : 900, inn ? 2100 : 560, 1.1, g * (inn ? 0.6 : 1), this.breathT * 0.35); }
  }
}
