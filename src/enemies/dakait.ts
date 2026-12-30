import { Vec, clamp, easeInOut, easeOutCubic, lerp, overlap, rand, vadd, vmul, vsub } from '../core/math';
import { sfx } from '../core/audio';
import { Hitbox, hitbox } from '../combat/hitbox';
import { enemyHitsPlayer } from '../combat/damage';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import type { Joints, Pose } from '../character/skeleton';
import { GOLD_TRIM, fillWith, line } from '../character/warrior';
import { SlashArc } from '../render/fx';
import type { Actor, World } from '../world';
import type { HitResult } from './enemy';
import { smite } from './critter';
import { Key, STAMP, STEP, drawing } from './keyed';
import { Padati } from './padati';

type G = CanvasRenderingContext2D;
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const GUARD: Partial<Pose> = { lean: 0.08, chest: 0, head: 0, armF: 0.7, elbF: 1.1, sword: -0.7, edge: 1, armB: -0.5, elbB: 1, twist: -0.3, two: 0, eye: 1 };
interface Cut { hit: number; dmg: number; kbx: number; box: [number, number, number, number]; arc?: [number, number] }
interface Move { cuts: Cut[]; end: number; keys: Key[] }

const CUTS: Move = {
  cuts: [{ hit: 38, dmg: 11, kbx: 150, box: [-4, -48, 48, 40], arc: [-2.2, 0.6] }, { hit: 68, dmg: 13, kbx: 220, box: [-4, -52, 52, 44], arc: [0.7, -1.4] }], end: 104,
  keys: [
    { t: 0, p: GUARD, hip: 19, f: [8, 0], b: [-8, 0] },
    { t: 12, p: { lean: -0.08, chest: -0.05, armF: 2.5, elbF: 1.2, sword: -2.3, edge: 1, armB: 0.7, elbB: 0.6, twist: -0.9, two: 0, eye: 1 }, hip: 19.2, hx: -1.6, f: [8, 0], b: [-9, 0], ease: easeInOut },
    { t: 18, p: { lean: -0.1, chest: -0.05, armF: 2.55, elbF: 1.25, sword: -2.4, edge: 1, armB: 0.7, elbB: 0.6, twist: -0.95, two: 0, eye: 1 }, hip: 19, hx: -1.8, f: [8, 0], b: [-9, 0] },
    { t: 28, p: { lean: -0.12, chest: -0.05, armF: 2.6, elbF: 1.2, sword: -2.45, edge: 1, armB: 0.8, elbB: 0.6, twist: -0.95, two: 0, eye: 1 }, hip: 19.6, hx: -0.4, f: [13, 6.5], b: [-9, 0], ease: easeInOut },
    { t: 33, p: { lean: 0.04, chest: 0, armF: 2.3, elbF: 0.9, sword: -1.9, edge: 1, armB: 0.3, elbB: 0.7, twist: -0.5, two: 0, eye: 1 }, hip: 18, hx: 3, f: [16, 0], b: [-8, 0], ease: easeInOut },
    { t: 38, p: { lean: 0.26, chest: 0.06, head: -0.12, armF: 1.3, elbF: 0.1, sword: 0.15, edge: 1, armB: -0.7, elbB: 0.5, twist: 0.5, two: 0, eye: 1 }, hip: 17.4, hx: 5, f: [16, 0], b: [-8, 0] },
    { t: 46, p: { lean: 0.26, chest: 0.08, head: -0.12, armF: 0.5, elbF: 0.9, sword: 1.5, edge: -1, armB: -0.6, elbB: 0.7, twist: 0.95, two: 0, eye: 1 }, hip: 17, hx: 4.6, f: [16, 0], b: [-8, 0], ease: easeOutCubic },
    { t: 58, p: { lean: 0.18, chest: 0.06, head: -0.1, armF: 0.3, elbF: 1.2, sword: 1.8, edge: -1, armB: -0.3, elbB: 0.9, twist: 1, two: 0, eye: 1 }, hip: 18, hx: 5, f: [19, 6], b: [-7, 0], ease: easeInOut },
    { t: 63, p: { lean: 0.2, chest: 0.05, head: -0.1, armF: 0.6, elbF: 0.9, sword: 1.2, edge: -1, armB: -0.3, elbB: 0.9, twist: 0.7, two: 0, eye: 1 }, hip: 17.4, hx: 7, f: [22, 0], b: [-5, 0], ease: easeInOut },
    { t: 68, p: { lean: 0.1, chest: -0.06, head: -0.02, armF: 1.75, elbF: 0.1, sword: -0.55, edge: -1, armB: -0.9, elbB: 0.4, twist: -0.4, two: 0, eye: 1 }, hip: 18, hx: 8, f: [22, 0], b: [-5, 0] },
    { t: 76, p: { lean: 0.02, chest: -0.1, head: 0.02, armF: 2.3, elbF: 0.4, sword: -1.3, edge: -1, armB: -0.9, elbB: 0.4, twist: -0.7, two: 0, eye: 1 }, hip: 18.2, hx: 7.6, f: [22, 0], b: [-5, 0], ease: easeOutCubic },
    { t: 104, p: GUARD, hip: 19, hx: 4, f: [13, 0], b: [-6, 0], ease: easeInOut },
  ],
};
/** the sole of his foot, for whoever will not give him room */
const BOOT: Move = {
  cuts: [{ hit: 36, dmg: 8, kbx: 420, box: [-2, -40, 40, 32] }], end: 72,
  keys: [
    { t: 0, p: GUARD, hip: 19, f: [8, 0], b: [-8, 0] },
    { t: 14, p: { lean: -0.2, chest: -0.1, head: 0.14, armF: 0.2, elbF: 1.4, sword: -1.4, edge: 1, armB: -0.9, elbB: 0.9, twist: 0.5, two: 0, eye: 1 }, hip: 18.6, hx: -3, f: [6, 0], b: [-8, 0], ease: easeInOut },
    { t: 26, p: { lean: -0.28, chest: -0.1, head: 0.2, armF: 0.1, elbF: 1.4, sword: -1.5, edge: 1, armB: -1, elbB: 0.9, twist: 0.6, two: 0, eye: 1 }, hip: 19.4, hx: -3, f: [7, 15], b: [-7, 0], ease: easeInOut },
    { t: 31, p: { lean: -0.3, chest: -0.1, head: 0.2, armF: 0.1, elbF: 1.4, sword: -1.5, edge: 1, armB: -1, elbB: 0.9, twist: 0.6, two: 0, eye: 1 }, hip: 19.6, hx: -2, f: [8, 18], b: [-6, 0] },
    { t: 36, p: { lean: -0.34, chest: -0.12, head: 0.26, armF: -0.3, elbF: 1, sword: -1.2, edge: 1, armB: -1.2, elbB: 0.6, twist: -0.2, two: 0, eye: 1 }, hip: 19.6, hx: 6, f: [32, 19], b: [-5, 0] },
    { t: 46, p: { lean: -0.24, chest: -0.1, head: 0.2, armF: -0.2, elbF: 1, sword: -1.2, edge: 1, armB: -1, elbB: 0.6, twist: -0.1, two: 0, eye: 1 }, hip: 19.2, hx: 6, f: [29, 15], b: [-5, 0], ease: easeOutCubic },
    { t: 72, p: GUARD, hip: 19, hx: 3, f: [12, 0], b: [-6, 0], ease: easeInOut },
  ],
};
/** One man's move, frame by frame: the step, the noise, the blow. True when it is over. */
function perform(e: Padati, w: World, m: Move, id: { n: number }): boolean {
  const t = e.t, f = e.facing; e.vx = 0;
  for (const [i, c] of m.cuts.entries()) {
    const still = c.hit - STEP, from = i ? m.cuts[i - 1].hit + 5 : 0; if (t < from || t > c.hit + 5) continue;
    if (t < still) e.facePlayer(w); const ahead = (w.player.cx - e.cx) * f;
    if (t >= still + 3 && t <= c.hit - STAMP + 1 && ahead > 0) e.vx = f * clamp((ahead - 36) * 9, 0, 250);
    if (t === c.hit - STAMP) { sfx.play('land', 0.5); w.particles.dust(e.cx + f * 16, e.feetY, 3, -f); }
    if (t === c.hit - 2) sfx.play('swish', 0.9);
    if (t === c.hit) { id.n = i; if (i) (e as unknown as { newAttack(): void }).newAttack(); if (c.arc) { const [a0, a1] = f > 0 ? c.arc : [Math.PI - c.arc[0], Math.PI - c.arc[1]]; w.fx.push(new SlashArc(e.cx + f * 12, e.feetY - 26, 33, a0, a1, 4.6, 0.15, '#f2ead6')); } }
    if (t >= c.hit && t < c.hit + 4) e.emit(w, c.box[0], c.box[1], c.box[2], c.box[3], { damage: c.dmg, kbx: f * c.kbx, hitstop: 5, kind: c.arc ? 'slash' : 'slam', shake: 0.16 });
  }
  return t >= m.end;
}

