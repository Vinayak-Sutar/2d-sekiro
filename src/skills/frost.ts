import { TAU, Vec, easeInOut, easeOutCubic, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Key, drawing } from '../enemies/keyed';
import { CustomFx } from '../render/fx';
import { glow } from '../render/fire';
import { crystal } from '../render/holds';
import { solve } from '../player/monkeyRig';
import type { Pose } from '../player/monkeyRig';
import type { World } from '../world';
import { CALM, FIRST, SEAL, Seal, before, begin, mix, moveOn, now, pay, reach, seg, settle, stand, strike } from './cast';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';

/**
 * Frost Palm. The palms are pressed together, drawn back to the hip, and pushed out: a breath of winter goes over the
 * ground in front of him. It hardly hurts, and whoever it touches is shut in ice where he stands.
 */
const BACK = 22, PUSH = 27, HOLD = 37, END = 50, RANGE = 135;

/** Frost running out over the ground, and the crystals it leaves standing for a moment. */
function winter(w: World, x: number, y: number, dir: number) {
  const ice = Array.from({ length: 22 }, (_, i) => { const u = (i + rand(0, 0.9)) / 22; return { x: x + dir * (12 + u * RANGE), at: u * 0.15, h: (9 + 20 * Math.sin(Math.PI * (0.2 + 0.7 * u))) * rand(0.6, 1.15), w: rand(5, 9), tilt: dir * rand(0.05, 0.55), up: rand(0, 4) }; });
  w.fx.push(new CustomFx(1.5, (c, k) => {
    const t = Math.min(1, k * 7), fade = Math.min(1, (1 - k) * 2.5);
    c.save(); c.translate(x + dir * (RANGE * t * 0.5 + 6), y + 1); c.scale(1, 0.16);
    c.globalAlpha = 0.6 * fade; c.fillStyle = '#d8f3fd'; c.beginPath(); c.ellipse(0, 0, RANGE * t * 0.54 + 4, 34, 0, 0, TAU); c.fill(); // rime on the ground
    c.restore();
    c.globalAlpha = 1;
    for (const q of ice) {
      const g = (k - q.at) / 0.1;
      if (g > 0) crystal(c, q.x, y + q.up, q.w * Math.min(1, g * 1.4), q.h * easeOutCubic(Math.min(1, g)) * (0.6 + 0.4 * fade), q.tilt, fade);
    }
  }, true));
  w.fx.push(new CustomFx(0.5, (c, k) => { // the breath itself
    const len = RANGE * easeOutCubic(Math.min(1, k * 2.2)), a = 1 - k;
    for (let i = 0; i < 6; i++) { const u = (i + 0.6) / 6; glow(c, x + dir * len * u, y - 26 + 8 * u * Math.sin(k * 9 + i), 16 + 28 * u, '190,232,255', 0.17 * a); }
    c.lineCap = 'round'; c.globalAlpha = 0.8 * a; c.strokeStyle = '#f2fcff';
    for (let i = 0; i < 7; i++) {
      const s = (i - 3) / 3, from = len * Math.min(0.85, k * 1.3);
      c.lineWidth = 1.5 - Math.abs(s) * 0.6; c.beginPath(); c.moveTo(x + dir * from, y - 27 + s * 22 * (from / RANGE));
      c.quadraticCurveTo(x + dir * (from + len) * 0.5, y - 28 + s * 30 * ((from + len) / 2 / RANGE), x + dir * len, y - 26 + s * 26 * (len / RANGE)); c.stroke();
    }
    c.globalAlpha = 1;
  }));
  for (let i = 0; i < 26; i++) w.particles.spawn({ type: 'spark', x: x + dir * rand(0, 14), y: y - 27 + rand(-5, 5), vx: dir * rand(140, 460), vy: rand(-70, 70), life: rand(0.25, 0.6), size: rand(0.7, 1.3), color: '#e2f6ff', drag: 0.93 });
}

