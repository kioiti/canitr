export type Sfx =
  | "jump" | "double" | "hit" | "boost" | "spring" | "count" | "go" | "fury" | "furyCharge" | "finish" | "fall" | "land" | "coin"
  | "step" | "dash" | "drop" | "dive" | "landDash" | "ready" | "hatch"
  | "item" | "use" | "zap" | "push" | "stomp" | "tired" | "shield" | "boing" | "over" | "roar"
  | "stumble" | "cue" | "heavyLand" | "dodge" | "dashEnd";

const SAMPLES = ["whoosh", "swoosh", "rush", "swipe", "impact", "thud", "punch", "boom", "power", "phaser", "chime", "bell", "pop"] as const;
type Sample = (typeof SAMPLES)[number];
const raw = new Map<Sample, Promise<ArrayBuffer | null>>();
function fetchSample(k: Sample) {
  let p = raw.get(k);
  if (!p) {
    p = fetch(`/sfx/${k}.ogg`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    raw.set(k, p);
  }
  return p;
}

const DIVE_LINES = ["이얏!", "간다!", "우와아!", "슝!", "야호!"];

export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private sfx: GainNode | null = null;
  private bgm: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private wind: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private musicTimer: number | null = null;
  private step = 0;
  muted = false;
  private bufs = new Map<Sample, AudioBuffer>();
  private rush: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode; hum: OscillatorNode; humGain: GainNode } | null = null;
  private rushLevel = 0;

  constructor() {
    if (typeof window !== "undefined") SAMPLES.forEach((k) => void fetchSample(k));
  }

  /** Plays a recorded CC0 sample; returns false while it is unavailable. */
  private sample(k: Sample, vol: number, rate = 1, delay = 0, max = 0) {
    const b = this.bufs.get(k);
    if (!b) return false;
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    src.connect(g).connect(this.sfx!);
    src.start(t);
    if (max > 0) {
      g.gain.setValueAtTime(vol, t + max * 0.6);
      g.gain.linearRampToValueAtTime(0, t + max);
      src.stop(t + max + 0.02);
    }
    return true;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      comp.connect(ctx.destination);
      this.out = ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.9;
      this.out.connect(comp);
      this.sfx = ctx.createGain();
      this.sfx.gain.value = 1;
      this.sfx.connect(this.out);
      this.bgm = ctx.createGain();
      this.bgm.gain.value = 0.35;
      this.bgm.connect(this.out);
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      for (const k of SAMPLES) {
        void fetchSample(k).then((a) => (a ? ctx.decodeAudioData(a.slice(0)) : null)).then((b) => { if (b) this.bufs.set(k, b); }).catch(() => undefined);
      }
    }
    if (this.ctx.state !== "running") void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m && typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    if (this.out) this.out.gain.value = m ? 0 : 0.9;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol = 0.2, delay = 0, dest: AudioNode = this.sfx!, attack = 0.005) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, f0: number, f1: number, type: BiquadFilterType = "bandpass", delay = 0, q = 1, dest: AudioNode = this.sfx!) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * Math.max(0, 1.9 - dur));
    src.stop(t + dur + 0.02);
  }

  /** Short vocal "hop" using formant filtering. */
  private voice(pitch: number, dur = 0.14, vol = 0.25, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(pitch, t);
    o.frequency.linearRampToValueAtTime(pitch * 1.35, t + dur * 0.6);
    o.frequency.linearRampToValueAtTime(pitch * 1.2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [fr, q] of [[800, 5], [1300, 6], [2600, 8]]) {
      const f = ctx.createBiquadFilter();
      f.type = "bandpass"; f.frequency.value = fr; f.Q.value = q;
      o.connect(f).connect(g);
    }
    g.connect(this.sfx!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** Spoken character line; returns false when no Korean voice is available. */
  private shout(lines: string[]) {
    if (typeof speechSynthesis === "undefined") return false;
    const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith("ko"));
    if (!v) return false;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(lines[Math.floor(Math.random() * lines.length)]);
    u.voice = v;
    u.lang = v.lang;
    u.pitch = 1.8;
    u.rate = 1.35;
    u.volume = 1;
    u.onerror = (e) => { if (e.error !== "interrupted" && e.error !== "canceled" && this.ctx && !this.muted) this.yell(); };
    speechSynthesis.speak(u);
    return true;
  }

  /** Synthetic two-syllable shout used as a fallback. */
  private yell() {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(300, t);
    o.frequency.linearRampToValueAtTime(520, t + 0.12);
    o.frequency.linearRampToValueAtTime(460, t + 0.3);
    o.frequency.linearRampToValueAtTime(340, t + 0.5);
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 7; lg.gain.value = 12;
    lfo.connect(lg).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1.2, t + 0.04);
    g.gain.setValueAtTime(1.0, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    for (const [a, b, q] of [[350, 900, 4], [2400, 1400, 5], [3000, 2800, 6]]) {
      const f = ctx.createBiquadFilter();
      f.type = "bandpass"; f.Q.value = q;
      f.frequency.setValueAtTime(a, t);
      f.frequency.linearRampToValueAtTime(b, t + 0.15);
      o.connect(f).connect(g);
    }
    g.connect(this.sfx!);
    o.start(t); lfo.start(t);
    o.stop(t + 0.55); lfo.stop(t + 0.55);
  }

  play(s: Sfx) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== "running") void this.ctx.resume();
    const v = 0.95 + Math.random() * 0.1;
    switch (s) {
      case "jump":
        this.tone("sine", 260 * v, 720 * v, 0.16, 0.45);
        this.tone("triangle", 520 * v, 1300 * v, 0.12, 0.18);
        this.noise(0.12, 0.25, 600, 2400);
        this.voice(330 * v, 0.13, 0.5);
        break;
      case "double":
        this.tone("sine", 480 * v, 1200 * v, 0.18, 0.4);
        this.tone("triangle", 960, 1900, 0.14, 0.15, 0.03);
        this.noise(0.3, 0.35, 400, 3000, "bandpass", 0, 2);
        this.sample("swoosh", 0.5, 1.2);
        this.voice(420 * v, 0.14, 0.5);
        break;
      case "step":
        this.noise(0.05, 0.12, 900 * v, 400, "lowpass");
        this.tone("sine", 110 * v, 70, 0.05, 0.08);
        break;
      case "land":
        if (!this.sample("thud", 0.45, 1.1 * v)) {
          this.tone("sine", 160, 55, 0.14, 0.5);
          this.noise(0.12, 0.35, 1200, 200, "lowpass");
        }
        break;
      case "heavyLand":
        this.sample("impact", 0.7, 0.9);
        this.tone("sine", 120, 40, 0.25, 0.6);
        this.noise(0.25, 0.4, 900, 150, "lowpass");
        break;
      case "stumble":
        this.sample("punch", 0.6, 0.85);
        this.tone("triangle", 420, 140, 0.3, 0.3);
        this.voice(300, 0.18, 0.45, 0.03);
        break;
      case "cue":
        if (!this.sample("bell", 0.8, 1.5, 0, 0.35)) this.tone("sine", 1568, 1568, 0.15, 0.3);
        this.tone("sine", 2093, 2093, 0.12, 0.2, 0.04);
        break;
      case "dodge":
        this.sample("swoosh", 0.7, 1.3);
        this.tone("sine", 900, 1800, 0.15, 0.2);
        break;
      case "hit":
        this.sample("punch", 0.8, v);
        this.tone("square", 240, 60, 0.3, 0.2);
        this.noise(0.25, 0.5, 2000, 200, "lowpass");
        this.voice(380, 0.2, 0.5, 0.02);
        break;
      case "dash":
        this.sample("whoosh", 0.9, 1.05 * v);
        this.sample("swoosh", 0.5, 0.8, 0.02);
        this.noise(0.4, 0.45, 400, 3200, "bandpass", 0, 1.5);
        this.tone("sine", 180, 520, 0.22, 0.3);
        this.tone("triangle", 520, 1040, 0.18, 0.12, 0.03);
        break;
      case "dashEnd":
        this.noise(0.25, 0.18, 1800, 400, "bandpass", 0, 1.2);
        break;
      case "boost":
        this.sample("rush", 0.9, 1.25, 0, 0.9);
        this.sample("power", 0.45, 1.1);
        this.sample("impact", 0.35, 1.4);
        this.noise(0.7, 0.5, 300, 4500, "bandpass", 0, 1.2);
        this.tone("sawtooth", 200, 1200, 0.4, 0.1);
        this.tone("triangle", 660, 1320, 0.3, 0.22);
        break;
      case "landDash":
        // impact, a bright success chime and a long rush forward
        this.sample("impact", 1, 1);
        this.sample("boom", 0.55, 1.3, 0, 0.5);
        this.tone("sine", 150, 40, 0.3, 0.8);
        this.sample("rush", 1, 1.15, 0.03, 1.1);
        this.sample("whoosh", 0.8, 0.9, 0.05);
        this.sample("chime", 0.7, 1.15, 0.04);
        this.sample("phaser", 0.35, 1.2, 0.02);
        this.noise(0.9, 0.6, 400, 6000, "bandpass", 0.02, 1.2);
        [784, 988, 1319, 1568].forEach((f, i) => this.tone("triangle", f, f, 0.25, 0.28, 0.05 + i * 0.05));
        this.voice(420, 0.2, 0.55, 0.04);
        break;
      case "spring":
        this.sample("rush", 0.9, 1, 0, 1.2);
        this.sample("phaser", 0.4, 1);
        this.tone("sine", 180, 1000, 0.35, 0.5);
        this.tone("triangle", 360, 1400, 0.25, 0.2, 0.05);
        this.noise(0.8, 0.45, 300, 3500, "bandpass", 0, 1.2);
        this.voice(420, 0.25, 0.5, 0.05);
        break;
      case "drop":
        this.noise(1.2, 0.4, 2000, 300, "bandpass", 0, 0.8);
        this.voice(450, 0.25, 0.4);
        break;
      case "dive":
        this.noise(0.5, 0.5, 500, 3000, "bandpass", 0, 1.5);
        if (!this.shout(DIVE_LINES)) this.yell();
        break;
      case "hatch":
        this.tone("square", 90, 60, 0.5, 0.12);
        this.noise(0.6, 0.35, 300, 900, "lowpass");
        this.tone("sine", 120, 50, 0.2, 0.5, 0.5);
        break;
      case "count": this.tone("triangle", 660, 660, 0.25, 0.4); this.tone("sine", 1320, 1320, 0.15, 0.12); break;
      case "go": [880, 1109, 1319].forEach((f) => this.tone("triangle", f, f, 0.6, 0.22)); break;
      case "ready": [988, 1319].forEach((f, i) => this.tone("sine", f, f, 0.2, 0.3, i * 0.1)); break;
      case "furyCharge":
        this.sample("power", 0.6, 0.7, 0, 1.6);
        this.tone("sawtooth", 70, 260, 1.6, 0.12, 0, this.sfx!, 0.3);
        this.tone("sine", 110, 440, 1.6, 0.18, 0, this.sfx!, 0.2);
        this.noise(1.6, 0.35, 150, 2400, "bandpass");
        this.voice(320, 0.25, 0.5);
        break;
      case "fury":
        this.sample("boom", 0.9, 1);
        this.sample("impact", 0.6, 0.8);
        this.sample("rush", 0.7, 0.8, 0.05, 1);
        [300, 450, 600, 900].forEach((f, i) => this.tone("sawtooth", f, f * 1.2, 0.2, 0.15, i * 0.06));
        this.noise(0.8, 0.5, 200, 3000, "lowpass");
        this.voice(300, 0.4, 0.6);
        break;
      case "finish": [523, 659, 784, 1046, 1319].forEach((f, i) => this.tone("triangle", f, f, 0.5, 0.3, i * 0.11)); break;
      case "fall": this.tone("sine", 900, 120, 0.7, 0.35); this.voice(500, 0.4, 0.5); break;
      case "item": this.sample("pop", 0.6); [660, 880, 1320].forEach((f, i) => this.tone("square", f, f, 0.1, 0.1, i * 0.05)); break;
      case "use": this.sample("swipe", 0.6, 1.2, 0, 0.5); this.noise(0.3, 0.4, 800, 3000); this.tone("triangle", 400, 900, 0.2, 0.25); break;
      case "zap": this.noise(0.6, 0.6, 4000, 300, "lowpass"); this.tone("sawtooth", 120, 60, 0.5, 0.2); break;
      case "push": this.sample("thud", 0.6, 1.2); this.tone("sine", 220, 90, 0.15, 0.45); this.noise(0.1, 0.3, 1500, 500); break;
      case "stomp": this.sample("punch", 0.6, 1.3); this.tone("square", 300, 120, 0.15, 0.2); this.tone("sine", 200, 600, 0.15, 0.3, 0.05); break;
      case "tired": this.tone("triangle", 500, 150, 0.8, 0.3); this.noise(0.5, 0.2, 600, 200); break;
      case "shield": this.tone("sine", 600, 1400, 0.3, 0.3); this.tone("sine", 900, 1800, 0.3, 0.15, 0.05); break;
      case "boing": this.tone("sine", 150, 700, 0.25, 0.45); this.tone("sine", 700, 300, 0.2, 0.25, 0.2); break;
      case "over": [440, 370, 311, 220].forEach((f, i) => this.tone("triangle", f, f, 0.35, 0.3, i * 0.2)); break;
      case "roar": this.noise(1.0, 0.6, 500, 100, "lowpass"); this.tone("sawtooth", 110, 55, 0.9, 0.25); break;
      case "coin": this.tone("sine", 1320, 1320, 0.08, 0.25); this.tone("sine", 1760, 1760, 0.25, 0.25, 0.06); this.tone("triangle", 2640, 2640, 0.15, 0.06, 0.06); break;
    }
  }

  /** Continuous wind while falling; level 0..1. */
  private windLevel = 0;
  setWind(level: number) {
    if (!this.ctx || level === this.windLevel) return;
    this.windLevel = level;
    if (!this.wind) {
      if (level <= 0) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 0.7;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.sfx!);
      src.start();
      this.wind = { src, gain, filter };
    }
    const t = this.ctx.currentTime;
    this.wind.gain.gain.setTargetAtTime(level * 0.35, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(400 + level * 1200, t, 0.15);
  }

  /** Continuous rushing air while dashing; level 0..1. */
  setRush(level: number) {
    if (!this.ctx || level === this.rushLevel) return;
    this.rushLevel = level;
    if (!this.rush) {
      if (level <= 0) return;
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 1.1;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.sfx!);
      const hum = ctx.createOscillator();
      hum.type = "triangle";
      const humGain = ctx.createGain();
      humGain.gain.value = 0;
      hum.connect(humGain).connect(this.sfx!);
      src.start();
      hum.start();
      this.rush = { src, gain, filter, hum, humGain };
    }
    const t = this.ctx.currentTime;
    this.rush.gain.gain.setTargetAtTime(level * 0.22, t, 0.08);
    this.rush.filter.frequency.setTargetAtTime(900 + level * 1800, t, 0.12);
    this.rush.hum.frequency.setTargetAtTime(110 + level * 90, t, 0.12);
    this.rush.humGain.gain.setTargetAtTime(level * 0.05, t, 0.08);
  }

  startMusic() {
    this.stopMusic();
    if (!this.ctx) return;
    const melody = [0, 4, 7, 12, 7, 4, 9, 7, 5, 9, 12, 9, 7, 11, 14, 11];
    const bass = [0, 0, 5, 5, 7, 7, 0, 0];
    const b = this.bgm!;
    this.musicTimer = window.setInterval(() => {
      if (this.muted || !this.ctx) return;
      const i = this.step++;
      const n = melody[i % melody.length];
      const f = 392 * Math.pow(2, n / 12);
      if (i % 2 === 0 || i % 8 === 5) this.tone("triangle", f, f, 0.16, 0.18, 0, b);
      if (i % 4 === 0) {
        const bf = 98 * Math.pow(2, bass[(i / 4) % bass.length] / 12);
        this.tone("triangle", bf, bf, 0.25, 0.3, 0, b);
        this.tone("sine", 140, 45, 0.12, 0.4, 0, b);
      }
      if (i % 4 === 2) this.noise(0.08, 0.15, 3000, 1500, "highpass", 0, 1, b);
    }, 140);
  }

  stopMusic() {
    if (this.musicTimer !== null) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  dispose() {
    this.stopMusic();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    this.wind?.src.stop();
    this.wind = null;
    this.rush?.src.stop();
    this.rush?.hum.stop();
    this.rush = null;
    void this.ctx?.close();
    this.ctx = null;
  }
}
