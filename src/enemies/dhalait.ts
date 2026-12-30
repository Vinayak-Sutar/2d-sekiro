import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand, vadd, vmul, vsub } from '../core/math';
import { FALLEN } from '../combat/kills';
import { Looks, beads, beardShape, cloth, faceDetails, rollLooks, shade } from '../character/looks';
import { sfx } from '../core/audio';
import type { Hitbox } from '../combat/hitbox';
import { Ring, SlashArc, TextPop } from '../render/fx';
import { Gait, Plant } from '../character/gait';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { IDLE, Joints, Pose, mixPose, pose, solve } from '../character/skeleton';
import { GOLD_DARK, P, RimLayer, arm, band, fillWith, leg, line, mid, norm, polyFill, torsoVeer } from '../character/warrior';
import { Col, DT, Enemy, HitResult } from './enemy';
import { Blow, Key, STAMP, STEP, choke, drawing } from './keyed';
import { Cast, HALF, Shield, Splinters, chips, drawShield, drawShieldFire } from './shield';
import type { World } from '../world';

/**
 * Dhalait, the shield-bearer: a lean man behind a hide shield as tall as his chest and shins, a short broad sword
 * low at his side. He is a lock, and there are several keys:
 *   - a thrust (hold attack) splits the shield in one;
 *   - fire burns it: he holds the blazing thing for a moment, then throws it away;
 *   - cuts do wear it down, but it takes about eight, and he answers a flurry with a shove;
 *   - he turns slowly, so there is also the way over his head.
 * Without it he is an ordinary man: two sword hits, and any of them stops him.
 * He can also be deflected like anyone else, which throws the shield wide for a moment.
 */
const COVER = { armB: 0.62, elbB: 0.62 };
const READY: Partial<Pose> = { lean: 0.1, chest: 0.05, head: 0.0, armF: -0.62, elbF: 1.2, sword: -0.12, edge: 1, two: 0, twist: 0.2, eye: 1, ...COVER };
const BARE: Partial<Pose> = { ...READY, lean: 0.06, armF: 0.35, elbF: 1.25, sword: -0.95, twist: -0.3, armB: 0.5, elbB: 0.9 };
const HIGH: Partial<Pose> = { lean: -0.08, chest: -0.1, head: 0.06, armF: 2.85, elbF: 0.9, sword: -2.3, edge: 1, two: 0, twist: -0.5, eye: 1, ...COVER };
const TUCK: Partial<Pose> = { lean: -0.12, chest: -0.06, head: 0.12, armF: -0.7, elbF: 1.0, sword: 0.1, edge: 1, two: 0, twist: -0.5, eye: 1, armB: 0.15, elbB: 1.15 };
const RAM: Partial<Pose> = { lean: 0.42, chest: 0.12, head: -0.22, armF: -0.95, elbF: 0.6, sword: 0.35, edge: 1, two: 0, twist: 0.75, eye: 1, armB: 1.42, elbB: 0.06 };

