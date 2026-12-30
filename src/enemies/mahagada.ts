import { Vec, clamp, easeInOut, easeOutCubic, lerp, vadd, vmul, vsub } from '../core/math';
import { sfx } from '../core/audio';
import type { Hitbox } from '../combat/hitbox';
import { CustomFx } from '../render/fx';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import type { Joints, Pose } from '../character/skeleton';
import { GOLD_DARK, GOLD_TRIM, P, fillWith, line, norm } from '../character/warrior';
import type { Champion, Threat } from './champion';
import { Gadadhar } from './gadadhar';
import { Blow, STEP } from './keyed';
import type { World } from '../world';

/** he is in the air this long, and comes down on the frame his leap `hit`s */
const FLIGHT = 34, LAND = 68, REACH = 158;
const OVER: Partial<Pose> = { lean: -0.2, chest: -0.2, head: 0.1, armF: 2.95, elbF: 0.62, sword: -2.2, edge: 1, two: 1, twist: -0.3, eye: 1 };
const LEAP: Blow = {
  hit: LAND, next: 999, end: 128, dmg: 24, heavy: true, box: { ox: 0, oy: -20, w: 40, h: 20 },
  keys: [
    { t: 0, p: { lean: 0.02, chest: 0.02, head: 0.02, armF: 0.5, elbF: 2.02, sword: -2.78, edge: -1, armB: 0.2, elbB: 0.45, twist: -0.45, eye: 1 }, hip: 18.6, f: [8, 0], b: [-9, 0] },
    // down on his haunches, the mace dragged round behind: there is nothing else he does this low
    { t: 20, p: { lean: 0.62, chest: 0.24, head: -0.4, armF: -0.9, elbF: 0.3, sword: 2.75, edge: -1, armB: 0.9, elbB: 0.6, twist: -1, eye: 1 }, hip: 10.8, hx: -1, f: [9, 0], b: [-10, 0], ease: easeInOut },
    { t: 31, p: { lean: 0.7, chest: 0.26, head: -0.44, armF: -1.0, elbF: 0.3, sword: 2.7, edge: -1, armB: 1.0, elbB: 0.6, twist: -1.05, eye: 1 }, hip: 10.2, hx: -1.4, f: [9, 0], b: [-10, 0] },
    { t: 38, p: { ...OVER, armF: 2.0, elbF: 0.7, sword: -1.5 }, hip: 20.5, hx: 0, f: [5, 1], b: [-8, 3], ease: easeOutCubic },
    { t: 50, p: OVER, hip: 18, hx: 0, f: [8, 11], b: [-7, 9], ease: easeInOut },
    { t: 62, p: { ...OVER, lean: 0.02, chest: 0, armF: 2.8 }, hip: 18, hx: 1, f: [12, 4], b: [-8, 6], ease: easeInOut },
    { t: LAND, p: { lean: 0.7, chest: 0.26, head: -0.36, armF: 1.1, elbF: 0.06, sword: 0.1, edge: 1, two: 1, twist: 0.35, eye: 1 }, hip: 13, hx: 4, f: [15, 0], b: [-9, 0] },
    { t: LAND + 5, p: { lean: 0.86, chest: 0.32, head: -0.42, armF: 0.62, elbF: 0.06, sword: 0.18, edge: 1, two: 1, twist: 0.4, eye: 1 }, hip: 10.6, hx: 4.4, f: [15, 0], b: [-9, 0], ease: easeOutCubic },
    { t: LAND + 34, p: { lean: 0.8, chest: 0.3, head: -0.26, armF: 0.6, elbF: 0.12, sword: 0.18, edge: 1, two: 1, twist: 0.3, eye: 1 }, hip: 11.4, hx: 4, f: [15, 0], b: [-9, 0], ease: easeInOut },
    { t: LAND + 46, p: { lean: 0.3, chest: 0.12, head: -0.1, armF: 0.3, elbF: 0.5, sword: 0.5, edge: 1, two: 1, twist: -0.1, eye: 1 }, hip: 15, hx: 1, f: [13, 0], b: [-8, 0], ease: easeInOut },
    { t: 128, p: { lean: 0.02, chest: 0.02, head: 0.02, armF: 0.5, elbF: 2.02, sword: -2.78, edge: -1, armB: 0.2, elbB: 0.45, twist: -0.45, eye: 1 }, hip: 18.6, hx: 1.5, f: [11, 0], b: [-7, 0], ease: easeInOut },
  ],
};

const TIGER = '#d08a33', TIGER_DARK = '#8f571f', STRIPE = '#24140d', PALE = '#efdcb2';
const PLATE = '#5a5762', PLATE_DARK = '#33313a', PLATE_HI = '#c4c1ca';

