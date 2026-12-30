/** Sounds that have to be heard over a great blow, or a fight. */
const LOUD: Partial<Record<SfxName, number>> = { warnThrust: 2.1, warnGrab: 1.6, plates: 2.4, ribbon: 2, straw: 2.2, anklets: 2.8, claw: 2.2, yelp: 2.4, scales: 1.3 };

/**
 * WebAudio sound effects: synthesized layers (oscillators and filtered noise) plus a small set of
 * recorded CC0 blade samples (public/sfx, see public/sfx/LICENSE.txt) for the metal of sword on sword.
 *
 * How the combat sounds are built (layering, as in action-game sound design):
 *  - transient: the instant of contact (a sample's crack, or a high noise tick), always on the hit frame;
 *  - body: a metal ring for blade on blade, a wet squelch for blade on flesh;
 *  - weight: a low sine thump under anything that should feel heavy.
 * Every hit picks a different take (round-robin, never the same twice in a row) at a slightly
 * different pitch, so repeated deflects don't fatigue. Deflects in a chain step up in pitch.
 */
export type SfxName =
  | 'swish' | 'swishHeavy' | 'hit' | 'heavyHit' | 'clang' | 'perfect' | 'block'
  | 'jump' | 'land' | 'dash' | 'wallGrab' | 'pogo'
  | 'wood' | 'split' | 'knife' | 'stick' | 'puff' | 'smoke' | 'cough' | 'fuse' | 'clay' | 'cork' | 'drink' | 'rest'
  | 'roots' | 'lift' | 'frost' | 'shatter' | 'gust'
  // the coast
  | 'splash' | 'surge' | 'spout' | 'bubble' | 'bell' | 'chain' | 'veil'
  | 'sign' | 'inhale' | 'fireBlow' | 'fireBoom'
  | 'ripple' | 'bolt' | 'boltBurst' | 'rising' | 'heal' | 'chakra' | 'fizzle'
  | 'hurt' | 'enemyDie' | 'windup' | 'redWarn' | 'warnThrust' | 'warnSweep' | 'warnGrab' | 'alert' | 'shoot' | 'counter'
  | 'gate' | 'roar' | 'shrine' | 'death' | 'slam'
  // what a level gives back
  | 'voice' | 'coin' | 'pran' | 'relic' | 'pot'
  // the small ones: a bat's cry, a thief's laugh, claws and wooden jaws, a scorpion, strings cut
  | 'horn' | 'trumpet' | 'drum' | 'cheer' | 'arrows'
  | 'squeak' | 'giggle' | 'clack' | 'hiss' | 'twang'
  // the werewolf
  | 'howl' | 'growl' | 'bite' | 'sandRake' | 'snarl' | 'thunder' | 'zap' | 'crackle'
  // posture duel
  | 'postureBreak' | 'deflected' | 'deathblow' | 'mikiri' | 'guardBreak'
  // the jump counter: the blow itself, and what each of them is made of (combat/jumpCounter)
  | 'stomp' | 'oof' | 'plates' | 'ribbon' | 'straw' | 'anklets' | 'scales' | 'claw' | 'yelp'
  // small foley
  | 'step' | 'skid' | 'scrape' | 'cloth' | 'sheathe' | 'slide' | 'draw' | 'chime'
  // blood and the grappling hook
  | 'flesh' | 'fleshHeavy' | 'spurt' | 'kill' | 'hookThrow' | 'hookCatch' | 'hookZip';

/** Recorded takes, by role. Files are trimmed, peak-normalized mono WAVs. */
const SAMPLE_SETS = {
  // brightest, longest-ringing clashes: the perfect deflect "kin"
  deflect: ['clash_3', 'clash_9', 'clash_2', 'clash_7', 'clash_1'],
  // the same family played lower and darker for an imperfect block
  block: ['clash_10', 'clash_5', 'clash_8', 'clash_1'],
  // an enemy's guard turning Sen's blade
  guard: ['clash_4', 'clash_6', 'clash_5', 'clash_8'],
  // short blade-on-blade cuts layered into hits
  cut: ['swing_2', 'swing_5', 'swing_6', 'swing_8'],
  // swells: whooshes for swings
  whoosh: ['swing_3', 'swing_4', 'swing_7', 'swing_1'],
} as const;
type SampleSet = keyof typeof SAMPLE_SETS;