/** What a man wears who has taken all of it from somebody. */
abstract class Pirate extends Padati {
  protected patch = Math.random() < 0.45; protected scar = Math.random() < 0.5;
  constructor(x: number, y: number) { super(x, y); this.wear(pick(['#5a1f24', '#262b3d', '#6b5a3a', '#1f3f42', '#3a2430']), pick(['#b3261e', '#1d1a22', '#c98a2b', '#2f4f7a', '#7d2a4a']), pick(['#d8cba6', '#6f6a60', '#7a3a32', '#3d4a5a'])); }
  protected head(g: G, j: Joints, tone: (c: string) => string, detail: boolean) {
    super.head(g, j, tone, detail); const { TURBAN, TURBAN_SHADE } = this.dress; g.save(); g.translate(j.head.x, j.head.y); g.rotate(j.headRot); g.translate(0, -1.5);
    if (!detail) { const s = this.lag * 2, q = Math.sin(this.clock * 0.09) * 0.6; for (const o of [0, 1.6]) fillWith(g, tone(TURBAN_SHADE), () => smoothClosed(g, [{ x: -4.6, y: -2.6 + o * 0.4 }, { x: -8.2 - s, y: -2.2 + o + q }, { x: -11 - s * 1.6, y: 0.4 + o * 1.4 - q }, { x: -7.6 - s, y: 0 + o }], 0.7)); fillWith(g, tone(TURBAN), () => circle(g, -4.9, -2.2, 1.5)); } // the knot, and its two tails
    else {
      for (const [x, y] of [[-2.6, -4.8], [0.2, -5.6], [2.6, -4.6], [-0.8, -3.2], [2.2, -2.9]]) fillWith(g, '#f0e2c0', () => circle(g, x, y, 0.42)); // (tie-dyed)
      fillWith(g, GOLD_TRIM, () => circle(g, -1.4, 2.6, 1.1)); fillWith(g, '#3a2418', () => circle(g, -1.4, 2.6, 0.5));
      if (this.patch) { line(g, [{ x: -3.6, y: -1.6 }, { x: 3.2, y: -0.9 }], '#15100f', 0.6); fillWith(g, '#15100f', () => ellipse(g, 2.6, -0.2, 1.35, 1.15, 0.1)); } else if (this.scar) line(g, [{ x: 1.4, y: -1.8 }, { x: 2.1, y: 0.4 }, { x: 1.8, y: 1.6 }], '#e2a58a', 0.5);
    }
    g.restore();
  }
}

