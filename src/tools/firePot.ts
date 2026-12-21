import { TAU, Vec, clamp, easeInOut, easeOutCubic, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Key, drawing } from '../enemies/keyed';
import type { Pose } from '../player/monkeyRig';
import { stand } from '../skills/cast';
import type { SkillDef } from '../skills/skill';
import type { Effect } from '../render/fx';
import type { Player } from '../player/player';
import type { World } from '../world';
import { BLAST, FUSE, Pot, Shot, drawPot, flyPot, struckBy } from './flying';
import { registerTool } from './pouch';

/** frames until the arm is back and ready; then, counted from the moment he lets go: the throw, and the end */
const READY = 12, LAUNCH = 5, END = 24;
const MIN = 190, MAX = 620;

const REST: Partial<Pose> = { lean: 0.14, chest: 0.08, head: -0.06, twist: -0.4, armF: -0.4, elbF: 0.36, armB: 0.3, elbB: 0.5, sword: 2.74, eye: 1 };
const LIGHT: Partial<Pose> = { lean: 0.1, chest: 0.12, head: 0.2, twist: -0.2, armF: -0.1, elbF: 0.6, armB: 0.55, elbB: 1.7, sword: 2.66, eye: 1 };
const COCK: Partial<Pose> = { lean: -0.2, chest: -0.2, head: 0.22, twist: 0.5, armF: 0.9, elbF: 0.3, armB: 2.75, elbB: 1.5, sword: 2.2, eye: 1 };
const THROW: Partial<Pose> = { lean: 0.34, chest: 0.2, head: -0.3, twist: -0.8, armF: -0.9, elbF: 0.35, armB: 1.75, elbB: 0.05, sword: 2.9, eye: 1 };
const FOLLOW: Partial<Pose> = { lean: 0.42, chest: 0.24, head: -0.36, twist: -0.85, armF: -0.85, elbF: 0.35, armB: 0.5, elbB: 0.3, sword: 2.9, eye: 1 };

const wind = (f: number, b: number): Key[] => [
  { t: 0, p: REST, hip: 19, f: [f, 0], b: [b, 0] },
  { t: 5, p: LIGHT, hip: 18.4, f: [f, 0], b: [b, 0], ease: easeInOut },
  { t: READY, p: COCK, hip: 18, hx: -3.2, f: [11, 0], b: [b, 0], ease: easeInOut },
];
const loose = (b: number): Key[] => [
  { t: 0, p: COCK, hip: 18, hx: -3.2, f: [11, 0], b: [b, 0] },
  { t: LAUNCH, p: THROW, hip: 16.4, hx: 4, f: [15.5, 0], b: [b, 0], ease: (u) => u * u },
  { t: LAUNCH + 4, p: FOLLOW, hip: 16, hx: 4.6, f: [15.5, 0], b: [b, 0], ease: easeOutCubic },
  { t: END, p: REST, hip: 18.6, hx: 1.4, f: [15.5, 0], b: [b, 0], ease: easeInOut },
];

/** Where it leaves from. */
const from = (p: Player, w: World): Vec => { const y = p.y + 2, x = p.cx + p.facing * 9; return { x: w.map.solidAt(x + p.facing * 5, y) ? p.cx : x, y }; };

/** What he is aiming with sets the throw: the right stick or a thumb gives direction and force, the mouse the place it should pass through, and W / S raise and lower it. */
function aim(p: Player, w: World) {
  const d = p.skillData, v = input.aim();
  const put = (vx: number, vy: number) => { const s = Math.hypot(vx, vy) || 1, q = clamp(s, MIN, MAX); d.vx = (vx / s) * q; d.vy = (vy / s) * q; if (Math.abs(vx) > 12) p.facing = Math.sign(vx); };
  if (v) { const m = Math.hypot(v.x, v.y) || 1, s = MIN + (MAX - MIN) * clamp((m - 0.24) / 0.76, 0, 1); put((v.x / m) * s, (v.y / m) * s); return; }
  if (input.lastDevice === 'keyboard' && performance.now() - input.mouse.at < (d.mouse ? 1e9 : 2500)) {
    d.mouse = 1;
    const m = w.pointer(), o = from(p, w), T = clamp(0.3 + Math.hypot(m.x - o.x, m.y - o.y) / 720, 0.3, 0.85);
    put((m.x - o.x) / T, (m.y - o.y) / T - 500 * T);
    return;
  }
  const mx = input.moveX(), turn = (input.held('up') ? 1 : 0) - (input.held('down') ? 1 : 0);
  if (mx && mx !== p.facing) { p.facing = mx; d.vx = -d.vx; }
  if (turn) { const s = Math.hypot(d.vx, d.vy), a = clamp(Math.atan2(-d.vy, Math.abs(d.vx)) + turn * 0.03, -0.6, 1.45); d.vx = Math.cos(a) * s * p.facing; d.vy = -Math.sin(a) * s; }
}
const aiming = () => input.held('t4') || (input.lastDevice === 'gamepad' && input.held('tools'));