class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  muted = false;
  private ambGain: GainNode | null = null;
  private chimeTimer = 0;
  private buffers = new Map<string, { buf: AudioBuffer; onset: number }>();
  private lastPick = new Map<SampleSet, string>();
  private chain = 0;
  private lastDeflectAt = -10;

  /** The browser keeps sound off until a key, click or tap; a controller button does not count. */
  get locked() { return !this.ctx || this.ctx.state === 'suspended'; }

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
    void this.loadSamples();
  }

  private async loadSamples() {
    const names = new Set<string>(Object.values(SAMPLE_SETS).flat());
    await Promise.all([...names].map(async (n) => {
      try {
        const res = await fetch(new URL(`sfx/${n}.wav`, document.baseURI).href);
        if (!res.ok) return;
        const buf = await this.ctx!.decodeAudioData(await res.arrayBuffer());
        // onset: start just before the first loud moment, so a swell doesn't arrive late
        const d = buf.getChannelData(0);
        let peak = 0;
        for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
        let i0 = 0;
        while (i0 < d.length && Math.abs(d[i0]) < peak * 0.35) i0++;
        this.buffers.set(n, { buf, onset: Math.max(0, i0 / buf.sampleRate - 0.045) });
      } catch { /* missing or undecodable: the synth layers still play */ }
    }));
  }

  /**
   * One recorded take from a set: never the take played last, at `rate` (pitch) with a little variance,
   * optionally through a filter. Returns false if no samples are loaded (the synth carries the sound).
   */
  private sample(set: SampleSet, rate: number, vol: number, opts: { delay?: number; lp?: number; hp?: number; fromOnset?: boolean; maxDur?: number } = {}) {
    const c = this.ctx!;
    const pool = SAMPLE_SETS[set].filter((n) => this.buffers.has(n));
    if (!pool.length) return false;
    const last = this.lastPick.get(set);
    const options = pool.length > 1 ? pool.filter((n) => n !== last) : pool;
    const name = options[Math.floor(Math.random() * options.length)];
    this.lastPick.set(set, name);
    const { buf, onset } = this.buffers.get(name)!;
    const t = c.currentTime + (opts.delay ?? 0);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    let node: AudioNode = src;
    if (opts.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opts.lp; f.Q.value = 0.7; node.connect(f); node = f; }
    if (opts.hp) { const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = opts.hp; f.Q.value = 0.7; node.connect(f); node = f; }
    const g = c.createGain();
    g.gain.value = vol;
    if (opts.maxDur) {
      g.gain.setValueAtTime(vol, t + opts.maxDur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + opts.maxDur);
    }
    node.connect(g); g.connect(this.master);
    src.start(t, opts.fromOnset ? onset : 0);
    if (opts.maxDur) src.stop(t + opts.maxDur + 0.02);
    return true;
  }

  /** Wet layer: a blade through flesh. A falling squelch, a soft body thud and a few droplet ticks. */
  private wet(k: number, heavy: boolean) {
    const r = 0.9 + Math.random() * 0.2;
    this.nz('bandpass', (heavy ? 1500 : 1900) * r, heavy ? 260 : 380, 1.6, heavy ? 0.17 : 0.11, (heavy ? 1.7 : 1.25) * k, 0, 0.002);
    this.nz('lowpass', 700 * r, 120, 0.9, heavy ? 0.14 : 0.09, (heavy ? 0.85 : 0.55) * k, 0.006);
    const drops = heavy ? 4 : 2;
    for (let i = 0; i < drops; i++) {
      this.nz('bandpass', 1400 + Math.random() * 1800, 700, 4, 0.03, 0.3 * k, 0.04 + Math.random() * 0.14, 0.002);
    }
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

  /** 1: here, by him. Less: someone else's noise, over there (battle/sides) */
  far = 1;
  play(name: SfxName, intensity = 1) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const r = 0.92 + Math.random() * 0.16; // pitch variance so repeats don't fatigue
    const k = intensity * this.far * (LOUD[name] ?? 1);
    if (k < 0.02) return;
    switch (name) {
      case 'swish':
        this.sample('whoosh', 1.35, 0.32 * k, { fromOnset: true, lp: 5000, maxDur: 0.22 });
        this.nz('bandpass', 3200 * r, 700, 1.4, 0.11, 0.3 * k);
        break;
      case 'swishHeavy':
        this.sample('whoosh', 1.0, 0.42 * k, { fromOnset: true, lp: 4000, maxDur: 0.3 });
        this.nz('bandpass', 2400 * r, 300, 1.2, 0.18, 0.42 * k);
        this.osc('sine', 220, 90, 0.15, 0.08 * k);
        break;
      case 'hit':
        // dry (the blade) + wet (the flesh) + weight
        this.sample('cut', 1.15, 0.28 * k, { hp: 1200, maxDur: 0.16 });
        this.osc('sine', 170 * r, 55, 0.1, 0.5 * k);
        this.nz('bandpass', 5200, 2200, 2, 0.035, 0.22 * k);
        this.wet(k, false);
        break;
      case 'heavyHit':
        this.sample('cut', 0.9, 0.36 * k, { hp: 800, maxDur: 0.22 });
        this.osc('sine', 130 * r, 40, 0.22, 0.85 * k);
        this.osc('square', 90, 40, 0.12, 0.1 * k);
        this.nz('lowpass', 3000, 300, 0.8, 0.14, 0.5 * k);
        this.wet(k, true);
        break;
      case 'flesh':
        this.wet(k, false);
        break;
      case 'fleshHeavy':
        this.wet(k, true);
        break;
      case 'spurt':
        // the fountain after a deathblow: a pressurized hiss that sputters out
        for (let i = 0; i < 3; i++) this.nz('bandpass', (2600 + i * 500) * r, 900, 1.2, 0.32 - i * 0.06, (0.85 - i * 0.2) * k, i * 0.11, 0.01);
        this.nz('lowpass', 900, 200, 0.8, 0.25, 0.4 * k, 0.02);
        break;
      case 'kill':
        // the last cut: heavy wet layer, a body drop and a short low swell
        this.wet(k, true);
        this.osc('sine', 85 * r, 32, 0.45, 0.7 * k, 0.02);
        this.nz('lowpass', 600, 90, 0.8, 0.35, 0.35 * k, 0.18);   // body hits the ground
        break;
      case 'hookThrow':
        // chain paying out: a quick rising whir with metal ticks
        this.nz('bandpass', 900 * r, 3200, 1.6, 0.16, 0.22 * k);
        for (let i = 0; i < 4; i++) this.nz('highpass', 5200 + i * 300, 4000, 3, 0.015, 0.06 * k, 0.02 + i * 0.035, 0.001);
        break;
      case 'hookCatch':
        // claw bites wood/stone: a hard tick and a small ring
        this.nz('bandpass', 3800 * r, 1800, 2, 0.04, 0.7 * k, 0, 0.001);
        this.osc('triangle', 2400 * r, 2300, 0.16, 0.12 * k, 0, 0.002);
        this.osc('sine', 260, 120, 0.08, 0.3 * k);
        break;
      case 'hookZip':
        // reeled in: rushing air and the rope's taut hum
        this.nz('bandpass', 600 * r, 2600, 0.8, 0.3, 0.75 * k);
        this.osc('sawtooth', 140 * r, 260, 0.28, 0.06 * k);
        break;
      case 'clang': {
        // Sen's cut meets a raised guard: a mid, shorter clash
        const s = this.sample('guard', 0.95, 0.55 * k, { maxDur: 0.3 });
        this.osc('triangle', 1250 * r, 1150, 0.18, (s ? 0.1 : 0.25) * k);
        this.osc('triangle', 2630 * r, 2500, 0.14, (s ? 0.05 : 0.12) * k);
        this.nz('highpass', 4000, 2500, 0.7, 0.05, 0.3 * k);
        break;
      }
      case 'block': {
        // imperfect deflect: the same metal, lower, darker, damped; a heavier thump (it cost you)
        const s = this.sample('block', 0.78, 0.6 * k, { lp: 3200, maxDur: 0.22 });
        this.osc('triangle', 980 * r, 900, 0.14, (s ? 0.08 : 0.25) * k);
        this.osc('square', 1490 * r, 1400, 0.08, 0.03 * k);
        this.osc('sine', 150 * r, 60, 0.14, 0.5 * k);
        this.nz('bandpass', 1800, 900, 1.2, 0.05, 0.25 * k);
        break;
      }
      case 'perfect': {
        // The most important sound in the game: a bright, clean "kin".
        //  crack (sample transient) + inharmonic bell partials + low thump, pitched up a step per
        //  deflect in a chain so a full string of deflects rises like a phrase.
        const now = this.ctx.currentTime;
        this.chain = now - this.lastDeflectAt < 1.4 ? Math.min(this.chain + 1, 5) : 0;
        this.lastDeflectAt = now;
        const step = Math.pow(2, [0, 2, 4, 5, 7, 9][this.chain] / 12);
        const s = this.sample('deflect', 1.12 * step, 0.85 * k, { hp: 700 });
        const b = 1760 * step;
        // bell partials at inharmonic ratios (1, 2.76, 5.4): metal, not a musical note
        this.osc('sine', b, b * 0.995, 0.75, (s ? 0.18 : 0.32) * k, 0, 0.002);
        this.osc('sine', b * 1.5, b * 1.49, 0.45, 0.1 * k, 0, 0.002);
        this.osc('sine', b * 2.76, b * 2.74, 0.3, 0.06 * k, 0, 0.002);
        this.nz('highpass', 7000, 3500, 0.5, 0.04, (s ? 0.3 : 0.6) * k);
        this.osc('sine', 110, 45, 0.22, 0.65 * k);
        break;
      }
      case 'counter':
        this.nz('bandpass', 1800, 200, 1, 0.25, 0.6 * k);
        this.osc('sawtooth', 300, 60, 0.25, 0.12 * k);
        this.osc('sine', 90, 35, 0.3, 0.8 * k);
        break;
      case 'voice': // someone muttering: a syllable's worth of throat, k = pitch
        this.osc('sawtooth', 128 * k * r, 112 * k * r, 0.055, 0.045, 0, 0.008);
        this.nz('bandpass', (620 + Math.random() * 700) * k, 480 * k, 5, 0.05, 0.1, 0, 0.008);
        this.osc('triangle', 256 * k * r, 236 * k, 0.05, 0.07, 0, 0.008);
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
      case 'sign': { // palms struck together, and a bell a step higher each time (k = 1, 1.25, 1.5, 1.75)
        const f = 392 * Math.pow(2, (k - 1) * 4 * 3 / 12);
        this.nz('bandpass', 1900 * r, 900, 1.6, 0.045, 0.55);
        this.osc('triangle', f, f, 0.4, 0.13);
        this.osc('sine', f * 2.01, f * 2, 0.55, 0.08, 0.01);
        this.osc('sine', 120, 70, 0.09, 0.3);
        break;
      }
      case 'wood': // a blade on hide and boards
        this.osc('sine', 210 * r, 92, 0.12, 0.7 * k);
        this.osc('triangle', 430 * r, 300, 0.07, 0.24 * k, 0.002, 0.002);
        this.nz('bandpass', 950 * r, 420, 1.2, 0.07, 0.55 * k);
        break;
      case 'split': // boards driven apart: the crack, the tear, the pieces coming down
        this.nz('highpass', 2600, 1200, 0.7, 0.07, 0.9 * k);
        this.osc('sine', 190, 48, 0.28, 0.85 * k);
        for (const d of [0, 0.035, 0.08]) { this.nz('bandpass', 1500 * r - d * 6000, 500, 2, 0.08, 0.6 * k, d); this.osc('square', 320 * r - d * 900, 150, 0.06, 0.12 * k, d, 0.002); }
        for (const d of [0.34, 0.45, 0.62]) { this.osc('triangle', 300 + Math.random() * 180, 220, 0.06, 0.13 * k, d, 0.002); this.nz('bandpass', 1000, 600, 2, 0.04, 0.16 * k, d); }
        break;
      case 'knife': // three thin blades leaving the hand, one after another
        for (let i = 0; i < 3; i++) { this.nz('bandpass', 2600 * r + i * 500, 6200, 2.4, 0.11, 0.3 * k, i * 0.022, 0.012); this.osc('sine', 4100 * r + i * 420, 3300, 0.16, 0.03 * k, i * 0.022, 0.002); }
        break;
      case 'stick': // a point going into wood
        this.osc('sine', 260 * r, 90, 0.08, 0.5 * k);
        this.nz('bandpass', 1500, 700, 1.4, 0.05, 0.4 * k);
        this.osc('triangle', 1250 * r, 1180, 0.12, 0.05 * k, 0.01, 0.002);
        break;
      case 'puff': // a breath down a tube
        this.nz('bandpass', 900, 1700, 3, 0.09, 0.5 * k, 0, 0.006);
        this.osc('sine', 330, 210, 0.09, 0.22 * k);
        this.nz('highpass', 4200, 2600, 0.7, 0.14, 0.1 * k, 0.03, 0.02);
        break;
      case 'smoke': // a crack, then a long soft rush
        this.nz('lowpass', 5200, 500, 0.7, 0.12, 0.8 * k);
        this.osc('sine', 170, 42, 0.3, 0.75 * k);
        this.nz('bandpass', 700, 260, 0.7, 1.3, 0.34 * k, 0.04, 0.14);
        this.nz('highpass', 3000, 1600, 0.6, 0.9, 0.09 * k, 0.05, 0.2);
        break;
      case 'horn': // a long brass war horn, rising to its note
        for (const [f, v] of [[116, 0.3], [174, 0.2], [233, 0.13], [349, 0.06]] as const) { this.osc('sawtooth', f * 0.84, f, 1.7, v * k, 0, 0.18); this.osc('triangle', f * 0.845, f * 1.004, 1.8, v * k, 0.02, 0.2); }
        this.nz('bandpass', 500, 900, 1.2, 1.4, 0.07 * k, 0, 0.2);
        break;
      case 'trumpet': // an elephant: a torn brass scream, up and over, with a rumble under it
        for (const [f, v] of [[310, 0.2], [466, 0.16], [628, 0.12], [940, 0.06]] as const) { this.osc('sawtooth', f * 0.7, f * 1.25 * r, 0.34, v * k, 0, 0.05); this.osc('sawtooth', f * 1.25, f * 0.8, 0.75, v * k, 0.3, 0.02); }
        this.nz('bandpass', 1400, 2300, 1.4, 1.0, 0.24 * k, 0, 0.05); this.osc('sine', 62, 40, 1.1, 0.4 * k, 0, 0.05);
        break;
      case 'drum': // the great kettledrums
        this.osc('sine', 104 * r, 46, 0.42, 0.75 * k, 0, 0.002);
        this.osc('triangle', 190 * r, 80, 0.12, 0.2 * k, 0, 0.001);
        this.nz('lowpass', 900, 120, 0.8, 0.12, 0.3 * k);
        break;
      case 'cheer': // many men at once
        for (let i = 0; i < 9; i++) { const f = 150 + i * 23 + Math.random() * 30; this.osc('sawtooth', f, f * (1.25 + Math.random() * 0.2), 0.75 + Math.random() * 0.4, 0.035 * k, Math.random() * 0.16, 0.12); }
        this.nz('bandpass', 700, 1150, 1.1, 1.0, 0.42 * k, 0, 0.16); this.nz('bandpass', 1500, 2100, 2, 0.8, 0.13 * k, 0.05, 0.2);
        break;
      case 'arrows': // a flight of them, coming down
        this.nz('bandpass', 5200, 1500, 3, 0.75, 0.32 * k, 0, 0.3); this.osc('sine', 2300, 900, 0.7, 0.03 * k, 0.05, 0.3);
        break;
      case 'squeak':
        for (const d of [0, 0.07, 0.12]) this.osc('triangle', 2900 * r - d * 3000, 4100 * r - d * 5000, 0.05, 0.09 * k, d, 0.003);
        this.nz('bandpass', 5200, 3600, 4, 0.1, 0.06 * k);
        break;
      case 'giggle':
        for (let i = 0; i < 5; i++) { const f = (620 + (i % 2) * 190 - i * 28) * r; this.osc('square', f, f * 1.35, 0.05, 0.045 * k, i * 0.075, 0.006); this.osc('sine', f, f * 1.35, 0.06, 0.12 * k, i * 0.075, 0.006); }
        break;
      case 'clack':
        this.osc('triangle', 1150 * r, 620, 0.035, 0.3 * k, 0, 0.001);
        this.nz('bandpass', 2300 * r, 1300, 2, 0.03, 0.4 * k, 0, 0.001);
        break;
      case 'hiss':
        this.nz('highpass', 3600 * r, 5200, 0.8, 0.38, 0.13 * k, 0, 0.05);
        this.nz('bandpass', 2100, 1500, 5, 0.3, 0.1 * k, 0.03, 0.05);
        break;
      case 'twang':
        for (let i = 0; i < 4; i++) this.osc('triangle', (520 + i * 170) * r, (380 + i * 120) * r, 0.28, 0.13 * k, i * 0.018, 0.001);
        this.nz('highpass', 3800, 2400, 1, 0.05, 0.3 * k, 0, 0.001);
        break;
      case 'cough':
        for (const d of [0, 0.17]) { this.nz('bandpass', 620 * r, 340, 1.8, 0.1, 0.3 * k, d, 0.006); this.osc('sawtooth', 165 * r, 100, 0.08, 0.09 * k, d, 0.004); }
        break;
      case 'fuse':
        this.nz('highpass', 4200 * r, 6800, 0.9, 0.4, 0.13 * k, 0, 0.03);
        this.nz('bandpass', 2400, 3600, 2, 0.06, 0.2 * k);
        break;
      case 'clay':
        this.osc('triangle', 620 * r, 440, 0.09, 0.28 * k);
        this.osc('sine', 1310 * r, 1240, 0.12, 0.08 * k, 0.004, 0.002);
        this.nz('bandpass', 1800, 900, 1.5, 0.04, 0.24 * k);
        break;
      case 'cork':
        this.osc('sine', 340, 820, 0.05, 0.28 * k);
        this.nz('bandpass', 1400, 2200, 2, 0.03, 0.16 * k);
        break;
      case 'drink':
        this.osc('sine', 210 * r, 430, 0.07, 0.24 * k, 0, 0.01);
        this.osc('sine', 190 * r, 390, 0.07, 0.2 * k, 0.1, 0.01);
        break;
      case 'rest': // the fire takes a breath, and a low bowl is struck
        this.nz('lowpass', 300, 1900, 0.7, 0.7, 0.4 * k, 0, 0.2);
        [196, 294, 392, 494, 588].forEach((f, i) => this.osc('sine', f, f, 2.4 - i * 0.25, 0.13 * k / (1 + i * 0.35), 0.06 + i * 0.07, 0.02));
        break;
      case 'roots': // earth torn open, and wood creaking as it tightens
        this.osc('sine', 82, 34, 0.6, 0.75 * k);
        this.nz('lowpass', 900, 120, 0.8, 0.55, 0.6 * k);
        for (let i = 0; i < 7; i++) { this.nz('bandpass', 500 + Math.random() * 900, 260, 6, 0.05, 0.4 * k, 0.04 + i * 0.06 + Math.random() * 0.03); this.osc('sawtooth', 130 + i * 14, 90 + i * 9, 0.05, 0.045 * k, 0.05 + i * 0.065); }
        break;
      case 'lift': // the weight goes out of things: a low hum sliding up
        this.osc('sine', 58, 176, 0.7, 0.5 * k, 0, 0.08);
        this.osc('triangle', 116, 349, 0.75, 0.16 * k, 0.03, 0.1);
        this.osc('sine', 523, 1046, 0.8, 0.05 * k, 0.1, 0.2);
        this.nz('bandpass', 300, 1500, 1.4, 0.6, 0.22 * k, 0, 0.15);
        break;
      case 'gust': // a door thrown open on a storm: a thump of air, the long rush of it, and a whistle over the top
        this.osc('sine', 130, 38, 0.3, 0.75 * k);
        this.nz('bandpass', 420 * r, 1700, 0.8, 0.22, 1.1 * k, 0, 0.02);
        this.nz('bandpass', 1500 * r, 300, 0.7, 0.75, 0.75 * k, 0.12, 0.08);
        this.nz('highpass', 3600, 1800, 0.6, 0.5, 0.14 * k, 0.05, 0.1);
        this.nz('bandpass', 1900 * r, 1250, 14, 0.6, 0.35 * k, 0.1, 0.12);
        break;
      case 'splash': // something goes in: a slap, a hollow, and what falls back
        this.nz('lowpass', 2600 * r, 300, 0.7, 0.16, 0.8 * k);
        this.osc('sine', 210 * r, 60, 0.16, 0.35 * k, 0.01);
        this.nz('highpass', 2600, 4200, 0.5, 0.42, 0.24 * k, 0.07, 0.04);
        break;
      case 'surge': // the sea turning: one long wave in, and its hiss over the sand
        this.nz('lowpass', 260, 900, 0.6, 2.4, 0.5 * k, 0, 0.9);
        this.nz('highpass', 1800, 3600, 0.4, 2.0, 0.12 * k, 0.7, 0.6);
        break;
      case 'spout': // a blowhole: the rock coughs, and water stands up
        this.osc('sine', 95, 42, 0.4, 0.7 * k);
        this.nz('bandpass', 500 * r, 2400, 0.6, 0.9, 0.8 * k, 0, 0.05);
        this.nz('highpass', 3000, 5200, 0.4, 0.9, 0.2 * k, 0.1, 0.1);
        break;
      case 'bubble':
        for (let i = 0; i < 3; i++) this.osc('sine', (260 + 130 * i) * r, (420 + 190 * i) * r, 0.07, 0.12 * k, i * 0.06);
        break;
      case 'bell': // temple bronze, struck hard
        for (const [m, v] of [[1, 0.4], [2.02, 0.22], [2.98, 0.16], [4.2, 0.08]] as const) this.osc('sine', 330 * m, 329 * m, 2.6 / m, v * k, 0, 0.002);
        this.nz('bandpass', 3200, 2000, 3, 0.06, 0.3 * k);
        break;
      case 'chain':
        for (let i = 0; i < 5; i++) this.nz('bandpass', (2600 + 700 * (i % 3)) * r, 2100, 9, 0.05, 0.42 * k, i * 0.045);
        break;
      case 'veil': // passing through the mist: breath, and a far low choir
        this.nz('bandpass', 700, 1500, 0.8, 1.5, 0.3 * k, 0, 0.5);
        for (const f of [147, 220, 294]) this.osc('sine', f, f * 1.01, 1.9, 0.07 * k, 0.1, 0.6);
        break;
      case 'frost':
        this.nz('highpass', 3200, 6500, 0.8, 0.5, 0.36 * k, 0, 0.03);
        this.nz('bandpass', 900, 300, 0.9, 0.35, 0.3 * k);
        [2093, 2637, 3136, 3951, 4699].forEach((f, i) => this.osc('sine', f * r, f, 0.28, 0.055 * k, 0.04 + i * 0.045, 0.002));
        break;
      case 'shatter':
        this.nz('highpass', 2600, 5200, 0.8, 0.22, 0.5 * k);
        for (let i = 0; i < 8; i++) this.osc('sine', 1800 + Math.random() * 3600, 1700 + Math.random() * 2600, 0.12, 0.075 * k, i * 0.022 + Math.random() * 0.02, 0.002);
        this.osc('sine', 190, 70, 0.12, 0.3 * k);
        break;
      case 'inhale':
        this.nz('bandpass', 350, 2600, 1.1, 0.26, 0.34 * k, 0, 0.2);
        this.osc('sine', 60, 130, 0.28, 0.22 * k, 0, 0.2);
        break;
      case 'fireBlow':
        this.nz('lowpass', 500, 2600, 0.7, 0.3, 0.6 * k, 0, 0.05);
        this.nz('lowpass', 1800, 260, 0.7, 0.9, 0.55 * k, 0.12, 0.05);
        this.osc('sawtooth', 70, 46, 0.8, 0.12 * k, 0.04, 0.05);
        this.osc('sine', 110, 48, 0.5, 0.55 * k, 0.05);
        break;
      case 'fireBoom':
        this.osc('sine', 120, 26, 0.8, 1.0 * k);
        this.osc('square', 66, 30, 0.2, 0.12 * k);
        this.nz('lowpass', 4200, 140, 0.7, 0.75, 0.85 * k);
        for (let i = 0; i < 7; i++) this.nz('bandpass', 1400 + Math.random() * 2400, 700, 4, 0.04, 0.16 * k, 0.16 + i * 0.09 + Math.random() * 0.05); // crackle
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
      case 'chakra':
        this.osc('sine', 1568 * r, 1568, 0.25, 0.1 * k);
        this.osc('sine', 2093 * r, 2093, 0.25, 0.06 * k, 0.04);
        break;
      case 'howl': { // a long rising and falling cry, two voices a little apart, over a rough breath
        const f = 300 * r;
        this.osc('sawtooth', f * 0.8, f * 1.5, 0.7, 0.05 * k, 0, 0.15);
        this.osc('sawtooth', f * 1.5, f * 1.1, 1.3, 0.05 * k, 0.7, 0.05);
        this.osc('sine', f * 1.62, f * 1.18, 1.9, 0.07 * k, 0.12, 0.2);
        this.nz('bandpass', 900, 600, 1.5, 1.6, 0.06 * k, 0.1, 0.2);
        break;
      }
      case 'thunder': // a crack overhead, then the long roll of it
        this.nz('highpass', 3000 * r, 1500, 0.7, 0.12, 0.5 * k);
        this.nz('lowpass', 900, 120, 0.7, 2.2, 0.55 * k, 0.05, 0.3);
        this.osc('sine', 60 * r, 34, 1.6, 0.35 * k, 0.04, 0.2);
        for (let i = 0; i < 4; i++) this.nz('lowpass', 300 + Math.random() * 300, 100, 1, 0.5, 0.2 * k, 0.3 + i * 0.35 + Math.random() * 0.2);
        break;
      case 'zap': // lightning let go: a bright snap and a tearing buzz
        this.nz('highpass', 4000 * r, 2000, 0.7, 0.08, 0.45 * k);
        this.osc('sawtooth', 1400 * r, 180, 0.35, 0.12 * k, 0, 0.02);
        this.osc('square', 95 * r, 60, 0.4, 0.06 * k, 0.02, 0.05);
        break;
      case 'crackle': // charge gathering in the spear
        for (let i = 0; i < 6; i++) this.nz('bandpass', 2500 + Math.random() * 3500, 1500, 5, 0.03, 0.12 * k, i * 0.05 + Math.random() * 0.03);
        break;
      case 'growl': // low and torn
        this.osc('sawtooth', 70 * r, 55, 0.45, 0.16 * k, 0, 0.04);
        this.osc('square', 92 * r, 70, 0.4, 0.05 * k, 0.02, 0.04);
        this.nz('lowpass', 500, 200, 1, 0.45, 0.2 * k, 0, 0.05);
        break;
      case 'sandRake': // claws dragged through wet sand: a long rough hiss
        this.nz('bandpass', 1400 * r, 700, 1.2, 0.5, 0.22 * k, 0, 0.05);
        this.nz('lowpass', 500, 300, 1, 0.45, 0.12 * k, 0.05);
        break;
      case 'snarl': // a tight, rising snarl: about to spring
        this.osc('sawtooth', 110 * r, 170, 0.5, 0.12 * k, 0, 0.05);
        this.osc('square', 150 * r, 220, 0.45, 0.05 * k, 0.03, 0.05);
        this.nz('bandpass', 1100, 1600, 2, 0.5, 0.12 * k, 0, 0.05);
        break;
      case 'bite': // jaws meeting
        this.nz('bandpass', 2600 * r, 1500, 2, 0.06, 0.45 * k);
        this.osc('triangle', 260 * r, 120, 0.07, 0.3 * k);
        break;
      case 'coin': // a small bright ting, two metals
        this.osc('triangle', 2350 * r, 2300, 0.09, 0.12 * k, 0, 0.001);
        this.osc('sine', 3520 * r, 3500, 0.16, 0.06 * k, 0.03, 0.001);
        break;
      case 'pran': // breath taken in: a soft rising glass note
        this.osc('sine', 660 * r, 990 * r, 0.22, 0.07 * k, 0, 0.02);
        this.nz('bandpass', 2400, 4200, 3, 0.16, 0.05 * k, 0, 0.03);
        break;
      case 'relic': // found: a bright rising arpeggio over a low bell
        [784, 988, 1175, 1568].forEach((f, i) => this.osc('sine', f, f, 0.7, 0.09 * k, i * 0.07));
        this.osc('sine', 196, 194, 1.4, 0.12 * k);
        break;
      case 'pot': // fired clay giving way
        this.nz('bandpass', 2200 * r, 900, 1.4, 0.16, 0.45 * k);
        this.osc('triangle', 520 * r, 180, 0.1, 0.25 * k);
        this.nz('highpass', 4200, 3000, 1, 0.08, 0.2 * k, 0.05);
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
        // Sen's blade turned aside: a clash, a high scrape, then a dull knock
        this.sample('guard', 1.05, 0.6 * k, { maxDur: 0.35 });
        this.nz('highpass', 7000, 3000, 0.9, 0.12, 0.35 * k, 0.03);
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
      case 'stomp': // both feet: a crack, a drop that is felt more than heard, and a struck bowl, two notes rising, that belongs to nothing else
        this.sample('cut', 0.72, 0.34 * k, { hp: 500, maxDur: 0.14 });
        this.nz('highpass', 2600, 1400, 0.8, 0.035, 0.75 * k, 0, 0.001);
        this.osc('sine', 172 * r, 34, 0.38, 0.9 * k, 0, 0.002);
        this.osc('triangle', 96 * r, 38, 0.2, 0.55 * k, 0, 0.002);
        this.nz('lowpass', 1600, 110, 0.9, 0.22, 0.85 * k, 0, 0.002);
        for (const [f, d, v] of [[587, 0.03, 0.2], [880, 0.1, 0.24]] as const) { this.osc('triangle', f, f * 0.995, 0.55, v * k, d, 0.002); this.osc('sine', f * 2.01, f * 2, 0.32, v * 0.5 * k, d, 0.002); }
        break;
      case 'oof': // the breath knocked out of a man. k = how high his voice is
        this.osc('sawtooth', 205 * k * r, 92 * k, 0.24, 0.42, 0, 0.012); this.osc('triangle', 410 * k * r, 180 * k, 0.2, 0.32, 0, 0.012);
        this.nz('bandpass', 880 * k, 420 * k, 3.2, 0.24, 1.0, 0, 0.012); this.nz('highpass', 2600, 1800, 0.7, 0.16, 0.2, 0.09, 0.03);
        break;
      case 'plates': // a coat of iron, every piece of it against the next
        for (let i = 0; i < 6; i++) this.osc('triangle', (1180 + 390 * ((i * 5) % 6)) * r, (1080 + 380 * ((i * 5) % 6)) * r, 0.09 + 0.03 * (i % 3), 0.17 * k * (1 - i * 0.1), i * 0.026, 0.001);
        this.nz('bandpass', 3300, 1900, 2.4, 0.16, 0.5 * k, 0, 0.002);
        break;
      case 'ribbon': { // a belt of spring steel let go: it sings, and shivers as it sings
        for (let i = 0; i < 9; i++) { const f = (i % 2 ? 1460 : 1120) * r * (1 + i * 0.02); this.osc('triangle', f, f * 1.12, 0.055, 0.24 * k * (1 - i / 10), i * 0.042, 0.002); this.osc('sine', f * 2.76, f * 2.9, 0.05, 0.1 * k * (1 - i / 10), i * 0.042, 0.002); }
        this.nz('bandpass', 5200, 3000, 5, 0.4, 0.2 * k, 0, 0.003);
        break;
      }
      case 'straw': // dry plaited leaf, crushed
        for (let i = 0; i < 9; i++) this.nz('bandpass', (2300 + Math.random() * 2600) * r, 1500, 2.6, 0.04 + Math.random() * 0.03, 0.62 * k * (1 - i * 0.07), i * 0.021, 0.001);
        this.nz('lowpass', 1100, 300, 0.8, 0.16, 0.35 * k);
        break;
      case 'anklets': // a hundred little brass bells, shaken once
        for (let i = 0; i < 16; i++) { const f = 3100 + Math.random() * 2500; this.osc('sine', f, f * 0.998, 0.13 + Math.random() * 0.12, 0.09 * k * (1 - i / 22), 0.02 + i * 0.019 + Math.random() * 0.012, 0.001); }
        this.nz('bandpass', 6400, 5200, 4, 0.34, 0.16 * k, 0.02, 0.01);
        break;
      case 'scales': // horn against horn: a wet crunch, and the ripple of it down a long body
        this.nz('lowpass', 2100, 240, 1.4, 0.13, 0.9 * k, 0, 0.002); this.osc('square', 150 * r, 60, 0.09, 0.13 * k);
        for (let i = 0; i < 8; i++) this.nz('bandpass', (1500 + 210 * i) * r, 1000 + 150 * i, 7, 0.035, 0.6 * k * (1 - i / 11), 0.05 + i * 0.024, 0.001);
        break;
      case 'claw': // the wind out of a big animal, its claws skidding
        this.nz('lowpass', 900, 160, 1.2, 0.24, 0.8 * k, 0, 0.004); this.nz('bandpass', 3400 * r, 1700, 5, 0.2, 0.36 * k, 0.05, 0.01);
        break;
      case 'yelp': // a hound's cry, cut short, and the growl it turns into
        this.osc('sawtooth', 430 * r, 980 * r, 0.07, 0.2 * k, 0, 0.005); this.osc('sawtooth', 960 * r, 330 * r, 0.24, 0.22 * k, 0.07, 0.004); this.osc('triangle', 1900 * r, 680 * r, 0.2, 0.12 * k, 0.07, 0.004);
        this.nz('bandpass', 1700, 800, 2.4, 0.26, 0.3 * k, 0.03, 0.01); this.osc('sawtooth', 105 * r, 66, 0.4, 0.16 * k, 0.27, 0.05);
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
      case 'warnThrust': // two notes of steel, climbing to a point
        this.osc('sawtooth', 160, 150, 0.32, 0.12 * k); this.nz('bandpass', 700, 500, 3, 0.26, 0.1 * k);
        this.osc('square', 660, 1240, 0.14, 0.075 * k, 0, 0.003); this.osc('square', 990, 1960, 0.17, 0.085 * k, 0.12, 0.003); this.osc('triangle', 1960, 1940, 0.24, 0.12 * k, 0.24, 0.003);
        break;
      case 'warnSweep': // two low drum beats rolling downward: "feet!"
        this.osc('sawtooth', 160, 150, 0.32, 0.1 * k);
        this.osc('sine', 200, 70, 0.22, 0.7 * k); this.osc('sine', 156, 52, 0.28, 0.75 * k, 0.13);
        this.osc('triangle', 400, 150, 0.1, 0.22 * k); this.osc('triangle', 320, 110, 0.12, 0.24 * k, 0.13);
        this.nz('bandpass', 900, 260, 1.4, 0.34, 0.2 * k);
        break;
      case 'warnGrab': // a rope pulled tight: it creaks shut, and the note over it falls
        this.osc('sawtooth', 160, 150, 0.32, 0.12 * k);
        for (let i = 0; i < 6; i++) this.nz('bandpass', 1500 - i * 130, 1300 - i * 130, 9, 0.032, 0.75 * k, i * (0.052 - i * 0.003), 0.001);
        this.osc('triangle', 740, 392, 0.4, 0.16 * k, 0.02, 0.02); this.osc('sine', 372, 196, 0.42, 0.18 * k, 0.02, 0.02);
        break;
      case 'alert':
        this.osc('triangle', 880, 1320, 0.09, 0.14 * k);
        this.osc('triangle', 1320, 1300, 0.22, 0.12 * k, 0.07);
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
      case 'slide':
        // steel running down a wooden throat
        this.nz('bandpass', 2400 * r, 4200, 2.2, 0.2, 0.06 * k);
        this.nz('bandpass', 900 * r, 1300, 1.8, 0.18, 0.03 * k, 0.02);
        break;
      case 'draw':
        // one quick rasp, opening into a ring
        this.nz('bandpass', 2200 * r, 6500, 1.8, 0.12, 0.11 * k);
        this.osc('sine', 2960 * r, 3010, 0.5, 0.035 * k, 0.07, 0.004);
        this.osc('sine', 4470 * r, 4520, 0.3, 0.018 * k, 0.07, 0.004);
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
