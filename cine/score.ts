/**
 * The trailer's music, made sample by sample: no recordings, so nothing to license.
 * 100 beats a minute. Sa is D; the scale is D E♭ F♯ G A B♭ C (Bhairav with a flat seventh).
 */
export const RATE = 48000;
const BEAT = 0.6, BAR = 2.4, S16 = BEAT / 4, TAU = Math.PI * 2;
const hz = (semi: number, base = 146.83) => base * 2 ** (semi / 12);
let state = 7;
const rnd = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };

export class Track {
  L: Float32Array; R: Float32Array; send: Float32Array;
  constructor(readonly secs: number) { const n = Math.ceil(secs * RATE); this.L = new Float32Array(n); this.R = new Float32Array(n); this.send = new Float32Array(n); }
  /** lays one sound down: `f(i, t)` gives its samples */
  put(at: number, len: number, vol: number, pan: number, wet: number, f: (i: number, t: number) => number) {
    const a = Math.round(at * RATE), n = Math.round(len * RATE), l = vol * Math.cos(((pan + 1) * Math.PI) / 4), r = vol * Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = 0; i < n; i++) { const v = f(i, i / RATE), k = a + i; if (k < 0 || k >= this.L.length) continue; this.L[k] += v * l; this.R[k] += v * r; this.send[k] += v * vol * wet; }
  }
}
/** a one-pole low-pass, kept between samples */
const lowpass = () => { let y = 0; return (x: number, f: number) => (y += (1 - Math.exp((-TAU * f) / RATE)) * (x - y)); };
const hit = (t: number, d: number) => Math.exp(-t / d);

