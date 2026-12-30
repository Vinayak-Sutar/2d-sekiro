import { Vec, clamp, easeInOut, easeOutCubic, lerp, vadd, vmul, vsub } from '../core/math';
import { sfx } from '../core/audio';
import { CustomFx } from '../render/fx';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { type Joints, type Pose, mixPose } from '../character/skeleton';
import { GOLD_DARK, GOLD_TRIM, P, fillWith, line, mid, norm } from '../character/warrior';
import type { Col } from './enemy';
import { Blow, Key, STEP, drawing } from './keyed';
import { MOW } from './senapati';
import { Warden } from './warden';
import type { World } from '../world';

const LOOSE: Partial<Pose> = { lean: 0.1, chest: 0.06, head: -0.06, armF: 0.5, elbF: 0.9, sword: 0.6, edge: 1, armB: 1.25, elbB: 1.5, two: 0, twist: -0.3, eye: 1 };
/** up, round behind his head, and out: as long as three men. Then back again, by the way it came. */
const LASH: Blow = {
  hit: 50, next: 57, end: 88, dmg: 12, box: { ox: 8, oy: -56, w: 152, h: 44 },
  keys: [
    { t: 0, p: LOOSE, hip: 18, f: [9, 0], b: [-9, 0] },
    { t: 16, p: { ...LOOSE, lean: -0.16, chest: -0.14, head: 0.12, armF: 2.9, elbF: 0.7, sword: -2.7, twist: -0.9 }, hip: 18.8, hx: -2, f: [8, 0], b: [-9, 0], ease: easeInOut },
    { t: 30, p: { ...LOOSE, lean: -0.2, chest: -0.16, head: 0.14, armF: 3.1, elbF: 0.8, sword: -2.9, twist: -1 }, hip: 18.6, hx: -2.4, f: [8, 0], b: [-9, 0] },
    { t: 40, p: { ...LOOSE, lean: -0.14, chest: -0.1, armF: 3.0, elbF: 0.7, sword: -2.4, twist: -0.8 }, hip: 19.4, hx: 0, f: [14, 6], b: [-9, 0], ease: easeInOut },
    { t: 45, p: { ...LOOSE, lean: 0.14, armF: 2.5, elbF: 0.4, sword: -1.4, twist: -0.2 }, hip: 17.4, hx: 4, f: [18, 0], b: [-8, 0], ease: easeInOut },
    { t: 50, p: { ...LOOSE, lean: 0.46, chest: 0.16, head: -0.26, armF: 1.45, elbF: 0.06, sword: 0.02, armB: -0.6, elbB: 0.7, twist: 0.8 }, hip: 15.8, hx: 6, f: [18, 0], b: [-8, 0] },
    { t: 62, p: { ...LOOSE, lean: 0.48, chest: 0.16, head: -0.26, armF: 1.2, elbF: 0.1, sword: 0.1, armB: -0.6, elbB: 0.7, twist: 0.8 }, hip: 15.8, hx: 6, f: [18, 0], b: [-8, 0], ease: easeOutCubic },
    { t: 86, p: LOOSE, hip: 18, hx: 2, f: [12, 0], b: [-7, 0], ease: easeInOut },
  ],
};
const PULL: Blow = {
  hit: 36, next: 68, end: 86, dmg: 10, box: { ox: 0, oy: -56, w: 140, h: 42 },
  keys: [
    { t: 0, p: { ...LOOSE, lean: 0.48, chest: 0.16, head: -0.26, armF: 1.3, elbF: 0.1, sword: 0.1, armB: -0.6, elbB: 0.7, twist: 0.8 }, hip: 15.8, hx: 5, f: [16, 0], b: [-8, 0] },
    { t: 8, p: { ...LOOSE, lean: 0.4, armF: 1.6, elbF: 0.2, sword: -0.3, twist: 0.6 }, hip: 16.2, hx: 4, f: [16, 0], b: [-8, 0] },
    { t: 25, p: { ...LOOSE, lean: 0.26, armF: 1.4, elbF: 0.7, sword: 0.1, twist: 0.2 }, hip: 17.4, hx: 2, f: [15, 6], b: [-8, 0], ease: easeInOut },
    { t: 36, p: { ...LOOSE, lean: -0.1, chest: -0.1, head: 0.04, armF: 0.2, elbF: 1.5, sword: 1.2, armB: 1.4, elbB: 1.1, twist: -0.8 }, hip: 17.2, hx: -2, f: [11, 0], b: [-9, 0], ease: (k) => k * k },
    { t: 54, p: { ...LOOSE, lean: -0.08, armF: 0.1, elbF: 1.4, sword: 1.5, twist: -0.8 }, hip: 17.4, hx: -2, f: [11, 0], b: [-9, 0], ease: easeOutCubic },
    { t: 86, p: LOOSE, hip: 18, hx: 0, f: [9, 0], b: [-9, 0], ease: easeInOut },
  ],
};
/** the blade going round and round him, a beat to every turn, and he walks behind it */
export const whirl = (hit: number, next: number, end: number, a: number): Blow => ({
  hit, next, end, dmg: 9, box: { ox: -10, oy: -64, w: 92, h: 60 },
  keys: [
    { t: 0, p: { ...LOOSE, armF: 2.6, elbF: 0.5, sword: a, twist: -0.7 }, hip: 18, hx: 0, f: [9, 0], b: [-9, 0] },
    { t: hit - STEP, p: { ...LOOSE, lean: -0.06, armF: 2.9, elbF: 0.6, sword: a - 0.6, twist: -0.8 }, hip: 18.4, hx: -1, f: [9, 0], b: [-9, 0], ease: easeInOut },
    { t: hit - 9, p: { ...LOOSE, armF: 3.0, elbF: 0.4, sword: a - 1.2, twist: -0.4 }, hip: 19, hx: 1, f: [14, 6], b: [-9, 0], ease: easeInOut },
    { t: hit, p: { ...LOOSE, lean: 0.2, armF: 1.9, elbF: 0.3, sword: -0.2, twist: 0.6 }, hip: 17, hx: 4, f: [16, 0], b: [-8, 0], ease: easeInOut },
    { t: Math.min(next, hit + 10), p: { ...LOOSE, lean: 0.12, armF: 1.7, elbF: 0.5, sword: 0.8, twist: 0.5 }, hip: 17.4, hx: 3, f: [15, 0], b: [-8, 0], ease: easeOutCubic },
    { t: end, p: LOOSE, hip: 18, hx: 1, f: [11, 0], b: [-8, 0], ease: easeInOut },
  ],
});
/** the shield's boss, from very near */
const BASH: Blow = {
  hit: 30, next: 42, end: 64, dmg: 10, box: { ox: 0, oy: -52, w: 46, h: 36 },
  keys: [
    { t: 0, p: LOOSE, hip: 18, f: [9, 0], b: [-9, 0] },
    { t: 10, p: { ...LOOSE, lean: -0.1, armB: 0.5, elbB: 2.1, twist: 0.9, armF: 0.1, elbF: 0.7 }, hip: 16.6, hx: -2, f: [9, 0], b: [-9, 0], ease: easeInOut },
    { t: 20, p: { ...LOOSE, lean: -0.08, armB: 0.4, elbB: 2.1, twist: 1, armF: 0, elbF: 0.7 }, hip: 17.4, hx: -1, f: [14, 6], b: [-9, 0], ease: easeInOut },
    { t: 30, p: { ...LOOSE, lean: 0.4, chest: 0.14, head: -0.2, armB: 1.5, elbB: 0.2, twist: -0.9, armF: -0.4, elbF: 0.7 }, hip: 15.8, hx: 6, f: [18, 0], b: [-8, 0], ease: (k) => k * k },
    { t: 42, p: { ...LOOSE, lean: 0.4, armB: 1.4, elbB: 0.3, twist: -0.8, armF: -0.3, elbF: 0.7 }, hip: 16, hx: 6, f: [18, 0], b: [-8, 0] },
    { t: 62, p: LOOSE, hip: 18, hx: 2, f: [12, 0], b: [-7, 0], ease: easeInOut },
  ],
};
/** the ribbon wound in on itself at his hip like a drill, its point at you; and let go all at once (perilous) */
const DART = (b: Blow): Blow => ({ ...b, hit: 52, next: 999, end: 92, dmg: 17, box: { ox: 0, oy: -46, w: 152, h: 24 }, keys: b.keys.map((k) => ({ ...k, t: k.t >= 56 ? k.t + 18 : k.t >= 24 ? k.t + 8 : k.t })) });
const PINNED: Key = { t: 0, p: { ...LOOSE, lean: 0.74, chest: 0.24, head: -0.3, armF: 0.95, elbF: 0.12, sword: 0.5, armB: -0.9, elbB: 0.5, twist: 0.8 }, hip: 13, hx: 6, f: [18, 0], b: [-8, 0] };
const LOW: Blow = { ...MOW, dmg: 15, box: { ox: -10, oy: -20, w: 150, h: 20 } };

