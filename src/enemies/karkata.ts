import { TAU, Vec, clamp, easeInOut, easeOutCubic, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import type { Hitbox } from '../combat/hitbox';
import { CustomFx } from '../render/fx';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { hash2 } from '../core/rng';
import { fillWith, line } from '../character/warrior';
import { Stage, p3 } from '../render/body3';
import { form } from '../render/solid';
import { Froth } from './froth';
import type { World } from '../world';
import type { Threat } from './champion';
import type { Col, HitResult } from './enemy';
import { Beast, BeastBlow, C, Tone } from './beast';

/** the near claw's wrist from its shoulder, its angle, how far it is open; the far one the same; how far the body has sunk */
interface Rig { dy: number; tilt: number; cx: number; cy: number; ca: number; co: number; fx: number; fy: number; fa: number; fo: number; eye: number; lf: number; roll: number; /** the other claw reaches across: 0 it keeps to its own side, 1 = it has come right over */ ov: number; /** stood up on the tips of its feet */ hi: number }
const STAND: Rig = { dy: 0, tilt: 0, cx: 25, cy: 4, ca: -0.35, co: 0.25, fx: 25, fy: 4, fa: -0.35, fo: 0.25, eye: 1, lf: 0, roll: 0, ov: 0, hi: 0 };
const BOOK: Record<string, BeastBlow<Rig>> = {
  // up over its own head, wide open; and down
  smash: {
    hit: 54, next: 999, end: 122, dmg: 21, reach: 84, box: { ox: 24, oy: -66, w: 100, h: 66 },
    keys: [
      { t: 0, r: {} }, { t: 20, r: { cx: 0, cy: -50, ca: -2.0, co: 0.8, tilt: -0.12, dy: 3, eye: 0.7 }, ease: easeInOut }, { t: 34, r: { cx: -5, cy: -53, ca: -2.15, co: 0.9, tilt: -0.14, dy: 4, eye: 0.7 } },
      { t: 44, r: { cx: 2, cy: -54, ca: -1.9, co: 0.9, tilt: -0.1, dy: 0, lf: 16, eye: 0.7 }, ease: easeInOut }, { t: 49, r: { cx: 18, cy: -46, ca: -1.3, co: 0.7, tilt: 0.02, dy: 1, eye: 0.8 }, ease: easeInOut },
      { t: 54, r: { cx: 46, cy: 14, ca: 0.42, co: 0, tilt: 0.14, dy: 6, eye: 0.6 } }, { t: 60, r: { cx: 46, cy: 20, ca: 0.5, co: 0, tilt: 0.16, dy: 8, eye: 0.6 }, ease: easeOutCubic }, { t: 96, r: { cx: 46, cy: 21, ca: 0.5, co: 0.02, tilt: 0.15, dy: 8, eye: 0.8 } }, { t: 104, r: { cx: 40, cy: 8, ca: 0.2, co: 0.3, tilt: 0.02, dy: 1 }, ease: (k) => k * k }, { t: 122, r: {}, ease: easeInOut },
    ],
  },
  // the other claw, straight out: short, and quick
  snip: {
    hit: 40, next: 50, end: 72, dmg: 14, reach: 80, box: { ox: 16, oy: -62, w: 96, h: 54 },
    keys: [
      { t: 0, r: {} }, { t: 14, r: { ov: 0.1, fx: 8, fy: -16, fa: -0.6, fo: 0.9, tilt: -0.05, cx: -10, cy: 16, ca: 0.3, co: 0, eye: 1.15 }, ease: easeInOut }, { t: 20, r: { ov: 0.12, fx: 6, fy: -18, fa: -0.65, fo: 1, tilt: -0.07, cx: -16, cy: 16, ca: 0.34, co: 0, eye: 1.15 } },
      { t: 30, r: { ov: 0.3, fx: 8, fy: -20, fa: -0.5, fo: 1, tilt: -0.04, lf: 14, cx: -18, cy: 16, ca: 0.34, co: 0 }, ease: easeInOut }, { t: 35, r: { ov: 0.8, fx: 28, fy: -14, fa: -0.15, fo: 0.95, tilt: 0.04, cx: -20, cy: 16, ca: 0.34, co: 0 }, ease: easeInOut },
      { t: 40, r: { ov: 1, fx: 66, fy: 2, fa: 0.12, fo: 0, tilt: 0.1, dy: 3, cx: -22, cy: 16, ca: 0.34, co: 0 } }, { t: 50, r: { ov: 1, fx: 62, fy: 3, fa: 0.12, fo: 0, tilt: 0.09, dy: 3, cx: -20, cy: 16, ca: 0.34, co: 0 } }, { t: 72, r: {}, ease: easeInOut },
    ],
  },
  // laid back along the sand behind it, and round (perilous)
  rake: {
    hit: 56, next: 999, end: 106, dmg: 18, peril: 'sweep', reach: 86, box: { ox: -20, oy: -22, w: 150, h: 22 }, frames: 6,
    keys: [
      { t: 0, r: {} }, { t: 22, r: { cx: -40, cy: 26, ca: 2.85, co: 0.2, tilt: 0.12, dy: 9, eye: 0.35, fx: 30, fy: -10 }, ease: easeInOut }, { t: 36, r: { cx: -46, cy: 26, ca: 2.95, co: 0.2, tilt: 0.14, dy: 10, eye: 0.3, fx: 30, fy: -10 } },
      { t: 46, r: { cx: -36, cy: 26, ca: 2.8, co: 0.3, tilt: 0.1, dy: 8, lf: 15, eye: 0.3, fx: 30, fy: -12 }, ease: easeInOut }, { t: 51, r: { cx: 6, cy: 27, ca: 1.5, co: 0.4, tilt: 0.06, dy: 9, eye: 0.35 }, ease: easeInOut },
      { t: 56, r: { cx: 62, cy: 26, ca: 0.05, co: 0.5, tilt: 0.05, dy: 9, eye: 0.4 } }, { t: 66, r: { cx: 56, cy: 18, ca: -0.6, co: 0.3, tilt: -0.02, dy: 6 }, ease: easeOutCubic }, { t: 106, r: {}, ease: easeInOut },
    ],
  },
};
const STAMPS = 52;
Object.assign(BOOK, {
  // both of them flung wide, as wide as it is; and shut on whatever is between
  clap: {
    hit: 58, next: 999, end: 112, dmg: 23, reach: 78, box: { ox: 6, oy: -70, w: 108, h: 62 }, crush: 2,
    keys: [
      { t: 0, r: {} }, { t: 24, r: { cx: 46, cy: -30, ca: -1.15, co: 1, fx: 44, fy: -28, fa: -1.1, fo: 1, tilt: -0.08, dy: -4, eye: 1.2 }, ease: easeInOut }, { t: 38, r: { cx: 50, cy: -34, ca: -1.25, co: 1, fx: 48, fy: -32, fa: -1.2, fo: 1, tilt: -0.1, dy: -5, eye: 1.25 } },
      { t: 48, r: { cx: 50, cy: -30, ca: -1.0, co: 1, fx: 40, fy: -28, fa: -0.9, fo: 1, ov: 0.2, tilt: -0.06, dy: -2, lf: 15 }, ease: easeInOut }, { t: 53, r: { cx: 48, cy: -14, ca: -0.5, co: 1, fx: 30, fy: -22, fa: -0.5, fo: 1, ov: 0.7, tilt: 0.02 }, ease: easeInOut },
      { t: 58, r: { cx: 34, cy: 4, ca: 0.05, co: 0, fx: 46, fy: -12, fa: 0.1, fo: 0, ov: 1, tilt: 0.12, dy: 5, eye: 0.7 } }, { t: 76, r: { cx: 32, cy: 8, ca: 0.1, co: 0.05, fx: 44, fy: -8, fa: 0.14, fo: 0.05, ov: 1, tilt: 0.11, dy: 6, eye: 0.8 } }, { t: 112, r: {}, ease: easeInOut },
    ],
  },
  // the great claw shut and drawn back level at its side, the point at you; and out, all the length of its arm (perilous)
  lance: {
    hit: 54, next: 999, end: 108, dmg: 20, peril: 'thrust', reach: 96, box: { ox: 20, oy: -50, w: 116, h: 28 }, frames: 5, kbx: 260, kby: -120,
    pinned: { cx: 60, cy: 27, ca: 0.3, co: 0, fx: 6, fy: -14, fa: -0.6, fo: 0.8, tilt: 0.17, dy: 10, eye: 1.3 },
    keys: [
      { t: 0, r: {} }, { t: 22, r: { cx: -26, cy: 2, ca: 0.02, co: 0, fx: 34, fy: -18, fa: -0.9, fo: 0.9, tilt: 0.03, dy: 5, eye: 0.5 }, ease: easeInOut }, { t: 34, r: { cx: -32, cy: 2, ca: 0.02, co: 0, fx: 36, fy: -20, fa: -0.95, fo: 1, tilt: 0.03, dy: 6, eye: 0.45 } },
      { t: 44, r: { cx: -30, cy: 1, ca: 0.02, co: 0, fx: 34, fy: -18, fa: -0.9, fo: 0.9, tilt: 0.01, dy: 4, lf: 15, eye: 0.45 }, ease: easeInOut }, { t: 49, r: { cx: -10, cy: 2, ca: 0.02, co: 0, fx: 20, fy: -14, fa: -0.7, fo: 0.7, tilt: 0.04, dy: 4, eye: 0.5 }, ease: easeInOut },
      { t: 54, r: { cx: 74, cy: 3, ca: 0.03, co: 0, fx: 4, fy: -12, fa: -0.6, fo: 0.6, tilt: 0.09, dy: 5, eye: 0.6 } }, { t: 68, r: { cx: 70, cy: 6, ca: 0.05, co: 0, fx: 6, fy: -12, fa: -0.6, fo: 0.6, tilt: 0.1, dy: 6, eye: 0.7 } }, { t: 108, r: {}, ease: easeInOut },
    ],
  },
  // up on the points of its feet, all of it; and it sits down (perilous: be out from under it)
  squat: {
    hit: STAMPS, next: 999, end: 100, dmg: 16, peril: 'grab', reach: 60, box: { ox: -74, oy: -52, w: 148, h: 52 }, frames: 5, kby: -260,
    keys: [
      { t: 0, r: {} }, { t: 20, r: { dy: -22, hi: 14, cx: 38, cy: -20, ca: -0.9, co: 0.7, fx: 36, fy: -18, fa: -0.8, fo: 0.7, eye: 1.3 }, ease: easeInOut }, { t: 32, r: { dy: -25, hi: 16, cx: 40, cy: -24, ca: -1, co: 0.8, fx: 38, fy: -22, fa: -0.9, fo: 0.8, eye: 1.35 } },
      { t: 44, r: { dy: -31, hi: 20, lf: 8, cx: 42, cy: -26, ca: -1.05, co: 0.9, fx: 40, fy: -24, fa: -0.95, fo: 0.9, eye: 1.35 }, ease: easeInOut }, { t: STAMPS, r: { dy: 15, cx: 32, cy: 8, ca: 0.2, co: 0.2, fx: 32, fy: 8, fa: 0.2, fo: 0.2, eye: 0.6 }, ease: (k: number) => k * k },
      { t: STAMPS + 18, r: { dy: 13, cx: 32, cy: 8, ca: 0.2, co: 0.2, fx: 32, fy: 8, fa: 0.2, fo: 0.2, eye: 0.7 } }, { t: 100, r: {}, ease: easeInOut },
    ],
  },
  // it blows bubbles. They are slow, and they know where he is
  froth: { hit: 40, next: 999, end: 104, dmg: 0, reach: 400, box: { ox: 0, oy: 0, w: 1, h: 1 }, keys: [{ t: 0, r: {} }, { t: 20, r: { dy: -6, tilt: -0.08, cx: 32, cy: 14, ca: 0.3, co: 0.1, fx: 30, fy: 12, fa: 0.3, fo: 0.1, eye: 0.5 }, ease: easeInOut }, { t: 40, r: { dy: -8, tilt: -0.1, cx: 34, cy: 14, ca: 0.3, co: 0.1, fx: 32, fy: 12, fa: 0.3, fo: 0.1, eye: 0.4 } }, { t: 84, r: { dy: -5, tilt: -0.04, cx: 34, cy: 14, ca: 0.3, co: 0.1, fx: 32, fy: 12, fa: 0.3, fo: 0.1, eye: 0.6 } }, { t: 104, r: {}, ease: easeInOut }] },
} as Record<string, BeastBlow<Rig>>);
const DIG = 46, SWELL = 44, SCRAPE = 52, STUCK = 40;
const SHELL = '#3f4a86', SHELL_DARK = '#232a55', SHELL_LIT = '#7389c8', RIM = '#e0803a', LEG = '#4b5796', LEG_DARK = '#2a3162', LEG_LIT = '#6474b4', CLAW = '#5666ab', PALE = '#f6dfb4', TIP = '#e8793a', WEED = '#3f8a5a', WEED_LIT = '#7cc47a', BRASS = '#c4943f', BARN = '#d9d2bd';

/**
 * Karkata, the tide-pool king: a crab the size of a bullock cart. There is a ship's bell grown into its shell.
 *
 *   - the great claw, up over its head and down: deflect. If nobody turns it, it goes into the sand to the wrist, and
 *     there it stays while the crab pulls: that is the time to hurt it;
 *   - the other claw, straight out: quicker;
 *   - the great claw laid back along the sand (perilous): jump;
 *   - the great claw shut and drawn back, its point at you (perilous): step on it;
 *   - both claws, flung wide, and shut: deflect;
 *   - stand under it, or cut at it too long, and up it goes on the points of its feet, and sits down (perilous): be out from under it;
 *   - it blows bubbles, slow ones, that come after you: cut them, or let them burst on the blade;
 *   - from far off it lowers the claw like a plough, rakes the ground twice with its feet, and comes: turn it aside, or
 *     go over it. It cannot stop. Behind you there is a wall;
 *   - it digs itself in, and what is left is a mound that follows you. The mound stops, and swells. Do not be on that
 *     ground when it opens. Come down on its back, and the bell in it rings, and it is out of its wits for a while.
 * At half its life the shell cracks, and it stops being patient.
 */
export class Karkata extends Beast<Rig> {
  private below = 0; private since = 0; private rung = 0; private wave = 0; private turnedIt = false; private cracked = 0; private pushed = 0; private lastX = 0; private ran = new Set<unknown>();
  constructor(x: number, y: number) {
    super(x, y, 92, 58, 'Karkata', 460, 1, STAND); this.cry = 'clack'; this.vitalityMult = 0.3; this.postureMax = 720; this.postureRegen = 20; this.postureDelay = 60;
    this.book = BOOK; this.strings = [{ blows: ['smash'], near: 1, far: 1 }, { blows: ['snip', 'smash'], near: 1.3, far: 0.7 }, { blows: ['snip', 'snip'], near: 0.9, far: 0.3 }, { blows: ['rake'], near: 0.7, far: 0.6 }, { blows: ['lance'], near: 0.7, far: 1.1 }, { blows: ['clap'], near: 1, far: 0.9 }]; this.shove = 'squat'; this.askew = Math.PI / 2 - 0.4;
    this.want = 92; this.span = 158; this.farAt = 118; this.speed = 80; this.calm = 0.75; this.mass = 1.3; this.stride = 26; this.bleeds = false; this.pinName = 'Claw Pinned'; this.pinReach = 46; this.markLift = 30;
  }
  hurtbox() { return { x: this.x - 4, y: this.y + this.below * 60, w: this.w + 8, h: Math.max(2, this.h * (1 - this.below)) }; }
  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.below > 0.6) return 'immune';
    const r = super.receiveHit(hb, w), top = hb.kind === 'pogo' || hb.kind === 'dive';
    if (r === 'hit' && this.buried) { this.addPosture(w, 12); w.particles.stones(this.cx + this.facing * 60, this.feetY - 30, 3, '#5666ab'); }
    if (r === 'hit' && top && this.state !== 'broken' && this.rung <= 0) { this.rung = 130; sfx.play('bell', 0.9); this.addPosture(w, 26); if (this.state === 'out') this.stagger(70); }
    return r;
  }
  /** the great claw is in the sand to the wrist */
  get buried() { return this.state === 'blow' && this.blowName === 'smash' && !this.turnedIt && this.t > 58 && this.t < 58 + STUCK; }
  onParried(w: World, hb?: Hitbox) { this.turnedIt = true; if (this.state === 'plough') { super.onParried(w, hb); this.vx = -this.facing * 60; this.stagger(74); this.addPosture(w, 30); sfx.play('bell', 0.7); w.camera.addTrauma(0.4); return; } super.onParried(w, hb); }
  protected blow() { this.turnedIt = false; super.blow(); }
  threat(): Threat | null { if (this.state === 'scrape') return null; if (this.state === 'plough') return { in: 9, answer: 'deflect' }; return this.state === 'swell' ? { in: Math.max(0, SWELL - this.t), answer: 'jump' } : super.threat(); }
  act(b: string[]) { if (b[0] === 'dig') { this.acting = true; this.setState('dig'); } else super.act(b); }
  protected busy(w: World) { return this.dazed > 0 || super.busy(w) || w.actors.some((a) => a instanceof Froth && a.owner === this); }
  protected opens() { return this.blowName !== 'froth'; }
  protected fancy(_w: World, adx: number) { this.since++; if (adx > 120 && this.since > 60 && Math.random() < 0.03) { this.since = 0; this.start(['froth']); return true; } if (adx > 128 && this.since > 50 && Math.random() < 0.05) { this.since = 0; this.setState('scrape'); this.voice(0.9); return true; } if ((adx > 150 && this.since > 40) || (this.since > 190 && Math.random() < 0.02)) { this.since = 0; this.setState('dig'); return true; } return false; }
  think(w: World) { if (this.rung > 0) this.rung--; this.pushed = this.state === 'plough' ? Math.min(1, this.pushed + 0.05) : Math.max(0, this.pushed - 0.05); this.stride = this.state === 'plough' ? 34 : 26;
    if (!this.cracked && this.hp < this.maxHp * 0.5 && this.state === 'stance') { this.cracked = 1; this.calm = 0.5; this.speed = 98; sfx.play('split', 1.2); this.voice(1); w.camera.addTrauma(0.35); w.time.stop(5); w.particles.stones(this.cx, this.y + 6, 16, '#7389c8'); w.particles.stones(this.cx + 20, this.y + 10, 8, '#d9d2bd'); this.press(4, 0.05); }
    if (!['dig', 'under', 'swell', 'out'].includes(this.state)) this.below = Math.max(0, this.below - 0.08); super.think(w); }
  postureBreak(w: World) { this.below = 0; super.postureBreak(w); sfx.play('bell', 0.6); }
  protected own(w: World): boolean {
    const p = w.player, sand = (n: number, k = 1) => { w.particles.dust(this.cx + rand(-44, 44), this.feetY, n, rand(-1, 1)); w.particles.stones(this.cx + rand(-40, 40), this.feetY - 2, Math.round(n * 0.7 * k), '#a5764e'); };
    switch (this.state) {
      case 'scrape': { // the claw goes down in front of it, and its feet rake the sand: once, twice
        const t = this.t; this.vx = t > 14 ? -this.facing * 16 : 0; if (t < 30) this.facePlayer(w);
        if (t === 14 || t === 32) { sfx.play('sandRake', 1.1); this.press(2.4, -0.03); w.particles.dust(this.cx - this.facing * 40, this.feetY, 9, -this.facing); w.particles.stones(this.cx - this.facing * 44, this.feetY - 2, 6, '#a5764e'); }
        if (t >= SCRAPE) { this.newAttack(); this.ran = new Set(); this.setState('plough'); this.voice(1); } return true;
      }
      case 'plough': { // it cannot turn, and it cannot stop
        const v = Math.min(330, 90 + this.t * 16), moved = this.t > 1 ? Math.abs(this.x - this.lastX) : 9; this.lastX = this.x; this.vx = this.facing * v;
        if (this.t % 2 === 0) { w.particles.dust(this.cx + this.facing * 78, this.feetY, 3, this.facing); w.particles.stones(this.cx + this.facing * 84, this.feetY - 6, 2, '#b98a5c'); } if (this.t % 10 === 0) sfx.play('sandRake', 0.8);
        if (this.t > 5) this.emit(w, 36, -44, 62, 44, { damage: 20, kbx: this.facing * 330, kby: -190, hitstop: 9, shake: 0.4, kind: 'heavy', crush: 2 });
        if (this.t > 6 && moved < 1.5) { this.vx = 0; this.stagger(96); this.addPosture(w, 34); this.rung = 130; sfx.play('slam', 1.2); sfx.play('bell', 1); w.camera.addTrauma(0.6); w.time.stop(5); w.particles.stones(this.cx + this.facing * 60, this.cy, 14, '#6d5a58'); this.press(5, 0.1); }
        else if (this.t > 78 || (p.cx - this.cx) * this.facing < -150) { this.cd = 30; this.setState('stance'); }
        return true;
      }
      case 'dig': this.vx = 0; this.below = clamp((this.t - 8) / (DIG - 8), 0, 1); if (this.t % 4 === 0) sand(5); if (this.t % 9 === 0) sfx.play('sandRake', 0.6); if (this.t >= DIG) this.setState('under'); return true;
      case 'under': { // a mound, coming
        this.below = 1; const d = p.cx - this.cx; this.facing = Math.sign(d) || this.facing; this.vx = clamp(d * 5, -215, 215); if (this.t % 3 === 0) sand(2); if (this.t % 16 === 0) sfx.play('sandRake', 0.4);
        if ((this.t > 40 && Math.abs(d) < 14) || this.t > 130) { this.setState('swell'); this.newAttack(); this.announcePerilous('sweep', SWELL); } return true;
      }
      case 'swell': this.vx = 0; this.below = 1; if (this.t % 5 === 0) { sand(3); w.camera.addTrauma(0.05); }
        if (this.t === SWELL) { this.landed = true; this.setState('out'); sfx.play('slam', 1.2); sfx.play('clack', 1); w.camera.addTrauma(0.6); w.time.stop(4); for (let i = 0; i < 6; i++) sand(8, 1.4); const x = this.cx, y = this.feetY; w.fx.push(new CustomFx(0.4, (c, k) => { c.save(); c.globalAlpha *= 1 - k; c.strokeStyle = '#ffe9c0'; c.lineWidth = 9 * (1 - k) + 1; c.beginPath(); c.ellipse(x, y, 40 + 60 * easeOutCubic(k), 10 + 8 * k, 0, Math.PI, 0); c.stroke(); c.restore(); })); }
        return true;
      case 'out': this.vx = 0; this.below = Math.max(0, 1 - this.t / 7); if (this.t < 6) this.emit(w, -64, -34, 128, 34, { damage: 20, perilous: 'sweep', unblockable: true, parryable: false, kind: 'heavy', kbx: (Math.sign(p.cx - this.cx) || 1) * 200, kby: -300, hitstop: 8, shake: 0.4 }); if (this.t > 6) this.perilousT = 999; if (this.t > 58) { this.cd = 14; this.setState('stance'); } return true;
    }
    return false;
  }
  protected lands_(w: World, n: string) {
    const x = this.cx + this.facing * 74, y = this.feetY;
    if (n === 'squat') { sfx.play('slam', 1.3); sfx.play('bell', 0.4); w.time.stop(3); this.press(4); w.camera.addTrauma(0.45); for (const d of [-1, 1]) { w.particles.dust(this.cx + d * 60, y, 14, d); w.particles.stones(this.cx + d * 70, y - 2, 9, '#a5764e'); } const X = this.cx; w.fx.push(new CustomFx(0.32, (c, k) => { c.save(); c.globalAlpha *= 1 - k; c.strokeStyle = '#ffe9c0'; c.lineWidth = 8 * (1 - k) + 1; c.beginPath(); c.ellipse(X, y, 50 + 60 * easeOutCubic(k), 9, 0, Math.PI, 0); c.stroke(); c.restore(); })); }
    else if (n === 'clap') { sfx.play('clack', 1.6); sfx.play('slam', 0.8); w.time.stop(3); w.camera.addTrauma(0.35); w.particles.sparks(x, y - 40, 12, '#ffcf8a', 0, TAU, 260); } else if (n === 'froth') sfx.play('bubble', 1);
    else if (n === 'smash') { sfx.play('slam', 1.3); w.time.stop(3); this.press(3, 0.05); sfx.play('clack', 1); w.camera.addTrauma(0.4); w.particles.dust(x, y, 14, 1); w.particles.dust(x, y, 10, -1); w.particles.stones(x, y - 2, 12, '#a5764e'); }
    else if (n === 'snip') sfx.play('clack', 1.3); else { w.particles.dust(x, y, 16, this.facing); sfx.play('sandRake', 1); }
  }
  protected hurt(w: World, b: BeastBlow<Rig>) { if (this.blowName !== 'froth') super.hurt(w, b); }
  protected during(w: World, n: string, t: number) { const b = this.current; if (n === 'froth') { if (t >= b.hit && t <= b.hit + 33 && (t - b.hit) % 11 === 0) { w.actors.push(new Froth(this, this.cx + this.facing * 22, this.cy + 6, this.facing, (t - b.hit) / 11)); sfx.play('bubble', 0.9); } return; } if (n === 'smash' && this.buried && t % 11 === 0) { this.press(-1.4, -0.03); sfx.play('wood', 0.5); w.particles.stones(this.cx + this.facing * 84, this.feetY - 2, 3, '#a5764e'); } if (n === 'smash' && t === 100 && !this.turnedIt) { sfx.play('sandRake', 1); w.particles.stones(this.cx + this.facing * 84, this.feetY - 4, 10, '#a5764e'); } if (t === b.hit - 5) { sfx.play('land', 0.9); w.particles.dust(this.cx + this.facing * 52, this.feetY, 5, -this.facing); } if (t === 8) sfx.play('clack', 0.6); }
  protected rest(mode: string): Rig {
    this.wave += 0.05; const s = Math.sin(this.clock * 0.05), j = Math.sin(this.clock * 0.11), step = Math.abs(Math.sin(this.walk / 9)) * Math.min(1, this.pace);
    if (mode === 'broken') return { ...STAND, dy: 12, roll: Math.PI, cx: 34 + j * 5, cy: -14, ca: 0.6 + j * 0.3, co: 0.5 + s * 0.3, fx: 30 - j * 6, fy: -18, fa: 0.4 - j * 0.3, fo: 0.5, eye: 0.5 };
    if (mode === 'dead') return { ...STAND, dy: 14, roll: Math.PI, cx: 20, cy: -6, ca: 1.4, co: 0, fx: 18, fy: -6, fa: 1.3, fo: 0, eye: 0.15 };
    if (mode === 'stagger') { const q = Math.sin(this.t * 0.4) * Math.max(0, 1 - this.t / 60); return { ...STAND, dy: 9, tilt: -0.1 + q * 0.1, cx: 30, cy: 24, ca: 0.9 + q * 0.3, co: 0.7, fx: 26, fy: 24, fa: 0.8, fo: 0.6, eye: 0.6 + q * 0.4 }; }
    if (mode === 'scrape' || mode === 'plough') { const k = mode === 'scrape' ? clamp(this.t / 14, 0, 1) : 1, q = mode === 'scrape' ? Math.sin(clamp((this.t % 18) / 18, 0, 1) * Math.PI) : 0; return { ...STAND, dy: 5 * k + q * 2, tilt: 0.1 * k, cx: lerp(25, 36, k), cy: lerp(4, 26, k), ca: lerp(-0.35, 0.16, k), co: 0.08, fx: 4, fy: -14, fa: -0.7, fo: 0.8 + j * 0.2, eye: 0.6, lf: q * 14 }; }
    if (mode === 'dig' || mode === 'under' || mode === 'swell') return { ...STAND, dy: 4, tilt: Math.sin(this.t * 0.9) * 0.05, cx: 20, cy: 22, ca: 0.4 + Math.sin(this.t * 0.7) * 0.3, fx: 18, fy: 20, fa: 0.4, eye: 0.7 };
    if (mode === 'out') { const k = clamp(1 - (this.t - 26) / 30, 0, 1); return { ...STAND, dy: lerp(0, -10, k), tilt: 0, cx: lerp(25, 40, k), cy: lerp(4, -50, k), ca: lerp(-0.35, -1.3, k), co: lerp(0.25, 1, k), fx: lerp(24, 34, k), fy: lerp(2, -46, k), fa: lerp(-0.2, -1.4, k), fo: lerp(0.25, 1, k), eye: 1.2 }; }
    return { ...STAND, dy: s * 1.4 - step * 2.4, tilt: Math.sin(this.walk / 9) * 0.03 * Math.min(1, this.pace), cx: 25 + j * 1.5, cy: 4 + s * 2, ca: -0.35 + j * 0.06, co: 0.25 + 0.2 * Math.max(0, Math.sin(this.clock * 0.19)), fx: 24 - j, fy: 2 - s * 2, eye: 1 + 0.08 * j };
  }
  drawBody(ctx: C, fx: number, fy: number, c: Col, w: World) {
    const r = this.rig, sunk = this.below, box: [number, number, number] = [160, 150, 30], B = { x: 0, y: -40 + r.dy + this.sag };
    if (sunk > 0) { // the sand over it
      const h = sunk > 0.95 ? (this.state === 'swell' ? 9 + 13 * (this.t / SWELL) + Math.sin(this.t * 1.7) * 1.6 : 8 + Math.sin(this.t * 0.6)) : 5, W = this.state === 'swell' ? 50 + this.t * 0.4 : 40; ctx.save(); ctx.fillStyle = '#3a2118'; ctx.beginPath(); ctx.moveTo(fx - W - 6, fy + 2); ctx.quadraticCurveTo(fx, fy - h * 2.3, fx + W + 6, fy + 2); ctx.fill(); ctx.fillStyle = '#b07f55'; ctx.beginPath(); ctx.moveTo(fx - W, fy + 2); ctx.quadraticCurveTo(fx, fy - h * 2 + 1, fx + W, fy + 2); ctx.fill(); ctx.strokeStyle = '#e6bd86'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(fx - W * 0.5, fy - h * 0.72); ctx.quadraticCurveTo(fx - 8, fy - h * 1.15, fx + W * 0.4, fy - h * 0.8); ctx.stroke(); ctx.restore();
      if (sunk >= 0.98) return; ctx.save(); ctx.beginPath(); ctx.rect(fx - 170, fy - 200, 340, 200); ctx.clip(); fy += sunk * 76;
    }
    ctx.save(); ctx.beginPath(); ctx.rect(fx - 210, fy - 260, 420, 263); ctx.clip(); // (what goes into the sand is not seen)
    const f = this.facing, tip = (r.tilt + this.lurch) * f, over = Math.abs(r.roll) > 0.01, roll = (g: C) => { if (over || tip) { g.translate(B.x, B.y); g.rotate(-r.roll * f + tip); g.translate(-B.x, -B.y); } };
    if (!sunk) { this.ground(ctx, fx, fy, 92); if (this.pushed > 0.02) this.heap(ctx, fx + f * 92, fy, this.pushed); }
    const S = (g: C, tone: Tone) => new Stage(g, tone, this.yaw, 0.17);
    // whichever claw is on his side does the work: as it comes round, the one hands it over to the other
    const u = clamp((this.side + 1) / 2, 0, 1), arms = [1, -1].map((s) => {
      const k = s > 0 ? u : 1 - u, base = { x: s * 37, y: B.y + 3 }, L = { x: s * (37 + r.cx), y: B.y + 5 + r.cy, a: r.ca, o: r.co }, own = { x: s * (37 + r.fx), y: B.y + 3 + r.fy }, across = { x: -s * (27 + r.fx), y: B.y - 3 + r.fy }, F = { x: lerp(own.x, across.x, r.ov), y: lerp(own.y, across.y, r.ov), a: r.fa, o: r.fo };
      return { s, k, base, x: lerp(F.x, L.x, k), y: lerp(F.y, L.y, k), a: lerp(F.a, L.a, k), o: lerp(F.o, L.o, k), dir: k < 0.5 && r.ov > 0.5 ? -s : s };
    }).sort((a, b) => a.k - b.k);
    this.part(0, ctx, fx, fy, c, box, (g, tone) => { roll(g); this.legs(S(g, tone), -1, B); }, '#b9c8ff', 0.6);
    this.part(1, ctx, fx, fy, c, box, (g, tone, plain) => { roll(g); this.shell(S(g, tone), B, plain); this.legs(S(g, tone), 1, B); });
    this.part(2, ctx, fx, fy, c, box, (g, tone, plain) => { roll(g); for (const q of arms) this.arm(g, tone, q.base, q.x, q.y, q.a, q.o, 1.12, q.dir, plain); });
    ctx.restore(); if (sunk > 0) ctx.restore(); void w;
  }
  /** the sand it pushes before it */
  private heap(c: C, x: number, y: number, k: number) {
    const f = this.facing, h = 20 * k, W = 34; c.save(); c.translate(x, y); c.scale(f, 1); const g = c.createLinearGradient(0, -h, 0, 3); g.addColorStop(0, '#e6bd86'); g.addColorStop(0.5, '#a9784e'); g.addColorStop(1, '#5d3a28'); c.fillStyle = g;
    c.beginPath(); c.moveTo(-W, 3); c.quadraticCurveTo(-8, -h * 0.9, 6, -h - Math.sin(this.t * 0.9) * 2); c.quadraticCurveTo(20, -h * 0.7, W, 3); c.closePath(); c.fill(); c.restore();
  }
  /** Four a side, and it goes the way crabs go. `row`: -1 = the two pairs behind it, 1 = the two before it. */
  private legs(S: Stage, row: number, B: Vec) {
    const over = this.state === 'broken' || this.dead || !!this.slain, st = this.stride / Math.PI, amp = Math.min(1, this.pace), g = S.g;
    for (const s of [-1, 1]) for (const i of row < 0 ? [3, 2] : [1, 0]) {
      const ph = (this.walk * this.facing) / st + i * 1.57 + (s > 0 ? 0 : Math.PI), sw = Math.sin(ph) * 10 * amp, wv = over && !this.dead ? Math.sin(this.wave * 2.4 + i * 1.4 + s) * 9 : 0, up = Math.max(0, Math.cos(ph)) * 9 * amp + (i === 0 && s === this.facing ? this.rig.lf : 0) + this.rig.hi * (i % 2 ? 0.2 : 0);
      const F = 26 - i * 17, out = [60, 78, 80, 64][i], hip = p3(F * 0.8, B.y + 9, -s * 32), kn = p3(F * 1.25, B.y - 13 + i * 2 + wv * 0.4 - up * 0.6 + this.rig.hi * 0.2, -s * (out * 0.8 + sw * 0.45)), foot = p3(F * 1.6, 0, -s * (out + 8 + sw)); foot.y = over ? B.y + 16 + wv : -up - S.depth(foot) * S.look - (row < 0 ? 4 : 0);
      const an = p3(lerp(kn.x, foot.x, 0.5), lerp(kn.y, foot.y, 0.52), lerp(kn.z, foot.z, 0.42) - s * 3), z = row < 0 ? 0.86 : 1, col = row < 0 ? LEG_DARK : LEG, dark = '#141a3c';
      S.mass(dark, [[col, S.limb(hip, kn, 9.6 * z, 7 * z)], [col, S.limb(kn, an, 7.2 * z, 5 * z)], [row < 0 ? '#8a4630' : TIP, S.limb(an, foot, 5 * z, 1.3)]], 1); S.fill(row < 0 ? LEG : LEG_LIT, S.ball(kn, [6.4 * z, 6.4 * z, 6.4 * z]));
      if (row > 0) { const a = S.at(hip), b = S.at(kn), e = S.at(foot), n = S.at(an); for (const q of [0.4, 0.7]) this.thorn(g, S.tone, lerp(a.x, b.x, q), lerp(a.y, b.y, q) - 7.6, s * 0.35 - Math.PI / 2, 6, RIM); line(g, [{ x: lerp(n.x, e.x, 0.6), y: lerp(n.y, e.y, 0.6) }, { x: e.x, y: e.y }], S.tone('#3a1a1e'), 2); }
    }
  }
  /** a spine on its armour */
  private thorn(g: C, tone: Tone, x: number, y: number, a: number, l: number, col: string) { const c = Math.cos(a), q = Math.sin(a), w = l * 0.42; fillWith(g, tone(col), () => smoothClosed(g, [{ x: x - q * w - c * 1.5, y: y + c * w - q * 1.5 }, { x: x + c * l, y: y + q * l }, { x: x + q * w - c * 1.5, y: y - c * w - q * 1.5 }], 0.35)); }
  /** a groove cut in it: the far lip in the dark, the near one catching the light */
  private groove(g: C, tone: Tone, p: Vec[], w = 1.7) { line(g, p, tone(SHELL_DARK), w); line(g, p.map((q) => ({ x: q.x + 0.5, y: q.y + w * 0.85 })), tone(SHELL_LIT), w * 0.45); }
  /** Its back is a face: the one that is carved over every temple door to keep things out. It faces whoever comes. */
  private shell(S: Stage, B: Vec, plain: boolean) {
    const g = S.g, tone = S.tone, e = this.rig.eye, bl = this.clock % 150 < 6, W = Math.hypot(58 * S.s, 42 * S.c), H = 41, Y = B.y;
    /** a place on the shell: `a` across (-1..1, to its left as we see it), `b` up over it (0 = the rim before us, 1 = over the top) */
    const D = (a: number, b: number): Vec => { const f = b * 1.75, q = Math.sqrt(Math.max(0, 1 - a * a * 0.86)); return S.at(p3(42 * Math.cos(f) * q, Y - 1 - (H - 3) * Math.sin(f) * q, -57 * a)); };
    const rim = (k: number, far: boolean) => { for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, n = p3(Math.cos(a), 0, Math.sin(a)); if (S.shows(n) > 0 === far) continue; const p = S.at(p3(n.x * 43, Y + 3, n.z * 60)), o = S.at(p3(n.x * 43 * k, Y + 1, n.z * 60 * k)), d = Math.hypot(o.x - p.x, o.y - p.y); if (d > 3) this.thorn(g, tone, p.x, p.y, Math.atan2(o.y - p.y, o.x - p.x), Math.min(15, d + 2), RIM); } };
    rim(1.28, true);
    S.mass('#3a2417', [['#d8b583', S.ball(p3(4, Y + 11, 0), [34, 14, 47])]]); for (const a of [-0.55, -0.32, 0.32, 0.55]) { const p = S.at(p3(34, Y + 7, -47 * a)); line(g, [p, { x: p.x - a * 5, y: p.y + 14 }], tone('#8a6040'), 1.5); }
    fillWith(g, tone('#5c2c22'), () => S.ball(p3(0, Y + 3, 0), [43, 11, 60])(1.4)); fillWith(g, tone('#a5543a'), () => S.ball(p3(0, Y + 2, 0), [43, 10, 60])(0));
    const dome = (k: number) => smoothClosed(g, [{ x: -W * k, y: Y + 1 }, { x: -W * 0.95 * k, y: Y - 15 }, { x: -W * 0.66, y: Y - 31 * k }, { x: 0, y: Y - H * k }, { x: W * 0.66, y: Y - 31 * k }, { x: W * 0.95 * k, y: Y - 15 }, { x: W * k, y: Y + 1 }, { x: W * 0.62, y: Y + 9 * k }, { x: 0, y: Y + 12.5 * k }, { x: -W * 0.62, y: Y + 9 * k }], 0.95);
    fillWith(g, tone(SHELL_DARK), () => dome(1.02)); if (form.sil) { rim(1.24, false); return this.bell(g, tone, D(-0.04, 0.96), plain); } fillWith(g, tone(SHELL), () => dome(0.985));
    const oval = (a: number, b: number, rx: number, ry: number, col: string, t = 0) => { const p = D(a, b), q = Math.max(0.35, Math.sqrt(Math.max(0, 1 - ((p.x / (W * 1.02)) ** 2)))); fillWith(g, tone(col), () => ellipse(g, p.x, p.y, rx * q, ry, t)); }, path = (p: [number, number][]) => p.map(([a, b]) => D(a, b));
    for (const s of [-1, 1]) { oval(s * 0.62, 0.5, 15, 11, '#4a5796', s * 0.4); oval(s * 0.7, 0.2, 9, 8, '#4a5796'); } oval(0, 0.82, 25, 8, '#4a5796'); oval(0, 0.44, 8, 12, '#4a5796');
    for (let i = 0; i < 40; i++) { const a = -0.92 + hash2(i, 3) * 1.84, b = 0.12 + hash2(i, 9) * 0.82, p = D(a, b), q = 0.8 + hash2(i, 5) * 1.1; if (Math.abs(p.x) > W * 0.92) continue; fillWith(g, tone(SHELL_DARK), () => circle(g, p.x + 0.5, p.y + 0.8, q)); fillWith(g, tone(SHELL_LIT), () => circle(g, p.x, p.y, q * 0.8)); }
    // the carved face: brows like flames, round eyes, a nose, and the teeth
    const lit = this.cracked ? 0.55 + 0.45 * Math.sin(this.clock * 0.09) : 0, gold = this.cracked ? '#ffb347' : '#b98a4e';
    for (const s of [-1, 1]) {
      const m = (p: [number, number][]) => path(p.map(([a, b]) => [a * s, b])), E = D(s * 0.3, 0.42), q = Math.max(0.5, 1 - Math.abs(E.x) / W * 0.6);
      const X = E.x, Yy = E.y + 1, open = clamp(e, 0.15, 1.3), look = this.side * 2.6; fillWith(g, tone('#141036'), () => ellipse(g, X, Yy, 12.4 * q, 9.4)); fillWith(g, tone('#7a3a2a'), () => ellipse(g, X, Yy + 0.4, 10.6 * q, 7.8));
      if (bl || open < 0.3) { fillWith(g, tone('#4a5796'), () => ellipse(g, X, Yy, 9.6 * q, 6.8)); line(g, [{ x: X - 8 * q, y: Yy + 1 }, { x: X, y: Yy + 3 }, { x: X + 8 * q, y: Yy + 1 }], tone('#141036'), 1.6); }
      else { const h = 6.4 * Math.min(1, 0.45 + open * 0.55); fillWith(g, tone('#120c14'), () => ellipse(g, X, Yy, 8.8 * q, h + 0.8)); fillWith(g, tone(this.cracked ? '#ffb02e' : '#f0a63a'), () => ellipse(g, X, Yy, 7.8 * q, h)); fillWith(g, tone('#ffe08a'), () => ellipse(g, X + look * 0.7, Yy + h * 0.25, 4.4 * q, h * 0.6)); fillWith(g, tone('#120c14'), () => ellipse(g, X + look, Yy, 1.7, h * 0.92)); fillWith(g, tone('#fff'), () => circle(g, X + look - 2.4, Yy - h * 0.45, 1.4)); }
      if (lit && plain) { g.save(); g.globalAlpha *= 0.28 * lit; g.fillStyle = '#ff9a3a'; g.beginPath(); g.ellipse(X, Yy, 17 * q, 13, 0, 0, TAU); g.fill(); g.restore(); }
      const brow = m([[0.08, 0.42 + 0.05 * e], [0.2, 0.52 + 0.05 * e], [0.38, 0.64 + 0.04 * e], [0.56, 0.7], [0.74, 0.62], [0.8, 0.72]]); line(g, brow, tone('#141036'), 8.6); line(g, brow, tone('#6b7cc0'), 6); line(g, brow.map((v) => ({ x: v.x, y: v.y - 1.4 })), tone(gold), 1.6);
      this.groove(g, tone, m([[0.12, 0.14], [0.3, 0.2], [0.52, 0.16], [0.7, 0.3], [0.78, 0.5]])); const c1 = m([[0.86, 0.3], [0.8, 0.46], [0.88, 0.6]]); this.groove(g, tone, c1, 1.4);
      const tu = m([[0.36, 0.15]])[0]; fillWith(g, tone('#6b4a30'), () => { g.moveTo(tu.x - 4.4, tu.y - 1); g.quadraticCurveTo(tu.x + s * 5, tu.y + 7, tu.x + s * 5.4, tu.y + 14); g.quadraticCurveTo(tu.x - s * 2, tu.y + 9, tu.x + 4.4, tu.y - 1); g.closePath(); }); fillWith(g, tone(PALE), () => { g.moveTo(tu.x - 3.2, tu.y - 0.6); g.quadraticCurveTo(tu.x + s * 4, tu.y + 6, tu.x + s * 4.8, tu.y + 12.4); g.quadraticCurveTo(tu.x - s * 1, tu.y + 8, tu.x + 3.2, tu.y - 0.6); g.closePath(); });
    }
    const nose = D(0, 0.27); fillWith(g, tone(SHELL_DARK), () => ellipse(g, nose.x, nose.y + 1, 8.4, 5.6)); fillWith(g, tone('#5f6fb4'), () => { ellipse(g, nose.x - 4, nose.y, 4, 3.8); ellipse(g, nose.x + 4, nose.y, 4, 3.8); ellipse(g, nose.x, nose.y - 2, 4.4, 5); }); const mo = path([[-0.56, 0.14], [-0.28, 0.1], [0, 0.12], [0.28, 0.1], [0.56, 0.14]]); line(g, mo, tone('#141036'), 3.4);
    for (let i = -4; i <= 4; i++) { const p = D(i * 0.105, 0.115); fillWith(g, tone(PALE), () => { g.moveTo(p.x - 2.3, p.y - 1.4); g.lineTo(p.x, p.y + 4.2); g.lineTo(p.x + 2.3, p.y - 1.4); g.closePath(); }); }
    for (const [a, b, q] of this.cracked ? [[-0.84, 0.36, 3]] : [[-0.82, 0.4, 4.6], [-0.74, 0.58, 3.6], [-0.9, 0.2, 3], [0.8, 0.62, 3.8], [0.9, 0.4, 3]]) { const p = D(a, b); fillWith(g, tone('#7e7766'), () => ellipse(g, p.x, p.y, q * 1.2, q)); fillWith(g, tone(BARN), () => ellipse(g, p.x - 0.3, p.y - 1, q, q * 0.8)); fillWith(g, tone('#2c2826'), () => ellipse(g, p.x - 0.3, p.y - 1.4, q * 0.46, q * 0.34)); } // barnacles, until they are knocked off
    if (this.cracked) for (const p of [[[0.12, 0.98], [0.2, 0.8], [0.1, 0.62], [0.24, 0.48], [0.14, 0.26], [0.26, 0.06]], [[0.1, 0.62], [-0.12, 0.66], [-0.26, 0.56]], [[0.24, 0.48], [0.5, 0.44], [0.66, 0.28]]] as [number, number][][]) { const q = path(p); line(g, q, tone('#160e24'), 3); line(g, q, tone('#ff8a3a'), 1); }
    rim(1.24, false);
    // the ship's bell on top of it, half swallowed: its crown
    const top = D(-0.04, 0.96);
    for (const [a, l] of [[-0.3, 20], [-0.2, 13], [0.34, 15]]) { const q = Math.sin(this.clock * 0.05 + a * 9) * 2.5 - this.lurch * 60, p = D(a, 0.92), v: Vec[] = [{ x: p.x - 3, y: p.y }, { x: p.x - 7 + q * 0.5, y: p.y + l * 0.5 }, { x: p.x - 4 + q, y: p.y + l }, { x: p.x - 1 + q * 0.5, y: p.y + l * 0.5 }, { x: p.x + 3, y: p.y }]; fillWith(g, tone(WEED), () => smoothClosed(g, v, 0.9)); line(g, [{ x: p.x - 0.4, y: p.y + 1 }, { x: p.x - 4 + q * 0.5, y: p.y + l * 0.5 }, { x: p.x - 3.6 + q, y: p.y + l - 2 }], tone(WEED_LIT), 0.9); }
    this.bell(g, tone, top, plain);
    // what it really sees with, and eats with
    const ch = Math.sin(this.clock * 0.13) * 1.6; for (const s of [-1, 1]) { const p = S.at(p3(42, Y + 11, -s * 6)); fillWith(g, tone('#2a2350'), () => smoothClosed(g, [{ x: p.x - 5.4, y: p.y - 5 }, { x: p.x + 5.4, y: p.y - 5 }, { x: p.x + 4.4 + ch * s, y: p.y + 7 }, { x: p.x + ch * s, y: p.y + 10.6 }, { x: p.x - 4.4 + ch * s, y: p.y + 7 }], 0.8)); fillWith(g, tone('#6a5c9c'), () => smoothClosed(g, [{ x: p.x - 4.4, y: p.y - 4.4 }, { x: p.x + 4.4, y: p.y - 4.4 }, { x: p.x + 3.4 + ch * s, y: p.y + 6 }, { x: p.x + ch * s, y: p.y + 9 }, { x: p.x - 3.4 + ch * s, y: p.y + 6 }], 0.8)); }
    for (const s of [-1, 1]) { const b = S.at(p3(41, Y + 2, -s * 12)), o = { x: b.x + s * 7 + Math.sin(this.clock * 0.11 + s) * 2.5 - this.lurch * 40, y: b.y + 13 + Math.sin(this.clock * 0.09 + s * 2) * 2 }; line(g, [b, { x: b.x + s * 5, y: b.y + 5 }, o], tone('#e8793a'), 1.6); } // feelers
    if (plain) { g.fillStyle = 'rgba(232,242,255,0.3)'; for (const [a, b, rx, q] of [[-0.6, 0.72, 11, -0.5], [-0.8, 0.54, 4, -0.8]]) { const p = D(a, b); g.beginPath(); g.ellipse(p.x, p.y, rx, 2.3, q, 0, TAU); g.fill(); } } // wet
  }
  mount = 'stamp' as const;
  /** the crown of the bell (`shell` puts it there) */
  perches() {
    if (this.below > 0.25) return []; const S = new Stage(null as never, (c) => c, this.yaw, 0.17), Y = -40 + this.rig.dy + this.sag, f = 0.96 * 1.75, top = S.at(p3(42 * Math.cos(f), Y - 1 - 38 * Math.sin(f), 57 * 0.04));
    return [{ x: this.cx + top.x - 0.16 * this.side * 22, y: this.feetY + top.y - 24, r: 25 }];
  }
  /** a bell, struck with both feet, with the crab inside it */
  onMounted(w: World) { this.rung = 130; sfx.play('bell', 1.1); this.press(5); w.camera.addTrauma(0.2); }
  private bell(g: C, tone: Tone, top: Vec, plain: boolean) {
    const ring = this.rung > 90 ? Math.sin(this.rung * 0.9) * 0.24 : 0;
    g.save(); g.translate(top.x, top.y + 1); g.rotate(-0.16 * this.side + ring - this.lurch * 0.8);
    fillWith(g, tone('#1c1640'), () => ellipse(g, 0, 5, 24, 6.4)); fillWith(g, tone('#5c3c18'), () => smoothClosed(g, [{ x: -22, y: 4 }, { x: -17, y: -4 }, { x: -14.6, y: -15 }, { x: -9, y: -22 }, { x: 9, y: -22 }, { x: 14.6, y: -15 }, { x: 17, y: -4 }, { x: 22, y: 4 }, { x: 0, y: 8.4 }], 0.8)); fillWith(g, tone(BRASS), () => smoothClosed(g, [{ x: -20.6, y: 3 }, { x: -15.8, y: -4 }, { x: -13.4, y: -14.6 }, { x: -8, y: -20.6 }, { x: 8, y: -20.6 }, { x: 13.4, y: -14.6 }, { x: 15.8, y: -4 }, { x: 20.6, y: 3 }, { x: 0, y: 7 }], 0.8));
    for (const [y, w, k, col] of [[2, 19, 4.4, '#8a6228'], [-1.4, 16.8, 1.3, '#f0cf86'], [-11, 13.8, 2.6, '#8a6228'], [-12.6, 13.4, 0.9, '#f0cf86']] as const) line(g, [{ x: -w, y }, { x: 0, y: y + 3.4 }, { x: w, y }], tone(col), k); for (let i = -2; i <= 2; i++) fillWith(g, tone('#6a4518'), () => circle(g, i * 5.4, -4.4 + 2.4 * (1 - Math.abs(i) / 2.6), 1.5)); fillWith(g, tone('#4f7f6a'), () => ellipse(g, 9, -16, 4, 2, 0.7));
    g.strokeStyle = tone('#5c3c18'); g.lineWidth = 5; g.beginPath(); g.arc(0, -23, 5, Math.PI, 0); g.stroke(); g.strokeStyle = tone(BRASS); g.lineWidth = 2.8; g.beginPath(); g.arc(0, -23, 5, Math.PI, 0); g.stroke();
    if (plain) { g.fillStyle = 'rgba(255,250,220,0.75)'; g.beginPath(); g.ellipse(-9, -9, 1.7, 6, 0.24, 0, TAU); g.fill(); } g.restore();
  }
  /** `dir`: which way the claw points, 1 = right */
  private arm(g: C, tone: Tone, s: Vec, X: number, Yy: number, a: number, open: number, k: number, dir: number, plain: boolean) {
    g.save(); g.scale(dir, 1); s = { x: s.x * dir, y: s.y }; const wy = Yy - s.y;
    const q = { x: X * dir, y: Math.min(Yy, -9) }, m = { x: (s.x + q.x) / 2 + (wy < -20 ? 11 : 2), y: (s.y + q.y) / 2 + 11 }, col = CLAW, lit = '#6b7cc0', dk = '#1c2350', tip = TIP, tooth = PALE;
    fillWith(g, tone(dk), () => capsule(g, s, m, 11.2 * k, 10.2 * k)); fillWith(g, tone(dk), () => capsule(g, m, q, 10.6 * k, 12.2 * k)); fillWith(g, tone(col), () => capsule(g, s, m, 10 * k, 9 * k)); fillWith(g, tone(col), () => capsule(g, m, q, 9.4 * k, 11 * k)); fillWith(g, tone(lit), () => circle(g, m.x, m.y, 9.4 * k)); { const u = Math.atan2(q.y - m.y, q.x - m.x) - Math.PI / 2; for (const z of [0.3, 0.7]) this.thorn(g, tone, lerp(m.x, q.x, z) + Math.cos(u) * 9 * k, lerp(m.y, q.y, z) + Math.sin(u) * 9 * k, u, 7, RIM); }
    g.save(); g.translate(q.x, q.y); g.rotate(a); g.scale(k, k);
    const knobs = (y: (x: number) => number, up: number) => { for (let i = 0; i < 5; i++) { const x = 24 + i * 6, z = 3 - i * 0.32; fillWith(g, tone(tooth), () => circle(g, x, y(x) + up * 0.6, z)); } }; // blunt, for breaking things
    g.save(); g.translate(8, 4); g.rotate(open * 0.62); g.translate(-8, -4); knobs((x) => 3.4 + (x - 24) * -0.09, -1); fillWith(g, tone(col), () => smoothClosed(g, [{ x: 2, y: 3 }, { x: 12, y: 13 }, { x: 28, y: 16 }, { x: 44, y: 11 }, { x: 42, y: 4 }, { x: 24, y: 4 }], 0.9)); fillWith(g, tone(tip), () => smoothClosed(g, [{ x: 34, y: 14.6 }, { x: 47, y: 9.6 }, { x: 57, y: -1 }, { x: 44, y: 3 }, { x: 33, y: 4 }], 0.85)); fillWith(g, tone('#2c1418'), () => smoothClosed(g, [{ x: 50, y: 6.4 }, { x: 57.4, y: -1.6 }, { x: 50, y: 1.4 }], 0.6)); g.restore();
    g.save(); g.rotate(-open * 0.34); knobs((x) => 1.4 - (x - 24) * 0.02, 1);
    for (const [x, y, z] of [[4, -20, -1.9], [17, -25, -1.65], [31, -23.4, -1.35], [42, -15.6, -1.0]]) this.thorn(g, tone, x, y, z, 8, RIM);
    fillWith(g, tone(col), () => smoothClosed(g, [{ x: -11, y: -4 }, { x: -3, y: -18 }, { x: 14, y: -26 }, { x: 33, y: -22 }, { x: 50, y: -9 }, { x: 60, y: 3 }, { x: 44, y: 0.6 }, { x: 28, y: 1 }, { x: 16, y: 10 }, { x: 1, y: 14 }, { x: -10, y: 8 }], 0.92)); fillWith(g, tone(tip), () => smoothClosed(g, [{ x: 36, y: -19.6 }, { x: 50, y: -9 }, { x: 60, y: 3 }, { x: 45, y: 0.8 }, { x: 35, y: -3 }], 0.85)); fillWith(g, tone('#2c1418'), () => smoothClosed(g, [{ x: 52, y: -5.6 }, { x: 60.4, y: 3.4 }, { x: 52, y: 0.8 }], 0.6));
    fillWith(g, tone(lit), () => ellipse(g, 12, -11, 14, 9, -0.25)); this.groove(g, tone, [{ x: -5, y: 6 }, { x: 8, y: 4 }, { x: 18, y: 1 }], 1.4);
    for (let i = 0; i < 13; i++) { const x = -3 + hash2(i, 21) * 34, y = -17 + hash2(i, 23) * 20; if (y > 6 - Math.max(0, x - 14) * 0.6) continue; fillWith(g, tone(SHELL_DARK), () => circle(g, x + 0.5, y + 0.9, 1.7)); fillWith(g, tone(SHELL_LIT), () => circle(g, x, y, 1.4)); }
    if (plain) { g.fillStyle = 'rgba(232,242,255,0.36)'; g.beginPath(); g.ellipse(11, -19.4, 10, 1.9, -0.22, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,240,215,0.5)'; g.beginPath(); g.ellipse(43, -11.6, 5, 1.2, 0.72, 0, TAU); g.fill(); }
    g.restore(); g.restore(); g.restore();
  }
}