/** a plucked string (Karplus and Strong), with the buzz of a flat bridge */
function pluck(m: Track, at: number, semi: number, vol: number, o: { len?: number; pan?: number; wet?: number; buzz?: number; soft?: number; base?: number } = {}) {
  const f = hz(semi, o.base), N = RATE / f, size = Math.ceil(N) + 2, buf = new Float32Array(size), len = o.len ?? 1.2, soft = o.soft ?? 0.5, buzz = o.buzz ?? 0.5; let w = 0, last = 0;
  const lp = lowpass(); for (let i = 0; i < size; i++) buf[i] = lp(rnd() * 2 - 1, 900 + 7000 * (1 - soft));
  const damp = Math.exp(-3.2 / (f * len));
  m.put(at, len, vol, o.pan ?? 0, o.wet ?? 0.25, (i, t) => {
    const p = w - N, a = Math.floor(p), fr = p - a, x = buf[((a % size) + size) % size] * (1 - fr) + buf[(((a + 1) % size) + size) % size] * fr;
    const y = damp * (0.5 * x + 0.5 * last); last = x; buf[w % size] = i < N ? buf[w % size] : y; w++;
    const v = i < N ? buf[i % size] : y;
    return (v * (1 - buzz) + Math.tanh(v * 7) * 0.34 * buzz) * Math.min(1, (len - t) * 40) * 2.4;
  });
}
/** a bamboo flute: breath, a slow shake of the hand, and slides between the notes */
function flute(m: Track, at: number, notes: [beats: number, semi: number][], vol: number, o: { pan?: number; wet?: number; base?: number; tail?: number } = {}) {
  const starts: number[] = []; let q = 0; for (const [b] of notes) { starts.push(q); q += b * BEAT; }
  const lp = lowpass(), lp2 = lowpass(); let ph = 0, k = 0, cur = notes[0][1] - 1.2;
  m.put(at, q + (o.tail ?? 0.25), vol, o.pan ?? 0, o.wet ?? 0.6, (_i, t) => {
    while (k < notes.length - 1 && t >= starts[k + 1]) k++;
    const into = t - starts[k], left = q - t; cur += (notes[k][1] - cur) * 0.0011;
    const shake = Math.min(1, Math.max(0, into - 0.25) * 2.5), f = hz(cur + 0.16 * shake * Math.sin(TAU * 5.1 * t), o.base ?? 293.66); ph += f / RATE;
    const env = Math.min(1, t * 9) * (left > 0 ? 1 : Math.max(0, 1 + left / (o.tail ?? 0.25))) * (0.72 + 0.28 * Math.min(1, into * 7)) * (1 - 0.07 * shake * Math.sin(TAU * 5.1 * t + 1));
    const n = rnd() * 2 - 1, breath = lp(n, 3600) - lp2(n, 900);
    return env * (Math.sin(TAU * ph) + 0.32 * Math.sin(2 * TAU * ph + 0.4) + 0.12 * Math.sin(3 * TAU * ph) + breath * (0.16 + 0.5 * hit(into, 0.05)));
  });
}
/** the big drum: skin, wood and floor */
function taiko(m: Track, at: number, vol: number, o: { f?: number; len?: number; pan?: number; wet?: number } = {}) {
  const f = o.f ?? 52, d = o.len ?? 0.42, lp = lowpass(); let ph = 0;
  m.put(at, d * 4.5, vol, o.pan ?? 0, o.wet ?? 0.3, (_i, t) => { ph += (f * (1 + 1.5 * hit(t, 0.028))) / RATE; return Math.tanh(1.7 * (Math.sin(TAU * ph) * hit(t, d) + 0.35 * Math.sin(TAU * ph * 1.59) * hit(t, d * 0.4))) * 0.8 + lp(rnd() * 2 - 1, 2600) * hit(t, 0.016) * 1.5; });
}
/** the dhol's thin side, struck with a cane */
function tek(m: Track, at: number, vol: number, pan = 0.25, f = 480) {
  const lp = lowpass(); m.put(at, 0.16, vol, pan, 0.22, (_i, t) => { const n = rnd() * 2 - 1; return (n - lp(n, 1700)) * hit(t, 0.02) * 0.9 + Math.sin(TAU * f * t * (1 + 0.12 * hit(t, 0.01))) * hit(t, 0.035) * 0.8 + Math.sin(TAU * f * 2.41 * t) * hit(t, 0.018) * 0.4; });
}
const shaker = (m: Track, at: number, vol: number, pan = -0.35) => { const lp = lowpass(); m.put(at, 0.07, vol, pan, 0.08, (_i, t) => { const n = rnd() * 2 - 1; return (n - lp(n, 6500)) * Math.min(1, t * 160) * hit(t, 0.017); }); };
/** low strings and horns together: `open` is how bright they are at the first moment */
function horns(m: Track, at: number, len: number, semis: number[], vol: number, o: { open?: number; hold?: number; swell?: number; wet?: number; base?: number } = {}) {
  for (const [j, s] of semis.entries()) for (const d of [-0.09, 0.07]) {
    const f = hz(s + d, o.base ?? 73.42), a = lowpass(), b = lowpass(); let p = rnd();
    m.put(at, len + 0.35, vol / Math.sqrt(semis.length), d * 6 + (j - 1) * 0.12, o.wet ?? 0.35, (_i, t) => {
      p = (p + f / RATE) % 1; const e = (o.swell ? Math.min(1, t / o.swell) ** 1.6 : Math.min(1, t * 70)) * (t > len ? Math.max(0, 1 - (t - len) / 0.35) : 1);
      const cut = (o.hold ?? 420) + (o.open ?? 2600) * (o.swell ? Math.min(1, t / o.swell) ** 2 : hit(t, 0.16)); return b(a(p * 2 - 1, cut), cut) * e;
    });
  }
}
function bass(m: Track, at: number, len: number, semi: number, vol: number) {
  const f = hz(semi, 36.71), lp = lowpass(); let p = 0;
  m.put(at, len + 0.03, vol, 0, 0.02, (_i, t) => { p = (p + f / RATE) % 1; const e = Math.min(1, t * 200) * (t > len ? Math.max(0, 1 - (t - len) / 0.03) : 1); return Math.tanh(2.2 * (lp(p * 2 - 1, 260 + 900 * hit(t, 0.07)) + 0.8 * Math.sin(TAU * p * 2) + 0.5 * Math.sin(TAU * p))) * e * 0.6; });
}
/** a gong, or a temple bell when `f` is high */
const gong = (m: Track, at: number, vol: number, f = 73.4, len = 6, pan = 0) => { const P = [1, 1.51, 2.02, 2.74, 3.02, 3.76, 4.61, 5.43], ph = P.map(() => rnd() * TAU); m.put(at, len, vol, pan, 0.55, (_i, t) => { let v = 0; for (let k = 0; k < P.length; k++) v += Math.sin(TAU * f * P[k] * t * (1 + 0.0011 * k) + ph[k]) * hit(t, (len * 0.34) / (1 + k * 0.42)) * Math.min(1, t * (14 + 70 / (k + 1))) * (k ? 0.55 : 1); return v * 0.4 * Math.min(1, (len - t) * 2); }); };
/** everything drawn in, up to the blow */
function riser(m: Track, at: number, len: number, vol: number) { const a = lowpass(), b = lowpass(); let p = 0; m.put(at, len, vol, 0, 0.3, (_i, t) => { const k = t / len, n = rnd() * 2 - 1, f = 300 + 7000 * k * k; p += (110 * 2 ** (2 * k * k)) / RATE; return ((a(n, f) - b(n, f * 0.35)) * 1.5 + 0.25 * Math.sin(TAU * p) + 0.12 * Math.sin(TAU * p * 1.498)) * k * k; }); }
function boom(m: Track, at: number, vol: number, len = 2.6) { let p = 0; const lp = lowpass(); m.put(at, len, vol, 0, 0.35, (_i, t) => { p += (33 + 62 * hit(t, 0.09)) / RATE; return Math.tanh(1.8 * Math.sin(TAU * p) * hit(t, len * 0.3)) + lp(rnd() * 2 - 1, 500) * hit(t, 0.25) * 1.3; }); }
function drone(m: Track, at: number, len: number, vol: number) {
  for (let t = 0, i = 0; t < len; t += BEAT * 1.25, i++) { const s = [-5, 0, 0, -12][i % 4], v = vol * Math.min(1, 0.4 + t) * Math.min(1, (len - t) / 1.5); if (v > 0) pluck(m, at + t, s, v, { len: 3.6, buzz: 0.85, soft: 0.55, wet: 0.5, pan: [-0.3, 0.1, 0.3, 0][i % 4] }); }
  let p = 0; const lp = lowpass(); m.put(at, len, vol * 0.5, 0, 0.3, (_i, t) => { p = (p + 73.42 / RATE) % 1; return lp(p * 2 - 1, 170 + 60 * Math.sin(t * 0.9)) * Math.min(1, t * 0.8) * Math.min(1, (len - t) * 1.2); });
}

