import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand, vadd, vmul, vsub } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import type { Hitbox } from '../combat/hitbox';
import { CustomFx, Ring, TextPop } from '../render/fx';
import { GOLD } from '../render/particles';
import { capsule, circle, ellipse, smoothClosed, tube } from '../character/shapes';
import { RimLayer, fillWith, line, mid, norm, polyFill } from '../character/warrior';
import { COLOURS, drawFlag } from '../battle/troops';
import { Col, Enemy, HitResult } from './enemy';
import { STAMP, STEP } from './keyed';
import type { Champion, Threat } from './champion';
import type { World } from '../world';

type C = CanvasRenderingContext2D;
type Foot = [x: number, up: number];
/** How it stands. Places are px from the middle of its feet, facing right; trunk angles: 0 hangs straight down, + is forward. */
interface Rig { tilt: number; dy: number; hx: number; hy: number; hr: number; tr: [number, number, number, number]; ear: number; nf: Foot; ff: Foot; nb: Foot; fb: Foot }
interface RKey { t: number; r: Partial<Rig>; ease?: (k: number) => number }
interface EBlow { hit: number; next: number; end: number; dmg: number; peril?: 'sweep'; box: { ox: number; oy: number; w: number; h: number }; keys: RKey[] }

const STAND: Rig = { tilt: 0, dy: 0, hx: 0, hy: 0, hr: 0, tr: [0.22, 0.02, 0.1, 0.8], ear: 0.55, nf: [24, 0], ff: [37, 0], nb: [-47, 0], fb: [-35, 0] };
const UP: Rig['tr'] = [1.35, 2.0, 2.6, 3.3], TUCK: Rig['tr'] = [0.35, -0.7, -1.9, -2.9], UNDER: Rig['tr'] = [-0.55, -1.05, -1.38, -1.55], ALONG: Rig['tr'] = [0.75, 1.3, 1.55, 1.62], LIMP: Rig['tr'] = [0.55, 1.0, 1.45, 1.6];

const BLOWS: Record<string, EBlow> = {
  // the head goes down and back, the trunk is rolled away, and the swords on its tusks come up from below
  gore: {
    hit: 48, next: 76, end: 104, dmg: 22, box: { ox: 36, oy: -96, w: 92, h: 84 },
    keys: [
      { t: 0, r: {} }, { t: 20, r: { hx: -9, hy: 25, hr: 0.62, tr: TUCK, dy: 3, tilt: 0.05, ear: 0.15 }, ease: easeInOut }, { t: 28, r: { hx: -11, hy: 26, hr: 0.66, tr: TUCK, dy: 3, tilt: 0.05, ear: 0.1 } },
      { t: 38, r: { hx: -8, hy: 24, hr: 0.6, tr: TUCK, tilt: -0.02, ear: 0.1, nf: [36, 15] }, ease: easeInOut }, { t: 43, r: { hx: 4, hy: 22, hr: 0.45, tr: TUCK, tilt: 0.05, dy: 3, ear: 0.1, nf: [44, 0] }, ease: easeInOut },
      { t: 48, r: { hx: 17, hy: 4, hr: -0.2, tr: TUCK, tilt: 0.02, ear: 0.2, nf: [44, 0] } }, { t: 55, r: { hx: 12, hy: -20, hr: -0.72, tr: [0.8, 0.2, -0.8, -1.6], tilt: -0.07, ear: 1, nf: [44, 0] }, ease: easeOutCubic },
      { t: 72, r: { hx: 10, hy: -16, hr: -0.6, tr: [0.8, 0.5, 0, -0.4], tilt: -0.05, ear: 0.9, nf: [43, 0] } }, { t: 104, r: {}, ease: easeInOut },
    ],
  },
  // the trunk drawn back between its forelegs, then flung out along the ground
  lash: {
    hit: 54, next: 999, end: 104, dmg: 20, peril: 'sweep', box: { ox: 16, oy: -24, w: 146, h: 24 },
    keys: [
      { t: 0, r: {} }, { t: 24, r: { hx: -6, hy: 22, hr: 0.3, tr: UNDER, dy: 4, tilt: 0.08, ear: 1, nf: [18, 0] }, ease: easeInOut }, { t: 34, r: { hx: -8, hy: 24, hr: 0.34, tr: [-0.62, -1.15, -1.45, -1.6], dy: 5, tilt: 0.09, ear: 1, nf: [18, 0] } },
      { t: 44, r: { hx: -4, hy: 22, hr: 0.28, tr: UNDER, dy: 3, tilt: 0.04, ear: 0.8, nf: [32, 14] }, ease: easeInOut }, { t: 49, r: { hx: 4, hy: 22, hr: 0.2, tr: [0.0, -0.3, -0.7, -1.1], dy: 5, tilt: 0.08, ear: 0.5, nf: [40, 0] }, ease: easeInOut },
      { t: 54, r: { hx: 10, hy: 24, hr: 0.05, tr: ALONG, dy: 6, tilt: 0.1, ear: 0.3, nf: [40, 0] } }, { t: 62, r: { hx: 8, hy: 14, hr: -0.15, tr: [1.2, 1.9, 2.4, 2.8], dy: 4, tilt: 0.06, ear: 0.6, nf: [40, 0] }, ease: easeOutCubic },
      { t: 104, r: {}, ease: easeInOut },
    ],
  },
  // up on its hind legs, and the whole of it down again
  stomp: {
    hit: 66, next: 999, end: 122, dmg: 28, box: { ox: -14, oy: -56, w: 108, h: 56 },
    keys: [
      { t: 0, r: {} }, { t: 12, r: { dy: 7, tilt: 0.08, hy: 8, tr: [0.1, 0, 0.2, 0.6] }, ease: easeInOut }, { t: 32, r: { tilt: -0.42, dy: 4, hx: -4, hy: -4, hr: 0.2, tr: UP, ear: 1, nf: [28, 40], ff: [42, 50], nb: [-40, 0], fb: [-28, 0] }, ease: easeInOut },
      { t: 46, r: { tilt: -0.45, dy: 4, hx: -4, hy: -4, hr: 0.22, tr: UP, ear: 1, nf: [30, 42], ff: [44, 52], nb: [-40, 0], fb: [-28, 0] } }, { t: 55, r: { tilt: -0.54, dy: 2, hx: -6, hy: -6, hr: 0.3, tr: UP, ear: 1, nf: [42, 66], ff: [54, 70], nb: [-40, 0], fb: [-28, 0] }, ease: easeInOut },
      { t: 66, r: { tilt: 0.1, dy: 8, hx: 6, hy: 16, hr: 0.2, tr: [0.9, 1.3, 1.2, 1.4], ear: 0.2, nf: [36, 0], ff: [48, 0], nb: [-44, 0], fb: [-32, 0] }, ease: (k) => k * k }, { t: 72, r: { tilt: 0.14, dy: 11, hx: 7, hy: 22, hr: 0.26, tr: LIMP, ear: 0.9, nf: [36, 0], ff: [48, 0] }, ease: easeOutCubic },
      { t: 92, r: { tilt: 0.1, dy: 8, hx: 5, hy: 16, hr: 0.2, tr: LIMP, ear: 0.4, nf: [35, 0], ff: [47, 0] }, ease: easeInOut }, { t: 122, r: {}, ease: easeInOut },
    ],
  },
};
const PAW = 74, RUN = 400;
const PAWING: RKey[] = [
  { t: 0, r: {} }, { t: 10, r: { hy: -8, hr: -0.3, tr: UP, ear: 1 }, ease: easeInOut }, { t: 30, r: { hy: -9, hr: -0.34, tr: UP, ear: 1 } },
  { t: 38, r: { hy: 18, hr: 0.4, tr: TUCK, tilt: 0.05, ear: 0.2, nf: [36, 14] }, ease: easeInOut }, { t: 46, r: { hy: 19, hr: 0.42, tr: TUCK, tilt: 0.06, ear: 0.2, nf: [8, 0] }, ease: easeInOut },
  { t: 56, r: { hy: 20, hr: 0.44, tr: TUCK, tilt: 0.05, ear: 0.2, nf: [37, 14] }, ease: easeInOut }, { t: 65, r: { hy: 21, hr: 0.46, tr: TUCK, tilt: 0.06, ear: 0.2, nf: [6, 0] }, ease: easeInOut }, { t: PAW, r: { hy: 20, hr: 0.44, tr: TUCK, tilt: 0.05, ear: 0.1, nf: [20, 0] }, ease: easeInOut },
];
const KNEEL: Partial<Rig> = { tilt: 0.24, dy: 16, hx: 4, hy: 14, hr: 0.3, tr: LIMP, ear: 0.3, nf: [40, 0], ff: [52, 0], nb: [-44, 0], fb: [-30, 0] };

