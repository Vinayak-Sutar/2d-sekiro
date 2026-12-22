/** Close-ups of the small foes in every state, in the real throne room: `node out/crittersheet.mjs bat|matka|bichhu|kathputli|golandaz` → out/sheet-<foe>.png */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildCastle } from '../src/level/castle';
import { outfit } from '../src/character/warrior';
import { TILE } from '../src/physics/tilemap';

await pictures(); outfit.head = 'wanderer';
const foe = process.argv[2], Z = 5, VW = 132, VH = 96;
const shots: [string, any][] = [];
let w: any, e: any;
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); } };
const FLOOR = 22 * TILE;
const make = (gap: number, y = FLOOR) => { seed(9); input.releaseAllTouch(); w = new World(buildCastle()); w.clearFoes(); w.clean = true; w.dev.health = true; w.player.place(30 * TILE, FLOOR); w.player.facing = 1; e = w.admit({ type: foe, x: 30 * TILE + gap, y, facing: -1 }); step(2); };
const until = (f: () => boolean, max = 900) => { let k = 0; while (!f() && k++ < max) step(); if (k >= max) console.log('  never:', foe, f.toString().slice(0, 80), e.state, e.t); };
const snap = (label: string, dx = 0, dy = -34) => {
  w.camera.viewW = VW; w.camera.viewH = VH;
  const cv = createCanvas(VW * Z, VH * Z), c = cv.getContext('2d') as any;
  w.camera.snap(e.cx + dx, e.feetY + dy); (w.camera as any).x = e.cx + dx; (w.camera as any).y = Math.min(e.feetY + dy, FLOOR + 10 - VH / 2);
  c.setTransform(Z, 0, 0, Z, 0, 0); w.back.drawBack(c, w.camera, VW, VH, 1 / 60); w.draw(c, 1);
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, 0, 210, 30); c.fillStyle = '#fff'; c.font = '20px sans-serif'; c.fillText(label, 8, 21); shots.push([label, cv]);
};
const at = (state: string, t: number) => until(() => e.state === state && e.t >= t);
const cut = (kind = 'slash', o = {}) => w.addHitbox({ ...e.hurtbox(), team: 'player', owner: w.player, hitSet: new Set(), damage: 13, kbx: 200, kby: 0, hitstop: 0, shake: 0, kind, chakra: 0, srcX: w.player.cx, ...o });
const hit = (kind = 'slash', o = {}) => { const u = w.player.update; w.player.update = (...a: any[]) => { u.apply(w.player, a); w.player.update = u; cut(kind, o); }; step(); };
const PLAY: Record<string, () => void> = {
  bat() {
    const top = 9 * TILE; make(400, top); snap('asleep'); e.stir = 6; step(3); snap('stirring'); until(() => e.state === 'wake'); step(6); snap('lets go'); step(8); snap('waking');
    make(100, FLOOR - 120); step(8); snap('hover'); step(4); snap('hover +4'); step(4); snap('hover +8'); at('blow', 10); snap('tell 10'); at('blow', 26); snap('tell 26'); at('blow', 38); snap('dive 38'); at('blow', 48); snap('dive 48'); at('blow', 62); snap('climb 62');
    make(100, FLOOR - 120); step(8); e.onParried(w); step(20); snap('stunned'); step(40); snap('stunned +40'); hit(); step(12); snap('killed');
  },
  matka() {
    make(200); snap('hidden'); e.clock = 170; step(12); snap('peek'); w.player.place(e.cx - 40, FLOOR); until(() => e.state === 'up'); step(12); snap('up'); step(10); at('awake', 8); snap('trots'); at('blow', 20); snap('squat 20'); at('blow', 40); snap('leap 40'); at('blow', 56); snap('leap 56'); at('blow', 74); snap('landed');
    hit(); step(6); snap('broken 6'); step(14); snap('tumble 20'); at('flee', 10); snap('flee'); step(5); snap('flee +5'); step(5); snap('flee +10'); at('spent', 20); snap('spent'); hit(); step(4); snap('dead 4'); step(10); snap('dead 14');
  },
  bichhu() {
    make(400); step(20); snap('idle'); w.player.place(e.cx - 150, FLOOR); at('awake', 10); snap('scuttle'); step(5); snap('scuttle +5'); at('blow', 18); snap('tell 18'); at('blow', 34); snap('tell 34'); at('blow', 38); snap('sting 38'); at('blow', 41); snap('sting 41'); at('blow', 50); snap('after 50'); at('blow', 70); snap('after 70');
    hit(); step(2); snap('blade turned'); step(20); hit('sweep'); step(6); snap('flipping'); step(24); snap('over'); step(30); snap('over +30'); until(() => e.state === 'awake'); step(10); snap('righted'); e.flip(w, 1); step(30); hit(); step(8); snap('killed');
  },
  kathputli() {
    make(400); step(30); snap('idle'); w.player.place(e.cx - 120, FLOOR); at('wake', 16); snap('wake'); at('awake', 14); snap('awake'); step(12); snap('awake +12'); at('blow', 16); snap('tell 16'); at('blow', 34); snap('tell 34'); at('blow', 44); snap('swing 44'); at('blow', 49); snap('swing 49'); at('blow', 58); snap('swing 58');
    at('awake', 20); hit('heavy'); step(7); snap('struck'); step(40); e.onParried(w); step(14); snap('wound up'); step(30); snap('wound +30'); until(() => e.state === 'awake'); step(10); e.cut(w); step(8); snap('cut 8'); step(14); snap('cut 22'); step(30); snap('heap');
  },
  golandaz() {
    make(400); step(20); snap('idle'); step(170); snap('patrol'); w.player.place(e.cx - 200, FLOOR); until(() => e.state !== 'idle'); step(8); snap('stance'); at('lob', 10); snap('lights 10'); at('lob', 20); snap('lit 20'); at('lob', 36); snap('cocked 36'); at('lob', 42); snap('throws 42'); at('lob', 48); snap('after 48'); step(30);
    w.player.place(e.cx - 70, FLOOR); until(() => e.state === 'stance' && e.t > 12); snap('backs off'); hit(); step(5); snap('hurt'); step(40); e.ignite(90); step(20); snap('alight'); step(12); snap('alight +12'); until(() => e.dead); step(14); snap('basket'); step(30); snap('down');
  },
};
PLAY[foe]();
if (process.env.PICK) { const keep = process.env.PICK.split(',').map(Number), all = shots.slice(); shots.length = 0; for (const i of keep) shots.push(all[i]); }
const COLS = process.env.PICK ? 4 : 5, k = 0.62, sheet = createCanvas(VW * Z * k * COLS, VH * Z * k * Math.ceil(shots.length / COLS)), g = sheet.getContext('2d');
shots.forEach(([, cv], i) => g.drawImage(cv, (i % COLS) * VW * Z * k, Math.floor(i / COLS) * VH * Z * k, VW * Z * k, VH * Z * k));
fs.writeFileSync(`out/${process.env.PICK ? 'pick' : 'sheet'}-${foe}.png`, sheet.toBuffer('image/png')); console.log(foe, shots.length, 'pictures'); process.exit(0);
