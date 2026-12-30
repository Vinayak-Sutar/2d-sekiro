/**
 * Can they be cheesed? `node out/coasthug.mjs <who> <how> [seconds]`: the hero stands against them and only does one thing.
 * how: stand (nothing), stab (thrust after thrust), spam (cut after cut). Says what they did about it and what it cost him.
 */
import { pictures, seed } from './env';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildCoast } from '../src/level/coast';
import { outfit } from '../src/character/warrior';
await pictures(); outfit.head = 'wanderer';
const who = process.argv[2].toLowerCase(), how = process.argv[3] ?? 'stand', secs = Number(process.argv[4] ?? 40), out: string[] = [];
let hurt = 0, blows = 0, landed = 0, won = 0, died = 0, time = 0, quiet = 0, n = 0; const kinds: Record<string, number> = {};
for (const s of [3, 10, 17, 24]) {
  seed(s); input.releaseAllTouch(); const w: any = new World(buildCoast()), p = w.player, co = w.works, T = co.trials.find((q: any) => q.def.who.toLowerCase() === who), e = T.boss, D = T.def;
  const step = () => { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); };
  w.enemies = w.enemies.filter((q: any) => co.trials.some((t: any) => t.boss === q)); if (T.crew) T.crew = [];
  p.place(D.from === 'left' ? D.x0 + 40 : D.x1 - 40, D.floor); if (D.fog) { T.state = 'pass'; T.t = 50; T.x = p.x; } else input.setTouch(D.from === 'left' ? 'right' : 'left', true); for (let i = 0; i < 300 && !T.on; i++) step(); input.releaseAllTouch();
  let was = '', q = 0, total = 0, f = 0; for (; f < secs * 60 && !e.beaten; f++) {
    const d = e.cx - p.cx, ad = Math.abs(d) - e.w / 2, free = p.state === 'normal' || p.state === 'attack'; input.setTouch('right', free && ad > 24 && d > 0); input.setTouch('left', free && ad > 24 && d < 0); if (free && Math.sign(d) !== p.facing && p.state === 'normal') p.facing = Math.sign(d) || 1;
    if (how === 'stab') input.setTouch('attack', f % 34 < 26); else if (how === 'spam') input.setTouch('attack', f % 14 < 4); else input.setTouch('attack', false);
    const hp = p.hp, key = e.state === 'blow' ? `${e.string[e.idx]}` : ['plough', 'out', 'leap', 'again'].includes(e.state) ? e.state : ''; step();
    if (key && key !== was) { blows++; kinds[key] = (kinds[key] ?? 0) + 1; q = 0; } was = key; if (!key) quiet = Math.max(quiet, ++q);
    if (p.hp < hp) { hurt += hp - p.hp; total += hp - p.hp; landed++; } if (total >= 100 && p.hp <= 0) { died++; break; } if (p.hp < 40) { p.hp = 100; } if (total >= 260) { died++; break; }
  }
  if (e.beaten) won++; time += f / 60; n++;
}
console.log(`${who} ${how}: he wins ${won}/${n}, falls ${died}/${n} (260 health), ${(time / n).toFixed(0)} s each; they struck ${(blows / time * 10).toFixed(1)} times in 10 s, hit ${landed}, ${(hurt / time * 10).toFixed(0)} damage in 10 s, longest quiet ${(quiet / 60).toFixed(1)} s | ${Object.entries(kinds).map(([a, b]) => `${a} ${b}`).join(', ')}`);
process.exit(0);
