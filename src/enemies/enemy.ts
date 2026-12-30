import { drawFlames, glow } from '../render/fire';
import type { BeatKind, Kill } from '../combat/kills';
import type { Looks } from '../character/looks';
import { Hold, HoldKind, drawHold, shatter } from '../render/holds';
import { Rect, Vec, approach, clamp, lerp, rand } from '../core/math';
import { Body, lineOfSight, moveX, moveY, onGround, touchingSpike, MOVE_LAND } from '../physics/collide';
import { TILE } from '../physics/tilemap';
import { Blown, tickBlown } from '../combat/blown';
import { Hitbox, Perilous, hitbox } from '../combat/hitbox';
import { sfx } from '../core/audio';
import { INK, VERMILION, GOLD } from '../render/particles';
import { Ring, TextPop } from '../render/fx';
import { T } from '../tuning';
import { drawPromptLine } from '../ui/prompts';
import { drawDangerSign, drawPerilBadge, drawPerilGround, perilCap, perilHints, perilRgb } from '../ui/perilCue';
import type { MountStyle } from '../player/mount';
import type { World } from '../world';

export const DT = 1 / 60;
const SWORD = new Set(['slash', 'heavy', 'pogo', 'thrust', 'sweep']);
/** a place to stand on somebody (world) */
export interface Perch { x: number; y: number; r: number }
export type HitResult = 'hit' | 'blocked' | 'deflected' | 'immune' | 'pogo';

/** Colour helper used by enemy drawing: everything turns pale during the hit flash. */
export type Col = (c: string) => string;
/** how fast a body thrown by a giant falls back (px/s²): slower than life, so that it is seen */
const AIR = 900;

/**
 * Reading an attack: nothing flashes. Every blow can be blocked and deflected unless it is announced as
 * perilous, and its timing is told by the body alone, so each enemy must move in a way that can be learnt.
 */
export abstract class Enemy implements Body {
  vx = 0; vy = 0;
  px: number; py: number;
  x: number; y: number;
  facing = -1;
  state = 'idle';
  t = 0;
  hp: number;
  flash = 0;
  /** frames he is still alight */
  burnT = 0;
  /** what he guards with is wood and hide, not iron: it knocks and splinters where iron would ring */
  wooden = false;
  dead = false;
  /** beaten, and let go: he takes no more part in it (he still leaves what the dead leave) */
  spared = false;
  removed = false;
  deathT = 0;
  gravity = true;
  grounded = false;
  kbResist = 0;
  poise = 0;
  poiseMax = 30;
  isBoss = false;
  /** a boss: which of his lives this is, and whether his bar is up (see World.hudBoss) */
  phase = 1;
  engaged = false;
  /** deathblows still needed (bosses) */
  get marks(): number { return 0; }
  /** how many he starts with (a mini boss: one) */
  lives = 2;
  invuln = false;
  /** Static pogo targets etc. never block the way or count as threats. */
  passive = false;
  /** Down-strikes bounce off it, and air attacks above it auto-aim down. */
  pogoTarget = false;
  atkSet = new Set<unknown>();
  // ── Posture (Sekiro) ──
  posture = 0;
  postureMax = 50;
  /** Posture drained per second once undisturbed; slower as vitality falls. */
  postureRegen = 18;
  postureT = 999;
  /** Frames of stagger when Sen deflects one of our blows (0 = shrug it off and keep going). */
  deflectStagger = 30;
  /** Chance to block a hit that lands while in a guard-capable state, and how fast it ramps up under spam. */
  guardSkill = 0;
  /** Chance that a hit against our raised guard is deflected back (Sen recoils, we counter). */
  deflectSkill = 0;
  /** States in which this enemy can block. */
  guardStates = ['idle', 'chase', 'walk', 'stance', 'guard', 'recover'];
  /** Hits (landed or blocked) taken in quick succession: the engine of spam punishment. */
  hitStreak = 0;
  hitStreakT = 999;
  blockStreak = 0;
  /** The latest perilous announcement, frames since it, and the frame its blow lands (see ui/perilCue). */
  perilous: Perilous | null = null;
  perilousT = 999;
  perilHit = 44;
  /** State changes since the announcement: 0 = winding up, 1 = striking, 2+ = over. */
  perilHops = 0;
  /** Last time something showed this enemy's bars (hit, posture), for fading them in/out. */
  barsT = 999;
  kickTaken = false;
  /** how he is answered by whoever lands on him in the middle of a low blow (see player/mount) */
  readonly mount: MountStyle = 'heel';
  /** frames he is still held down under Veer, or folded where he was stamped on */
  pinned = 0;
  /** How much of him gives under a weight: a man folds, a beast only dips. */
  get give(): number { return this.bulk >= 4 ? 0.12 : 0.24; }
  /** The places on him a man could come down on, now: the top of what is drawn there, and how far to either side feet still find it. */
  perches(): Perch[] { return [{ x: this.cx, y: this.y + 3, r: this.w * 0.5 + 2 }]; }
  /** the same, as they lie while he is pressed down */
  footholds(): Perch[] { const k = 1 - this.give * this.crush; return this.perches().map((q) => ({ ...q, y: this.feetY + (q.y - this.feetY) * k })); }
  /** a man's: his shoulders, or his back when he is bent over */
  protected shoulders(j: { chest: Vec; neck: Vec }, scale: number): Perch[] {
    const x = lerp(j.chest.x, j.neck.x, 0.7), y = Math.min(lerp(j.chest.y, j.neck.y, 0.7), j.chest.y) - 3.4;
    return [{ x: this.cx + this.facing * x * scale, y: this.feetY + y * scale, r: 15 * scale }];
  }
  /** Veer has struck from on top of him. */
  onMounted(_w: World) { /* what only he does about it */ }
  /** Health damage taken from ordinary hits. Duelists shrug off chip: win by posture, not by trading. */
  vitalityMult = 1;
  /** Above 0: falls to exactly this many sword hits, whichever cuts they are (skills still count by damage). */
  swordHits = 0;
  /** Scales the share of posture a Mikiri or jump counter takes (bosses shrug off more). */
  answerPostureMult = 1;
  /** sweeps: kick grit along the floor through the windup (a foe that draws its own ground tell turns this off) */
  groundTell = true;
  /** frames without posture damage before it starts to come back (bosses tune this: see DESIGN.md, Boss balance ledger) */
  postureDelay = T.enemyPostureDelay;
  /** posture a blow into his guard does, × this (a boss with a strong guard takes less) */
  guardPostureMult = 1;
  /** Duelists keep their vitality resistance while merely staggered (only a broken stance bares them). */
  staggerKeepsVitality = false;
  // ── Awareness (stealth) ──
  /** Can be crept up on: idles unaware until it sees or hears Sen. */
  stalkable = false;
  /** 0..1, filled by sight and sound. At 1 it notices Sen. */
  alert = 0;
  /** frames since it noticed Sen (for the "!") */
  noticeT = 999;
  /** frames since it last had a clear view of Sen */
  private lostT = 0;
  /** Frames left frozen in Sen's grip during a silent kill. */
  seized = 0;
  /** Keeps its post (no strolling or turning round). */
  posted = false;
  /** A sparring partner told to wait: he comes up and stands, but never begins a blow. */
  still = false;
  /** He does not go further left than this (a sparring partner leaves the teacher room). */
  leash: number | null = null;
  /** Raise the peril / posture marks above tall heads and hats. */
  markLift = 0;
  /** His unblockable blows land somewhere else than where he winds them up: no stroke is painted on the ground for them. */
  roams = false;
  /** Frames since Sen stepped past his thrust (0 = not pinned): weapon held to the ground under Sen's foot. */
  pinT = 0;
  /** Above 0: when Sen pins his thrust underfoot he also cuts down at him, for this much (a long-weapon foe). */
  stampCut = 0;
  /** what the pin is called when it lands */
  pinName = 'Blade Pinned';
  /** How far in front of his body edge Sen's stamping foot lands: further out for a long weapon, so it lands on the shaft. */
  pinReach = 26;
  /** held fast by a spell: rooted, frozen, or up in the air. `len` frames, then let go (or dropped) */
  held: Hold | null = null;
  /** each hold in a row lasts less than the one before; he forgets one every 10 s */
  private holdWear = 0;
  /** frames left of groping about in smoke, with no idea where anyone is */
  dazed = 0;
  /** frames in which he will not lose sight again: he has just been struck, and knows where from */
  private wise = 0;
  /** carried off by the wind (combat/blown) */
  blown: Blown | null = null;
  /** a boss giving ground to it: px/s, on top of whatever he is doing */
  drift = 0;
  /** how far over he is tipped in the air (radians); comes back to 0 on the ground */
  tipped = 0;
  /** dead on the spikes: the height he lies at */
  private stuck: number | null = null;
  /** the last sound ground under him */
  private firm: Vec | null = null;
  /** 1 = a heel has just come down on him; springs back to 0. */
  crush = 0;
  /** When Sen last thrust at him: a duelist reads the second one. */
  private thrustSeen = -9999;
  name = 'Enemy';
  /** his own looks, if his type rolls them (character/looks): he is drawn at his own height and build */
  looks: Looks | null = null;
  /** which deathblow scenes are his (combat/kills); '' = the plain ones */
  killName = '';
  /** how much larger than his keys he is drawn (the big men) */
  killScale = 1;
  /** In a deathblow: held in it, moved as it moves him; `t` is the scene's clock, kept by the hero. */
  slain: { kill: Kill; t: number } | null = null;
  /** killed in a deathblow scene: he falls this way and lies a moment before he fades */
  fell: 'back' | 'face' | null = null;
  /** struck dead and sent through the air: how fast, how long he is up, how often he turns over (see `hurl`) */
  private thrown: { vx: number; t: number; len: number; turns: number; hops: number } | null = null;
  /** Killed by something far stronger than he is: off his feet, over and over, down on his back. */
  hurl(w: World, vx: number, up: number, turns = 1) {
    if (this.dead) return;
    this.facing = -Math.sign(vx) || 1;
    this.fell = 'back';
    this.credit = false; this.chakraDrop = 0;
    this.die(w);
    this.thrown = { vx, t: 0, len: (2 * up) / AIR * 60, turns: turns * -this.facing, hops: 1 };
    this.vy = -up; this.y -= 2; this.grounded = false;
  }
  /** A moment in a deathblow scene that belongs to him (a shield cut out of his hand). True if he had something to show for it. */
  killBeat(_w: World, _kind: BeatKind): boolean { return false; }
  /** Flesh and blood (false for constructs: posts, lanterns, the bronze Sentinel). */
  bleeds = true;
  chakraDrop = 10;
  // ── in a battle (src/battle)
  camp: 'foe' | 'ally' = 'foe';
  /** whom he is fighting: another soldier, or the hero (null) */
  mark: Enemy | null = null;
  /** the hero has had a hand in this one */
  credit = false;
  /** where he has been told to go; he does nothing else until he is let off */
  order: number | null = null;
  march = rand(150, 176);
  /** hops up a step in his way */
  climbs = false;
  /** jumps down off a height, where others stop at the edge */
  dropsDown = false;
  /** his post: patrols keep to it */
  spawnX: number;
  readonly spawnY: number;