/**
 * Dakait, a sea robber: a curved cutlass, somebody else's coat, and no patience.
 *
 *   - Two cuts, one after the other: down from the shoulder, and back up across. Deflect the first and he is still
 *     coming; deflect them both, or only the second, and he is open.
 *   - Stand on his toes and he puts his foot in your belly.
 *   - Aboard a ship he does not walk. He hangs in the rigging till you are under him, and comes down on a rope, heels
 *     first. Turn that, and he loses the rope. Only one of them comes down at a time.
 */
const ROPE = 46, HANG = 142;
export class Dakait extends Pirate {
  private n = { n: 0 }; private off: Vec = { x: 0, y: 0 }; private on: Vec = { x: 0, y: 0 }; private boots = 0;
  constructor(x: number, y: number, private aloft = false) { super(x, y); this.name = 'Dakait'; this.killName = 'dakait'; this.swordHits = 3; if (aloft) { this.y -= HANG; this.gravity = false; this.setState('hang'); } }
  get striking() { return super.striking || this.state === 'cuts' || this.state === 'boot' || this.state === 'swing'; }
  protected own(s: string): Pose | null {
    if (s === 'cuts') return drawing(CUTS.keys, this.t, this.lead); if (s === 'boot') return drawing(BOOT.keys, this.t, this.lead);
    const hold: Partial<Pose> = { armF: 2.95, elbF: 0.12, sword: -2.7, edge: 1, armB: 2.75, elbB: 0.3, two: 0, twist: 0, eye: 1 };
    if (s === 'hang') return drawing([{ t: 0, p: { ...hold, lean: 0.06, head: 0.2 }, hip: 21, f: [4, 5], b: [-4, 2] }], 0, true);
    if (s === 'swing') { const k = easeInOut(clamp(this.t / 14, 0, 1)); return drawing([{ t: 0, p: { ...hold, lean: lerp(0.06, -0.5, k), head: 0.3 }, hip: 21, hx: 0, f: [lerp(4, 24, k), lerp(5, 14, k)], b: [lerp(-4, 18, k), lerp(2, 7, k)] }], 0, true); }
    return null;
  }
  onParried(w: World, hb?: Hitbox) {
    if (this.state === 'cuts' && this.t < 50) { this.addPosture(w, this.postureMax * 0.5); return; }
    super.onParried(w, hb);
  }
  receiveHit(hb: Hitbox, w: World): HitResult { const up = this.state === 'hang' || this.state === 'swing', r = super.receiveHit(hb, w); if (up && r === 'hit' && !this.dead) { this.gravity = true; this.setState('down'); } return r; }
  update(w: World) { this.gravity = this.dead || (this.state !== 'hang' && this.state !== 'swing'); super.update(w); }
  think(w: World) {
    const p = w.player, adx = this.distX(w);
    switch (this.state) {
      case 'hang': {
        this.vx = this.vy = 0; this.facePlayer(w);
        const mate = w.enemies.some((e) => e !== this && e instanceof Pirate && !e.dead && e.state !== 'hang' && Math.abs(e.cx - this.cx) < 460 && !(e instanceof Bandukchi)); if (this.cd > 0) this.cd--;
        if (p.state === 'dead' || mate || this.cd > 0 || adx > 230 || adx < 40 || p.y + p.h < this.feetY - 20 || p.y > this.feetY + 260) break;
        let y = this.feetY; const x = p.cx - this.facing * 8; while (y < this.feetY + 320 && !w.map.standableAt(x, y)) y += 8; if (y >= this.feetY + 320) break;
        y = Math.floor(y / 32) * 32; this.off = { x: this.x, y: this.y }; this.on = { x: x - this.w / 2, y: y - this.h }; this.newAttack(); this.setState('swing'); sfx.play('cloth', 1.2); return;
      }
      case 'swing': {
        const k = clamp((this.t - 14) / (ROPE - 14), 0, 1), q = k * k * (3 - 2 * k); this.vx = this.vy = 0; if (this.t === 14) sfx.play('swishHeavy', 0.8);
        const nx = lerp(this.off.x, this.on.x, q), ny = lerp(this.off.y, this.on.y, Math.sin(q * Math.PI / 2)); if (!w.map.solidAt(nx + this.w / 2, ny + this.h - 6)) { this.x = nx; this.y = ny; } else this.t = ROPE;
        if (k > 0.62 && k < 1) this.emit(w, -4, -44, 44, 44, { damage: 14, kbx: this.facing * 300, kby: -130, hitstop: 6, kind: 'slam', shake: 0.22 });
        if (this.t >= ROPE) { this.gravity = true; this.aloft = false; this.cd = 22; this.setState('stance'); sfx.play('land', 0.9); w.particles.dust(this.cx, this.feetY, 7); } return;
      }
      case 'cuts': case 'boot': if (perform(this, w, this.state === 'cuts' ? CUTS : BOOT, this.n)) { this.cd = Math.round(rand(36, 74)); this.setState('stance'); } return;
      case 'stance': {
        if (this.cd > 0 || this.still || this.dazed > 0 || !this.grounded || p.state === 'dead' || this.distY(w) > 70 || this.waits(w) || adx > 104) break;
        this.facePlayer(w); this.lead = this.joints.anF.x >= this.joints.anB.x; this.newAttack(); const near = adx < 30 && this.boots < 1; this.boots = near ? this.boots + 1 : 0; this.setState(near ? 'boot' : 'cuts'); return;
      }
    }
    super.think(w);
  }
  drawBody(ctx: G, fx: number, fy: number, c: (k: string) => string) {
    if ((this.state === 'hang' || this.state === 'swing') && !this.dead) { // his rope, made fast somewhere up there
      const h = this.joints.haB, x = fx + this.facing * h.x, y = fy + h.y, mx = this.state === 'swing' ? (this.off.x + this.on.x) / 2 - this.x : 0, tx = fx + mx, ty = y - 330; ctx.save(); ctx.lineCap = 'round';
      for (const [w, col] of [[3.4, '#241710'], [1.9, '#c9a870']] as const) { ctx.strokeStyle = c(col); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo((tx + x) / 2 + (this.state === 'hang' ? Math.sin(this.clock * 0.04) * 4 : 0), (ty + y) / 2, x, y); ctx.lineTo(x + Math.sin(this.clock * 0.08) * 3 - this.facing * (this.state === 'swing' ? 10 : 1), y + 34); ctx.stroke(); } ctx.restore();
    }
    super.drawBody(ctx, fx, fy, c);
  }
  /** The cutlass: broad and curved, with a basket over the hand. */
  protected axe(g: G, j: Joints, edge: number, flat: string | null) {
    const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1, d = { x: v.x / L, y: v.y / L }, s = (L / 29) * 0.8, e = clamp(edge, -1, 1) || 1, n = { x: -d.y * e, y: d.x * e }, at = (l: number, w: number): Vec => vadd(vadd(j.swordBase, vmul(d, l * s)), vmul(n, w)), col = (c: string) => flat ?? c;
    fillWith(g, col('#3a2418'), () => capsule(g, j.pommel, at(1, 0), 1.2, 1.1)); g.fillStyle = col('#aeb4ba'); const blade = (k: number) => { const a = at(1.5, -1.5 * k), b = at(16, -1.6 * k), t = at(28, -6.2), q = at(24, 1.6 * k), r = at(13, 3.6 * k), z = at(1.5, 1.9 * k); g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(b.x, b.y, t.x, t.y); g.quadraticCurveTo(q.x, q.y, r.x, r.y); g.quadraticCurveTo(at(7, 3.2).x, at(7, 3.2).y, z.x, z.y); g.closePath(); g.fill(); }; blade(1);
    if (!flat) { g.strokeStyle = '#f6f7f4'; g.lineWidth = 0.9; g.beginPath(); const a = at(3, 2.2), b = at(16, 5), t = at(27.6, -5.8); g.moveTo(a.x, a.y); g.quadraticCurveTo(b.x, b.y, t.x, t.y); g.stroke(); line(g, [at(4, -0.6), at(17, -1)], '#7a8088', 0.7); }
    g.strokeStyle = col('#8f6a2c'); g.lineWidth = 1.6; g.beginPath(); const p0 = at(1.4, 2.6), p1 = at(-3, 5), p2 = j.pommel; g.moveTo(p0.x, p0.y); g.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y); g.stroke(); line(g, [at(1.4, -2.8), at(1.4, 3)], col('#c79a45'), 1.9);
  }
}