function between(a: Rig, b: Rig, k: number): Rig {
  const q = (x: number, y: number) => lerp(x, y, k), f = (x: Foot, y: Foot): Foot => [q(x[0], y[0]), q(x[1], y[1])];
  return { tilt: q(a.tilt, b.tilt), dy: q(a.dy, b.dy), hx: q(a.hx, b.hx), hy: q(a.hy, b.hy), hr: q(a.hr, b.hr), ear: q(a.ear, b.ear), tr: a.tr.map((v, i) => q(v, b.tr[i])) as Rig['tr'], nf: f(a.nf, b.nf), ff: f(a.ff, b.ff), nb: f(a.nb, b.nb), fb: f(a.fb, b.fb) };
}
function at(keys: RKey[], t: number): Rig {
  const full = (k: RKey): Rig => ({ ...STAND, ...k.r });
  if (t >= keys[keys.length - 1].t) return full(keys[keys.length - 1]);
  for (let i = 0; i < keys.length - 1; i++) if (t < keys[i + 1].t) { const a = keys[i], b = keys[i + 1], k = clamp((t - a.t) / (b.t - a.t), 0, 1); return between(full(a), full(b), b.ease ? b.ease(k) : k); }
  return full(keys[0]);
}

const HIDE = '#665c69', HIDE_FAR = '#40384a', HIDE_DARK = '#4a4150', HIDE_LIT = '#92879a', NAIL = '#cdbfae', IVORY = '#efe3c6', IVORY_DARK = '#b59f78';
const QUILT = '#7a1f1e', QUILT_DARK = '#4a1214', STEEL = '#8b8e99', STEEL_DARK = '#464853', STEEL_HI = '#dfe3ea', BRASS = '#c4943f', BRASS_DARK = '#6d4a1c';

/**
 * Gajraj, the third champion: a war elephant in plate and quilting, with a sword on each tusk and a driver on its neck.
 * It comes out through the gate the hero's own men have broken.
 *
 * Bigger than anything else in the game, and as honest: the near forefoot lifts STEP frames before a blow lands.
 *   - the tusks, from below: deflect;
 *   - up on its hind legs and down: deflect it as it lands, or be somewhere else;
 *   - the trunk along the ground (perilous): jump;
 *   - the charge. It backs off, trumpets, paws the ground twice, and comes the whole length of the ring. Turn it aside
 *     with a perfect deflect, or jump and let it go by under you: either way it is a long time finding its feet again.
 * It is not the elephant's quarrel. The last blow is for the man on its neck, and then it goes home.
 */
export class Gajraj extends Enemy implements Champion {
  private rig: Rig = STAND; private from: Rig = STAND; private blend = 99; private blendLen = 8; private key = '';
  private clock = 0; private walk = 0; private pace = 0;
  private string: string[] = []; private idx = 0; private hold = 0; private cd = 46; private last = ''; private since = 0;
  private acting = false; private speed = 0; private stuckT = 0; private flip = 0; private landed = false; private shaken = 0;
  private rider = true;
  private far = new RimLayer(1); private body = new RimLayer(1); private skull = new RimLayer(1);

  constructor(x: number, y: number) {
    super(x, y, 100, 104, 500);
    this.name = 'Gajraj'; this.killName = 'gajraj';
    this.isBoss = true; this.lives = 1;
    this.poiseMax = 99999; this.kbResist = 1;
    this.vitalityMult = 0.36; this.staggerKeepsVitality = true;
    this.postureMax = 480; this.postureRegen = 11; this.postureDelay = 70;
    this.answerPostureMult = 0.6; this.deflectStagger = 0; this.guardStates = [];
    this.chakraDrop = 50; this.markLift = 40;
  }
  get marks() { return 1; }
  get beaten() { return this.dead || this.spared; }
  get ready() { return this.state === 'stance'; }
  get lands() { return this.landed; }
  recoverState() { return 'stance'; }
  brokenLen() { return 190; }
  /** the head and forequarters, and the bulk behind them */
  hurtbox() { const f = this.facing; return { x: this.cx - 50 + (f > 0 ? 0 : -24), y: this.y, w: 124, h: this.h }; }

  // ───────────────────────────────────────────── blows
  wait(frames: number) { this.cd = frames; }
  act(blows: string[]) { this.acting = true; if (blows[0] === 'trample') { this.speed = RUN * 0.7; this.newAttack(); this.setState('charge'); } else this.start(blows); }
  private start(blows: string[]) { this.string = blows; this.idx = 0; this.blow(); }
  private blow() { this.hold = this.acting ? 0 : Math.random() < 0.35 ? 14 : 0; this.last = this.string[this.idx]; this.newAttack(); this.setState('blow'); }
  private get current(): EBlow { return BLOWS[this.string[this.idx]] ?? BLOWS.gore; }
  private timeline(t = this.t): number { const still = this.current.hit - STEP; return t <= still ? t : Math.max(still, t - this.hold); }
  threat(): Threat | null {
    const hero = this.goal;
    if (this.state === 'charge') { const gap = (hero - this.cx) * this.facing - 97; return gap > 0 ? { in: Math.max(1, Math.ceil(gap / Math.max(60, this.speed) * 60)), answer: 'deflect' } : null; }
    if (this.state !== 'blow') return null;
    const t = this.timeline(), b = this.current, still = b.hit - STEP;
    if (t >= b.hit) return null;
    return { in: b.hit - t + (this.t <= still ? this.hold : t === still ? Math.max(0, this.hold - (this.t - still)) : 0), answer: b.peril ? 'jump' : 'deflect' };
  }
  private goal = 0;