  constructor(feetX: number, feetY: number, public w: number, public h: number, public maxHp: number) {
    this.x = feetX - w / 2;
    this.y = feetY - h;
    this.px = this.x; this.py = this.y;
    this.hp = maxHp;
    this.spawnX = feetX; this.spawnY = feetY;
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get feetY() { return this.y + this.h; }
  center(): Vec { return { x: this.cx, y: this.cy }; }
  hurtbox(): Rect { return { x: this.x, y: this.y, w: this.w, h: this.h }; }

  /** Set when the state changed this frame, so the new state's first think() sees t = 0. */
  private fresh = false;
  setState(s: string) {
    this.state = s; this.t = 0; this.fresh = true;
    if (s === 'idle') this.alert = 0;
    if (s !== 'stagger' && s !== 'broken') this.pinT = 0;
    if (this.perilous && this.perilousT < 900) {
      this.perilHops++;
      // an interrupted or finished attack stops being perilous at once (a sweep keeps a moment for a late kick)
      if (s === 'stagger' || s === 'flinch' || s === 'broken' || s === 'guard') this.perilousT = 999;
      else if (this.perilHops >= 2) this.perilousT = this.perilous === 'sweep' ? Math.max(this.perilousT, T.kickUntil - 14) : 999;
    }
  }

  /** A perilous attack is coming or landing: the matching answer works now. */
  perilLive(): boolean {
    return !this.dead && this.perilous !== null && this.perilousT <= (this.perilous === 'sweep' ? Math.max(T.kickUntil, this.perilHit + T.kickAfter) : perilCap(this.perilous));
  }

  // ───────────────────────── awareness
  /** How far the weapon has been stamped down: 0 = still level, 1 = flat on the ground, -1 = not pinned. */
  protected get pin(): number {
    if (this.pinT <= 0 || this.pinT > 46) return -1;
    const k = clamp((this.pinT - T.mikiriStomp) / 3, 0, 1);
    return k * k * (3 - 2 * k);
  }

  /** Has not noticed Sen: open to a silent kill from behind or above. */
  get unaware(): boolean { return this.stalkable && !this.dead && this.state === 'idle'; }
  get asleep(): boolean { return !this.dead && this.held?.kind === 'sleep'; }
  /** Too big to be put out for long, or to be killed in his sleep. */
  get mighty(): boolean { return this.isBoss || this.maxHp >= 120; }
  /** How much there is of him, for anything that pushes: 0 a small creature, 1 a soldier, 2 a big man, 3 a champion or a boss, 4 an elephant. */
  get bulk(): number { return this.isBoss ? (this.w >= 60 ? 4 : 3) : this.mighty ? 2 : 1; }
  /** The state his body shows: a sleeper hangs on his knees like one whose stance is broken. */
  protected get mien(): string { return this.asleep ? 'broken' : this.state; }

  /** Clear view of Sen (both ways of facing). */
  private hasView(w: World): boolean {
    if (w.truce) return false; // (he has gone out through the gate)
    if (w.veiled({ x: this.cx, y: this.cy }, { x: w.player.cx, y: w.player.cy })) return false;
    return lineOfSight(w.map, { x: this.cx, y: this.y + 8 }, { x: w.player.cx, y: w.player.cy });
  }

  /**
   * Idle senses, called every idle frame; true on the frame Sen is noticed.
   * Eyes: ahead only, quicker when close, slower when Sen sneaks. Ears: footsteps and swings nearby, any side.
   */
  protected notices(w: World, range: number, dy: number): boolean {
    const p = w.player;
    if (p.state === 'dead' || this.seized > 0) return false;
    if (!this.stalkable) return this.distX(w) < range && this.distY(w) < dy;
    const dx = p.cx - this.cx, adx = Math.abs(dx);
    const front = Math.sign(dx) === this.facing;
    let rate = 0;
    if (p.hidden) range *= Math.abs(p.vx) > 20 ? T.sneakSight : T.hideSight; // a shadow among shadows
    if (front && adx < range && this.distY(w) < dy && this.hasView(w)) {
      const near = 1 - adx / range;
      rate = (0.026 + 0.16 * near * near) * (p.sneaking ? 0.5 : 1);
    } else if (!p.hidden && adx < T.hearRange && this.distY(w) < 56) {
      const loud = p.state === 'attack' || p.state === 'skill' || p.state === 'dash';
      if (loud) rate = 0.03;
      else if (p.onGround && Math.abs(p.vx) > 110) rate = 0.02;
    }
    this.alert = clamp(this.alert + (rate > 0 ? rate : -0.005), 0, 1);
    if (this.alert < 1) return false;
    this.alarm(w);
    return true;
  }

  private alarm(w: World) {
    this.alert = 1;
    this.noticeT = 0;
    this.lostT = 0;
    this.facePlayer(w);
    sfx.play('alert');
  }

  /** Something gave Sen away (a blow, a shot): into the fight at once. */
  notice(w: World) {
    this.dazed = 0;
    this.wise = 70;
    this.alarm(w);
    this.setState(this.recoverState());
  }

  /**
   * Smoke: whatever he was doing, he loses whoever he was doing it to. He stays facing the way he was, lost, and
   * that is the point: you go round him. One who can't be crept up on is only shaken by it.
   */
  loseSight(w: World, frames: number) {
    if (this.dead || this.passive || this.invuln || this.held || !this.bleeds || this.wise > 0 || this.seized > 0) return;
    if (!this.stalkable) { if (this.dazed <= 0 && this.gravity && this.state !== 'broken') this.stagger(50); this.dazed = frames; return; }
    if (['broken', 'stagger', 'down', 'flinch'].includes(this.state)) return;
    if (this.state !== 'idle') {
      this.perilousT = this.noticeT = 999;
      this.setState('idle');
      this.vx = 0;
      w.fx.push(new TextPop(this.cx, this.y - 10, '?', '#e9d9b4', 13, 0.8));
    }
    this.alert = 0;
    this.dazed = Math.max(this.dazed, frames);
  }

  /** Coughing, an arm before his eyes, swaying where he stands. He never turns round: he doesn't know which way to. */
  private grope() {
    this.vx = 0; this.alert = 0;
    const c = Math.floor(this.t + Math.abs(this.spawnX) * 0.37) % 84;
    if (this.gravity) this.vx = Math.sin((c / 84) * Math.PI * 2) * 12;
    if (c === 40) sfx.play('cough', 0.7);
  }

  /** The sleep dart. Returns false if it did nothing. Any blow wakes him; left alone he comes to by himself, remembering nothing. */
  drowse(w: World, frames: number): boolean {
    if (this.dead || this.passive || this.invuln || !this.bleeds || this.state === 'roar' || this.state === 'broken') return false;
    const len = Math.round(frames * (this.mighty ? 0.6 : 1) * Math.pow(0.6, this.holdWear));
    if (len < 60) return false;
    this.holdWear += 1;
    this.barsT = 0;
    this.setState('stagger');
    this.staggerFrames = 16;
    this.perilousT = 999;
    this.vx = 0;
    this.dazed = 0;
    this.held = { kind: 'sleep', t: 0, len, y: this.feetY, seed: rand(0, 100), drop: false };
    return true;
  }

  /** Goes where he was told, and stands there facing the enemy. */
  private obey(w: World) {
    const d = this.order! - this.cx, a = Math.abs(d);
    this.alert = 0;
    if (a < 12) { this.vx = 0; if (this.t % 7 === 0) this.facing = this.camp === 'ally' ? 1 : -1; return; }
    this.facing = Math.sign(d);
    this.vx = this.facing * Math.min(this.march * (a > 240 ? 1.4 : 1), 34 + a * 1.7);
    for (const e of w.enemies) if (e !== this && !e.dead && Math.abs(e.cx - this.cx) < 15) this.vx += (Math.sign(this.cx - e.cx) || 1) * 18;
  }
  /** Someone else is striking at the same man: this one waits his turn. */
  /** a blow of his is on its way: the others hold back */
  get striking() { return this.state === 'blow'; }
  protected waits(w: World) { return w.enemies.some((e) => e !== this && !e.dead && e.striking && Math.abs(e.cx - this.cx) < 620 && (!w.battle || e.mark === this.mark)); }

  /** Idle routine: stand, look the other way, stroll a little, and repeat. Walks home if it strayed. */
  protected patrol(speed: number, radius: number) {
    this.vx = 0;
    if (this.posted || this.seized > 0) return;
    const off = this.cx - this.spawnX;
    if (Math.abs(off) > radius + 24) { this.facing = -Math.sign(off); this.vx = this.facing * speed * 1.6; return; }
    if (this.alert > 0.15) return; // "what was that?": stops and listens
    const c = Math.floor(this.t + Math.abs(this.spawnX) * 0.37) % 250; // each on his own rhythm
    if (c === 160) this.facing *= -1;
    if (c > 160 && off * this.facing < radius) this.vx = this.facing * speed;
  }

  /** In the fight but out of sight for long enough: gives up and goes back to its post. */
  private tickLost(w: World) {
    if (!this.stalkable || this.state === 'idle') { this.lostT = 0; return; }
    if (w.frame % 6 !== 0) return;
    this.lostT = this.hasView(w) ? 0 : this.lostT + 6;
    if (this.lostT > 200 && this.state === this.recoverState()) { this.lostT = 0; this.setState('idle'); }
  }


  update(w: World) {
    this.px = this.x; this.py = this.y;
    if (this.flash > 0) this.flash--;
    if (this.burnT > 0 && --this.burnT % 4 === 0) w.particles.embers(this.cx, this.cy, 1, '#ff9a4a', 40);
    if (this.pinT > 0) this.pinT++;
    this.crush *= 0.86;
    if (!this.blown || this.blown.down) { this.tipped = Math.abs(this.tipped) < 0.03 ? 0 : Math.atan2(Math.sin(this.tipped), Math.cos(this.tipped)) * 0.8; }
    if (this.dead && this.thrown) {
      const q = this.thrown;
      q.t++;
      this.vx = q.vx; this.vy -= (1750 - AIR) * DT;
      this.physics(w);
      if (q.t % 3 === 0 && this.bleeds) w.particles.blood(this.cx, this.cy, -Math.sign(q.vx) * 0.3, -0.2, 2, 0.4);
      if (!this.grounded || q.t < 4) return;
      sfx.play('land', q.hops ? 1.3 : 0.7); w.particles.dust(this.cx, this.feetY, q.hops ? 9 : 4, Math.sign(q.vx));
      if (this.bleeds) w.particles.pool(this.cx + 8, this.feetY, q.hops ? 6 : 9, 2);
      if (q.hops-- > 0) { this.vy = -130; this.y -= 1; q.vx *= 0.45; q.len = q.t; } else { this.thrown = null; this.deathT = 16; }
      return;
    }
    if (this.dead) {
      this.deathT++;
      this.vx *= 0.9;
      if (this.stuck !== null) { this.vx = this.vy = 0; this.y += (this.stuck - this.feetY) * 0.3; } else this.physics(w);
      if (this.fell && this.deathT === 15) { // the body meets the ground
        const big = this.killScale > 1;
        sfx.play('land', big ? 1.3 : 0.9);
        w.particles.dust(this.cx + this.facing * (this.fell === 'face' ? 16 : -16) * this.killScale, this.feetY, big ? 14 : 8);
        if (big) w.camera.addTrauma(0.25);
        if (this.bleeds) {
          const tx = this.cx + this.facing * (this.fell === 'face' ? 13 : -13) * this.killScale;
          w.particles.pool(tx, this.feetY, 8.5 * this.killScale, 2.2);
          w.particles.blood(tx, this.feetY - 4, this.facing, -1, 10, 0.45);
        }
      }
      if (this.deathT > (this.fell ? 100 : 45)) this.removed = true;
      return;
    }
    if (this.slain) { this.vx = 0; this.physics(w); return; }
    this.fresh = false;
    if (this.seized > 0) { this.seized--; this.vx = 0; this.physics(w); return; }
    if (this.pinned > 0) { // someone is standing on him
      this.vx = 0; this.barsT = 0; this.physics(w);
      if (--this.pinned <= 0 && this.state !== 'broken') this.stagger(T.mountStagger);
      return;
    }
    if (this.holdWear > 0) this.holdWear = Math.max(0, this.holdWear - 1 / 600);
    if (this.blown) { tickBlown(w, this); return; }
    if (this.held) { this.tickHold(w); return; }
    this.tickPosture(w);
    this.tickLost(w);
    this.noticeT++;
    if (this.dazed > 0) this.dazed--;
    if (this.wise > 0) this.wise--;
    if (this.state === 'broken') this.vx *= 0.85;
    else if (this.state === 'guard' && !this.ownGuardState) this.guardThink(w);
    else if (this.dazed > 0 && this.unaware) this.grope();
    else if (this.order !== null && (this.state === 'idle' || this.state === this.recoverState())) this.obey(w);
    else this.think(w);
    this.physics(w);
    if (!this.fresh) this.t++;
  }

  /**
   * Caught by a spell that holds. It breaks off whatever he was doing, even behind a raised guard.
   * Returns false if it did not take: out of reach, not yet in the fight, or too used to it by now.
   */
  snare(w: World, kind: HoldKind, frames: number, damage: number): boolean {
    if (this.dead || this.passive || this.invuln || (kind === 'root' && !(this.gravity && this.grounded))) return false;
    const p = w.player;
    const res = this.receiveHit(hitbox({ ...this.hurtbox(), team: 'player', owner: p, hitSet: new Set(), damage, kind: 'ripple', srcX: p.cx, chakra: 0 }), w);
    if (res === 'immune' || this.dead) return false;
    const len = Math.round(frames * (this.isBoss ? 0.6 : 1) * Math.pow(0.6, this.holdWear));
    if (len < 36 || this.state === 'roar') { w.fx.push(new TextPop(this.cx, this.y - 10, 'Resisted', '#e9d9b4', 8, 0.7)); return false; }
    this.holdWear += 1;
    if (this.state !== 'broken') { this.setState('stagger'); this.staggerFrames = 16; }
    this.vx = 0;
    this.held = { kind, t: 0, len, y: this.held?.kind === 'lift' ? this.held.y : this.feetY, seed: rand(0, 100), drop: false };
    return true;
  }

  /** Held: he neither thinks nor steadies himself, and only a broken stance goes on running out. */
  private tickHold(w: World) {
    const h = this.held!;
    h.t++;
    this.barsT++;
    this.hitStreak = this.blockStreak = 0;
    if (this.state === 'broken' && ++this.t >= this.brokenLen()) { this.posture = this.postureMax * 0.5; this.postureT = 0; this.setState('stagger'); }
    if (h.kind !== 'lift') {
      this.vx = 0;
      this.physics(w);
      if (h.t >= h.len) this.letGo(w);
      return;
    }
    if (!h.drop) {
      const up = h.y - 36 + Math.sin(h.t * 0.07 + h.seed) * 2.2;
      this.vy = 0; this.vx *= 0.86; this.grounded = false;
      moveY(w.map, this, (up - this.feetY) * 0.13 * Math.min(1, h.t / 16)); // (slow to leave the ground)
      moveX(w.map, this, this.vx * DT);
      if (h.t % 5 === 0) w.particles.spawn({ type: 'chakra', x: this.cx + rand(-this.w, this.w), y: h.y - 2, vx: 0, vy: rand(-70, -40), life: 0.6, size: rand(0.8, 1.7), color: '#b9a2ff', drag: 0.99 });
      if (h.t >= h.len) { h.drop = true; this.vy = 60; }
      return;
    }
    this.physics(w);
    if (this.grounded || !this.gravity || h.t > h.len + 90) this.letGo(w);
  }

  private letGo(w: World) {
    const h = this.held!;
    this.held = null;
    if (h.kind === 'frost') shatter(w, this.cx, this.feetY, this.w, this.h);
    if (h.kind === 'sleep') { if (this.stalkable) { this.setState('idle'); this.alert = 0.3; return; } this.setState('stagger'); }
    if (h.kind === 'root') { sfx.play('cloth', 0.8); w.particles.dust(this.cx, this.feetY, 5); }
    if (this.state === 'stagger') { this.t = 0; this.staggerFrames = h.kind === 'lift' ? 34 : 16; }
    if (h.kind === 'lift' && this.gravity) { // dropped like a sack
      sfx.play('slam', 0.6);
      w.camera.addTrauma(0.2);
      w.particles.dust(this.cx, this.feetY, 10);
      this.crush = 0.8;
      this.addPosture(w, 14);
    }
  }

  physics(w: World) {
    if (this.leash !== null && this.vx < 0 && this.cx <= this.leash) this.vx = 0;
    if (this.gravity) this.vy = Math.min(this.vy + 1750 * DT, 620);
    // grounded foes don't walk (or get pushed) off a deep drop; steps and stairs are fine
    if (this.gravity && this.grounded && this.vx !== 0 && !this.blown && this.edgeAhead(w, Math.sign(this.vx))) { if (this.dropsDown) this.vy = -210; else this.vx = 0; }
    if (this.drift) { // (he digs his heels in at an edge)
      if (this.gravity && this.grounded && !this.edgeAhead(w, Math.sign(this.drift))) { moveX(w.map, this, this.drift * DT); if (w.frame % 4 === 0) w.particles.dust(this.cx - Math.sign(this.drift) * this.w * 0.3, this.feetY, 2, Math.sign(this.drift) * 0.4); }
      this.drift = approach(this.drift, 0, 420 * DT);
    }
    const vx = this.vx;
    if (moveX(w.map, this, vx * DT)) {
      this.vx = 0;
      const x = this.cx + Math.sign(vx) * (this.w / 2 + 4);
      if (this.climbs && this.grounded && Math.abs(vx) > 20 && !w.map.solidAt(x, this.feetY - 40) && !w.map.solidAt(x, this.y - 34)) this.vy = -390;
    }
    if (this.gravity) {
      const r = moveY(w.map, this, this.vy * DT);
      if (r !== 0) this.vy = 0;
      this.grounded = r === MOVE_LAND || onGround(w.map, this);
      if (this.grounded) this.vx = approach(this.vx, 0, 900 * DT);
    } else {
      moveY(w.map, this, this.vy * DT);
    }
    if (!this.gravity || this.dead || this.passive || this.slain) return;
    if (touchingSpike(w.map, this.hurtbox())) this.impaled(w);
    else if (this.grounded) { if (this.firm) { this.firm.x = this.x; this.firm.y = this.y; } else this.firm = { x: this.x, y: this.y }; }
  }

  /** Nothing to stand on that way, or a pit of spikes. */
  edgeAhead(w: World, dir: number): boolean {
    const x = this.cx + dir * (this.w / 2 + 3);
    for (let dy = 4; dy <= 100; dy += 12) {
      if (touchingSpike(w.map, { x: x - 1, y: this.feetY + dy, w: 2, h: 1 }, true)) return true;
      if (w.map.standableAt(x, this.feetY + dy)) return false;
    }
    return true;
  }

  /** On the spikes. That is the end of anyone but a boss, who drags himself out again. */
  private impaled(w: World) {
    const dir = Math.sign(this.vx) || 1, at = this.feetY;
    this.blown = null; this.credit = true; this.barsT = 0;
    sfx.play('stick', 1.2); sfx.play('kill', 0.7);
    w.time.stop(6); w.camera.addTrauma(0.35);
    if (this.isBoss) {
      const back = this.firm ?? { x: this.spawnX - this.w / 2, y: this.spawnY - this.h };
      this.x = back.x - dir * 14; this.y = back.y;
      this.vx = this.vy = this.drift = 0;
      w.particles.dust(this.cx, this.feetY, 14);
      this.bruise(w, 40); this.addPosture(w, 40);
      return;
    }
    this.fell = 'back';
    this.hp = 0;
    this.die(w);
    this.stuck = (Math.floor((at - 1) / TILE) + 1) * TILE - 11; // held up on the points
    this.tipped = 0;
  }

  /** Harm that is no blow: a wall, a fall, the wind. No guard, no vitality tricks. */
  bruise(w: World, n: number) {
    if (this.dead || this.invuln || n <= 0) return;
    this.hp -= n; this.flash = 6; this.barsT = 0;
    if (this.hp > 0) return;
    if (this.bulk > 0 && !this.isBoss) this.fell = 'back';
    this.blown = null;
    this.die(w);
  }
  /** Out of the spell that holds him, at once. */
  freed(w: World) {
    if (this.held?.kind === 'frost') shatter(w, this.cx, this.feetY, this.w, this.h);
    this.held = null;
  }
  /** The wind finds one who does not stand on the ground (a puppet on its strings): true if he deals with it himself. */
  windSwung(_w: World, _dir: number, _power: number): boolean { return false; }
  /** The wind has him: whatever he was at is over. */
  blownOff(_w: World, _dir: number) { if (this.state !== 'broken') { this.setState('stagger'); this.staggerFrames = 42; } }
  /** And puts him down again. */
  thrownDown(_w: World) { /* he lies as he fell, and gets up when his stagger is over */ }

  abstract think(w: World): void;
  abstract drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World): void;

