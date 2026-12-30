import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand, vadd, vmul, vsub } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import type { Hitbox } from '../combat/hitbox';
import { CustomFx, Ring, TextPop } from '../render/fx';
import { GOLD } from '../render/particles';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import type { Joints, Pose } from '../character/skeleton';
import { GOLD_DARK, GOLD_TRIM, P, fillWith, line, mid, norm } from '../character/warrior';
import type { Champion, Threat } from './champion';
import { Dvarapala } from './dvarapala';
import type { Col, HitResult } from './enemy';
import { Blow, Key, STEP, drawing } from './keyed';
import type { World } from '../world';

const HP = 400, POSTURE = 330, REGEN = 15;
const DEEP: Partial<Pose> = { lean: 0.72, chest: 0.26, head: -0.46, armF: -1.05, elbF: 0.16, sword: 2.86, edge: -1, armB: 1.0, elbB: 0.5, twist: -1.25, eye: 1 };
const POISED: Partial<Pose> = { lean: 0.08, chest: 0.06, head: -0.04, armF: 0.7, elbF: 1.05, sword: -0.85, edge: 1, two: 1, twist: -0.2, eye: 1 };
/** nearly sitting on his heel, the blade laid out behind him along the ground: then all the way round at the ankles */
export const MOW: Blow = {
  hit: 54, next: 999, end: 96, dmg: 22, heavy: true, box: { ox: -20, oy: -22, w: 112, h: 22 },
  keys: [
    { t: 0, p: POISED, hip: 18.2, f: [9, 0], b: [-9, 0] },
    { t: 12, p: { ...DEEP, lean: 0.4, sword: 2.2, fore: 0.5 }, hip: 14.4, hx: -0.5, f: [9, 0], b: [-10, 0] },
    { t: 24, p: DEEP, hip: 10.2, hx: -2, f: [11, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 34, p: { ...DEEP, sword: 2.92 }, hip: 9.8, hx: -2.4, f: [11, 0], b: [-10, 0] },
    { t: 44, p: { ...DEEP, sword: 2.98 }, hip: 11, hx: -1, f: [16, 5], b: [-10, 0], ease: easeInOut },
    { t: 49, p: { lean: 0.7, chest: 0.2, head: -0.4, armF: -0.1, elbF: 0.2, sword: 1.6, edge: 1, fore: 0.95, armB: 0.2, elbB: 0.4, twist: -0.4, eye: 1 }, hip: 10, hx: 2.6, f: [19, 0], b: [-9, 0], ease: easeInOut },
    { t: 54, p: { lean: 0.78, chest: 0.26, head: -0.46, armF: 0.92, elbF: 0.05, sword: 0.36, edge: 1, armB: -0.8, elbB: 0.4, twist: 0.9, eye: 1 }, hip: 9.8, hx: 4.4, f: [19, 0], b: [-9, 0] },
    { t: 60, p: { lean: 0.62, chest: 0.2, head: -0.36, armF: 1.7, elbF: 0.3, sword: -0.2, edge: 1, armB: -1, elbB: 0.4, twist: 1.3, eye: 1 }, hip: 11, hx: 4.4, f: [19, 0], b: [-9, 0], ease: easeOutCubic },
    { t: 78, p: { lean: 0.5, chest: 0.16, head: -0.28, armF: 1.5, elbF: 0.45, sword: -0.24, edge: 1, armB: -0.7, elbB: 0.4, twist: 1, eye: 1 }, hip: 12.8, hx: 4, f: [18, 0], b: [-8, 0], ease: easeInOut },
    { t: 96, p: POISED, hip: 18, hx: 2, f: [12, 0], b: [-7, 0], ease: easeInOut },
  ],
};
/** the sword goes up over the field; when it comes down, so do the arrows */
const CALL: Key[] = [
  { t: 0, p: POISED, hip: 18.2, f: [9, 0], b: [-9, 0] },
  { t: 20, p: { lean: -0.12, chest: -0.12, head: 0.2, armF: 2.95, elbF: 0.1, sword: -1.62, edge: 1, armB: 0.5, elbB: 0.9, twist: -0.3, eye: 1 }, hip: 20, hx: -1, f: [8, 0], b: [-8, 0], ease: easeInOut },
  { t: 38, p: { lean: -0.14, chest: -0.14, head: 0.22, armF: 3.0, elbF: 0.08, sword: -1.58, edge: 1, armB: 0.5, elbB: 0.9, twist: -0.3, eye: 1 }, hip: 20.2, hx: -1, f: [8, 0], b: [-8, 0] },
  { t: 48, p: { lean: 0.16, chest: 0.04, head: -0.06, armF: 1.5, elbF: 0.05, sword: 0.02, edge: 1, armB: -0.4, elbB: 1.0, twist: 0.4, eye: 1 }, hip: 18, hx: 2, f: [12, 0], b: [-9, 0], ease: easeOutCubic },
];
const RISE: Key[] = [
  { t: 0, p: { lean: 0.6, chest: 0.2, head: 0.1, armF: 0.8, elbF: 0.15, sword: 0.2, edge: 1, armB: 0.5, elbB: 0.2, twist: 0.1, eye: 3 }, hip: 11, f: [9, 0], b: [-9, 0] },
  { t: 26, p: { lean: 0.62, chest: 0.26, head: -0.1, armF: 0.95, elbF: 0.35, sword: 0.1, edge: 1, two: 1, twist: 0, eye: 1 }, hip: 11, f: [9, 0], b: [-9, 0], ease: easeInOut },
  { t: 54, p: POISED, hip: 18.2, f: [9, 0], b: [-9, 0], ease: easeInOut },
];

const COAT = '#3d1a22', COAT_DARK = '#260f16', CAPE = '#a3231d', CAPE_DARK = '#5f1312', CAPE_IN = '#7a1917', STEEL = '#8f929c', STEEL_DARK = '#4a4c57', STEEL_HI = '#e4e7ee', FACE = '#7a5238', FACE_DARK = '#573826', BEARD = '#8f8a86';

/**
 * Senapati, who commands the field: the last champion, and the only one with two lives. Sword to sword he is a gate
 * guardian's equal and fights as they do (watch the blade for what, the foot for when). What is his alone:
 *   - from his haunches, a cut all the way round at the ankles (jump);
 *   - in his second life he raises the sword over his head, and when it comes down his archers let go. While their
 *     arrows are in the air he keeps his distance, so move.
 */
export class Senapati extends Dvarapala implements Champion {
  private acting = false;
  private final = false;
  private lastCall = 0;
  private calls = 0;
  private sway = 0; private lagX = 0;
  constructor(x: number, y: number) {
    super(x, y);
    this.name = 'Senapati';
    this.killScale = 1.2;
    this.h = 56; this.y = this.py = y - 56;
    this.maxHp = this.hp = HP;
    this.isBoss = true;
    this.vitalityMult = 0.4; this.staggerKeepsVitality = true;
    this.postureMax = POSTURE; this.postureRegen = REGEN; this.postureDelay = 50;
    this.guardPostureMult = 0.7; this.answerPostureMult = 0.65;
    this.kbResist = 0.9;
    this.chakraDrop = 60; this.stalkable = false; this.markLift = 22;
    this.book = { ...this.book, mow: MOW };
    this.strings = [
      { blows: ['side', 'rise', 'cleave'], near: 2.6, far: 1 },
      { blows: ['side', 'rise'], near: 1.2, far: 0.4 },
      { blows: ['cleave'], near: 1, far: 0.8 },
      { blows: ['thrust'], near: 0.7, far: 3 },
      { blows: ['mow'], near: 1.5, far: 0.6 },
    ];
  }
  get marks() { return this.phase === 1 ? 2 : 1; }
  get beaten() { return this.dead; }
  get ready() { return this.state === 'stance'; }
  get lands() { return this.state === 'blow' && this.timeline(this.t - 1) === this.current.hit && this.timeline(this.t - 2) !== this.current.hit; }
  brokenLen() { return 160; }

  wait(frames: number) { this.cd = frames; }
  act(blows: string[]) { this.acting = true; this.follow = 999; this.string = blows; this.idx = 0; this.lead = this.joints.anF.x >= this.joints.anB.x; this.blow(); }
  protected blow() { super.blow(); if (this.acting) this.hold = 0; }
  threat(): Threat | null {
    if (this.state !== 'blow') return null;
    const b = this.current, still = b.hit - STEP;
    if (this.timeline() >= b.hit) return null;
    return { in: b.hit - this.timeline() + (this.t <= still ? this.hold : Math.max(0, this.hold - (this.t - still)) * +(this.timeline() === still)), answer: this.string[this.idx] === 'mow' ? 'jump' : 'deflect' };
  }

  receiveHit(hb: Hitbox, w: World): HitResult { return this.state === 'rise' ? 'immune' : super.receiveHit(hb, w); }
  die(w: World) {
    if (!this.final) { this.hp = 1; if (this.state !== 'broken') this.postureBreak(w); return; }
    super.die(w);
    w.time.slowmo(1.2, 0.3);
    input.rumble(420, 1, 1);
  }
  deathblow(w: World) {
    if (this.phase === 2) { this.final = true; super.deathblow(w); return; }
    this.phase = 2;
    this.hp = this.maxHp; this.posture = 0; this.postureRegen = REGEN * 1.1; this.perilousT = 999;
    this.strings = [
      { blows: ['side', 'rise', 'cleave'], near: 2, far: 1 },
      { blows: ['side', 'rise', 'side', 'cleave'], near: 2, far: 0.6 },
      { blows: ['rise', 'mow'], near: 1.4, far: 0.4 },
      { blows: ['thrust'], near: 0.7, far: 3 },
      { blows: ['mow'], near: 0.9, far: 0.5 },
    ];
    this.setState('rise'); this.vx = 0;
    w.fx.push(new TextPop(this.cx, this.y - 26, 'One mark remains', GOLD, 10, 1.4));
  }

  protected own(s: string): Pose | null { return s === 'call' ? drawing(CALL, this.t, this.lead) : s === 'rise' ? drawing(RISE, this.t, this.lead) : null; }

  think(w: World) {
    if (this.state === 'stance') {
      if (this.invuln) { this.facePlayer(w); this.vx = 0; return; }
      this.acting = false; this.follow = 130;
      if (!this.engaged && !w.battle) this.engaged = true;
      if (this.phase === 2 && this.cd > 40) this.cd = 40;
      if (this.phase === 2 && w.battle?.duel && !w.battle.volley && this.cd <= 0 && (this.calls === 0 || w.frame - this.lastCall > 660) && w.player.state !== 'dead') { this.calls++; this.lastCall = w.frame; this.facePlayer(w); this.setState('call'); return; }
    }
    if (this.state === 'call') {
      const d = this.distX(w);
      this.vx = this.t > 56 && d < 150 ? -this.facing * 60 : 0; // (out of the way of it himself)
      if (this.t < 40) this.facePlayer(w);
      if (this.t === 6) sfx.play('cloth', 1);
      if (this.t === 20) sfx.play('horn', 0.8);
      if (this.t === 44) { sfx.play('swishHeavy', 1); w.battle?.shower(); }
      if (this.t > 60 && !w.battle?.volley) { this.cd = 20; this.setState('stance'); }
      return;
    }
    if (this.state === 'rise') {
      this.vx = 0;
      if (this.t === 28) { sfx.play('roar', 0.7); w.camera.addTrauma(0.4); w.fx.push(new Ring(this.cx, this.cy, 8, 110, 0.5, '#c9382c', 4)); w.particles.embers(this.cx, this.feetY - 8, 18, '#ffb04a', 130); }
      if (this.t >= 60) { this.cd = 0; this.setState('stance'); }
      return;
    }
    super.think(w);
  }
  protected strike(w: World) {
    const mow = this.string[this.idx] === 'mow';
    if (mow && this.t === 1) this.announcePerilous('sweep', MOW.hit + this.hold);
    if (mow && this.t === MOW.hit) {
      const gx = this.cx + this.facing * 22, gy = this.feetY - 6;
      w.fx.push(new CustomFx(0.24, (c, k) => {
        c.save(); c.globalAlpha = 1 - k; c.strokeStyle = '#fbeed2'; c.lineCap = 'round'; c.lineWidth = 6 * (1 - k) + 0.8;
        c.beginPath(); c.ellipse(gx, gy, 74 + 10 * k, 12, 0, 0.1, Math.PI - 0.1); c.stroke(); c.restore();
      }, false));
      w.particles.dust(this.cx + this.facing * 40, this.feetY, 10, this.facing);
    }
    super.strike(w);
  }
  emit(w: World, ox: number, oy: number, bw: number, bh: number, o: Partial<Hitbox>) {
    super.emit(w, ox, oy, bw, bh, this.string[this.idx] === 'mow' ? { ...o, perilous: 'sweep', unblockable: true, parryable: false, kind: 'heavy', kby: -200 } : o);
  }

  // ───────────────────────────────────────────── what he wears
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    // the cape: from both shoulders to his calves, always a little behind what he does
    const j = this.joints, K = this.killScale;
    this.lagX = lerp(this.lagX, clamp(-this.vx * this.facing * 0.05, -8, 9), 0.09); this.sway += 0.05;
    ctx.save(); ctx.translate(fx, fy); ctx.scale(this.facing * K, K);
    const { chest, fUp, uUp } = j, a = P(chest, fUp, 3.0, uUp, 1.6), b = P(chest, fUp, -5.8, uUp, 0.6), low = Math.min(-3, Math.max(-9, j.hip.y + 11)), s = Math.sin(this.sway) * 1.2, L = -this.lagX;
    const back = Math.min(b.x, j.hip.x) - 7 - Math.max(0, -L) * 0.6 + Math.min(0, L), hem = [{ x: back - 3 + s, y: low }, { x: back + 2.6 + s * 0.6, y: low + 1.8 }, { x: back + 6.4, y: low - 0.4 }, { x: back + 11, y: low + 1.4 }, { x: j.hip.x + 2.4, y: low - 1.4 }];
    const cape = () => smoothClosed(ctx, [a, { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 1.2 }, b, { x: (b.x + back) / 2 - 2.6, y: lerp(b.y, low, 0.4) }, ...hem, { x: j.hip.x + 2, y: j.hip.y }], 0.7);
    if (c('#123456') === '#123456' || !this.dead) {
      ctx.strokeStyle = '#17110f'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.beginPath(); cape(); ctx.stroke();
      fillWith(ctx, c(CAPE_IN), cape);
      ctx.save(); ctx.beginPath(); cape(); ctx.clip();
      for (const [k, col, wd] of [[0.12, CAPE, 3.4], [0.36, CAPE_DARK, 1.8], [0.58, CAPE, 3], [0.82, CAPE_DARK, 2]] as const) line(ctx, [mid(b, a, k * 0.7), { x: lerp(back - 2, j.hip.x, k) - 1.6, y: lerp(b.y, low, 0.5) }, { x: lerp(back - 2, j.hip.x + 2, k), y: low + 3 }], c(col), wd);
      line(ctx, hem, c(GOLD_TRIM), 1.5);
      ctx.restore();
    }
    ctx.restore();
    super.drawBody(ctx, fx, fy, c);
  }
  protected mail(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
    const coat = [
      P(hip, fLow, -4.7, uLow, 0.6), P(hip, fLow, 0.2, uLow, 0.0), P(hip, fLow, 4.7, uLow, 0.8), P(spine, fLow, 4.9, uLow, -0.2), P(chest, fUp, 6.1, uUp, -2.4), P(chest, fUp, 5.0, uUp, 1.2),
      P(neck, fUp, 2.2, uUp, 0.5), P(neck, fUp, -2.6, uUp, 0.7), P(chest, fUp, -5.8, uUp, 0.8), P(chest, fUp, -5.6, uUp, -2.6), P(spine, fLow, -4.1, uLow, -0.2),
    ];
    if (!detail) { fillWith(g, tone(COAT), () => smoothClosed(g, coat, 1)); return; }
    fillWith(g, COAT, () => smoothClosed(g, coat, 1));
    for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) { const q = P(mid(spine, chest, r / 3), fUp, -4.4 + i * 2.8 + (r % 2) * 0.9, uUp, -0.6); fillWith(g, GOLD_DARK, () => circle(g, q.x, q.y, 0.38)); }
    // the mirrors: a steel plate on his chest and one at his side, edged in gold
    for (const [f0, f1, u0, u1] of [[0.6, 5.6, -5.2, 0.4], [-4.4, -0.6, -5.0, -0.4]]) {
      const box = (e: number) => [P(chest, fUp, f0 - e, uUp, u1 + e), P(chest, fUp, f1 + e, uUp, u1 + e), P(chest, fUp, f1 + e, uUp, u0 - e), P(chest, fUp, f0 - e, uUp, u0 - e)];
      const quad = (col: string, e: number) => fillWith(g, col, () => { const [p0, ...rest] = box(e); g.moveTo(p0.x, p0.y); for (const q of rest) g.lineTo(q.x, q.y); g.closePath(); });
      quad(GOLD_DARK, 0.55); quad(GOLD_TRIM, 0.2); quad(STEEL, -0.35);
      const [p, q, r2] = box(-0.9); line(g, [p, q], STEEL_HI, 0.6); line(g, [q, r2], STEEL_DARK, 0.5);
      const o = mid(p, r2, 0.5); fillWith(g, STEEL_DARK, () => circle(g, o.x, o.y, 1.0)); fillWith(g, GOLD_TRIM, () => circle(g, o.x, o.y, 0.6));
    }
    // sash and belt again, over the coat
    line(g, [P(hip, fLow, -4.6, uLow, 2.4), P(hip, fLow, 0, uLow, 2.0), P(hip, fLow, 4.7, uLow, 2.3)], CAPE, 2.8); line(g, [P(hip, fLow, -4.6, uLow, 1.1), P(hip, fLow, 4.7, uLow, 1.0)], GOLD_TRIM, 0.9);
    void COAT_DARK;
  }
  protected pauldron(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const d = norm(vsub(j.elF, j.shF)), n = { x: -d.y, y: d.x }, at = (l: number, w: number): Vec => vadd(vadd(j.shF, vmul(d, l)), vmul(n, w));
    const plate = (e: number) => smoothClosed(g, [at(-3.4 - e, 0), at(-2.2, 3.4 + e), at(2.0, 3.6 + e), at(4.6 + e, 0.3), at(2.0, -3.6 - e), at(-2.2, -3.4 - e)], 0.8);
    if (!detail) { fillWith(g, tone(COAT), () => capsule(g, j.shF, mid(j.shF, j.elF, 0.7), 3.6, 3.0)); fillWith(g, tone(STEEL), () => plate(0)); return; }
    fillWith(g, GOLD_DARK, () => plate(0.2)); fillWith(g, STEEL, () => plate(-0.45));
    line(g, [at(-2.4, 1.6), at(0, 2.6), at(2.4, 2.2)], STEEL_HI, 0.7); line(g, [at(-3, 0), at(3.8, 0.2)], STEEL_DARK, 0.6);
    const q = at(0.4, 0); fillWith(g, GOLD_TRIM, () => circle(g, q.x, q.y, 0.95));
  }
  /** A steel helm drawn to a spike, mail hanging to his shoulders, two dark feathers; a hard face with a grey beard. */
  protected head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    if (!detail) fillWith(g, tone(FACE_DARK), () => capsule(g, vadd(j.neck, vmul(j.uUp, -1.4)), vadd(j.head, vmul(j.uUp, -0.8)), 3.0, 2.5));
    g.save(); g.translate(j.head.x, j.head.y); g.rotate(j.headRot); g.translate(0, -1.4);
    if (!detail) {
      for (const [x, k] of [[-0.4, 0], [1.5, 0.5]]) fillWith(g, tone('#20302f'), () => smoothClosed(g, [{ x, y: -7.2 }, { x: x - 1.6 - k, y: -11.6 }, { x: x - 5.4 - k + Math.sin(this.sway + k) * 0.5, y: -14.6 + k * 2 }, { x: x - 3.0 - k, y: -10.8 }, { x: x - 0.8, y: -7.0 }], 0.9)); // the feathers
      fillWith(g, tone(STEEL_DARK), () => smoothClosed(g, [{ x: 0.6, y: -2.2 }, { x: -4.6, y: -2.8 }, { x: -5.4, y: 2.2 }, { x: -6.2, y: 6.6 }, { x: -2.4, y: 7.0 }, { x: 0.2, y: 5.4 }, { x: 0.4, y: 1.4 }], 0.7)); // the mail
      fillWith(g, tone(FACE), () => smoothClosed(g, [{ x: 2.0, y: -3.4 }, { x: 3.5, y: -1.8 }, { x: 3.4, y: -0.6 }, { x: 4.8, y: 1.0 }, { x: 3.7, y: 1.6 }, { x: 3.5, y: 3.2 }, { x: 1.4, y: 4.0 }, { x: -0.8, y: 2.8 }, { x: -1.8, y: 0.4 }, { x: -1.4, y: -2.8 }], 0.8));
      fillWith(g, tone(BEARD), () => smoothClosed(g, [{ x: 3.9, y: 2.1 }, { x: 4.4, y: 4.0 }, { x: 3.2, y: 6.6 }, { x: 0.8, y: 5.4 }, { x: -1.2, y: 2.6 }, { x: -0.9, y: 0.6 }, { x: 0.6, y: 2.4 }], 0.8));
      fillWith(g, tone(STEEL), () => smoothClosed(g, [{ x: 4.0, y: -2.2 }, { x: 4.1, y: -4.0 }, { x: 2.8, y: -6.6 }, { x: 0.7, y: -8.6 }, { x: 0.0, y: -12.4 }, { x: -0.7, y: -8.6 }, { x: -3.2, y: -6.8 }, { x: -4.9, y: -3.8 }, { x: -4.7, y: -1.8 }, { x: -0.6, y: -2.4 }], 0.55));
      g.restore(); return;
    }
    g.lineCap = 'round';
    for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) { const x = -5.0 - r * 0.12 + i * 1.35 + (r % 2) * 0.6, y = -0.6 + r * 1.9; g.strokeStyle = STEEL; g.lineWidth = 0.4; g.beginPath(); g.arc(x, y, 0.6, 0.2, 2.9); g.stroke(); }
    line(g, [{ x: 4.1, y: -2.5 }, { x: -0.4, y: -3.0 }, { x: -4.7, y: -2.2 }], GOLD_DARK, 1.6); line(g, [{ x: 4.1, y: -2.6 }, { x: -0.4, y: -3.1 }, { x: -4.7, y: -2.3 }], GOLD_TRIM, 0.9);
    line(g, [{ x: 3.0, y: -4.2 }, { x: 1.7, y: -6.6 }, { x: 0.5, y: -8.4 }], STEEL_HI, 0.7); line(g, [{ x: -0.6, y: -8.4 }, { x: -2.0, y: -6.2 }, { x: -2.6, y: -3.6 }], STEEL_DARK, 0.6);
    line(g, [{ x: 3.8, y: -2.6 }, { x: 4.5, y: -0.6 }, { x: 4.8, y: 0.8 }], STEEL, 0.9);                                                                        // the nose guard
    line(g, [{ x: 1.0, y: -1.5 }, { x: 2.5, y: -1.4 }, { x: 3.4, y: -0.9 }], '#3c332f', 0.8);
    if (this.state === 'broken' || this.seized > 0 || this.dead) line(g, [{ x: 1.9, y: -0.3 }, { x: 3.1, y: -0.1 }], '#1b1210', 0.55);
    else { fillWith(g, '#efe4cf', () => ellipse(g, 2.6, -0.3, 0.85, 0.48, 0.1)); fillWith(g, '#1b1210', () => circle(g, 2.9, -0.28, 0.4)); }
    line(g, [{ x: 1.9, y: -1.9 }, { x: 1.4, y: 0.2 }, { x: 1.9, y: 1.6 }], '#a9705a', 0.4);                                                                     // an old cut
    line(g, [{ x: 4.6, y: 1.9 }, { x: 2.9, y: 2.0 }, { x: 1.2, y: 1.5 }], '#c2bcb6', 0.9);
    for (const [x, y] of [[3.0, 5.2], [1.8, 5.0], [0.6, 4.2]]) line(g, [{ x: x - 0.2, y: y - 1.8 }, { x: x + 0.1, y }], '#b9b3ad', 0.4);
    g.restore();
    void rand;
  }
}
