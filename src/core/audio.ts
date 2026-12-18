/**
 * Procedural WebAudio sound effects — no audio files.
 * Every sound is built from oscillators and filtered noise so combat has audible weight.
 */
export type SfxName =
  | 'swish' | 'swishHeavy' | 'hit' | 'heavyHit' | 'clang' | 'perfect' | 'block'
  | 'jump' | 'land' | 'dash' | 'wallGrab' | 'pogo'
  | 'ripple' | 'bolt' | 'boltBurst' | 'rising' | 'heal' | 'qi' | 'fizzle'
  | 'hurt' | 'enemyDie' | 'windup' | 'redWarn' | 'shoot' | 'counter'
  | 'gate' | 'roar' | 'shrine' | 'death' | 'slam'
  // posture duel
  | 'postureBreak' | 'deflected' | 'deathblow' | 'mikiri' | 'guardBreak'
  // small foley
  | 'step' | 'skid' | 'scrape' | 'cloth' | 'sheathe' | 'chime';

class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  muted = false;
  private ambGain: GainNode | null = null;
  private chimeTimer = 0;

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 1.5);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startAmbience();
  }

  /** Quiet mountain wind (looping filtered noise with a slow swell) and the odd distant wind chime. */
  private startAmbience() {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.6;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.9;
    const g = c.createGain();
    g.gain.value = 0.05;
    // slow gusts: LFO on gain and on the filter
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09;
    const lfoAmt = c.createGain(); lfoAmt.gain.value = 0.03;
    lfo.connect(lfoAmt); lfoAmt.connect(g.gain);
    const lfo2 = c.createOscillator(); lfo2.frequency.value = 0.13;
    const lfo2Amt = c.createGain(); lfo2Amt.gain.value = 180;
    lfo2.connect(lfo2Amt); lfo2Amt.connect(lp.frequency);
    src.connect(lp); lp.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(); lfo.start(); lfo2.start();
    this.ambGain = g;
    this.chimeTimer = window.setInterval(() => {
      if (Math.random() < 0.45 && document.visibilityState === 'visible') this.play('chime');
    }, 4200);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05);
  }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }

  private env(g: GainNode, t0: number, attack: number, peak: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }

  private osc(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, attack = 0.004) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = c.createGain();
    this.env(g, t, attack, vol, dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  private nz(type: BiquadFilterType, f0: number, f1: number, q: number, dur: number, vol: number, delay = 0, attack = 0.003) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(f1, 10), t + dur);
    const g = c.createGain();
    this.env(g, t, attack, vol, dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t, Math.random() * 0.8);
    src.stop(t + attack + dur + 0.05);
  }

  play(name: SfxName, intensity = 1) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const r = 0.92 + Math.random() * 0.16; // pitch variance so repeats don't fatigue
    const k = intensity;
    switch (name) {
      case 'swish':
        this.nz('bandpass', 3200 * r, 700, 1.4, 0.11, 0.35 * k);
        break;
      case 'swishHeavy':
        this.nz('bandpass', 2400 * r, 300, 1.2, 0.18, 0.5 * k);
        this.osc('sine', 220, 90, 0.15, 0.08 * k);
        break;
      case 'hit':
        this.osc('sine', 170 * r, 55, 0.12, 0.6 * k);
        this.nz('lowpass', 2600, 400, 0.8, 0.09, 0.5 * k);
        this.nz('bandpass', 5000, 2000, 2, 0.04, 0.25 * k);
        break;
      case 'heavyHit':
        this.osc('sine', 130 * r, 40, 0.22, 0.85 * k);
        this.osc('square', 90, 40, 0.12, 0.12 * k);
        this.nz('lowpass', 3000, 300, 0.8, 0.16, 0.7 * k);
        break;
      case 'clang':
      case 'block':
        this.osc('triangle', 1250 * r, 1150, 0.22, 0.25 * k);
        this.osc('square', 1890 * r, 1800, 0.12, 0.05 * k);
        this.osc('triangle', 2630 * r, 2500, 0.18, 0.12 * k);
        this.nz('highpass', 4000, 2500, 0.7, 0.07, 0.4 * k);
        break;
      case 'perfect':
        // Bright bell + metallic crack + low thump: the most important sound in the game.
        this.osc('sine', 1760, 1740, 0.7, 0.32 * k, 0, 0.002);
        this.osc('sine', 2637, 2600, 0.5, 0.18 * k, 0, 0.002);
        this.osc('triangle', 3951, 3900, 0.35, 0.1 * k, 0, 0.002);
        this.osc('triangle', 1320, 1280, 0.25, 0.25 * k);
        this.nz('highpass', 6000, 3000, 0.5, 0.06, 0.6 * k);
        this.osc('sine', 110, 45, 0.25, 0.7 * k);
        break;
      case 'counter':
        this.nz('bandpass', 1800, 200, 1, 0.25, 0.6 * k);
        this.osc('sawtooth', 300, 60, 0.25, 0.12 * k);
        this.osc('sine', 90, 35, 0.3, 0.8 * k);
        break;
      case 'jump':
        this.nz('bandpass', 900 * r, 1800, 1.5, 0.08, 0.12 * k);
        break;
      case 'land':
        this.nz('lowpass', 900, 150, 0.7, 0.08, 0.3 * k);
        break;
      case 'wallGrab':
        this.nz('bandpass', 1400 * r, 600, 2, 0.06, 0.18 * k);
        break;
      case 'dash':
        this.nz('bandpass', 500 * r, 3500, 1, 0.16, 0.35 * k);
        break;
      case 'pogo':
        this.osc('sine', 500 * r, 900, 0.08, 0.2 * k);
        this.nz('highpass', 3000, 2000, 0.8, 0.05, 0.2 * k);
        break;
      case 'ripple':
        this.osc('sine', 75, 32, 0.9, 0.9 * k);
        this.osc('square', 55, 30, 0.3, 0.12 * k);
        this.nz('lowpass', 600, 80, 0.8, 0.9, 0.7 * k);
        for (let i = 0; i < 6; i++) this.nz('bandpass', 1200 + Math.random() * 1500, 600, 3, 0.06, 0.18 * k, 0.05 + i * 0.07);
        break;
      case 'slam':
        this.osc('sine', 90, 30, 0.5, 0.9 * k);
        this.nz('lowpass', 1200, 100, 0.8, 0.4, 0.6 * k);
        break;
      case 'bolt':
        this.osc('sawtooth', 900 * r, 260, 0.18, 0.12 * k);
        this.nz('bandpass', 2600, 800, 1.5, 0.2, 0.3 * k);
        break;
      case 'boltBurst':
        this.nz('lowpass', 2500, 200, 0.7, 0.25, 0.5 * k);
        this.osc('sine', 200, 60, 0.2, 0.4 * k);
        break;
      case 'rising':
        this.nz('bandpass', 400, 3000, 1, 0.3, 0.45 * k);
        this.osc('triangle', 300, 900, 0.25, 0.1 * k);
        break;
      case 'heal':
        [784, 988, 1175, 1568].forEach((f, i) => this.osc('sine', f, f, 0.5, 0.14 * k, i * 0.07));
        break;
      case 'qi':
        this.osc('sine', 1568 * r, 1568, 0.25, 0.1 * k);
        this.osc('sine', 2093 * r, 2093, 0.25, 0.06 * k, 0.04);
        break;
      case 'fizzle':
        this.nz('bandpass', 600, 200, 2, 0.15, 0.2 * k);
        this.osc('square', 140, 90, 0.1, 0.05 * k);
        break;
      case 'hurt':
        this.osc('square', 230 * r, 90, 0.18, 0.18 * k);
        this.osc('sine', 120, 50, 0.2, 0.6 * k);
        this.nz('lowpass', 3000, 400, 0.8, 0.15, 0.5 * k);
        break;
      case 'enemyDie':
        this.nz('lowpass', 2500, 100, 0.7, 0.6, 0.6 * k);
        this.osc('sine', 300, 40, 0.5, 0.4 * k);
        this.osc('triangle', 900, 300, 0.4, 0.08 * k);
        break;
      case 'postureBreak':
        // a cracked bell and a low drop: the stance shatters
        this.osc('triangle', 980 * r, 620, 0.45, 0.28 * k, 0, 0.002);
        this.osc('square', 1470 * r, 900, 0.2, 0.05 * k);
        this.osc('sine', 140, 45, 0.35, 0.7 * k);
        this.nz('bandpass', 2400, 600, 1.2, 0.3, 0.45 * k);
        break;
      case 'deflected':
        // Sen's blade turned aside: a high scrape then a dull knock
        this.nz('highpass', 7000, 3000, 0.9, 0.12, 0.45 * k);
        this.osc('triangle', 1650 * r, 1500, 0.16, 0.22 * k);
        this.osc('sine', 180, 80, 0.14, 0.45 * k);
        break;
      case 'deathblow':
        this.osc('sine', 70, 28, 0.6, 0.95 * k);
        this.nz('lowpass', 4000, 120, 0.7, 0.55, 0.8 * k);
        this.osc('sawtooth', 220, 50, 0.4, 0.14 * k);
        this.osc('sine', 1320, 1300, 0.9, 0.12 * k, 0.05, 0.002);
        break;
      case 'mikiri':
        this.osc('sine', 90, 40, 0.3, 0.9 * k);
        this.nz('lowpass', 1800, 200, 0.8, 0.2, 0.7 * k);
        this.osc('triangle', 2093, 2050, 0.45, 0.22 * k, 0.03, 0.002);
        break;
      case 'guardBreak':
        this.osc('square', 300 * r, 70, 0.3, 0.22 * k);
        this.osc('triangle', 820, 500, 0.3, 0.2 * k);
        this.nz('lowpass', 3500, 200, 0.8, 0.3, 0.6 * k);
        break;
      case 'windup':
        this.osc('sine', 2600 * r, 2500, 0.18, 0.12 * k, 0, 0.002);
        this.osc('sine', 3900 * r, 3800, 0.12, 0.05 * k, 0, 0.002);
        break;
      case 'redWarn':
        this.osc('sawtooth', 160, 150, 0.35, 0.16 * k);
        this.osc('sawtooth', 167, 158, 0.35, 0.12 * k);
        this.nz('bandpass', 700, 500, 3, 0.3, 0.15 * k);
        break;
      case 'shoot':
        this.osc('triangle', 500 * r, 200, 0.15, 0.15 * k);
        this.nz('bandpass', 1500, 500, 1.5, 0.12, 0.2 * k);
        break;
      case 'gate':
        this.osc('sine', 60, 40, 0.8, 0.8 * k);
        this.nz('lowpass', 500, 80, 0.8, 0.7, 0.6 * k);
        this.osc('triangle', 600, 580, 0.6, 0.06 * k);
        break;
      case 'roar':
        this.osc('sawtooth', 110, 60, 1.0, 0.3 * k);
        this.osc('sawtooth', 116, 62, 1.0, 0.25 * k);
        this.nz('lowpass', 900, 200, 0.6, 1.0, 0.5 * k);
        break;
      case 'shrine':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.osc('sine', f, f, 0.9, 0.1 * k, i * 0.09));
        break;
      // ── small foley: quiet, short, lots of variance ──
      case 'step':
        // soft padded footfall: a low thud plus a dry grit tick
        this.nz('lowpass', 420 * r, 120, 0.7, 0.05, 0.13 * k);
        this.nz('bandpass', 2600 * r, 1800, 2.5, 0.025, 0.035 * k, 0.005);
        break;
      case 'skid':
        this.nz('bandpass', 1500 * r, 500, 1.6, 0.16, 0.12 * k);
        this.nz('lowpass', 500, 150, 0.7, 0.1, 0.08 * k);
        break;
      case 'scrape':
        // claws and tail dragging down stone
        this.nz('bandpass', 1900 * r, 1300, 3, 0.09, 0.05 * k);
        break;
      case 'cloth':
        // scarf flap
        this.nz('bandpass', 700 * r, 1400, 0.9, 0.09, 0.07 * k);
        this.nz('bandpass', 1100 * r, 600, 1.2, 0.06, 0.04 * k, 0.05);
        break;
      case 'sheathe':
        // blade settles with a faint ring
        this.nz('highpass', 5000 * r, 3500, 0.7, 0.05, 0.05 * k);
        this.osc('sine', 3520 * r, 3480, 0.35, 0.035 * k, 0.02, 0.002);
        this.osc('sine', 5280 * r, 5200, 0.2, 0.015 * k, 0.02, 0.002);
        break;
      case 'chime': {
        // distant temple wind chime: two or three notes of a pentatonic scale
        const scale = [1047, 1175, 1319, 1568, 1760, 2093];
        const n = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < n; i++) {
          const f = scale[Math.floor(Math.random() * scale.length)];
          this.osc('sine', f, f * 0.998, 1.4, 0.018 * k, i * (0.12 + Math.random() * 0.2), 0.003);
          this.osc('sine', f * 2.76, f * 2.75, 0.5, 0.004 * k, i * 0.15, 0.003);
        }
        break;
      }
      case 'death':
        this.osc('sine', 220, 55, 1.2, 0.5 * k);
        this.nz('lowpass', 1500, 80, 0.7, 1.0, 0.4 * k);
        break;
    }
  }
}

export const sfx = new Sfx();
