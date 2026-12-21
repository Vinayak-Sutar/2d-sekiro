import { TAU, Vec, clamp, easeInOut, easeOutCubic, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Key, drawing } from '../enemies/keyed';
import { CustomFx, Ring } from '../render/fx';
import { glow } from '../render/fire';
import { solve } from '../player/monkeyRig';
import type { Pose } from '../player/monkeyRig';
import type { Player } from '../player/player';
import type { World } from '../world';
import { CALM, FIRST, SEAL, Seal, before, begin, mix, moveOn, now, pay, reach, seg, settle, stand, strike } from './cast';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';

/**
 * Levitate. The hands are cupped low, as if under something heavy; he sinks with it, and lifts. Everyone near the
 * place he is lifting is gathered together and hangs in the air, until it lets them fall.
 */
const DIP = 24, LIFT = 30, HOLD = 42, END = 58, RADIUS = 85;
const UP: Partial<Pose> = { ...CALM, lean: -0.1, chest: -0.2, head: -0.06, twist: -0.15 };

/** Where it takes hold: on the nearest foe ahead, or a little way off if there is none. */
function place(p: Player, w: World): number {
  let best = Infinity;
  for (const e of w.enemies) {
    const d = (e.cx - p.cx) * p.facing;
    if (!e.dead && !e.passive && d > 6 && d < 240 && Math.abs(e.feetY - p.y - p.h) < 90) best = Math.min(best, d);
  }
  return p.cx + p.facing * (best === Infinity ? 105 : best);
}

/** The place where the weight goes out of things: the light gathers in, then stands up. */
function rift(w: World, x: number, y: number) {
  w.fx.push(new Ring(x, y - 30, 70, 8, 0.3, '#cdbcff', 3));
  w.fx.push(new CustomFx(0.9, (c, k) => {
    const on = Math.min(1, k * 6) * (1 - k);
    glow(c, x, y - 34, 78, '160,130,255', 0.5 * on);
    c.save(); c.translate(x, y + 2); c.scale(1, 0.24);
    for (let i = 0; i < 4; i++) { const r = RADIUS * Math.max(0, 1 - ((k * 1.6 + i * 0.25) % 1)); c.strokeStyle = `rgba(205,190,255,${0.9 * on})`; c.lineWidth = 2.4; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); }
    c.restore();
  }, false));
  for (let i = 0; i < 18; i++) w.particles.spawn({ type: 'chakra', x: x + rand(-RADIUS, RADIUS) * 0.8, y: y - rand(0, 6), vx: 0, vy: rand(-130, -50), life: rand(0.4, 0.9), size: rand(0.8, 2), color: '#cdbcff', drag: 0.97 });
}

const keys = (first: Key[]): Key[] => [
  ...first,
  { t: FIRST + 3, p: SEAL, hip: 18.3, f: [9.5, 0], b: [-9, 0] },
  { t: DIP, p: { ...CALM, lean: 0.24, chest: 0.2, head: 0.06 }, hip: 16, hx: 0.6, f: [9.5, 0], b: [-9, 0], ease: easeInOut },
  { t: LIFT, p: UP, hip: 20.2, hx: -0.4, f: [9.5, 0], b: [-9, 0], ease: easeInOut },
  { t: HOLD, p: { ...UP, lean: -0.06, chest: -0.16 }, hip: 20, hx: -0.2, f: [9.5, 0], b: [-9, 0], ease: easeInOut },
  { t: END, p: CALM, hip: 19.3, hx: 0.4, f: [10, 0], b: [-9, 0], ease: easeInOut },
];

const def: SkillDef = {
  id: 'levitate',
  name: 'Levitate',
  hud: 'Lift',
  about: 'Foes are drawn together, hang in the air open to every blow, then drop.',
  cost: 40,
  allowAir: false,
  usesSword: false,
  handsFree: true,
  cancelFrom: 4,
  start(p, w) {
    begin(p, this);
    w.fx.push(new Seal(p, this, '175,150,255', 6, HOLD));
    sfx.play('cloth', 0.7);
  },
  update(p, w, t) {
    const c = now(p, t);
    if (!stand(p, w)) return true;
    if (c === FIRST) strike(p, w, '#cdbcff', 1.25);
    if (c === LIFT - 2) {
      pay(p, this);
      const x = place(p, w), y = p.y + p.h;
      rift(w, x, y);
      sfx.play('lift');
      for (const e of w.enemies) {
        if (Math.abs(e.cx - x) > RADIUS || Math.abs(e.feetY - y) > 90) continue;
        if (e.snare(w, 'lift', 165, 4)) e.vx = (x - e.cx) * 4; // gathered in, not quite into one another
      }
      w.camera.addTrauma(0.16);
      input.rumble(260, 0.6, 0.3);
    }
    return moveOn(c, LIFT + 6) || c >= END;
  },
  pose(p, t) {
    const c = now(p, t), out = drawing(keys(settle(p)), c, p.skillData.lead === 1);
    const w = seg(c, 5, 12) * (1 - seg(c, HOLD, HOLD + 13));
    if (w <= 0) return out;
    const j = solve(out), o = c < FIRST && c >= FIRST - 4 ? Math.sin((Math.PI * (FIRST - c)) / 4.6) : 0, up = easeOutCubic(clamp((c - DIP - 1) / (LIFT - DIP), 0, 1));
    const low = mix(before(j, -4.5, 9), before(j, -8.5, 8.5), seg(c, FIRST + 2, DIP)), shake = c > LIFT && c < HOLD ? Math.sin(c * 2.2) * 0.25 : 0;
    const f: Vec = { x: j.shF.x + 13, y: j.shF.y - 6.6 + shake }, b: Vec = { x: j.shB.x + 8.4, y: j.shB.y - 11.6 - shake };
    return reach(out, j, mix({ x: low.x - 0.7 - 2.4 * o, y: low.y + 0.3 + 1.4 * o }, f, up), mix({ x: low.x + 0.8 + 1.8 * o, y: low.y - 1.6 * o }, b, up), w);
  },
  sign(p, t) {
    const c = now(p, t);
    return c >= FIRST && c < DIP + 2 ? { id: 'bowl', glow: 0.35 + 0.65 * Math.exp(-(c - FIRST) / 4), hot: 0, rgb: '185,160,255' } : undefined;
  },
};

registerSkill(def);