/**
 * Bandukchi, the gunner: a short wide-mouthed musket, and only ever one ball in it.
 *
 *   - He levels it, the match burns down, he sets his foot, and it goes off. The ball is as good as a blow: deflect it,
 *     and it goes home to him.
 *   - Then it has to be loaded, and that takes as long as it takes: powder, ball, rod. That is the time to be there.
 *   - Too near, with a loaded gun, he turns it round and uses the other end.
 */
const FIRE = 62, LOAD = 190;
const LEVEL: Partial<Pose> = { lean: -0.04, chest: 0, head: -0.05, armF: 1.35, elbF: 0.45, edge: 1, two: 1, twist: -0.5, eye: 1 };
const BUTT: Move = {
  cuts: [{ hit: 36, dmg: 10, kbx: 330, box: [-4, -46, 42, 36], arc: [-1.7, 0.4] }], end: 74,
  keys: [
    { t: 0, p: LEVEL, hip: 19, f: [8, 0], b: [-8, 0] }, { t: 14, p: { ...LEVEL, lean: -0.12, armF: 1.9, elbF: 1.5, sword: -2.5, twist: -0.9 }, hip: 18.8, hx: -2, f: [8, 0], b: [-9, 0], ease: easeInOut }, { t: 26, p: { ...LEVEL, lean: -0.14, armF: 1.95, elbF: 1.5, sword: -2.6, twist: -0.95 }, hip: 19.4, hx: -1, f: [13, 6], b: [-9, 0], ease: easeInOut },
    { t: 31, p: { ...LEVEL, lean: 0.02, armF: 1.8, elbF: 1.2, sword: -2.4, twist: -0.6 }, hip: 18.4, hx: 3, f: [16, 0], b: [-8, 0], ease: easeInOut }, { t: 36, p: { ...LEVEL, lean: 0.24, chest: 0.06, armF: 1.35, elbF: 0.15, sword: -3.0, twist: 0.4 }, hip: 17.6, hx: 5, f: [16, 0], b: [-8, 0] }, { t: 50, p: { ...LEVEL, lean: 0.24, chest: 0.06, armF: 1.1, elbF: 0.3, sword: -2.9, twist: 0.5 }, hip: 17.6, hx: 5, f: [16, 0], b: [-8, 0], ease: easeOutCubic }, { t: 74, p: LEVEL, hip: 19, hx: 2, f: [11, 0], b: [-7, 0], ease: easeInOut },
  ],
};
export class Bandukchi extends Pirate {
  private n = { n: 0 }; private loaded = true; private left = 0; private aimAt = 0; private mouth: Vec = { x: 0, y: 0 };
  constructor(x: number, y: number) { super(x, y); this.name = 'Bandukchi'; this.killName = 'bandukchi'; this.cd = Math.round(rand(20, 50)); }
  get striking() { return super.striking || this.state === 'aim' || this.state === 'butt'; }
  protected own(s: string): Pose | null {
    if (s === 'butt') return drawing(BUTT.keys, this.t, this.lead);
    if (s === 'aim') { const t = this.t, up = t >= FIRE - STEP && t < FIRE - STAMP, k = easeInOut(clamp(t / 16, 0, 1)), kick = t > FIRE ? Math.min((t - FIRE) / 3, Math.max(0, 1 - (t - FIRE - 3) / 16)) : 0; return drawing([{ t: 0, p: { ...LEVEL, lean: -0.04 - 0.28 * kick, sword: lerp(-0.9, this.aimAt, k) - 0.7 * kick, armF: 1.35 + 0.35 * kick }, hip: 18.6, hx: -4 * kick, f: [t >= FIRE - STAMP ? 13 : 9, up ? 6 : 0], b: [-9, 0] }], 0, this.lead); }
    if (s === 'load') { const u = this.t % 34, ram = Math.sin((u / 34) * Math.PI * 2); return drawing([{ t: 0, p: { lean: 0.14, chest: 0.1, head: 0.24, armF: 0.75, elbF: 1.15, sword: -1.5, edge: 1, armB: 1.5 + 0.35 * ram, elbB: 0.9 - 0.4 * ram, twist: 0.25, two: 0, eye: 1 }, hip: 17.4, f: [7, 0], b: [-7, 0] }], 0, this.lead); }
    return null;
  }
  think(w: World) {
    const p = w.player, adx = this.distX(w), f = this.facing;
    switch (this.state) {
      case 'stance': {
        this.facePlayer(w); this.vx = 0; if (p.state === 'dead') { if (this.t > 90) this.setState('idle'); return; } if (this.dazed > 0 || this.still) return;
        if (!this.loaded) { this.setState('load'); return; }
        const busy = this.waits(w); if (adx > 290) this.vx = f * 74; else if (adx < 120 && adx > 56) this.vx = -f * 52; if (this.cd > 0) { this.cd--; return; }
        if (busy || !this.grounded || this.distY(w) > 90) return; this.lead = this.joints.anF.x >= this.joints.anB.x;
        if (adx < 60) { this.newAttack(); this.setState('butt'); } else if (adx < 330 && this.sees(w)) { this.newAttack(); this.setState('aim'); } return;
      }
      case 'aim': {
        const t = this.t; this.vx = 0; if (t < FIRE - STEP) { this.facePlayer(w); const dx = Math.max(30, adx), dy = p.cy - 4 - (this.feetY - 32); this.aimAt = clamp(Math.atan2(dy, dx), -0.6, 0.6); } if (t === 10) sfx.play('clack', 0.6);
        if (t === FIRE - STEP) { const m = this.muzzle(); w.particles.sparks(m.x - f * 26, m.y - 4, 4, '#ffcf6a', -Math.PI / 2, 1.2, 90); sfx.play('cloth', 0.7); } if (t === FIRE - STAMP) sfx.play('land', 0.5);
        if (t === FIRE - 1) this.mouth = this.muzzle();
        if (t === FIRE) { const m = this.mouth, a = this.aimAt; this.loaded = false; this.left = LOAD; sfx.play('fireBoom', 0.6); w.camera.addTrauma(0.22); w.actors.push(new Goli(m.x, m.y, Math.cos(a) * f * 460, Math.sin(a) * 460, this)); w.particles.sparks(m.x, m.y, 10, '#ffd27a', f > 0 ? a : Math.PI - a, 0.7, 260); for (let i = 0; i < 9; i++) w.particles.spawn({ type: 'mist', x: m.x + rand(-4, 4), y: m.y + rand(-4, 4), vx: f * rand(10, 90), vy: rand(-26, 6), life: rand(0.6, 1.2), size: rand(4, 8), color: 'rgba(232,226,212,0.6)', drag: 0.94 }); }
        if (t >= FIRE + 24) this.setState('load'); return;
      }
      case 'load': this.vx = 0; this.facePlayer(w); this.left--; if (this.t % 34 === 17) sfx.play('wood', 0.35); if (this.left <= 0) { this.loaded = true; this.cd = 16; sfx.play('clack', 0.6); this.setState('stance'); } return;
      case 'butt': if (perform(this, w, BUTT, this.n)) { this.cd = 40; this.setState('stance'); } return;
    }
    super.think(w);
  }
  private sees(w: World) { const p = w.player; for (let k = 0.1; k < 1; k += 0.1) if (w.map.solidAt(lerp(this.cx, p.cx, k), lerp(this.feetY - 32, p.cy, k))) return false; return true; }
  private muzzle(): Vec { const q = this.joints.swordTip; return { x: this.cx + this.facing * q.x, y: this.feetY + q.y }; }
  /** The musket: a dark stock bound in brass, and a barrel that opens like a flower. */
  protected axe(g: G, j: Joints, edge: number, flat: string | null) {
    const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1, d = { x: v.x / L, y: v.y / L }, s = L / 29, e = Math.sign(edge) || 1, n = { x: -d.y * e, y: d.x * e }, at = (l: number, w: number): Vec => vadd(vadd(j.swordBase, vmul(d, l * s)), vmul(n, w)), col = (c: string) => flat ?? c;
    fillWith(g, col('#4a2c1a'), () => { smoothClosed(g, [at(-13, 1.4), at(-13, 6.4), at(-5, 3.6), at(3, 1.8), at(16, 1.6), at(16, -0.6), at(0, -1.4)], 0.6); }); fillWith(g, col('#5d6068'), () => capsule(g, at(0, -0.8), at(23, -0.8), 1.7, 1.5)); fillWith(g, col('#5d6068'), () => { const a = at(21, -2.4), b = at(29, -5), c1 = at(29, 3.4), z = at(21, 0.8); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c1.x, c1.y); g.lineTo(z.x, z.y); g.closePath(); });
    line(g, [at(29, -4.8), at(29, 3.2)], col('#d9a94c'), 1.8); for (const l of [5, 13, 20]) line(g, [at(l, -2.6), at(l, 1.8)], col('#c79a45'), 1.4); if (flat) return; line(g, [at(2, -1.6), at(21, -1.6)], '#a9aeb6', 0.7);
    const lit = this.state === 'aim' && this.t > 12 && this.t < FIRE; line(g, [at(-1, -1.4), at(-2.4, -4.6), at(0.6, -5.4)], '#2a1c14', 1.2); if (lit) { const m = at(0.8, -5.4), hot = this.t > FIRE - STEP ? 1 : 0.5; fillWith(g, '#ff7a2a', () => circle(g, m.x, m.y, 1 + hot)); fillWith(g, '#ffe9a0', () => circle(g, m.x, m.y, 0.5 + hot * 0.5)); }
    if (this.state === 'load') { const u = Math.sin(((this.t % 34) / 34) * Math.PI * 2) * 5; line(g, [at(26 + u, -0.8), at(44 + u, -0.8)], '#8a5c36', 1.2); fillWith(g, '#d9a94c', () => circle(g, at(44 + u, -0.8).x, at(44 + u, -0.8).y, 1.5)); }
  }
}

