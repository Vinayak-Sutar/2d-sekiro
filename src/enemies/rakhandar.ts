import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand, vadd, vmul, vsub } from '../core/math';
import { sfx } from '../core/audio';
import { CustomFx, Ring } from '../render/fx';
import { circle, ellipse, smoothClosed, capsule } from '../character/shapes';
import type { Joints, Pose } from '../character/skeleton';
import { GOLD_DARK, GOLD_TRIM, P, fillWith, line, norm } from '../character/warrior';
import { drawBreath, drawFlames, glow } from '../render/fire';
import { Surge, surges } from '../coast/surge';
import type { World } from '../world';
import type { Threat } from './champion';
import type { Col } from './enemy';
import { Blow, STEP } from './keyed';
import { whirl } from './chekavar';
import { Warden } from './warden';

const WIDE: Partial<Pose> = { lean: 0.1, chest: 0.06, head: -0.04, armF: 0.7, elbF: 1.0, sword: -0.8, edge: 1, two: 1, twist: -0.2, eye: 1 };
const BREATH: Blow = {
  hit: 60, next: 999, end: 124, dmg: 24, box: { ox: 14, oy: -72, w: 134, h: 62 },
  keys: [
    { t: 0, p: WIDE, hip: 18, f: [9, 0], b: [-9, 0] }, { t: 22, p: { ...WIDE, lean: -0.26, chest: -0.24, head: -0.34, armF: 0.2, elbF: 0.4, sword: 1.3, two: 0, armB: -0.7, elbB: 0.4, twist: 0 }, hip: 18.6, hx: -3, f: [9, 0], b: [-10, 0], ease: easeInOut },
    { t: 40, p: { ...WIDE, lean: -0.32, chest: -0.28, head: -0.4, armF: 0.1, elbF: 0.4, sword: 1.35, two: 0, armB: -0.8, elbB: 0.4, twist: 0 }, hip: 18.8, hx: -3.6, f: [9, 0], b: [-10, 0] }, { t: 50, p: { ...WIDE, lean: -0.24, chest: -0.2, head: -0.3, armF: 0, elbF: 0.4, sword: 1.35, two: 0, armB: -0.8, elbB: 0.4 }, hip: 18.8, hx: -1, f: [15, 7], b: [-10, 0], ease: easeInOut },
    { t: 55, p: { ...WIDE, lean: 0.1, head: -0.1, armF: -0.3, elbF: 0.4, sword: 1.4, two: 0, armB: -0.9, elbB: 0.4 }, hip: 17, hx: 4, f: [18, 0], b: [-9, 0], ease: easeInOut }, { t: 60, p: { ...WIDE, lean: 0.4, chest: 0.2, head: -0.3, armF: -0.5, elbF: 0.4, sword: 1.5, two: 0, armB: -1, elbB: 0.4 }, hip: 15.6, hx: 6, f: [18, 0], b: [-9, 0] },
    { t: 92, p: { ...WIDE, lean: 0.44, chest: 0.22, head: -0.32, armF: -0.5, elbF: 0.4, sword: 1.5, two: 0, armB: -1, elbB: 0.4 }, hip: 15.4, hx: 6, f: [18, 0], b: [-9, 0] }, { t: 124, p: WIDE, hip: 18, hx: 2, f: [12, 0], b: [-8, 0], ease: easeInOut },
  ],
};
/** the knee to his chest, and the heel down */
const STAMPED: Blow = {
  hit: 58, next: 999, end: 118, dmg: 20, heavy: true, box: { ox: 0, oy: -30, w: 44, h: 30 },
  keys: [
    { t: 0, p: WIDE, hip: 18, f: [9, 0], b: [-9, 0] }, { t: 18, p: { ...WIDE, lean: 0.3, chest: 0.1, armF: 0.4, elbF: 0.8, sword: 0.3 }, hip: 15, hx: -2, f: [9, 0], b: [-9, 0], ease: easeInOut }, { t: 38, p: { ...WIDE, lean: 0.34, chest: 0.12, armF: 0.4, elbF: 0.7, sword: 0.34 }, hip: 14.6, hx: -2.4, f: [9, 0], b: [-9, 0] },
    { t: 48, p: { ...WIDE, lean: -0.2, chest: -0.14, armF: 2.7, elbF: 0.6, sword: -1.8 }, hip: 20.6, hx: -3, f: [12, 21], b: [-7, 0], ease: easeInOut }, { t: 53, p: { ...WIDE, lean: -0.16, chest: -0.12, armF: 2.8, elbF: 0.6, sword: -1.9 }, hip: 20.8, hx: -2, f: [13, 22], b: [-7, 0] },
    { t: 58, p: { ...WIDE, lean: 0.34, chest: 0.16, head: -0.26, armF: 1.7, elbF: 0.2, sword: -0.4 }, hip: 14.4, hx: 3, f: [14, 0], b: [-10, 0] }, { t: 88, p: { ...WIDE, lean: 0.36, chest: 0.16, head: -0.2, armF: 1.3, elbF: 0.4, sword: -0.2 }, hip: 14.4, hx: 3, f: [14, 0], b: [-10, 0] }, { t: 118, p: WIDE, hip: 18, hx: 1, f: [11, 0], b: [-8, 0], ease: easeInOut },
  ],
};
const LEAF = '#d9b25a', LEAF_LIT = '#f6dd93', LEAF_DARK = '#8b6124', RED = '#b8281f', RED_DARK = '#6d1412', PAINT = '#e8702a', WHITE = '#f6ecd6', BLACK = '#17100f', BOAR = '#8f3b22', BOAR_DARK = '#4e1d14';