  /** Does he carry a shield, and is it turned to what comes from there? */
  covers(_srcX: number): boolean { return false; }
  ignite(frames: number) { this.burnT = Math.max(this.burnT, frames); }

  facePlayer(w: World) { this.facing = w.player.cx < this.cx ? -1 : 1; }
  distX(w: World) { return Math.abs(w.player.cx - this.cx); }
  distY(w: World) { return Math.abs((w.player.y + w.player.h) - this.feetY); }

  /** Register an attack hitbox relative to the feet centre, mirrored by facing. */
  emit(w: World, ox: number, oy: number, bw: number, bh: number, o: Partial<Hitbox>) {
    const fx = this.cx, fy = this.feetY;
    const x = this.facing > 0 ? fx + ox : fx - ox - bw;
    w.addHitbox(hitbox({ x, y: fy + oy, w: bw, h: bh, team: 'enemy', owner: this, hitSet: this.atkSet, srcX: fx, ...o }));
  }

  newAttack() { this.atkSet = new Set(); }

  /** Called when Sen perfect-deflects one of our attacks. Deflects are how posture is won. */
  onParried(w: World, hb?: Hitbox) {
    this.harried = 0; // (earned: he may be cut at again)
    this.addPosture(w, (hb?.damage ?? 15) * T.enemyDeflectPostureMult);
    if (this.state !== 'broken' && this.deflectStagger > 0) this.stagger(this.deflectStagger);
  }