/**
 * Maha Gadadhar, the first champion of the battlefield: a mace-bearer larger than any other, in the whole skin of a
 * tiger, its head drawn up over his own like a hood, and an iron plate strapped across his chest.
 *
 * He fights as they all do (the slowest blows and the hardest), and he has one thing of his own. When you keep away
 * he goes down on his haunches with the mace behind him, and jumps: where he comes down the ground is thrown up in
 * a wave to both sides, and the one answer to it is to be in the air. After it the mace is in the earth, and he is yours.
 * A deflect no longer throws him back unless it is the last blow of what he began.
 */
export class MahaGadadhar extends Gadadhar implements Champion {
  private acting = false;
  private down = -1;
  private final = false;
  mount = 'stamp' as const;
  roams = true;
  constructor(x: number, y: number) {
    super(x, y);
    this.name = 'Maha Gadadhar';
    this.killScale = 1.44;
    this.w = 34; this.h = 68; this.x = this.px = x - 17; this.y = this.py = y - 68;
    this.maxHp = this.hp = 400;
    this.isBoss = true; this.lives = 1;
    this.swordHits = 0; this.vitalityMult = 0.36; this.staggerKeepsVitality = true;
    this.kbResist = 0.95;
    this.postureMax = 380; this.postureRegen = 14; this.postureDelay = 50;
    this.answerPostureMult = 0.6;
    this.deflectStagger = 0;
    this.chakraDrop = 50; this.stalkable = false;
    this.markLift = 26;
    this.cloths = ['#3b1420', '#260c15'];
    this.book = { ...this.book, leap: LEAP };
    this.strings = [
      { blows: ['smash'], near: 1.2, far: 0.8 },
      { blows: ['swing'], near: 1.2, far: 0.5 },
      { blows: ['heave', 'smash'], near: 1.2, far: 0.4 },
      { blows: ['swing', 'smash'], near: 0.9, far: 0.4 },
      { blows: ['leap'], near: 0.45, far: 2.6 },
    ];
    const swing = this.book.swing; this.book.swing = { ...swing, next: 92 }; // (he can follow it with another)
  }
  get marks() { return 1; }
  get beaten() { return this.dead; }
  get ready() { return this.state === 'stance'; }
  get lands() { return this.state === 'blow' && this.timeline(this.t - 1) === this.current.hit && this.timeline(this.t - 2) !== this.current.hit; }
  brokenLen() { return 170; }

  die(w: World) { if (!this.final) { this.hp = 1; if (this.state !== 'broken') this.postureBreak(w); return; } super.die(w); }
  deathblow(w: World) { this.final = true; super.deathblow(w); }

  wait(frames: number) { this.cd = frames; }
  act(blows: string[]) { this.acting = true; this.string = blows; this.idx = 0; this.lead = this.joints.anF.x >= this.joints.anB.x; this.blow(); }
  protected blow() { super.blow(); if (this.acting || this.string[this.idx] === 'leap') this.hold = 0; this.down = -1; }
  threat(): Threat | null {
    if (this.state !== 'blow') return null;
    const b = this.current, still = b.hit - STEP, t = this.t;
    if (this.timeline() >= b.hit + (this.string[this.idx] === 'leap' ? 12 : 0)) return null;
    return { in: Math.max(0, b.hit - this.timeline() + (t <= still ? this.hold : 0)), answer: this.string[this.idx] === 'leap' ? 'jump' : 'deflect' };
  }

  onParried(w: World, hb?: Hitbox) {
    const last = this.idx >= this.string.length - 1;
    super.onParried(w, hb);
    if (last && this.state === 'blow') this.stagger(50);
  }

  think(w: World) {
    if (this.state === 'stance') {
      if (this.invuln) { this.facePlayer(w); this.vx = 0; return; } // (an entrance: he does what he is told)
      this.acting = false;
      if (!this.engaged && !w.battle) this.engaged = true;
      // from across the ring he does not walk: he jumps
      const d = this.distX(w);
      if (this.cd <= 0 && d >= 112 && d < 330 && this.grounded && w.player.state !== 'dead' && !w.projectiles.some((q) => q.owner === this)) { this.begin(w, ['leap']); return; }
      if (d > 112 && this.cd > 26 && this.cd < 50) this.cd = 26;
    }
    this.aloft = this.state === 'blow' && this.string[this.idx] === 'leap' && this.down < 0 && this.t >= LAND - FLIGHT;
    super.think(w);
  }