const BLOWS: Record<'cut' | 'shove', Blow> = {
  // the sword comes up over the rim, and down across it. The shield swings wide as it falls: that is the gap
  cut: {
    hit: 42, next: 999, end: 76, dmg: 14, box: { ox: -4, oy: -52, w: 50, h: 50 }, arc: [-2.0, 0.65],
    keys: [
      { t: 0, p: READY, hip: 18.8, f: [9, 0], b: [-9, 0] },
      { t: 14, p: HIGH, hip: 19.6, hx: -1.6, f: [8, 0], b: [-9, 0], ease: easeInOut },
      { t: 22, p: { ...HIGH, sword: -2.4 }, hip: 19.5, hx: -1.8, f: [8, 0], b: [-9, 0] },
      { t: 32, p: { ...HIGH, sword: -2.45, lean: -0.1 }, hip: 20, hx: -0.4, f: [13, 6.3], b: [-9, 0], ease: easeInOut },
      { t: 37, p: { ...HIGH, lean: 0.04, armF: 2.7, sword: -2.15, armB: 0.4, elbB: 0.6, twist: -0.2 }, hip: 18.4, hx: 3.2, f: [16, 0], b: [-8.5, 0], ease: easeInOut },
      { t: 42, p: { lean: 0.28, chest: 0.06, head: -0.14, armF: 1.4, elbF: 0.1, sword: 0.1, edge: 1, two: 0, twist: 0.5, eye: 1, armB: -0.5, elbB: 0.5 }, hip: 17.2, hx: 5, f: [16, 0], b: [-8, 0] },
      { t: 46, p: { lean: 0.34, chest: 0.1, head: -0.18, armF: 0.66, elbF: 0.14, sword: 0.35, edge: 1, two: 0, twist: 0.65, eye: 1, armB: -0.75, elbB: 0.4 }, hip: 16.8, hx: 5.2, f: [16, 0], b: [-8, 0], ease: easeOutCubic },
      { t: 60, p: { lean: 0.32, chest: 0.1, head: -0.16, armF: 0.6, elbF: 0.16, sword: 0.35, edge: 1, two: 0, twist: 0.6, eye: 1, armB: -0.7, elbB: 0.42 }, hip: 17, hx: 5, f: [16, 0], b: [-8, 0] },
      { t: 76, p: READY, hip: 18.8, hx: 2.4, f: [12, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
  // drawn in against his shoulder, then the whole of it driven at you
  shove: {
    hit: 34, next: 999, end: 62, dmg: 9, heavy: true, box: { ox: 0, oy: -44, w: 40, h: 42 },
    keys: [
      { t: 0, p: READY, hip: 18.8, f: [9, 0], b: [-9, 0] },
      { t: 12, p: TUCK, hip: 17.4, hx: -3.4, f: [8, 0], b: [-9, 0], ease: easeInOut },
      { t: 24, p: { ...TUCK, lean: -0.15 }, hip: 18, hx: -2.2, f: [13, 5.5], b: [-9, 0], ease: easeInOut },
      { t: 29, p: { ...TUCK, lean: 0.1, twist: -0.2 }, hip: 17, hx: 2.4, f: [17, 0], b: [-9, 0], ease: easeInOut },
      { t: 34, p: RAM, hip: 16.2, hx: 6.2, f: [17, 0], b: [-8.5, 0] },
      { t: 42, p: { ...RAM, lean: 0.45 }, hip: 16, hx: 6.4, f: [17, 0], b: [-8.5, 0], ease: easeOutCubic },
      { t: 62, p: READY, hip: 18.8, hx: 2.6, f: [12.5, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
};
type BlowName = keyof typeof BLOWS;

const READY_KEY: Key = { t: 0, p: BARE, hip: 19, f: [8.5, 0], b: [-8.5, 0] };
const REEL: Key = { t: 0, p: { lean: -0.24, chest: -0.12, head: 0.2, armF: 0.9, elbF: 0.7, sword: -1.2, edge: 1, armB: -0.6, elbB: 0.5, twist: -0.5, eye: 3 }, hip: 19, hx: -2.8, f: [5, 0], b: [-11, 0] };
/** the shield gone out of his hand: flung open, up on his heels */
const SPLIT: Key = { t: 0, p: { lean: -0.32, chest: -0.2, head: 0.28, armF: -0.9, elbF: 0.3, sword: 2.6, edge: 1, armB: 1.75, elbB: 0.35, twist: 0.4, eye: 3 }, hip: 18.2, hx: -4, f: [4, 0], b: [-13, 0] };
const BROKEN: Key = { t: 0, p: { lean: 0.24, chest: 0.14, head: 0.26, armF: -0.4, elbF: 0.3, sword: 2.9, edge: -1, armB: 0.35, elbB: 0.5, twist: -0.6, eye: 3 }, hip: 13.4, hx: -0.6, f: [8, 0], b: [-9, 0] };
const SEIZED: Key = { t: 0, p: { lean: -0.12, chest: -0.1, head: 0.3, armF: 0.1, elbF: 0.2, sword: 1.2, fore: 0.6, armB: -0.3, elbB: 0.4, twist: -0.2, eye: 3 }, hip: 18.8, hx: 0, f: [5, 0], b: [-6, 0] };
const RISE: Key = { t: 0, p: { lean: 0.42, chest: 0.16, head: -0.16, armF: 0.35, elbF: 0.7, sword: 0.1, edge: 1, armB: 0.6, elbB: 0.2, twist: 0.1, eye: 1 }, hip: 12.6, hx: -1, f: [8, 0], b: [-8, 0] };
const FLAT = pose({ ground: false, rot: -1.45, lift: -21, eye: 3, roll: 1, legF: 0.55, kneeF: 0.75, legB: 0.12, kneeB: 0.35, armF: 0.35, elbF: 0.15, armB: -0.3, elbB: 0.3, sword: 1.45, edge: -1, twist: -0.4 });

/** It is alight: held off at arm's length with his face turned away, then slung from him. */
const TOSS = 74, FREE = 100;
const AWAY: Partial<Pose> = { lean: -0.26, chest: -0.2, head: -0.3, armF: -0.7, elbF: 0.5, sword: 2.5, edge: 1, two: 0, armB: 1.5, elbB: 0.12, twist: 0.5, eye: 3 };
const PANIC: Key[] = [
  { t: 0, p: { ...READY, lean: -0.1, eye: 3 }, hip: 18.6, hx: -1, f: [8, 0], b: [-10, 0] },
  { t: 9, p: AWAY, hip: 18.6, hx: -3.4, f: [6, 0], b: [-12, 0], ease: easeOutCubic },
  { t: 58, p: { ...AWAY, lean: -0.3 }, hip: 18.2, hx: -3.8, f: [6, 0], b: [-12, 0], ease: easeInOut },
  { t: 68, p: { ...AWAY, lean: 0.05, chest: 0.05, head: -0.1, armB: 0.1, elbB: 0.5, twist: -0.6 }, hip: 17, hx: -3, f: [6, 0], b: [-12, 0], ease: easeInOut },
  { t: TOSS, p: { ...AWAY, lean: 0.2, chest: 0.0, head: -0.1, armB: 1.9, elbB: 0.1, twist: 0.9 }, hip: 18, hx: 2, f: [9, 0], b: [-11, 0] },
  { t: FREE, p: BARE, hip: 19, hx: 0, f: [8.5, 0], b: [-8.5, 0], ease: easeInOut },
];
const DOWN = { lie: 40, knee: 56, up: 74 };
/** frames before he has come round to face someone who has got behind him */
const TURN = 20;

// a dark coat, a head-cloth of mustard, rust or leaf green, the hair in a knot above it
const COATS = ['#35485a', '#4a3a52', '#3d4f3a', '#56382e', '#35485a'], WRAPS = ['#c98a2b', '#a8452a', '#7c8a3a', '#c98a2b'], DHOTIS = ['#b3a27c', '#a9a48f', '#988a6c'];
function dress(l: Looks) {
  const skin = shade('#7d4f31', l.skin), coat = cloth(COATS, l.cloth, l.fade), wrap = cloth(WRAPS, l.wrap, l.fade * 0.6), dhoti = cloth(DHOTIS, l.extra, l.fade);
  return {
    SKIN: skin, SKIN_FAR: shade(skin, 0.7), SKIN_SHADE: shade(skin, 0.69),
    DHOTI: dhoti, DHOTI_FAR: shade(dhoti, 0.65), DHOTI_SHADE: shade(dhoti, 0.73),
    COAT: coat, COAT_SHADE: shade(coat, 0.66), WRAP: wrap, WRAP_SHADE: shade(wrap, 0.67),
  };
}
const LEATHER = '#3d281b', IRON = '#a3a19c', IRON_HI = '#ebe7dd', HAIR = '#17110f';

export class Dhalait extends Enemy {
  shield: Shield | null = new Shield();
  private gait = new Gait();
  private plant = new Plant();
  private pose: Pose = IDLE;
  private joints: Joints = solve(IDLE);
  private from: Pose = IDLE;
  private blend = 99;
  private blendLen = 7;
  private key = '';
  private clock = Math.floor(Math.random() * 200);
  private drawnFacing = 1;
  private lead = true;
  private blow: BlowName = 'cut';
  private cd = Math.round(rand(40, 70));
  private behind = 0;
  /** blows taken on the shield in quick succession: the third is answered */
  private pelted = 0; private peltT = 0;
  /** deflects in a row: the second, if it comes soon enough, breaks his stance */
  private deflects = 0; private deflectT = 0;
  /** how the shield hangs: its lean, and how much of its face is seen */
  private tilt = 0.05; private wide = 6;
  private far = new RimLayer(0.6);
  private body = new RimLayer(0.6);
  private front = new RimLayer(0.6);
  private dress: ReturnType<typeof dress>;

  constructor(x: number, y: number, seed?: number) {
    super(x, y, 16, 46, 34);
    this.name = 'Dhalait';
    this.killName = 'dhalait';
    this.looks = rollLooks(seed);
    this.dress = dress(this.looks);
    this.swordHits = 2;
    this.poiseMax = 1;
    this.kbResist = 0.35;
    this.postureMax = 60;
    this.postureRegen = 16;
    this.deflectStagger = 44;
    this.guardStates = [];
    this.chakraDrop = 14;
    this.stalkable = true;
    this.markLift = 8 + (this.looks.tall - 1) * 46;
    this.wooden = true;
  }

  /** A side's colours, over his own. */
  wear(coat: string, wrap: string, dhoti: string) {
    const f = 0.9 + this.looks!.fade * 0.2;
    Object.assign(this.dress, { COAT: shade(coat, f), COAT_SHADE: shade(coat, 0.66 * f), WRAP: shade(wrap, f), WRAP_SHADE: shade(wrap, 0.67 * f), DHOTI: shade(dhoti, f), DHOTI_FAR: shade(dhoti, 0.65 * f), DHOTI_SHADE: shade(dhoti, 0.73 * f) });
    return this;
  }
  recoverState() { return 'stance'; }

  onParried(w: World, hb?: Hitbox) {
    this.deflects = this.deflectT > 0 ? this.deflects + 1 : 1;
    this.deflectT = 420;
    if (this.deflects >= 2) { this.deflects = 0; this.addPosture(w, this.postureMax); }
    else super.onParried(w, hb);
  }
  onPoiseBreak(_w: World) { if (this.state !== 'broken' && this.state !== 'down' && this.state !== 'ablaze') this.setState('flinch'); }

  thrownDown(w: World) { this.onSwept(w); }
  onSwept(w: World) {
    if (this.state === 'broken' || this.state === 'down') return;
    this.setState('down');
    this.vx = -this.facing * 30;
    w.particles.dust(this.cx, this.feetY, 6);
    sfx.play('cloth');
  }

  /** Is the shield between him and what comes from there? */
  covers(srcX: number): boolean {
    if (!this.shield?.whole || this.dead || this.held || this.seized > 0) return false;
    if (Math.sign(srcX - this.cx) !== this.facing) return false;
    if (this.state === 'stance') return true;
    if (this.state !== 'blow') return false;
    return this.blow === 'shove' ? this.t < BLOWS.shove.hit + 12 : this.t < BLOWS.cut.hit - STAMP; // it swings wide with the cut
  }

  /** A deathblow from the front begins by cutting what is left of his shield out of his hand. */
  killBeat(w: World, kind: string): boolean {
    if (kind !== 'shield' || !this.shield) return false;
    const at = this.shieldAt();
    w.actors.push(new Splinters(w, at.x, at.y, -this.facing, this.facing, this.feetY, this.shield.worn, true));
    this.shield = null;
    return true;
  }

  /** The fire goes to the shield first, if he still has one. */
  ignite(frames: number) { if (!this.shield) super.ignite(frames); }

  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.dead || this.invuln) return 'immune';
    const s = this.shield;
    // over it and under it: a plunge from above, and what runs along the ground. A blast finds it from any side
    const round = hb.kind === 'pogo' || hb.kind === 'dive' || hb.kind === 'ripple';
    const lit = !!s?.whole && (hb.fire ?? 0) >= 1 && !round;
    if (!s || round || !(this.covers(hb.srcX) || lit)) return super.receiveHit(hb, w);
    const dir = Math.sign(this.cx - hb.srcX) || -this.facing, at = this.shieldAt(), was = s.left;
    this.barsT = 0;
    if (this.unaware) this.notice(w);
    const end = s.take(hb);
    if (end === 'splits') {
      w.lesson?.note(hb.kind === 'thrust' ? 'split' : 'worn', w);
      this.shield = null;
      w.actors.push(new Splinters(w, at.x, at.y, dir, this.facing, this.feetY, 1 - was / s.max));
      if (hb.kind === 'thrust') w.fx.push(new TextPop(this.cx, this.y - 10, 'Shield split', '#ffe0a0', 10, 0.9));
      this.addPosture(w, 14);
      if (this.state !== 'broken') this.stagger(56);
      this.vx = dir * 150;
      return 'blocked';
    }
    if (end === 'catches') {
      this.held = null;
      this.setState('ablaze');
      this.vx = dir * 190;
      sfx.play('fireBlow', 0.8);
      w.fx.push(new Ring(at.x, at.y, 6, 44, 0.3, '#ffcf6a', 3));
      w.particles.embers(at.x, at.y, 26, '#ffb04a', 170);
      return 'blocked';
    }
    chips(w, at.x, at.y, -dir, hb.fire ? 3 : 7);
    if (hb.fire) w.particles.embers(at.x, at.y, 8, '#ff9a4a', 90);
    this.addPosture(w, hb.damage * 0.3);
    this.vx = dir * 46;
    if (hb.kind !== 'proj') { this.pelted = this.peltT > 0 ? this.pelted + 1 : 1; this.peltT = 55; }
    return 'blocked';
  }

  die(w: World) {
    super.die(w);
    if (!this.shield) return;
    const at = this.shieldAt();
    w.actors.push(new Cast(at.x, at.y, this.facing * 60, -150, this.facing, this.feetY, this.shield.worn, this.shield.burning > 0));
    this.shield = null;
  }

  update(w: World) {
    super.update(w);
    this.shield?.tick();
    if (this.peltT > 0) this.peltT--;
    if (this.deflectT > 0) this.deflectT--;
    this.animate();
    const s = this.shield;
    if (s && (s.burning > 0 || s.heat > 0.3) && w.frame % (s.burning ? 2 : 9) === 0) {
      const at = this.shieldAt();
      w.particles.embers(at.x, at.y + rand(-14, 10), 1, Math.random() < 0.5 ? '#ff9a4a' : '#ffd257', s.burning ? 70 : 24);
    }
  }

  think(w: World) {
    const adx = this.distX(w), p = w.player;
    switch (this.state) {
      case 'idle':
        this.patrol(32, 46);
        if (this.notices(w, 240, 110)) { this.cd = Math.round(rand(40, 64)); this.setState('stance'); }
        break;
      case 'stance': {
        if (p.state === 'dead') { this.vx = 0; if (this.t > 90) this.setState('idle'); break; }
        // a tall shield is slow to bring round
        const wants = p.cx < this.cx ? -1 : 1;
        this.behind = wants !== this.facing ? this.behind + 1 : 0;
        if (this.behind > (this.shield ? TURN : 4)) { this.facing = wants; this.behind = 0; sfx.play('cloth', 0.5); }
        const busy = this.waits(w), want = busy ? 104 : this.shield ? 58 : 66;
        if (wants !== this.facing) this.vx = 0;
        else if (adx > want + 12) this.vx = this.facing * (adx > 180 ? 88 : this.shield ? 50 : 66);
        else if (adx < want - 34) this.vx = -this.facing * 34;
        else this.vx = 0;
        for (const e of w.enemies) {
          if (e === this || e.dead || e.passive || Math.abs(e.cx - this.cx) > 30) continue;
          this.vx += (Math.sign(this.cx - e.cx) || (w.enemies.indexOf(this) % 2 ? 1 : -1)) * 46;
        }
        const enough = !!this.shield && this.pelted >= 3 && adx < 74;
        if (this.cd > 0) this.cd--;
        if (!this.still && wants === this.facing && this.grounded && this.distY(w) < 70 && (enough || (!busy && this.cd <= 0 && adx < 96))) {
          this.blow = this.shield && (enough || (adx < 62 && Math.random() < 0.5)) ? 'shove' : 'cut';
          this.pelted = 0;
          this.lead = this.joints.anF.x >= this.joints.anB.x;
          this.newAttack();
          this.setState('blow');
        }
        break;
      }
      case 'blow': this.strike(w); break;
      case 'ablaze': this.burn(w); break;
      case 'flinch':
        if (this.t >= 22) { this.cd = Math.max(this.cd, 24); this.setState('stance'); }
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 26; this.setState('stance'); }
        break;
      case 'down':
        if (this.t === 9) { sfx.play('land', 0.7); w.particles.dust(this.cx - this.facing * 14, this.feetY, 7); }
        if (this.t >= DOWN.up) { this.cd = 30; this.setState('stance'); }
        break;
    }
    // whatever took it out of his hands, he will not go on holding a burning shield
    if (this.shield && this.shield.burning > 120) this.letFall(w, this.facing * 70, -120);
  }

  private letFall(w: World, vx: number, vy: number) {
    const at = this.shieldAt();
    w.actors.push(new Cast(at.x, at.y, vx, vy, this.facing, this.feetY, this.shield!.worn, this.shield!.burning > 0));
    this.shield = null;
  }

  private burn(w: World) {
    if (this.t < 26 && this.t % 6 === 0) this.vx = -this.facing * 60;
    if (this.t === TOSS - 8) sfx.play('cloth');
    if (this.t === TOSS && this.shield) { sfx.play('swishHeavy', 0.7); this.letFall(w, this.facing * 60, -180); }
    if (this.t >= FREE) { this.cd = 30; this.setState('stance'); }
  }

  private strike(w: World) {
    const b = BLOWS[this.blow], t = this.t, still = b.hit - STEP, shove = this.blow === 'shove';
    this.vx = 0;
    if (t < still) this.facePlayer(w);
    const gap = this.distX(w) - (shove ? 30 : 40);
    if (t >= still + 3 && t <= b.hit - STAMP && (w.player.cx - this.cx) * this.facing > 0) this.vx = this.facing * clamp(gap * 9, 0, 250);
    if (t === still + 1) sfx.play('cloth', 0.7);
    if (t === b.hit - STAMP) { sfx.play('land', 0.55); w.particles.dust(this.cx + this.facing * 16, this.feetY, 3, -this.facing); }
    if (t === b.hit - 2) sfx.play(shove ? 'swishHeavy' : 'swish', 0.8);
    if (t === b.hit && b.arc) {
      const [a0, a1] = this.facing > 0 ? b.arc : [Math.PI - b.arc[0], Math.PI - b.arc[1]];
      w.fx.push(new SlashArc(this.cx + this.facing * 10, this.feetY - 26, 29, a0, a1, 5, 0.15, '#efe2c4'));
    }
    if (t >= b.hit && t < b.hit + 4) this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, { damage: b.dmg, kbx: this.facing * (shove ? 330 : 170), hitstop: 5, kind: shove ? 'slam' : 'slash', crush: shove ? 1.8 : 1, shake: shove ? 0.24 : 0.14 });
    if (t >= b.end) { this.cd = Math.round(rand(44, 92)); this.setState('stance'); }
  }

  // ───────────────────────────────────────────── moving
  private animate() {
    this.clock++;
    const s = this.dead ? 'dead' : this.mien, sl = !this.dead && this.slain?.kill.foe ? this.slain : null, held = !this.dead && (this.seized > 0 || !!this.slain);
    const afoot = !held && (s === 'stance' || s === 'idle'), bare = !this.shield;
    const key = sl ? 'slain' : held ? 'held' : s === 'blow' ? `blow:${this.blow}` : afoot ? 'afoot' : s;
    if (key !== this.key) {
      this.key = key;
      this.from = this.pose;
      this.blend = 0;
      this.blendLen = sl ? 7 : this.fell && s === 'dead' ? 20 : s === 'flinch' || s === 'stagger' || s === 'ablaze' ? 4 : s === 'down' ? 9 : s === 'dead' ? 16 : s === 'broken' ? 10 : afoot ? 12 : 6;
    }
    let target: Pose;
    if (afoot) {
      target = this.gait.update({
        cx: this.cx, vx: (this.x - this.px) / DT, facing: this.facing, dt: DT, time: this.clock / 60,
        ready: s === 'stance' ? 1 : 0, sneaking: false, crouching: false, free: s === 'idle' ? 1 : 0,
      }, this.joints);
      const br = Math.sin(this.clock * 0.05) * 0.03, g = { lean: target.lean, chest: target.chest, head: target.head };
      if (s === 'stance') {
        Object.assign(target, bare ? BARE : READY, g, { fore: 0 });
        target.armF += br; target.sword += br;
        if (!bare) { target.armB += br * 0.6 - 0.2 * this.shield!.jolt; target.lean += 0.06 - 0.12 * this.shield!.jolt; }
      } else Object.assign(target, { armF: -0.12 + br, elbF: 0.35, sword: 1.25, edge: -1, two: 0, fore: 0, twist: -0.1, armB: 0.3 + br, elbB: 0.5 }); // on his rounds: sword hanging, the shield before him
      if (this.dazed > 0) choke(target, this.clock, bare ? 1 : 0.25);
    } else {
      this.gait.release();
      target = sl ? drawing(sl.kill.foe!, sl.t, this.lead) : held ? drawing([SEIZED], 0, this.lead)
        : s === 'blow' ? drawing(BLOWS[this.blow].keys, this.t, this.lead)
        : s === 'ablaze' ? drawing(PANIC, this.t, this.lead)
        : s === 'down' ? this.onTheGround() : s === 'dead' ? (this.fell ? FALLEN[this.fell] : FLAT)
        : s === 'broken' ? drawing([BROKEN], 0, this.lead) : drawing([s === 'stagger' && bare && this.staggerFrames > 50 ? SPLIT : REEL], 0, this.lead);
      if (s === 'blow' && bare) { target.armB = lerp(target.armB, 0.3, 0.4); target.elbB = Math.max(target.elbB, 0.6); }
      if (s === 'ablaze' && this.t < TOSS - 6) { target.armB += 0.12 * Math.sin(this.t * 0.9); target.chest += 0.03 * Math.sin(this.t * 1.3); } // trying to shake it out
    }
    this.blend++;
    const k = clamp(this.blend / this.blendLen, 0, 1);
    const out = k < 1 ? mixPose(this.from, target, s === 'down' || s === 'dead' ? k * k : easeInOut(k)) : { ...target };
    if (s === 'broken') out.chest += 0.04 * Math.sin(this.clock * 0.16);
    out.ground = false; out.roll = 1;
    if (afoot) this.gait.resolve(out);
    if (s === 'blow' && !held) this.plant.update(out, this.joints, this.cx, this.facing, this.px + this.w / 2, this.drawnFacing, { free: this.lead ? 0 : 1 });
    else this.plant.release();
    this.drawnFacing = this.facing;
    this.pose = out;
    this.joints = solve(out);
    // how the shield is carried
    const cut = s === 'blow' && this.blow === 'cut' && this.t > BLOWS.cut.hit - STAMP && this.t < 64, open = s === 'stagger' || s === 'broken' || s === 'flinch' || held || s === 'dead';
    const tilt = cut ? -0.5 : open ? -0.65 : s === 'blow' && this.blow === 'shove' ? (this.t < 29 ? -0.16 : 0.12) : s === 'ablaze' ? 0.1 + 0.12 * Math.sin(this.t * 0.8) : 0.05;
    this.tilt = lerp(this.tilt, tilt, 0.3);
    this.wide = lerp(this.wide, cut || open ? 8.6 : s === 'idle' ? 6.6 : 6, 0.25);
  }

  private onTheGround(): Pose {
    const t = this.t;
    if (t < DOWN.lie) return FLAT;
    const knee = drawing([RISE], 0, this.lead);
    if (t < DOWN.knee) return mixPose(FLAT, knee, easeInOut((t - DOWN.lie) / (DOWN.knee - DOWN.lie)));
    return mixPose(knee, drawing([READY_KEY], 0, this.lead), easeInOut(clamp((t - DOWN.knee) / (DOWN.up - DOWN.knee), 0, 1)));
  }

  // ───────────────────────────────────────────── drawing
  /** The middle of the shield, in his own space: the far hand has it by a grip behind the sun, and its foot never goes into the ground. */
  private grip(): Vec {
    const h = this.joints.haB, reach = HALF * Math.cos(this.tilt) + this.wide * Math.abs(Math.sin(this.tilt)) * 0.9 + 0.8;
    return { x: h.x + 1.6 - 2.6 * (this.shield?.jolt ?? 0), y: Math.min(h.y + 2, -reach) };
  }
  private shieldAt(): Vec { const g = this.grip(); return { x: this.cx + g.x * this.facing, y: this.feetY + g.y }; }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const j = this.joints, ps = this.pose, sh = this.shield, L = this.looks!;
    const { SKIN, SKIN_FAR, DHOTI, DHOTI_FAR, DHOTI_SHADE, COAT, COAT_SHADE, WRAP, WRAP_SHADE } = this.dress;
    const probe = c('#123456'), flat = probe === '#123456' ? null : probe;
    const local = (g: CanvasRenderingContext2D, fn: () => void) => { g.save(); g.translate(fx, fy); g.scale(this.facing, 1); fn(); g.restore(); };
    const bx = fx - 70, by = fy - 82, bw = 140, bh = 96, rim = '#f0d3a0', B = 0.98;
    const cuff = (g: CanvasRenderingContext2D, col: string, el: Vec, ha: Vec) => fillWith(g, col, () => capsule(g, mid(el, ha, 0.35), mid(el, ha, 0.85), 1.8, 1.5));
    const open = this.tilt < -0.25; // swung out beside him: it hangs on the far side of his body

    const carry = () => sh && local(ctx, () => {
      const at = this.grip(), burn = sh.burning ? clamp(sh.burning / 100, 0.12, 0.7) : 0, t = this.clock / 60;
      ctx.translate(at.x, at.y); ctx.rotate(this.tilt);
      drawShield(ctx, this.wide, sh.worn, sh.heat, burn, t, flat);
      if (sh.burning && !this.dead) { ctx.rotate(-this.tilt); drawShieldFire(ctx, this.wide, t, clamp(sh.burning / 9, 0, 1)); }
      else if (sh.heat > 0.3 && !flat) drawShieldFire(ctx, this.wide * 0.45, t, sh.heat * 0.45);
    });

    this.far.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, DHOTI_FAR, SKIN_FAR, j.hpB, j.knB, j.anB, j.toeB, j.tdB, B);
      arm(g, j.shB, j.elB, j.haB, tone(SKIN_FAR), B);
      cuff(g, tone(LEATHER), j.elB, j.haB);
      fillWith(g, tone(SKIN_FAR), () => circle(g, j.haB.x, j.haB.y, 1.4));
    }), flat, rim, 0.28, null);
    if (open) carry();

    const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
    const th = norm(vsub(j.knF, j.hpF)), hang = norm({ x: th.x * 0.55 - uLow.x * 0.45, y: th.y * 0.55 - uLow.y * 0.45 }), side = { x: -hang.y, y: hang.x };
    const a = P(hip, fLow, 3.2, uLow, 1.8), b = P(hip, fLow, -3.2, uLow, 1.8);
    const tail = [a, vadd(vadd(a, vmul(hang, 6.2)), vmul(side, -0.4)), vadd(vadd(b, vmul(hang, 9.2)), vmul(side, 1.1)), b];
    this.body.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, DHOTI, SKIN, j.hpF, j.knF, j.anF, j.toeF, j.tdF, B);
      torsoVeer(g, j, tone(COAT));
      polyFill(g, tail, tone(COAT));
      this.head(g, j, tone, false);
    }), flat, rim, 0.44, 'rgba(60,60,100,0.22)');
    if (!flat) local(ctx, () => {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      line(ctx, [vadd(j.hpF, vmul(th, 7)), vadd(j.knF, vmul(th, -0.6))], DHOTI_SHADE, 0.55);
      // the coat laps over and ties at the side; a broad sash
      line(ctx, [P(neck, fUp, 1.4, uUp, -0.4), P(chest, fUp, 1.6, uUp, -2.4), P(hip, fLow, -1.2, uLow, 2.6)], COAT_SHADE, 0.7);
      line(ctx, [tail[1], tail[2]], WRAP_SHADE, 0.9);
      line(ctx, [P(hip, fLow, -3.2, uLow, 2.6), P(hip, fLow, 3.2, uLow, 2.4)], WRAP, 2.6);
      line(ctx, [P(hip, fLow, -3.2, uLow, 2.0), P(hip, fLow, 3.2, uLow, 1.9)], WRAP_SHADE, 0.5);
      line(ctx, [P(chest, fUp, -2.2, uUp, -1), P(spine, fLow, -1.8, uLow, 0.4)], COAT_SHADE, 0.45);
      if (L.trinkets.includes('beads')) beads(ctx, [P(neck, fUp, -1.4, uUp, 0.4), P(chest, fUp, 2.2, uUp, -1.4), P(neck, fUp, 2.6, uUp, 0.2)], ['#2b6a5a', '#e0c48a', '#2a1c14']);
      this.head(ctx, j, (k) => k, true);
    });
    const swordBehind = ps.sword < -1.6; // up over his shoulder
    if (swordBehind) local(ctx, () => this.khanda(ctx, j, ps.edge, flat));
    if (!open && !swordBehind) { local(ctx, () => this.khanda(ctx, j, ps.edge, flat)); }
    if (open) local(ctx, () => { if (!swordBehind) this.khanda(ctx, j, ps.edge, flat); });
    this.front.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      arm(g, j.shF, j.elF, j.haF, tone(SKIN), B);
      fillWith(g, tone(COAT), () => circle(g, j.shF.x, j.shF.y, 2.6));
      fillWith(g, tone(COAT), () => capsule(g, j.shF, mid(j.shF, j.elF, 0.6), 2.5, 2.2));
      cuff(g, tone(LEATHER), j.elF, j.haF);
      fillWith(g, tone(SKIN), () => circle(g, j.haF.x, j.haF.y, 1.5));
    }), flat, rim, 0.4, null);
    if (!flat) local(ctx, () => { ctx.lineCap = 'round'; band(ctx, j.shF, j.elF, 0.62, 2.1, WRAP, 0.7); band(ctx, j.elF, j.haF, 0.8, 1.6, GOLD_DARK, 0.6); if (L.trinkets.includes('armband')) band(ctx, j.shF, j.elF, 0.85, 2.2, GOLD_DARK, 0.9); if (L.trinkets.includes('thread')) band(ctx, j.elF, j.haF, 0.97, 1.5, '#b3261e', 0.45); });
    if (!open) carry(); // before everything: that is what it is for
  }

  /** A narrow face, a thin moustache, a mustard cloth tied round the brow and the hair knotted on top. */
  private head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const { SKIN, SKIN_SHADE, WRAP, WRAP_SHADE } = this.dress, L = this.looks!;
    if (!detail) fillWith(g, tone(SKIN_SHADE), () => capsule(g, vadd(j.neck, vmul(j.uUp, -1.2)), vadd(j.head, vmul(j.uUp, -0.6)), 1.9, 1.7));
    g.save();
    g.translate(j.head.x, j.head.y); g.rotate(j.headRot); g.translate(0, -1.4);
    if (!detail) {
      const wave = Math.sin(this.clock * 0.08) * 0.6;
      fillWith(g, tone(WRAP_SHADE), () => smoothClosed(g, [{ x: -3.4, y: -2.6 }, { x: -6.4, y: -1.2 + wave }, { x: -8.4, y: 1.4 + wave }, { x: -6.6, y: 1.6 + wave }, { x: -3.2, y: -0.8 }], 0.8)); // the ends of the knot
      fillWith(g, tone(HAIR), () => smoothClosed(g, [{ x: 2.8, y: -2.6 }, { x: 2.0, y: -5.4 }, { x: -0.8, y: -6.2 }, { x: -3.6, y: -4.8 }, { x: -4.2, y: -1.6 }, { x: -3.0, y: 1.8 }, { x: -1.0, y: 0.8 }, { x: 0.4, y: -1.6 }], 0.9));
      fillWith(g, tone(HAIR), () => ellipse(g, -1.8, -7.2, 2.1, 1.7, -0.4));
      fillWith(g, tone(SKIN), () => smoothClosed(g, [
        { x: 2.2, y: -3.4 }, { x: 3.3, y: -1.6 }, { x: 3.2, y: -0.5 }, { x: 4.2, y: 1.0 }, { x: 3.2, y: 1.5 }, { x: 2.9, y: 3.2 }, { x: 1.4, y: 3.9 }, { x: -0.6, y: 2.6 }, { x: -2.0, y: 0.6 }, { x: -1.6, y: -2.6 },
      ], 0.8));
      beardShape(g, L, tone(HAIR));
      fillWith(g, tone(WRAP), () => smoothClosed(g, [{ x: 3.6, y: -2.0 }, { x: 3.4, y: -4.0 }, { x: 0.2, y: -4.8 }, { x: -3.8, y: -3.6 }, { x: -4.0, y: -1.8 }, { x: -0.4, y: -2.8 }], 0.8));
      g.restore();
      return;
    }
    g.lineCap = 'round';
    line(g, [{ x: 3.4, y: -3.0 }, { x: 0.2, y: -3.8 }, { x: -3.8, y: -2.7 }], WRAP_SHADE, 0.5);
    line(g, [{ x: -3.2, y: -6.2 }, { x: -0.8, y: -6.0 }], WRAP, 0.7);
    line(g, [{ x: 1.4, y: -1.2 }, { x: 3.2, y: -0.9 }], HAIR, 0.55);
    faceDetails(g, L, HAIR, SKIN, GOLD_DARK);
    if (['broken', 'down', 'ablaze'].includes(this.state) || this.seized > 0) line(g, [{ x: 1.8, y: -0.2 }, { x: 2.9, y: 0 }], HAIR, 0.5);
    else { fillWith(g, '#efe4cf', () => ellipse(g, 2.4, -0.2, 0.8, 0.48, 0.1)); fillWith(g, HAIR, () => circle(g, 2.7, -0.18, 0.4)); }
    g.restore();
  }

  /** The khanda: short, straight and broad, a little wider towards its blunt tip. */
  private khanda(g: CanvasRenderingContext2D, j: Joints, edge: number, flat: string | null) {
    const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1, d = { x: v.x / L, y: v.y / L }, s = L / 29, e = 0.45 + 0.55 * Math.abs(edge), n = { x: -d.y * e, y: d.x * e };
    const at = (l: number, w: number): Vec => vadd(vadd(j.swordBase, vmul(d, l * s)), vmul(n, w)), col = (c: string) => flat ?? c;
    const blade = (g0: number) => [at(1, 1.5 + g0), at(13, 1.6 + g0), at(21, 2.3 + g0), at(24.5 + g0, 0.9), at(24.5 + g0, -0.9), at(21, -2.3 - g0), at(13, -1.6 - g0), at(1, -1.5 - g0)];
    polyFill(g, blade(0.5), col(HAIR));
    polyFill(g, blade(0), col(IRON));
    fillWith(g, col(LEATHER), () => capsule(g, j.pommel, at(0.5, 0), 1.05, 1.05));
    g.lineCap = 'round';
    line(g, [at(0.8, -3), at(0.8, 3)], col(GOLD_DARK), 1.7);
    fillWith(g, col(GOLD_DARK), () => circle(g, j.pommel.x, j.pommel.y, 1.35));
    if (flat) return;
    line(g, [at(2.5, 0), at(20, 0)], '#6d6b68', 0.6);
    line(g, [at(3, 1.3), at(13, 1.4), at(21, 2.0)], IRON_HI, 0.55);
  }
}