/** One round ball, and its smoke. Anyone's: turned, it goes back the way it came. */
class Goli implements Actor {
  private t = 0; private mine = false; private set = new Set<unknown>();
  constructor(private x: number, private y: number, private vx: number, private vy: number, private from: Bandukchi) {}
  private back(dir: number) { this.mine = true; const e = this.from, dx = e.cx - this.x, dy = e.cy - 4 - this.y, l = Math.hypot(dx, dy) || 1; if (!e.dead && Math.sign(dx) === dir) { this.vx = (dx / l) * 560; this.vy = (dy / l) * 560; } else { this.vx = dir * 560; this.vy = 0; } }
  gust(_w: World, b: { x: number; y: number; w: number; h: number }, dir: number) { if (!this.mine && this.x > b.x && this.x < b.x + b.w && this.y > b.y && this.y < b.y + b.h) this.back(dir); }
  update(w: World): boolean {
    this.t++; this.x += this.vx / 60; this.y += this.vy / 60; const box = { x: this.x - 6, y: this.y - 6, w: 12, h: 12 }, p = w.player;
    if (this.t % 2 === 0) w.particles.spawn({ type: 'mist', x: this.x, y: this.y, vx: 0, vy: -8, life: 0.4, size: 2.4, color: 'rgba(230,222,206,0.5)' });
    if (!this.mine) { if (!this.set.has(p) && overlap(box, p.hurtbox())) { this.set.add(p); const r = enemyHitsPlayer(w, hitbox({ ...box, team: 'enemy', owner: this.from, hitSet: this.set, damage: 14, kind: 'proj', kbx: Math.sign(this.vx) * 210, kby: -80, hitstop: 5, shake: 0.2, srcX: this.x - Math.sign(this.vx) * 20 })); if (r === 'perfect') this.back(-Math.sign(this.vx)); else if (r !== 'ignored') return false; } }
    else { const e = w.enemies.find((q) => !q.dead && !q.passive && !q.invuln && overlap(box, q.hurtbox())); if (e) { smite(w, e, 22, Math.sign(this.vx), this.x - Math.sign(this.vx) * 20); if (e === this.from && !e.dead) e.postureBreak(w); return false; } }
    if (w.map.solidAt(this.x, this.y)) { w.particles.sparks(this.x, this.y, 6, '#ffd9a0', 0, Math.PI * 2, 160); sfx.play('clack', 0.5); return false; }
    return this.t < 130;
  }
  draw(c: G) { const a = Math.atan2(this.vy, this.vx); c.save(); c.translate(this.x, this.y); c.rotate(a); const g = c.createLinearGradient(-26, 0, 2, 0); g.addColorStop(0, 'rgba(255,200,110,0)'); g.addColorStop(1, 'rgba(255,222,150,0.9)'); c.fillStyle = g; c.beginPath(); c.moveTo(-26, 0); c.lineTo(0, -3.4); c.lineTo(0, 3.4); c.fill(); c.fillStyle = '#1c1512'; c.beginPath(); c.arc(0, 0, 4.4, 0, 7); c.fill(); c.fillStyle = '#6d6a6c'; c.beginPath(); c.arc(0, 0, 3.4, 0, 7); c.fill(); c.fillStyle = '#e9e4da'; c.beginPath(); c.arc(-0.8, -1.2, 1.1, 0, 7); c.fill(); c.restore(); }
}