  // ───────────────────────── posture
  private tickPosture(_w: World) {
    // the rule every sweep keeps: in the windup it touches the ground, and grit kicks forward along the floor
    if (this.perilous === 'sweep' && this.groundTell && this.grounded && this.perilousT > 4 && this.perilousT < this.perilHit - 2 && this.perilousT % 4 === 0)
      _w.particles.dust(this.cx + this.facing * this.w * 0.7, this.feetY - 1, 2, this.facing * 1.4, 'rgba(150,128,100,0.6)');
    this.postureT++;
    this.hitStreakT++;
    this.perilousT++;
    this.barsT++;
    if (this.hitStreakT > 50) { this.hitStreak = 0; this.blockStreak = 0; }
    if (this.state === 'broken') {
      if (this.t >= this.brokenLen()) {
        // the window passed: they steady themselves, but keep half the damage
        this.posture = this.postureMax * 0.5;
        this.postureT = 0;
        this.setState(this.recoverState());
      }
      return;
    }
    if (this.postureT > this.postureDelay && this.posture > 0) {
      const vit = 0.3 + 0.7 * Math.max(0, this.hp / this.maxHp);
      const guarding = this.state === 'guard' ? 1.6 : 1;
      this.posture = Math.max(0, this.posture - this.postureRegen * vit * guarding * DT);
    }
  }

