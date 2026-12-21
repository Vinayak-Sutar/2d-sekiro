import { TAU, approach, clamp, easeInOut, easeOutCubic } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Key, drawing } from '../enemies/keyed';
import { Pose, track } from '../player/monkeyRig';
import { moveOn } from '../skills/cast';
import type { SkillDef } from '../skills/skill';
import type { Effect } from '../render/fx';
import type { Player } from '../player/player';
import { Knife, drawKnife, seek } from './flying';
import { registerTool } from './pouch';

const DT = 1 / 60, LAUNCH = 13, END = 29;

const REST: Partial<Pose> = { lean: 0.14, chest: 0.08, head: -0.06, twist: -0.4, armF: -0.4, elbF: 0.36, armB: 0.3, elbB: 0.5, sword: 2.74, eye: 1 };
const REACH: Partial<Pose> = { lean: 0.16, chest: 0.12, head: -0.1, twist: 0.15, armF: -0.2, elbF: 0.5, armB: -0.35, elbB: 1.25, sword: 2.66, eye: 1 };
/** three blades fanned between the fingers, up behind the ear */
const COCK: Partial<Pose> = { lean: -0.17, chest: -0.22, head: 0.2, twist: 0.45, armF: 0.5, elbF: 0.5, armB: 2.66, elbB: 1.75, sword: 2.4, eye: 1 };
const THROW: Partial<Pose> = { lean: 0.36, chest: 0.24, head: -0.34, twist: -0.85, armF: -0.95, elbF: 0.3, armB: 1.55, elbB: 0.04, sword: 2.95, eye: 1 };
const FOLLOW: Partial<Pose> = { lean: 0.46, chest: 0.28, head: -0.42, twist: -0.9, armF: -0.85, elbF: 0.35, armB: 0.5, elbB: 0.3, sword: 2.9, eye: 1 };

const keys = (f: number, b: number): Key[] => {
  const fwd = clamp(f + 6, 13, 18);
  return [
    { t: 0, p: REST, hip: 19, f: [f, 0], b: [b, 0] },
    { t: 4, p: REACH, hip: 18, hx: -0.6, f: [f, 0], b: [b, 0], ease: easeInOut },
    { t: 10, p: COCK, hip: 19.4, hx: -3, f: [f + 2, 3], b: [b, 0], ease: easeOutCubic },
    { t: LAUNCH, p: THROW, hip: 16.2, hx: 4, f: [fwd, 0], b: [b, 0], ease: (u) => u * u },
    { t: LAUNCH + 4, p: FOLLOW, hip: 15.8, hx: 4.8, f: [fwd, 0], b: [b, 0], ease: easeOutCubic },
    { t: LAUNCH + 8, p: FOLLOW, hip: 16, hx: 4.6, f: [fwd, 0], b: [b, 0] },
    { t: END, p: REST, hip: 18.6, hx: 1.4, f: [fwd, 0], b: [b, 0], ease: easeInOut },
  ];
};

/** The three blades in his hand, and the light that runs along them before they fly. */
class Fan implements Effect {
  front = true;
  constructor(private p: Player) {}
  private get on() { return this.p.state === 'skill' && this.p.skill === def && this.p.t <= LAUNCH; }
  update() { return this.on; }
  draw(c: CanvasRenderingContext2D) {
    const p = this.p, t = p.t;
    if (!this.on || t < 4) return;
    const j = p.joints, h = p.toWorld(j.haB), e = p.toWorld(j.elB), open = clamp((t - 4) / 5, 0, 1), a = Math.atan2(h.y - e.y, h.x - e.x);
    for (const i of [-1, 0, 1]) { c.save(); c.translate(h.x, h.y); c.rotate(a + i * 0.42 * open); c.translate(1.5, 0); drawKnife(c, 0.95); c.restore(); }
    const k = 1 - Math.abs(t - 10) / 3;
    if (k <= 0) return;
    const x = h.x + Math.cos(a) * 11, y = h.y + Math.sin(a) * 11, L = 9 * k;
    c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = '#fff6dc';
    c.beginPath(); for (let i = 0; i < 8; i++) { const q = i % 2 ? 1.1 * k : L, b = (i / 8) * TAU + 0.3; c.lineTo(x + Math.cos(b) * q, y + Math.sin(b) * q); } c.fill();
    c.restore();
  }
}

