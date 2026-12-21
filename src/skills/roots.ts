import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Key, drawing } from '../enemies/keyed';
import { CustomFx } from '../render/fx';
import { glow } from '../render/fire';
import { solve } from '../player/monkeyRig';
import type { Pose } from '../player/monkeyRig';
import type { Actor, World } from '../world';
import { CALM, FIRST, SEAL, Seal, before, begin, mix, moveOn, now, pay, reach, seg, settle, stand, strike } from './cast';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';

/**
 * Root Snare. The fingers are laced with two pointing at the earth; then he drops to a knee and puts both hands to
 * the ground. Roots run out under it ahead of him and come up round the legs of everyone they reach.
 */
const RAISE = 23, SLAM = 28, RISE = 40, END = 58;
const DOWN: Partial<Pose> = { ...CALM, lean: 0.92, chest: 0.42, head: -0.5, twist: -0.1 };

/** The roots on their way: they tear the ground open as they go, and stop at a wall or a drop. */
class RootRun implements Actor {
  private gone = 0;
  private next = 0;
  private seen = new Set<unknown>();
  constructor(private x: number, private y: number, private dir: number) {}
  update(w: World): boolean {
    const step = 8.5;
    this.x += this.dir * step; this.gone += step;
    if (w.map.solidAt(this.x, this.y - 8) || !w.map.standableAt(this.x, this.y + 4) || this.gone > 235) return false;
    if (this.gone > this.next) {
      this.next += 11;
      sprout(w, this.x + rand(-3, 3), this.y, rand(9, 19), this.dir);
      w.particles.dust(this.x, this.y, 1, -this.dir);
      if (Math.random() < 0.5) w.particles.stones(this.x, this.y - 2, 1, '#3a3022');
    }
    for (const e of w.enemies) {
      if (this.seen.has(e) || e.dead || Math.abs(e.feetY - this.y) > 30 || Math.abs(e.cx - this.x) > e.w / 2 + 10) continue;
      this.seen.add(e);
      if (e.snare(w, 'root', 190, 8)) {
        sfx.play('roots', 0.8);
        w.particles.stones(e.cx, this.y - 2, 10, '#3a3022');
        w.particles.dust(e.cx, this.y, 8);
        w.camera.addTrauma(0.2);
        w.time.stop(3);
      }
    }
    return true;
  }
  draw() { /* it is seen by what it leaves behind */ }
}

/** One root breaking the surface, bent over the way it is going, and sinking back. */
function sprout(w: World, x: number, y: number, h: number, dir: number) {
  const bend = rand(0.5, 1.2) * dir;
  w.fx.push(new CustomFx(0.8, (c, k) => {
    const up = k < 0.16 ? easeOutCubic(k / 0.16) : 1 - Math.pow((k - 0.16) / 0.84, 3), q = h * up;
    if (q < 0.5) return;
    glow(c, x, y - 2, 13, '130,220,110', 0.35 * (1 - k));
    for (const [col, r] of [['#20160e', 3.4], ['#5a3f26', 2.4], ['#8d6b3d', 0.8]] as const) {
      c.fillStyle = col; c.beginPath();
      c.moveTo(x - r, y + 1);
      c.quadraticCurveTo(x - r * 0.4, y - q * 0.8, x + bend * q * 0.7, y - q * (r > 3 ? 1.06 : 0.98));
      c.quadraticCurveTo(x + r * 0.9, y - q * 0.45, x + r, y + 1);
      c.fill();
    }
  }, Math.random() < 0.5));
}

const keys = (first: Key[]): Key[] => [
  ...first,
  { t: RAISE - 4, p: SEAL, hip: 18.3, f: [9.5, 0], b: [-9, 0] },
  { t: RAISE, p: { ...CALM, lean: -0.1, chest: -0.16, head: 0.02 }, hip: 19.8, hx: -1, f: [9.5, 0], b: [-9, 0], ease: easeInOut },
  { t: SLAM, p: DOWN, hip: 13.9, hx: 2.4, f: [12.5, 0], b: [-10, 1.6], ease: (u) => u * u },
  { t: SLAM + 3, p: { ...DOWN, lean: 0.98 }, hip: 13.5, hx: 2.6, f: [12.5, 0], b: [-10, 1.6], ease: easeOutCubic },
  { t: RISE, p: DOWN, hip: 13.9, hx: 2.4, f: [12.5, 0], b: [-10, 1.6], ease: easeInOut },
  { t: RISE + 9, p: { ...CALM, lean: 0.34, chest: 0.16, head: -0.1 }, hip: 16, hx: 2, f: [12, 0], b: [-9.5, 0.6], ease: easeInOut },
  { t: END, p: CALM, hip: 19.2, hx: 0.8, f: [11, 0], b: [-9, 0], ease: easeInOut },
];

const def: SkillDef = {
  id: 'roots',
  name: 'Root Snare',
  hud: 'Roots',
  about: 'Roots run along the ground and hold everyone they reach for three seconds.',
  cost: 30,
  allowAir: false,
  usesSword: false,
  handsFree: true,
  cancelFrom: 4,
  start(p, w) {
    begin(p, this);
    w.fx.push(new Seal(p, this, '130,225,120', 8, SLAM + 10));
    sfx.play('cloth', 0.7);
  },
  update(p, w, t) {
    const c = now(p, t);
    if (!stand(p, w)) return true;
    if (c === FIRST) strike(p, w, '#a8e88a', 1);
    if (c === SLAM) {
      pay(p, this);
      const x = p.cx + p.facing * 18, y = p.y + p.h;
      w.actors.push(new RootRun(x, y, p.facing));
      sfx.play('slam', 0.6); sfx.play('roots', 0.7);
      w.particles.dust(x, y, 12, p.facing);
      w.particles.stones(x, y - 2, 8, '#3a3022');
      w.camera.addTrauma(0.3);
      input.rumble(160, 0.4, 0.8);
    }
    return moveOn(c, SLAM + 10) || c >= END;
  },
  pose(p, t) {
    const c = now(p, t), out = drawing(keys(settle(p)), c, p.skillData.lead === 1);
    const w = seg(c, 5, 12) * (1 - seg(c, RISE, RISE + 12));
    if (w <= 0) return out;
    const j = solve(out), o = c < FIRST && c >= FIRST - 4 ? Math.sin((Math.PI * (FIRST - c)) / 4.6) : 0;
    const high: Vec = { x: j.head.x + 8.5, y: j.head.y - 2 }, down = clamp((c - RAISE) / (SLAM - RAISE), 0, 1);
    const at = mix(before(j), high, seg(c, FIRST + 3, RAISE)), k = down * down * down;
    // from over the brow straight down to the earth, the hands parting as they land
    return reach(out, j, { x: lerp(at.x - 0.7 - 2.6 * o, 15.5, k), y: lerp(at.y + 0.3 + 1.6 * o, -1.4, k) }, { x: lerp(at.x + 0.8 + 1.8 * o, 19.5, k), y: lerp(at.y - 1.8 * o, -1.3, k) }, w);
  },
  sign(p, t) {
    const c = now(p, t);
    return c >= FIRST && c < SLAM - 1 ? { id: 'knot', glow: 0.3 + 0.7 * Math.exp(-(c - FIRST) / 4), hot: 0, rgb: '150,235,130' } : undefined;
  },
};

registerSkill(def);