  brokenLen() { return T.brokenFrames; }
  recoverState(): string { return this.guardStates.includes('chase') ? 'chase' : 'idle'; }

  addPosture(w: World, amount: number) {
    if (this.dead || this.state === 'broken' || this.postureMax <= 0) return;
    this.posture += amount;
    this.postureT = 0;
    this.barsT = 0;
    if (this.posture >= this.postureMax) this.postureBreak(w);
  }

  /** Stance shattered: a long opening, marked by the red Deathblow seal. */
  postureBreak(w: World) {
    this.posture = this.postureMax;
    this.setState('broken');
    this.vx = -this.facing * 60;
    sfx.play('postureBreak');
    w.time.stop(6);
    w.camera.addTrauma(0.3);
    w.fx.push(new Ring(this.cx, this.cy, 6, 60, 0.4, VERMILION, 4));
    w.particles.sparks(this.cx, this.cy - 6, 14, GOLD, 0, Math.PI * 2, 320);
  }

  /** Sen lands the Deathblow. Ordinary foes die; bosses override to lose a life instead. */
  deathblow(w: World) {
    this.credit = true;
    this.hp = 0;
    this.die(w);
  }

  /** Sign and warning tone (one per kind): this attack cannot be guarded, only answered. Lands at `hit`. */
  announcePerilous(kind: Perilous, hit = T.perilWindup) {
    this.perilous = kind;
    this.perilousT = 0;
    this.perilHit = hit;
    this.perilHops = 0;
    this.kickTaken = false;
    // the same growl under all three, and over it the sound of its own: a point, feet, a rope
    sfx.play(kind === 'thrust' ? 'warnThrust' : kind === 'sweep' ? 'warnSweep' : 'warnGrab');
  }

