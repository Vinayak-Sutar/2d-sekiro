/** node out/scan.mjs <foe> <level|-> <seconds> <seeds> <aggression>: what happens in a fight, seed by seed, to choose the best takes */
import { pictures } from './env';
import { trace, type Shot } from './director';
import type { SpawnType } from '../src/level/level01';
const [foe, level, secs, seeds, aggr] = process.argv.slice(2);
await pictures();
const n = Number(aggr ?? 0), KEEP = /perfect|mikiri|deathblow|^kill|hurt|redWarn|postureBreak|guardBreak|split|thunder|howl|roar|counter|jump|zap|slam|heavyHit|rise|gate/;
for (let seed = Number(process.env.FROM ?? 1); seed < Number(process.env.FROM ?? 1) + Number(seeds); seed++) {
  const shot: Shot = { id: 'x', secs: Number(secs), place: level === 'shore' ? 'shore' : level === 'rampart' ? 'rampart' : 'jungle', level: level === '-' ? undefined : (level as never), seed,
    setup({ w }) { if (level === '-') w.spawnFoe(foe as SpawnType); else { w.player.place(w.enemies[0].cx - 200, w.player.y + w.player.h); if (process.env.POST) w.enemies[0].posture = w.enemies[0].postureMax * Number(process.env.POST); } w.player.keepReady = true; },
    play({ f, foe: e, w, press }) { if (!e) return; if (e.state === 'broken') { if (f % 8 === 0) press('attack'); } else if (n && f % n === 0 && Math.abs(e.cx - w.player.cx) < 70) press('attack'); } };
  const r = trace(shot); let out = '', last = '';
  for (const [f, s] of r.log) if (KEEP.test(s) && !(s === last && s !== 'perfect')) { out += ` ${s}${f}`; last = s; }
  console.log(`${foe} seed ${seed} missed ${r.left}:${out}`);
}
process.exit();