/**
 * Rakhandar, the watchman. Every fort on this coast has one, and they are fed once a year; this one was forgotten.
 * A skirt of split palm leaf, a ruff of it round his neck, and a face made of wood.
 *
 *   - the long blade, as a gate guardian uses it: the blade says what, the front foot says when;
 *   - the point (perilous: step on it), the ankles (perilous: jump);
 *   - his knee comes up to his chest, and where the heel comes down fire runs out along the stones: jump it;
 *   - he leans back, and breathes in; what comes out is as long as two men (perilous): be behind him, or gone.
 * The first face is a boar's. When it breaks there is another under it, and the leaves he is wearing have caught.
 */
export class Rakhandar extends Warden {
  private world: World | null = null; private goal = 0; private heat = 0;
  /** he answers in his own time: he was right as he was */
  protected fedUp() { return false; }
  mount = 'cut' as const;
  constructor(x: number, y: number) {
    super(x, y, 'Rakhandar', 440, 1.42, 2); this.crown = 44; this.vitalityMult = 0.4; this.calm = 0.85; this.postureMax = 380; this.postureRegen = 18; this.postureDelay = 50; this.guardPostureMult = 0.7; this.answerPostureMult = 0.6;
    this.guardSkill = 0.25; this.deflectSkill = 0.25; this.chakraDrop = 60; this.markLift = 40; this.riseLen = 80; this.want = 92; this.span = 176; this.farAt = 112;
    this.perils = { low: 'sweep', thrust: 'thrust', breath: 'grab' };
    const b = this.book; this.book = { ...b, breath: BREATH, stamp: STAMPED, one: whirl(42, 50, 68, -2.2), two: whirl(28, 36, 60, -2.4), three: whirl(28, 60, 76, -2.4) };
    this.strings = [{ blows: ['side', 'cleave'], near: 1.2, far: 0.7 }, { blows: ['cleave'], near: 0.8, far: 0.9 }, { blows: ['side', 'rise'], near: 1, far: 0.5 }, { blows: ['thrust'], near: 0.5, far: 1.2 }, { blows: ['low'], near: 0.9, far: 0.6 }, { blows: ['stamp'], near: 0.4, far: 1.4 }, { blows: ['breath'], near: 0.7, far: 0.5 }];
  }
  protected blow() { super.blow(); if (['two', 'three', 'stamp', 'breath'].includes(this.blowName)) this.hold = 0; }
  protected reachOf(n: string) { return n === 'breath' ? 88 : n === 'stamp' ? 400 : n === 'one' || n === 'two' || n === 'three' ? 58 : super.reachOf(n) + 12; }
  protected turn(w: World) {
    sfx.play('split', 1.2); sfx.play('wood', 1); w.particles.stones(this.cx + this.facing * 8, this.y - 6, 22, BOAR); this.blaze(w);
    this.strings = [{ blows: ['one', 'two', 'three'], near: 1.3, far: 1 }, { blows: ['side', 'cleave'], near: 0.9, far: 0.6 }, { blows: ['side', 'rise', 'cleave'], near: 0.8, far: 0.4 }, { blows: ['thrust'], near: 0.4, far: 1 }, { blows: ['low'], near: 0.8, far: 0.5 }, { blows: ['stamp'], near: 0.7, far: 1.7 }, { blows: ['breath'], near: 0.8, far: 0.7 }];
  }
  private blaze(w: World) { for (let i = 0; i < 26; i++) w.particles.embers(this.cx + rand(-24, 24), this.feetY - rand(4, 60), 1, i % 2 ? '#ffb04a' : '#ff7a2a', 150); }
  protected rising(w: World) { if (this.t === 30) { sfx.play('fireBoom', 0.9); sfx.play('roar', 1); w.camera.addTrauma(0.55); w.fx.push(new Ring(this.cx, this.cy, 8, 130, 0.5, '#ff8a3a', 5)); this.blaze(w); } this.heat = clamp((this.t - 24) / 26, 0, 1); }
  threat(): Threat | null { const run = (this.world ? surges(this.world, this) : []).map((s) => s.until(this.goal)).filter((q): q is number => q !== null).sort((a, b) => a - b)[0]; if (run !== undefined && run < 50) return { in: run, answer: 'jump' }; return this.state === 'blow' && this.blowName === 'stamp' && Math.abs(this.goal - this.cx) > 50 ? null : super.threat(); }
  think(w: World) {
    this.world = w; this.goal = w.player.cx; if (this.phase === 2 && this.state !== 'rise') this.heat = 1; if (this.state === 'stance' && surges(w, this).length) this.cd = Math.max(this.cd, 6); super.think(w);
    if (this.heat > 0.5 && this.clock % 5 === 0) w.particles.embers(this.cx + rand(-16, 16), this.feetY - rand(10, 34), 1, '#ff9a3a', 60);
  }
  protected strike(w: World) {
    super.strike(w); if (this.state !== 'blow') return; const n = this.blowName, t = this.timeline(), b = this.current, moved = t !== this.timeline(this.t - 1), f = this.facing;
    if (n === 'breath') { if (t === 8) sfx.play('inhale', 1); if (t === b.hit && moved) { sfx.play('fireBlow', 1.2); w.camera.addTrauma(0.3); } if (t >= b.hit + 4 && t < b.hit + 28) { this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, { damage: b.dmg, kbx: f * 240, kby: -120, hitstop: 6, shake: 0.3, fire: 1 }); w.particles.embers(this.cx + f * rand(40, 150), this.feetY - rand(16, 60), 2, '#ffb04a', 120); } if (t === b.hit + 28) this.perilousT = 999; }
    if (n === 'stamp' && moved && t === b.hit) { sfx.play('slam', 1.2); sfx.play('fireBoom', 0.7); w.camera.addTrauma(0.5); w.time.stop(3); w.particles.stones(this.cx + f * 22, this.feetY - 2, 12, '#8a4b34'); for (const d of this.phase === 2 ? [-1, 1] : [f]) w.actors.push(new Surge(this, this.cx + d * 30, d, 400, 'fire', this.phase === 2 ? 265 : 235, 16)); }
    if ((n === 'one' || n === 'two' || n === 'three') && moved && t === b.hit) { const x = this.cx, y = this.feetY - 38; sfx.play('fireBlow', 0.6); w.fx.push(new CustomFx(0.24, (c, k) => { c.save(); c.globalAlpha *= 1 - k; for (const [q, col] of [[9, '#e2561c'], [4, '#ffd257']] as const) { c.strokeStyle = col; c.lineWidth = q * (1 - k) + 0.6; c.beginPath(); c.ellipse(x, y, 78 + k * 12, 24, 0, 0, 6.3); c.stroke(); } c.restore(); }, false)); }
  }
  // ───────────────────────────────────────────── drawing
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const t = this.clock / 60, live = this.heat > 0 && !this.dead, K = this.killScale, f = this.facing, j = this.joints; if (live) { glow(ctx, fx, fy - 40, 92, '255,130,50', 0.42 * this.heat); }
    super.drawBody(ctx, fx, fy, c); if (live) { ctx.save(); ctx.globalAlpha *= 0.85; drawFlames(ctx, fx - f * 4, fy + j.hip.y * K + 22, 34, 24, t, 5, this.heat * 0.7); drawFlames(ctx, fx + j.head.x * K * f - f * 4, fy + (j.head.y - 9) * K, 20, 26, t, 11, this.heat); ctx.restore(); }
    if (this.state === 'blow' && this.blowName === 'breath') { const q = this.timeline() - BREATH.hit, m = { x: fx + f * (j.head.x + 6) * K, y: fy + (j.head.y + 2) * K }; if (q > -26 && q < 0) glow(ctx, m.x, m.y, 14 + (q + 26) * 0.7, '255,170,60', 0.7); if (q >= 0 && q < 32) { ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(f * (0.36 + Math.sin(q * 0.2) * 0.07)); ctx.scale(1, 1.75); drawBreath(ctx, 0, 0, f, 146 * Math.min(1, (q + 2) / 7), t, clamp((32 - q) / 9, 0, 1)); ctx.restore(); } }
  }
  protected mail(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const { hip, chest, neck, fLow, fUp, uLow, uUp } = j, sw = Math.sin(this.clock * 0.07), n = 15, burn = this.heat > 0.5, th = norm(vsub(j.knF, j.hpF)), tb = norm(vsub(j.knB, j.hpB));
    const strand = (i: number, l: number) => { const k = i / (n - 1), a = P(hip, fLow, lerp(-5.4, 5.4, k), uLow, 2), d = norm({ x: lerp(tb.x, th.x, k) * 0.55 + lerp(-0.62, 0.62, k) + sw * 0.06, y: 1 }); return [a, vadd(vadd(a, vmul(d, l * 0.55)), { x: lerp(-2.4, 2.4, k), y: 0 }), vadd(a, { x: d.x * l * 1.12, y: d.y * l * 0.96 + Math.sin(i * 2.3 + this.clock * 0.1) * 0.5 })]; };
    if (!detail) {
      const L = Array.from({ length: n }, (_, i) => strand(i, 15.5 + (i % 3) * 1.2)); fillWith(g, tone(LEAF_DARK), () => smoothClosed(g, [L[0][0], ...L.map((q) => q[2]), L[n - 1][0]], 0.5)); // the skirt of split leaves
      fillWith(g, tone(RED), () => smoothClosed(g, [P(hip, fLow, -5, uLow, 2.4), P(chest, fUp, -6.2, uUp, -2), P(chest, fUp, -5.6, uUp, 1.6), P(neck, fUp, 0, uUp, 0.6), P(chest, fUp, 5.2, uUp, 1.4), P(chest, fUp, 6.4, uUp, -2.4), P(hip, fLow, 5, uLow, 2.2)], 0.8));
      fillWith(g, tone(LEAF_DARK), () => smoothClosed(g, [P(neck, fUp, -9, uUp, -3.4), P(neck, fUp, -7.4, uUp, 2.6), P(neck, fUp, 0, uUp, 2.6), P(neck, fUp, 7.4, uUp, 2), P(neck, fUp, 9.2, uUp, -4), P(neck, fUp, 0, uUp, -6.4)], 0.9)); return; // the ruff
    }
    g.lineCap = 'round'; for (let i = 0; i < n; i++) line(g, strand(i, 14.6 + (i % 3) * 1.2), i % 3 === 0 ? LEAF_LIT : i % 3 === 1 ? LEAF : burn ? PAINT : '#b98938', 1.35);
    line(g, [P(hip, fLow, -5.4, uLow, 2.4), P(hip, fLow, 5.4, uLow, 2.2)], RED_DARK, 4.4); line(g, [P(hip, fLow, -5.3, uLow, 2.9), P(hip, fLow, 5.3, uLow, 2.7)], GOLD_TRIM, 2); for (let i = 0; i < 5; i++) { const q = P(hip, fLow, -4 + i * 2, uLow, 0.8 - (i % 2) * 0.4); fillWith(g, GOLD_DARK, () => circle(g, q.x, q.y, 1.2)); fillWith(g, GOLD_TRIM, () => circle(g, q.x - 0.2, q.y - 0.2, 0.8)); }
    for (const [a, b] of [[-4, 0.2], [-1.4, 2.6], [1.2, 4.6]]) line(g, [P(chest, fUp, a, uUp, 1), P(chest, fUp, b, uUp, -4)], WHITE, 0.8); // painted
    for (let i = 0; i < 13; i++) { const k = i / 12, a = P(neck, fUp, lerp(-4, 4, k), uUp, 0.8), s = Math.sin(this.clock * 0.08 + i) * 0.5, b = P(neck, fUp, lerp(-10, 10, k), uUp, -1.6 - Math.sin(k * Math.PI) * 5.6 + s); line(g, [a, b], i % 2 ? LEAF : LEAF_LIT, 1.5); }
  }
  protected pauldron(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const d = norm(vsub(j.elF, j.shF)), n = { x: -d.y, y: d.x }, at = (l: number, w: number): Vec => vadd(vadd(j.shF, vmul(d, l)), vmul(n, w)); if (!detail) { fillWith(g, tone(LEAF_DARK), () => smoothClosed(g, [at(-4, -3), at(-4.6, 0), at(-4, 3), at(4.6, 5.8), at(6.4, 0), at(4.6, -5.8)], 0.8)); return; } for (let i = 0; i < 7; i++) line(g, [at(-3.6, lerp(-2.6, 2.6, i / 6)), at(5.6 + (i % 2), lerp(-6, 6, i / 6))], i % 2 ? LEAF_LIT : LEAF, 1.5); line(g, [at(-3.4, 3.2), at(-3.8, 0), at(-3.4, -3.2)], RED, 1.6);
    const e = norm(vsub(j.haF, j.elF)), m = { x: -e.y, y: e.x }; for (const k of [0.3, 0.9]) { const q = { x: lerp(j.elF.x, j.haF.x, k), y: lerp(j.elF.y, j.haF.y, k) }; line(g, [vadd(q, vmul(m, 2.6)), vadd(q, vmul(m, -2.6))], RED, 1.6); }
  }
  protected head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    g.save(); g.translate(j.head.x, j.head.y); g.rotate(j.headRot); g.translate(0.4, -1.8); const boar = this.phase === 1; if (boar) this.boar(g, tone, detail); else this.face(g, tone, detail); g.restore();
  }
  /** the tall half-round behind the face: split leaf on a frame, painted rings */
  private halo(g: CanvasRenderingContext2D, tone: (c: string) => string, detail: boolean, R: number) {
    const o = { x: -2.4, y: -3 }; if (!detail) { fillWith(g, tone(RED_DARK), () => ellipse(g, o.x, o.y - R * 0.34, R * 0.72, R, -0.12)); return; }
    const n = 17; for (let i = 0; i < n; i++) { const a = -2.7 + (i / (n - 1)) * 2.5, c = Math.cos(a) * 0.72, s = Math.sin(a); line(g, [{ x: o.x + c * R * 0.42, y: o.y - R * 0.34 + s * R * 0.42 }, { x: o.x + c * R * 1.16, y: o.y - R * 0.34 + s * R * 1.16 }], i % 2 ? LEAF_LIT : LEAF, 1.5); }
    for (const [q, col, w] of [[0.86, RED, 1.9], [0.7, GOLD_TRIM, 1.1], [0.52, WHITE, 1]] as const) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.ellipse(o.x, o.y - R * 0.34, R * 0.72 * q, R * q, -0.12, -2.95, 0.1); g.stroke(); }
  }
  private boar(g: CanvasRenderingContext2D, tone: (c: string) => string, detail: boolean) {
    this.halo(g, tone, detail, 12); const snout = () => smoothClosed(g, [{ x: -4, y: -5 }, { x: 1.6, y: -6.4 }, { x: 5.4, y: -4 }, { x: 11, y: -1.4 }, { x: 11.8, y: 1.6 }, { x: 10.6, y: 3.6 }, { x: 5, y: 4.4 }, { x: 0, y: 6 }, { x: -4.4, y: 3.4 }], 0.75);
    if (!detail) { fillWith(g, tone(BOAR), () => { g.moveTo(-3.6, -4); g.lineTo(-3.4, -11.4); g.lineTo(1.6, -5.4); g.closePath(); }); fillWith(g, tone(BOAR), snout); return; }
    line(g, [{ x: -3.2, y: -9.4 }, { x: -1.6, y: -5.6 }], RED, 1.4); for (let i = 0; i < 6; i++) line(g, [{ x: -4 + i * 1.5, y: -5.4 - (i < 3 ? i * 0.4 : 1) }, { x: -5.4 + i * 1.4, y: -9 - (i % 2) }], BLACK, 0.9); // bristles
    fillWith(g, BOAR_DARK, () => ellipse(g, 11.2, 0.9, 1.5, 2.6, -0.1)); fillWith(g, BLACK, () => { circle(g, 11.4, -0.2, 0.55); circle(g, 11.4, 1.9, 0.55); }); line(g, [{ x: 10, y: 3.2 }, { x: 5, y: 2.9 }, { x: 1.4, y: 4 }], BLACK, 1.2); for (const x of [6.4, 8.2]) line(g, [{ x, y: 3 }, { x: x + 0.3, y: 4.2 }], WHITE, 0.8);
    for (const [x, l] of [[4.6, 6.4], [7.6, 4.8]]) { g.fillStyle = WHITE; g.beginPath(); g.moveTo(x - 1.2, 3.4); g.quadraticCurveTo(x + 2.4, 2.4, x + 1.4, 3.4 - l); g.quadraticCurveTo(x + 3.6, 1.6, x + 1.4, 4.2); g.closePath(); g.fill(); }
    for (const [a, b, d] of [[-1.6, -3.4, 3.2], [0, 1.8, 2.6]]) line(g, [{ x: a, y: b }, { x: a + d, y: b + 0.7 }, { x: a + d * 1.9, y: b + 0.4 }], WHITE, 0.7); fillWith(g, WHITE, () => ellipse(g, 3, -1.9, 2.3, 1.7, 0.2)); fillWith(g, RED, () => circle(g, 3.4, -1.8, 1.25)); fillWith(g, BLACK, () => circle(g, 3.7, -1.7, 0.65)); line(g, [{ x: 0.4, y: -4.4 }, { x: 3.4, y: -4.2 }, { x: 5.4, y: -2.8 }], BLACK, 1.3); for (const x of [7.4, 9]) fillWith(g, PAINT, () => circle(g, x, -0.4, 0.6));
  }
  private face(g: CanvasRenderingContext2D, tone: (c: string) => string, detail: boolean) {
    this.halo(g, tone, detail, 15.5); if (!detail) { fillWith(g, tone(PAINT), () => smoothClosed(g, [{ x: -4.6, y: -5 }, { x: 0, y: -7 }, { x: 4.6, y: -5.4 }, { x: 5.4, y: -1.4 }, { x: 7.2, y: 0.8 }, { x: 5.6, y: 1.8 }, { x: 6.2, y: 4 }, { x: 3.4, y: 7.4 }, { x: -1.4, y: 6.4 }, { x: -4.8, y: 2 }], 0.75)); return; }
    fillWith(g, RED, () => smoothClosed(g, [{ x: -4, y: -4.6 }, { x: 0, y: -6.4 }, { x: 4.2, y: -5 }, { x: 3.4, y: -3.6 }, { x: -2, y: -2.6 }], 0.8)); for (const [x, y, r] of [[2.9, -1.2, 2.7], [-0.9, -0.9, 0]]) if (r) { fillWith(g, BLACK, () => ellipse(g, x, y, r * 1.12, r, 0.1)); fillWith(g, WHITE, () => ellipse(g, x + 0.2, y, r * 0.86, r * 0.76, 0.1)); fillWith(g, BLACK, () => circle(g, x + 0.8, y, r * 0.36)); fillWith(g, '#ffd257', () => circle(g, x + 0.9, y - 0.2, 0.4)); }
    fillWith(g, BLACK, () => smoothClosed(g, [{ x: 6, y: 2.2 }, { x: 2, y: 2.4 }, { x: -1.4, y: 1.2 }, { x: 0, y: 5 }, { x: 4, y: 6 }], 0.8)); for (let i = 0; i < 5; i++) { const x = 0.6 + i * 1.15; line(g, [{ x, y: 2.5 }, { x: x + 0.1, y: 3.7 }], WHITE, 0.95); } line(g, [{ x: 3, y: 5.2 }, { x: 3.4, y: 8.2 }], RED, 1.7); // the tongue
    for (const [x, y] of [[-3.4, 0], [-3.2, 2], [-2.2, 3.8], [-0.4, -5.6], [2, -5.9]]) fillWith(g, WHITE, () => circle(g, x, y, 0.65)); line(g, [{ x: 0, y: -3.8 }, { x: 3, y: -4.4 }, { x: 5.2, y: -3 }], BLACK, 1.4); fillWith(g, GOLD_TRIM, () => circle(g, -4.4, 3.4, 1.6)); fillWith(g, RED, () => circle(g, -4.4, 3.4, 0.7));
  }
  /** a hooked blade on a short haft, with a row of rings along its back */
  protected khanda(g: CanvasRenderingContext2D, j: Joints, flat: string | null) {
    const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1, d = { x: v.x / L, y: v.y / L }, n = { x: -d.y, y: d.x }, at = (l: number, w: number): Vec => vadd(vadd(j.swordBase, vmul(d, (l * L) / 29)), vmul(n, w)), col = (c: string) => flat ?? c; fillWith(g, col('#4a2318'), () => capsule(g, vadd(j.pommel, vmul(d, -3)), at(4, 0), 1.6, 1.6)); fillWith(g, col(GOLD_TRIM), () => circle(g, j.pommel.x - d.x * 4, j.pommel.y - d.y * 4, 2.3));
    const blade = (m: number) => { const p = [at(4, -1.8 * m), at(16, -3.4 * m), at(28, -2.6), at(35, 5.4), at(27, 3.2 + m), at(20, 3.6 * m), at(12, 2.2 * m), at(4, 1.8 * m)]; g.beginPath(); g.moveTo(p[0].x, p[0].y); g.quadraticCurveTo(p[1].x, p[1].y, p[2].x, p[2].y); g.quadraticCurveTo(at(35, -1).x, at(35, -1).y, p[3].x, p[3].y); g.quadraticCurveTo(p[4].x, p[4].y, p[5].x, p[5].y); g.quadraticCurveTo(p[6].x, p[6].y, p[7].x, p[7].y); g.closePath(); };
    g.fillStyle = col('#2a2326'); blade(1.36); g.fill(); g.fillStyle = col('#a9aeb6'); blade(1); g.fill(); if (flat) return; line(g, [at(7, 1.2), at(18, 2.6), at(27, 3.4), at(33.4, 5)], '#f4f6f6', 1); for (const l of [9, 14, 19, 24]) { g.strokeStyle = GOLD_TRIM; g.lineWidth = 0.9; const q = at(l, -3.4); g.beginPath(); g.arc(q.x, q.y, 1.5, 0, 7); g.stroke(); } if (this.heat > 0.3) { g.save(); g.globalAlpha *= 0.5 * this.heat; g.fillStyle = '#ff8a2a'; blade(1); g.fill(); g.restore(); } line(g, [at(4, 3.4), at(4, -3.4)], GOLD_TRIM, 1.8); void easeOutCubic; void STEP;
  }
}