const TUNE: [number, number][] = [[1.5, 12], [0.5, 13], [1, 12], [1, 10], [1.5, 8], [0.5, 10], [2, 7], [1, 5], [1, 7], [1, 8], [1, 5], [1, 4], [1, 1], [2, 0]];
const RIFF = [0, 0, 12, 0, 1, 0, 0, 7, 0, 0, 8, 0, 7, 5, 4, 1], ROOTS = [0, 0, 1, 0, 0, 0, -4, -2];

function drums(m: Track, at: number, bars: number, hard: boolean, vol = 1) {
  const LOW = hard ? [0, 2, 3, 6, 8, 10, 11, 14] : [0, 3, 6, 8, 11, 14], CANE = [2, 4, 5, 7, 10, 12, 13, 15];
  for (let b = 0; b < bars; b++) for (let s = 0; s < 16; s++) {
    const t = at + b * BAR + s * S16, strong = s % 8 === 0;
    if (LOW.includes(s)) taiko(m, t, vol * (strong ? 0.62 : 0.36), { f: strong ? 50 : 66, len: strong ? 0.3 : 0.17, pan: strong ? 0 : -0.15 });
    if (CANE.includes(s)) tek(m, t, vol * (s % 8 === 4 ? 0.4 : 0.17), s % 4 === 1 ? 0.4 : 0.2, s % 8 === 4 ? 420 : 560);
    if (s % 8 === 4) taiko(m, t, vol * 0.3, { f: 130, len: 0.09, wet: 0.45 });
    shaker(m, t, vol * (s % 4 === 2 ? 0.16 : 0.08));
    if (b % 4 === 3 && s >= 12) { tek(m, t, vol * 0.36, 0.3, 380 + s * 20); tek(m, t + S16 / 2, vol * 0.26, -0.2, 420 + s * 20); }
  }
}
function band(m: Track, at: number, bars: number, from: number, o: { tune?: number; hard?: boolean; vol?: number }) {
  const v = o.vol ?? 1;
  for (let b = 0; b < bars; b++) {
    const t = at + b * BAR, root = ROOTS[(b + from) % 8];
    for (const [s, l] of o.hard ? [[0, 1.6], [2, 0.8], [3, 0.8], [4, 1.6], [6, 1.6], [8, 1.6], [10, 0.8], [11, 0.8], [12, 1.6], [14, 1.6]] : [[0, 2.4], [3, 2], [6, 1.6], [8, 2.4], [11, 1], [13, 1], [14, 1.6]]) bass(m, t + s * S16, l * S16, root + (s === 14 ? 12 : 0), 0.3 * v);
    horns(m, t, BEAT * 0.8, [root, root + 7, root + 12], 0.34 * v); if (o.hard || b % 2) horns(m, t + 6 * S16, S16 * 1.5, [root, root + 7, root + 12], 0.22 * v); if (b % 4 === 3) horns(m, t + 12 * S16, BEAT * 0.8, [1, 8, 13], 0.3 * v);
    RIFF.forEach((s, i) => pluck(m, t + i * S16, s + (root === 0 ? 0 : i % 4 === 0 ? root : 0), (i % 4 === 0 ? 0.3 : 0.19) * v, { len: 0.42, buzz: 0.7, soft: 0.3, wet: 0.16, pan: i % 2 ? 0.35 : -0.3 }));
  }
  if (o.tune !== undefined) { flute(m, at + o.tune * BAR, TUNE, 0.17 * v, { pan: -0.1 }); let q = at + o.tune * BAR; for (const [b, s] of TUNE) { horns(m, q, b * BEAT * 0.92, [s], 0.2 * v, { base: 146.83, hold: 1100, open: 1500 }); q += b * BEAT; } }
}