/** The pot in his hand, and the line it will take. */
class Arc implements Effect {
  front = true;
  constructor(private p: Player, private w: World) {}
  private get on() { return this.p.state === 'skill' && this.p.skill === def && (this.p.skillData.go < 0 || this.p.t - this.p.skillData.go < LAUNCH); }
  update() { return this.on; }
  draw(c: CanvasRenderingContext2D) {
    if (!this.on) return;
    const p = this.p, w = this.w, t = p.t;
    if (t > 2) { const h = p.toWorld(p.joints.haB); c.save(); c.translate(h.x, h.y - 2); c.scale(p.facing, 1); drawPot(c, t, t > 6); c.restore(); }
    if (p.skillData.go >= 0 || t < 5) return;
    const s: Shot = { ...from(p, w), vx: p.skillData.vx, vy: p.skillData.vy }, a = clamp((t - 5) / 6, 0, 1);
    let n = 0, foe = false;
    c.save();
    for (let i = 1; i <= FUSE; i++) {
      if (flyPot(w.map, s) > 80) n++;
      foe = !!struckBy(w, s);
      if (foe || n > 3) break;
      if ((i + Math.floor(t / 2)) % 3) continue; // the dots run along it
      c.globalAlpha = a * (0.95 - 0.6 * (i / FUSE)) * (n ? 0.5 : 1);
      const r = 2 - 1.1 * (i / FUSE);
      c.fillStyle = '#16120f'; c.beginPath(); c.arc(s.x, s.y, r + 0.8, 0, TAU); c.fill();
      c.fillStyle = '#ffd98c'; c.beginPath(); c.arc(s.x, s.y, r, 0, TAU); c.fill();
    }
    // how far the fire will reach
    c.globalAlpha = a * (foe ? 0.9 : 0.55);
    c.strokeStyle = foe ? '#ff5a30' : '#ffb35c'; c.lineWidth = 1.3; c.setLineDash([5, 5]); c.lineDashOffset = -t * 0.5;
    c.beginPath(); c.arc(s.x, s.y, BLAST, 0, TAU); c.stroke();
    c.globalAlpha *= 0.16; c.fillStyle = c.strokeStyle; c.fill();
    c.restore();
  }
}

/**
 * The fire pot: a clay pot of oil and powder. Hold the button to aim, let go to throw. On a controller the pot stays in
 * his hand for as long as the left trigger is down, so the thumb is free to go from the button to the right stick.
 * Jump, dash or deflect puts it away unused.
 * It bounces, and goes off against a foe or when the rag has burned down.
 */
const def: SkillDef = {
  id: 'firePot',
  name: 'Fire Pot',
  hud: 'Fire Pot',
  cost: 0,
  stock: 3,
  allowAir: false,
  usesSword: false,
  cancelFrom: 4,
  start(p, w) {
    const j = p.joints, d = p.skillData;
    d.lead = j.anF.x >= j.anB.x ? 1 : 0;
    d.front = clamp(Math.max(j.anF.x, j.anB.x), 4, 13);
    d.back = clamp(Math.min(j.anF.x, j.anB.x), -13, -5);
    d.go = -1; d.mouse = 0;
    d.vx = 300 * p.facing; d.vy = -300;
    w.fx.push(new Arc(p, w));
    sfx.play('cloth', 0.7);
  },
  update(p, w, t) {
    const d = p.skillData;
    if (!stand(p, w)) return true;
    if (t === 6) { sfx.play('fuse'); const h = p.toWorld(p.joints.haB); w.particles.sparks(h.x, h.y - 8, 6, '#ffe3a0', -Math.PI / 2, 2, 140); }
    if (d.go < 0) {
      if (input.lastDevice === 'gamepad' && input.held('tools') && input.pressed('t3')) { input.consume('t3'); sfx.play('cloth', 0.5); return true; } // the dash button, which the trigger has turned into a tool: put it away
      aim(p, w);
      if (t > 8 && t % 34 === 0) sfx.play('fuse', 0.5);
      if (t % 4 === 0 && t > 6) { const h = p.toWorld(p.joints.haB); w.particles.embers(h.x + rand(-1, 3), h.y - 9, 1, '#ffd257', 20); }
      const now = input.buffered('attack', 6);
      if (t >= READY && (now || !aiming())) { if (now) input.consume('attack'); d.go = t; }
      return false;
    }
    const c = t - d.go;
    if (c === LAUNCH) {
      p.spend(w, this);
      w.actors.push(new Pot({ ...from(p, w), vx: d.vx, vy: d.vy }));
      sfx.play('swishHeavy', 0.6);
      p.vx -= p.facing * 50;
    }
    return c >= END || (c > LAUNCH + 5 && (input.buffered('attack', 8) || input.moveX() !== 0));
  },
  pose(p, t) {
    const d = p.skillData, lead = d.lead === 1;
    if (d.go >= 0 && t >= d.go) return drawing(loose(d.back), t - d.go, lead);
    const out = drawing(wind(d.front, d.back), t, lead), k = clamp((t - 6) / 8, 0, 1) * clamp(-d.vy / 600, -0.5, 1); // he leans back as he aims higher
    out.lean -= 0.14 * k; out.head += 0.16 * k; out.armF += 0.35 * k;
    return out;
  },
};

registerTool(3, def);