const N = 13, SEG = 9.4, RED = '#b3261e', RED_DARK = '#6f1514', CLOTH = '#e9dcc0', CLOTH_DARK = '#b8a37c', OIL = '#8a5a39', OIL_DARK = '#5b3825', HIDE = '#5c2d1c', HIDE_DARK = '#34170f', HIDE_LIT = '#8a4a2c';

/**
 * Chekavar, who fights other men's quarrels for a fee, on the cliff over the palm grove. His sword is a belt: a
 * ribbon of steel as long as he is tall twice over, that he wears round his waist until he needs it.
 *
 *   - It goes out, and it comes back. Two deflects, not one: the second is the one people forget.
 *   - He draws it out behind him along the ground, and it comes round at the ankles (perilous: jump).
 *   - He winds it in at his hip like a drill, the point at you; and lets go (perilous: step on it).
 *   - He lets it go round him, three turns, walking. Every turn is a beat. Turn them all, or be somewhere else.
 *   - There is no room for any of it with you at his chest. That is what the little shield is for.
 */
export class Chekavar extends Warden {
  private rope: Vec[] = []; private flick = 0;
  constructor(x: number, y: number) {
    super(x, y, 'Chekavar', 380, 1.12, 1);
    this.vitalityMult = 0.38; this.postureMax = 330; this.postureRegen = 6; this.postureDelay = 105; this.guardPostureMult = 0.85; this.answerPostureMult = 0.65;
    this.guardSkill = 0.2; this.deflectSkill = 0.2; this.calm = 1.3; this.reel = 60; this.chakraDrop = 50; this.markLift = 14;
    this.want = 118; this.span = 178; this.farAt = 84;
    this.perils = { low: 'sweep', dart: 'thrust' }; this.pinName = 'Ribbon Pinned'; this.pinReach = 44;
    this.book = { ...this.book, lash: LASH, pull: PULL, low: LOW, dart: DART(this.book.thrust), one: whirl(42, 50, 70, -2.4), two: whirl(32, 40, 66, -2.6), three: whirl(32, 64, 82, -2.6), bash: BASH, answer: { ...BASH, dmg: 8 } };
    this.strings = [
      { blows: ['lash', 'pull'], near: 0.9, far: 3 }, { blows: ['low'], near: 0.6, far: 0.7 }, { blows: ['dart'], near: 0.6, far: 1.3 }, { blows: ['one', 'two', 'three'], near: 1.3, far: 1.2 },
      { blows: ['bash', 'lash', 'pull'], near: 2.2, far: 0.1 }, { blows: ['bash'], near: 1.4, far: 0 },
    ];
    this.follow = 200;
  }
  protected reachOf(n: string) { return n === 'lash' ? 128 : n === 'pull' ? 400 : n === 'low' ? 116 : n === 'dart' ? 120 : n === 'bash' || n === 'answer' ? 36 : 66; }
  protected blow() { super.blow(); this.hold = !this.acting && this.blowName === 'lash' && Math.random() < 0.2 ? 10 : 0; }
  protected strike(w: World) {
    super.strike(w); const n = this.blowName, t = this.timeline(), b = this.current; if (this.state !== 'blow') return;
    if (n === 'lash' && this.t === 14) sfx.play('chain', 0.4);
    if (t === b.hit && t !== this.timeline(this.t - 1) && (n === 'lash' || n === 'pull' || n === 'low' || n === 'dart')) { sfx.play('knife', 1); sfx.play('twang', 0.5); w.particles.sparks(this.cx + this.facing * (n === 'pull' ? 50 : 150), this.feetY - (n === 'low' ? 4 : 32), 9, '#f3e7cc', 0, 6.3, 240); if (n === 'low') w.particles.dust(this.cx + this.facing * 120, this.feetY, 7, this.facing); }
    if ((n === 'one' || n === 'two' || n === 'three') && t === b.hit) { const x = this.cx, y = this.feetY - 34; w.fx.push(new CustomFx(0.2, (c, k) => { c.save(); c.globalAlpha *= 1 - k; c.strokeStyle = '#f7ecd2'; c.lineWidth = 4 * (1 - k) + 0.6; c.beginPath(); c.ellipse(x, y, 74 + k * 8, 25, 0, 0, 6.3); c.stroke(); c.restore(); }, false)); }
  }
  /** the steel under Veer's foot: his arm goes down with it */
  protected under(): Pose | null { const b = this.book.dart; return this.pin < 0 ? null : mixPose(drawing(b.keys, b.hit, this.lead), drawing([PINNED], 0, this.lead), this.pin); }
  // ───────────────────────────────────────────── the blade
  protected animate() {
    super.animate(); const K = this.killScale, f = this.facing, j = this.joints, at = (v: Vec): Vec => ({ x: this.cx + v.x * K * f, y: this.feetY + v.y * K }), o = at(j.swordBase), d = norm({ x: (j.swordTip.x - j.swordBase.x) * f, y: j.swordTip.y - j.swordBase.y });
    if (!this.rope.length || Math.hypot(this.rope[0].x - o.x, this.rope[0].y - o.y) > 160) this.rope = Array.from({ length: N }, (_, i) => ({ x: o.x + d.x * i * SEG, y: o.y + d.y * i * SEG }));
    const n = this.state === 'blow' ? this.blowName : '', b = this.current, t = this.state === 'blow' ? this.timeline() : 0, near = (a: number, z: number) => clamp((t - a) / (z - a), 0, 1);
    this.flick += 0.5; const r = this.rope; r[0] = o;
    const want = (i: number): Vec | null => { // where it is thrown, when it is thrown
      const u = i / (N - 1);
      if (n === 'lash') { if (t < 40) return { x: o.x - f * (20 * Math.sin(u * 5 + this.clock * 0.16) + u * 34), y: o.y + u * 58 - Math.sin(u * 4 + this.clock * 0.1) * 12 }; const k = near(43, 50), z = near(56, 70); return { x: o.x + f * lerp(-u * 40, u * 146, k), y: o.y + lerp(-u * 50, u * 8 + Math.sin(u * 7 + t * 0.9) * 9 * (1 - z), k) }; }
      if (n === 'pull') { const k = near(b.hit - 12, b.hit + 2); return { x: o.x + f * lerp(u * 146, -u * 30 + Math.sin(u * 6) * 20, k), y: o.y + lerp(Math.sin(u * 9 + t * 0.5) * 11 + u * 10, u * 60, k) }; }
      if (n === 'low') { if (t < 44) return { x: o.x - f * u * 118, y: Math.min(this.feetY - 1.5, o.y + u * 70) }; const k = near(47, 54); return { x: o.x + f * lerp(-u * 90, u * 150, k), y: lerp(o.y, this.feetY - 3, Math.min(1, u * 3)) }; }
      if (n === 'dart') { const k = near(46, 52), wound = Math.sin(u * 24 - this.clock * 0.5) * 6.5 * (1 - u) * (1 - k); return { x: o.x + f * u * lerp(66, 150, k), y: o.y + wound + (1 - k) * Math.sin(this.clock * 1.4 + i) * 0.7 }; }
      if (this.pin >= 0) return { x: o.x + f * u * 124, y: lerp(o.y, this.feetY - 1.5, Math.min(1, u * 2.4) * this.pin) };
      if (n === 'one' || n === 'two' || n === 'three') { const a = ((t - b.hit) / 26) * Math.PI * 2 + 1.5 - u * 2.6; return { x: this.cx + f * Math.cos(a) * (26 + u * 48), y: this.feetY - 36 + Math.sin(a) * (10 + u * 14) }; }
      if (this.state === 'stance' && this.phase) return { x: o.x - f * (u * 46 - Math.sin(u * 4 + this.clock * 0.05) * 12), y: Math.min(this.feetY - 1.5, o.y + u * 74 + Math.sin(u * 5 + this.clock * 0.07) * 5) };
      return null;
    };
    for (let i = 1; i < N; i++) { const q = want(i), p = r[i], g = n && n !== 'bash' && n !== 'answer' ? 0.62 : 0.26; if (q) { p.x += (q.x - p.x) * g; p.y += (q.y - p.y) * g; } else p.y = Math.min(this.feetY - 1.5, p.y + 3.4); const v = vsub(p, r[i - 1]), l = Math.hypot(v.x, v.y) || 1, m = n === 'lash' || n === 'low' || n === 'pull' ? SEG * 1.42 : SEG; if (l > m) r[i] = vadd(r[i - 1], vmul(v, m / l)); r[i].y = Math.min(r[i].y, this.feetY - 1.5); }
  }
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) { this.off = { x: fx - this.cx, y: fy - this.feetY }; super.drawBody(ctx, fx, fy, c); }
  private off: Vec = { x: 0, y: 0 };
  /** drawn while the canvas is his own; the ribbon itself lies in the world */
  protected khanda(g: CanvasRenderingContext2D, j: Joints, flat: string | null) {
    const col = (c: string) => flat ?? c, d = norm(vsub(j.swordTip, j.swordBase)), n = { x: -d.y, y: d.x }, at = (l: number, w: number): Vec => vadd(vadd(j.swordBase, vmul(d, l)), vmul(n, w)), K = this.killScale, f = this.facing;
    if (this.state !== 'idle') {
      const pts = this.rope.map((p) => ({ x: ((p.x - this.cx) * f) / K, y: (p.y - this.feetY) / K })); if (pts.length) { pts[0] = at(0, 0); g.lineCap = g.lineJoin = 'round';
        // two thin flat blades from one hilt: a ribbon shows its face, then its edge, as it turns along its length
        for (const [seed, dy] of [[2.4, 2.6], [0, 0]]) {
          const C: Vec[] = []; for (let i = 0; i < N - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], e = pts[Math.min(N - 1, i + 2)]; for (let k = 0; k < 4; k++) { const q = k / 4, q2 = q * q, q3 = q2 * q, h = (p0: number, p1: number, p2: number, p3: number) => 0.5 * (2 * p1 + (p2 - p0) * q + (2 * p0 - 5 * p1 + 4 * p2 - p3) * q2 + (3 * p1 - p0 - 3 * p2 + p3) * q3), u = (i + q) / (N - 1); C.push({ x: h(a.x, b.x, c.x, e.x), y: h(a.y, b.y, c.y, e.y) - dy * Math.sin(u * 5 + this.clock * 0.13) * u }); } } C.push(pts[N - 1]);
          const face = (x: number, more: number) => { const A: Vec[] = [], B: Vec[] = []; C.forEach((q, i) => { const u = i / (C.length - 1), a = C[Math.max(0, i - 1)], b = C[Math.min(C.length - 1, i + 1)], t = norm(vsub(b, a)), w = (1.75 - 1.2 * u) * (0.3 + 0.7 * Math.abs(Math.cos(u * 8 + seed + this.clock * 0.08))) * x + more; A.push({ x: q.x - t.y * w, y: q.y + t.x * w }); B.push({ x: q.x + t.y * w, y: q.y - t.x * w }); }); g.beginPath(); [...A, ...B.reverse()].forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.closePath(); g.fill(); };
          g.fillStyle = col('#1a1417'); face(1, 0.55); g.fillStyle = col(seed ? '#8b93a0' : '#c3cad3'); face(1, 0.02); if (!seed && !flat) line(g, C.filter((_, i) => i % 2 === 0), '#ffffff', 0.45);
        } }
    }
    fillWith(g, col('#2e1d16'), () => capsule(g, j.pommel, j.swordBase, 1.3, 1.3)); line(g, [at(-0.4, 3), at(0.6, 0), at(-0.4, -3)], col(GOLD_TRIM), 1.5); fillWith(g, col(GOLD_TRIM), () => circle(g, j.pommel.x, j.pommel.y, 1.7));
    // the round shield on the other arm
    const a = j.haB, e = j.elB, q = mid(e, a, 0.86), w = 0.55 + 0.45 * Math.abs(Math.cos(Math.atan2(a.y - e.y, a.x - e.x)));
    fillWith(g, col('#23120e'), () => ellipse(g, q.x + 1.4, q.y, 8.4 * w, 9.2)); fillWith(g, col(RED_DARK), () => ellipse(g, q.x + 1.4, q.y, 7.4 * w, 8.2)); fillWith(g, col(RED), () => ellipse(g, q.x + 1.7, q.y - 0.5, 6.2 * w, 7)); if (flat) return;
    fillWith(g, GOLD_DARK, () => circle(g, q.x + 1.8, q.y - 0.3, 2.7)); fillWith(g, GOLD_TRIM, () => circle(g, q.x + 1.6, q.y - 0.6, 1.9)); for (let i = 0; i < 6; i++) { const z = (i / 6) * 6.283; fillWith(g, GOLD_TRIM, () => circle(g, q.x + 1.7 + Math.cos(z) * 4.7 * w, q.y - 0.4 + Math.sin(z) * 5.4, 0.7)); }
  }
  // ───────────────────────────────────────────── what he wears: a corselet of hide, bare arms, a white loincloth bound tight, a red sash, a topknot
  protected mail(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j, th = norm(vsub(j.knF, j.hpF)), wrap = () => smoothClosed(g, [P(hip, fLow, -4.6, uLow, 3.6), P(hip, fLow, 4.6, uLow, 3.4), vadd(P(hip, fLow, 4.8, uLow, -1), vmul(th, 3)), vadd(j.hpF, vmul(th, 9.4)), P(hip, fLow, -4.4, uLow, -5.2), P(hip, fLow, -5, uLow, 0)], 0.6);
    const vest = () => smoothClosed(g, [P(hip, fLow, -4.6, uLow, 3), P(hip, fLow, 4.6, uLow, 2.8), P(spine, fLow, 5, uLow, 0), P(chest, fUp, 6.4, uUp, -2.2), P(chest, fUp, 5.4, uUp, 1), P(neck, fUp, 2.6, uUp, -0.8), P(neck, fUp, 0, uUp, -2), P(neck, fUp, -2.8, uUp, -0.4), P(chest, fUp, -5.8, uUp, 1), P(chest, fUp, -5.8, uUp, -2.8), P(spine, fLow, -4.4, uLow, 0)], 0.8);
    if (!detail) { fillWith(g, tone(OIL), () => smoothClosed(g, [P(hip, fLow, -4, uLow, 2), P(spine, fLow, 4.2, uLow, 0), P(chest, fUp, 5.7, uUp, -2.2), P(chest, fUp, 4.6, uUp, 1), P(neck, fUp, 0, uUp, 0.4), P(chest, fUp, -5.4, uUp, 0.6), P(chest, fUp, -5, uUp, -2.8), P(spine, fLow, -3.6, uLow, 0)], 0.9)); fillWith(g, tone(CLOTH), wrap); fillWith(g, tone(HIDE), vest); return; }
    fillWith(g, CLOTH, wrap); for (const k of [0.2, 0.45, 0.7]) line(g, [P(hip, fLow, lerp(-4, 4.4, k), uLow, 2.6), vadd(j.hpF, vmul(th, 2 + k * 7))], CLOTH_DARK, 0.6);
    // a corselet of boiled hide: overlapping bands, bound at the edge and studded, with a bronze plate over the heart
    for (const k of [0.05, 0.36, 0.67, 0.96]) { const m = mid(spine, chest, k); line(g, [P(m, fUp, -5, uUp, -1), P(m, fUp, 1, uUp, -1.8), P(m, fUp, 5.6, uUp, -1)], HIDE_DARK, 0.9); line(g, [P(m, fUp, -4.6, uUp, -0.2), P(m, fUp, 1, uUp, -1), P(m, fUp, 5.2, uUp, -0.2)], HIDE_LIT, 0.55); for (const x of [-3, 0.4, 3.6]) { const q = P(m, fUp, x, uUp, 0.5); fillWith(g, GOLD_DARK, () => circle(g, q.x, q.y, 0.55)); } }
    { const q = P(chest, fUp, 2.7, uUp, -0.6); fillWith(g, GOLD_DARK, () => ellipse(g, q.x, q.y, 2.9, 3.1)); fillWith(g, GOLD_TRIM, () => ellipse(g, q.x - 0.2, q.y - 0.3, 2.2, 2.4)); fillWith(g, RED_DARK, () => circle(g, q.x - 0.1, q.y - 0.2, 0.9)); } line(g, [P(chest, fUp, 5.2, uUp, 1), P(neck, fUp, 2.6, uUp, -0.8), P(neck, fUp, 0, uUp, -2), P(neck, fUp, -2.8, uUp, -0.4)], RED, 0.9);
    line(g, [P(hip, fLow, -4.9, uLow, 2.8), P(hip, fLow, 4.9, uLow, 2.5)], RED_DARK, 4); line(g, [P(hip, fLow, -4.8, uLow, 3.2), P(hip, fLow, 4.8, uLow, 2.9)], RED, 2.4); const k = P(hip, fLow, -4.4, uLow, 2.6), s = Math.sin(this.clock * 0.09) * 1.2; line(g, [k, { x: k.x - 5, y: k.y + 5 + s }, { x: k.x - 6.4 + s, y: k.y + 11 }], RED, 2);
    line(g, [P(neck, fUp, -2.6, uUp, 0), P(neck, fUp, 0.6, uUp, -1.4), P(neck, fUp, 2.6, uUp, 0)], GOLD_TRIM, 1.1); line(g, [P(neck, fUp, 1.8, uUp, -1.2), P(chest, fUp, 3.6, uUp, -3)], RED_DARK, 0.7); const t = P(chest, fUp, 3.7, uUp, -3.3); fillWith(g, GOLD_TRIM, () => ellipse(g, t.x, t.y, 1.2, 1.6));
  }
  protected pauldron(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    if (!detail) { fillWith(g, tone(OIL), () => { circle(g, j.shF.x, j.shF.y, 3.7); capsule(g, j.shF, j.elF, 3.1, 2.4); }); return; }
    fillWith(g, OIL, () => circle(g, j.shF.x, j.shF.y, 3.7)); fillWith(g, '#c08a5c', () => ellipse(g, j.shF.x - 0.6, j.shF.y - 1.6, 1.8, 1.1, -0.4)); const d = norm(vsub(j.elF, j.shF)), n = { x: -d.y, y: d.x }, q = mid(j.shF, j.elF, 0.6); line(g, [vadd(q, vmul(n, 2.7)), vadd(q, vmul(n, -2.7))], RED, 1.8); line(g, [vadd(q, vmul(n, 2.7)), vadd(q, vmul(n, -2.7))], GOLD_TRIM, 0.6);
    for (const [l, w, c] of [[2.6, 4.5, HIDE_DARK], [0, 4.2, HIDE], [-2.4, 3.4, HIDE_LIT]] as const) { const at = (a: number, b: number): Vec => vadd(vadd(j.shF, vmul(d, a)), vmul(n, b)); fillWith(g, c, () => smoothClosed(g, [at(l - 2.4, -w * 0.8), at(l - 2.8, 0), at(l - 2.4, w * 0.8), at(l + 1.4, w), at(l + 2.2, 0), at(l + 1.4, -w)], 0.8)); } // hide over the shoulder
  }
  protected head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    if (!detail) fillWith(g, tone(OIL_DARK), () => capsule(g, vadd(j.neck, vmul(j.uUp, -1.4)), vadd(j.head, vmul(j.uUp, -0.8)), 2.8, 2.4));
    g.save(); g.translate(j.head.x, j.head.y); g.rotate(j.headRot); g.translate(0, -1.6); const H = '#17100f';
    if (!detail) {
      fillWith(g, tone(H), () => { smoothClosed(g, [{ x: 3.4, y: -2.6 }, { x: 2.6, y: -5.4 }, { x: -1, y: -6.4 }, { x: -4.4, y: -4.6 }, { x: -5.2, y: -0.6 }, { x: -3.6, y: 2.8 }, { x: -1, y: 0.4 }], 0.9); circle(g, -2.4, -8.2, 2.7); }); // all of it tied up on the left of his crown
      fillWith(g, tone(OIL), () => smoothClosed(g, [{ x: 2.2, y: -3.8 }, { x: 3.6, y: -2 }, { x: 3.6, y: -0.8 }, { x: 4.9, y: 0.9 }, { x: 3.8, y: 1.5 }, { x: 4.0, y: 2.8 }, { x: 2.4, y: 4.2 }, { x: -0.4, y: 3.2 }, { x: -2, y: 0.6 }, { x: -1.6, y: -2.8 }], 0.75));
      fillWith(g, tone(RED), () => smoothClosed(g, [{ x: 3.7, y: -2.3 }, { x: 3.2, y: -4.1 }, { x: -4.7, y: -3.6 }, { x: -5.2, y: -1.7 }], 0.4)); g.restore(); return;
    }
    line(g, [{ x: -4.2, y: -7 }, { x: -0.8, y: -7.2 }], RED, 1.1); line(g, [{ x: 3.5, y: -3.3 }, { x: -4.8, y: -2.7 }], '#e0563f', 0.6); fillWith(g, '#f2e6cf', () => ellipse(g, 2.7, -0.75, 1, 0.55, 0.1)); fillWith(g, H, () => circle(g, 3.05, -0.7, 0.5)); line(g, [{ x: 1.2, y: -1.9 }, { x: 2.8, y: -1.9 }, { x: 3.7, y: -1.3 }], H, 0.75);
    line(g, [{ x: 4.4, y: 1.7 }, { x: 2.2, y: 1.7 }, { x: 0.2, y: 0.5 }], H, 1.1); line(g, [{ x: 2.0, y: 3.4 }, { x: 3.3, y: 3.1 }], OIL_DARK, 0.5); fillWith(g, GOLD_TRIM, () => circle(g, -1.5, 2.2, 1.15)); fillWith(g, '#e8dcc0', () => { ellipse(g, 3.7, -2.5, 0.4, 0.9); }); g.restore();
  }
}