  canGuard(): boolean {
    return this.guardSkill > 0 && !this.unaware && this.guardStates.includes(this.state);
  }

  /** Subclasses that draw/handle their own 'guard' state set this. */
  ownGuardState = false;
  guardLen = 26;
  /** Generic raised guard: hold still, face Sen, then return to the fight (or counter, see afterGuard). */
  guardThink(w: World) {
    this.vx = 0;
    this.facePlayer(w);
    if (this.t >= this.guardLen) this.afterGuard(w);
  }
  afterGuard(_w: World) { this.setState(this.recoverState()); }

  /** We deflected Sen's swing: answer with a counter. Default: a guard pose. */
  onDeflectSen(_w: World) { this.setState('guard'); }
  /** cuts taken one after another, close together, with no deflect between them; and when the last was */
  protected harried = 0; private harriedAt = -9999;
  /** He has been cut at too long without an answer: a boss turns the next one and gives his own. True if he did. */
  protected fedUp(_w: World): boolean { return false; }
  /** Our grab connected (perilous grab). */
  onGrab(_w: World) {}
  /** We blocked a hit. */
  onBlocked(_w: World) { if (this.state !== 'guard') this.setState('guard'); }

  stagger(frames: number) {
    this.setState('stagger');
    this.staggerFrames = frames;
    this.vx = -this.facing * 140 * (1 - this.kbResist);
  }
  staggerFrames = 45;

  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.dead || this.invuln) return 'immune';
    this.barsT = 0;
    const ambush = this.unaware || this.asleep;
    if (this.asleep) this.held = null;
    // Guard / deflect: hits from the front, in a neutral state, against an enemy that knows how.
    // Each hit in a quick flurry raises the odds, so spam meets a wall and then a deflect.
    // a thrust goes through a raised guard, once: the stance is torn open. A duelist is ready for the next.
    if (hb.kind === 'thrust' && this.canGuard() && Math.sign(hb.srcX - this.cx) === this.facing) {
      const read = (this.isBoss || this.deflectSkill > 0.3) && w.frame - this.thrustSeen < T.thrustMemory;
      this.thrustSeen = w.frame;
      if (read) {
        this.onDeflectSen(w);
        return 'deflected';
      }
      w.fx.push(new TextPop(this.cx, this.y - 8, 'Guard pierced', GOLD, 9, 0.8));
      w.particles.sparks(this.cx + this.facing * 8, this.cy - 4, 14, GOLD, 0, Math.PI * 2, 340);
      sfx.play('guardBreak', 0.6);
      this.addPosture(w, hb.damage * 1.1);
      if (this.state !== 'broken') this.stagger(T.thrustPierceStagger);
    }
    // struck over and over with nothing asked of the one who strikes: a champion has had enough of it (see `fedUp`)
    if (this.isBoss && SWORD.has(hb.kind) && this.state !== 'broken') {
      this.harried = w.frame - this.harriedAt < T.pressedMemory ? this.harried + 1 : 1; this.harriedAt = w.frame;
      if (this.harried > T.pressedHits && this.fedUp(w)) { this.harried = 0; return 'deflected'; }
    }
    const guardable = hb.kind === 'slash' || hb.kind === 'heavy' || hb.kind === 'spin';
    const fromFront = Math.sign(hb.srcX - this.cx) === this.facing || Math.abs(hb.srcX - this.cx) < 4;
    if (guardable && fromFront && this.canGuard()) {
      const chance = this.state === 'guard' ? 0.75 + this.guardSkill * 0.25 : this.guardSkill + this.hitStreak * 0.22;
      if (Math.random() < chance) {
        this.hitStreakT = 0;
        this.hitStreak++;
        this.blockStreak++;
        const deflectChance = this.state === 'guard' ? this.deflectSkill + (this.blockStreak - 1) * 0.25 : this.deflectSkill * 0.35;
        if (this.blockStreak >= 2 && Math.random() < deflectChance) {
          this.blockStreak = 0;
          this.facePlayer(w);
          this.onDeflectSen(w);
          return 'deflected';
        }
        this.addPosture(w, hb.damage * T.guardedPostureMult * this.guardPostureMult);
        if (this.state !== 'broken') this.onBlocked(w);
        return 'blocked';
      }
    }
    this.hitStreak++;
    this.hitStreakT = 0;
    const mult = ambush ? T.ambushMult : this.state === 'stagger' || this.state === 'broken' ? 1.5 : 1;
    if (ambush) this.notice(w);
    const bare = this.state === 'broken' || (this.state === 'stagger' && !this.staggerKeepsVitality);
    const bySword = this.swordHits > 0 && SWORD.has(hb.kind);
    this.hp -= bySword ? this.maxHp / this.swordHits + 0.01 : hb.damage * mult * (bare ? 1 : this.vitalityMult);
    if (hb.kind !== 'pogo' || this.state !== 'broken') this.addPosture(w, hb.damage * T.hitPostureMult);
    this.flash = 6;
    if (this.held?.kind === 'frost') w.particles.sparks(this.cx, this.cy, 7, '#dff6ff', 0, Math.PI * 2, 260);
    const kb = 1 - this.kbResist;
    this.vx = hb.kbx * kb;
    if (this.gravity && hb.kby < 0) this.vy = hb.kby * kb;
    else if (!this.gravity) this.vy = hb.kby * kb * 0.5;
    this.poise += hb.damage;
    if (this.hp <= 0) this.die(w);
    else if (this.poise >= this.poiseMax && this.state !== 'stagger') {
      this.poise = 0;
      this.onPoiseBreak(w);
    }
    if (hb.kind === 'sweep' && !this.dead) this.onSwept(w);
    return 'hit';
  }

  /** Cut at the ankles. Most keep their feet and only lose some balance. */
  onSwept(w: World) { this.addPosture(w, T.sweepPosture); }

  onPoiseBreak(_w: World) { this.setState('flinch'); }

  die(w: World) {
    if (this.held?.kind === 'frost') shatter(w, this.cx, this.feetY, this.w, this.h);
    this.held = null;
    this.dead = true;
    this.deathT = 0;
    this.hp = 0;
    const c = this.center();
    if (this.fell) sfx.play('kill', 0.6); // a deathblow scene: its blood is already spilt, and he falls as he is
    else if (this.bleeds) {
      sfx.play('kill');
      const dx = Math.sign(c.x - w.player.cx) || 1;
      w.particles.blood(c.x, c.y - 4, dx, -0.8, 34, 1.15);
      w.particles.blood(c.x, c.y, -dx * 0.3, -1, 14, 0.8);
      w.particles.ink(c.x, c.y, 0, -1, 16, INK, 300);
    } else {
      sfx.play('enemyDie');
      w.particles.ink(c.x, c.y, 0, -1, 26, INK, 320);
      w.particles.ink(c.x, c.y, 0, -1, 10, VERMILION, 260);
    }
    if (!this.fell) { w.fx.push(new Ring(c.x, c.y, 6, 60, 0.4, '#16120f', 4)); w.camera.addTrauma(0.25); }
    if (this.chakraDrop > 0) {
      w.particles.chakra(c.x, c.y, 8, () => w.player.center());
      w.player.gainChakra(this.chakraDrop);
    }
  }

  draw(ctx: CanvasRenderingContext2D, alpha: number, w: World) {
    const ix = (this.px - this.x) * (1 - alpha), iy = (this.py - this.y) * (1 - alpha);
    const fx = this.cx + ix, fy = this.feetY + iy;
    const flashing = this.flash > 0 && this.flash % 2 === 0;
    const L = this.looks, sized = L ? (fn: () => void) => { ctx.save(); ctx.translate(fx, fy); ctx.scale(L.broad, L.tall); ctx.translate(-fx, -fy); fn(); ctx.restore(); } : (fn: () => void) => fn();
    const c: Col = flashing ? () => '#fbf4e2' : (col) => col;
    if (this.dead && this.fell) { // a deathblow's dead: he falls as he is, lies a moment, then the ink takes him
      const ink = this.deathT > 40, L2 = this.looks;
      ctx.globalAlpha = ink ? Math.max(0, 1 - (this.deathT - 40) / 60) : 1;
      ctx.save();
      if (L2) { ctx.translate(fx, fy); ctx.scale(L2.broad, L2.tall); ctx.translate(-fx, -fy); }
      const q = this.thrown;
      if (q) { ctx.translate(fx, fy - 12); ctx.rotate(Math.min(1, q.t / q.len) * q.turns * Math.PI * 2); ctx.translate(-fx, -(fy - 12)); }
      this.drawBody(ctx, fx, fy, ink ? () => INK : (col) => col, w);
      ctx.restore();
      if (this.stuck !== null) drawPoints(ctx, fx, fy, this.w, this.killScale);
      ctx.globalAlpha = 1;
      return;
    }
    if (this.dead) {
      ctx.globalAlpha = Math.max(0, 1 - this.deathT / 45);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(1 + this.deathT * 0.004, 1 - this.deathT * 0.01);
      ctx.translate(-fx, -fy);
      sized(() => this.drawBody(ctx, fx, fy, () => INK, w));
      ctx.restore();
      this.drawBurning(ctx, fx, fy, w);
      ctx.globalAlpha = 1;
      return;
    }
    drawPerilGround(ctx, this, fx, fy);
    const h = this.held, was = this.state;
    this.state = this.mien; // (the older foes are drawn straight from their state)
    if (h) drawHold(ctx, h, fx, fy, this.w, this.h, false);
    if (h?.kind === 'lift') { // turning slowly, with nothing to stand on
      const on = Math.min(1, h.t / 20) * (h.drop ? 0.4 : 1);
      ctx.save();
      ctx.translate(fx, fy - this.h * 0.5); ctx.rotate(on * (-0.2 * this.facing + 0.09 * Math.sin(h.t * 0.045 + h.seed))); ctx.translate(-fx, -(fy - this.h * 0.5));
      sized(() => this.drawBody(ctx, fx, fy, c, w));
      ctx.restore();
    } else if (this.tipped) { // head over heels
      const m = fy - this.h * 0.45;
      ctx.save();
      ctx.translate(fx, m); ctx.rotate(this.tipped); ctx.translate(-fx, -m);
      sized(() => this.drawBody(ctx, fx, fy, c, w));
      ctx.restore();
    } else if (this.crush > 0.02) {
      ctx.save();
      ctx.translate(fx, fy); ctx.scale(1 + this.give * 0.5 * this.crush, 1 - this.give * this.crush); ctx.translate(-fx, -fy);
      sized(() => this.drawBody(ctx, fx, fy, c, w));
      ctx.restore();
    } else sized(() => this.drawBody(ctx, fx, fy, c, w));
    this.state = was;
    if (h) drawHold(ctx, h, fx, fy, this.w, this.h, true);
    this.drawBurning(ctx, fx, fy, w);
    if (!w.clean) this.drawSekiroMarks(ctx, fx, this.y + iy - this.markLift, w);
    if (this.state === 'stagger' && !h) {
      // spinning stagger sparks over the head
      const tt = w.frame * 0.15;
      for (let i = 0; i < 3; i++) {
        const a = tt + (i * Math.PI * 2) / 3;
        ctx.fillStyle = GOLD;
        ctx.beginPath();
        ctx.arc(fx + Math.cos(a) * 9, this.y + iy - 6 + Math.sin(a) * 3, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawBurning(ctx: CanvasRenderingContext2D, fx: number, fy: number, w: World) {
    if (this.burnT <= 0) return;
    const k = Math.min(1, this.burnT / 40), t = w.frame / 60;
    glow(ctx, fx, fy - this.h * 0.5, this.h * 0.9, '255,140,50', 0.35 * k);
    ctx.save();
    ctx.globalAlpha *= 0.85;
    drawFlames(ctx, fx, fy + 1, this.w * 1.1, this.h * 0.55, t, 1, k);
    drawFlames(ctx, fx - 2, fy - this.h * 0.5, this.w * 0.7, this.h * 0.42, t + 3, 4, k * 0.8);
    ctx.restore();
  }

  /** Unaware: a "?" that fills as it grows suspicious, and the silent-kill mark when Sen is in place. "!" on notice. */
  private drawAwareness(ctx: CanvasRenderingContext2D, fx: number, top: number, w: World) {
    if (this.noticeT < 34 && this.stalkable) {
      const k = this.noticeT < 24 ? 1 : 1 - (this.noticeT - 24) / 10;
      const s = 1 + Math.max(0, 1 - this.noticeT / 6) * 0.8;
      ctx.save();
      ctx.globalAlpha = k;
      ctx.translate(fx, top - 20);
      ctx.scale(s, s);
      ctx.font = 'bold 17px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.4; ctx.lineJoin = 'round'; ctx.strokeStyle = '#16120f';
      ctx.strokeText('!', 0, 0);
      ctx.fillStyle = '#ff3b26'; ctx.fillText('!', 0, 0);
      ctx.restore();
    }
    if (!this.unaware && !this.asleep) return;
    const open = w.player.findSilentKill(w) === this;
    if (this.alert > 0.03) {
      ctx.save();
      ctx.font = 'bold 14px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const y = top - (open ? 32 : 19);
      ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = '#16120f';
      ctx.strokeText('?', fx, y);
      ctx.fillStyle = '#cfc4aa'; ctx.fillText('?', fx, y);
      ctx.beginPath(); ctx.rect(fx - 9, y + 8 - 16 * this.alert, 18, 16 * this.alert + 1); ctx.clip();
      ctx.fillStyle = this.alert > 0.65 ? '#ff5a1f' : '#f0a020'; ctx.fillText('?', fx, y);
      ctx.restore();
    }
    if (!open) return;
    // the mark: a red point on the back, and the key
    const pulse = 0.75 + Math.sin(w.frame * 0.3) * 0.25, cy = this.y + this.h * 0.36;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(fx, cy, 1, fx, cy, 18);
    g.addColorStop(0, `rgba(255,50,30,${0.75 * pulse})`);
    g.addColorStop(1, 'rgba(255,30,10,0)');
    ctx.fillStyle = g; ctx.fillRect(fx - 18, cy - 18, 36, 36);
    ctx.restore();
    ctx.fillStyle = '#16120f'; ctx.beginPath(); ctx.arc(fx, cy, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8261a'; ctx.beginPath(); ctx.arc(fx, cy, 3.4 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(20,6,4,0.78)';
    ctx.beginPath(); ctx.roundRect(fx - 44, top - 20, 88, 14, 4); ctx.fill();
    drawPromptLine(ctx, fx, top - 13, '{attack} Silent Kill', 7.5, '#ffd2c4');
  }

  /** Posture + vitality bars, the peril badge and the Deathblow seal, Sekiro-style. */
  drawSekiroMarks(ctx: CanvasRenderingContext2D, fx: number, top: number, w: World) {
    if (this.passive || this.camp === 'ally') return;
    if (this.perilLive() && this.perilHops < 2) {
      if (perilHints.on) drawPerilBadge(ctx, fx, top - 24, this.perilous!, this.perilousT, this.perilHit, this.facing);
      else drawDangerSign(ctx, fx, top - 24, this.perilous!, this.perilousT, this.perilHit, this.facing);
    }
    this.drawAwareness(ctx, fx, top, w);
    // Deathblow seal
    if (this.state === 'broken' && !this.dead) {
      const pulse = 0.75 + Math.sin(w.frame * 0.3) * 0.25;
      const cy = this.y + this.h * 0.35;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(fx, cy, 1, fx, cy, 16);
      g.addColorStop(0, `rgba(255,50,30,${0.7 * pulse})`);
      g.addColorStop(1, 'rgba(255,30,10,0)');
      ctx.fillStyle = g;
      ctx.fillRect(fx - 16, cy - 16, 32, 32);
      ctx.restore();
      ctx.fillStyle = '#16120f';
      ctx.beginPath(); ctx.arc(fx, cy, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8261a';
      ctx.beginPath(); ctx.arc(fx, cy, 3.4 * pulse, 0, Math.PI * 2); ctx.fill();
      const p = w.player;
      if (Math.abs(p.cx - this.cx) - this.w / 2 - p.w / 2 < T.deathblowRange + 20) {
        ctx.font = 'italic 6px "Palatino Linotype", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd2c4';
        ctx.fillText('Deathblow', fx, top - 8);
      }
    }
    // bars: vitality (thin) + posture (grows from the centre, yellow → red)
    if (this.isBoss || this.postureMax <= 0) return;
    if (w.battle && !this.credit) return; // (their quarrel, not his)
    const show = this.barsT < 150 || this.posture > 1 || this.state === 'broken';
    if (!show) return;
    const a = this.barsT > 120 && this.posture <= 1 ? Math.max(0, (150 - this.barsT) / 30) : 1;
    const bw = Math.max(24, this.w * 1.3), y = top - 7;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(22,18,15,0.8)';
    ctx.fillRect(fx - bw / 2 - 1, y - 5, bw + 2, 2.6);
    ctx.fillStyle = '#c2352b';
    ctx.fillRect(fx - bw / 2, y - 4.6, bw * Math.max(0, this.hp / this.maxHp), 1.8);
    const k = Math.min(1, this.posture / this.postureMax);
    if (k > 0.01) {
      ctx.fillStyle = 'rgba(22,18,15,0.8)';
      ctx.fillRect(fx - bw / 2 - 1, y - 1.2, bw + 2, 3.4);
      ctx.fillStyle = this.state === 'broken' ? (w.frame % 8 < 4 ? '#ff3b26' : '#ffd36a') : k > 0.75 ? '#ff6a2a' : k > 0.45 ? '#f0a23a' : '#e8c35a';
      const half = (bw / 2) * k;
      ctx.fillRect(fx - half, y - 0.6, half * 2, 2.2);
    }
    ctx.restore();
  }

  /** Red unblockable telegraph aura. */
  drawRedAura(ctx: CanvasRenderingContext2D, fx: number, fy: number, k: number, w: World) {
    const pulse = 0.6 + Math.sin(w.frame * 0.6) * 0.4;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const r = Math.max(this.w, this.h) * 0.9;
    const g = ctx.createRadialGradient(fx, fy - this.h / 2, 2, fx, fy - this.h / 2, r);
    const rgb = perilRgb(this.perilous);
    g.addColorStop(0, `rgba(${rgb},${0.55 * k * pulse})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(fx - r, fy - this.h / 2 - r, r * 2, r * 2);
    ctx.restore();
  }
}

/** The points that have come through him. */
function drawPoints(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, big: number) {
  for (const [o, h] of [[-0.75, 9], [0.1, 13], [0.9, 8]]) {
    const u = x + o * w * 0.8, t = y - h * big;
    ctx.fillStyle = '#1b1712'; ctx.beginPath(); ctx.moveTo(u - 2.6, y + 1); ctx.lineTo(u + 0.8, t); ctx.lineTo(u + 2.6, y + 1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b3231c'; ctx.beginPath(); ctx.moveTo(u - 1, t + 5); ctx.lineTo(u + 0.8, t); ctx.lineTo(u + 1.8, t + 5.6); ctx.closePath(); ctx.fill();
  }
}
