import { TAU, easeInOut, easeOutCubic, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { Key, drawing } from '../enemies/keyed';
import { Pose, solve } from '../player/monkeyRig';
import { FIRST, SEAL, begin, before, lips, mix, moveOn, now, reach, seg, settle, stand } from '../skills/cast';
import type { SkillDef } from '../skills/skill';
import type { Player } from '../player/player';
import { HERB, SleepDart, seek } from './flying';
import { registerTool } from './pouch';

const UP = FIRST + 7, PUFF = UP + 15, END = PUFF + 26;

const KNEEL: Partial<Pose> = { ...SEAL, lean: 0.1, chest: 0.02, head: -0.04, twist: -0.1 };
const FILL: Partial<Pose> = { ...KNEEL, lean: 0.0, chest: -0.16, head: 0.1 };
const BLOW: Partial<Pose> = { ...KNEEL, lean: 0.2, chest: 0.14, head: -0.16 };

const keys = (p: Player): Key[] => [
  ...settle(p),
  { t: UP, p: KNEEL, hip: 13.9, hx: -0.4, f: [11.5, 0], b: [-9.5, 1.6], ease: easeInOut },
  { t: PUFF - 3, p: FILL, hip: 14, hx: -1.4, f: [11.5, 0], b: [-9.5, 1.6], ease: easeInOut },
  { t: PUFF, p: BLOW, hip: 13.7, hx: 0.6, f: [11.5, 0], b: [-9.5, 1.6], ease: easeOutCubic },
  { t: PUFF + 9, p: KNEEL, hip: 13.9, hx: -0.2, f: [11.5, 0], b: [-9.5, 1.6], ease: easeInOut },
  { t: END, p: SEAL, hip: 18.6, hx: 0.6, f: [9.5, 0], b: [-9, 0], ease: easeInOut },
];
/** How far the pipe has come from in front of his chest up to his lips. */
const raised = (c: number) => seg(c, UP - 5, UP + 1) * (1 - seg(c, PUFF + 8, PUFF + 15));

/**
 * The sleep dart: a length of bamboo out of the sash, turned over once in the fingers, a knee on the ground, a breath
 * held, and one small dart. It makes no sound worth hearing, so it can be used without leaving the dark.
 */
const def: SkillDef = {
  id: 'sleepDart',
  name: 'Sleep Dart',
  hud: 'Sleep',
  cost: 0,
  stock: 3,
  quiet: true,
  allowAir: false,
  usesSword: false,
  handsFree: true,
  cancelFrom: 4,
  start(p) { begin(p, this); sfx.play('cloth', 0.7); },
  update(p, w, t) {
    const c = now(p, t);
    if (!stand(p, w)) return true;
    if (c === FIRST - 4 || c === PUFF + 12) sfx.play('swish', 0.35);
    if (c === UP + 2) sfx.play('inhale', 0.5);
    if (c === PUFF) {
      p.spend(w, this);
      const m = p.toWorld(lips(p.joints)), x = m.x + p.facing * 29, y = m.y + 0.4, a = seek(p, w, m.x, y, 520, 0.4, 0.4) ?? 0;
      w.actors.push(new SleepDart(x, y, Math.cos(a) * 760 * p.facing, Math.sin(a) * 760));
      sfx.play('puff');
      for (let i = 0; i < 8; i++) w.particles.spawn({ type: 'dust', x, y, vx: p.facing * rand(30, 120), vy: rand(-16, 12), life: rand(0.25, 0.5), size: rand(1.5, 3.4), color: i % 2 ? 'rgba(240,236,220,0.5)' : HERB, drag: 0.9 });
    }
    return c >= END || (c > PUFF + 8 && moveOn(c, PUFF + 8));
  },
  pose(p, t) {
    const c = now(p, t), out = drawing(keys(p), c, p.skillData.lead === 1), w = seg(c, 6, 13) * (1 - seg(c, PUFF + 16, END));
    if (w <= 0) return out;
    const j = solve(out), k = raised(c), q = lips(j), at = before(j, -1.5, 8.5);
    return reach(out, j, mix({ x: at.x - 0.8, y: at.y }, { x: q.x + 5.2, y: q.y + 0.9 }, k), mix({ x: at.x + 1.6, y: at.y }, { x: q.x + 11.2, y: q.y + 0.9 }, k), w);
  },
  sign(p, t) {
    const c = now(p, t);
    if (c < 10 || c > PUFF + 22) return undefined;
    // turned over in the fingers on the way up, and again on the way back to his sash
    const on = easeInOut(Math.min(1, (c - 10) / (UP - 10))), off = seg(c, PUFF + 9, PUFF + 21);
    return { id: 'pipe', glow: 0, hot: 0, ang: lerp(-TAU * 1.12, 0, on) + off * TAU * 0.8, slide: lerp(0, 1, raised(c)) };
  },
};

registerTool(1, def);