/**
 * Throwing knives: three at once, fanned between the fingers. On the ground a whip of the arm from behind the ear;
 * in the air he turns over once and lets them go downward as he comes round. Quiet enough to throw from the dark.
 */
const def: SkillDef = {
  id: 'knives',
  name: 'Throwing Knives',
  hud: 'Knives',
  cost: 0,
  stock: 5,
  quiet: true,
  allowAir: true,
  usesSword: false,
  cancelFrom: LAUNCH + 2,
  start(p, w) {
    const j = p.joints, d = p.skillData;
    d.air = p.onGround ? 0 : 1;
    d.lead = j.anF.x >= j.anB.x ? 1 : 0;
    d.front = clamp(Math.max(j.anF.x, j.anB.x), 2, 14);
    d.back = clamp(Math.min(j.anF.x, j.anB.x), -14, -4);
    const mx = input.moveX();
    if (mx) p.facing = mx;
    w.fx.push(new Fan(p));
    sfx.play('cloth', 0.8);
  },
  update(p, w, t) {
    if (p.skillData.air) { // held up by the turn
      p.vy = approach(p.vy, t < LAUNCH ? -30 : 140, 2600 * DT);
      p.vx = approach(p.vx, 0, 700 * DT);
    } else {
      p.vx = approach(p.vx, 0, 2400 * DT);
      p.applyGravity();
    }
    p.physics(w);
    if (t === 5) sfx.play('sheathe', 0.6);
    if (t === 9 && p.skillData.air) sfx.play('swish', 0.5);
    if (t === LAUNCH) {
      p.spend(w, this);
      const h = p.toWorld(p.joints.haB), x = p.cx + p.facing * 12, y = p.skillData.air ? clamp(h.y, p.y + 6, p.y + p.h - 6) : p.y + p.h - 25;
      const down = input.held('down'), up = input.held('up') && !p.skillData.air;
      const aimed = seek(p, w, x, y, 420, 0.5, p.skillData.air ? 1.25 : 0.4);
      const a = up ? -0.45 : p.skillData.air ? (down ? 1.0 : aimed ?? 0.55) : aimed ?? 0, spread = p.skillData.air ? 0.15 : 0.065;
      for (const i of [-1, 0, 1]) w.actors.push(new Knife(x, y + i * 2, Math.cos(a + i * spread) * 660 * p.facing, Math.sin(a + i * spread) * 660));
      sfx.play('knife');
      w.camera.addTrauma(0.08);
      p.vx -= p.facing * 40;
    }
    return t >= END || moveOn(t, LAUNCH + 4);
  },
  pose(p, t) {
    if (!p.skillData.air) return drawing(keys(p.skillData.front, p.skillData.back), t, p.skillData.lead === 1);
    const tuck = { legF: 1.5, kneeF: 1.9, legB: 0.7, kneeB: 1.7 }, open = { legF: 0.5, kneeF: 0.7, legB: -0.65, kneeB: 0.5 };
    const ps = track(t, [
      [0, { ...REST, ...open }], [6, { ...REACH, ...tuck, lean: 0.4, chest: 0.3 }, easeOutCubic], [10, { ...COCK, ...tuck, lean: 0.1 }, easeInOut],
      [LAUNCH, { ...THROW, ...open, armB: 1.0 }, easeInOut], [LAUNCH + 5, { ...FOLLOW, ...open, armB: 0.35 }, easeOutCubic], [END, { ...REST, ...open }, easeInOut],
    ]);
    ps.rot = easeInOut(clamp((t - 1) / (LAUNCH - 1), 0, 1)) * TAU;
    if (ps.rot >= TAU - 1e-6) ps.rot = 0;
    ps.ground = p.onGround;
    return ps;
  },
};

registerTool(0, def);