  protected strike(w: World) {
    if (this.string[this.idx] !== 'leap') { super.strike(w); return; }
    const t = this.t, up = LAND - FLIGHT;
    this.vx = 0;
    if (t === 1) { this.announcePerilous('sweep', LAND); sfx.play('cloth', 1); }
    if (t < up) { this.facePlayer(w); if (t % 6 === 0 && t > 10) w.particles.dust(this.cx - this.facing * 44, this.feetY, 2, this.facing); return; }
    if (t === up) {
      const T = FLIGHT / 60, to = w.player.cx - this.facing * 30;
      this.leapV = clamp((to - this.cx) / T, -470, 470);
      this.vy = (-1750 * T) / 2; this.y -= 1; this.grounded = false;
      sfx.play('swishHeavy', 1.3); sfx.play('land', 1);
      w.particles.dust(this.cx, this.feetY, 14, -this.facing);
    }
    if (this.down < 0) {
      this.vx = this.leapV; this.vy = 1750 * ((t - up) / 60 - FLIGHT / 120); // (nothing that hits him up there brings him down sooner)
      if (t > up + 4 && this.grounded) { this.down = 0; this.t = LAND; this.vx = 0; this.crash(w); }
      else if (t >= LAND) this.t = LAND - 1; // (a lower floor: he is not down yet)
    }
    if (this.down >= 0 && this.down < 13) {
      const r = 12 + (REACH - 12) * (this.down / 12), o = { damage: LEAP.dmg, perilous: 'sweep' as const, unblockable: true, parryable: false, kind: 'heavy' as const, kby: -250, hitstop: 8, shake: 0.4 };
      this.emit(w, r - 34, -20, 44, 20, { ...o, kbx: this.facing * 240 }); this.emit(w, -r - 10, -20, 44, 20, { ...o, kbx: -this.facing * 240 });
      this.down++;
    }
    if (t === LAND + 40) this.perilousT = 999; // (until then he is still down there with it: he can be landed on)
    if (t >= LEAP.end) { this.cd = 46; this.setState('stance'); }
  }
  private leapV = 0;

  /** He comes down, and the ground runs away from him on both sides. */
  private crash(w: World) {
    this.quake(w);
    sfx.play('fireBoom', 0.5);
    w.camera.addTrauma(0.35);
    const x = this.cx, y = this.feetY;
    for (const d of [-1, 1]) w.fx.push(new CustomFx(0.36, (c, k) => {
      const u = Math.min(1, k * 1.65), r = 12 + (REACH - 12) * u, h = 27 * (1 - 0.35 * u) * Math.min(1, (1 - k) * 2.6);
      if (h < 1) return;
      c.save(); c.translate(x + d * r, y + 1); c.scale(d, 1);
      for (const [col, m] of [['#1c140f', 1.14], ['#8d6b47', 0.94], ['#e6cf9f', 0.52]] as const) { // earth standing up like surf
        c.fillStyle = col; c.beginPath(); c.moveTo(-52 * m, 0);
        c.quadraticCurveTo(-22 * m, -h * 0.45 * m, -2, -h * m); c.quadraticCurveTo(9 * m, -h * 1.12 * m, 13 * m, -h * 0.62 * m); c.quadraticCurveTo(5 * m, -h * 0.6 * m, 9 * m, 0);
        c.closePath(); c.fill();
      }
      c.restore();
    }));
    for (let i = 1; i <= 5; i++) for (const d of [-1, 1]) w.particles.stones(x + d * i * 28, y - 2, 4, '#5b4a35');
  }

