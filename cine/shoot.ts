/** node out/shoot.mjs <shot> [sheet]: films one shot to out/shots/<shot>.mp4 and .json; `sheet` only pictures it quickly. */
import { createCanvas, pictures } from './env';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import { outfit } from '../src/character/warrior';
import { film } from './director';
import { SHOTS } from './shots';

const [id, how, rate] = process.argv.slice(2), shot = SHOTS.find((s) => s.id === id);
if (!shot) { console.error('no such shot; there are:', SHOTS.map((s) => s.id).join(' ')); process.exit(1); }
await pictures(); outfit.head = 'wanderer';
fs.mkdirSync('out/shots', { recursive: true });
const t0 = Date.now();
if (how === 'sheet') {
  const N = 20, every = Math.max(1, Math.floor((shot.secs * 60) / N)), pics: any[] = [], w = 480, h = 270;
  const r = await film(shot, w, h, (cv, i) => { const k = createCanvas(w, h), g = k.getContext('2d'); g.drawImage(cv, 0, 0); g.fillStyle = '#fff'; g.font = '14px Arial'; g.fillText((i / 60).toFixed(2), 6, 262); pics.push(k); }, every);
  const cols = 4, sheet = createCanvas(cols * w, Math.ceil(pics.length / cols) * h), g = sheet.getContext('2d');
  pics.forEach((k, i) => g.drawImage(k, (i % cols) * w, Math.floor(i / cols) * h));
  fs.writeFileSync(`out/shots/${id}.png`, sheet.toBuffer('image/png'));
  console.log(id, 'hits not answered:', r.left, r.sounds.filter((s) => /perfect|mikiri|death|kill|hurt|block|Break/.test(s.n)).map((s) => `${s.n}@${s.t.toFixed(2)}`).join(' '), `${Date.now() - t0} ms`);
} else {
  const H = Number(rate ?? 1080), W = (H * 16) / 9;
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', '60', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-threads', '3', '-crf', '18', '-g', '60', '-pix_fmt', 'yuv420p', `out/shots/${id}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  const r = await film(shot, W, H, async (cv) => { if (!ff.stdin.write(Buffer.from((cv as any).data()))) await new Promise((d) => ff.stdin.once('drain', d)); });
  ff.stdin.end(); await new Promise((d) => ff.on('close', d));
  fs.writeFileSync(`out/shots/${id}.json`, JSON.stringify(r.sounds));
  console.log(id, `${shot.secs}s filmed in ${((Date.now() - t0) / 1000).toFixed(1)} s, hits not answered: ${r.left}`);
}
process.exit();
