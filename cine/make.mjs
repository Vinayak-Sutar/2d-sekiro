/**
 * Makes the trailer.   node cine/make.mjs                 everything
 *                      node cine/make.mjs film b1 c2      film only these shots again
 *                      node cine/make.mjs join            sound and joining only
 * Shots are filmed five at a time; each needs about 0.12 s for a frame.
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), [what = 'all', ...only] = process.argv.slice(2), t0 = Date.now();
const build = (n) => execFileSync('npx', ['esbuild', `${n}.ts`, '--bundle', '--format=esm', '--platform=node', '--external:@napi-rs/canvas', '--external:node-web-audio-api', `--outfile=out/${n}.mjs`, '--log-level=error'], { cwd: here, stdio: 'inherit', shell: process.platform === 'win32' });
const run = (cmd, args) => new Promise((done, bad) => spawn(cmd, args, { cwd: here, stdio: 'inherit' }).on('close', (c) => (c ? bad(new Error(`${cmd} ${args.join(' ')} stopped with ${c}`)) : done())));
fs.mkdirSync(`${here}out/shots`, { recursive: true });
const ids = [...fs.readFileSync(`${here}shots.ts`, 'utf8').matchAll(/\{ id: '(\w+)'/g)].map((m) => m[1]);
if (what !== 'join') {
  build('shoot');
  // the long ones first, so no one is left working alone at the end
  const todo = (only.length ? only : ids).slice().sort((a, b) => /^(z|d1|b7|e9|a1)$/.test(b) - /^(z|d1|b7|e9|a1)$/.test(a));
  await Promise.all([1, 2, 3, 4, 5].map(async () => { for (let s; (s = todo.shift()); ) await run('node', ['out/shoot.mjs', s, 'film', '1080']); }));
}
if (what !== 'film') {
  build('sound'); await run('node', ['out/sound.mjs']);
  fs.writeFileSync(`${here}out/list.txt`, ids.map((i) => `file 'shots/${i}.mp4'`).join('\n'));
  // one gain for the whole film, so the quiet parts stay quiet; then a limiter for the blows
  const shape = 'highpass=f=30,bass=g=-3:f=110,treble=g=2.5:f=3000', heard = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', 'out/sound.wav', '-af', `${shape},ebur128`, '-f', 'null', '-'], { cwd: here, encoding: 'utf8' }).stderr;
  const gain = -14 - Number([...heard.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop()[1]);
  const film = ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'out/list.txt', '-i', 'out/sound.wav', '-map', '0:v', '-map', '1:a', '-af', `${shape},volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=0.7:level=false:attack=2:release=60,aresample=48000`, '-c:a', 'aac', '-aac_coder', 'fast', '-b:a', '320k', '-movflags', '+faststart'];
  await Promise.all([
    run('ffmpeg', [...film, '-c:v', 'copy', 'out/ink-and-ember-trailer.mp4']),
    run('ffmpeg', [...film, '-vf', 'scale=1280:-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', 'out/ink-and-ember-trailer-720p.mp4']),
  ]);
}
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
