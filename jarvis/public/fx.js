// Animation layer. Everything is drawn in photo pixels and screen-blended, so it can only add light
// to the photo. Glows are made from the photo's own pixels, so they match its shapes exactly.
const W = 1672, H = 941, CORE = [835, 233], MIC = [837, 769], TAU = Math.PI * 2;
// [x, top, bottom] of the bars in the photo's three waveforms
const WAVES = {
  assistant: [[77,793,804],[88,783,809],[97,780,820],[106,760,831],[115,771,822],[124,769,821],[133,754,834],[142,737,849],[153,746,841],[163,761,824],[171,775,819],[181,775,817],[189,787,808],[198,791,805],[206,794,802]],
  left: [[545,774,777],[553,774,777],[561,773,777],[570,772,779],[578,771,779],[587,770,780],[595,768,782],[604,767,782],[613,762,789],[622,762,787],[630,762,789],[639,753,794],[647,740,809],[657,744,804],[666,755,797],[675,763,787],[685,758,790],[694,749,800]],
  right: [[978,745,802],[988,758,791],[998,763,788],[1008,755,795],[1017,745,805],[1026,739,811],[1035,753,796],[1045,762,787],[1055,759,789],[1064,766,783],[1073,768,783],[1082,768,783],[1091,771,779],[1099,772,779],[1107,772,778],[1115,773,777],[1122,774,777]],
};
const ZERO = { core: 0, breathe: 0, hz: 0.12, dust: 0, arcs: 0, mic: 0, voice: 0, amber: 0, red: 0, micGlow: 0 };
const STATES = {
  idle: { core: .16, breathe: .16, hz: .13, dust: .45, micGlow: .06 },
  listening: { core: .1, breathe: .05, dust: .3, mic: 1, micGlow: .3 },
  thinking: { core: .22, breathe: .1, hz: .5, dust: .7, arcs: 1, micGlow: .06 },
  speaking: { core: .12, dust: .6, voice: 1, micGlow: .08 },
  approval: { core: .12, breathe: .3, hz: .35, dust: .2, amber: 1, micGlow: .05 },
  error: { red: 1 },
  offline: {},
};

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export class FX {
  constructor(canvas, photo, boot, levels) {
    Object.assign(this, { canvas, boot, levels, g: canvas.getContext('2d') });
    this.p = { ...ZERO }; this.state = 'boot'; this.t = 0; this.quality = 1; this.slow = 0; this.raf = 0;
    this.mic = this.voice = 0; this.ripples = [];
    this.dust = Array.from({ length: 70 }, () => this.mote({}, Math.random()));
    this.coreGlow = this.cut(photo, ...CORE, 0, 150);
    this.coreRing = this.cut(photo, ...CORE, 92, 122);
    this.micRing = this.cut(photo, ...MIC, 84, 128);
    this.micRing.getContext('2d').clearRect(0, 128 + 66, 256, 62); // leave out the button and its text
    this.micGlow = this.cut(photo, ...MIC, 0, 95);
    this.base = this.cut(photo, 836, 470, 0, 190);
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    this.still.addEventListener('change', () => this.wake());
    new ResizeObserver(() => { this.resize(); this.wake(); }).observe(canvas);
    document.addEventListener('visibilitychange', () => { this.last = 0; });
    this.resize();
  }

  /** Copy a soft-edged disc or ring out of the photo. */
  cut(photo, cx, cy, r0, r1) {
    const c = canvasOf(r1 * 2, r1 * 2), g = c.getContext('2d'), f = 8 / r1;
    g.drawImage(photo, cx - r1, cy - r1, r1 * 2, r1 * 2, 0, 0, r1 * 2, r1 * 2);
    const m = g.createRadialGradient(r1, r1, 0, r1, r1, r1);
    if (r0) { m.addColorStop(r0 / r1, '#0000'); m.addColorStop(r0 / r1 + f, '#000'); m.addColorStop(1 - f, '#000'); }
    else { m.addColorStop(.72, '#000'); }
    m.addColorStop(1, '#0000');
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = m; g.fillRect(0, 0, r1 * 2, r1 * 2);
    return Object.assign(c, { cx, cy, r: r1 });
  }

  mote(m, age = 0) {
    const a = Math.random() * TAU, r = Math.sqrt(Math.random());
    return Object.assign(m, { x: 836 + Math.cos(a) * r * 165, y: 468 + Math.sin(a) * r * 34, v: 12 + Math.random() * 30, age, life: 5 + Math.random() * 6, s: .8 + Math.random() * 1.6, w: Math.random() * TAU });
  }

  resize() {
    const r = this.canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2) * this.quality;
    const w = Math.max(1, Math.min(W * 1.25, Math.round(r.width * k)));
    if (this.canvas.width !== w) { this.canvas.width = w; this.canvas.height = Math.round(w * H / W); }
  }

  set(state) { if (state === this.state) return; this.state = state; this.since = performance.now(); this.wake(); }
  wake() { if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(t => this.frame(t)); } }

  /** Two-second power-on. Resolves when the interface is lit. */
  powerOn() {
    this.bootAt = performance.now(); this.wake();
    return new Promise(done => { this.booted = done; });
  }

  frame(now) {
    this.raf = 0;
    const raw = this.last ? (now - this.last) / 1000 : 0, dt = Math.min(raw, .05), calm = this.still.matches;
    this.last = now; this.t += dt;
    // Lower the canvas resolution on slow devices to protect the frame rate
    if (raw > .024) { if (++this.slow > 45 && this.quality > .5) { this.quality -= .2; this.slow = 0; this.resize(); } } else if (this.slow > 0) this.slow -= .5;

    const target = { ...ZERO, ...STATES[this.state] }, k = calm ? 1 : 1 - Math.exp(-dt * 4.5);
    let moving = false;
    for (const key in ZERO) {
      this.p[key] += (target[key] - this.p[key]) * k;
      if (Math.abs(target[key] - this.p[key]) > .004) moving = true; else this.p[key] = target[key];
    }
    const mic = this.levels.mic(), voice = this.levels.voice(), ease = (a, b) => a + (b - a) * (b > a ? .45 : .14);
    this.mic = ease(this.mic, mic.level); this.voice = ease(this.voice, voice.level);

    const g = this.g, s = this.canvas.width / W;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(s, 0, 0, s, 0, 0); g.globalCompositeOperation = 'lighter';
    if (this.bootAt) this.drawBoot(now, calm);
    this.draw(dt, calm, mic, voice, now);

    // Offline and settled error screens have no movement, so stop drawing.
    const resting = !moving && !this.bootAt && (this.state === 'offline' || (this.state === 'error' && now - this.since > 900) || (calm && !['listening', 'speaking'].includes(this.state)));
    if (!resting) this.raf = requestAnimationFrame(t => this.frame(t));
  }

  stamp(c, alpha, rot = 0, scale = 1) {
    if (alpha <= .003) return;
    const g = this.g; g.save(); g.globalAlpha = Math.min(alpha, 1); g.translate(c.cx, c.cy); g.rotate(rot); g.scale(scale, scale);
    g.drawImage(c, -c.r, -c.r); g.restore();
  }
  glow(x, y, r, rgb, a) {
    if (a <= .003) return;
    const g = this.g, f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `rgba(${rgb},${Math.min(a, 1)})`); f.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  arc(x, y, r, from, len, width, alpha, rgb = '255,150,40') {
    if (alpha <= .003 || r <= 0) return;
    const g = this.g; g.beginPath(); g.arc(x, y, r, from, from + len); g.lineWidth = width; g.strokeStyle = `rgba(${rgb},${Math.min(alpha, 1)})`; g.stroke();
  }

  draw(dt, calm, mic, voice, now) {
    const p = this.p, g = this.g, t = this.t, still = calm || this.state === 'offline';
    const wave = calm ? .5 : .5 + .5 * Math.sin((this.phase = (this.phase || 0) + dt * p.hz * TAU));
    const v = this.voice * p.voice, m = this.mic * p.mic;

    // Core and platform
    const lit = p.core + p.breathe * wave + v * .85;
    this.stamp(this.coreGlow, lit, 0, 1 + v * .05);
    this.stamp(this.base, lit * .6);
    this.glow(...CORE, 190 + v * 60, '255,120,10', lit * .3);
    this.glow(...CORE, 210, '255,176,46', p.amber * (.12 + .32 * wave));
    this.arc(...CORE, 126, 0, TAU, 3, p.amber * (.25 + .6 * wave), '255,196,80');

    // Thinking: rotating arcs and a scanning sweep
    if (p.arcs > .004) {
      this.stamp(this.coreRing, p.arcs * .55, still ? 0 : t * .9);
      [[130, 1.4, 1.5, 4], [146, -.9, 1, 2.5], [163, .6, 2.1, 2]].forEach(([r, speed, len, w], i) => {
        const a = still ? i : t * speed + i;
        this.arc(...CORE, r, a, len, w, p.arcs * .85); this.arc(...CORE, r, a + Math.PI, len * .6, w, p.arcs * .5);
      });
      this.arc(...MIC, 118, still ? 0 : -t * 1.3, 1.6, 3, p.arcs * .7);
      if (!still) {
        const c = g.createConicGradient(t * 1.9, ...CORE);
        c.addColorStop(0, 'rgba(255,150,40,0)'); c.addColorStop(.8, 'rgba(255,150,40,0)'); c.addColorStop(1, `rgba(255,150,40,${p.arcs * .3})`);
        g.fillStyle = c; g.beginPath(); g.arc(...CORE, 168, 0, TAU); g.fill();
        const y = 380 + 135 * (.5 + .5 * Math.sin(t * 1.6)), l = g.createLinearGradient(650, 0, 1022, 0);
        l.addColorStop(0, 'rgba(255,150,40,0)'); l.addColorStop(.5, `rgba(255,190,110,${p.arcs * .75})`); l.addColorStop(1, 'rgba(255,150,40,0)');
        g.fillStyle = l; g.fillRect(650, y, 372, 2.5);
      }
    }

    // Listening: rings follow the microphone
    this.stamp(this.micGlow, p.micGlow + m * .6 + v * .2, 0, 1 + m * .04);
    if (p.mic > .004) {
      this.stamp(this.micRing, p.mic * (.25 + m * .75), 0, 1 + m * .06);
      this.stamp(this.coreRing, p.mic * m * .7);
      for (const [r, w, k] of [[108, 3, 1], [120, 2, -.7]]) this.arc(...MIC, r + m * 10, still ? 3.6 : 3.3 + (.5 + .5 * Math.sin(t * k)) * 1.4, 1.5, w, p.mic * (.3 + m * .6));
      this.glow(...MIC, 150 + m * 70, '255,130,20', p.mic * (.08 + m * .3));
      const n = 72;
      g.strokeStyle = `rgba(255,170,70,${p.mic * .85})`; g.lineWidth = 2.4; g.beginPath();
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU - Math.PI / 2;
        if (Math.sin(a) > .75) continue; // leave the TAP TO SPEAK button clear
        const band = mic.bands[Math.floor(Math.abs(i / n - .5) * 2 * (mic.bands.length - 1))] || 0, r = 88 + m * 4, len = 2 + band * 26;
        g.moveTo(MIC[0] + Math.cos(a) * r, MIC[1] + Math.sin(a) * r); g.lineTo(MIC[0] + Math.cos(a) * (r + len), MIC[1] + Math.sin(a) * (r + len));
      }
      g.stroke();
      if (!still) {
        this.wait = (this.wait || 0) - dt;
        if (m > .3 && this.wait <= 0) { this.ripples.push({ r: 90, a: m }); this.wait = .22; }
      }
    }
    this.ripples = this.ripples.filter(q => (q.a -= dt * 1.1) > 0);
    for (const q of this.ripples) { q.r += dt * 130; this.arc(...MIC, q.r, Math.PI * .86, Math.PI * 1.28, 2, q.a * .55); }

    // Speaking: waveforms follow the actual voice audio. While listening, the side waves follow the mic.
    const bars = (list, src, power, mirror) => {
      if (power <= .004) return;
      g.lineWidth = 3.4; g.lineCap = 'round'; g.strokeStyle = `rgba(255,160,50,${power * .9})`; g.beginPath();
      list.forEach(([x, top, bottom], i) => {
        const pos = (mirror ? list.length - 1 - i : i) / (list.length - 1), mid = (top + bottom) / 2;
        const h = (bottom - top) / 2 * (src.bands[Math.floor(pos * (src.bands.length - 1))] || 0) * 1.35 + 1;
        g.moveTo(x, mid - h); g.lineTo(x, mid + h);
      });
      g.stroke();
    };
    bars(WAVES.left, voice, p.voice, true); bars(WAVES.right, voice, p.voice, false); bars(WAVES.assistant, voice, p.voice, false);
    bars(WAVES.left, mic, p.mic, true); bars(WAVES.right, mic, p.mic, false);

    // Particles rising out of the platform
    if (!still && p.dust > .004) for (const d of this.dust) {
      d.age += dt / d.life; if (d.age >= 1) this.mote(d);
      const up = d.age * d.life * d.v * (1 + v), a = Math.sin(Math.min(d.age, 1) * Math.PI) * p.dust;
      g.fillStyle = `rgba(255,178,84,${a})`; g.beginPath();
      g.arc(d.x + (836 - d.x) * d.age * .55 + Math.sin(t + d.w) * 5, d.y - up, d.s, 0, TAU); g.fill();
    }

    // Error: two brief flashes (below the seizure-risk rate), then a steady dim glow
    if (p.red > .004) {
      const e = (now - (this.since || 0)) / 1000, flash = calm || this.state !== 'error' ? 0 : e < .12 ? 1 : e < .3 ? .1 : e < .42 ? .8 : 0;
      this.glow(...CORE, 260, '255,30,10', p.red * .32 + flash * .5); this.arc(...CORE, 126, 0, TAU, 3, p.red * .5 + flash * .4, '255,50,25');
      this.glow(...MIC, 150, '255,30,10', p.red * .16 + flash * .3);
    }
  }

  drawBoot(now, calm) {
    const x = Math.min((now - this.bootAt) / 2000, 1), out = 1 - (1 - x) ** 3;
    if (calm) this.boot.style.opacity = 1 - x;
    else {
      const r = Math.max(0, x - .18) / .82 * 135; // % of stage width: opens outward from the core
      this.boot.style.background = `radial-gradient(circle at 49.94% 24.76%,transparent ${Math.max(0, r - 32)}%,#000 ${r + .1}%)`;
      this.stamp(this.coreGlow, Math.sin(x * Math.PI) * .9);
      this.arc(...CORE, 126, -Math.PI / 2, out * TAU, 4, 1 - x);
      this.arc(...CORE, 60 + out * 900, 0, TAU, 3, (1 - x) * .8);
      this.arc(...MIC, 90, -Math.PI / 2, -out * TAU, 3, 1 - x);
    }
    if (x === 1) { this.bootAt = 0; this.boot.hidden = true; this.booted?.(); }
  }
}