/** `at(id)`: when a shot begins. The music follows the cut, wherever it is moved. */
export function score(secs: number, at: (id: string) => number): Track {
  const m = new Track(secs), D = at('b1'), C = at('c1'), F = at('c2'), J = at('d1'), E = at('e1'), K = at('e9'), Z = at('z');
  // the first blow, in the dark
  drone(m, 0, 2.0, 0.2); riser(m, 0.1, 0.85, 0.14); boom(m, 0.97, 0.62, 1.3); gong(m, 0.97, 0.16, 293, 1.4);
  // quiet: a flute over the water
  const Q = at('a1'); drone(m, Q, D - Q - 0.7, 0.24); flute(m, Q + BEAT, [[2, 7], [0.5, 8], [1, 7], [0.5, 5], [2.5, 4], [0.5, 5], [1.5, 1], [2, 0]], 0.17, { tail: 0.7, wet: 0.95 });
  const A2 = at('a2'); boom(m, A2, 0.4, 2.2); for (let k = 0; k < 4; k++) { taiko(m, A2 + k * BEAT, 0.3, { f: 46, len: 0.26 }); taiko(m, A2 + k * BEAT + 0.17, 0.17, { f: 46, len: 0.2 }); }
  // the windup: strokes that come closer and closer
  const A3 = at('a3'); let q = 0, gap = 0.3; while (q < 2.2) { taiko(m, A3 + q, 0.2 + 0.16 * q, { f: 58 + 8 * q, len: 0.16 }); if (q > 1.2) tek(m, A3 + q + gap / 2, 0.1 + 0.08 * q); q += gap; gap = Math.max(0.075, gap * 0.9); }
  riser(m, A3, 2.28, 0.5); horns(m, A3, 2.2, [0, 1, 7], 0.34, { swell: 2.2, open: 2600, hold: 160 });
  // the sword
  const bars1 = Math.round((C - D) / BAR); boom(m, D, 0.8); gong(m, D, 0.24, 73.4, 4);
  drums(m, D, bars1, false); band(m, D, bars1, 0, { tune: 4 });
  // the spell is spoken: the drums hold their breath
  drone(m, C, BAR, 0.24); boom(m, C, 0.5, 2); for (let k = 0; k < 4; k++) gong(m, C + 0.25 + k * 0.42, 0.11, hz([0, 1, 4, 7][k], 587.3), 1.8, -0.3 + 0.2 * k); riser(m, C + 0.5, 1.88, 0.42); horns(m, C + 0.4, 1.95, [0, 7, 13], 0.28, { swell: 1.9, hold: 150 });
  const bars2 = Math.round((J - F) / BAR); boom(m, F, 0.75); drums(m, F, bars2, false); band(m, F, bars2, 4, { tune: 0 });
  // the teacher: the band falls over, and only a pizzicato goes on
  const WAKE = J + 3.45; for (let k = 0; k < 9; k++) pluck(m, J + k * 0.045, 12 - k * 2.3, 0.3 - k * 0.022, { len: 0.3, buzz: 0.2, soft: 0.7 });
  for (let k = 0; k < 2; k++) { const lp = lowpass(); let p = 0; m.put(J + 0.75 + k * 1.35, 1.1, 0.22, -0.1, 0.15, (_i, t) => { const inn = t < 0.55, e = Math.sin(Math.PI * (inn ? t / 0.55 : (t - 0.55) / 0.55)), f = inn ? 31 : 0; p = (p + f / RATE) % 1; return lp((rnd() * 2 - 1) * (inn ? (p < 0.35 ? 1.6 : 0.15) : 0.4), inn ? 900 : 1900) * e; }); }
  const walk = (a: number, b: number, v: number) => { const N = [0, 7, 0, 6, 0, 7, 1, -5]; for (let t = a, i = 0; t < b; t += BEAT / 2, i++) if (i % 2 === 0) pluck(m, t, N[(i / 2) % 8] - 12, v, { len: 0.35, buzz: 0.05, soft: 0.85, wet: 0.3 }); else if (i % 4 === 3) for (const s of [4, 7]) pluck(m, t, s, v * 0.5, { len: 0.18, buzz: 0.05, soft: 0.75, wet: 0.3 }); };
  walk(J + BEAT * 1.5, WAKE - 0.2, 0.34); for (let k = 0; k < 7; k++) pluck(m, WAKE + k * 0.04, k * 2, 0.26, { len: 0.25, buzz: 0.3, soft: 0.4 }); horns(m, WAKE + 0.28, 0.14, [12, 18, 23], 0.22);
  walk(WAKE + 1.2, J + 7.4, 0.24); taiko(m, J + 7.9, 0.34, { f: 90, len: 0.1 }); taiko(m, J + 8.08, 0.38, { f: 70, len: 0.12 }); gong(m, J + 8.3, 0.12, 610, 0.9, 0.2); tek(m, J + 8.3, 0.3);
  // what waits
  riser(m, E - 0.6, 0.58, 0.3); boom(m, E, 0.85, 3); gong(m, E, 0.3, 55, 5); horns(m, E, 2.2, [0, 1, 7], 0.34, { swell: 1.8, hold: 180 }); for (let k = 0; k < 4; k++) taiko(m, E + k * BEAT, 0.5, { f: 44, len: 0.32 }); for (let k = 0; k < 8; k++) tek(m, E + BAR - BEAT + k * S16 / 2, 0.12 + k * 0.035);
  const E2 = E + BAR, bars3 = Math.round((K - E2) / BAR); boom(m, E2, 0.7); drums(m, E2, bars3, true, 1.05); band(m, E2, bars3, 0, { tune: Math.max(0, bars3 - 4), hard: true });
  // the last blow: two bars, and after the pin nothing but the big drum
  boom(m, K, 0.6); drums(m, K, 1, true, 0.9); band(m, K, 1, 6, { hard: true }); for (const t of [1.0, 1.125, 1.25, 1.375]) taiko(m, K + t * BAR, 0.5, { f: 48, len: 0.35 }); boom(m, K + 3.5, 0.95, 2.4); horns(m, K + BAR, 2.35, [0, 7, 13, 16], 0.36, { swell: 2.3, hold: 200, open: 3400 }); riser(m, K + BAR, 2.36, 0.5);
  // its name
  boom(m, Z, 1.0, 4.5); gong(m, Z, 0.42, 73.4, 8); gong(m, Z, 0.14, 146.8, 6, 0.3); horns(m, Z, 1.6, [0, 7, 12, 16], 0.42, { open: 3000 }); drone(m, Z + 0.4, secs - Z - 0.6, 0.24);
  flute(m, Z + BEAT * 2.5, [[1.5, 12], [0.5, 13], [1, 12], [0.5, 8], [2, 7], [0.5, 5], [2, 4]], 0.18, { tail: 1.2, wet: 1 }); taiko(m, Z + BEAT * 10.5, 0.45, { f: 46, len: 0.5 }); pluck(m, Z + BEAT * 10.5, 0, 0.3, { len: 2, buzz: 0.8 });
  return m;
}

/** a hall of stone: eight combs and two all-passes to each ear */
export function hall(m: Track, amount = 0.3) {
  for (const [out, off] of [[m.L, 0], [m.R, 29]] as [Float32Array, number][]) {
    const combs = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map((n) => ({ b: new Float32Array(Math.round((n + off) * 1.45)), i: 0, y: 0 })), alls = [556, 441].map((n) => ({ b: new Float32Array(n + off), i: 0 }));
    for (let k = 0; k < out.length; k++) {
      let v = 0; const x = m.send[k] * 0.12;
      for (const c of combs) { const o = c.b[c.i]; c.y = o * 0.72 + c.y * 0.28; c.b[c.i] = x + c.y * 0.86; if (++c.i >= c.b.length) c.i = 0; v += o; }
      for (const a of alls) { const o = a.b[a.i], w = v + o * 0.5; a.b[a.i] = w; v = o - w * 0.5; if (++a.i >= a.b.length) a.i = 0; }
      out[k] += v * amount;
    }
  }
}
