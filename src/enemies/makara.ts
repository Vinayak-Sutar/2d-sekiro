import { Rect, Vec, clamp, easeInOut, easeOutCubic, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { moveX } from '../physics/collide';
import { CustomFx } from '../render/fx';
import { capsule, circle, ellipse, smoothClosed, tube } from '../character/shapes';
import { fillWith, line, norm } from '../character/warrior';
import { coastOf } from '../coast/coast';
import { splash } from '../coast/sea';
import { Surge, surges } from '../coast/surge';
import type { Hitbox } from '../combat/hitbox';
import type { World } from '../world';
import type { Threat } from './champion';
import type { Col, HitResult } from './enemy';
import { Beast, BeastBlow, C, Tone } from './beast';
import { Projectile } from './projectile';
import { P3, Stage, p3 } from '../render/body3';
import { form } from '../render/solid';

type Four = [number, number, number, number]; type Two = [number, number]; interface Head { x: number; y: number; a: number }
/** px from the middle of its feet, facing right; the trunk's angles as the elephant's: 0 hangs down, + is forward. tb: how its tail lies (0 behind, 1 swept round in front) */
interface Rig { tilt: number; dy: number; hx: number; hy: number; hr: number; jw: number; tr: Four; nf: Two; ff: Two; tb: number; tu: number }
const STAND: Rig = { tilt: 0, dy: 0, hx: 0, hy: 0, hr: 0, jw: 0.1, tr: [1.1, 0.7, 1.2, 2.3], nf: [40, 0], ff: [54, 0], tb: 0, tu: 1 };
const HIGH: Four = [2.0, 2.7, 3.1, 3.7], ROLL: Four = [2.0, 3.2, 4.4, 5.4], DOWN: Four = [1.3, 1.1, 0.9, 0.8], AIM: Four = [1.7, 1.75, 1.7, 1.6];
const snap = (hit: number, next: number, end: number, dmg: number): BeastBlow<Rig> => ({
  hit, next, end, dmg, reach: 96, box: { ox: 38, oy: -84, w: 92, h: 76 },
  keys: [
    { t: 0, r: {} }, { t: Math.max(6, hit - 34), r: { hx: -14, hy: -6, hr: -0.16, jw: 0.8, tr: ROLL, tilt: -0.05, dy: 3 }, ease: easeInOut }, { t: hit - 20, r: { hx: -18, hy: -7, hr: -0.2, jw: 0.95, tr: ROLL, tilt: -0.06, dy: 4 } },
    { t: hit - 10, r: { hx: -14, hy: -4, hr: -0.14, jw: 1, tr: ROLL, tilt: -0.04, dy: 2, nf: [54, 16] }, ease: easeInOut }, { t: hit - 5, r: { hx: 0, hy: 0, hr: 0, jw: 1, tr: ROLL, tilt: 0.02, dy: 3, nf: [62, 0] }, ease: easeInOut },
    { t: hit, r: { hx: 32, hy: 14, hr: 0.16, jw: 0, tr: ROLL, tilt: 0.07, dy: 5, nf: [62, 0] } }, { t: hit + 6, r: { hx: 28, hy: 16, hr: 0.2, jw: 0, tr: ROLL, tilt: 0.08, dy: 6, nf: [62, 0] }, ease: easeOutCubic }, { t: end, r: {}, ease: easeInOut },
  ],
});
const GULP_FROM = 26, GULP = 84;
const BOOK: Record<string, BeastBlow<Rig>> = {
  snap: snap(50, 66, 92, 22), again: snap(38, 54, 84, 18),
  // the trunk goes up like a mast, and comes down
  hammer: {
    hit: 60, next: 82, end: 112, dmg: 26, reach: 120, box: { ox: 44, oy: -76, w: 118, h: 76 }, crush: 2,
    keys: [
      { t: 0, r: {} }, { t: 24, r: { hx: -8, hy: -12, hr: -0.45, tr: HIGH, tilt: -0.1, dy: 2 }, ease: easeInOut }, { t: 40, r: { hx: -10, hy: -13, hr: -0.5, tr: HIGH, tilt: -0.12, dy: 2 } }, { t: 50, r: { hx: -8, hy: -14, hr: -0.5, tr: HIGH, tilt: -0.12, dy: 0, nf: [54, 18] }, ease: easeInOut },
      { t: 55, r: { hx: 2, hy: -6, hr: -0.3, tr: [1.9, 2.3, 2.6, 3.0], tilt: -0.02, dy: 2, nf: [62, 0] }, ease: easeInOut }, { t: 60, r: { hx: 20, hy: 16, hr: 0.1, tr: DOWN, tilt: 0.1, dy: 7, nf: [62, 0] } }, { t: 82, r: { hx: 18, hy: 16, hr: 0.12, tr: DOWN, tilt: 0.1, dy: 7, nf: [62, 0] } }, { t: 112, r: {}, ease: easeInOut },
    ],
  },
  // its hindquarters go round, and the fan of its tail comes along the ground after them (perilous)
  tail: {
    hit: 60, next: 999, end: 108, dmg: 22, peril: 'sweep', reach: 104, box: { ox: 0, oy: -24, w: 166, h: 24 }, frames: 6,
    keys: [
      { t: 0, r: {} }, { t: 24, r: { hx: -16, hy: 14, hr: 0.1, tr: ROLL, dy: 9, tilt: 0.06, tb: -0.25, tu: 0.2 }, ease: easeInOut }, { t: 40, r: { hx: -18, hy: 16, hr: 0.1, tr: ROLL, dy: 10, tilt: 0.07, tb: -0.32, tu: 0.1 } }, { t: 50, r: { hx: -18, hy: 12, hr: 0, tr: ROLL, dy: 7, tilt: 0.04, tb: -0.2, tu: 0, nf: [48, 14] }, ease: easeInOut },
      { t: 54, r: { hx: -20, hy: 6, hr: -0.1, tr: ROLL, dy: 6, tb: 0.2, tu: 0, nf: [52, 0] }, ease: easeInOut }, { t: 60, r: { hx: -20, hy: 2, hr: -0.14, tr: ROLL, dy: 4, tb: 1, tu: 0, nf: [52, 0] } }, { t: 70, r: { hx: -16, hy: 0, hr: -0.1, tr: ROLL, dy: 4, tb: 0.92, tu: 0.4, nf: [52, 0] }, ease: easeOutCubic }, { t: 108, r: {}, ease: easeInOut },
    ],
  },
  // all of its mouth, and the air goes into it: get out of the way of that, not under it (perilous)
  gulp: {
    hit: GULP, next: 999, end: 146, dmg: 27, peril: 'grab', reach: 90, box: { ox: 30, oy: -92, w: 84, h: 92 }, frames: 6,
    keys: [
      { t: 0, r: {} }, { t: 24, r: { hx: -14, hy: -4, hr: -0.24, jw: 1.5, tr: HIGH, dy: 4, tilt: -0.05 }, ease: easeInOut }, { t: GULP - 20, r: { hx: -18, hy: -4, hr: -0.28, jw: 1.65, tr: HIGH, dy: 6, tilt: -0.06 } }, { t: GULP - 10, r: { hx: -16, hy: -4, hr: -0.24, jw: 1.65, tr: HIGH, dy: 3, tilt: -0.04, nf: [54, 17] }, ease: easeInOut },
      { t: GULP - 5, r: { hx: 0, hy: 0, hr: -0.1, jw: 1.6, tr: HIGH, dy: 3, nf: [62, 0] }, ease: easeInOut }, { t: GULP, r: { hx: 36, hy: 18, hr: 0.16, jw: 0, tr: ROLL, dy: 7, tilt: 0.08, nf: [62, 0] } }, { t: GULP + 30, r: { hx: 26, hy: 24, hr: 0.3, jw: 0.2, tr: [0.8, 0.5, 0.6, 0.9], dy: 8, tilt: 0.09, nf: [60, 0] }, ease: easeInOut }, { t: 146, r: {}, ease: easeInOut },
    ],
  },
  // the trunk levelled, and the sea out of it: three
  spout: { hit: 48, next: 999, end: 104, dmg: 0, reach: 400, box: { ox: 0, oy: 0, w: 1, h: 1 }, keys: [{ t: 0, r: {} }, { t: 20, r: { hx: -8, hy: -4, hr: 0, tr: [1.0, 0.2, -0.4, -1.0], jw: 0, dy: 4 }, ease: easeInOut }, { t: 38, r: { hx: -10, hy: -4, hr: 0, tr: [1.2, 0.6, 0.2, -0.4], jw: 0, dy: 5 } }, { t: 48, r: { hx: 6, hy: -2, hr: 0, tr: AIM, jw: 0, dy: 2 }, ease: easeInOut }, { t: 78, r: { hx: 4, hy: -2, hr: 0, tr: AIM, jw: 0, dy: 2 } }, { t: 104, r: {}, ease: easeInOut }] },
  // up, and both hands down: the water runs away from it across the ring
  surf: { hit: 62, next: 999, end: 124, dmg: 24, reach: 90, box: { ox: 10, oy: -64, w: 96, h: 64 }, crush: 2, keys: [{ t: 0, r: {} }, { t: 28, r: { tilt: -0.42, dy: 2, hx: -6, hy: -10, hr: 0.1, jw: 0.8, tr: HIGH, nf: [44, 44], ff: [58, 54], tu: 0.2 }, ease: easeInOut }, { t: 42, r: { tilt: -0.46, dy: 2, hx: -6, hy: -10, hr: 0.12, jw: 0.9, tr: HIGH, nf: [46, 46], ff: [60, 56], tu: 0.2 } }, { t: 52, r: { tilt: -0.54, dy: 0, hx: -8, hy: -12, hr: 0.2, jw: 1, tr: HIGH, nf: [54, 66], ff: [66, 74], tu: 0 }, ease: easeInOut }, { t: 62, r: { tilt: 0.12, dy: 9, hx: 8, hy: 12, hr: 0.14, jw: 0.2, tr: DOWN, nf: [50, 0], ff: [64, 0] }, ease: (k) => k * k }, { t: 92, r: { tilt: 0.1, dy: 8, hx: 6, hy: 10, hr: 0.14, jw: 0.1, tr: DOWN, nf: [50, 0], ff: [64, 0] } }, { t: 124, r: {}, ease: easeInOut }] },
};
Object.assign(BOOK, {
  // off both its forefeet, and down on them: whoever lives in its shadow is thrown out of it, or turns it
  stomp: {
    hit: 48, next: 999, end: 100, dmg: 17, reach: 60, box: { ox: -92, oy: -60, w: 184, h: 60 }, kbx: 460, kby: -170, crush: 1.8,
    keys: [
      { t: 0, r: {} }, { t: 20, r: { tilt: -0.24, dy: 4, hx: -8, hy: -6, hr: 0.2, jw: 0.5, tr: ROLL, nf: [42, 26], ff: [56, 32] }, ease: easeInOut }, { t: 29, r: { tilt: -0.27, dy: 5, hx: -9, hy: -6, hr: 0.22, jw: 0.55, tr: ROLL, nf: [42, 28], ff: [56, 34] } },
      { t: 40, r: { tilt: -0.36, dy: 1, hx: -10, hy: -8, hr: 0.3, jw: 0.8, tr: ROLL, nf: [46, 44], ff: [60, 50] }, ease: easeInOut }, { t: 48, r: { tilt: 0.08, dy: 12, hx: 2, hy: 10, hr: 0.2, jw: 0, tr: ROLL, nf: [46, 0], ff: [60, 0], tu: 1.4 }, ease: (k: number) => k * k }, { t: 66, r: { tilt: 0.07, dy: 10, hx: 2, hy: 8, hr: 0.18, jw: 0, tr: ROLL, nf: [46, 0], ff: [60, 0], tu: 1.2 } }, { t: 100, r: {}, ease: easeInOut },
    ],
  },
  // the trunk held out stiff as a spear, and all of the beast drawn back behind it (perilous)
  spear: {
    hit: 56, next: 999, end: 112, dmg: 23, peril: 'thrust', reach: 116, box: { ox: 40, oy: -56, w: 122, h: 38 }, frames: 5, kbx: 300, kby: -130,
    pinned: { hx: 16, hy: 22, hr: 0.22, jw: 0.6, tr: [1.0, 0.8, 1.35, 1.6], tilt: 0.1, dy: 14, nf: [62, 0], tu: 0.4 },
    keys: [
      { t: 0, r: {} }, { t: 22, r: { hx: -24, hy: 22, hr: 0.04, jw: 0, tr: [1.44, 1.52, 1.53, 1.55], dy: 14, tilt: 0.05, tu: 0.6 }, ease: easeInOut }, { t: 36, r: { hx: -31, hy: 24, hr: 0.05, jw: 0, tr: [1.42, 1.5, 1.52, 1.55], dy: 16, tilt: 0.06, tu: 0.5 } }, { t: 46, r: { hx: -29, hy: 24, hr: 0.05, jw: 0, tr: [1.42, 1.5, 1.52, 1.55], dy: 14, tilt: 0.05, nf: [54, 16] }, ease: easeInOut },
      { t: 51, r: { hx: -10, hy: 24, hr: 0.05, tr: [1.42, 1.5, 1.52, 1.55], dy: 13, tilt: 0.06, nf: [62, 0] }, ease: easeInOut }, { t: 56, r: { hx: 40, hy: 24, hr: 0.05, tr: [1.42, 1.5, 1.52, 1.55], dy: 13, tilt: 0.08, nf: [66, 0] } }, { t: 72, r: { hx: 36, hy: 25, hr: 0.07, tr: [1.4, 1.46, 1.48, 1.5], dy: 14, tilt: 0.08, nf: [66, 0] } }, { t: 112, r: {}, ease: easeInOut },
    ],
  },
  // its chin on the ground, and both tusks up through whatever was over them
  toss: {
    hit: 46, next: 66, end: 98, dmg: 21, reach: 104, box: { ox: 30, oy: -112, w: 98, h: 112 }, kbx: 170, kby: -430, crush: 1.6,
    keys: [
      { t: 0, r: {} }, { t: 20, r: { hx: -10, hy: 22, hr: 0.3, jw: 0, tr: ROLL, tilt: 0.1, dy: 9 }, ease: easeInOut }, { t: 28, r: { hx: -14, hy: 25, hr: 0.33, jw: 0, tr: ROLL, tilt: 0.11, dy: 10 } }, { t: 37, r: { hx: -8, hy: 25, hr: 0.3, jw: 0, tr: ROLL, tilt: 0.1, dy: 9, nf: [54, 14] }, ease: easeInOut }, { t: 41, r: { hx: 6, hy: 24, hr: 0.18, jw: 0, tr: ROLL, tilt: 0.08, dy: 7, nf: [62, 0] }, ease: easeInOut },
      { t: 46, r: { hx: 20, hy: -10, hr: -0.6, jw: 0.2, tr: HIGH, tilt: -0.12, dy: 0, nf: [62, 0] } }, { t: 58, r: { hx: 14, hy: -14, hr: -0.62, jw: 0.3, tr: HIGH, tilt: -0.13, dy: 0, nf: [62, 0] }, ease: easeOutCubic }, { t: 98, r: {}, ease: easeInOut },
    ],
  },
} as Record<string, BeastBlow<Rig>>);
const PAW = 58, RUN = 390, DIVE = 36, BOIL = 50, FLIGHT = 66;
const HIDE_INK = '#0c2630', HIDE = '#2f7f83', HIDE_FAR = '#1a4a55', HIDE_DARK = '#17424c', HIDE_LIT = '#79c9bd', BELLY = '#f0dcb0', FIN = '#e0644a', FIN_DARK = '#8f2f33', FIN_LIT = '#ffb27a', IVORY = '#f7ecd0', GOLD_ = '#dba94c', GOLD_D = '#7a5220', MOUTH = '#8a2436';

/**
 * Makara, the gate of the sea: the beast carved over every doorway on this coast, trunk and jaws and tail; and the one
 * they were carved from.
 *
 *   - the jaws, and again: deflect;
 *   - the trunk, up like a mast and down: deflect;
 *   - the tail along the ground (perilous): jump;
 *   - the trunk held out stiff at you, and the beast drawn back behind it (perilous): step on it;
 *   - it opens its mouth and breathes in, and you go with the air (perilous): run from it, or dash out through its side;
 *   - chin to the ground, and the tusks up: deflect, or be thrown;
 *   - it scrapes the ground, and charges: deflect that at the tusks and it goes over;
 *   - live in its shadow and it comes off both forefeet, and down (deflect). And its breath is the deep sea's: when the
 *     ring of frost is round it, stay out of it, or keep turning its blows;
 *   - from far off the trunk is levelled at you: three mouthfuls of sea. Send them back.
 * Its second life brings the tide into the ring. It throws surf, it goes under, and it comes out over your head.
 */
export class Makara extends Beast<Rig> {
  private lift = 0; private below = 0; private since = 0; private floor: number; private air = 0; private vxLeap = 0; private wet = 0;
  constructor(x: number, y: number) {
    super(x, y, 108, 96, 'Makara', 480, 2, STAND); this.floor = y; this.cry = 'trumpet'; this.vitalityMult = 0.34; this.calm = 0.62; this.reel = 38; this.postureMax = 480; this.postureRegen = 25; this.postureDelay = 60;
    this.book = BOOK; this.strings = [{ blows: ['snap'], near: 0.5, far: 0.5 }, { blows: ['snap', 'again'], near: 1.1, far: 0.6 }, { blows: ['hammer'], near: 1, far: 1.1 }, { blows: ['tail'], near: 0.7, far: 0.5 }, { blows: ['spear'], near: 0.7, far: 1 }, { blows: ['gulp'], near: 0.5, far: 0.8 }, { blows: ['toss'], near: 1, far: 0.4 }, { blows: ['snap', 'toss'], near: 0.8, far: 0.3 }, { blows: ['snap', 'hammer'], near: 0.8, far: 0.6 }];
    this.want = 108; this.span = 190; this.farAt = 132; this.speed = 60; this.mass = 1.8; this.stride = 23; this.markLift = 30;
    this.shove = 'stomp'; this.pinName = 'Trunk Pinned'; this.pinReach = 88; this.breath = 'chill'; this.breathR = 108; this.askew = 0.5;
  }
  hurtbox(): Rect { if (this.below > 0.7) return { x: this.x, y: this.feetY + 60, w: 1, h: 1 }; const f = this.facing; return { x: this.cx - 58 + (f > 0 ? 6 : -30), y: this.y + 4, w: 140, h: this.h - 4 }; }
  receiveHit(hb: Hitbox, w: World): HitResult { return this.below > 0.5 ? 'immune' : super.receiveHit(hb, w); }
  private pool(w: World) { return coastOf(w)?.pool('Makara') ?? null; }
  protected turned(w: World) {
    this.pool(w)?.send(1); sfx.play('surge', 1); this.wet = 0; this.calm = 0.36;
    this.strings = [{ blows: ['snap', 'again'], near: 1.1, far: 0.6 }, { blows: ['snap', 'again', 'hammer'], near: 0.8, far: 0.4 }, { blows: ['hammer'], near: 0.7, far: 0.7 }, { blows: ['tail'], near: 0.6, far: 0.4 }, { blows: ['spear'], near: 0.6, far: 0.9 }, { blows: ['gulp'], near: 0.5, far: 0.7 }, { blows: ['surf'], near: 0.6, far: 1.6 }, { blows: ['snap', 'toss'], near: 0.9, far: 0.3 }, { blows: ['toss', 'hammer'], near: 0.7, far: 0.3 }];
  }
  update(w: World) { const p = this.pool(w), up = p && p.k > 0.02 ? Math.max(0, this.floor - (p.y + 26)) : 0; if (p || this.air > 0) { this.lift = up; this.gravity = false; this.vy = 0; this.grounded = true; this.y = this.floor - this.h - up - this.air; } else this.gravity = true; super.update(w); }
  threat(): Threat | null {
    const run = (this.world ? surges(this.world, this) : []).map((s) => s.until(this.goal)).filter((q): q is number => q !== null).sort((a, b) => a - b)[0]; if (run !== undefined && run < 50) return { in: run, answer: 'jump' };
    if (this.state === 'paw') return null; if (this.state === 'run') { const d = (this.goal - this.cx) * this.facing - 86; return d > -20 ? { in: Math.max(0, Math.round((d / RUN) * 60)), answer: 'deflect' } : null; }
    if (this.state === 'boil') return { in: BOIL - this.t + 24, answer: 'deflect' }; if (this.state === 'leap') { const d = (this.goal - this.cx) * this.facing - 50; return d > 0 && this.vxLeap ? { in: Math.max(0, Math.round((d / Math.abs(this.vxLeap)) * 60)), answer: 'deflect' } : null; }
    return this.state === 'blow' && this.blowName === 'spout' ? null : super.threat();
  }
  protected busy(w: World) { return super.busy(w) || surges(w, this).length > 0; }
  protected opens() { return this.blowName !== 'surf'; }
  protected fancy(w: World, adx: number): boolean {
    this.since++; if (this.phase === 2) { // the tide in its ring: in for a while, and out
      const q = this.pool(w); if (q && ++this.wet > 0 && this.since > 130 && this.lift > 40 && Math.random() < 0.06) { this.since = 0; this.setState('dive'); return true; } }
    if (adx > 150 && this.since > 200 && Math.random() < 0.03) { this.since = 60; this.setState('paw'); return true; }
    if (adx > 184 && Math.random() < 0.06) { this.start([this.phase === 2 && Math.random() < 0.5 ? 'surf' : 'spout']); return true; } return false;
  }
  think(w: World) { this.world = w; if (!['dive', 'swim', 'boil'].includes(this.state)) this.below = Math.max(0, this.below - 0.09); if (this.state !== 'leap') this.air = Math.max(0, this.air - 7); super.think(w); }
  postureBreak(w: World) { this.below = 0; super.postureBreak(w); sfx.play('trumpet', 1); }
  protected own(w: World): boolean {
    const p = w.player, top = this.feetY + this.air - 24, foam = (n: number, s = 40, v = 1) => { for (let i = 0; i < n; i++) w.particles.spawn({ type: 'drop', x: this.cx + rand(-s, s), y: top, vx: rand(-90, 90) * v, vy: rand(-190, -40) * v, life: 0.6, size: 1.8, color: '#eefffa', grav: 480 }); };
    switch (this.state) {
      // it scrapes the ground, twice, with its head down; and comes. Turned at the tusks, it falls over its own feet
      case 'paw': this.vx = 0; if (this.t < PAW - 16) this.facePlayer(w); if (this.t === 4) this.voice(0.7); if (this.t === 18 || this.t === 38) { sfx.play('sandRake', 0.7); w.particles.dust(this.cx + this.facing * 40, this.feetY, 9, -this.facing); this.press(1.2, 0.03); } if (this.t >= PAW) { this.newAttack(); this.goneBy = 0; sfx.play('trumpet', 1); this.setState('run'); } return true;
      case 'run': {
        const c = coastOf(w)?.fight?.def, wall = c && ((this.cx < c.x0 + 74 && this.facing < 0) || (this.cx > c.x1 - 74 && this.facing > 0)); this.vx = this.facing * RUN * clamp(this.t / 12, 0.2, 1); if ((p.cx - this.cx) * this.facing < -10) this.goneBy++; this.emit(w, 14, -84, 78, 80, { damage: 24, kbx: this.facing * 380, kby: -200, hitstop: 8, kind: 'heavy', shake: 0.45, crush: 1.6 });
        if (this.t % 5 === 0) { w.particles.dust(this.cx - this.facing * 40, this.feetY, 4, -this.facing); if (this.lift > 20) splash(w, this.cx, this.feetY - 24, 0.8); } if (wall || this.goneBy > 14 || this.t > 110) { this.vx = 0; this.press(3, 0.08); if (wall) { sfx.play('slam', 1); w.camera.addTrauma(0.4); this.stagger(56); } else { this.cd = 38; this.setState('stance'); } } return true;
      }
      case 'dive': this.vx = 0; this.below = clamp(this.t / DIVE, 0, 1); if (this.t === 4) { splash(w, this.cx, top, 2.4); this.voice(0.6); } if (this.t >= DIVE) this.setState('swim'); return true;
      case 'swim': { const c = coastOf(w)?.fight?.def; this.below = 1; if (this.t === 0) { const side = Math.sign(this.cx - p.cx) || 1; let x = p.cx + side * 150; if (c && (x < c.x0 + 80 || x > c.x1 - 80)) x = p.cx - side * 150; this.to = c ? clamp(x, c.x0 + 80, c.x1 - 80) : x; } const d = this.to - this.cx; this.facing = Math.sign(d) || this.facing; this.vx = clamp(d * 5, -320, 320); if (this.t % 3 === 0) foam(1, 14, 0.7); if (this.t % 14 === 0) sfx.play('surge', 0.3); if ((this.t > 30 && Math.abs(d) < 10) || this.t > 100) this.setState('boil'); return true; }
      case 'boil': this.vx = 0; this.below = 1; this.facePlayer(w); if (this.t % 2 === 0) foam(1 + Math.round(this.t / 12), 46); if (this.t % 10 === 0) sfx.play('bubble', 1); if (this.t >= BOIL) { this.newAttack(); this.vxLeap = this.facing * 300; splash(w, this.cx, top, 3); foam(30, 50, 1.4); sfx.play('trumpet', 1); w.camera.addTrauma(0.4); this.below = 0; this.setState('leap'); } return true;
      case 'leap': { // clean out of the water, and over
        const c = coastOf(w)?.fight?.def, k = this.t / FLIGHT; this.vx = this.vxLeap; if (c && ((this.cx < c.x0 + 76 && this.vx < 0) || (this.cx > c.x1 - 76 && this.vx > 0))) this.vx = 0; this.air = Math.sin(clamp(k, 0, 1) * Math.PI) * 74;
        if (this.t < FLIGHT - 6) this.emit(w, -30, -76, 104, 70, { damage: 22, kbx: this.facing * 260, kby: -160, hitstop: 8, kind: 'heavy', shake: 0.4, crush: 1.5 }); if (this.t % 3 === 0) w.particles.spawn({ type: 'drop', x: this.cx + rand(-60, 60), y: this.feetY - rand(0, 60), vx: 0, vy: 20, life: 0.6, size: 1.8, color: '#eefffa', grav: 400 });
        if (this.t >= FLIGHT) { this.air = 0; this.vx = 0; splash(w, this.cx, this.feetY - 24, 3); w.camera.addTrauma(0.5); sfx.play('slam', 0.8); this.cd = 40; this.setState('stance'); } return true;
      }
    }
    return false;
  }
  private goneBy = 0; private to = 0; private world: World | null = null;
  onParried(w: World, hb?: Hitbox) { super.onParried(w, hb); if (this.state === 'run') { this.addPosture(w, 26); if (this.state === 'run') { this.vx = 0; this.press(5, 0.1); this.stagger(100); w.camera.addTrauma(0.35); w.particles.dust(this.cx + this.facing * 60, this.feetY, 14, this.facing); } } else if (this.state === 'leap') { this.addPosture(w, 24); if (this.state === 'leap') { this.vx = 0; this.stagger(96); splash(w, this.cx, this.feetY + this.air - 24, 3); } } }
  protected hurt(w: World, b: BeastBlow<Rig>) { if (this.blowName === 'stomp') super.hurt(w, { ...b, kbx: b.kbx! * (Math.sign(w.player.cx - this.cx) || 1) * this.facing }); else if (this.blowName !== 'spout') super.hurt(w, b); }
  protected during(w: World, n: string, t: number) {
    const b = this.current, f = this.facing, p = w.player; if (t === 8) sfx.play('growl', 0.7); if (t === b.hit - 5 && n !== 'spout' && n !== 'surf') { sfx.play('land', 1.2); w.particles.dust(this.cx + f * 60, this.feetY, 8, -f); w.camera.addTrauma(0.12); }
    if (n === 'surf' && t === 26) this.voice(0.8);
    if (n === 'gulp' && t > GULP_FROM && t < GULP - 14) { // the pull
      const d = (this.cx + f * 60 - p.cx) * -f; if (t === GULP_FROM + 1) sfx.play('inhale', 1.2); if (d > 0 && d < 330 && p.state !== 'dead' && p.state !== 'dash') moveX(w.map, p, -f * 1.55 * clamp((t - GULP_FROM) / 14, 0, 1));
      if (t % 2 === 0) { const x = this.cx + f * rand(150, 300), y = this.feetY - rand(4, 120); w.particles.spawn({ type: 'drop', x, y, vx: ((this.cx + f * 70 - x) / 0.5), vy: (this.feetY - 58 - y) / 0.5, life: 0.5, size: 1.5, color: '#e8fff8', grav: 0 }); }
    }
    if (n === 'spout' && (t === b.hit || t === b.hit + 10 || t === b.hit + 20)) { const i = (t - b.hit) / 10, x = this.cx + f * 142, y = this.feetY - 82, dx = p.cx - x, dy = p.cy - 4 + (i === 1 ? -14 : 0) - y, l = Math.hypot(dx, dy) || 1; w.projectiles.push(new Projectile('water', x, y, (dx / l) * 300, (dy / l) * 300, 'enemy', 13, this, 8, 150)); sfx.play('spout', 0.5); splash(w, x, y, 0.5); }
  }
  protected lands_(w: World, n: string) {
    const f = this.facing, x = this.cx + f * 104, y = this.feetY, wet = this.lift > 20, thud = (k: number) => { sfx.play('slam', k); w.camera.addTrauma(0.45 * k); w.time.stop(3); if (wet) splash(w, x, y - 24, 2.4 * k); else { w.particles.dust(x, y, 16, f); w.particles.dust(x, y, 10, -f); w.particles.stones(x, y - 2, 14, '#8a4b34'); } };
    if (n === 'hammer') thud(1.2); else if (n === 'stomp') { thud(1.1); for (const d of [-1, 1]) w.particles.dust(this.cx + d * 70, y, 12, d); const X = this.cx; w.fx.push(new CustomFx(0.3, (c, k) => { c.save(); c.globalAlpha *= 1 - k; c.strokeStyle = '#dff6ff'; c.lineWidth = 7 * (1 - k) + 1; c.beginPath(); c.ellipse(X, y, 46 + 62 * easeOutCubic(k), 9, 0, Math.PI, 0); c.stroke(); c.restore(); })); } else if (n === 'toss') { sfx.play('swishHeavy', 1.3); w.particles.stones(x, y - 2, 8, '#8a4b34'); } else if (n === 'surf') { thud(1.3); for (const d of [-1, 1]) w.actors.push(new Surge(this, this.cx + d * 50, d, 430, 'surf', 240, 17)); sfx.play('surge', 1); } else if (n === 'gulp') { sfx.play('bite', 1.4); w.camera.addTrauma(0.5); } else if (n === 'tail') { sfx.play('sandRake', 1); if (wet) splash(w, x, y - 24, 2); else w.particles.dust(x, y, 18, f); w.fx.push(new CustomFx(0.26, (c, k) => { c.save(); c.globalAlpha *= 1 - k; c.strokeStyle = '#ffe2c4'; c.lineWidth = 9 * (1 - k) + 1; c.beginPath(); c.ellipse(this.cx + f * 60, y - 7, 110 + 10 * k, 13, 0, 0, Math.PI); c.stroke(); c.restore(); })); } else if (n !== 'spout') sfx.play('bite', 1.1);
  }
  protected rest(mode: string): Rig {
    const s = Math.sin(this.clock * 0.04), T = this.clock * 0.045, amp = Math.min(1, this.pace), ph = this.walk / 46, step = (o: number, x: number): Two => { const u = (((ph + o) % 1) + 1) % 1, on = u < 0.6; return [x + (on ? lerp(14, -14, u / 0.6) : lerp(-14, 14, easeInOut((u - 0.6) / 0.4))) * amp, on ? 0 : Math.sin(((u - 0.6) / 0.4) * Math.PI) * 13 * amp]; };
    if (mode === 'broken') return { ...STAND, tilt: 0.16, dy: 17 + s, hx: 4, hy: 18 + s * 1.5, hr: 0.22, jw: 0.45, tr: [0.7, 0.9, 1.4, 1.6], nf: [64, 0], ff: [76, 0], tu: 0.2 };
    if (mode === 'dead') return { ...STAND, tilt: 0.12, dy: 27, hx: 6, hy: 22, hr: 0.24, jw: 0.6, tr: [0.9, 1.3, 1.5, 1.6], nf: [74, 0], ff: [84, 0], tu: 0 };
    if (mode === 'stagger') { const k = Math.max(0, 1 - this.t / 64), q = Math.sin(this.t * 0.32) * k; return { ...STAND, dy: 5, tilt: -0.05 + q * 0.03, hx: -10, hy: 2 + q * 5, hr: -0.2 + q * 0.3, jw: 0.7, tr: [1 + q, 0.8 + q, 1 + q * 0.6, 1.6], tu: 0.6 + q * 0.4 }; }
    if (mode === 'rise') { const k = easeInOut(clamp((this.t - 8) / 30, 0, 1)); return { ...STAND, tilt: lerp(0.16, -0.3, k), dy: lerp(17, 0, k), hx: 0, hy: lerp(18, -8, k), hr: lerp(0.22, -0.4, k), jw: lerp(0.45, 1.4, k), tr: HIGH, nf: [lerp(64, 48, k), 30 * k], ff: [lerp(76, 62, k), 38 * k], tu: 1.3 }; }
    if (mode === 'paw') { const q = Math.max(0, Math.sin((this.t - 6) * 0.31)); return { ...STAND, tilt: 0.1, dy: 8 + s, hx: -8, hy: 28, hr: 0.36, jw: 0, tr: ROLL, nf: [40 - q * 16, q * 9], ff: [58, 0], tu: 1.5 }; }
    if (mode === 'run') return { ...STAND, tilt: 0.06 + 0.05 * Math.sin(this.walk / 14), dy: 4 + Math.abs(Math.sin(ph * Math.PI * 2)) * 4, hx: 12, hy: 24, hr: 0.28, jw: 0, tr: ROLL, nf: step(0, 44), ff: step(0.5, 56), tu: 1.6 };
    if (mode === 'leap') { const k = clamp(this.t / FLIGHT, 0, 1); return { ...STAND, tilt: lerp(-0.6, 0.55, k), dy: 0, hy: 2, jw: lerp(1.2, 0.3, k), tr: HIGH, nf: [28, 26], ff: [40, 30], tu: lerp(-0.6, 1.4, k) }; }
    return { ...STAND, dy: s * 1.2 + Math.abs(Math.sin(ph * Math.PI * 2)) * 2 * amp, hx: s * 1.2, hy: s * 2, hr: s * 0.03, jw: 0.1 + 0.08 * s, tr: [1.05 + 0.1 * Math.sin(T), 0.7 + 0.18 * Math.sin(T - 0.7), 1.25 + 0.25 * Math.sin(T - 1.4), 2.3 + 0.35 * Math.sin(T - 2.1)], nf: step(0, 40), ff: step(0.5, 54), tu: 1 + 0.15 * s };
  }
  // ───────────────────────────────────────────── drawing
  /** a place on its body: x forward, y down, z out of its side */
  private on(x: number, y: number, z = 0): P3 { const r = this.rig, ox = -30, oy = -22, a = r.tilt + this.lurch * 0.7, c = Math.cos(a), s = Math.sin(a), dx = x - ox, dy = y - oy; return p3(ox + dx * c - dy * s, oy + dx * s + dy * c + r.dy + this.sag, z); }
  mount = 'plunge' as const;
  /** the nape, behind the crown and before the first of its fins; or low on its back, where they are small */
  perches() {
    if (this.below > 0.2 || this.air) return []; const S = this.stage(null as never, (k) => k, 0.12), n = S.at(this.on(30, -100)), b = S.at(this.on(-40, -74));
    return [{ x: this.cx + n.x, y: this.feetY + n.y, r: 26 }, { x: this.cx + b.x, y: this.feetY + b.y, r: 22 }];
  }
  onMounted(w: World) { this.press(3.4); this.voice(1); this.douse(260); void w; }
  drawBody(ctx: C, fx: number, fy: number, c: Col) {
    if (this.below >= 0.98) return; const r = this.rig; if (this.below <= 0 && !this.air) this.drawBreath(ctx, fx, fy); if (this.below > 0) { ctx.save(); ctx.beginPath(); ctx.rect(fx - 280, fy - 320, 560, 302); ctx.clip(); fy += this.below * 130; }
    const box: [number, number, number] = [225, 215, 46], h0 = this.on(44, -80), head: Head = { x: h0.x + r.hx, y: h0.y + r.hy + this.sag * 0.6, a: r.hr + r.tilt * 0.6 + this.lurch + this.shaken * 0.09 * Math.sin(this.clock * 0.9) };
    const front = r.tb > 0.1, S = (g: C, tone: Tone) => this.stage(g, tone, 0.12); if (this.below <= 0 && this.lift <= 20) this.ground(ctx, fx, fy, 112 - this.air * 0.5, 0.5);
    // the near foreleg is the one that lifts before a blow; as it comes round, the other one takes that over
    const k = (this.side + 1) / 2, near = this.side >= 0 ? 1 : -1, foot = (z: number): Two => { const u = z > 0 ? k : 1 - k; return [lerp(r.ff[0], r.nf[0], u), lerp(r.ff[1], r.nf[1], u)]; };
    this.part(0, ctx, fx, fy, c, box, (g, tone) => { const s = S(g, tone); if (!front) this.tail(s); this.leg(s, -near, this.hind(-near), true, true); this.leg(s, -near, foot(-near), false, true); }, '#a8e6dc', 0.7);
    const hq = this.stage(ctx, (q) => q, 0.12).at(p3(head.x, head.y)); this.part(1, ctx, fx, fy, c, [128, 178, 40], (g, tone) => { const s = S(g, tone); this.body(s); this.leg(s, near, this.hind(near), true, false); this.leg(s, near, foot(near), false, false); });
    this.part(2, ctx, fx, fy, c, [168, 165 - hq.y, Math.min(46, hq.y + 150), hq.x], (g, tone) => this.head(S(g, tone), head));
    if (front) this.part(3, ctx, fx, fy, c, box, (g, tone) => this.tail(S(g, tone)));
    if (this.below > 0) ctx.restore();
  }
  /** its hind feet: they carry it, and drag a little */
  private hind(z: number): Two { const up = this.state === 'leap'; if (up) return [-52, 20]; const amp = Math.min(1, this.pace), u = (((this.walk / 46 + (z > 0 ? 0.55 : 0.05)) % 1) + 1) % 1, on = u < 0.6; return [-34 + (on ? lerp(12, -12, u / 0.6) : lerp(-12, 12, easeInOut((u - 0.6) / 0.4))) * amp, on ? 0 : Math.sin(((u - 0.6) / 0.4) * Math.PI) * 9 * amp]; }
  private tail(S: Stage) {
    const r = this.rig, g = S.g, tone = S.tone, s = Math.sin(this.clock * 0.05) * 5, a = this.on(-40, -40), p: P3[] = [], fr = clamp(r.tb, 0, 1), lo = Math.min(0, r.tb), N = 14, round = Math.sin(fr * Math.PI) * 46 * (this.side >= 0 ? 1 : -1);
    const end = { x: lerp(-128 + lo * 60, 142, fr), y: lerp(-34 - 58 * r.tu, -14, fr) + s * (1 - fr) }, m = { x: lerp(-106, 30, fr), y: lerp(-10, -8, fr) };
    for (let i = 0; i <= N; i++) { const k = i / N, q = 2 * k * (1 - k); p.push(p3((1 - k) ** 2 * a.x + q * m.x + k * k * end.x, Math.min(-8, (1 - k) ** 2 * a.y + q * m.y + k * k * end.y), q * (round + 18 * Math.sin(this.clock * 0.03) * (1 - fr)))); }
    const A = S.at(p[N - 2]), E = S.at(p[N]), ang = Math.atan2(E.y - A.y, E.x - A.x), full = clamp(Math.hypot(E.x - A.x, E.y - A.y) / 16, 0.5, 1); g.save(); g.translate(E.x, E.y); g.rotate(ang); // the fan
    for (const [sp, l0, col] of [[-1.05, 44, FIN_DARK], [1.05, 44, FIN_DARK], [-0.55, 56, FIN], [0.55, 56, FIN], [0, 58, FIN_LIT]] as const) {
      const l = l0 * full; g.save(); g.rotate(sp * (fr ? 0.5 : 1) + Math.sin(this.clock * 0.06 + sp * 3) * 0.05);
      fillWith(g, tone('#4d1620'), () => smoothClosed(g, [{ x: -6, y: 0 }, { x: l * 0.5, y: -10.4 }, { x: l + 1, y: -5 }, { x: l + 5, y: 0 }, { x: l + 1, y: 5 }, { x: l * 0.5, y: 10.4 }], 0.9)); fillWith(g, tone(col), () => smoothClosed(g, [{ x: -5, y: 0 }, { x: l * 0.5, y: -8.8 }, { x: l, y: -3.6 }, { x: l + 3, y: 0 }, { x: l, y: 3.6 }, { x: l * 0.5, y: 8.8 }], 0.9)); for (const q of [-3.4, 0, 3.4]) line(g, [{ x: 4, y: 0 }, { x: l * 0.86, y: q }], tone(FIN_DARK), 0.9); g.restore();
    }
    g.restore(); const W = (i: number) => lerp(29, 7.5, Math.pow(i / N, 0.75)); S.mass(HIDE_INK, [[HIDE, S.chain(p, W)]]);
    if (!form.sil) fillWith(g, tone(BELLY), () => tube(g, p.map((q, i) => { const v = S.at(q); return { x: v.x, y: v.y + W(i) * 0.56 }; }), (i) => W(i) * 0.36));
    for (let i = 1; i < N; i++) { const w = W(i), q = S.at(p[i]); g.strokeStyle = tone(HIDE_LIT); g.lineWidth = 1.3; for (const o of [-0.42, 0.02]) { g.beginPath(); g.arc(q.x + (o > -0.2 ? 5 : 0), q.y + w * o, w * 0.26, 0.4, 2.7); g.stroke(); } if (i % 2) { const b = p3(p[i].x, p[i].y - w * 0.86, p[i].z), t = p3(p[i].x - 11, p[i].y - w - 11, p[i].z); this.spine(S, b, t, 5.4); } }
  }
  /** one fin of the row down its back */
  private spine(S: Stage, b: P3, t: P3, w: number) { S.mass('#4d1620', [[FIN, S.limb(b, t, w, 1.2)]], 1.2); const m = p3(lerp(b.x, t.x, 0.8), lerp(b.y, t.y, 0.8), b.z); line(S.g, [S.at(b), S.at(m)], S.tone(FIN_LIT), 1.3); }
  private body(S: Stage) {
    const g = S.g, tone = S.tone, O = (x: number, y: number, z = 0) => this.on(x, y, z), a = this.rig.tilt;
    const crest = ([[-44, -72, 15], [-28, -86, 21], [-10, -96, 25], [9, -103, 27], [27, -104, 23]] as const).map(([x, y, l]) => () => this.spine(S, O(x + 2, y + 6), O(x - 13, y - l), 7.4)); if (S.s < 0.75) for (const f of crest) f();
    S.mass(HIDE_INK, [[HIDE, S.ball(O(-32, -46), [31, 30, 31], a)], [HIDE, S.ball(O(-4, -58), [40, 37, 36], a)], [HIDE, S.ball(O(24, -68), [33, 35, 35], a)], [HIDE, S.limb(O(28, -74), O(46, -78), 30, 24)]]);
    if (S.s >= 0.75) for (const f of crest) f(); // (from before they stand up behind its shoulders)
    S.fill('#3f9794', S.ball(O(-2, -78), [30, 14, 22], a)); S.fill('#3f9794', S.ball(O(-36, -58), [18, 12, 20], a)); // where the light lies on it
    if (form.sil) return;
    // under it, from the throat to between its legs: plates
    const b = [O(56, -66), O(54, -48), O(42, -33), O(20, -25), O(-8, -22), O(-34, -20)], bw = [15, 18, 18, 14, 11, 7], bib = b.map((q) => S.at(q)); fillWith(g, tone('#b08a5c'), () => tube(g, bib, (i) => bw[i] + 1.4)); fillWith(g, tone(BELLY), () => tube(g, bib, (i) => bw[i]));
    for (let i = 0; i < 5; i++) for (const q of [0.15, 0.55]) { const m = { x: lerp(bib[i].x, bib[i + 1].x, q), y: lerp(bib[i].y, bib[i + 1].y, q) }, d = norm({ x: bib[i + 1].x - bib[i].x, y: bib[i + 1].y - bib[i].y }), w = lerp(bw[i], bw[i + 1], q) * 0.92; line(g, [{ x: m.x - d.y * w, y: m.y + d.x * w }, { x: m.x + d.x * 2, y: m.y + d.y * 2 }, { x: m.x + d.y * w, y: m.y - d.x * w }], tone('#c09a66'), 1.2); }
    // its scales, on both flanks: they go round with it
    for (const z of [-1, 1]) for (let row = 0; row < 4; row++) for (let i = 0; i < 7; i++) { const x = -48 + i * 13 + (row % 2) * 6.5, e = -0.15 + row * 0.33, n = p3(-0.1, -Math.sin(e), z * Math.cos(e)), k = S.shows(n); if (k < 0.2 || x > 34) continue; const q = S.at(O(x, -52 - (x + 44) * 0.2 - Math.sin(e) * 32, z * Math.cos(e) * 34)), w = 0.4 + 0.6 * k; g.strokeStyle = tone(HIDE_DARK); g.lineWidth = 1.6; g.beginPath(); g.ellipse(q.x, q.y + 1.2, 6.6 * w, 6.2, 0, 0.3, 2.84); g.stroke(); g.strokeStyle = tone((i + row) % 4 ? HIDE_LIT : GOLD_); g.lineWidth = 1.4; g.beginPath(); g.ellipse(q.x, q.y, 6.6 * w, 6.2, 0, 0.3, 2.84); g.stroke(); }
    // a collar somebody once hung there: it goes all the way round
    const ring = (u: number) => { const t = u * Math.PI * 2; return { p: S.at(O(38 - Math.sin(t) * 9, -70 + Math.sin(t) * 34, Math.cos(t) * 33)), k: S.shows(p3(0.45, 0, Math.cos(t))) }; }, runs: Vec[][] = [[]]; for (let i = 0; i <= 56; i++) { const q = ring(i / 40); if (q.k > -0.05) runs[runs.length - 1].push(q.p); else if (runs[runs.length - 1].length) runs.push([]); }
    const strip = runs.sort((m, n) => n.length - m.length)[0]; if (strip.length > 2) { line(g, strip, tone(GOLD_D), 8.6); line(g, strip, tone(GOLD_), 5.8); line(g, strip.map((q) => ({ x: q.x, y: q.y - 1.6 })), tone('#ffe6a0'), 1); for (let i = 0; i < 12; i++) { const q = ring(i / 12); if (q.k < 0.1) continue; fillWith(g, tone(GOLD_D), () => circle(g, q.p.x, q.p.y, 3.6)); fillWith(g, tone('#c22f38'), () => circle(g, q.p.x, q.p.y, 2.6)); fillWith(g, tone('#ffb0a0'), () => circle(g, q.p.x - 0.8, q.p.y - 0.9, 0.8)); } }
  }
  /** Legs like gateposts. `z`: which side of it */
  private leg(S: Stage, z: number, foot: Two, hind: boolean, far: boolean) {
    const g = S.g, tone = S.tone, col = far ? HIDE_FAR : HIDE, top = hind ? this.on(-34, -44, z * 22) : this.on(26, -50, z * 24), an = p3(foot[0] - 2, 0, z * (hind ? 27 : 27)), lie = S.depth(an) * S.look; an.y = -10 - foot[1] - lie + (far ? -3 : 0);
    const L = hind ? 23 : 25, dx = an.x - top.x, dy = an.y - top.y, d = clamp(Math.hypot(dx, dy), 6, L * 2 - 1), q = Math.acos(clamp(d / (L * 2), -1, 1)), base = Math.atan2(dy, dx), u = hind ? base - q : base + q, kn = p3(top.x + Math.cos(u) * L, top.y + Math.sin(u) * L, z * 27), T_ = hind ? 19 : 17.5;
    S.mass(HIDE_INK, [[col, S.limb(top, kn, T_, 12.6)], [col, S.limb(kn, an, 12.6, 10)], [col, S.ball(p3(an.x + 3, an.y + 3, an.z), [14, 7.4, 11])]]); if (!far) S.fill('#3f9794', S.ball(p3(top.x, top.y - 3, top.z + z * 3), [10, 12, 8]));
    if (!far) for (const o of [0.35, 0.7]) { const m = S.at(p3(lerp(top.x, kn.x, o), lerp(top.y, kn.y, o), z * 30)); g.strokeStyle = tone(HIDE_LIT); g.lineWidth = 1.4; g.beginPath(); g.arc(m.x, m.y, 7, 0.4, 2.7); g.stroke(); }
    const kb = p3(kn.x + (hind ? -2 : -7), kn.y - 2, kn.z + z * 5); S.mass('#4d1620', [[far ? FIN_DARK : FIN, S.limb(kb, p3(kb.x - 12, kb.y - 9, kb.z + z * 7), 4.4, 1)]], 1); // the fin at its elbow
    for (const [o, x] of [[-8, 13], [0, 16], [8, 13]] as const) { const m = S.at(p3(an.x + x, an.y + 7, an.z + o)), t = S.at(p3(an.x + x + 8, an.y + 9.6, an.z + o * 1.2)); fillWith(g, tone('#5a4a34'), () => capsule(g, m, { x: t.x, y: t.y }, 4, 1.4)); fillWith(g, tone(far ? '#b8a888' : IVORY), () => capsule(g, m, { x: t.x, y: t.y }, 3.1, 0.8)); }
    const c1 = S.at(p3(an.x, an.y - 5, an.z)), w = 10.4; line(g, [{ x: c1.x - w, y: c1.y - 1 }, { x: c1.x, y: c1.y + 2 }, { x: c1.x + w, y: c1.y - 1 }], tone(GOLD_D), 5.4); line(g, [{ x: c1.x - w, y: c1.y - 1 }, { x: c1.x, y: c1.y + 2 }, { x: c1.x + w, y: c1.y - 1 }], tone(far ? '#94733a' : GOLD_), 3.2);
  }
  private head(S: Stage, h: Head) {
    const r = this.rig, j = r.jw, g = S.g, tone = S.tone, ca = Math.cos(h.a), sa = Math.sin(h.a), shut = this.mien === 'broken' || !!this.slain || this.dead;
    /** in its own head: f forward, u down, z out of its side */
    const H = (f: number, u: number, z = 0) => p3(h.x + f * ca - u * sa, h.y + f * sa + u * ca, z), N3 = (f: number, u: number, z: number) => p3(f * ca - u * sa, f * sa + u * ca, z), cb = Math.cos(j * 0.5), sb = Math.sin(j * 0.5), J = (f: number, u: number, z = 0) => H(-4 + f * cb - u * sb, 7 + f * sb + u * cb, z);
    const tooth = (a: P3, b: P3, w: number) => { const p = S.at(a), q = S.at(b); fillWith(g, tone(IVORY), () => { g.moveTo(p.x - w, p.y); g.lineTo(q.x, q.y); g.lineTo(p.x + w, p.y); g.closePath(); }); };
    /** the fins that stand out behind its cheeks, like the leaves round a carved door */
    const ear = (z: number) => {
      const base = H(-12, -4, z * 17), tips = ([[-0.5, 34], [0, 44], [0.5, 46], [1.0, 40], [1.5, 28]] as const).map(([a, l]) => { const q = a - 0.35 + Math.sin(this.clock * 0.05 + a * 2) * 0.06; return H(-12 - Math.cos(q) * l * 0.62, -4 - Math.sin(q) * l, z * (17 + Math.cos(q) * l * 0.55)); });
      const web: P3[] = []; tips.forEach((t, i) => { web.push(t); const n = tips[i + 1]; if (n) web.push(p3(lerp((t.x + n.x) / 2, base.x, 0.3), lerp((t.y + n.y) / 2, base.y, 0.3), lerp((t.z + n.z) / 2, base.z, 0.3))); }); const all = [H(-6, -12, z * 17), ...web.reverse(), H(-6, 8, z * 17)];
      S.mass('#4d1620', [[FIN_DARK, S.hull(all, 0.5)]], 1.6); for (const t of tips) { S.fill(FIN, S.limb(base, t, 5, 1.2)); line(g, [S.at(base), S.at(p3(lerp(base.x, t.x, 0.85), lerp(base.y, t.y, 0.85), lerp(base.z, t.z, 0.85)))], tone(FIN_LIT), 1.1); }
    };
    const near = S.c >= 0 ? 1 : -1; ear(-near); if (S.s > 0.8) ear(near);
    // the lower jaw, its teeth, and what is behind them
    S.mass(HIDE_INK, [[HIDE_FAR, S.limb(J(-4, 1), J(44, 0), 13, 8)], [HIDE_FAR, S.ball(J(46, 0), [8, 7, 10])]]); S.fill(BELLY, S.limb(J(0, 6), J(44, 3.4), 9, 5)); if (j > 0.2) { S.fill('#4a1022', S.limb(J(2, -6), J(42, -5), 9, 6)); S.fill(MOUTH, S.limb(H(4, 4), H(44, 1), 9, 7)); S.fill('#e07a78', S.limb(J(6, -5), J(34, -6), 6, 4)); }
    for (const z of [-near, near]) for (let i = 0; i < 6; i++) { const x = 14 + i * 6.8, l = i % 3 === 1 ? 11 : 7.4; if (j > 0.2 || z === near) tooth(J(x, -3, z * 8), J(x + 1, -3 - l, z * 8.6), 2.8); } if (j > 0.2) for (const z of [-4, 4]) tooth(J(50, -3, z), J(51, -13, z), 2.8);
    // the skull: heavy behind, long before
    S.mass(HIDE_INK, [[HIDE, S.ball(H(-6, -8), [25, 21, 24], h.a)], [HIDE, S.limb(H(4, -9), H(44, -8), 19, 13)], [HIDE, S.ball(H(48, -8), [12, 12, 14], h.a)], [HIDE, S.ball(H(-4, 3, near * 14), [13, 12, 9], h.a)]]);
    S.fill('#3f9794', S.ball(H(2, -20), [18, 7, 13], h.a)); S.fill('#3f9794', S.limb(H(18, -18), H(44, -16), 6, 5));
    for (const z of [-1, 1]) { const k = S.shows(N3(0.3, 0.1, z)); if (k < 0.05 || form.sil) continue; const lip = [H(-2, 7, z * 17), H(20, 5, z * 13), H(44, 4, z * 11), H(56, 2, z * 6)].map((q) => S.at(q)); line(g, lip, tone(HIDE_DARK), 4); line(g, lip.map((q) => ({ x: q.x, y: q.y - 1.4 })), tone(HIDE_LIT), 1.5); for (let i = 0; i < 6; i++) { const x = 14 + i * 6.8, l = i % 3 === 0 ? 12 : 7.6; tooth(H(x, 4.6, z * 12), H(x + 0.6, 4.6 + l, z * 12), 2.9); } for (const [x, y] of [[-14, 0], [-17, -9], [-6, 4], [24, -6], [33, -5]]) { const q = S.at(H(x, y, z * (x < 0 ? 21 : 16))); g.strokeStyle = tone(HIDE_LIT); g.lineWidth = 1.4; g.beginPath(); g.ellipse(q.x, q.y, 5 * (0.4 + 0.6 * k), 5, 0, 0.3, 2.8); g.stroke(); } }
    // the trunk grows from the end of its snout
    const pts: P3[] = [H(48, -10)], N = 11; for (let i = 0; i < N; i++) { const q = (i / (N - 1)) * 3, n = Math.min(2, Math.floor(q)), a = lerp(r.tr[n], r.tr[n + 1], q - n) + h.a * 0.4, p = pts[i]; pts.push(p3(p.x + Math.sin(a) * 9, p.y + Math.cos(a) * 9, 5 * Math.sin(this.clock * 0.03) * (i / N))); }
    const W = (i: number) => lerp(12.6, 4.6, Math.pow(i / N, 0.75)); S.mass(HIDE_INK, [[HIDE, S.chain(pts, W)]]);
    for (let i = 1; i <= N; i++) { const a = S.at(pts[i]), b = S.at(pts[i - 1]), dd = Math.hypot(a.x - b.x, a.y - b.y), d = dd > 0.5 ? { x: (a.x - b.x) / dd, y: (a.y - b.y) / dd } : { x: 0, y: 1 }, w = W(i) * 0.9; line(g, [{ x: a.x - d.y * w, y: a.y + d.x * w }, { x: a.x + d.x * 2, y: a.y + d.y * 2 }, { x: a.x + d.y * w * 0.6, y: a.y - d.x * w * 0.6 }], tone(i % 3 ? HIDE_LIT : GOLD_), i % 3 ? 1.1 : 1.8); }
    { const e = S.at(pts[N]); fillWith(g, tone('#7a2f38'), () => circle(g, e.x, e.y, 3.8)); fillWith(g, tone('#f0a08e'), () => circle(g, e.x, e.y, 2.6)); }
    // two tusks, out and up
    for (const z of [-near, near]) { const t = [H(40, 1, z * 13), H(50, 10, z * 17), H(63, 11, z * 19), H(74, 1, z * 17)], tw = [5.6, 4.8, 3.6, 0.8]; S.mass('#6a5636', [[z === near || S.s > 0.8 ? IVORY : '#cdbb92', S.chain(t, (i) => tw[i])]], 1); S.fill(HIDE, S.limb(H(30, -3, z * 12), H(41, 1, z * 13), 5, 5.2)); for (const o of [0.35, 0.8]) { const a = S.at(p3(lerp(t[0].x, t[1].x, o), lerp(t[0].y, t[1].y, o), lerp(t[0].z, t[1].z, o))), b = S.at(t[1]), q = S.at(t[0]), d = norm({ x: b.x - q.x, y: b.y - q.y }); line(g, [{ x: a.x - d.y * 5, y: a.y + d.x * 5 }, { x: a.x + d.x * 1.4, y: a.y + d.y * 1.4 }, { x: a.x + d.y * 5, y: a.y - d.x * 5 }], tone(GOLD_), 2); } }
    if (!form.sil) for (const z of [-1, 1]) { const k = S.shows(N3(0.5, -0.2, z)); if (k < 0.08) continue; const p = S.at(H(15, -14, z * 16)), w = 0.4 + 0.6 * k; // its eyes, under a ledge of bone
      fillWith(g, tone('#0e1c22'), () => ellipse(g, p.x, p.y, 8.4 * w, 6.8)); if (shut) line(g, [{ x: p.x - 6 * w, y: p.y }, { x: p.x + 6 * w, y: p.y + 1 }], tone(HIDE_LIT), 1.8); else { fillWith(g, tone('#ffd25a'), () => ellipse(g, p.x + S.c * 0.6, p.y, 5.8 * w, 5.4)); fillWith(g, tone('#c2452d'), () => ellipse(g, p.x + S.c * 1.6, p.y, 3.3 * w, 3.3)); fillWith(g, tone('#120c10'), () => ellipse(g, p.x + S.c * 2, p.y, 1.9 * w, 1.9)); fillWith(g, tone('#fff'), () => circle(g, p.x - 1.8 * w, p.y - 2.2, 1.3)); }
      if (k > 0.35) { const br = [H(2, -22, z * 15), H(15, -23, z * 16), H(29, -15, z * 12)].map((q) => S.at(q)); line(g, br, tone(HIDE_INK), 7); line(g, br, tone('#3f9794'), 4.6); line(g, br.map((q) => ({ x: q.x, y: q.y - 1.4 })), tone(HIDE_LIT), 1.3); } }
    for (const z of [-1, 1]) if (S.shows(N3(1, -0.6, z * 0.6)) > 0.1) { const q = S.at(H(50, -18, z * 6)); fillWith(g, tone('#0e1c22'), () => ellipse(g, q.x, q.y, 2.3, 1.6)); }
    if (S.s <= 0.8) ear(near);
    // a lotus for a crown
    const petals = Array.from({ length: 8 }, (_, i) => { const q = (i / 8) * Math.PI * 2 + 0.2, x = Math.cos(q), z = Math.sin(q); return { b: H(-6 + x * 9, -25, z * 9), m: H(-6 + x * 17, -34, z * 17), t: H(-6 + x * 15, -45, z * 15) }; }), low = S.limb(H(-6, -24), H(-6, -28), 13, 11), bud = S.limb(H(-6, -30), H(-6, -46), 8, 2);
    const petal = (q: typeof petals[0]) => S.mass(GOLD_D, [[GOLD_, S.chain([q.b, q.m, q.t], (i) => [5, 6.4, 0.8][i])]], 1.1); petals.sort((a, b) => S.depth(a.m) - S.depth(b.m)); for (const q of petals.slice(0, 4)) petal(q); S.mass(GOLD_D, [[GOLD_, low], ['#ffe6a0', bud]], 1.1); for (const q of petals.slice(4)) petal(q);
    const gem = S.at(H(6, -24, 0)), gk = S.shows(N3(1, -0.2, 0)); if (gk > 0) { fillWith(g, tone(GOLD_D), () => ellipse(g, gem.x, gem.y, 5.4, 6.4)); fillWith(g, tone('#c22f38'), () => ellipse(g, gem.x, gem.y, 4, 5)); fillWith(g, tone('#ffb0a0'), () => circle(g, gem.x - 1.2, gem.y - 1.8, 1.3)); }
  }
}
