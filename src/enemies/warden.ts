import { easeInOut } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import type { Hitbox, Perilous } from '../combat/hitbox';
import { Ring, TextPop } from '../render/fx';
import { GOLD } from '../render/particles';
import type { Pose } from '../character/skeleton';
import type { Champion, Threat } from './champion';
import { Dvarapala } from './dvarapala';
import type { HitResult } from './enemy';
import { Key, STEP, drawing } from './keyed';
import type { World } from '../world';

const POISED: Partial<Pose> = { lean: 0.08, chest: 0.06, head: -0.04, armF: 0.7, elbF: 1.05, sword: -0.85, edge: 1, two: 1, twist: -0.2, eye: 1 };
export const RISE: Key[] = [
  { t: 0, p: { lean: 0.6, chest: 0.2, head: 0.1, armF: 0.8, elbF: 0.15, sword: 0.2, edge: 1, armB: 0.5, elbB: 0.2, twist: 0.1, eye: 3 }, hip: 11, f: [9, 0], b: [-9, 0] },
  { t: 26, p: { lean: 0.62, chest: 0.26, head: -0.1, armF: 0.95, elbF: 0.35, sword: 0.1, edge: 1, two: 1, twist: 0, eye: 1 }, hip: 11, f: [9, 0], b: [-9, 0], ease: easeInOut },
  { t: 54, p: POISED, hip: 18.2, f: [9, 0], b: [-9, 0], ease: easeInOut },
];

/**
 * A man who holds a ring of his own on the coast. He moves and strikes as the gate guardians do (the blade says what,
 * the front foot says when), and this is what every one of them shares: his strings and perils, one life or two, the
 * opening he leaves when the last blow of a string is turned, and what he tells a scripted fighter.
 */
export class Warden extends Dvarapala implements Champion {
  protected acting = false;
  protected final = false;
  /** blows that can not be deflected, and what kind each is */
  protected perils: Record<string, Perilous> = {};
  /** frames he reels when the last blow of a string is deflected */
  protected reel = 48;
  protected riseLen = 60;

  constructor(x: number, y: number, name: string, hp: number, scale: number, lives: 1 | 2) {
    super(x, y);
    this.name = name; this.killScale = scale; this.h = Math.round(46 * scale); this.y = this.py = y - this.h;
    this.maxHp = this.hp = hp; this.isBoss = true; this.lives = lives;
    this.staggerKeepsVitality = true; this.kbResist = 0.9; this.stalkable = false; this.posted = true;
  }
  get marks() { return this.lives === 2 && this.phase === 1 ? 2 : 1; }
  get beaten() { return this.dead; }
  get ready() { return this.state === 'stance'; }
  get lands() { return this.state === 'blow' && this.timeline(this.t - 1) === this.current.hit && this.timeline(this.t - 2) !== this.current.hit; }
  brokenLen() { return 165; }

  wait(frames: number) { this.cd = frames; if (this.state === 'idle') this.setState('stance'); }
  act(blows: string[]) { this.acting = true; this.string = blows; this.idx = 0; this.lead = this.joints.anF.x >= this.joints.anB.x; this.blow(); }
  protected blow() { super.blow(); if (this.acting) this.hold = 0; }
  protected get blowName() { return this.string[this.idx]; }
  threat(): Threat | null {
    if (this.state !== 'blow') return null;
    const b = this.current, still = b.hit - STEP, t = this.timeline(), k = this.perils[this.blowName];
    if (t >= b.hit) return null;
    return { in: b.hit - t + (this.t <= still ? this.hold : t === still ? Math.max(0, this.hold - (this.t - still)) : 0), answer: k === 'sweep' ? 'jump' : k === 'grab' ? 'dodge' : k === 'thrust' ? 'stamp' : 'deflect' };
  }

  onParried(w: World, hb?: Hitbox) { const last = this.idx >= this.string.length - 1; super.onParried(w, hb); if (last && this.state === 'blow' && !this.keeps()) this.stagger(this.reel); }
  /** a blow whose turning does not stop him (one beat of several) */
  protected keeps() { return false; }
  receiveHit(hb: Hitbox, w: World): HitResult { return this.state === 'rise' ? 'immune' : super.receiveHit(hb, w); }
  die(w: World) {
    if (!this.final) { this.hp = 1; if (this.state !== 'broken') this.postureBreak(w); return; }
    super.die(w); if (this.lives === 2) { w.time.slowmo(1.2, 0.3); input.rumble(420, 1, 1); }
  }
  deathblow(w: World) {
    if (this.marks === 1) { this.final = true; super.deathblow(w); return; }
    this.phase = 2; this.hp = this.maxHp; this.posture = 0; this.perilousT = 999;
    this.setState('rise'); this.vx = 0; this.turn(w);
    w.fx.push(new TextPop(this.cx, this.y - 26, 'One mark remains', GOLD, 10, 1.4));
  }
  /** what his second life brings */
  protected turn(_w: World) { /* nothing */ }
  protected rising(w: World) { if (this.t === 28) { sfx.play('roar', 0.7); w.camera.addTrauma(0.4); w.fx.push(new Ring(this.cx, this.cy, 8, 110, 0.5, '#c9382c', 4)); } }
  protected own(s: string): Pose | null { return s === 'rise' ? drawing(RISE, this.t, this.lead) : null; }
  /** something only he does, between his strings: true if he has begun it */
  protected fancy(_w: World): boolean { return false; }

  think(w: World) {
    if (this.state === 'idle' && this.invuln) { this.vx = 0; return; } // (in his ring, and nobody in it yet)
    if (this.state === 'rise') { this.vx = 0; this.rising(w); if (this.t >= this.riseLen) { this.cd = 6; this.setState('stance'); } return; }
    if (this.state === 'stance') {
      if (this.invuln) { this.facePlayer(w); this.vx = 0; return; }
      this.acting = false; if (!this.works(w)) this.engaged = true;
      if (this.cd <= 0 && w.player.state !== 'dead' && this.grounded && this.fancy(w)) return;
    }
    super.think(w);
  }
  private works(w: World) { return !!w.works; }
  protected strike(w: World) {
    const k = this.perils[this.blowName];
    if (k && this.t === 1) this.announcePerilous(k, this.current.hit + this.hold);
    super.strike(w);
  }
  emit(w: World, ox: number, oy: number, bw: number, bh: number, o: Partial<Hitbox>) {
    const k = this.state === 'blow' ? this.perils[this.blowName] : undefined;
    super.emit(w, ox, oy, bw, bh, k ? { ...o, perilous: k, unblockable: true, parryable: k === 'thrust', kind: k === 'thrust' ? 'thrust' : 'heavy', kby: k === 'sweep' ? -210 : (o.kby ?? 0) } : o);
  }
}