  onParried(w: World, hb?: Hitbox) {
    super.onParried(w, hb);
    this.shaken = 1;
    if (this.state === 'charge') { // turned aside: all that weight, and nothing to put it into
      this.addPosture(w, 34);
      sfx.play('trumpet', 0.8); w.camera.addTrauma(0.5); w.particles.dust(this.cx + this.facing * 50, this.feetY, 18, this.facing);
      if (this.state === 'charge') this.stagger(112);
    } else if (this.state === 'blow' && this.idx >= this.string.length - 1) this.stagger(48);
  }
  receiveHit(hb: Hitbox, w: World): HitResult { if (this.spared) return 'immune'; const r = super.receiveHit(hb, w); if (r === 'hit') this.shaken = Math.max(this.shaken, 0.3); return r; }
  die(w: World) { this.hp = 1; if (this.state !== 'broken') this.postureBreak(w); }
  postureBreak(w: World) { super.postureBreak(w); sfx.play('trumpet', 0.9); sfx.play('slam', 1); w.camera.addTrauma(0.45); for (const x of [-40, 0, 45]) w.particles.dust(this.cx + this.facing * x, this.feetY, 9); }
  deathblow(w: World) {
    this.credit = true; this.spared = true; this.passive = true; this.engaged = false; this.rider = false; this.posture = 0;
    this.setState('freed'); this.vx = 0;
    sfx.play('kill', 1);
    const s = this.neck(), d = -this.facing, x0 = this.cx + this.facing * s.x, y0 = this.feetY + s.y, floor = this.feetY;
    w.particles.blood(x0, y0 - 12, d, -0.7, 34, 1.2);
    w.fx.push(new CustomFx(2.4, (c, k) => { // the driver, off its neck and down
      const t = k * 2.4, T = 0.62, u = Math.min(1, t / T), y = lerp(y0, floor - 5, u * u) - Math.sin(u * Math.PI) * 26, x = x0 + d * 74 * u;
      c.save(); c.globalAlpha *= Math.min(1, (1 - k) * 3); c.translate(x, y); c.rotate(d * lerp(0, Math.PI * 1.5, u)); c.scale(this.facing, 1); this.driver(c, (q) => q, true); c.restore();
    }));
    w.player.gainChakra(this.chakraDrop);
    w.fx.push(new Ring(this.cx, this.cy, 10, 120, 0.5, '#e8b04a', 4));
    w.time.slowmo(0.9, 0.35); input.rumble(400, 1, 1);
    w.fx.push(new TextPop(this.cx, this.y - 34, 'Masterless', GOLD, 11, 1.8));
  }

  // ───────────────────────────────────────────── deciding
  update(w: World) { this.landed = false; super.update(w); this.animate(w); }
  think(w: World) {
    const p = w.player, adx = this.distX(w), side = Math.sign(p.cx - this.cx) || 1;
    this.goal = p.cx;
    switch (this.state) {
      case 'idle': this.vx = 0; if (this.notices(w, 380, 160)) this.setState('stance'); break;
      case 'stance': {
        this.vx = 0;
        if (this.invuln) { this.facing = side; break; } // (an entrance)
        this.acting = false; this.engaged = this.engaged || !w.battle;
        if (p.state === 'dead') break;
        if (side !== this.facing && adx > 20) { this.setState('turn'); break; }
        if (adx > 150) this.vx = this.facing * 62; else if (adx < 96) this.vx = -this.facing * 44;
        if (--this.cd <= 0 && this.grounded) {
          this.since++;
          if (adx > 230 || this.since > 3 || (this.since > 1 && Math.random() < 0.3)) { this.since = 0; this.setState('back'); break; }
          if (adx < 185) this.start(this.choose());
        }
        break;
      }
      case 'turn':
        this.vx = 0;
        if (this.t === 4) sfx.play('step', 1.4);
        if (this.t === 15) { this.facing *= -1; w.particles.dust(this.cx, this.feetY, 8); }
        if (this.t >= 30) { this.cd = Math.max(8, this.cd - 20); this.setState('stance'); }
        break;
      case 'back': { // room for a run
        if (adx < 300 && this.t < 100) this.vx = -this.facing * 118;
        if (adx >= 300 || this.t >= 100 || (this.t > 8 && this.stuckT > 5)) { this.vx = 0; if (adx < 160) this.start(['stomp']); else this.setState('paw'); } // (stay under its chin and there is no run: it goes up instead)
        break;
      }
      case 'paw':
        this.vx = 0;
        if (this.t < 40 && side !== this.facing) this.facing = side;
        if (this.t === 10) { sfx.play('trumpet', 1); w.camera.addTrauma(0.2); }
        if (this.t === 46 || this.t === 65) { sfx.play('land', 1.3); w.particles.dust(this.cx + this.facing * 14, this.feetY, 9, -this.facing); w.particles.stones(this.cx + this.facing * 10, this.feetY - 2, 4, '#5b4a35'); w.camera.addTrauma(0.12); }
        if (this.t >= PAW && adx < 160) { this.start(['stomp']); break; }
        if (this.t >= PAW) { this.speed = 60; this.newAttack(); this.setState('charge'); }
        break;
      case 'charge': this.charging(w); break;
      case 'blow': this.strike(w); break;
      case 'flinch': this.setState('stance'); break;
      case 'stagger': if (this.t >= this.staggerFrames) { this.cd = 26; this.setState('stance'); } break;
      case 'freed':
        this.vx = 0;
        if (this.t === 62) sfx.play('trumpet', 0.7);
        if (this.t > 120) { this.facing = 1; this.vx = Math.min(74, (this.t - 120) * 1.6); }
        if (this.t > 900 || (this.t > 260 && Math.abs(this.cx - w.camera.x) > w.camera.viewW / 2 + 160)) this.removed = true;
        break;
    }
    this.stuckT = Math.abs(this.x - this.px) < 0.5 ? this.stuckT + 1 : 0;
  }
  private choose(): string[] {
    const opts: [string[], number][] = [[['gore'], 1.1], [['lash'], 1], [['stomp'], 0.9], [['gore', 'lash'], 0.8], [['gore', 'stomp'], 0.7]];
    const list = opts.map(([b, k]) => [b, b[0] === this.last ? k * 0.5 : k] as const);
    let r = Math.random() * list.reduce((a, [, k]) => a + k, 0);
    for (const [b, k] of list) if ((r -= k) <= 0) return b;
    return ['gore'];
  }