  // ───────────────────────────────────────────── what he wears
  protected head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    super.head(g, j, tone, detail);
    g.save();
    g.translate(j.head.x + 0.5, j.head.y); g.rotate(j.headRot); g.translate(0, -0.7);
    if (!detail) {
      // its scalp over his, the cheeks down past his ears, the skin of the neck lying on his shoulders
      fillWith(g, tone(TIGER), () => smoothClosed(g, [
        { x: 5.4, y: -3.0 }, { x: 5.9, y: -4.8 }, { x: 4.4, y: -6.4 }, { x: 1.2, y: -7.9 }, { x: -2.6, y: -7.5 }, { x: -5.2, y: -4.6 }, { x: -6.2, y: 0.2 }, { x: -7.8, y: 5.2 },
        { x: -5.6, y: 8.0 }, { x: -2.6, y: 6.4 }, { x: -2.2, y: 2.2 }, { x: -1.4, y: -1.2 }, { x: 1.4, y: -2.9 },
      ], 0.85));
      fillWith(g, tone(TIGER_DARK), () => { circle(g, -2.0, -7.5, 1.9); circle(g, 1.5, -7.9, 1.6); });       // round ears
      fillWith(g, tone(PALE), () => smoothClosed(g, [{ x: 3.4, y: -2.6 }, { x: 5.9, y: -2.9 }, { x: 6.9, y: -4.0 }, { x: 6.3, y: -5.2 }, { x: 4.2, y: -4.7 }], 0.8)); // the muzzle, over his brow
      fillWith(g, tone('#f6efdc'), () => { for (const [x, y] of [[5.9, -3.0], [3.7, -2.5]]) { g.moveTo(x - 0.75, y - 0.3); g.lineTo(x + 0.1, y + 2.5); g.lineTo(x + 0.7, y - 0.3); g.closePath(); } }); // fangs
    } else {
      g.lineCap = 'round';
      fillWith(g, '#3a1712', () => { circle(g, -1.9, -7.4, 0.95); circle(g, 1.5, -7.8, 0.8); });
      for (const q of [[[3.2, -6.4], [2.3, -5.0]], [[0.6, -7.4], [0.2, -5.4]], [[-1.9, -6.9], [-1.8, -4.8]], [[-4.4, -5.2], [-3.0, -3.4]], [[-5.6, -1.8], [-3.6, -1.0]], [[-6.4, 1.8], [-3.7, 1.8]], [[-6.9, 4.8], [-4.2, 4.0]]])
        line(g, q.map(([x, y]) => ({ x, y })), STRIPE, 0.85);
      line(g, [{ x: 3.4, y: -5.3 }, { x: 4.8, y: -5.5 }], STRIPE, 0.7);                                          // an eye, shut for good
      fillWith(g, '#2a120f', () => ellipse(g, 6.7, -4.5, 0.65, 0.55, 0.3));
      line(g, [{ x: 4.2, y: -2.7 }, { x: 5.6, y: -2.9 }, { x: 6.7, y: -3.6 }], '#4a2a18', 0.4);
    }
    g.restore();
  }
  protected mail(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const { chest, spine, fUp, uUp, fLow, uLow } = j, o = P(chest, fUp, 2.2, uUp, -3.4), a = Math.atan2(fUp.y, fUp.x);
    if (!detail) { fillWith(g, tone(PLATE), () => ellipse(g, o.x, o.y, 4.9, 5.2, a)); return; }
    // the plate: a round of iron, ridged, on crossed straps
    line(g, [P(chest, fUp, -4.8, uUp, 1.2), o, P(spine, fLow, -4.0, uLow, 0.6)], '#2b1a12', 1.7);
    fillWith(g, PLATE_DARK, () => ellipse(g, o.x, o.y, 5.0, 5.3, a)); fillWith(g, PLATE, () => ellipse(g, o.x - 0.2, o.y - 0.3, 4.3, 4.6, a));
    g.strokeStyle = PLATE_DARK; g.lineWidth = 0.6; g.beginPath(); ellipse(g, o.x - 0.2, o.y - 0.3, 2.9, 3.1, a); g.stroke();
    g.strokeStyle = PLATE_HI; g.lineWidth = 0.8; g.beginPath(); g.ellipse(o.x - 0.2, o.y - 0.3, 3.9, 4.2, a, -2.6, -1.1); g.stroke();
    for (let i = 0; i < 6; i++) { const q = (i / 6) * Math.PI * 2 + 0.4; fillWith(g, PLATE_HI, () => circle(g, o.x - 0.2 + Math.cos(q) * 3.6, o.y - 0.3 + Math.sin(q) * 3.85, 0.42)); }
    fillWith(g, PLATE_DARK, () => circle(g, o.x - 0.2, o.y - 0.3, 1.15)); fillWith(g, PLATE_HI, () => circle(g, o.x - 0.5, o.y - 0.7, 0.45));
  }
  protected pauldron(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    // three lames of iron from the shoulder down the arm, each under the one above
    const d = norm(vsub(j.elF, j.shF)), n = { x: -d.y, y: d.x }, at = (l: number, w: number): Vec => vadd(vadd(j.shF, vmul(d, l)), vmul(n, w));
    for (const [l, r] of [[4.2, 4.2], [1.8, 4.9], [-0.8, 5.1]]) {
      const lame = () => smoothClosed(g, [at(l - 3.0, -r * 0.62), at(l - 3.6, 0), at(l - 3.0, r * 0.62), at(l + 0.8, r), at(l + 2.0, 0), at(l + 0.8, -r)], 0.75);
      if (!detail) fillWith(g, tone(PLATE), lame);
      else {
        fillWith(g, PLATE_DARK, () => smoothClosed(g, [at(l - 3.0, -r * 0.62), at(l - 3.6, 0), at(l - 3.0, r * 0.62), at(l + 1.1, r * 1.02), at(l + 2.5, 0), at(l + 1.1, -r * 1.02)], 0.75));
        fillWith(g, PLATE, lame);
        line(g, [at(l + 0.5, r * 0.84), at(l + 1.5, 0), at(l + 0.5, -r * 0.84)], PLATE_HI, 0.6);
      }
    }
    if (detail) { const q = at(-1.4, 0); fillWith(g, GOLD_DARK, () => circle(g, q.x, q.y, 1.25)); fillWith(g, GOLD_TRIM, () => circle(g, q.x - 0.2, q.y - 0.25, 0.7)); }
    void capsule; void lerp;
  }
}
