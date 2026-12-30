/** The six rings of the coast, fought by the bot: `node out/coastduel.mjs <who> [master,good,first] [seeds]` (the measure in DESIGN.md). HITS / TRACE as in duels.ts; VIT, POST, REGEN try other numbers. */
import { pictures, seed } from './env';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildCoast } from '../src/level/coast';
import { Duelist } from './duelist';
import { outfit } from '../src/character/warrior';
import { TILE } from '../src/physics/tilemap';

await pictures(); outfit.head = 'wanderer';
const who = process.argv[2]; let w: any, p: any, e: any, T: any, bad = 0;
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const duel = (level: string, s: number) => {
  seed(s); input.releaseAllTouch(); w = new World(buildCoast()); p = w.player; const co = w.works; T = co.trials.find((q: any) => q.def.who.toLowerCase() === who); e = T.boss; const D = T.def; w.enemies = w.enemies.filter((q: any) => co.trials.some((t: any) => t.boss === q));
  p.place(D.from === 'left' ? D.x0 + 40 : D.x1 - 40, D.floor); if (D.fog) { T.state = 'pass'; T.t = 50; T.x = p.x; } else input.setTouch(D.from === 'left' ? 'right' : 'left', true); for (let i = 0; i < 300 && !T.on; i++) step(); input.releaseAllTouch();
  if (process.env.VIT) e.vitalityMult *= Number(process.env.VIT); if (process.env.POST) e.postureMax *= Number(process.env.POST); if (process.env.REGEN) e.postureRegen *= Number(process.env.REGEN); if (process.env.DELAY) e.postureDelay = Number(process.env.DELAY);
  const bot = new Duelist(level), from: Record<string, number> = {}; let hurt = 0, f = 0, breaks = 0, brk = false, idle = 0, longest = 0, back = 0;
  for (; f < 60 * 200 && !e.beaten && p.state !== 'dead'; f++) {
    bot.press(p, e); const hp = p.hp, his = e.hp, po = e.posture, st = `${e.state}${e.state === 'blow' ? ':' + e.string[e.idx] : ''}`; step();
    if (process.env.WATCH && e.state === 'blow' && e.string[e.idx] === process.env.WATCH && e.t >= e.current.hit + (e.hold ?? 0) - 12 && e.t <= e.current.hit + (e.hold ?? 0) + 4) console.log((f / 60).toFixed(2), e.t, e.hold, 'in', bot.was, bot.plan, p.state, p.t, p.onGround ? 'ground' : 'air', 'dx', (e.cx - p.cx) | 0, 'f', e.facing, 'feet', (e.feetY - p.y - p.h) | 0, 'peril', e.perilousT, hp > p.hp ? 'HURT' : '');
    if (!brk && e.state !== 'broken' && e.posture < po) back += po - e.posture;
    if (p.hp < hp) { hurt += hp - p.hp; from[st] = (from[st] ?? 0) + hp - p.hp; if (process.env.HITS) console.log((f / 60).toFixed(1), st, 'e.t', e.t, 'gap', bot.gap | 0, 'plan', bot.plan, 'in', bot.was, p.state, '-', (hp - p.hp) | 0); }
    if (e.hp < his || e.posture > po) idle = 0; else longest = Math.max(longest, ++idle);
    if ((e.state === 'broken') !== brk) { brk = !brk; if (brk) breaks++; }
    if (![p.x, e.x, e.y, e.posture, e.hp].every(Number.isFinite)) { console.log('A NUMBER WENT WRONG'); bad++; break; } if (e.x < D.x0 - 3 || e.x + e.w > D.x1 + 3) { console.log('HE LEFT HIS RING', st, e.x / TILE); bad++; break; }
    if (process.env.TRACE && f % 30 === 0) console.log((f / 60).toFixed(1), st, e.t, 'gap', bot.gap | 0, p.state, 'hp', p.hp | 0, 'his', e.hp | 0, 'post', e.posture | 0, bot.plan, bot.was, 'x', (p.cx / TILE).toFixed(1), (e.cx / TILE).toFixed(1));
  }
  input.releaseAllTouch(); return { win: e.beaten, time: f / 60, flasks: bot.flasks, hurt, breaks, from, longest: longest / 60, back: back / e.postureMax, mounts: bot.mounts, tries: bot.tries, his: e.hp / e.maxHp, marks: e.marks };
};
for (const level of (process.argv[3] ?? 'master,good,first').split(',')) {
  const n = Number(process.argv[4] ?? 5), out = Array.from({ length: n }, (_, i) => duel(level, i * 7 + 3)), won = out.filter((o) => o.win), avg = (l: number[]) => (l.length ? l.reduce((a, q) => a + q, 0) / l.length : NaN), from: Record<string, number> = {};
  for (const o of out) for (const [q, v] of Object.entries(o.from)) from[q] = (from[q] ?? 0) + v / n;
  console.log(`${who} ${level}: wins ${won.length}/${n}, ${avg(won.map((o) => o.time)).toFixed(0)}s, flasks ${avg(out.map((o) => o.flasks)).toFixed(1)}, hurt ${avg(out.map((o) => o.hurt)).toFixed(0)}, breaks ${avg(out.map((o) => o.breaks)).toFixed(1)}, posture regained ${avg(out.map((o) => o.back)).toFixed(2)} bars, jump counters ${avg(out.map((o) => o.mounts)).toFixed(1)} of ${avg(out.map((o) => o.tries)).toFixed(1)}, longest quiet ${Math.max(...out.map((o) => o.longest)).toFixed(0)}s, lost at ${out.filter((o) => !o.win).map((o) => `${o.time.toFixed(0)}s m${o.marks} ${(o.his * 100) | 0}%`).join(' ')} | ${Object.entries(from).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([q, v]) => `${q} ${v.toFixed(0)}`).join(', ')}`);
}
process.exit(bad ? 1 : 0);
