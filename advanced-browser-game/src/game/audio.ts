/** All sound is synthesised: a plucked lyre, wind, frame drum and effects. */
const SCALE = [0, 1, 4, 5, 7, 8, 10]; // Phrygian dominant
const ROOTS = [0, 2, -3, -5, 1, -2];

export class Sound {
  private ctx?: AudioContext;
  private master!: GainNode;
  private wet!: GainNode;
  private music!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private heatGain!: GainNode;
  private string!: AudioBuffer;
  private noise!: AudioBuffer;
  private next = 0;
  private step = 0;
  private walk = 7;
  private level = 0;
  private coinRun = 0;
  private coinAt = 0;
  muted = false;
  playing = false;

  /** Must be called from a user gesture. */
  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const sr = ctx.sampleRate;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, sr * 2, sr);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // Karplus–Strong string at 220 Hz, re-pitched by playback rate
    this.string = ctx.createBuffer(1, sr * 2.4, sr);
    const sd = this.string.getChannelData(0);
    const period = Math.round(sr / 220);
    let prev = 0;
    for (let i = 0; i < period; i++) {
      prev = prev * 0.45 + (Math.random() * 2 - 1) * 0.55;
      sd[i] = prev;
    }
    for (let i = period; i < sd.length; i++) sd[i] = (sd[i - period] * 0.5 + sd[i - period + 1] * 0.5) * 0.9965;

    const ir = ctx.createBuffer(2, sr * 2.6, sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2);
    }
    const rev = ctx.createConvolver();
    rev.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.35;
    this.wet.connect(rev).connect(this.master);

    this.music = ctx.createGain();
    this.music.gain.value = 0.55;
    this.music.connect(this.master);
    this.music.connect(this.wet);

    const loop = (type: BiquadFilterType, f: number, q: number) => {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      s.connect(fl).connect(g).connect(this.master);
      s.start();
      return { fl, g };
    };
    const w = loop("bandpass", 420, 0.6);
    this.windFilter = w.fl;
    this.windGain = w.g;
    this.heatGain = loop("highpass", 3200, 0.4).g;
    this.next = ctx.currentTime + 0.1;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  suspend(on: boolean) {
    if (!this.ctx) return;
    void (on ? this.ctx.suspend() : this.ctx.resume());
  }

  setLevel(i: number) {
    this.level = i;
  }

  private pluck(semi: number, at: number, gain: number, dest: AudioNode = this.music) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.string;
    s.playbackRate.value = Math.pow(2, semi / 12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    s.connect(g).connect(dest);
    s.start(at);
  }

  private note(deg: number) {
    const o = Math.floor(deg / 7);
    return SCALE[((deg % 7) + 7) % 7] + o * 12 + ROOTS[this.level % 6];
  }

  /** Called every frame: schedules music and shapes the wind. */
  tick(speed: number, low: number, heat: number) {
    if (!this.ctx || this.ctx.state !== "running") return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.03 + speed * 0.0016 + low * 0.1, now, 0.15);
    this.windFilter.frequency.setTargetAtTime(280 + speed * 9 - low * 60, now, 0.15);
    this.heatGain.gain.setTargetAtTime(heat * 0.035, now, 0.1);
    if (this.next < now - 0.5) this.next = now + 0.05;
    const beat = 60 / (this.playing ? 92 + Math.min(this.level, 8) * 6 : 66) / 2;
    while (this.next < now + 0.15) {
      const s = this.step++;
      const bar = s % 8;
      const t = this.next + (Math.random() - 0.5) * 0.008;
      if (bar === 0) {
        const r = [0, 3, 1, 4][Math.floor(s / 8) % 4];
        this.pluck(this.note(r) - 12, t, 0.75);
        this.pluck(this.note(r + 4) - 12, t + 0.03, 0.4);
      }
      if (this.playing ? Math.random() < 0.78 : s % 2 === 0 && Math.random() < 0.7) {
        this.walk = Math.max(3, Math.min(15, this.walk + [-2, -1, -1, 1, 1, 2, 3, -3][Math.floor(Math.random() * 8)]));
        this.pluck(this.note(this.walk), t, bar % 4 === 0 ? 0.42 : 0.26);
      }
      if (this.playing && this.level > 0) {
        if (bar === 0 || bar === 3 || (this.level > 2 && bar === 6)) this.drum(t, 0.5);
        else if (this.level > 1) this.tap(t, bar % 2 ? 0.05 : 0.09);
      }
      this.next += beat;
    }
  }

  private drum(at: number, g0: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(120, at);
    o.frequency.exponentialRampToValueAtTime(52, at + 0.14);
    g.gain.setValueAtTime(g0, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.4);
    o.connect(g).connect(this.master);
    o.start(at);
    o.stop(at + 0.45);
  }

  private tap(at: number, gain: number) {
    this.burst(at, 0.06, 2600, gain, "bandpass");
  }

  private burst(at: number, dur: number, freq: number, gain: number, type: BiquadFilterType, end = freq) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, end), at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    s.connect(f).connect(g);
    g.connect(this.master);
    g.connect(this.wet);
    s.start(at, Math.random());
    s.stop(at + dur + 0.05);
  }

  private fx(fn: (now: number) => void) {
    if (this.ctx && this.ctx.state === "running") fn(this.ctx.currentTime);
  }

  coin() {
    this.fx((n) => {
      this.coinRun = n - this.coinAt < 0.8 ? Math.min(this.coinRun + 1, 14) : 0;
      this.coinAt = n;
      this.pluck(this.note(7 + this.coinRun) + 12, n, 0.5);
      this.pluck(this.note(7 + this.coinRun) + 24, n + 0.02, 0.16);
    });
  }
  comb() {
    this.fx((n) => [0, 4, 7, 11].forEach((d, i) => this.pluck(this.note(d) + 12, n + i * 0.06, 0.5)));
  }
  close() {
    this.fx((n) => this.burst(n, 0.28, 900, 0.3, "bandpass", 3600));
  }
  roll() {
    this.fx((n) => this.burst(n, 0.5, 500, 0.45, "bandpass", 2400));
  }
  crash() {
    this.fx((n) => {
      this.drum(n, 1);
      this.burst(n, 0.6, 1800, 0.7, "lowpass", 120);
      for (let i = 0; i < 5; i++) this.burst(n + 0.08 + i * 0.07 * Math.random() * 2, 0.08, 1200 + Math.random() * 1500, 0.2, "bandpass");
    });
  }
  thunder() {
    this.fx((n) => {
      this.burst(n, 0.18, 6000, 0.6, "highpass", 2000);
      this.burst(n + 0.03, 1.9, 700, 0.8, "lowpass", 60);
    });
  }
  rumble() {
    this.fx((n) => this.burst(n, 1.5, 320, 0.5, "lowpass", 90));
  }
  splash() {
    this.fx((n) => {
      this.burst(n, 1.4, 2800, 0.7, "lowpass", 200);
      this.drum(n, 0.8);
    });
  }
  level_up() {
    this.fx((n) => [0, 2, 4, 7, 9, 11, 14].forEach((d, i) => this.pluck(this.note(d) + (i > 4 ? 12 : 0), n + i * 0.075, 0.6)));
  }
}