  private charging(w: World) {
    const p = w.player, gap = (p.cx - this.cx) * this.facing;
    this.speed = Math.min(RUN, this.speed + 15);
    this.vx = this.facing * this.speed;
    if (this.t % 9 === 0) { sfx.play('land', 1.1); w.camera.addTrauma(0.11); w.particles.dust(this.cx - this.facing * 30, this.feetY, 6, -this.facing); w.particles.stones(this.cx, this.feetY - 2, 2, '#5b4a35'); }
    if (this.acting) { // the entrance: through whoever is there, and on until he is well inside
      if (gap < 70 && gap > -40 && this.t > 3) this.landed = true;
      if (this.t > 110) { this.speed = 0; w.particles.dust(this.cx + this.facing * 40, this.feetY, 14, this.facing); this.setState('stance'); }
      return;
    }
    if (this.t >= 12) this.emit(w, 34, -84, 58, 84, { damage: 26, kbx: this.facing * 420, kby: -240, hitstop: 9, kind: 'heavy', shake: 0.5, crush: 2 });
    const wall = this.t > 24 && this.stuckT > 2;
    if (!wall && this.t < 170) return;
    // the end of the ring: into the wreckage with all of it
    this.speed = 0;
    if (wall) { sfx.play('slam', 1.2); sfx.play('split', 1); w.camera.addTrauma(0.6); w.time.stop(5); w.particles.embers(this.cx + this.facing * 60, this.feetY - 30, 26, '#ffb04a', 190); w.particles.stones(this.cx + this.facing * 60, this.feetY - 20, 14, '#6b472c'); this.addPosture(w, 26); }
    if (this.state === 'charge') { this.shaken = 1; this.stagger(wall ? 104 : 40); this.vx = 0; }
  }

