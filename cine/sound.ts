/** node out/sound.mjs: the whole soundtrack to out/sound.wav. The game's own sounds, played where the shots say, over the score. */
import { OfflineAudioContext } from 'node-web-audio-api';
import * as fs from 'node:fs';
import { seed } from './env';
import { SHOTS } from './shots';
import { RATE, hall, score } from './score';
import { sfx, type SfxName } from '../src/core/audio';

type Sound = { t: number; n: SfxName; k: number };
const t0 = Date.now(), starts = new Map<string, number>(); let total = 0;
for (const s of SHOTS) { starts.set(s.id, total); total += s.secs; }
const at = (id: string) => { const t = starts.get(id); if (t === undefined) throw new Error(`the score needs a shot called ${id}`); return t; };
seed(11);

// the game's sound engine asks an AudioContext for the time; here the time is wherever the film is
const real = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE); let now = 0;
const clock = new Proxy(real, { get(o, k) { if (k === 'currentTime') return now; if (k === 'state') return 'running'; const v = Reflect.get(o, k, o); return typeof v === 'function' ? v.bind(o) : v; } });
const g = globalThis as any, win = (g.window ??= g);
win.AudioContext = function () { return clock; };
const every = win.setInterval; win.setInterval = () => 0;
let left = 0; g.fetch = async (u: string) => { left++; const b = fs.readFileSync(`../public/sfx/${String(u).split('/').pop()}`); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
sfx.init(); win.setInterval = every;
const loaded = (sfx as any).buffers as Map<string, unknown>; for (let i = 0; i < 100 && (left === 0 || loaded.size < left); i++) await new Promise((d) => setTimeout(d, 50));
let count = 0; const big: number[] = [];
for (const s of SHOTS) {
  const file = `out/shots/${s.id}.json`; if (!fs.existsSync(file)) { console.error(`${s.id} has not been filmed`); process.exit(1); }
  // two cuts of one fight must not both ring; the same sound twice in a frame is one sound
  const seen = new Set<string>();
  for (const { t, n, k } of JSON.parse(fs.readFileSync(file, 'utf8')) as Sound[]) { const key = `${n}${Math.round(t * 30)}`; if (seen.has(key) || t > s.secs - 0.02) continue; seen.add(key); now = at(s.id) + t; sfx.play(n, k); count++; if (/perfect|mikiri|deathblow|postureBreak|boom|explo|thunder|howl|roar/i.test(n)) big.push(now); }
}
const fx = await real.startRendering(), fl = fx.getChannelData(0), fr = fx.getChannelData(1);
console.log(`${count} sounds, ${loaded.size} recordings, ${((Date.now() - t0) / 1000).toFixed(1)} s`);

const m = score(total, at); hall(m);
// the music gives way for a moment to the blows that matter
const duck = new Float32Array(m.L.length).fill(1);
for (const t of big) { const a = Math.round(t * RATE), n = Math.round(0.45 * RATE); for (let i = 0; i < n && a + i < duck.length; i++) duck[a + i] = Math.min(duck[a + i], 0.55 + 0.45 * (i / n)); }
const N = m.L.length, out = Buffer.alloc(44 + N * 4), peak = (x: Float32Array) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; }, rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
console.log(`music rms ${rms(m.L).toFixed(3)} peak ${peak(m.L).toFixed(2)}; sounds rms ${rms(fl).toFixed(3)} peak ${peak(fl).toFixed(2)}`);
const MUSIC = 0.11 / rms(m.L), FX = 0.085 / rms(fl);
out.write('RIFF', 0); out.writeUInt32LE(36 + N * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { const end = Math.min(1, (N - i) / (RATE * 0.8)); for (const [c, a, b] of [[0, m.L[i], fl[i]], [1, m.R[i], fr[i]]]) out.writeInt16LE(Math.round(Math.tanh(a * MUSIC * duck[i] + b * FX) * end * 32000), 44 + i * 4 + c * 2); }
fs.writeFileSync('out/sound.wav', out);
console.log(`${total.toFixed(1)} s of sound in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit();
