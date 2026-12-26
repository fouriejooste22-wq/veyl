// Microphone capture, silence detection and voice playback. Both paths expose real audio levels.
const BANDS = 24, SILENT = { level: 0, bands: new Array(BANDS).fill(0) };

class Meter {
  constructor(ctx) {
    this.node = ctx.createAnalyser(); this.node.fftSize = 1024; this.node.smoothingTimeConstant = .6;
    this.time = new Float32Array(1024); this.freq = new Uint8Array(512); this.bands = new Array(BANDS).fill(0);
  }
  rms() { this.node.getFloatTimeDomainData(this.time); let s = 0; for (const v of this.time) s += v * v; return Math.sqrt(s / this.time.length); }
  read(gain) {
    this.node.getByteFrequencyData(this.freq);
    for (let i = 0; i < BANDS; i++) { // log-spaced over the speech range
      const a = Math.floor(2 * 85 ** (i / BANDS)), b = Math.max(a + 1, Math.floor(2 * 85 ** ((i + 1) / BANDS)));
      let s = 0; for (let j = a; j < b; j++) s += this.freq[j];
      this.bands[i] = (s / (b - a) / 255) ** 1.4;
    }
    return { level: Math.min(1, this.rms() * gain), bands: this.bands };
  }
}

export class Sound {
  constructor() { this.muted = false; this.job = 0; }

  /** iPhone: ignore the silent switch, and use the loudspeaker except while recording. */
  route(type) { if (navigator.audioSession) navigator.audioSession.type = type; }

  /** Must run inside a tap or key press so browsers allow playback. */
  unlock() {
    this.route('playback');
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.out = new Meter(this.ctx); this.out.node.connect(this.ctx.destination);
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  micLevels() { return this.in ? this.in.read(7) : SILENT; }
  voiceLevels() { return this.source ? this.out.read(4.5) : SILENT; }

  /** Record until about 1.3 s of silence, or finish(). Resolves with a Blob, or null if nothing was said. */
  async listen() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('This browser can\'t record here. Use Chrome, Edge or Safari on https or localhost.');
    const job = this.recJob = {};
    let stream;
    this.route('play-and-record');
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) {
      if (this.recJob !== job) return null;
      throw new Error(e.name === 'NotFoundError' ? 'No microphone found.' : e.name === 'NotAllowedError' ? 'Microphone blocked. Allow it in your browser\'s site settings.' : 'The microphone could not be opened.');
    }
    if (this.recJob !== job) { stream.getTracks().forEach(t => t.stop()); return null; }
    const src = this.ctx.createMediaStreamSource(stream), meter = new Meter(this.ctx);
    src.connect(meter.node); this.in = meter;
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : {}), chunks = [];
    return new Promise((resolve, reject) => {
      const start = performance.now(); let floor = .02, spoke = 0, quiet = start, keep = false;
      const timer = setInterval(() => {
        const now = performance.now(), v = meter.rms();
        floor = v < floor ? floor * .7 + v * .3 : floor + (v - floor) * .002; // follows room noise
        if (v > Math.max(.012, floor * 2.6)) { spoke += 50; quiet = now; }
        if (spoke >= 200 && now - quiet > 1300) this.finish();
        else if (spoke < 200 && now - start > 8000) this.finish();
        else if (now - start > 60000) this.finish();
      }, 50);
      this.stopRec = k => { keep = k; if (rec.state !== 'inactive') rec.stop(); };
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      const clean = () => { clearInterval(timer); stream.getTracks().forEach(t => t.stop()); src.disconnect(); if (this.in === meter) this.in = null; this.stopRec = null; this.route('playback'); };
      rec.onerror = () => { clean(); reject(new Error('Recording failed.')); };
      rec.onstop = () => { clean(); resolve(keep && spoke >= 100 ? new Blob(chunks, { type: rec.mimeType || type }) : null); };
      rec.start(250);
    });
  }
  finish() { this.stopRec?.(true); }
  cancel() { this.recJob = null; this.stopRec?.(false); }

  /** Speak through Fish Audio, a few sentences at a time so the first words start quickly. */
  async speak(text, fetchAudio, onPart) {
    const job = ++this.job;
    if (this.muted || !text) return;
    this.unlock();
    const parts = split(text), load = i => i < parts.length ? fetchAudio(parts[i]).then(b => this.ctx.decodeAudioData(b)).then(ok => ({ ok }), err => ({ err })) : null;
    const total = parts.join('').length; let next = load(0), said = 0;
    for (let i = 0; i < parts.length; i++) {
      const { ok, err } = await next;
      if (job !== this.job) return;
      if (err) throw err;
      next = load(i + 1);
      onPart(said / total); said += parts[i].length;
      await new Promise(done => {
        const s = this.source = this.ctx.createBufferSource();
        s.buffer = ok; s.connect(this.out.node); s.onended = done; s.start();
      });
      if (job !== this.job) return;
      this.source = null;
    }
  }
  hush() { this.job++; try { this.source?.stop(); } catch { /* already ended */ } this.source = null; }
}

export function split(text, max = 220) {
  const out = [];
  for (let s of text.split(/(?<=[.!?]["')\]]*\s)|(?<=\n)/)) {
    while (s.length > 900) { out.push(s.slice(0, 900)); s = s.slice(900); }
    if (out.length > 1 && out.at(-1).length + s.length <= max || out.length === 1 && out[0].length < 25) out[out.length - 1] += s; else out.push(s);
  }
  return out.map(s => s.trim()).filter(s => /[\p{L}\p{N}]/u.test(s));
}
