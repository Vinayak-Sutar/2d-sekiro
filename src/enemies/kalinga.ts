import { Rect, Vec, clamp, easeInOut, easeOutCubic, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { CustomFx, TextPop } from '../render/fx';
import { circle, ellipse, smoothClosed, tube } from '../character/shapes';
import { fillWith, line, norm } from '../character/warrior';
import { glow } from '../render/fire';
import { P3, Stage, p3 } from '../render/body3';
import { form } from '../render/solid';
import { Fume } from './fume';
import { coastOf } from '../coast/coast';
import { splash } from '../coast/sea';
import type { World } from '../world';
import type { Threat } from './champion';
import type { Col, HitResult } from './enemy';
import type { Hitbox } from '../combat/hitbox';
import { Beast, BeastBlow, C, Tone } from './beast';
import { STEP } from './keyed';
import { Projectile } from './projectile';

/** head (hx, hy) and its angle; the bend of the neck (mx, my); the hood, 0 folded to 1; the jaw; the tail's reach along the ground, + in front; how low the coils lie */
interface Rig { hx: number; hy: number; ha: number; mx: number; my: number; ho: number; jw: number; tl: number; tu: number; co: number }
const STAND: Rig = { hx: 20, hy: -112, ha: 0.12, mx: -26, my: -66, ho: 1, jw: 0, tl: -66, tu: 14, co: 0 };
/** the hood shuts: that is the sign, STEP frames before anything of its lands */
const SHUT = 0.08;
const bite = (hit: number, end: number, next: number, quick: boolean): BeastBlow<Rig> => ({
  hit, next, end, dmg: quick ? 16 : 21, reach: 104, box: { ox: 40, oy: -66, w: 92, h: 60 }, kbx: 250,
  keys: [
    { t: 0, r: {} }, { t: Math.round((hit - STEP) * 0.7), r: { hx: -12, hy: quick ? -104 : -122, ha: 0.2, mx: -44, my: -64, ho: 1.08, jw: 0.2, co: 4 }, ease: easeInOut }, { t: hit - STEP, r: { hx: -16, hy: quick ? -106 : -126, ha: 0.24, mx: -46, my: -64, ho: 1.1, jw: 0.25, co: 5 } },
    { t: hit - STEP + 5, r: { hx: -20, hy: quick ? -104 : -124, ha: 0.3, mx: -48, my: -62, ho: SHUT, jw: 0.5, co: 6 }, ease: easeInOut }, { t: hit - 7, r: { hx: -14, hy: quick ? -100 : -118, ha: 0.36, mx: -46, my: -62, ho: SHUT, jw: 1, co: 7 } },
    { t: hit, r: { hx: 108, hy: -40, ha: 0.34, mx: 34, my: -66, ho: SHUT, jw: 0.9, co: 2 }, ease: (k) => k * k }, { t: hit + 4, r: { hx: 114, hy: -34, ha: 0.4, mx: 42, my: -60, ho: SHUT, jw: 0, co: 2 }, ease: easeOutCubic },
    { t: hit + 20, r: { hx: 104, hy: -34, ha: 0.42, mx: 36, my: -56, ho: 0.2, jw: 0, co: 2 } }, { t: end, r: {}, ease: easeInOut },
  ],
});
const BOOK: Record<string, BeastBlow<Rig>> = {
  bite: bite(52, 100, 74, false), again: bite(38, 90, 60, true),
  // up as high as it goes, and down like a tree
  fell: {
    hit: 68, next: 999, end: 132, dmg: 24, reach: 116, box: { ox: 24, oy: -46, w: 150, h: 46 }, crush: 2, kbx: 300,
    keys: [
      { t: 0, r: {} }, { t: 28, r: { hx: 2, hy: -162, ha: 0.5, mx: -14, my: -92, ho: 1.15, co: -5, jw: 0.1 }, ease: easeInOut }, { t: 48, r: { hx: -4, hy: -168, ha: 0.55, mx: -18, my: -96, ho: 1.2, co: -6, jw: 0.1 } }, { t: 53, r: { hx: -10, hy: -168, ha: 0.5, mx: -22, my: -96, ho: SHUT, co: -6 }, ease: easeInOut },
      { t: 60, r: { hx: 34, hy: -152, ha: 0.7, mx: -2, my: -96, ho: SHUT, co: -4 }, ease: easeInOut }, { t: 68, r: { hx: 152, hy: -12, ha: 0.1, mx: 76, my: -30, ho: SHUT, co: 2 }, ease: (k) => k * k }, { t: 74, r: { hx: 152, hy: -9, ha: 0.05, mx: 78, my: -15, ho: 0.15, co: 3 }, ease: easeOutCubic },
      { t: 106, r: { hx: 148, hy: -9, ha: 0.05, mx: 74, my: -15, ho: 0.2, co: 3 } }, { t: 132, r: {}, ease: easeInOut },
    ],
  },
  // its head goes down behind its coils, and the other end of it comes round along the floor (perilous)
  tail: {
    hit: 58, next: 999, end: 104, dmg: 21, peril: 'sweep', reach: 96, box: { ox: 0, oy: -22, w: 160, h: 22 }, frames: 6,
    keys: [
      { t: 0, r: {} }, { t: 24, r: { hx: -20, hy: -66, ha: 0.1, mx: -40, my: -44, ho: 0.8, tl: -112, tu: 26, co: 7 }, ease: easeInOut }, { t: 38, r: { hx: -22, hy: -64, ha: 0.1, mx: -42, my: -42, ho: 0.85, tl: -118, tu: 34, co: 8 } }, { t: 43, r: { hx: -24, hy: -62, ha: 0.1, mx: -42, my: -42, ho: SHUT, tl: -122, tu: 30, co: 8 }, ease: easeInOut },
      { t: 51, r: { hx: -26, hy: -66, ha: 0, mx: -42, my: -44, ho: SHUT, tl: -96, tu: 6, co: 7 }, ease: easeInOut }, { t: 58, r: { hx: -24, hy: -82, ha: -0.1, mx: -40, my: -50, ho: SHUT, tl: 146, tu: 3, co: 3 }, ease: easeInOut }, { t: 66, r: { hx: -14, hy: -94, ha: 0, mx: -36, my: -56, ho: 0.6, tl: 150, tu: 22, co: 2 }, ease: easeOutCubic }, { t: 104, r: {}, ease: easeInOut },
    ],
  },
  // the hood stays open, the throat fills, and it spits: three
  spit: {
    hit: 46, next: 999, end: 96, dmg: 0, reach: 400, box: { ox: 0, oy: 0, w: 1, h: 1 },
    keys: [{ t: 0, r: {} }, { t: 24, r: { hx: -6, hy: -118, ha: -0.35, mx: -36, my: -64, ho: 1.25, jw: 0 }, ease: easeInOut }, { t: 38, r: { hx: -10, hy: -120, ha: -0.4, mx: -38, my: -64, ho: 1.3, jw: 0.1 } }, { t: 46, r: { hx: 34, hy: -110, ha: 0.08, mx: -14, my: -66, ho: 1.2, jw: 1 }, ease: (k) => k * k }, { t: 72, r: { hx: 30, hy: -110, ha: 0.1, mx: -16, my: -66, ho: 1.2, jw: 0.9 } }, { t: 96, r: {}, ease: easeInOut }],
  },
};
Object.assign(BOOK, {
  // its head low, drawn right back and level, hood shut, mouth shut: all of its neck behind the point of its nose (perilous)
  dart: {
    hit: 54, next: 999, end: 108, dmg: 20, peril: 'thrust', reach: 112, box: { ox: 30, oy: -56, w: 124, h: 34 }, frames: 5, kbx: 260, kby: -120,
    pinned: { hx: 122, hy: -9, ha: 0.12, mx: 44, my: -40, ho: 0.5, jw: 0.7, co: 5, tl: -84, tu: 26 },
    keys: [
      { t: 0, r: {} }, { t: 22, r: { hx: -30, hy: -58, ha: 0, mx: -58, my: -40, ho: 0.45, jw: 0, co: 4, tl: -84, tu: 8 }, ease: easeInOut }, { t: 34, r: { hx: -38, hy: -56, ha: 0, mx: -64, my: -38, ho: 0.4, jw: 0, co: 5, tl: -88, tu: 6 } }, { t: 39, r: { hx: -42, hy: -55, ha: 0, mx: -66, my: -38, ho: SHUT, jw: 0, co: 6, tl: -88, tu: 4 }, ease: easeInOut },
      { t: 48, r: { hx: -34, hy: -52, ha: 0.02, mx: -60, my: -40, ho: SHUT, co: 6, tl: -86, tu: 4 }, ease: easeInOut }, { t: 54, r: { hx: 144, hy: -38, ha: 0.03, mx: 50, my: -42, ho: SHUT, jw: 0.5, co: 1, tl: -60, tu: 18 }, ease: (k: number) => k * k }, { t: 68, r: { hx: 140, hy: -36, ha: 0.06, mx: 48, my: -42, ho: SHUT, jw: 0, co: 1, tl: -62, tu: 16 } }, { t: 108, r: {}, ease: easeInOut },
    ],
  },
  // the coils go slack and wide, and then they are round whatever stood by them (perilous: be gone)
  wring: {
    hit: 50, next: 999, end: 106, dmg: 15, peril: 'grab', reach: 60, box: { ox: -68, oy: -56, w: 136, h: 56 }, frames: 5, kby: -240,
    keys: [
      { t: 0, r: {} }, { t: 22, r: { hx: -8, hy: -136, ha: 0.34, mx: -20, my: -84, ho: 0.9, co: 12, tl: -96, tu: 6 }, ease: easeInOut }, { t: 30, r: { hx: -10, hy: -140, ha: 0.4, mx: -22, my: -86, ho: 0.95, co: 14, tl: -104, tu: 4 } }, { t: 35, r: { hx: -10, hy: -138, ha: 0.44, mx: -22, my: -86, ho: SHUT, co: 14, tl: -106, tu: 2 }, ease: easeInOut },
      { t: 44, r: { hx: -4, hy: -128, ha: 0.6, mx: -24, my: -78, ho: SHUT, co: 13, tl: -90, tu: 2 }, ease: easeInOut }, { t: 50, r: { hx: 26, hy: -84, ha: 0.7, mx: -20, my: -66, ho: SHUT, co: -12, tl: -52, tu: 30, jw: 0.6 }, ease: (k: number) => k * k }, { t: 66, r: { hx: 24, hy: -88, ha: 0.6, mx: -22, my: -66, ho: 0.3, co: -10, tl: -56, tu: 26 } }, { t: 106, r: {}, ease: easeInOut },
    ],
  },
  // its throat full, its head down and across the floor: and the floor smokes where it has breathed
  fume: {
    hit: 54, next: 999, end: 122, dmg: 0, reach: 400, box: { ox: 0, oy: 0, w: 1, h: 1 },
    keys: [{ t: 0, r: {} }, { t: 24, r: { hx: -20, hy: -120, ha: -0.7, mx: -44, my: -66, ho: 1.3, jw: 0, co: 4 }, ease: easeInOut }, { t: 42, r: { hx: -24, hy: -122, ha: -0.8, mx: -46, my: -66, ho: 1.35, jw: 0.1, co: 5 } }, { t: 54, r: { hx: 62, hy: -58, ha: 0.5, mx: 4, my: -80, ho: 1.1, jw: 1, co: 0 }, ease: (k: number) => k * k }, { t: 84, r: { hx: 84, hy: -46, ha: 0.26, mx: 20, my: -74, ho: 1.1, jw: 1, co: 0 } }, { t: 122, r: {}, ease: easeInOut }],
  },
} as Record<string, BeastBlow<Rig>>);
const DIVE = 34, BOIL = 46;
const SCALE = '#2d5a4a', SCALE_DARK = '#16322f', SCALE_LIT = '#6fae86', BAND = '#e8d9a0', BELLY = '#f0dfae', BELLY_DARK = '#b79a62', HOOD = '#a8332b', GEM = '#8ff5e2', GOLD_ = '#d9a648', GOLD_D = '#7a5220';

/**
 * Kalinga, of the drowned temple: a king cobra as thick as a man, with somebody's jewel in its brow.
 *
 * It has no feet to read. It has a hood: open, it is thinking; and a third of a second before anything of its lands, the
 * hood shuts.
 *   - the bite, and sometimes a second, quicker one: deflect;
 *   - as high as it can stand, and down across half the ring: deflect, or be behind it. It lies there a good while;
 *   - its head goes down and its tail comes round along the floor (perilous): jump;
 *   - its head low and drawn right back, level, the hood shut long before its time (perilous): step on it;
 *   - from far off it spits: three. Send them back;
 *   - it breathes along the floor, and the floor smokes for a while: that is no place to stand;
 *   - live among its coils, and they open, and close (perilous): dash out. And there are times when the very air
 *     round it is venom: then stay at arm's length, or keep turning its blows.
 * Its second life is the water's: the temple bell rings, the ring fills, and it goes under. Where the water boils is
 * where it comes up.
 */
export class Kalinga extends Beast<Rig> {
  private lift = 0; private below = 0; private since = 0; private to = 0; private floor: number; private tongue = 0;
  constructor(x: number, y: number) {
    super(x, y, 64, 92, 'Kalinga', 440, 2, STAND); this.floor = y; this.cry = 'hiss'; this.vitalityMult = 0.36; this.calm = 0.7; this.reel = 40; this.postureMax = 430; this.postureRegen = 23; this.postureDelay = 55;
    this.book = BOOK; this.strings = [{ blows: ['bite'], near: 1, far: 0.9 }, { blows: ['bite', 'again'], near: 1, far: 0.8 }, { blows: ['tail'], near: 0.8, far: 0.4 }, { blows: ['dart'], near: 0.7, far: 1 }, { blows: ['fell'], near: 0.7, far: 0.9 }];
    this.shove = 'wring'; this.breath = 'venom'; this.breathR = 96; this.askew = 0.5; this.want = 112; this.span = 184; this.farAt = 128; this.speed = 66; this.mass = 0; this.markLift = 40; this.killScale = 1; this.groundTell = true; this.pinName = 'Head Pinned'; this.pinReach = 74;
  }
  hurtbox(): Rect { const f = this.facing, h = { x: this.cx + f * this.rig.hx, y: this.feetY + this.rig.hy }, lo = Math.min(this.x, h.x - 16), hi = Math.max(this.x + this.w, h.x + 16), top = Math.max(this.feetY - 124, Math.min(this.feetY - 44, h.y - 14)); return this.below > 0.7 ? { x: this.x, y: this.feetY + 40, w: 1, h: 1 } : { x: lo, y: top, w: hi - lo, h: this.feetY - top }; }
  receiveHit(hb: Hitbox, w: World): HitResult { return this.below > 0.5 ? 'immune' : super.receiveHit(hb, w); }
  private pool(w: World) { return coastOf(w)?.pool('Kalinga') ?? null; }
  protected turned(w: World) {
    this.pool(w)?.send(1); sfx.play('bell', 1); this.calm = 0.45; this.strings = [{ blows: ['bite', 'again'], near: 1.1, far: 0.9 }, { blows: ['bite', 'again', 'again'], near: 0.8, far: 0.6 }, { blows: ['tail'], near: 0.5, far: 0.4 }, { blows: ['dart'], near: 0.6, far: 1 }, { blows: ['fell'], near: 0.7, far: 0.9 }, { blows: ['again', 'tail'], near: 0.5, far: 0.2 }, { blows: ['again', 'dart'], near: 0.5, far: 0.5 }];
  }
  update(w: World) { // it rises with the water
    const p = this.pool(w), up = p && p.k > 0.02 ? Math.max(0, this.floor - (p.y + 16)) : 0; if (p || !this.gravity) { this.lift = up; this.gravity = up <= 0 && !p; if (!this.gravity) { this.vy = 0; this.grounded = true; this.y = this.floor - this.h - up; } } super.update(w); this.tongue++;
  }
  threat(): Threat | null { if (this.state === 'boil') return { in: BOIL + 30 - this.t, answer: 'deflect' }; return this.state === 'blow' && (this.blowName === 'spit' || this.blowName === 'fume') ? null : super.threat(); }
  protected fancy(w: World, adx: number): boolean {
    this.since++; const wet = this.lift > 40;
    if (this.phase === 2 && wet && this.since > 150 && Math.random() < 0.05) { this.since = 0; this.setState('dive'); return true; }
    if (adx > 176 && Math.random() < 0.06) { this.start(['spit']); return true; } if (this.since > 90 && adx > 90 && Math.random() < 0.012 && !w.actors.some((a) => a instanceof Fume)) { this.since = 40; this.start(['fume']); return true; } return false;
  }
  think(w: World) { if (!['dive', 'swim', 'boil'].includes(this.state)) this.below = Math.max(0, this.below - 0.075); super.think(w); }
  protected own(w: World): boolean {
    const p = w.player, top = this.feetY - 14, foam = (n: number, s = 30) => { for (let i = 0; i < n; i++) w.particles.spawn({ type: 'drop', x: this.cx + rand(-s, s), y: top, vx: rand(-60, 60), vy: rand(-150, -40), life: 0.5, size: 1.6, color: '#c9fff2', grav: 480 }); };
    switch (this.state) {
      case 'dive': this.vx = 0; this.below = clamp(this.t / DIVE, 0, 1); if (this.t === 6) { splash(w, this.cx, top, 2); this.voice(0.7); } if (this.t >= DIVE) { const c = coastOf(w)?.fight?.def, side = Math.random() < 0.7 ? Math.sign(p.cx - this.cx) || 1 : Math.sign(this.cx - p.cx) || 1; let x = p.cx + side * 112; if (c && (x < c.x0 + 60 || x > c.x1 - 60)) x = p.cx - side * 112; this.to = x; this.setState('swim'); } return true;
      case 'swim': { this.below = 1; const d = this.to - this.cx; this.facing = Math.sign(d) || this.facing; this.vx = clamp(d * 5, -300, 300); if (this.t % 3 === 0) foam(1, 16); if (this.t % 12 === 0) sfx.play('bubble', 0.5); if ((this.t > 26 && Math.abs(d) < 8) || this.t > 100) this.setState('boil'); return true; }
      case 'boil': this.vx = 0; this.below = 1; this.facePlayer(w); if (this.t % 2 === 0) foam(1 + Math.round(this.t / 16), 34); if (this.t % 10 === 0) sfx.play('bubble', 0.9); if (this.t >= BOIL) { splash(w, this.cx, top, 2.4); foam(24, 40); w.camera.addTrauma(0.35); this.voice(1); this.start(['again']); this.hold = 0; } return true;
    }
    return false;
  }
  protected hurt(w: World, b: BeastBlow<Rig>) { if (this.blowName !== 'spit' && this.blowName !== 'fume') super.hurt(w, b); }
  protected opens() { return this.blowName !== 'fume'; }
  protected during(w: World, n: string, t: number) {
    const b = this.current; if (t === 6) this.voice(0.6); if (t === b.hit - STEP + 1 && n !== 'spit' && n !== 'fume') sfx.play('cloth', 1.2);
    if (n === 'fume' && t >= b.hit && t <= b.hit + 24 && (t - b.hit) % 8 === 0) { const i = (t - b.hit) / 8; w.actors.push(new Fume(this, this.cx + this.facing * (74 + i * 34), this.feetY - (this.lift > 20 ? 16 : 0))); if (!i) sfx.play('hiss', 1.2); }
    if (n === 'spit' && (t === b.hit || t === b.hit + 9 || t === b.hit + 18)) {
      const p = w.player, i = (t - b.hit) / 9, x = this.cx + this.facing * 52, y = this.feetY - 104, T = clamp(Math.abs(p.cx - x) / 300, 0.42, 1.05), q = new Projectile('venom', x, y, (p.cx + (i - 1) * 34 - x) / T, (p.cy - y) / T - 210 * T, 'enemy', 13, this, 7, 150); w.projectiles.push(q); sfx.play('hiss', 1); sfx.play('splash', 0.4);
    }
  }
  protected lands_(w: World, n: string) {
    const f = this.facing, x = this.cx + f * 100, y = this.feetY;
    if (n === 'wring') { sfx.play('bite', 0.8); sfx.play('slam', 0.7); w.camera.addTrauma(0.35); for (const d of [-1, 1]) w.particles.dust(this.cx + d * 62, y, 10, -d); } else if (n === 'fume') w.camera.addTrauma(0.1);
    else if (n === 'fell') { sfx.play('slam', 1.3); w.camera.addTrauma(0.6); w.time.stop(4); if (this.lift > 20) splash(w, x, y - 14, 2.6); else { for (const q of [40, 80, 130]) w.particles.dust(this.cx + f * q, y, 9, f); w.particles.stones(x, y - 2, 14, '#3b5a58'); } }
    else if (n === 'tail') { sfx.play('sandRake', 0.8); if (this.lift > 20) splash(w, x, y - 14, 1.6); else w.particles.dust(x, y, 14, f); w.fx.push(new CustomFx(0.24, (c, k) => { c.save(); c.globalAlpha *= 1 - k; c.strokeStyle = '#d9f5e4'; c.lineWidth = 8 * (1 - k) + 1; c.beginPath(); c.ellipse(this.cx + f * 60, y - 6, 100 + 10 * k, 11, 0, 0, Math.PI); c.stroke(); c.restore(); })); }
    else if (n !== 'spit') { sfx.play('bite', 1); w.camera.addTrauma(0.2); if (this.lift <= 20) w.particles.dust(x, y, 6, f); }
  }
  postureBreak(w: World) { this.below = 0; super.postureBreak(w); if (this.phase === 1 && this.hp > 1) return; void TextPop; }
  protected rest(mode: string): Rig {
    const s = Math.sin(this.clock * 0.045), q = Math.sin(this.clock * 0.03), glide = Math.min(1, this.pace) * Math.sin(this.walk / 14);
    if (mode === 'broken') return { ...STAND, hx: 58 + s, hy: -13 - s, ha: 0.24, mx: 18, my: -48 + s * 2, ho: 0.3 + 0.08 * s, jw: 0.35, co: 8, tl: -78, tu: 3 };
    if (mode === 'dead') return { ...STAND, hx: 96, hy: -7, ha: 0.1, mx: 40, my: -16, ho: 0.12, jw: 0.6, co: 12, tl: -86, tu: 1 };
    if (mode === 'stagger') { const k = Math.max(0, 1 - this.t / 60), j = Math.sin(this.t * 0.33) * k; return { ...STAND, hx: -30 + j * 16, hy: -96 + j * 5, ha: -0.5 + j * 0.4, mx: -46, my: -62, ho: 0.5 + j * 0.3, jw: 0.6, co: 5 }; }
    if (mode === 'rise') { const k = clamp((this.t - 8) / 34, 0, 1), u = easeInOut(k); return { ...STAND, hx: lerp(58, 6, u), hy: lerp(-13, -158, u), ha: lerp(0.24, -0.6 * (this.t < 60 ? 1 : 0.4), u), mx: lerp(18, -20, u), my: lerp(-48, -88, u), ho: lerp(0.3, 1.25, u), jw: k > 0.8 ? 1 : 0.3, co: lerp(8, -6, u) }; }
    return { ...STAND, hx: 20 + q * 7 + glide * 6, hy: -112 + s * 3 + this.lift * 0.05, ha: 0.12 + s * 0.05, mx: -26 - q * 6 - glide * 6, my: -66 + s * 2, ho: 1 + s * 0.05, tl: -66 + s * 5, tu: 14 + q * 8 };
  }
  // ───────────────────────────────────────────── drawing
  mount = 'plunge' as const;
  /** its head, or the topmost of its coils */
  perches() {
    if (this.below > 0.2) return []; const r = this.rig, S = this.stage(null as never, (k) => k, 0.12), h = S.at(p3(r.hx - Math.cos(r.ha) * 14, r.hy - Math.sin(r.ha) * 14 + this.sag * 1.6)), y = r.co > -2 ? -40 + r.co * 0.9 : -26 + r.co * 0.6;
    return [{ x: this.cx + h.x, y: this.feetY + h.y - 15, r: 22 }, { x: this.cx, y: this.feetY + y - 14, r: 34 }];
  }
  onMounted(w: World) { this.press(3); this.voice(1); this.douse(260); void w; }
  drawBody(ctx: C, fx: number, fy: number, c: Col) {
    const r = this.rig, wet = this.lift > 20; if (this.below >= 0.98) return;
    if (this.below <= 0) this.drawBreath(ctx, fx, fy);
    if (this.below > 0) { ctx.save(); ctx.beginPath(); ctx.rect(fx - 260, fy - 320, 520, 312); ctx.clip(); fy += this.below * 150; }
    const sway = Math.sin(this.clock * 0.05) * 1.2, base = { x: 2, y: -24 + r.co * 0.5 + this.sag * 0.4 }, neck: P3[] = [], N = 18;
    const h = { x: r.hx - Math.cos(r.ha) * 14, y: r.hy - Math.sin(r.ha) * 14 + this.sag * 1.6 + (this.shaken > 0.05 ? Math.sin(this.clock * 1.1) * 3 * this.shaken : 0) };
    for (let i = 0; i <= N; i++) { const k = i / N, a = (1 - k) ** 3, b = 3 * k * (1 - k) ** 2, d = 3 * k * k * (1 - k), e = k ** 3, m2 = { x: h.x - 26 * Math.cos(r.ha), y: h.y - 26 * Math.sin(r.ha) + 8 }; neck.push(p3(a * base.x + b * r.mx + d * m2.x + e * h.x, a * base.y + b * r.my + d * m2.y + e * h.y, Math.sin(k * Math.PI) * 7 * Math.sin(this.clock * 0.026))); }
    if (this.below <= 0 && !wet) this.ground(ctx, fx, fy, 88, 0.5);
    const S = (g: C, tone: Tone) => this.stage(g, tone, 0.12), front = Math.sign(r.tl) > 0, low = r.hy > -30;
    const low_ = [195, Math.max(96, 40 + r.tu * 1.4), 40], P0 = this.stage(ctx, (k) => k, 0.12), qs = neck.map((q) => P0.at(q)), xs = qs.map((q) => q.x), ys = qs.map((q) => q.y), x0 = Math.min(...xs) - 62, x1 = Math.max(...xs) + 62, hq = P0.at(p3(h.x, h.y)), tall = [(x1 - x0) / 2, 62 - Math.min(...ys), 40, (x0 + x1) / 2], top = [66, 62 - hq.y, hq.y + 56, hq.x];
    this.part(0, ctx, fx, fy, c, low_, (g, tone) => { if (!front) this.tail(S(g, tone)); this.coil(g, tone, 0, -10 + r.co * 0.2, 58, 14, true); this.coil(g, tone, 2 + sway, -26 + r.co * 0.6, 45, 13, true); if (r.co > -2) this.coil(g, tone, 0 - sway, -40 + r.co * 0.9, 31, 11, true); });
    const upper = () => { this.part(1, ctx, fx, fy, c, tall, (g, tone) => { const s = S(g, tone); this.hood(s, neck, true); this.trunk(s, neck); this.hood(s, neck, false); }, '#d9ffe4'); };
    const coils = () => { this.part(2, ctx, fx, fy, c, low_, (g, tone) => { if (r.co > -2) this.coil(g, tone, 0 - sway, -40 + r.co * 0.9, 31, 11, false); this.coil(g, tone, 2 + sway, -26 + r.co * 0.6, 45, 13, false); this.coil(g, tone, 0, -10 + r.co * 0.2, 58, 14, false); if (front) this.tail(S(g, tone)); }); };
    if (low) { coils(); upper(); } else { upper(); coils(); } // (its neck comes up out of the middle of them, and falls over them)
    let gem: Vec = h; this.part(3, ctx, fx, fy, c, top, (g, tone) => { const s = S(g, tone); gem = this.skull(s, h); }, '#eaffdc');
    if (c('#123456') === '#123456' && !this.dead) glow(ctx, fx + gem.x, fy + gem.y, 36, '130,255,230', this.state === 'broken' ? 0.25 : 0.5 + 0.15 * Math.sin(this.clock * 0.08));
    if (this.below > 0) ctx.restore();
  }
  /** A loop of it lying on the ground: the far half, or the near one with its belly plates. What is on it goes round as it turns. */
  private coil(g: C, tone: Tone, x: number, y: number, rx: number, th: number, far: boolean) {
    const ry = rx * 0.24; g.lineCap = 'butt'; const arc = (w: number, col: string, dy = 0) => { g.strokeStyle = tone(col); g.lineWidth = w; g.beginPath(); g.ellipse(x, y + dy, rx, ry, 0, far ? Math.PI * 0.98 : -0.06, far ? Math.PI * 2.02 : Math.PI + 0.06); g.stroke(); };
    arc(th * 2 - 3, '#081618'); if (form.sil) { g.lineCap = 'round'; return; } arc(th * 2 - 6, far ? '#17332f' : SCALE_DARK); if (far) { arc(th * 1.1, '#23483d', -th * 0.18); arc(th * 0.4, '#34614f', -th * 0.42); g.lineCap = 'round'; return; }
    arc(th * 1.45, '#1f463b', -th * 0.12); arc(th * 1.05, SCALE, -th * 0.24); arc(th * 0.6, '#47806a', -th * 0.38); arc(th * 0.22, '#9fd8ac', -th * 0.52);
    arc(th * 0.56, '#8c7444', th * 0.56); arc(th * 0.3, '#d9c48f', th * 0.46); g.lineCap = 'round'; const spin = this.yaw + this.walk * 0.03;
    for (let i = 0; i < 28; i++) { const a = (((i / 28) * Math.PI * 2 + spin) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2); if (a > Math.PI - 0.06 || a < 0.06) continue; const c = Math.cos(a), q = Math.sin(a), px = x + c * rx, py = y + q * ry, s = 0.35 + 0.65 * q; line(g, [{ x: px, y: py + th * 0.32 }, { x: px + c * 2, y: py + th * 0.8 }], tone('#6f5a34'), 1.1);
      if (i % 4 === 0) { const p = [{ x: px - 4 * s - c * 2, y: py - th * 0.76 }, { x: px + 1, y: py - th * 0.2 }, { x: px + 2 * s + c * 2, y: py + th * 0.3 }]; line(g, p, tone('#8f8255'), 6 * s); line(g, p.slice(0, 2), tone(BAND), 4 * s); } else line(g, [{ x: px - 3 * s, y: py - th * 0.42 }, { x: px, y: py - th * 0.2 }, { x: px + 3 * s, y: py - th * 0.42 }], tone(i % 2 ? '#8cc6a0' : '#2f6350'), 1); }
  }
  private tail(S: Stage) {
    const r = this.rig, s = Math.sin(this.clock * 0.09) * 3, d = Math.sign(r.tl) || -1, p: P3[] = []; for (let i = 0; i <= 12; i++) { const k = i / 12; p.push(p3(lerp(d * 26, r.tl, k), -9 - Math.sin(k * Math.PI) * 5 - k * k * r.tu + s * k * k, 14 * Math.sin(k * Math.PI) * (d > 0 ? 1 : -1))); }
    const W = (i: number) => lerp(12, 2.2, Math.pow(i / 12, 0.85)); S.mass('#081618', [[SCALE, S.chain(p, W)]]); for (let i = 1; i < 12; i++) { const q = S.at(p[i]), w = W(i); line(S.g, [{ x: q.x - 1, y: q.y - w * 0.8 }, { x: q.x + 1, y: q.y }], S.tone(i % 2 ? BAND : SCALE_LIT), i % 2 ? 2.4 : 1); }
  }
  /** along the neck at i: the place, the way it goes, and which way its throat looks */
  private frame(n: P3[], i: number) { const a = n[Math.max(0, i - 1)], b = n[Math.min(n.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, d = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; return { p: n[i], d, t: p3(-d.y, d.x, 0) }; }
  private trunk(S: Stage, n: P3[]) {
    const N = n.length - 1, W = (i: number) => lerp(19, 11, Math.pow(i / N, 0.8)), g = S.g; S.mass('#081618', [[SCALE, S.chain(n, W)]]);
    if (form.sil) return;
    // its throat, plated, on the side of it that looks ahead: seen edge on from the side, full on from before
    const b: Vec[] = [], half: number[] = []; for (let i = 0; i <= N; i++) { const f = this.frame(n, i), k = S.shows(f.t), w = W(i), edge = Math.sqrt(Math.max(0, 1 - k * k)); const q = S.at(p3(f.p.x + f.t.x * w * 0.62, f.p.y + f.t.y * w * 0.62, f.p.z)); b.push(q); half.push(w * (0.42 + 0.36 * Math.max(0, k)) * (0.8 + 0.2 * edge)); }
    fillWith(g, S.tone(BELLY_DARK), () => tube(g, b, (i) => half[i] + 1)); fillWith(g, S.tone(BELLY), () => tube(g, b, (i) => half[i]));
    for (let i = 1; i < N; i++) { const a = b[i], c = b[i + 1], d = norm({ x: c.x - a.x, y: c.y - a.y }), w = half[i] * 0.94; for (const h of [0, 0.5]) line(g, [{ x: lerp(a.x, c.x, h) - d.y * w, y: lerp(a.y, c.y, h) + d.x * w }, { x: lerp(a.x, c.x, h) + d.x * 1.6, y: lerp(a.y, c.y, h) + d.y * 1.6 + 1 }, { x: lerp(a.x, c.x, h) + d.y * w, y: lerp(a.y, c.y, h) - d.x * w }], S.tone('#a58a56'), 0.9); }
    for (let i = 1; i < N; i += 1) { const f = this.frame(n, i), w = W(i), q = S.at(p3(f.p.x - f.t.x * w * 0.6, f.p.y - f.t.y * w * 0.6, f.p.z)), v = S.at(p3(f.p.x - f.t.x * w * 0.96, f.p.y - f.t.y * w * 0.96, f.p.z)); if (Math.hypot(v.x - q.x, v.y - q.y) < 2) continue; line(g, [v, q], S.tone(i % 3 ? SCALE_LIT : BAND), i % 3 ? 1 : 3); }
  }
  /**
   * The hood is a cloak spread out sideways: from the side its near half hides the neck and the far half stands behind it;
   * from before, all of it. `back`: the half that is further off, and what is behind the neck.
   */
  private hood(S: Stage, n: P3[], back: boolean) {
    const o = clamp(this.rig.ho, 0, 1.4), N = n.length - 1, idx = [6, 8, 10, 12, 14, 16, N].map((v) => Math.min(N, v)), w = [10, 26, 40, 46, 41, 26, 10].map((v) => lerp(9, v, o)), g = S.g, tone = S.tone;
    for (const s of [-1, 1]) {
      const near = s * S.c > 0; if (Math.abs(S.c) > 0.3 ? near === back : !back) continue; const at = (q: number, m: number, fwd = 0) => { const f = this.frame(n, idx[q]); return S.at(p3(f.p.x - f.t.x * (3 - fwd - 5 * m * m * o), f.p.y - f.t.y * (3 - fwd - 5 * m * m * o), f.p.z + s * w[q] * m)); };
      const edge = (m: number) => idx.map((_, q) => at(q, m)), mid = idx.map((_, q) => at(q, 0)), sheet = (m: number, x = 0) => smoothClosed(g, [...edge(m).map((v) => ({ x: v.x + x * Math.sign(v.x - mid[3].x || 1), y: v.y })), ...mid.slice().reverse()], 0.9);
      fillWith(g, tone('#081618'), () => sheet(1.05, 1.2)); if (form.sil) continue; fillWith(g, tone(near ? SCALE : SCALE_DARK), () => sheet(1));
      const inside = S.s > 0.2; if (inside) { fillWith(g, tone('#c9b06a'), () => sheet(0.86)); fillWith(g, tone(HOOD), () => sheet(0.8)); } else fillWith(g, tone('#3c7560'), () => sheet(0.8)); if (o < 0.35) continue; // (its lining shows from before, its scales from behind)
      for (let q = 1; q < 6; q++) line(g, [at(q, 0.2), at(q, 0.52, 1), at(q, 0.8)], tone(inside ? '#6e1d1d' : SCALE_LIT), 1.4);
      const e = at(3, 0.46, 1), f = at(3, 0.8), v = at(3, 0.12), rx = clamp(Math.abs(f.x - v.x) * 0.3, 2.4, 10) * Math.min(1, o); fillWith(g, tone('#3a1216'), () => ellipse(g, e.x, e.y, rx + 1.5, 9.4 * Math.min(1, o))); fillWith(g, tone(BAND), () => ellipse(g, e.x, e.y, rx, 7.8 * Math.min(1, o))); fillWith(g, tone('#1a1012'), () => ellipse(g, e.x, e.y, rx * 0.66, 5.2 * Math.min(1, o))); fillWith(g, tone(GOLD_), () => ellipse(g, e.x, e.y, rx * 0.3, 2.4)); // an eye on each side of it, that does not shut
    }
  }
  /** its head, all the way round. Gives back where its jewel is */
  private skull(S: Stage, h: Vec): Vec {
    const j = this.rig.jw, a = this.rig.ha, ca = Math.cos(a), sa = Math.sin(a), g = S.g, tone = S.tone, shut = this.state === 'broken' || !!this.slain || this.dead, dark = '#081618';
    /** in its own head: f forward, u down, z out of its side */
    const H = (f: number, u: number, z = 0) => p3(h.x + f * ca - u * sa, h.y + f * sa + u * ca, z), J = (f: number, u: number, z = 0) => { const b = j * 0.72, cb = Math.cos(b), sb = Math.sin(b); return H(-4 + f * cb - u * sb, 5 + f * sb + u * cb, z); }, N3 = (f: number, u: number, z: number) => p3(f * ca - u * sa, f * sa + u * ca, z);
    if (!shut && this.tongue % 96 < 26 && j < 0.4) { const l = Math.sin((this.tongue % 96) / 26 * Math.PI) * 19, q = Math.sin(this.tongue * 0.9) * 2, t = S.at(H(27 + l, 7 + q)), b = S.at(H(24, 5)), u = l * 0.12 * S.s * 6; line(g, [b, { x: t.x, y: t.y + u }], tone('#c02a3a'), 1.6); for (const s of [-1, 1]) line(g, [{ x: t.x, y: t.y + u }, { x: t.x + S.c * 5 + s * S.s * 4, y: t.y + u + 3 + s * 2 * S.c }], tone('#c02a3a'), 1.2); }
    // the lower jaw, and what is inside
    S.mass(dark, [[BELLY_DARK, S.limb(J(-4, 3), J(22, 1), 7.4, 4.6)], [BELLY, S.limb(J(-2, 5), J(22, 3), 6, 3.4)]]); if (j > 0.15) { S.fill('#5e1420', S.limb(J(0, 0), J(20, -1), 6, 3.4)); S.fill('#c2454f', S.limb(J(2, 0.5), J(16, 0), 3, 1.8)); }
    // the skull: broad at the cheeks, blunt before
    S.mass(dark, [[SCALE, S.ball(H(-3, -3), [15, 11.4, 14], a)], [SCALE, S.limb(H(2, -4), H(21, -1), 11, 7.4)], [SCALE, S.ball(H(24, 0), [7, 5.6, 8], a)]]); S.fill('#3f7a63', S.ball(H(2, -9), [13, 5, 9.4], a));
    for (const z of [-1, 1]) if (S.shows(N3(0.35, 0.1, z)) > -0.1) S.fill(BAND, S.limb(H(-6, 4, z * 9), H(22, 4, z * 5), 2.6, 2)); { const k = S.shows(N3(1, 0.1, 0)); if (k > 0.3) S.fill(BAND, S.ball(H(27, 4), [2.4, 2.2, 6.4])); }
    if (j > 0.2) for (const z of [-1, 1]) { const f = S.at(H(22, 4, z * 5.4)), t = S.at(H(20, 4 + 13 * Math.min(1, j + 0.2), z * 4.6)); fillWith(g, tone('#fff6dc'), () => { g.moveTo(f.x - 2.3, f.y); g.quadraticCurveTo(f.x + S.c * 2, lerp(f.y, t.y, 0.6), t.x, t.y); g.quadraticCurveTo(f.x + 2 + S.c * 2.4, lerp(f.y, t.y, 0.5), f.x + 2.3, f.y); g.closePath(); }); }
    for (const z of [-1, 1]) { const n = N3(0.5, -0.25, z), k = S.shows(n); if (k < 0.06) continue; const p = S.at(H(11, -5, z * 10)), w = 0.35 + 0.65 * k; // its eyes: one from the side, both of them from before
      fillWith(g, tone('#120c10'), () => ellipse(g, p.x, p.y, 5.8 * w, 4.6, 0.2 * S.c)); if (shut) { line(g, [{ x: p.x - 4 * w, y: p.y }, { x: p.x + 4 * w, y: p.y + 1 }], tone(BAND), 1.4); } else { fillWith(g, tone('#ffc23e'), () => ellipse(g, p.x, p.y, 4.7 * w, 3.6, 0.2 * S.c)); fillWith(g, tone('#120c10'), () => ellipse(g, p.x + S.c * 0.9, p.y, 1.1 * w, 3.3)); fillWith(g, tone('#fff'), () => circle(g, p.x - 1.4 * w, p.y - 1.4, 0.9)); }
      const b1 = S.at(H(1, -10, z * 9)), b2 = S.at(H(12, -10.4, z * 9.4)), b3 = S.at(H(21, -5.4, z * 6)); line(g, [b1, b2, b3], tone(dark), 4.4); line(g, [b1, b2, b3], tone(SCALE_LIT), 2.4); }
    for (const z of [-1, 1]) if (S.shows(N3(1, -0.4, z * 0.5)) > 0.1) { const p = S.at(H(28.6, -2.4, z * 3)); fillWith(g, tone('#120c10'), () => ellipse(g, p.x, p.y, 1.2, 0.9)); }
    // somebody's crown, grown into its brow
    const at = (f: number, u: number, z = 0) => S.at(H(f, u, z)); for (const z of [1, -1]) { const q = [at(-12, -9, z * 9), at(-13, -19, z * 8), at(-8, -13, z * 5)]; fillWith(g, tone(GOLD_D), () => smoothClosed(g, q, 0.5)); }
    const crown = (e: number) => smoothClosed(g, [at(-9 - e, -9, 8 + e), at(-4, -18 - e, 6), at(2, -26 - e * 1.6, 0), at(7, -19 - e, -5), at(12 + e, -9.4, -7 - e), at(12 + e, -8, 6 + e), at(2, -8.4, 10 + e)], 0.6); fillWith(g, tone(GOLD_D), () => crown(1.5)); fillWith(g, tone(GOLD_), () => crown(0)); const jw = at(7, -15.5, 0); fillWith(g, tone('#1d5f5c'), () => ellipse(g, jw.x, jw.y, 4.2, 5)); fillWith(g, tone(GEM), () => ellipse(g, jw.x - 0.3, jw.y - 0.5, 3, 3.8)); fillWith(g, tone('#fff'), () => circle(g, jw.x - 1.1, jw.y - 2, 1.1));
    return jw;
  }
}