const PULL: Partial<Pose> = { ...CALM, lean: -0.05, chest: -0.06, head: 0.06, twist: 0.25 };
const THRUST: Partial<Pose> = { ...CALM, lean: 0.3, chest: 0.16, head: -0.22, twist: -0.1 };
const keys = (first: Key[]): Key[] => [
  ...first,
  { t: FIRST + 1, p: SEAL, hip: 18.3, f: [9.5, 0], b: [-9, 0] },
  { t: BACK, p: PULL, hip: 17.6, hx: -3, f: [10.5, 1.8], b: [-9, 0], ease: easeInOut },
  { t: PUSH, p: THRUST, hip: 16.4, hx: 4, f: [16, 0], b: [-9, 0], ease: easeInOut },
  { t: HOLD, p: { ...THRUST, lean: 0.33 }, hip: 16.2, hx: 4.4, f: [16, 0], b: [-9, 0], ease: easeOutCubic },
  { t: END, p: CALM, hip: 18.8, hx: 1.6, f: [13, 0], b: [-9, 0], ease: easeInOut },
];

const def: SkillDef = {
  id: 'frost',
  name: 'Frost Palm',
  hud: 'Frost',
  about: 'A cold breath off the palms. Little harm, but whoever it touches is frozen.',
  cost: 30,
  allowAir: false,
  usesSword: false,
  handsFree: true,
  cancelFrom: 4,
  start(p, w) {
    begin(p, this);
    w.fx.push(new Seal(p, this, '150,220,255', 6, PUSH + 6));
    sfx.play('cloth', 0.7);
  },
  update(p, w, t) {
    const c = now(p, t);
    if (!stand(p, w)) return true;
    if (c === FIRST) strike(p, w, '#c6efff', 1.5);
    if (c === PUSH) {
      pay(p, this);
      winter(w, p.cx + p.facing * 12, p.y + p.h, p.facing);
      sfx.play('frost');
      w.camera.addTrauma(0.16);
      input.rumble(140, 0.7, 0.3);
      p.vx = -p.facing * 50;
    }
    if (c >= PUSH && c < PUSH + 9) { // it reaches the near ones first
      const from = ((c - PUSH) / 9) * RANGE, to = ((c - PUSH + 1) / 9) * RANGE;
      for (const e of w.enemies) {
        const d = Math.max(0, (e.cx - p.cx) * p.facing - e.w / 2);
        if ((e.cx - p.cx) * p.facing < 0 || d < from || d >= to || Math.abs(e.feetY - p.y - p.h) > 64) continue;
        if (e.snare(w, 'frost', 165, 10)) { sfx.play('shatter', 0.35); w.time.stop(3); }
      }
    }
    return moveOn(c, PUSH + 7) || c >= END;
  },
  pose(p, t) {
    const c = now(p, t), out = drawing(keys(settle(p)), c, p.skillData.lead === 1);
    const w = seg(c, 5, 12) * (1 - seg(c, HOLD, HOLD + 11));
    if (w <= 0) return out;
    const j = solve(out), o = c < FIRST && c >= FIRST - 4 ? Math.sin((Math.PI * (FIRST - c)) / 4.6) : 0;
    const hip: Vec = { x: j.chest.x + 1.2, y: j.chest.y + 6.4 }, out2: Vec = { x: j.chest.x + 14.2, y: j.chest.y - 1.4 };
    const at = mix(mix(before(j, 0.8), hip, seg(c, FIRST + 2, BACK)), out2, seg(c, BACK, PUSH));
    return reach(out, j, { x: at.x - 0.7 - 2.6 * o, y: at.y + 0.3 + 1.6 * o }, { x: at.x + 0.8 + 1.8 * o, y: at.y - 1.8 * o }, w);
  },
  sign(p, t) {
    const c = now(p, t);
    if (c < FIRST || c > HOLD + 2) return undefined;
    return c < BACK + 2 ? { id: 'palms', glow: 0.35 + 0.65 * Math.exp(-(c - FIRST) / 4), hot: 0, rgb: '170,228,255' } : { id: 'ward', glow: 0.75 * Math.exp(-Math.max(0, c - PUSH) / 9), hot: 0, rgb: '170,228,255' };
  },
};

registerSkill(def);
