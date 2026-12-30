/** bash cine/run.sh tones: the sounds of the jump counter and the danger signs, each on its own: none silent, none too loud, no two alike. */
import { OfflineAudioContext } from 'node-web-audio-api';
import * as fs from 'node:fs';
import { seed } from './env';
import { sfx, type SfxName } from '../src/core/audio';

const LIST: [SfxName, number][] = [['warnThrust', 1], ['warnSweep', 1], ['warnGrab', 1], ['stomp', 1], ['plates', 1], ['ribbon', 1], ['straw', 1], ['anklets', 1], ['scales', 1], ['claw', 1], ['yelp', 1], ['oof', 1.18], ['oof', 0.7], ['heavyHit', 1], ['flesh', 1]];
seed(5); const RATE = 44100, GAP = 1.5, real = new OfflineAudioContext(2, RATE * GAP * LIST.length, RATE); let now = 0;
const clock = new Proxy(real, { get(o, k) { if (k === 'currentTime') return now; if (k === 'state') return 'running'; const v = Reflect.get(o, k, o); return typeof v === 'function' ? v.bind(o) : v; } });
const g = globalThis as any, win = (g.window ??= g); win.AudioContext = function () { return clock; }; const every = win.setInterval; win.setInterval = () => 0;
let left = 0; g.fetch = async (u: string) => { left++; const b = fs.readFileSync(`../public/sfx/${String(u).split('/').pop()}`); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
sfx.init(); win.setInterval = every; const loaded = (sfx as any).buffers as Map<string, unknown>; for (let i = 0; i < 100 && (left === 0 || loaded.size < left); i++) await new Promise((d) => setTimeout(d, 50));
LIST.forEach(([n, k], i) => { now = i * GAP + 0.02; sfx.play(n, k); });
const L = (await real.startRendering()).getChannelData(0); let bad = 0; const marks: number[][] = [];
LIST.forEach(([n, k], i) => {
  const x = L.subarray(Math.round(i * GAP * RATE), Math.round((i + 1) * GAP * RATE)); let peak = 0, e = 0; for (const v of x) { peak = Math.max(peak, Math.abs(v)); e += v * v; }
  // where its strength lies: a few bands, by Goertzel
  const bands = [60, 120, 250, 500, 1000, 2000, 4000, 8000].map((f) => { let sum = 0; for (const q of [0.85, 1, 1.18]) { const c = 2 * Math.cos((2 * Math.PI * f * q) / RATE); let a = 0, b = 0; for (let j = 0; j < 22050; j++) { const s = x[j] + c * a - b; b = a; a = s; } sum += a * a + b * b - c * a * b; } return Math.sqrt(sum); }), T = Math.hypot(...bands) || 1; marks.push(bands.map((b) => b / T));
  const ok = peak > 0.05 && peak < 1.2; if (!ok) bad++; console.log(`${ok ? 'ok    ' : 'FAILED'} ${n} ${k}: peak ${peak.toFixed(2)}, energy ${Math.sqrt(e / x.length).toFixed(3)} | ${bands.map((b) => Math.round((b / T) * 9)).join('')}`);
});
for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) { const same = marks[a].reduce((q, v, i) => q + v * marks[b][i], 0); if (same > 0.93) { bad++; console.log(`FAILED ${LIST[a][0]} and ${LIST[b][0]} are too alike (${same.toFixed(2)})`); } else console.log(`ok     ${LIST[a][0]} / ${LIST[b][0]}: ${same.toFixed(2)} alike`); }
console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