  private strike(w: World) {
    const name = this.string[this.idx], b = this.current, t = this.timeline(), still = b.hit - STEP, moved = t !== this.timeline(this.t - 1) || this.t === 0;
    this.vx = 0;
    if (b.peril && this.t === 1) this.announcePerilous(b.peril, b.hit + this.hold);
    const gap = this.distX(w) - (name === 'stomp' ? 62 : 96);
    if (moved && t >= still + 3 && t <= b.hit - (name === 'stomp' ? 0 : STAMP) && (w.player.cx - this.cx) * this.facing > 0) this.vx = this.facing * clamp(gap * 7, 0, 230);
    if (moved && t === 12) sfx.play('growl', 0.5);
    if (moved && name === 'stomp' && t === 24) sfx.play('trumpet', 0.7);
    if (moved && name !== 'stomp' && t === b.hit - STAMP) { sfx.play('land', 1.2); w.particles.dust(this.cx + this.facing * 42, this.feetY, 8, -this.facing); w.camera.addTrauma(0.14); }
    if (moved && t === b.hit - 3) sfx.play('swishHeavy', 1.2);
    if (moved && t === b.hit) {
      this.landed = true;
      const x = this.cx, y = this.feetY, d = this.facing;
      if (name === 'gore') w.fx.push(new CustomFx(0.2, (c, k) => { c.globalAlpha *= 1 - k; c.strokeStyle = '#f4eedd'; c.lineCap = 'round'; for (const [r, wd] of [[1, 7], [0.86, 3]]) { c.lineWidth = wd * (1 - k) + 0.6; c.beginPath(); c.ellipse(x + d * 52, y - 74, 62 * r, 58 * r, 0, d > 0 ? 0.9 - k * 0.5 : Math.PI - 0.9 + k * 0.5, d > 0 ? -1.05 : Math.PI + 1.05, d > 0); c.stroke(); } }));
      if (name === 'lash') { w.fx.push(new CustomFx(0.24, (c, k) => { c.save(); c.globalAlpha *= 1 - k; c.strokeStyle = '#efe4d2'; c.lineCap = 'round'; c.lineWidth = 8 * (1 - k) + 1; c.beginPath(); c.ellipse(x + d * 84, y - 6, 78 + 10 * k, 11, 0, 0.1, Math.PI - 0.1); c.stroke(); c.restore(); }, false)); w.particles.dust(x + d * 100, y, 16, d); }
      if (name === 'stomp') {
        sfx.play('slam', 1.3); w.camera.addTrauma(0.65); w.time.stop(3);
        for (const o of [36, 48]) { w.particles.dust(x + d * o, y, 14, d); w.particles.dust(x + d * o, y, 10, -d); } w.particles.stones(x + d * 44, y - 2, 16, '#5b4a35');
        w.fx.push(new CustomFx(0.4, (c, k) => { const r = 24 + 104 * easeOutCubic(k); c.save(); c.translate(x + d * 42, y); c.scale(1, 0.2); c.globalAlpha *= (1 - k) * 0.7; c.strokeStyle = '#e8dfc0'; c.lineWidth = 16 * (1 - k) + 1; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); c.restore(); }));
      }
    }
    if (t >= b.hit && t < b.hit + 5) this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, b.peril
      ? { damage: b.dmg, perilous: b.peril, unblockable: true, parryable: false, kind: 'heavy', kbx: this.facing * 240, kby: -220, hitstop: 7, shake: 0.35 }
      : { damage: b.dmg, kbx: this.facing * 320, kby: name === 'gore' ? -260 : -120, hitstop: 8, kind: 'heavy', shake: 0.4, crush: 1.5 });
    if (this.idx < this.string.length - 1 && t >= b.next) {
      if (this.distX(w) < 190 && (w.player.cx - this.cx) * this.facing > 0 && w.player.state !== 'dead') { this.idx++; this.blow(); return; }
      this.string = this.string.slice(0, this.idx + 1);
    }
    if (t >= b.end) { this.cd = Math.round(rand(26, 60)); this.setState('stance'); }
  }

  // ───────────────────────────────────────────── moving
  private animate(w: World) {
    this.clock++; this.shaken *= 0.93;
    const s = this.mien, held = this.seized > 0 || !!this.slain, v = (this.x - this.px) * this.facing;
    const mode = held ? 'broken' : s === 'blow' ? `blow${this.idx}${this.string[this.idx]}` : s === 'charge' ? 'charge' : s === 'broken' || s === 'paw' || s === 'stagger' || s === 'turn' ? s : s === 'freed' && this.t < 70 ? 'rising' : 'afoot';
    if (mode !== this.key) { this.key = mode; this.from = this.rig; this.blend = 0; this.blendLen = mode === 'broken' ? 20 : mode === 'stagger' ? 10 : mode === 'charge' ? 8 : 14; }
    this.pace += (Math.abs(v) - this.pace) * 0.2;
    const run = mode === 'charge', S = run ? 150 : 62, before = Math.floor(this.walk * 4);
    this.walk += v / S;
    const br = Math.sin(this.clock * 0.035), T = this.clock * 0.04;
    let r: Rig;
    if (mode.startsWith('blow')) r = at(this.current.keys, this.timeline());
    else if (mode === 'paw') r = at(PAWING, this.t);
    else if (mode === 'broken') r = { ...STAND, ...KNEEL, dy: 16 + br * 1.4 };
    else if (mode === 'rising') r = between({ ...STAND, ...KNEEL }, { ...STAND, hr: Math.sin(this.t * 0.25) * 0.12, tr: [0.3, 0.2, 0.4, 1], ear: 0.8 }, easeInOut(clamp((this.t - 12) / 50, 0, 1)));
    else if (mode === 'stagger') { const k = Math.max(0, 1 - this.t / 70), q = Math.sin(this.t * 0.32) * k; r = { ...STAND, tilt: 0.04 + q * 0.02, dy: 4, hx: -3, hy: 12 + q * 3, hr: 0.24 + q * 0.26, tr: [0.3 + q * 0.5, 0.2 + q * 0.8, 0.2 + q, 0.6 + q], ear: 0.6 + q * 0.5, nf: [30, 0], ff: [43, 0] }; }
    else {
      // on its feet: hind, fore, hind, fore, three of them always on the ground (two, when it runs)
      const amp = clamp(this.pace / 0.7, 0, 1), duty = run ? 0.5 : 0.7, step = (o: number, x: number): Foot => {
        const ph = (((this.walk + o) % 1) + 1) % 1, on = ph < duty, u = on ? ph / duty : (ph - duty) / (1 - duty), half = (S * duty) / 2;
        return [x + (on ? lerp(half, -half, u) : lerp(-half, half, easeInOut(u))) * amp, on ? 0 : Math.sin(u * Math.PI) * (run ? 22 : 11) * amp];
      };
      const o = run ? [0, 0.16, 0.5, 0.66] : [0, 0.5, 0.75, 0.25], bob = run ? Math.sin(this.walk * Math.PI * 4) : 0;
      r = {
        ...STAND, dy: run ? 4 + bob * 3 : br * 0.7 + Math.abs(Math.sin(this.walk * Math.PI * 4)) * 1.6 * amp, tilt: run ? 0.05 + bob * 0.035 : 0,
        hx: run ? 6 : 0, hy: run ? 20 + bob * 3 : 2 + br * 1.4 + Math.sin(this.walk * Math.PI * 4) * 1.8 * amp, hr: run ? 0.42 : 0.04 + br * 0.03, ear: run ? 0.05 : 0.5 + 0.35 * Math.max(0, Math.sin(this.clock * 0.05)),
        tr: run ? TUCK : [0.2 + 0.08 * Math.sin(T), 0.02 + 0.16 * Math.sin(T - 0.6), 0.1 + 0.24 * Math.sin(T - 1.2), 0.75 + 0.3 * Math.sin(T - 1.8)],
        nf: step(o[0], 24), ff: step(o[1], 37), nb: step(o[2], -47), fb: step(o[3], -35),
      };
      if (!run && amp > 0.4 && Math.floor(this.walk * 4) !== before && this.distX(w) < 420) { sfx.play('step', 1.5); w.camera.addTrauma(0.035); w.particles.dust(this.cx, this.feetY, 2); }
    }
    this.blend++;
    const k = clamp(this.blend / this.blendLen, 0, 1);
    this.rig = k < 1 ? between(this.from, r, easeInOut(k)) : r;
    this.flip = s === 'turn' ? this.t : 0;
  }

  // ───────────────────────────────────────────── drawing
  /** a point on its body, as it stands now */
  private on(x: number, y: number): Vec {
    const r = this.rig, ox = -42, oy = -58, c = Math.cos(r.tilt), s = Math.sin(r.tilt), dx = x - ox, dy = y - oy;
    return { x: ox + dx * c - dy * s, y: oy + dx * s + dy * c + r.dy };
  }
  private neck(): Vec { return this.on(24, -112); }
  mount = 'stamp' as const;
  /** its forehead, or its back behind the driver */
  perches() {
    const r = this.rig, H = this.headAt(), a = r.hr + r.tilt * 0.6, h = { x: H.x + 2 + Math.sin(a) * 27, y: H.y - Math.cos(a) * 27 }, b = this.on(-26, -116), at = (v: Vec, w: number) => ({ x: this.cx + this.facing * v.x, y: this.feetY + v.y, r: w });
    return [at(h, 20), at(b, 32)];
  }
  private headAt(): Vec { const r = this.rig, p = this.on(58, -92); return { x: p.x + r.hx, y: p.y + r.hy }; }

  drawBody(ctx: C, fx: number, fy: number, c: Col) {
    const r = this.rig, probe = c('#123456'), flat = probe === '#123456' ? null : probe;
    const u = this.flip / 30, tw = this.state === 'turn' ? Math.max(0.3, Math.abs(Math.cos(u * Math.PI))) : 1;
    const local = (g: C, fn: () => void) => { g.save(); g.translate(fx, fy); g.scale(this.facing * tw, 1); fn(); g.restore(); };
    const bx = fx - 190, by = fy - 210, bw = 380, bh = 222, rim = '#ffd9a0', H = this.headAt(), hr = r.hr + r.tilt * 0.6 + this.shaken * 0.1 * Math.sin(this.clock * 0.9);
    const inHead = (g: C, fn: () => void) => { g.save(); g.translate(H.x, H.y); g.rotate(hr); fn(); g.restore(); };

    this.far.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      this.leg(g, tone, this.on(33, -58), r.ff, HIDE_FAR, false); this.leg(g, tone, this.on(-38, -60), r.fb, HIDE_FAR, false);
      this.tail(g, tone);
      inHead(g, () => { this.tusk(g, tone, 5, -4, true); fillWith(g, tone(HIDE_FAR), () => smoothClosed(g, [{ x: -2, y: -18 }, { x: -12 - 8 * r.ear, y: -26 }, { x: -20 - 10 * r.ear, y: -10 }, { x: -16 - 8 * r.ear, y: 10 }, { x: -4, y: 8 }], 0.9)); });
    }), flat, rim, 0.8, null);
    if (!flat) local(ctx, () => this.flags(ctx));

    const O = (x: number, y: number) => this.on(x, y), body = [O(-66, -62), O(-63, -90), O(-42, -110), O(-14, -113), O(12, -118), O(34, -114), O(47, -98), O(49, -74), O(38, -52), O(12, -44), O(-18, -42), O(-46, -46)];
    // quilted armour to the knee: it hangs, so its hem does not turn with him
    const drop = (x: number, y: number, sway = 0) => { const p = O(x, -54); return { x: p.x + sway, y: Math.min(-13, p.y + y) }; }, sw = Math.sin(this.walk * Math.PI * 4) * 2 * clamp(this.pace, 0, 1);
    const cover = [O(-64, -84), O(-42, -112), O(-14, -115), O(10, -119), O(30, -112), O(40, -92), drop(40, 24, sw), drop(14, 27, sw * 0.6), drop(-16, 27, -sw * 0.6), drop(-46, 24, -sw), drop(-64, 12, -sw)];
    this.body.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      this.leg(g, tone, this.on(24, -60), r.nf, HIDE, true); this.leg(g, tone, this.on(-46, -62), r.nb, HIDE, true);
      fillWith(g, tone(HIDE), () => smoothClosed(g, body, 0.9));
      polyFill(g, cover, tone(QUILT));
      if (this.rider) { const n = this.neck(); g.save(); g.translate(n.x, n.y); g.rotate(r.tilt * 0.7); this.driver(g, tone, false); g.restore(); }
    }), flat, rim, 0.95, 'rgba(70,50,90,0.3)');
    if (!flat) local(ctx, () => { this.nails(ctx, r.nf); this.nails(ctx, r.nb); this.plates(ctx, cover, O, drop, sw); if (this.rider) { const n = this.neck(); ctx.save(); ctx.translate(n.x, n.y); ctx.rotate(r.tilt * 0.7); this.driver(ctx, (q) => q, true); ctx.restore(); } });

    // the trunk is worked out in the head's own space, but hangs by its weight: its angles are the world's
    const pts: Vec[] = [{ x: 17, y: 4 }], N = 8, seg = 11.4;
    for (let i = 0; i < N; i++) { const q = (i / (N - 1)) * 3, n = Math.min(2, Math.floor(q)), a = lerp(r.tr[n], r.tr[n + 1], q - n) + hr * 0.4, p = pts[i]; pts.push({ x: p.x + Math.sin(a) * seg, y: p.y + Math.cos(a) * seg }); }
    const ground = -3 - H.y; for (const p of pts) { const y = p.x * Math.sin(hr) + p.y * Math.cos(hr); if (y > ground) p.y -= (y - ground) / Math.max(0.4, Math.cos(hr)); } // (it lies on the ground, it does not go into it)
    const trunk = (g: C) => tube(g, pts, (i) => lerp(10, 3.3, Math.pow(i / N, 0.8)));
    this.skull.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => inHead(g, () => {
      fillWith(g, tone(HIDE), () => trunk(g));
      this.tusk(g, tone, 0, 0, false);
      fillWith(g, tone(HIDE), () => smoothClosed(g, [{ x: -20, y: -12 }, { x: -12, y: -25 }, { x: 1, y: -29 }, { x: 13, y: -23 }, { x: 22, y: -9 }, { x: 26, y: 5 }, { x: 19, y: 16 }, { x: 6, y: 20 }, { x: -8, y: 17 }, { x: -20, y: 6 }], 0.9));
      this.ear(g, tone, false);
    })), flat, rim, 0.95, 'rgba(70,50,90,0.28)');
    if (!flat) local(ctx, () => inHead(ctx, () => this.face(ctx, pts)));
  }

  private leg(g: C, tone: (c: string) => string, top: Vec, foot: Foot, col: string, near: boolean) {
    const an = { x: foot[0], y: -8 - foot[1] }, L = 29.5, dx = an.x - top.x, dy = an.y - top.y, d = clamp(Math.hypot(dx, dy), 6, L * 2 - 0.2), base = Math.atan2(dy, dx), a = Math.acos(clamp(d / (2 * L), -1, 1));
    const kn = { x: top.x + Math.cos(base - a) * L, y: top.y + Math.sin(base - a) * L }, q = Math.hypot(dx, dy) > L * 2 ? { x: top.x + Math.cos(base) * L * 2, y: an.y } : an, W = near ? 1 : 0.94;
    fillWith(g, tone(col), () => capsule(g, top, kn, 14.5 * W, 11 * W)); fillWith(g, tone(col), () => capsule(g, kn, q, 11 * W, 9.6 * W));
    fillWith(g, tone(col), () => smoothClosed(g, [{ x: q.x - 9.4 * W, y: q.y - 3 }, { x: q.x + 9.4 * W, y: q.y - 3 }, { x: q.x + 12.4 * W, y: q.y + 5.6 }, { x: q.x + 10.6 * W, y: q.y + 8.4 }, { x: q.x - 9.6 * W, y: q.y + 8.4 }, { x: q.x - 11 * W, y: q.y + 5 }], 0.7));
  }
  private nails(g: C, foot: Foot) { const x = foot[0], y = -foot[1]; for (const o of [2.4, 6.6, 10.2]) fillWith(g, NAIL, () => ellipse(g, x + o, y - 2.2, 1.9, 2.2, 0)); g.strokeStyle = HIDE_DARK; g.lineWidth = 0.9; for (const [k, w] of [[14, 7], [19, 6]]) { g.beginPath(); g.moveTo(x - w, y - k); g.quadraticCurveTo(x, y - k + 2.4, x + w, y - k); g.stroke(); } }
  private tail(g: C, tone: (c: string) => string) { const a = this.on(-64, -84), s = Math.sin(this.clock * 0.05) * 5 - clamp(this.pace, 0, 5) * 3, p = [a, { x: a.x - 7 + s * 0.4, y: a.y + 16 }, { x: a.x - 6 + s, y: a.y + 34 }, { x: a.x - 5 + s * 1.4, y: a.y + 44 }]; fillWith(g, tone(HIDE_FAR), () => tube(g, p, (i) => 3 - i * 0.6)); fillWith(g, tone('#17110f'), () => ellipse(g, p[3].x, p[3].y + 4, 2.3, 6, -s * 0.02)); }

  /** A tusk, and the sword that has been fitted over the end of it. */
  private tusk(g: C, tone: (c: string) => string, ox: number, oy: number, far: boolean) {
    g.save(); g.translate(ox, oy);
    const p = [{ x: 14, y: 9 }, { x: 25, y: 15 }, { x: 37, y: 16 }, { x: 47, y: 12 }];
    polyFill(g, [{ x: 43, y: 9.2 }, { x: 56, y: 3 }, { x: 69, y: -9 }, { x: 77, y: -22 }, { x: 73.6, y: -5 }, { x: 62, y: 9 }, { x: 46, y: 16.6 }], tone(far ? STEEL_DARK : STEEL));
    if (!far) polyFill(g, [{ x: 46, y: 15.4 }, { x: 60, y: 7.4 }, { x: 71, y: -4 }, { x: 77, y: -22 }, { x: 73.6, y: -5 }, { x: 62, y: 9 }, { x: 46, y: 16.6 }], tone(STEEL_HI));
    fillWith(g, tone(far ? IVORY_DARK : IVORY), () => tube(g, p, (i) => 5.2 - i * 0.8));
    fillWith(g, tone(far ? BRASS_DARK : BRASS), () => capsule(g, { x: 40.6, y: 14.8 }, { x: 47, y: 12 }, 4.1, 3.5));
    fillWith(g, tone(far ? BRASS_DARK : BRASS), () => capsule(g, { x: 23, y: 14 }, { x: 25.4, y: 15 }, 5.3, 5.1));
    g.restore();
  }
  private earShape() { const e = this.rig.ear, f = Math.sin(this.clock * 0.06) * 1.6 * (0.4 + e); return [{ x: -3, y: -17 }, { x: -13 - 9 * e, y: -23 - 3 * e }, { x: -25 - 13 * e + f, y: -13 }, { x: -28 - 12 * e + f, y: 3 }, { x: -21 - 8 * e + f * 1.4, y: 19 }, { x: -11 - 3 * e + f, y: 27 }, { x: -7, y: 14 }, { x: -3, y: 2 }]; }
  private ear(g: C, tone: (c: string) => string, _d: boolean) { fillWith(g, tone(HIDE_DARK), () => smoothClosed(g, this.earShape(), 0.9)); }

  private face(g: C, trunk: Vec[]) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    // the ear: its rim, its veins, and three brass rings
    const e = this.earShape();
    line(g, [e[1], e[2], e[3], e[4], e[5]], '#2f2836', 1.1); line(g, [mid(e[0], e[7], 0.4), mid(e[2], e[3], 0.45)], '#3b3344', 1); line(g, [mid(e[0], e[7], 0.6), mid(e[4], e[5], 0.2)], '#3b3344', 1);
    fillWith(g, 'rgba(196,140,150,0.2)', () => smoothClosed(g, [mid(e[0], e[1], 0.5), mid(e[2], e[0], 0.3), mid(e[3], e[7], 0.3), mid(e[4], e[7], 0.4), mid(e[7], e[0], 0.4)], 0.9));
    g.strokeStyle = BRASS; g.lineWidth = 1.5; for (const k of [0.15, 0.5, 0.85]) { const p = mid(e[4], e[5], k); g.beginPath(); g.arc(p.x - 0.5, p.y + 1.6, 2.4, 0, 7); g.stroke(); }
    // folds across the trunk
    for (let i = 1; i < trunk.length - 1; i++) { const a = trunk[i], d = norm(vsub(trunk[i + 1], trunk[i - 1])), n = { x: -d.y, y: d.x }, w = lerp(9, 3, i / trunk.length); for (const k of [0, 0.5]) { const p = vadd(a, vmul(d, k * 11)); line(g, [vadd(p, vmul(n, w * 0.86)), vadd(p, vmul(d, 1.6)), vadd(p, vmul(n, -w * 0.86))], k ? 'rgba(48,40,54,0.5)' : '#40374a', 0.8); } }
    const tip = trunk[trunk.length - 1]; fillWith(g, '#b98a8c', () => circle(g, tip.x, tip.y, 1.7));
    // the war mask: steel over the brow and the root of the trunk, edged with brass, a boss in the middle
    const mask = [{ x: -3, y: -28 }, { x: 11, y: -24.5 }, { x: 21, y: -10 }, { x: 26.5, y: 5 }, { x: 25, y: 15 }, { x: 17, y: 8 }, { x: 12, y: -2 }, { x: 3, y: -11 }];
    fillWith(g, BRASS_DARK, () => smoothClosed(g, mask, 0.7)); g.save(); g.translate(11, -9); g.scale(0.86, 0.88); g.translate(-11, 9); fillWith(g, STEEL, () => smoothClosed(g, mask, 0.7)); g.restore();
    line(g, [{ x: 0, y: -26 }, { x: 11.4, y: -21.6 }, { x: 20, y: -8 }, { x: 24.4, y: 5 }], STEEL_HI, 1.2);
    for (const [x, y] of [[2.5, -20], [9.5, -8.5], [16, 0.5], [21.5, 9]]) { fillWith(g, BRASS_DARK, () => circle(g, x, y, 1.6)); fillWith(g, BRASS, () => circle(g, x - 0.3, y - 0.4, 1.0)); }
    const o = { x: 11.5, y: -14.5 }; fillWith(g, BRASS_DARK, () => circle(g, o.x, o.y, 4.7)); fillWith(g, BRASS, () => circle(g, o.x, o.y, 3.9)); fillWith(g, QUILT, () => circle(g, o.x, o.y, 2.2)); fillWith(g, '#f0cf8a', () => circle(g, o.x - 0.8, o.y - 1, 0.8));
    polyFill(g, [{ x: 10, y: -19 }, { x: 14, y: -34 }, { x: 15, y: -18.4 }], STEEL_DARK); line(g, [{ x: 12, y: -21 }, { x: 14, y: -32 }], STEEL_HI, 0.8); // the spike
    // the eye, small and old, in its nest of creases
    const shut = this.mien === 'broken' || !!this.slain, x = 5, y = -3.4;
    fillWith(g, '#2b2431', () => ellipse(g, x, y, 4.3, 3.1, 0.35));
    if (shut) line(g, [{ x: 2.2, y: -4 }, { x: 5.2, y: -2.6 }, { x: 8, y: -3 }], HIDE_LIT, 0.9);
    else { fillWith(g, this.spared ? '#e9d6a8' : '#ffb84a', () => ellipse(g, x + 0.3, y, 2.3, 1.6, 0.35)); fillWith(g, '#120c10', () => circle(g, x + 0.9, y + 0.1, 0.95)); fillWith(g, '#fff', () => circle(g, x + 0.4, y - 0.5, 0.35)); if (!this.spared) line(g, [{ x: 0.6, y: -7 }, { x: 4.6, y: -6.6 }, { x: 8.6, y: -4 }], '#2b2431', 1.9); }
    line(g, [{ x: 1.4, y: -0.4 }, { x: 5, y: 1.2 }, { x: 8.2, y: 0.4 }], HIDE_DARK, 0.8); line(g, [{ x: 2, y: 2 }, { x: 5.4, y: 3.6 }, { x: 8, y: 3 }], HIDE_DARK, 0.7);
    line(g, [{ x: 13, y: 12 }, { x: 7, y: 16 }, { x: -1, y: 14.6 }], '#352d3d', 1.2); // the mouth
    // painted for war: a line of white dots down the cheek
    for (const [i, q] of [[-9, -9], [-10.6, -3], [-10.4, 3], [-8, 8.6]].entries()) fillWith(g, i % 2 ? '#d8562e' : '#efe3c6', () => circle(g, q[0], q[1], 1.15));
  }

  /** Quilting to the knee, and over it rows of steel, each a little under the one above; a brass-edged hem with bells. */
  private plates(g: C, cover: Vec[], O: (x: number, y: number) => Vec, drop: (x: number, y: number, s?: number) => Vec, sw: number) {
    g.save(); g.beginPath(); cover.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.clip();
    for (let i = 0; i < 9; i++) { const x = -62 + i * 12.6; line(g, [O(x, -70), O(x, -54), drop(x, 30, sw * (x / 50))], QUILT_DARK, 1.3); }
    for (let row = 3; row >= 0; row--) for (let i = 0; i < 9; i++) {
      const x = -66 + i * 12 + (row % 2) * 6, y = -114 + row * 13.4, p = O(x, y), q = O(x + 11.2, y), v = O(x + 10.6, y + 15), u = O(x + 0.6, y + 15), low = O(x + 5.6, y + 18);
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.lineTo(v.x, v.y); g.quadraticCurveTo(low.x, low.y, u.x, u.y); g.closePath(); g.fillStyle = (i + row) % 3 ? STEEL : '#7c7f8b'; g.fill(); g.strokeStyle = STEEL_DARK; g.lineWidth = 1.1; g.stroke();
      line(g, [mid(p, q, 0.16), mid(u, v, 0.16)], 'rgba(230,234,242,0.55)', 1); fillWith(g, BRASS, () => circle(g, lerp(p.x, v.x, 0.5), lerp(p.y, v.y, 0.52), 1.15));
    }
    const shade = g.createLinearGradient(0, -118, 0, -14); shade.addColorStop(0, 'rgba(255,206,140,0.28)'); shade.addColorStop(0.3, 'rgba(255,190,120,0)'); shade.addColorStop(0.65, 'rgba(24,10,24,0.1)'); shade.addColorStop(1, 'rgba(24,10,24,0.45)');
    g.fillStyle = shade; g.fillRect(-90, -140, 190, 140);
    g.restore();
    const hem = cover.slice(6); line(g, hem, BRASS_DARK, 3.6); line(g, hem, BRASS, 2.1);
    for (const [i, [x, y, k]] of [[-46, 24, -1], [-16, 27, -0.6], [14, 27, 0.6], [40, 24, 1]].entries()) { const p = drop(x, y, sw * k), s = Math.sin(this.clock * 0.12 + i) * 0.8; fillWith(g, BRASS_DARK, () => circle(g, p.x + s, p.y + 3, 2.6)); fillWith(g, '#e6bf69', () => circle(g, p.x + s - 0.4, p.y + 2.5, 1.7)); }
    line(g, [O(33, -112), O(44, -92), O(42, -66)], BRASS_DARK, 4.4); line(g, [O(33, -112), O(44, -92), O(42, -66)], BRASS, 2.6); // the collar
  }
  private flags(g: C) { for (const [x, h] of [[-40, 52], [-24, 60]]) { const p = this.on(x, -108); drawFlag(g, p.x, p.y, h, -1, this.clock / 60 + x, COLOURS.foe, 26, 15); } }

  /** The driver on its neck: a small man with a hooked goad. Where he sits is (0, 0). */
  private driver(g: C, tone: (c: string) => string, detail: boolean) {
    const busy = this.state === 'charge' || this.state === 'blow' || this.state === 'paw', a = busy ? -0.5 + Math.sin(this.clock * 0.3) * 0.5 : 0.35 + Math.sin(this.clock * 0.05) * 0.06, sh = { x: -1.2, y: -16 }, el = { x: sh.x + Math.cos(a) * 6.4, y: sh.y + Math.sin(a) * 6.4 }, ha = { x: el.x + Math.cos(a - 0.7) * 6, y: el.y + Math.sin(a - 0.7) * 6 };
    const g0 = { x: ha.x - 5, y: ha.y + 7 }, g1 = { x: ha.x + 8.4, y: ha.y - 11.8 };
    if (!detail) {
      fillWith(g, tone('#c9b78e'), () => { capsule(g, { x: -1, y: -4 }, { x: 7, y: -1 }, 3.8, 3.2); capsule(g, { x: 7, y: -1 }, { x: 5, y: 9 }, 3, 1.9); });
      fillWith(g, tone('#7d4f31'), () => capsule(g, { x: 5, y: 9 }, { x: 8.6, y: 10.6 }, 1.6, 1.2));
      fillWith(g, tone('#4f1a1c'), () => smoothClosed(g, [{ x: -4.6, y: -2 }, { x: 3.4, y: -2 }, { x: 3.2, y: -10 }, { x: 2.0, y: -18 }, { x: -3.8, y: -18 }, { x: -5.2, y: -10 }], 0.8));
      fillWith(g, tone('#7d4f31'), () => { capsule(g, { x: -0.6, y: -18 }, { x: 0.4, y: -22 }, 1.9, 1.8); });
      fillWith(g, tone('#7d4f31'), () => smoothClosed(g, [{ x: -2, y: -26 }, { x: 3, y: -26.4 }, { x: 4.6, y: -23 }, { x: 3.2, y: -20 }, { x: -0.6, y: -20.4 }], 0.8));
      fillWith(g, tone('#97201d'), () => smoothClosed(g, [{ x: 4.2, y: -25.2 }, { x: 4.0, y: -29 }, { x: 0, y: -31 }, { x: -4.4, y: -29 }, { x: -4.4, y: -25 }, { x: -7.2, y: -20 }, { x: -4.6, y: -20.4 }, { x: -2.4, y: -24.4 }], 0.8));
      fillWith(g, tone('#7a5232'), () => capsule(g, g0, g1, 0.95, 0.95)); fillWith(g, tone(STEEL), () => { g.moveTo(g1.x - 1, g1.y - 1); g.lineTo(g1.x + 3.2, g1.y - 5); g.lineTo(g1.x + 1.4, g1.y + 0.6); g.closePath(); });
      g.strokeStyle = tone(STEEL); g.lineWidth = 1.5; g.lineCap = 'round'; g.beginPath(); g.arc(g1.x + 3, g1.y + 2.6, 3, -2.6, 0.9); g.stroke();
      fillWith(g, tone('#4f1a1c'), () => capsule(g, sh, el, 2.6, 2.1)); fillWith(g, tone('#7d4f31'), () => { capsule(g, el, ha, 1.7, 1.4); circle(g, ha.x, ha.y, 1.7); });
      return;
    }
    if (g.globalAlpha < 1 || !this.rider) this.driver(g, tone, false); // (falling: there is no layer under it)
    line(g, [{ x: 3.8, y: -26 }, { x: 0, y: -27.4 }, { x: -4, y: -25.8 }], '#5f1312', 0.7); line(g, [{ x: 3.6, y: -28.2 }, { x: 0, y: -29.2 }, { x: -3.8, y: -27.8 }], '#5f1312', 0.6);
    line(g, [{ x: 2, y: -24.4 }, { x: 3.7, y: -24.1 }], '#17110f', 0.7); fillWith(g, '#17110f', () => circle(g, 3.0, -23.5, 0.5)); line(g, [{ x: 4.2, y: -21.8 }, { x: 2.6, y: -21.7 }, { x: 1.6, y: -22.2 }], '#17110f', 0.9);
    line(g, [{ x: -4.8, y: -4 }, { x: 3.4, y: -4 }], '#c98a2b', 1.7);
  }
}
