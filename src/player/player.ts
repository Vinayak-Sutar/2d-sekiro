import { T } from '../tuning';
import { input } from '../core/input';
import { sfx } from '../core/audio';
import { Rect, Vec, approach, clamp, easeInOut, easeOutCubic, lerp } from '../core/math';
import { Body, moveX, moveY, onGround, onOneWay, rectSolid, touchingSpike, wallSide, MOVE_CEIL, MOVE_LAND } from '../physics/collide';
import { hitbox } from '../combat/hitbox';
import { Afterimage, BurstLines, CustomFx, HitSpark, Ring, SlashArc, TextPop } from '../render/fx';
import { stroke } from '../render/inkBrush';
import { CREAM, GOLD, INK, VERMILION } from '../render/particles';
import { skillFor } from '../skills/registry';
import type { SkillDef } from '../skills/skill';
import type { World } from '../world';
import type { Hitbox } from '../combat/hitbox';
import type { Enemy, Perch } from '../enemies/enemy';
import { MOUNTS, MountStyle } from './mount';
import { jumpCounter } from '../combat/jumpCounter';
import { Beat, How, Kill, killFor, pathAt } from '../combat/kills';
import { ATTACKS, AttackDef, DRIVE, attackPose } from './combat';
import { STOW, Stow, quickGrip, stowLength, stowPose } from './sheath';
import { BodyFrame, CHAKRA, Look, Warrior } from '../character/warrior';
import { IDLE, Joints, NUM_KEYS, Pose, bake, lerpAngle, lerpJoints, solve } from './monkeyRig';
import { Footwork, Gait, READY_LIFT } from '../character/gait';
import { DEFLECT_FRAMES, computePose } from './poses';
import { SLOTS, inSlot } from '../skills/slots';
import { FLOAT } from '../coast/sea';
import { Ailment } from '../combat/ailment';
import { TOOLS, flask, toolAt } from '../tools/pouch';
import { REST } from '../tools/rest';
import { Anchor, drawRope, findHookTarget } from './grapple';
import { SmearKind, drawSmear, drawThrust, dust as paintedDust, fxReady } from '../art/fx';

export const DT = 1 / 60;
const anySkillBuffered = (f: number) =>
  input.buffered('skill', f) || input.buffered('ripple', f) || input.buffered('fang', f) || SLOTS.some((s) => input.buffered(s, f)) || TOOLS.some((s) => input.buffered(s, f));

export type PState = 'normal' | 'dash' | 'attack' | 'parry' | 'skill' | 'hurt' | 'dead' | 'deathblow' | 'mikiri' | 'kick' | 'grapple';

const DEG = Math.PI / 180;

/**
 * How quickly and how loosely each pose source takes over: [stiffness (rad/frame), damping ratio].
 * Stepped once a frame, a spring explodes when w*w + 4*z*w reaches 4, so keep w under about 0.75.
 */
const SPRING: Record<string, [number, number]> = {
  idle: [0.24, 0.72], move: [0.3, 0.8], sneak: [0.3, 0.9], brace: [0.42, 0.85],
  swim: [0.24, 0.9], air: [0.3, 0.85], land: [0.55, 0.9], cling: [0.45, 0.85], dash: [0.62, 1], grapple: [0.5, 0.9],
  flourish: [0.68, 1], parry: [0.68, 1], recoil: [0.62, 0.95], crouch: [0.2, 0.85], mikiri: [0.68, 1], kick: [0.68, 1], dbg: [0.4, 1],
};

export class Player implements Body {
  x: number; y: number;
  w = 14; h = 30;
  vx = 0; vy = 0;
  px: number; py: number;
  facing = 1;

  state: PState = 'normal';
  t = 0;

  // movement
  onGround = false;
  coyote = 0;
  clinging = false;
  clingT = 0;
  /** frames since this grab (clingT runs on through a let-go, so he cannot hang for ever) */
  gripT = 0;
  jumpCut = false;
  wallLock = 0;
  /** frames left in the wall-kick somersault (pure animation) */
  flipT = 0;
  wallLockDir = 0;
  dropT = 0;
  dashAvail = true;
  dashCD = 0;
  dashDir = 1;
  iframes = 0;
  /** Frames a dodge still slips blows, but only blows it is moving away from: a dash into an attack is hit (a parry game: you meet blows with the blade, not with your back). */
  dodgeT = 0;
  /** Frames of flicker left: only after being hurt, never after a move that merely can't be hit. */
  blink = 0;

  // resources
  hp = T.maxHp;
  hpGhost = T.maxHp;
  chakra = 0;
  /** trails behind when chakra is spent, so the cost can be seen on the bar */
  chakraGhost = 0;
  chakraFlash = 0;
  chakraFail = 0;
  /** how many of each tool he has used since he last rested, by the tool's id */
  used: Record<string, number> = {};
  /** the tool he reached for and had none left of, and for how long that still shows */
  lack = { id: '', t: 0 };

  // combat
  combo = 0;
  comboT = 0;
  atk: AttackDef | null = null;
  atkSet = new Set<unknown>();
  pogoDone = false;
  blockStun = 0;
  /** Frames left of the deflect movement, and how many deflects so far (they alternate in shape). */
  flourish = 0;
  deflectN = 0;
  /** Presses of the parry button (each one restarts the guard movement). */
  private parryN = 0;
  /** The current 'hurt' is only his blade being turned aside. */
  recoiling = false;
  /** This press of attack may still become a thrust, and for how long it has been held in the coil. */
  private canThrust = false;
  private coil = 0;
  skill: SkillDef | null = null;
  skillData: Record<string, number> = {};
  risingUsed = false;

  // presentation
  sx = 1; sy = 1;
  landT = 0;
  /** Frames of slowed movement after a hard landing. */
  landLag = 0;
  /** Highest point (smallest y) of the current airtime. */
  airTop = 0;
  /** Frames since the last parry that met no attack (for anti-mash). */
  sinceWhiff = 999;
  /** Perfect-window length for the parry in progress. */
  parryPerfect = 10;
  /** This parry caught a blow (deflect or block). */
  parryCaught = false;
  /** Guard has been held past the tap window. */
  guardHeld = false;
  /** Posture: no stamina bar, but blocks wear it down. Full = guard break. */
  posture = 0;
  /** filming: no bar over his head */
  barHidden = false;
  postureT = 999;
  /** Length of the current hurt/recoil state. */
  hurtLen = 16;
  private dbTarget: Enemy | null = null;
  /** This deathblow is a silent kill: from 'behind', or dropping in from 'above'. */
  silent: 'behind' | 'above' | null = null;
  /** The deflect is held high (Up with it): it meets shots falling from above, on the side Sen faces. */
  guardHigh = false;
  /** The deathblow scene being played (combat/kills): whom, from which side, and where he set out from. */
  kill: { def: Kill; e: Enemy; how: How; quiet: boolean; from: [number, number] } | null = null;
  /** The foe being answered (slid into for a Mikiri, landed on for a jump counter). */
  private counterFoe: Enemy | null = null;
  /** Frames for which a sweep still passes underneath (in the air, or only just landed). */
  airGrace = 0;
  /** The thrust he has pinned is a long weapon: standing on it, he cuts down at its owner (see `stMikiri`). */
  pinCut = false;
  /** In stealth (see `updateStealth`). */
  sneaking = false;
  /** the surface of the water he is in, if he is in any (the level says: see src/coast) */
  sea: { y: number; dark?: boolean } | null = null;
  /** he has gone under of his own will, and swims; until then the water carries him */
  diving = false; /** at the surface: the water bears him up to the shoulders, and he swims along it */ afloat = false; private kickCD = 0; private diveT = 0;
  /** which way his body points in the water (0 = upright, treading), and how far through a stroke he is */
  swimA = 0; swimK = 0; stroke = 0;
  get wet() { return this.diving || (!!this.sea && this.y + this.h > this.sea.y + 8); }
  /** 0..1: how black he is drawn. The look only; `hidden` is the rule. */
  shade = 0;
  /** Frames in stealth, frames of it spent standing still, and frames down has been held outside it. */
  private stealthT = 0;
  private stillT = 0;
  private downT = 0;
  /** 0..1 how far he has melted into the shadow. */
  hide = 0;
  /** +1 = somersaults forward (off a wall, a double jump), -1 = backward (off a foe's head). */
  flipDir = 1;
  /** length of the somersault in progress */
  flipLen = 24;
  // ── how he looks in the air (animation only; see updateAir)
  /** place in the arc: 0 = rising fast, 0.5 = the top, 1 = falling fast */
  airK = 0.5;
  /** 0 = straight up and down, 1 = leaping along at a run */
  airRun = 0;
  /** 0..1: the ground is about to arrive */
  airNear = 0;
  /** Coming down on somebody (the jump counter): how far he has taken the shape of the blow, 0..1, and which blow. */
  dive = 0; diveAs: MountStyle = 'heel';
  /** -1..1: being steered back / forward */
  airPull = 0;
  /** frames since the feet left the ground by a jump (large = no push to show) */
  airT = 99;
  /** counts leaps, so each one blends in from the pose before it */
  private airN = 0;
  private airVx = 0;
  private leapt = false;
  /** jumps left before the ground, a wall or a ring gives them back */
  airJumps = T.airJumps;
  /** 0 = at ease (blade low, upright) .. 1 = in a fight (coiled stance). */
  ready = 0;
  /** Character Lab: hold the fighting stance without a foe. */
  keepReady = false;
  /** Blade edge side for drawing (see drawSword). */
  animClock = 0;
  hurtFlash = 0;
  /** venom, or the cold of deep water, building up on him */
  readonly ail = new Ailment();
  pose: Pose = IDLE;
  joints: Joints = solve(IDLE);
  private prevJoints: Joints = this.joints;
  /** feet, stride, stance: everything Sen does with his feet on the ground */
  gait = new Gait();
  /** silhouette renderer + cloth/tail secondary motion */
  body: Warrior;
  /** who is being played; new players are made in this look */
  static look: Look = 'veer';
  /** Character Lab: hold a gallery pose instead of the state machine's pose */
  debugPose: Pose | null = null;
  trail: { tip: Vec; base: Vec; life: number }[] = [];

  // grappling hook
  /** the hook point Sen would throw at this frame (drawn with a reticle) */
  hookTarget: Anchor | null = null;
  /** the current throw: which ring, whether the rope has bitten, and how long Sen has been blocked */
  hook: { a: Anchor; zip: boolean; stuck: number } | null = null;
  hookCD = 0;
  /** the ring Sen was last flung from; skipped by targeting until Sen lands or clings */
  lastRing: Anchor | null = null;

  // hazards / death
  lastSafe: Vec;
  hazardT = 0;

  constructor(feetX: number, feetY: number) {
    this.x = feetX - this.w / 2;
    this.y = feetY - this.h;
    this.px = this.x; this.py = this.y;
    this.lastSafe = { x: this.x, y: this.y };
    this.body = new Warrior(feetX, feetY, Player.look);
  }

  /** Change who is being played, in place. */
  setLook(l: Look) {
    Player.look = l;
    this.body.setLook(l, this.cx, this.y + this.h);
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  center(): Vec { return { x: this.cx, y: this.cy - 4 }; }
  hurtbox(): Rect { return { x: this.x + 1, y: this.y + 3, w: this.w - 2, h: this.h - 3 }; }

  setState(s: PState) { this.state = s; this.t = 0; }

  gainChakra(amount: number) {
    const step = 20, before = Math.floor(this.chakra / step); // a chime each time another small skill is affordable
    this.chakra = clamp(this.chakra + amount, 0, T.maxChakra);
    if (Math.floor(this.chakra / step) > before) { this.chakraFlash = 20; sfx.play('chakra'); }
  }

  /** Uses left of a tool. */
  left(def: SkillDef): number { return Math.max(0, (def.stock ?? 0) - (this.used[def.id] ?? 0)); }
  spend(w: World, def: SkillDef) { if (!w.dev.stock) this.used[def.id] = (this.used[def.id] ?? 0) + 1; }

  /** Teleport (respawn / checkpoint). */
  place(feetX: number, feetY: number) {
    this.x = feetX - this.w / 2;
    this.y = feetY - this.h;
    this.px = this.x; this.py = this.y;
    this.vx = this.vy = 0;
    this.body.reset(feetX, feetY);
    this.trail = [];
  }

  // ───────────────────────────────────────────── update
  update(w: World) {
    this.px = this.x; this.py = this.y;
    this.animClock++;
    if (this.iframes > 0) this.iframes--;
    if (this.dodgeT > 0) this.dodgeT--;
    if (this.blink > 0) this.blink--;
    if (this.dashCD > 0) this.dashCD--;
    if (this.wallLock > 0) this.wallLock--;
    if (this.flipT > 0) this.flipT--;
    if (this.comboT > 0) this.comboT--;
    if (this.flourish > 0) this.flourish--;
    if (this.landT > 0) this.landT--;
    if (this.landLag > 0) this.landLag--;
    this.sinceWhiff++;
    if (this.lack.t > 0) this.lack.t--;
    this.postureT++;
    if (this.postureT > T.senPostureDelay && this.posture > 0 && this.state !== 'dead') {
      const guarding = this.state === 'parry' ? T.senPostureGuardMult : 1;
      this.posture = Math.max(0, this.posture - T.senPostureRecover * guarding * DT);
    }
    if (this.dropT > 0) this.dropT--;
    if (this.hurtFlash > 0) this.hurtFlash--;
    this.ail.step(w);
    this.chakraGhost = this.chakraGhost > this.chakra ? approach(this.chakraGhost, this.chakra, 1.2) : this.chakra;
    if (this.chakraFlash > 0) this.chakraFlash--;
    if (this.chakraFail > 0) this.chakraFail--;
    this.hpGhost = this.hpGhost > this.hp ? approach(this.hpGhost, this.hp, 0.6) : this.hp;

    if (this.hazardT > 0) {
      this.hazardT--;
      if (this.hazardT === 20) {
        this.place(this.lastSafe.x + this.w / 2, this.lastSafe.y + this.h);
        this.setState('normal');
      }
      this.finishFrame(w);
      return;
    }

    this.airGrace = this.onGround ? Math.max(0, this.airGrace - 1) : T.jumpGraceFrames;
    this.updateReady(w);
    if (this.hookCD > 0) this.hookCD--;
    if (this.onGround || this.clinging) this.lastRing = null;
    this.hookTarget = (this.state === 'normal' || this.state === 'dash' || this.state === 'attack') && !this.clinging
      ? findHookTarget(w, this) : null;

    this.updateSwim(w);
    this.updateStealth();
    this.answerPeril(w);
    switch (this.state) {
      case 'grapple': this.stGrapple(w); break;
      case 'kick': this.stKick(w); break;
      case 'normal': this.stNormal(w); break;
      case 'dash': this.stDash(w); break;
      case 'attack': this.stAttack(w); break;
      case 'parry': this.stParry(w); break;
      case 'skill': this.stSkill(w); break;
      case 'hurt': this.stHurt(w); break;
      case 'deathblow': this.stDeathblow(w); break;
      case 'mikiri': this.stMikiri(w); break;
      case 'dead': this.stDead(w); break;
    }

    // spikes (pogo-ing onto them is handled in stAttack before this)
    if (this.state !== 'dead' && touchingSpike(w.map, this.hurtbox())) this.spikeHit(w);

    if (this.onGround && !onOneWay(w.map, this) && this.state !== 'dead'
      && rectSolid(w.map, this.x + 1, this.y + this.h, 1, 1) && rectSolid(w.map, this.x + this.w - 2, this.y + this.h, 1, 1)
      && !touchingSpike(w.map, { x: this.x - 30, y: this.y, w: this.w + 60, h: this.h + 4 })) {
      this.lastSafe = { x: this.x, y: this.y };
    }
    this.finishFrame(w);
  }

  /** In stealth he is silent, and hard to see for anyone he is not close to. */
  get hidden() { return this.sneaking; }

  /**
   * Stealth is a mode. Pressing down enters it, and he stays in it, button or no button, moving slowly and low.
   * Jumping, dashing or pressing up leaves it, and so does anything that gives him away: an open attack, a guard,
   * a skill, being hit. A silent kill does not.
   */
  private updateStealth() {
    const calm = this.state === 'normal' && !this.clinging && !this.wet, quiet = (this.state === 'deathblow' && this.silent !== null) || (this.state === 'skill' && !!this.skill?.quiet);
    if (this.sneaking) {
      const airborne = !this.onGround && (this.vy < 0 || this.coyote <= 0);
      if (!quiet && (!calm || airborne || input.held('up'))) this.sneaking = false;
      this.downT = 0;
    } else {
      // a fresh press, or down still held a moment after landing or after a blow
      const ready = calm && this.onGround && this.hazardT <= 0 && !input.held('up');
      this.downT = ready && input.held('down') ? this.downT + 1 : 0;
      if (ready && (input.buffered('down', 8) || this.downT > 14)) {
        input.consume('down');
        this.sneaking = true;
        this.flourish = 0;
      }
    }
    this.stealthT = this.sneaking ? this.stealthT + 1 : 0;
    this.stillT = this.sneaking && input.moveX() === 0 && Math.abs(this.vx) < 20 ? this.stillT + 1 : 0;
    // the dark comes a few frames late, so down + attack (the ground sweep) does not flicker
    const dark = this.stealthT > 5;
    this.hide = approach(this.hide, dark ? 1 : 0, dark ? 0.08 : 0.16);
    this.shade = approach(this.shade, dark ? 1 : 0, dark ? 0.1 : 0.16);
    if (this.stealthT === 6) sfx.play('cloth', 0.6);
  }

  /** Ease between the calm stance and the fighting stance, by whether anyone is after Sen. */
  private updateReady(w: World) {
    const busy = this.state !== 'normal' && this.state !== 'dash' && this.state !== 'grapple';
    this.wary = busy ? 80 : Math.max(0, this.wary - 1); // he stays on guard a while after a blow
    const threat = !this.sheathed && (this.wary > 0 || this.keepReady || this.flourish > 0 || w.enemies.some((e) => !e.passive && !e.dead && !e.unaware && e.state !== 'idle' && Math.abs(e.cx - this.cx) < 330 && Math.abs(e.cy - this.cy) < 140)); // (sword at the belt: he stands at ease whoever is there)
    this.ready = approach(this.ready, threat ? 1 : 0, threat ? 0.12 : 0.012);
  }

  /** Soft footfalls on the frame a foot touches down, plus a skid on hard turns. */
  private footsteps(w: World) {
    if (!this.onGround || this.state !== 'normal' || this.diving || this.afloat) return;
    const step = this.gait.landed;
    if (step && !this.sneaking && Math.abs(this.vx) > 60) {
      const k = Math.min(1, Math.abs(this.vx) / T.runSpeed);
      sfx.play('step', k);
      if (k > 0.8) w.particles.dust(step.x, this.y + this.h, 1, -this.facing);
    }
    const mx = input.moveX();
    if (this.state === 'normal' && mx !== 0 && Math.sign(this.vx) === -mx && Math.abs(this.vx) > T.runSpeed * 0.7 && this.skidCD <= 0) {
      sfx.play('skid');
      this.skidCD = 20;
      w.particles.dust(this.cx, this.y + this.h, 3, -mx);
    }
    if (this.skidCD > 0) this.skidCD--;
  }
  private skidCD = 0;

  private finishFrame(w: World) {
    this.sx = lerp(this.sx, 1, 0.22);
    this.sy = lerp(this.sy, 1, 0.22);
    this.prevJoints = this.joints;
    this.updateAir(w);
    this.animateSwim(w);
    this.updateStow();
    const sword = this.animate();
    this.joints = solve(this.pose);
    this.joints.blade = sword;
    this.joints.sign = this.state === 'skill' && sword === 'belt' ? this.skill?.sign?.(this, this.t) : undefined;
    this.joints.wall = this.hanging;
    if (this.poseFacing !== this.bodyFacing) { this.poseFacing = this.bodyFacing; this.prevJoints = this.joints; }
    this.footsteps(w);
    this.updateChains(w);
    this.updateTrail();
    this.t++;
  }

  /** Hanging on a wall he is turned to it, though he fights and leaps away from it (`facing`). */
  get hanging() { return this.clinging && this.state === 'normal' && this.flourish <= 0 && !this.debugPose; }
  get bodyFacing() { return this.hanging ? -this.facing : this.facing; }

  toWorld(v: Vec): Vec {
    return { x: this.cx + v.x * this.bodyFacing * this.sx, y: this.y + this.h + v.y * this.sy };
  }

  /** Drive the cape, ribbons, tail and crest from this frame's pose. */
  private updateChains(w: World) {
    this.body.update(this.bodyFrame(w.frame / 60));
    if (this.body.bloody > 0 && this.state !== 'deathblow') this.body.bloody = Math.max(0, this.body.bloody - 0.0015); // dries off slowly
  }

  bodyFrame(time: number): BodyFrame {
    return {
      feetX: this.cx, feetY: this.y + this.h, facing: this.bodyFacing, sx: this.sx, sy: this.sy,
      pose: this.pose, j: this.joints, vx: this.vx, vy: this.vy,
      onGround: this.onGround, under: this.diving || this.afloat, clinging: this.hanging, lookBack: this.hanging && this.gripT > 9, time, dt: DT,
      groundY: this.onGround ? this.y + this.h : null,
      chakra: this.ready * 0.6 + Math.min(1, this.chakraFlash / 12) * 0.4 + (this.state === 'skill' ? 0.4 : 0),
    };
  }

  // ── pose springs
  // Each state names the pose it wants. When the source of that pose changes, the difference to where the
  // body actually was (and how fast it was moving) is kept as an offset on a damped spring. So movement
  // carries through every change: arms swing past and settle, a landing sinks and rises again.
  // Within a state the pose plays exactly as authored, so attack frame data is untouched.
  private poseKey = '';
  private poseFacing = 1;
  private off: Partial<Record<keyof Pose, number>> = {};
  private offV: Partial<Record<keyof Pose, number>> = {};
  private lastPose: Pose = IDLE;
  /** downward speed of a landing this frame, to be soaked up by the legs (px/s) */
  private sink = 0;

  private feet = new Footwork();
  private droveIn = false;
  private closed = false;
  private wary = 0;

  // ── the sword: in the hand, or worn at the belt
  sheathed = false;
  private stow: Stow | null = null;
  /** the sword was put away only to free his hands for a sign: out it comes again when they are done */
  private redraw = false;
  /** the pose beneath the gesture: the springs carry on from this one, not from the arms laid over it */
  private under: Pose | null = null;
  /** 0..1: how far the empty sword arm has fallen into a natural swing */
  private free = 0;

  /**
   * Sheathe or draw on request, at any time he is on his own two feet or in a plain jump. Nothing ever waits for
   * it: an attack draws in its own wind-up, and a raised guard simply has the sword in it.
   */
  private updateStow() {
    const s0 = this.stow;
    const armed = this.state === 'attack' || this.state === 'parry' || this.state === 'deathblow' || this.state === 'mikiri' || this.state === 'kick' || this.flourish > 0 || (this.state === 'skill' && !!this.skill?.usesSword);
    const drop = () => { if (this.under) { this.lastPose = this.pose; this.under = null; } this.stow = null; };
    const signs = this.state === 'skill' && !!this.skill?.handsFree;
    if (armed) this.redraw = false;
    if (signs && !this.sheathed && s0?.kind !== 'in') {
      drop();
      this.stow = { kind: 'in', t: 0, n: 0, rate: 3 };
      this.redraw = true;
      return;
    }
    if (signs && s0?.kind === 'out' && this.sheathed) { drop(); this.redraw = true; return; } // (caught reaching for the hilt)
    const free = signs || this.state === 'normal' && !this.clinging && this.flipT <= 0 && this.flourish <= 0 && this.landT <= 0 && !this.sneaking && this.hazardT <= 0;
    if (s0?.kind === 'quick') {
      if (this.state !== 'attack') { drop(); this.sheathed = false; }
    } else if (armed && (this.sheathed || s0)) {
      drop();
      if (this.sheathed) {
        sfx.play('draw');
        if (this.state === 'attack' && this.t === 0 && this.atk) this.stow = { kind: 'quick', t: 0, n: Math.max(3, this.atk.startup - 2) };
        else this.sheathed = false;
      }
    } else if (s0 && !free) {
      if (s0.kind === 'in' && s0.t >= STOW.in.enter) this.sheathed = true;
      drop();
    } else if (!s0 && free && !signs && (input.buffered('sheathe', 8) || (this.redraw && this.sheathed))) {
      input.consume('sheathe');
      this.redraw = false;
      this.stow = { kind: this.sheathed ? 'out' : 'in', t: 0, n: 0 };
      sfx.play('cloth');
    }
    const s = this.stow;
    if (s) {
      if (signs && s.kind === 'in') s.rate = 3;
      const at = (mark: number) => s.t >= mark && s.t - (s.rate ?? 1) < mark; // (a hurried gesture passes its marks in strides)
      if (s.kind === 'in') {
        if (at(4)) sfx.play('swish', 0.3);
        if (at(STOW.in.enter)) sfx.play('slide');
        if (at(STOW.in.home)) { this.sheathed = true; sfx.play('sheathe'); }
      } else if (s.kind === 'out') {
        if (s.t === STOW.out.grip) this.sheathed = false;
        if (s.t === STOW.out.pull) sfx.play('draw');
      } else if (s.t === quickGrip(s.n)) this.sheathed = false;
      if (s.t >= stowLength(s)) { this.stow = null; this.under = null; }
    }
    this.free = approach(this.free, this.sheathed ? 1 : 0, 0.06);
  }

  /** What the airborne poses go by, smoothed, so a cut jump or a bumped ceiling never snaps him into a new shape. */
  private updateAir(w: World) {
    if (this.onGround || this.clinging) { this.airT = 99; this.airNear = 0; this.dive = 0; this.airPull = 0; this.leapt = false; this.airVx = this.vx; return; }
    const entering = this.poseKey !== `air:${this.airN}`; // a new leap starts from its own first shape; the springs do the blending
    if (this.vy < -60) this.leapt = true;
    let k = clamp((this.vy + 300) / 600, 0, 1);
    if (!this.leapt) k = Math.max(k, 0.74); // stepped off an edge: no leap to show, only the drop
    this.airK = entering ? k : lerp(this.airK, k, 0.3);
    const run = clamp((Math.abs(this.vx) - 40) / (T.runSpeed - 60), 0, 1);
    this.airRun = entering ? run : lerp(this.airRun, run, 0.12);
    this.airPull = lerp(this.airPull, clamp(((this.vx - this.airVx) * this.facing) / DT / T.airAccel, -1, 1), 0.16);
    this.airVx = this.vx;
    // the floor, looked for as far down as he will fall in the next eight frames
    let near = 0;
    if (this.vy > 60) {
      const far = (this.vy / 60) * 8;
      for (let d = 2; d < far; d += 4) {
        const y = this.y + this.h + d;
        if (w.map.solidAt(this.cx, y) || w.map.standableAt(this.cx, y)) { near = 1 - d / far; break; }
      }
    }
    // over somebody: he makes ready while he falls, so that the landing is the blow
    const on = this.vy > -60 && this.flipT <= 0 ? this.footholdBelow(w) : null, sure = on && Math.abs(on.dx) < on.q.r + 26;
    if (sure) this.diveAs = on.e.mount;
    if (sure && this.dive === 0) sfx.play('swish', 0.7);
    this.dive = approach(this.dive, sure ? 1 : 0, sure ? 0.17 : 0.2);
    if (this.dive > 0.5 && this.vy > 200 && w.frame % 3 === 0) w.fx.push(new Afterimage(this.joints, this.pose, this.cx, this.y + this.h, this.facing, '#e8b04a', 0.16, this.body.look));
    this.airNear = lerp(this.airNear, near, 0.4);
    if (this.airT < 99) this.airT++;
  }

  private animate(): 'hand' | 'slot' | 'belt' {
    const walking = !this.debugPose && this.state === 'normal' && this.flourish <= 0 && !this.clinging && this.onGround && this.landT <= 0 && !this.diving && !this.afloat;
    let target: Pose;
    let key: string;
    if (walking) {
      target = this.gait.update({ cx: this.cx, vx: this.vx, facing: this.facing, dt: DT, time: this.animClock / 60, ready: this.ready, sneaking: this.sneaking, crouching: this.stillT > 50, grace: this.body.look === 'ira' ? 1 : 0, free: this.free }, this.joints);
      key = this.gait.mode;
    } else {
      this.gait.release();
      target = bake(this.debugPose ?? computePose(this, false));
      key = this.debugPose ? 'dbg' : this.flourish > 0 && (this.state === 'parry' || this.state === 'normal') ? `flourish:${this.deflectN}`
        : this.state === 'parry' ? (this.blockStun > 0 ? `parry:block${this.guardHigh ? 'H' : ''}` : `parry:${this.guardHigh ? 'H' : ''}${this.parryN}`) : this.state === 'hurt' && this.recoiling ? 'recoil'
        : this.state === 'attack' ? `attack:${this.atk?.name}` : this.state !== 'normal' ? this.state
        : this.diving || (this.afloat && this.onGround) ? 'swim' : this.clinging ? 'cling' : !this.onGround ? `air:${this.airN}` : 'land';
    }
    const braced = !walking && !this.debugPose && this.onGround && (this.state === 'attack' || this.state === 'parry' || (this.state === 'normal' && this.flourish > 0) || (this.state === 'hurt' && this.recoiling));
    if (braced && this.state !== 'attack') {
      // guards sit at the height of the stance that follows, so nothing bobs on the way back (attacks: see driveHips)
      const k = this.state === 'hurt' ? 0 : 0.7 * (1 - this.flourish / DEFLECT_FRAMES);
      target = { ...target, lift: lerp(target.lift, READY_LIFT, clamp(k, 0, 1)) };
    }
    const was = this.under ?? this.pose, before = this.lastPose, turned = this.poseFacing !== this.bodyFacing;
    const fresh = key !== this.poseKey || turned || (this.state === 'attack' && this.t === 0); // (the same cut twice is two cuts)
    if (fresh) {
      this.poseKey = key;
      for (const k of NUM_KEYS) {
        let a = was[k] as number, v = a - (before[k] as number);
        // turning round: the same body seen from the other side, so whatever pointed forward now points back
        if (turned) {
          v = 0;
          if (k === 'lean' || k === 'chest' || k === 'head' || k === 'hipX' || k === 'armF' || k === 'armB' || k === 'twist' || k === 'pelv') a = -a;
          else if (k === 'edge') a = -a;
          else if (k === 'yaw' && (walking || key.startsWith('air'))) a = Math.max(a, 0.95);
        }
        const b = target[k] as number;
        // arms and blade take the short way round: from trailing behind, up over the shoulder
        this.off[k] = k === 'sword' || k === 'armF' || k === 'armB' || k === 'rot' ? lerpAngle(0, a - b, 1) : a - b;
        this.offV[k] = v;
        if (key.startsWith('flourish')) this.off[k] = this.offV[k] = 0; // a clash is instant: the hitstop must freeze on it
      }
    }
    if (fresh) this.carryBlade(was, target, key, walking, turned);
    if (this.sink > 0) {
      // the legs take the fall, the chest folds a little after them, the arms float up
      const s = Math.min(1, this.sink / 600);
      this.offV.lift = -2.2 * s; this.offV.lean = 0.035 * s; this.offV.chest = 0.025 * s; this.offV.head = 0.03 * s;
      this.offV.armB = (this.offV.armB ?? 0) * 0.3 - 0.1 * s; this.offV.armF = (this.offV.armF ?? 0) * 0.3 - 0.05 * s;
      this.sink = 0;
    }
    if (walking && this.gait.landed && !this.sneaking && Math.abs(this.vx) > 100) {
      // every footfall at a run jars him a little, and the blade a moment later
      this.offV.lift = (this.offV.lift ?? 0) - 0.22; this.offV.chest = (this.offV.chest ?? 0) + 0.006; this.offV.sword = (this.offV.sword ?? 0) + 0.014;
    }
    const [w, z] = SPRING[key.split(':')[0]] ?? (key.startsWith('attack') ? [0.75, 1] : [0.7, 1]);
    const out = { ...target };
    for (const k of NUM_KEYS) {
      let o = this.off[k] ?? 0, v = this.offV[k] ?? 0;
      v += -w * w * o - 2 * z * w * v;
      o += v;
      if ((Math.abs(o) < 1e-4 && Math.abs(v) < 1e-4) || !(Math.abs(o) < 50)) o = v = 0; // settled (or, never to be seen, gone wild)
      this.off[k] = o; this.offV[k] = v;
      (out[k] as number) = (target[k] as number) + o;
    }
    const ps = this.pass;
    if (ps) {
      const s = easeInOut(++ps.t / ps.n), tv = 1 - target.fore;
      const in_ = 1 - ps.dip * Math.sin(Math.PI * s); // drawn in past his body where it would meet the floor
      const x = lerp(ps.x, Math.cos(target.sword) * tv, s) * in_, y = lerp(ps.y, Math.sin(target.sword) * tv, s) * in_;
      out.sword = Math.atan2(y, x); out.fore = clamp(1 - Math.hypot(x, y), 0, 1);
      if (ps.t >= ps.n) this.pass = null;
    }
    if (walking) {
      out.roll = 1; out.ground = false;
      this.gait.resolve(out); // the hips moved: put the feet back where they stand
    }
    if (braced) this.stepThrough(out); else this.feet.release();
    this.lastPose = was;
    this.pose = out;
    this.under = null;
    if (!this.stow || this.debugPose) return this.sheathed && !this.debugPose ? 'belt' : 'hand';
    this.under = out;
    this.pose = { ...out };
    const sword = stowPose(this.pose, this.stow);
    this.stow.t += this.stow.rate ?? 1;
    return sword;
  }

  /**
   * Sword footwork. A cut: gather the back foot if it has been left behind, hold still for the wind-up, drive the
   * front foot in with the blade, then close the stance. A guard: stand, and square up one foot at a time.
   */
  private stepThrough(out: Pose) {
    const f = this.feet, dir = this.facing, g = this.body.look === 'ira' ? 1 : 0, a = this.atk;
    if (!f.live) f.adopt(this.joints, this.px + this.w / 2, this.poseFacing);
    const front = f.lead(dir), back = 1 - front, still = !f.stepping(0) && !f.stepping(1);
    const brake = 1500, coast = (Math.sign(this.vx) * this.vx * this.vx) / (2 * brake); // where he will come to rest
    const square = (k: number, off: number, slack: number, dur: number) => {
      if (Math.abs(f.at(k, this.cx + coast, dir) - off) <= slack) return false;
      f.step(k, this.cx + coast + off * dir, dur);
      return true;
    };
    if (this.state === 'attack' && a) {
      const d = DRIVE[a.name];
      if (this.t === 0) {
        this.droveIn = this.closed = false;
        if (f.at(back, this.cx, dir) < -13 && !f.stepping(back)) f.step(back, this.cx + (coast - 8.5 * dir), Math.max(4, a.startup - 3));
      }
      if (d && !this.droveIn && !this.canThrust && this.t >= a.startup - 1) {
        this.droveIn = true;
        // he lands on the spot his body will have reached by then, plus the length of the stance
        const n = a.lunge > 300 ? 8 : a.lunge > 200 ? 6 : 4, s = Math.min(n / 60, a.lunge / brake);
        const to = this.cx + (a.lunge * s - (brake * s * s) / 2 + d.front) * dir;
        if (Math.abs(to - this.cx - f.at(front, this.cx, dir) * dir) > 2) f.step(front, to, n);
      }
      if (this.t >= a.startup + a.active + a.recovery * 0.25 && still && !this.closed) {
        if (!square(back, -9.4 + g, 3, 8) && !square(front, 10 - g, 3, 7)) this.closed = true;
      }
    } else if (still && Math.abs(this.vx) < 30 && this.flourish <= 0 && this.blockStun <= 0) {
      if (!square(front, 10 - g, 4.5, 7)) square(back, -9.4 + g, 4.5, 7);
    }
    f.apply(out, this.cx, dir, this.vx * dir < -40);
  }

  /** The blade on its way between pointing ahead and pointing behind: where it set out from (length < 1 = foreshortened). */
  private pass: { x: number; y: number; t: number; n: number; dip: number } | null = null;

  /**
   * Bringing the blade from ahead to behind (or back) swings it level around his side, past the viewer. On
   * paper that is a straight line between the two directions with the blade drawn shorter in the middle, so
   * it never cuts through the floor and never jumps to the other side.
   */
  private carryBlade(was: Pose, target: Pose, key: string, walking: boolean, turned: boolean) {
    const round = turned || walking || key.startsWith('air:') || key === 'land' || key === 'dash' || key === 'cling' || key === 'grapple' || key === 'mikiri' || key === 'skill' || key.startsWith('parry') || key === 'deathblow'
      || key === 'attack:slash2' || key === 'attack:up' || key === 'attack:sweep' || key === 'attack:thrust' || key === 'dead';
    const len = 1 - was.fore, x = Math.cos(was.sword) * len * (turned ? -1 : 1), y = Math.sin(was.sword) * len;
    const d = Math.abs(lerpAngle(0, Math.atan2(y, x) - target.sword, 1));
    const tx = Math.cos(target.sword), ty = Math.sin(target.sword);
    const down = (y + ty) / Math.max(0.2, Math.hypot(x + tx, y + ty)); // 1 = halfway there it points straight at the floor
    const dips = this.onGround && down > 0.75 && d > 0.5;
    if (key.startsWith('flourish') || !round || (d < 1.2 && len > 0.9 && !dips)) { this.pass = null; return; }
    const quick = /^(attack|mikiri|dash|skill|parry)/.test(key);
    this.pass = { x, y, t: 0, n: key.startsWith('parry') ? 3 : quick ? 5 : 9, dip: dips ? 0.7 : 0 };
    this.off.sword = this.offV.sword = this.off.fore = this.offV.fore = 0;
  }

  private updateTrail() {
    for (const p of this.trail) p.life -= 0.2;
    this.trail = this.trail.filter((p) => p.life > 0);
    let swinging = false;
    if (this.state === 'attack' && this.atk) {
      const a = this.atk;
      swinging = a.name !== 'thrust' && this.coil === 0 && this.t >= a.startup - 2 && this.t <= a.startup + a.active + 1; // (a thrust draws its own streak)
    } else if (this.state === 'deathblow' && this.kill) swinging = this.kill.def.trail.some(([a, b]) => this.t >= a && this.t <= b);
    else if (this.state === 'skill' && this.skill?.usesSword) swinging = !this.skill.trail || (this.t >= this.skill.trail[0] && this.t <= this.skill.trail[1]);
    else if (this.state === 'kick') swinging = this.mounting?.style === 'cut' && this.t >= 3 && this.t <= 8;
    else if (this.flourish > DEFLECT_FRAMES - 3) swinging = true;
    if (swinging) {
      // 4 sub-samples per frame so fast swings draw a smooth crescent, not a polygon
      const SUB = 4;
      for (let k = 1; k <= SUB; k++) {
        const tt = this.t - 1 + k / SUB;
        const ps = this.state === 'normal' ? computePose(this, true) : computePose(this, true, tt), rp = solve(ps);
        if (ps.fore > 0.2) continue; // still swinging past the viewer: no edge to leave a mark
        const tip = this.toWorld(rp.swordTip);
        const base = this.toWorld({ x: lerp(rp.swordBase.x, rp.swordTip.x, 0.4), y: lerp(rp.swordBase.y, rp.swordTip.y, 0.4) });
        // sub-samples also follow the body between frames, or a lunge leaves a staircase in the arc
        const back = 1 - k / SUB, mx = (this.px - this.x) * back, my = (this.py - this.y) * back;
        tip.x += mx; tip.y += my; base.x += mx; base.y += my;
        if (this.onGround) { tip.y = Math.min(tip.y, this.y + this.h - 0.5); base.y = Math.min(base.y, this.y + this.h - 0.5); }
        this.trail.push({ tip, base, life: 1 - (SUB - k) * 0.05 });
      }
    }
  }

  // ───────────────────────────────────────────── shared helpers
  applyGravity(mult = 1) {
    if (this.diving) { this.vy = approach(this.vy, 0, 420 * DT); return; } // (nothing falls in water)
    let g = T.gravity * mult * (this.vy > 0 ? T.fallGravityMult : 1);
    if (Math.abs(this.vy) < T.apexThreshold && input.held('jump') && this.state === 'normal') g *= T.apexGravityMult;
    const maxF = input.held('down') ? T.fastFall : T.maxFall;
    this.vy = Math.min(this.vy + g * DT, maxF);
  }

  airControl(accel = T.airAccel) {
    const mx = input.moveX();
    this.vx = approach(this.vx, mx * T.runSpeed, (mx ? accel : T.airDecel) * DT);
  }

  physics(w: World) {
    const vyBefore = this.vy;
    if (moveX(w.map, this, this.vx * DT)) {
      // dash corner pop-up: clip a ledge lip → hop onto it
      let popped = false;
      if (this.state === 'dash' || Math.abs(this.vx) > T.runSpeed) {
        const d = Math.sign(this.vx);
        for (let k = 1; k <= 10; k++) {
          if (!rectSolid(w.map, this.x + d * 2, this.y - k, this.w, this.h)) { this.y -= k; this.x += d * 2; popped = true; break; }
        }
      }
      if (!popped) this.vx = 0;
    }
    const wasGround = this.onGround, feet0 = this.y + this.h;
    const res = moveY(w.map, this, this.vy * DT, this.dropT > 0);
    if (res === MOVE_CEIL) {
      // corner correction: bonking a corner nudges Sen around it
      let fixed = false;
      for (let o = 1; o <= T.cornerCorrectPx && !fixed; o++) {
        for (const d of [1, -1]) {
          if (!rectSolid(w.map, this.x + o * d, this.y - 3, this.w, this.h)) { this.x += o * d; fixed = true; break; }
        }
      }
      if (!fixed) this.vy = 0;
    } else if (res === MOVE_LAND) {
      this.vy = 0;
    }
    const borne = this.vy >= 0 && !!w.works?.bear(this, feet0); // (a boat, the sea)
    this.afloat = borne && !!w.works?.afloat;
    this.onGround = this.vy >= 0 && (borne || (this.dropT > 0 ? rectSolid(w.map, this.x, this.y + this.h, this.w, 1) : onGround(w.map, this)));
    if (!this.onGround) this.airTop = Math.min(this.airTop, this.y);
    if (this.onGround) {
      if (!wasGround) this.land(w, vyBefore);
      this.airTop = this.y;
      this.coyote = T.coyoteFrames;
      this.dashAvail = true;
      this.airJumps = T.airJumps;
      this.clingT = 0;
      this.risingUsed = false;
      this.clinging = false;
    } else if (this.coyote > 0) this.coyote--;
  }

  private land(w: World, impact: number) {
    const k = clamp(impact / 600, 0.25, 1);
    this.squash(1 + 0.2 * k, 1 - 0.18 * k);
    this.sink = Math.max(impact, 120);
    if (w.works?.splash(this, impact)) return;
    if (this.state === 'normal' && this.y - this.airTop > T.hardLandDrop) {
      this.landT = Math.max(this.landT, T.hardLandFrames + 3);
      this.landLag = T.hardLandFrames;
      this.vx *= 0.4;
      w.camera.addTrauma(0.08);
    }
    // the painted puff (bigger the harder he lands), or grains of dust until the pictures load
    if (!paintedDust(w.fx, this.cx, this.y + this.h, 18 + 20 * k)) w.particles.dust(this.cx, this.y + this.h, Math.round(3 + 6 * k));
    sfx.play('land', k);
  }

  /** A hint of stretch on the drawing. Kept small: he is a man in cloth, not rubber. */
  squash(sx: number, sy: number) { this.sx = 1 + (sx - 1) * 0.28; this.sy = 1 + (sy - 1) * 0.28; }

  private jump(w: World) {
    this.vy = -T.jumpVel;
    this.coyote = 0;
    this.onGround = false;
    this.jumpCut = true;
    this.airT = 0; this.airN++;
    this.landT = 0;
    this.squash(0.72, 1.3);
    if (this.afloat) w.works?.splash(this, 260); else if (!paintedDust(w.fx, this.cx, this.y + this.h, 20)) w.particles.dust(this.cx, this.y + this.h, 5);
    this.afloat = false;
    sfx.play('jump');
    sfx.play('cloth');
  }

  /**
   * The second jump: a step on nothing. He turns over once, forward, and the stick decides where the leap
   * goes from here, so it can carry on, stop short, or double back over a foe's head.
   */
  private airJump(w: World) {
    const mx = input.moveX();
    this.airJumps--;
    this.vy = -T.airJumpVel;
    if (mx !== 0) { this.vx = mx * Math.max(T.runSpeed, this.vx * mx); this.facing = mx; } else this.vx *= 0.55;
    this.jumpCut = true;
    this.airTop = this.y;
    this.airT = 99; this.airN++;
    this.flipT = this.flipLen = T.airJumpFrames; this.flipDir = 1;
    this.squash(0.8, 1.22);
    const fx0 = this.cx, fy = this.y + this.h;
    w.fx.push(new CustomFx(0.26, (ctx, k) => { // a ripple of chakra under the foot
      const e = 1 - (1 - k) * (1 - k);
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.strokeStyle = CHAKRA; ctx.lineWidth = 2.2 * (1 - k) + 0.3;
      ctx.beginPath(); ctx.ellipse(fx0, fy, 5 + 19 * e, 1.6 + 4.2 * e, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }));
    w.particles.embers(this.cx, fy, 6, CHAKRA, 40);
    sfx.play('jump', 0.8);
    sfx.play('swish', 0.5);
    sfx.play('cloth');
  }

  private wallJump(w: World, side: number, climb: boolean) {
    this.vx = -side * (climb ? T.wallClimbVx : T.wallJumpVx);
    this.vy = -T.wallJumpVy;
    this.wallLock = climb ? T.wallClimbLockFrames : T.wallJumpLockFrames;
    this.wallLockDir = side;
    this.flipT = climb ? 0 : 24; this.flipLen = 24; this.flipDir = 1;
    this.airJumps = T.airJumps;
    this.airT = 99; this.airN++;
    this.facing = climb ? side : -side; // (going up it hand over hand, he stays turned to it)
    this.clinging = false;
    this.clingT = 0;
    // a wall-kick is always full strength: people tap jump mid-climb, and a cut kick feels limp
    this.jumpCut = false;
    this.squash(0.78, 1.25);
    w.particles.dust(side > 0 ? this.x + this.w : this.x, this.y + this.h * 0.6, 5, -side);
    sfx.play('jump');
    sfx.play('cloth');
  }

  /** Buffered actions shared by normal state and cancel windows. */
  private tryActions(w: World, allowAttack = true): boolean {
    if (input.buffered('parry', T.parryBufferFrames)) {
      input.consume('parry');
      this.startParry(w);
      return true;
    }
    if (input.buffered('dash', 6) && this.dashCD <= 0 && (this.onGround || this.dashAvail)) {
      input.consume('dash');
      this.startDash(w);
      return true;
    }
    // (a press during the short post-fling cooldown stays buffered and fires when it ends)
    if (input.buffered('hook', 10) && this.hookCD <= 0) {
      input.consume('hook');
      if (this.hookTarget) { this.startHook(w, this.hookTarget); return true; }
      this.fizzle(w, 'Nothing to hook', false);
    }
    if (allowAttack && input.buffered('attack', T.attackBufferFrames)) {
      input.consume('attack');
      this.startAttack(w);
      return true;
    }
    // the four spell slots …
    for (let i = 0; i < SLOTS.length; i++) {
      if (!input.buffered(SLOTS[i], 6)) continue;
      input.consume(SLOTS[i]);
      return this.trySkill(w, inSlot(i));
    }
    // … the four tools …
    for (let i = 0; i < TOOLS.length; i++) {
      if (!input.buffered(TOOLS[i], 6)) continue;
      input.consume(TOOLS[i]);
      const def = toolAt(i);
      return !!def && this.trySkill(w, def);
    }
    // … the two sword skills …
    for (const [act, slot] of [['ripple', 'down'], ['fang', 'up']] as const) {
      if (input.buffered(act, 6)) {
        input.consume(act);
        const def = skillFor(slot);
        if (def) return this.trySkill(w, def);
      }
    }
    // … or skill key + direction
    if (input.buffered('skill', 6)) {
      input.consume('skill');
      const def = input.held('down') ? skillFor('down') : input.held('up') ? skillFor('up') : inSlot(0);
      if (def) return this.trySkill(w, def);
    }
    if (input.buffered('heal', 8) && this.onGround) {
      input.consume('heal');
      const def = flask();
      if (this.hp >= T.maxHp && !this.ail.active && !this.ail.fill) this.fizzle(w, 'Health full', false);
      else if (def) return this.trySkill(w, def);
    }
    const friend = input.buffered('up', 4) && this.onGround && this.state === 'normal' ? w.npcs.find((n) => n.near(this)) : undefined;
    if (friend) {
      input.consume('up');
      if (w.lesson ? !w.canStop : w.hunted) { if (!w.lesson) this.fizzle(w, 'Not while they are after you', false); return false; }
      w.startTalk(friend);
      return false;
    }
    if (input.buffered('up', 4) && this.onGround && w.shrines.some((s) => s.near(this))) {
      input.consume('up');
      if (!w.hunted) { this.startSkill(w, REST, true); return true; }
      this.fizzle(w, 'Not while they are after you', false);
    }
    // still holding guard (after a hit, a dash, an attack): raise it again, but with no deflect window
    if (input.held('parry') && this.state !== 'parry') {
      this.setState('parry');
      this.t = T.blockFrames;
      this.parryPerfect = -1;
      this.blockStun = 0;
      this.parryCaught = false;
      this.guardHeld = true;
      if (this.onGround) this.vx *= 0.3;
      return true;
    }
    return false;
  }

  // ───────────────────────────────────────────── grappling hook
  private startHook(w: World, a: Anchor) {
    this.setState('grapple');
    this.hook = { a, zip: false, stuck: 0 };
    this.clinging = false;
    this.facing = Math.sign(a.x - this.cx) || this.facing;
    sfx.play('hookThrow');
    sfx.play('cloth');
  }

  /** The ring's hang point: Sen arrives with the ring just above the hand. */
  private hangPoint(a: Anchor): Vec { return { x: a.x - this.facing * 3, y: a.y + 24 }; }

  private stGrapple(w: World) {
    const h = this.hook!;
    if (!h.zip) {
      // the claw is in flight: Sen checks momentum, hangs in the air a moment
      this.vx *= 0.8;
      if (!this.onGround) { this.vy = Math.min(this.vy, 90); this.applyGravity(0.3); }
      this.physics(w);
      if (this.t >= T.hookThrowFrames) {
        h.zip = true;
        this.onGround = false;
        sfx.play('hookCatch');
        sfx.play('hookZip');
        w.particles.sparks(h.a.x, h.a.y, 7, GOLD, Math.PI / 2, 2.4, 200);
        w.camera.kick(0.02);
        input.rumble(40, 0.2, 0.3);
      }
      return;
    }
    const zt = this.t - T.hookThrowFrames;
    const tgt = this.hangPoint(h.a);
    const dx = tgt.x - this.cx, dy = tgt.y - this.cy, d = Math.hypot(dx, dy);
    // jump lets go early, keeping the zip's momentum
    if (zt > 3 && input.buffered('jump', 4)) {
      input.consume('jump');
      this.releaseHook(w, Math.min(this.vy * 0.4, -T.jumpVel * 0.85));
      return;
    }
    if (d < 14 || zt > 55 || h.stuck >= 3) { this.releaseHook(w, -T.hookFlingVy); return; }
    // reel in: accelerate along the rope, never overshoot the ring
    const sp = Math.min(T.hookZipSpeed, 380 + zt * 150, d / DT);
    this.vx = (dx / d) * sp;
    this.vy = (dy / d) * sp;
    const bx = this.x, by = this.y;
    this.physics(w);
    this.onGround = false;
    h.stuck = Math.hypot(this.x - bx, this.y - by) < 0.6 ? h.stuck + 1 : 0;
    if (zt % 3 === 0) w.fx.push(new Afterimage(this.joints, this.pose, this.cx, this.y + this.h, this.facing, '#3b302a', 0.16, this.body.look));
  }

  private releaseHook(w: World, vy: number) {
    const dir = Math.sign(this.vx) || this.facing;
    this.vy = vy;
    this.vx = dir * Math.max(Math.abs(this.vx) * 0.5, T.hookFlingVx);
    this.lastRing = this.hook?.a ?? null;
    this.hook = null;
    this.hookCD = 5;
    this.dashAvail = true;
    this.airJumps = T.airJumps;
    this.risingUsed = false;
    this.jumpCut = false;
    this.airTop = this.y;
    this.squash(0.8, 1.22);
    this.setState('normal');
    sfx.play('cloth');
    sfx.play('jump', 0.7);
    w.particles.dust(this.cx, this.cy, 3, 0, 'rgba(60,50,45,0.35)');
  }

  private fizzle(w: World, msg: string, chakra = true) {
    if (chakra) this.chakraFail = 24;
    sfx.play('fizzle');
    w.particles.dust(this.cx, this.cy, 4, 0, 'rgba(60,50,45,0.5)');
    w.fx.push(new TextPop(this.cx, this.y - 6, msg, CREAM, 8, 0.7));
  }

  private trySkill(w: World, def: SkillDef): boolean {
    if (def.stock !== undefined && this.left(def) <= 0) { this.lack = { id: def.id, t: 30 }; this.fizzle(w, 'None left', false); return false; }
    if (this.chakra < def.cost) { this.fizzle(w, 'Not enough Chakra'); return false; }
    if (!this.onGround && !def.allowAir) { this.fizzle(w, 'Needs footing', false); return false; }
    if (def.canUse && !def.canUse(this, w)) { this.fizzle(w, 'Not yet'); return false; }
    this.startSkill(w, def, false);
    return true;
  }

  startSkill(w: World, def: SkillDef, free: boolean) {
    this.setState('skill');
    this.skill = def;
    this.skillData = {};
    this.clinging = false;
    if (!free) this.chakra = Math.max(0, this.chakra - def.cost);
    def.start(this, w);
  }

  // ───────────────────────────────────────────── swimming
  /** Down, where the water is deep enough, and he goes under. Up through the surface, and he floats again. */
  private updateSwim(w: World) {
    const s = this.sea, feet = this.y + this.h;
    if (this.kickCD > 0) this.kickCD--;
    if (!s || this.state === 'dead' || this.hazardT > 0) { this.diving = this.afloat = false; this.diveT = 0; return; }
    const deep = feet - (s.y + FLOAT);
    if (!this.diving) {
      // (held a moment, so that a tap of down at the edge of a pool does nothing; under already, at once)
      this.diveT = this.wet && input.held('down') && this.state === 'normal' ? this.diveT + 1 : 0;
      if (this.diveT > (deep > 8 ? 1 : 5) && !rectSolid(w.map, this.x, this.y + 8, this.w, this.h) && deep > -10) {
        this.diving = true; this.sneaking = false; this.clinging = false; this.onGround = false; this.vy = Math.max(this.vy, 120); this.flipT = 0; this.swimA = 0.6; w.works?.splash(this, 210);
      }
      return;
    }
    if (deep > 4) return;
    // his head is out: on a strong stroke he leaves the water altogether
    if (this.vy < -190) { this.diving = false; this.vy = -T.breach; this.jumpCut = false; this.airJumps = T.airJumps; this.dashAvail = true; this.airT = 0; this.airN++; this.airTop = this.y; w.works?.splash(this, 420); }
    else if (this.vy <= 0) { this.diving = false; this.vy = 0; this.y = s.y + FLOAT - this.h; }
  }

  private stSwim(w: World) {
    const mx = input.moveX(), my = (input.held('down') ? 1 : 0) - (input.held('up') ? 1 : 0), n = mx && my ? Math.SQRT1_2 : 1;
    const go = (v: number, d: number, rest: number) => approach(v, d ? d * n * T.swimSpeed : rest, (Math.abs(v) > T.swimSpeed ? 260 : d ? T.swimAccel : T.swimRest) * DT);
    this.vx = go(this.vx, mx, 0); this.vy = go(this.vy, my, -9); // (left alone he hangs there, and rises a little)
    if (mx) this.facing = mx;
    if (this.dashCD <= 0) this.dashAvail = true;
    this.airTop = this.y; this.airJumps = T.airJumps; this.clinging = false;
    if (input.buffered('jump', T.jumpBufferFrames) && this.kickCD <= 0) {
      input.consume('jump'); this.kickCD = T.swimKickCD; this.stroke = 0;
      const dx = mx, dy = my || (mx ? 0 : -1), l = Math.hypot(dx, dy); this.vx = (dx / l) * T.swimKick + this.vx * 0.2; this.vy = (dy / l) * T.swimKick + this.vy * 0.2;
      sfx.play('surge', 0.45); for (let i = 0; i < 8; i++) this.bubble(w, 9);
    }
    this.physics(w);
    this.tryActions(w);
  }
  private bubble(w: World, r = 5) { w.particles.spawn({ type: 'drop', x: this.cx + (Math.random() - 0.5) * r * 2, y: this.cy + (Math.random() - 0.5) * r * 2, vx: -this.vx * 0.12 + (Math.random() - 0.5) * 24, vy: -26 - Math.random() * 40, life: 0.5 + Math.random() * 0.4, size: 0.8 + Math.random() * 1.1, color: this.sea?.dark ? '#8ff0e2' : '#e2fff8', grav: -40 }); }
  /** The body follows where he is going; the arms and legs follow the stroke. */
  private animateSwim(w: World) {
    if (!this.diving && !this.afloat) { this.swimK = approach(this.swimK, 0, 0.1); return; }
    const top = this.afloat && !this.diving, v = top ? Math.abs(this.vx) : Math.hypot(this.vx, this.vy), k = clamp((v - 30) / 90, 0, 1);
    this.swimK = lerp(this.swimK, k, 0.14); const was = this.stroke; this.stroke += 0.016 + 0.034 * k;
    if (top) { // along the surface: his chest and one shoulder out of it, water thrown up by the hand going in and the feet behind
      this.swimA = lerp(this.swimA, 1.32 * k, 0.12); if (k < 0.3) return; const y = this.sea ? this.sea.y : this.cy;
      if (Math.floor(this.stroke) !== Math.floor(was)) { sfx.play('surge', 0.28); for (let i = 0; i < 5; i++) w.particles.spawn({ type: 'drop', x: this.cx + this.facing * (20 + Math.random() * 6), y, vx: this.facing * (20 + Math.random() * 60), vy: -50 - Math.random() * 70, life: 0.4, size: 1.3, color: '#eafff8', grav: 420 }); }
      if (w.frame % 5 === 0) w.particles.spawn({ type: 'drop', x: this.cx - this.facing * (18 + Math.random() * 8), y, vx: -this.vx * 0.2 + (Math.random() - 0.5) * 30, vy: -45 - Math.random() * 60, life: 0.35, size: 1.3, color: '#eafff8', grav: 420 });
      return;
    }
    const to = k > 0.05 ? Math.atan2(Math.max(20, Math.abs(this.vx)), -this.vy) : 0.12; // from straight up (0) by way of level to straight down
    this.swimA = lerp(this.swimA, to * Math.min(1, k * 1.6 + 0.1), 0.13);
    if (k > 0.4 && Math.floor(this.stroke) !== Math.floor(was)) sfx.play('cloth', 0.35);
    if (w.frame % (k > 0.3 ? 9 : 26) === 0) this.bubble(w);
  }

  // ───────────────────────────────────────────── states
  private stNormal(w: World) {
    if (this.diving) { this.stSwim(w); return; }
    const mx0 = input.moveX();
    let mx = mx0;
    if (this.wallLock > 0 && mx === this.wallLockDir) mx = 0;

    const target = mx * (this.afloat ? T.floatSpeed : this.sneaking ? T.sneakSpeed : T.runSpeed) * (this.landLag > 0 ? 0.35 : 1);
    let accel: number;
    if (this.afloat) { accel = mx ? T.swimAccel : T.swimRest; this.sneaking = false; }
    else if (this.onGround) accel = mx === 0 ? T.groundDecel : this.vx * mx < 0 ? T.groundTurn : T.groundAccel;
    else accel = mx !== 0 ? T.airAccel : T.airDecel;
    if (this.wallLock > 0 && mx === 0) accel = 0; // keep the kick-off momentum
    if (Math.abs(this.vx) > T.runSpeed && Math.sign(this.vx) === mx) accel = T.airDecel * 0.5;
    this.vx = approach(this.vx, target, accel * DT);
    if (mx !== 0 && this.wallLock <= 0) this.facing = mx;
    if (this.flourish > 0 && Math.abs(this.vx) > 90) this.flourish = 0; // walking out of it

    // wall cling: hand and foot grip the stone
    const wall = this.onGround ? 0 : wallSide(w.map, this, 2);
    const wantsCling = wall !== 0 && mx0 === wall && this.vy >= -30;
    if (wantsCling) {
      const face = wall > 0 ? this.x + this.w : this.x;
      if (!this.clinging) {
        this.clinging = true;
        this.gripT = 0;
        this.vx = 0;
        sfx.play('wallGrab');
        w.particles.dust(face, this.y + this.h - 6, 4, -wall); // knocked off the wall by the feet and by the hand
        w.particles.dust(face, this.y, 2, -wall);
      }
      this.facing = -wall;
      this.clingT++; this.gripT++;
      this.airTop = this.y; // a wall slide is not a fall
      if (input.held('down')) this.vy = approach(this.vy, T.wallSlideFastSpeed, 2400 * DT);
      else if (this.clingT < T.wallClingFrames) this.vy = approach(this.vy, 0, 3200 * DT);
      else this.vy = approach(this.vy, T.wallSlideSpeed, 900 * DT);
      if (this.vy > 60 && w.frame % 4 === 0) w.particles.dust(face, w.frame % 8 === 0 ? this.y : this.y + this.h, 1, -wall); // skidding, hand and heel
      if (this.vy > 60 && w.frame % 7 === 0) sfx.play('scrape', Math.min(1, this.vy / T.wallSlideSpeed));
    } else {
      this.clinging = false;
      this.applyGravity();
    }

    // jumps (buffered + coyote + wall)
    if (input.buffered('jump', T.jumpBufferFrames)) {
      if (this.onGround && input.held('down') && onOneWay(w.map, this)) {
        input.consume('jump');
        this.dropT = 12;
        this.onGround = false;
      } else if (this.onGround || this.coyote > 0) {
        input.consume('jump');
        this.jump(w);
      } else {
        const ws = wallSide(w.map, this, 7);
        if (ws !== 0) {
          input.consume('jump');
          this.wallJump(w, ws, mx0 === ws);
        } else if (this.airJumps > 0 && !(this.vy > 0 && [4, 9, 14].some((d) => w.map.solidAt(this.cx, this.y + this.h + d)))) {
          // (a press just before landing waits for the ground: the second jump is not thrown away)
          input.consume('jump');
          this.airJump(w);
        }
      }
    }
    if (this.jumpCut && !input.held('jump') && this.vy < 0) {
      this.vy *= T.jumpCutMult;
      this.jumpCut = false;
    }
    if (this.vy >= 0) this.jumpCut = false;

    this.physics(w);
    this.tryActions(w);
  }

  private startDash(w: World) {
    this.setState('dash');
    const mx = input.moveX();
    const thrust = mx === 0 && !this.clinging ? this.mikiriTarget(w) : null;
    this.dashDir = this.clinging ? this.facing : mx !== 0 ? mx : thrust ? Math.sign(thrust.cx - this.cx) || this.facing : this.facing;
    this.facing = this.dashDir;
    this.vy = 0;
    this.clinging = false;
    this.dodgeT = T.dashIFrames;
    if (!this.onGround) this.dashAvail = false;
    this.squash(1.35, 0.78);
    w.particles.dust(this.cx, this.y + this.h - 4, 6, -this.dashDir);
    sfx.play('dash');
  }

  private stDash(w: World) {
    this.vx = this.dashDir * T.dashSpeed * lerp(1.22, 0.78, Math.min(1, this.t / (T.dashFrames - 1))); // bursts out, eases into the run; same distance
    this.vy = 0;
    if (this.t % 2 === 0) {
      w.fx.push(new Afterimage(this.joints, this.pose, this.cx, this.y + this.h, this.facing, '#2a2528', 0.22, this.body.look));
    }
    this.physics(w);
    if (this.checkMikiri(w)) return;
    if (input.buffered('jump', T.jumpBufferFrames) && (this.onGround || this.coyote > 0)) {
      input.consume('jump');
      this.setState('normal');
      this.jump(w);
      this.vx = this.dashDir * T.runSpeed * 1.3; // dash-jump keeps momentum
      this.dashCD = T.dashCooldownFrames;
      return;
    }
    if (this.t >= 4 && !this.onGround && this.airJumps > 0 && input.buffered('jump', T.jumpBufferFrames)) {
      input.consume('jump');
      this.setState('normal');
      this.airJump(w);
      this.dashCD = T.dashCooldownFrames;
      return;
    }
    if (this.t >= 5 && (input.buffered('attack', T.attackBufferFrames) || input.buffered('parry', 3) || anySkillBuffered(4))) {
      this.setState('normal');
      this.vx = this.dashDir * T.runSpeed;
      this.dashCD = T.dashCooldownFrames;
      this.tryActions(w);
      return;
    }
    if (this.t >= T.dashFrames - 1 || Math.abs(this.vx) < 1) {
      this.setState('normal');
      this.vx = this.dashDir * T.runSpeed;
      this.dashCD = T.dashCooldownFrames;
    }
  }

  private startAttack(w: World) {
    const db = this.findDeathblow(w);
    if (db) { this.startDeathblow(w, db); return; }
    const sk = this.findSilentKill(w);
    if (sk) { this.startDeathblow(w, sk, true); return; }
    const up = input.held('up'), down = input.held('down');
    let def: AttackDef;
    if (!this.onGround && (down || (!up && this.pogoTargetBelow(w)))) def = ATTACKS.pogo;
    else if (up) def = ATTACKS.up;
    else if (down && this.onGround) { def = ATTACKS.sweep; this.combo = 0; this.comboT = 0; }
    else if (!this.onGround) def = ATTACKS.air;
    else {
      if (this.comboT <= 0) this.combo = 0;
      def = [ATTACKS.slash1, ATTACKS.slash2, ATTACKS.slash3][this.combo];
      this.combo = (this.combo + 1) % 3;
      this.comboT = def.startup + def.active + def.recovery + T.comboResetFrames;
    }
    const mx = input.moveX();
    if (mx !== 0 && !this.clinging) this.facing = mx;
    if (this.clinging) this.clinging = false;
    this.canThrust = def.ground && def.name !== 'up' && def.name !== 'sweep';
    this.coil = 0;
    this.flourish = 0;
    this.atk = def;
    this.atkSet = new Set();
    this.pogoDone = false;
    this.setState('attack');
    if (this.onGround) this.vx *= 0.5; // plant for the wind-up
  }

  private stAttack(w: World) {
    const a = this.atk!;
    const t = this.t;
    // let go once, and it is a cut: a press made during the swing asks for the next cut, not for a thrust
    if (this.canThrust && a.name !== 'thrust' && !input.held('attack')) this.canThrust = false;
    // still holding the button as the cut is about to fall: wait, and then it is a thrust instead
    if (this.canThrust && this.onGround && t === a.startup - (a.name === 'thrust' ? 1 : 2)) {
      const held = input.held('attack');
      if (a.name === 'thrust') {
        if (this.coil === 0) this.thrustReady(w);
        if (held && this.coil < T.thrustKeepFrames) this.coil++;
        else this.canThrust = false;
      } else if (!held) { this.canThrust = false; this.coil = 0; }
      else if (t + ++this.coil >= T.thrustHoldFrames) {
        this.atk = ATTACKS.thrust;
        this.coil = 0; this.combo = 0; this.comboT = 0;
        this.t = -1; // (finishFrame counts it up to 0)
        this.vx = approach(this.vx, 0, 1500 * DT);
        this.applyGravity();
        this.physics(w);
        sfx.play('cloth', 0.8);
        return;
      }
      if (this.canThrust) {
        this.vx = approach(this.vx, 0, 1500 * DT);
        this.applyGravity();
        this.physics(w);
        if (a.name === 'thrust' && this.tryActions(w, false)) return;
        this.t--;
        return;
      }
    }
    if (this.onGround) {
      this.vx = approach(this.vx, 0, 1500 * DT);
      this.applyGravity();
    } else {
      this.airControl(T.airAccel * 0.45);
      this.applyGravity();
    }
    this.physics(w);

    const activeStart = a.startup, activeEnd = a.startup + a.active;
    // the lunge is a step *into* the strike, so the wind-up plants and the swing carries weight
    if (t === activeStart && this.onGround && a.lunge) this.vx = this.facing * a.lunge;
    if (t === activeStart) {
      sfx.play(a.heavy ? 'swishHeavy' : 'swish');
      if (a.name === 'thrust') this.thrustStreak(w);
      if (a.name === 'sweep') { for (const k of [14, 30, 46]) w.particles.dust(this.cx + this.facing * k, this.y + this.h, 3, this.facing); }
      if (a.heavy) { w.camera.addTrauma(0.08); this.squash(1.15, 0.9); }
    }
    if (t >= activeStart && t < activeEnd) {
      const fx = this.cx, fy = this.y + this.h;
      const b = a.box;
      const hx = this.facing > 0 ? fx + b.ox : fx - b.ox - b.w;
      w.addHitbox(hitbox({
        x: hx, y: fy + b.oy, w: b.w, h: b.h, team: 'player', owner: this, hitSet: this.atkSet,
        damage: a.damage, kbx: this.facing * a.kbx, kby: a.kby, hitstop: a.hitstop, shake: a.shake, kind: a.kind, srcX: fx,
      }));
      if (a.kind === 'pogo' && !this.pogoDone && touchingSpike(w.map, { x: hx, y: fy + b.oy, w: b.w, h: b.h }, true)) {
        this.pogo(w);
        w.particles.sparks(this.cx, fy + 20, 10, GOLD, -Math.PI / 2, 1.6, 300);
      }
    }
    if (t >= activeEnd) {
      if (input.buffered('attack', T.attackBufferFrames)) {
        input.consume('attack');
        this.startAttack(w);
        return;
      }
      if (input.buffered('jump', T.jumpBufferFrames) && (this.onGround || this.coyote > 0 || this.airJumps > 0 || wallSide(w.map, this, 7) !== 0)) {
        this.setState('normal');
        return;
      }
      if (this.tryActions(w, false)) return;
      // the blow is spent: walking off ends the follow-through early
      if (this.onGround && input.moveX() !== 0 && t >= activeEnd + a.recovery * (a.heavy ? 0.6 : 0.4)) { this.setState('normal'); return; }
    }
    if (t >= activeEnd + a.recovery || (!a.ground && this.onGround && t >= activeEnd)) this.setState('normal');
  }

  /** Fully drawn: a glint runs to the point. */
  private thrustReady(w: World) {
    const tip = this.toWorld(this.joints.swordTip);
    w.fx.push(new HitSpark(tip.x, tip.y, 13, 0.16, CREAM));
    sfx.play('windup', 0.5);
  }

  /** The line a thrust leaves in the air: a long needle, there and gone. */
  private thrustStreak(w: World) {
    const y = this.y + this.h - 25, d = this.facing;
    if (fxReady()) { // the painted streak, shooting out past the point and thinning
      const x0 = this.cx;
      w.fx.push(new CustomFx(0.22, (ctx, k) => {
        const e = 1 - (1 - k) * (1 - k);
        ctx.globalAlpha = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
        drawThrust(ctx, { x: x0 + d * (2 + 46 * e), y: y + 4 }, { x: x0 + d * (78 + 30 * e), y: y + 4 }, 15 * (1 - 0.45 * k));
        ctx.globalAlpha = 1;
      }));
      if (!paintedDust(w.fx, this.cx - d * 10, this.y + this.h, 26, -d)) w.particles.dust(this.cx - d * 8, this.y + this.h, 4, -d);
      return;
    }
    w.fx.push(new CustomFx(0.2, (ctx, k) => {
      const x = this.cx + d * 8, L = 82 + 26 * k, h = 3.4 * (1 - k) * (1 - k);
      ctx.globalAlpha = 1 - k;
      for (const [c, s] of [[INK, 1.7], [CREAM, 1]] as const) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(x + d * 40 * k, y);
        ctx.quadraticCurveTo(x + d * L * 0.7, y - h * s, x + d * L, y);
        ctx.quadraticCurveTo(x + d * L * 0.7, y + h * s, x + d * 40 * k, y);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }));
    w.particles.dust(this.cx - d * 8, this.y + this.h, 4, -d);
  }

  /** A lantern or spikes just below the feet: the obvious thing to do is strike down, so do that. */
  pogoTargetBelow(w: World): boolean {
    const fy = this.y + this.h;
    for (const e of w.enemies) {
      if (!e.pogoTarget || e.dead) continue;
      if (Math.abs(e.cx - this.cx) < T.pogoAssistX + e.w / 2 && e.y > fy - 14 && e.y < fy + T.pogoAssistY) return true;
    }
    return this.vy > -120 && touchingSpike(w.map, { x: this.x - 8, y: fy, w: this.w + 16, h: T.pogoAssistY * 0.75 }, true);
  }

  /** Bounce up. With `apexY`, rise to exactly that height (lanterns), else the standard pogo. */
  pogo(w: World, apexY?: number) {
    if (this.pogoDone) return;
    this.pogoDone = true;
    this.vy = apexY === undefined ? -T.pogoVel
      : -Math.min(720, Math.max(380, Math.sqrt(2 * T.gravity * Math.max(0, this.y + this.h - apexY))));
    this.dashAvail = true;
    this.airJumps = T.airJumps;
    this.risingUsed = false;
    this.jumpCut = false;
    this.squash(0.8, 1.2);
    sfx.play('pogo');
    w.fx.push(new Ring(this.cx, this.y + this.h + 12, 4, 22, 0.2, CREAM, 2));
  }

  private startParry(w: World) {
    // mashing is punished like Nine Sols / Sekiro: a re-press right after a whiff gets a tight window
    this.parryPerfect = this.sinceWhiff < T.parryMashFrames ? T.perfectParryMashedFrames : T.perfectParryFrames;
    this.setState('parry');
    this.parryN++;
    this.flourish = 0;
    this.blockStun = 0;
    this.parryCaught = false;
    this.guardHeld = false;
    this.clinging = false;
    this.raiseGuard();
    if (this.onGround) this.vx *= 0.3;
    sfx.play('swish', 0.35);
    void w;
  }

  private stParry(w: World) {
    if (this.onGround) this.vx = approach(this.vx, 0, 2400 * DT);
    else this.vx = approach(this.vx, 0, 500 * DT);
    this.applyGravity(this.onGround ? 1 : 0.6);
    this.physics(w);
    if (this.blockStun > 0) {
      this.blockStun--;
      if (this.blockStun === 0) {
        if (input.held('parry')) { this.t = T.blockFrames; this.guardHeld = true; } // keep guarding
        else this.setState('normal');
      }
      return;
    }
    // a deflect press whose window passed without meeting a blow: re-pressing soon gets a tighter window
    if (this.t === this.parryPerfect + 1 && !this.parryCaught) this.sinceWhiff = 0;
    // tap again while guarding = a fresh deflect attempt (Sekiro rhythm: press for every blow)
    if (this.t > 3 && input.buffered('parry', T.parryBufferFrames)) { input.consume('parry'); this.startParry(w); return; }
    // hold = guard (blocks cost posture, not health). Attack or dash straight out of it.
    if (this.t >= T.blockFrames && input.held('parry')) {
      this.t = T.blockFrames;
      this.guardHeld = true;
      this.raiseGuard(); // the held guard follows the stick: up and down, left and right
      this.tryActions(w);
      return;
    }
    const recovery = this.parryCaught || this.guardHeld ? 5 : T.parryWhiffRecovery;
    if (this.t >= T.blockFrames + recovery) this.setState('normal');
  }

  /** Up held with the deflect: the guard goes high, turned to the side the stick leans (upper left, upper right). */
  private raiseGuard() {
    this.guardHigh = input.held('up') && !input.held('down');
    if (!this.guardHigh) return;
    const h = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
    if (h) this.facing = h;
  }

  /**
   * Would the guard as it is held meet this blow? Blows of the blade meet any guard. A shot falling steeply (more
   * than about 35 degrees) needs the high guard, turned to the side it comes from, and the high guard leaves the
   * level shots to the low one.
   */
  guardCovers(hb: Hitbox): boolean {
    const f = hb.from;
    if (!f) return true;
    const steep = f.y > 0.57;
    if (!this.guardHigh) return !steep;
    return steep && (Math.abs(f.x) < 0.2 || Math.sign(f.x) === -this.facing);
  }

  /** What a hit landing *this frame* would meet. */
  parryWindow(): 'perfect' | 'block' | null {
    if (this.state !== 'parry') return null;
    if (this.blockStun > 0) return 'block';
    if (this.t <= this.parryPerfect) return 'perfect';
    if (this.t <= T.blockFrames || (this.guardHeld && this.t <= T.blockFrames + 1)) return 'block';
    return null;
  }

  onPerfectParry(w: World, dir = 0) {
    this.ail.ease();
    this.sinceWhiff = 999;
    if (input.held('parry')) {
      // still holding: stay in guard, ready for the next blow of the string
      this.setState('parry');
      this.t = T.blockFrames;
      this.parryCaught = true;
      this.guardHeld = true;
    } else this.setState('normal');
    // a step's worth of give, no more: both stay in reach, so blow answers blow
    if (dir) this.vx = dir * 80;
    this.deflectN++;
    this.flourish = DEFLECT_FRAMES;
    this.iframes = Math.max(this.iframes, 8);
    this.gainChakra(T.chakraPerPerfect);
    this.squash(1.06, 0.96);
    void w;
  }

  /** A blocked blow: no health lost, but posture pays for it. */
  onBlock(w: World, dir: number, postureDmg: number) {
    this.blockStun = 10;
    this.parryCaught = true;
    this.sinceWhiff = 999;
    this.vx = dir * 210;
    this.addPosture(w, postureDmg);
  }

  addPosture(w: World, amount: number, canBreak = true) {
    if (this.state === 'dead') return;
    this.posture += amount;
    this.postureT = 0;
    if (this.posture >= T.senPostureMax) {
      if (canBreak) this.guardBreak(w);
      else this.posture = T.senPostureMax - 1;
    }
  }

  /** Posture full: the guard is knocked open and Sen reels. */
  guardBreak(w: World) {
    this.posture = 0;
    this.blockStun = 0;
    this.hurtLen = T.guardBreakFrames;
    this.recoiling = false;
    this.setState('hurt');
    this.vx = -this.facing * 160;
    sfx.play('guardBreak');
    w.time.stop(6);
    w.camera.addTrauma(0.4);
    w.screenFlash('#c2352b', 0.25);
    w.fx.push(new TextPop(this.cx, this.y - 10, 'Guard Broken', VERMILION, 9, 0.8));
    w.particles.sparks(this.cx + this.facing * 8, this.cy, 14, GOLD, 0, Math.PI * 2, 320);
    input.rumble(200, 0.7, 0.7);
  }

  /** An enemy turned Sen's swing aside: a recoil that lasts a beat: just long enough to deflect what comes back. */
  onDeflected(w: World, awayDir: number) {
    this.hurtLen = T.recoilFrames;
    this.setState('hurt');
    this.recoiling = true;
    this.vx = awayDir * 90;
    this.addPosture(w, T.deflectedPosture);
  }

  // ───────────────────────── deathblow & mikiri
  findDeathblow(w: World): Enemy | null {
    const fy = this.y + this.h;
    for (const e of w.enemies) {
      const gap = Math.abs(e.cx - this.cx) - e.w / 2 - this.w / 2;
      if (e.state === 'broken' && !e.dead && gap < T.deathblowRange && Math.abs(e.feetY - fy) < 64) return e;
    }
    return null;
  }

  /** A foe that has not noticed Sen, within reach from behind, or right below while Sen is in the air. */
  findSilentKill(w: World): Enemy | null {
    const fy = this.y + this.h;
    for (const e of w.enemies) {
      const sleeping = e.asleep && !e.mighty;
      if (!e.unaware && !sleeping) continue;
      const dx = this.cx - e.cx, gap = Math.abs(dx) - e.w / 2 - this.w / 2;
      const behind = sleeping || this.hide > 0.9 || Math.sign(dx) === -e.facing || Math.abs(dx) < 4; // out of the dark, any side will do
      if (behind && gap < T.backstabRange && Math.abs(e.feetY - fy) < 30) return e;
      if (!this.onGround && !this.clinging && this.vy > -80 && e.y - fy > -12 && e.y - fy < 120 && Math.abs(dx) < 52) return e;
    }
    return null;
  }

  private startDeathblow(w: World, e: Enemy, silent = false) {
    this.silent = silent ? (e.y - (this.y + this.h) > -12 && !this.onGround ? 'above' : 'behind') : null;
    this.dbTarget = e;
    this.facing = Math.sign(e.cx - this.cx) || this.facing;
    // a broken foe is taken from whichever side Sen stands on: from behind, it is the takedown
    const behind = Math.sign(this.cx - e.cx) === -e.facing;
    const how: How | null = this.silent === 'above' ? null : silent || behind ? 'back' : 'front';
    const def = how ? killFor(e.killName, how) : null;
    this.kill = null;
    if (how && def) {
      // a scene for two: he is held in it from now on, turned the way it needs him
      e.facing = how === 'front' ? -this.facing : this.facing;
      e.slain = { kill: def, t: 0 };
      e.invuln = true; e.vx = 0; e.seized = 0; e.held = null;
      this.kill = { def, e, how, quiet: silent, from: [(this.cx - e.cx) * this.facing, e.feetY - (this.y + this.h)] };
      this.iframes = Math.max(this.iframes, def.len + 10);
    } else if (silent) e.seized = 60;
    this.setState('deathblow');
    this.iframes = Math.max(this.iframes, 50);
    this.clinging = false;
    this.flourish = 0;
    sfx.play('sheathe');
    void w;
  }

  private stDeathblow(w: World) {
    if (this.kill) { this.stKill(w); return; }
    const e = this.dbTarget;
    if (!e) { this.setState('normal'); return; }
    // close the distance in one held breath, then the cut
    const tx = e.cx - this.facing * (this.silent === 'above' ? 2 : e.w / 2 + (this.silent ? 5 : 12));
    if (this.t < 11) this.vx = clamp((tx - this.cx) * 14, -520, 520);
    else this.vx = approach(this.vx, 0, 2200 * DT);
    if (this.silent === 'above' && this.t < 13) {
      // the drop: timed so the blade meets the neck on the strike frame
      this.vy = clamp((e.y + 10 - (this.y + this.h)) / Math.max(1, 13 - this.t) / DT, -200, 900);
    } else this.applyGravity();
    this.physics(w);
    if (this.silent) {
      if (this.t === 13) this.silentStrike(w, e);
      if (this.t === 27) { sfx.play('flesh', 0.6); w.particles.blood(e.cx, e.cy - 4, -this.facing, -0.3, 12, 0.8); }
      if (this.t >= (this.silent === 'above' ? 30 : 44)) { this.dbTarget = null; this.silent = null; this.setState('normal'); }
      return;
    }
    if (this.t === 11) w.fx.push(new Afterimage(this.joints, this.pose, this.cx, this.y + this.h, this.facing, VERMILION, 0.3, this.body.look));
    if (this.t === 13) {
      w.time.stop(14);
      w.time.slowmo(0.6, 0.25);
      w.camera.addTrauma(0.7);
      w.camera.kick(0.08);
      sfx.play('deathblow');
      input.rumble(320, 1, 1);
      const cx = e.cx, cy = e.cy;
      this.body.bloody = 1;
      if (e.bleeds) {
        w.particles.pulse(() => ({ x: e.cx, y: e.cy - 4 }), this.facing, -0.2, 1.1, 0.17, 1.1);
        // Sekiro's signature: the deathblow fountain
        w.particles.blood(cx, cy, this.facing, -0.3, 40, 1.35);
        w.particles.fountain(() => ({ x: e.cx - this.facing * 2, y: e.cy - 8 }), 0.75, -this.facing * 0.3, 4);
        sfx.play('spurt');
      } else w.particles.ink(cx, cy, this.facing, -0.3, 16, VERMILION, 360);
      e.deathblow(w);
      this.gainChakra(20);
    }
    if (this.t >= 42) { this.dbTarget = null; this.setState('normal'); }
  }

  /** A deathblow scene, played: he goes where it puts him, the foe moves as it moves him, and its moments land. */
  private stKill(w: World) {
    const k = this.kill!, e = k.e, d = k.def, t = this.t;
    const end = () => {
      if (e.slain) { e.slain = null; e.invuln = false; }
      this.kill = null; this.dbTarget = null; this.silent = null; this.vx = 0;
      this.setState('normal');
    };
    if (e.removed || (e.dead && !e.fell)) { end(); return; }
    if (e.slain) e.slain.t = t;
    const [px, py] = pathAt(d, t, k.from), tx = e.cx + this.facing * px, ty = e.feetY - py;
    this.vx = clamp((tx - this.cx) / DT, -900, 900);
    const aloft = py > 0.5 || (t < d.path[0][0] && k.from[1] > 0.5);
    if (aloft) { this.vy = clamp((ty - (this.y + this.h)) / DT, -900, 900); this.onGround = false; } else this.applyGravity();
    this.physics(w);
    for (const b of d.beats) if (b.t === t) this.killBeat(w, b);
    if (this.bladeIn() && e.bleeds && t % 3 === 0) { // the point, out through the far side, runs with blood
      const tip = this.toWorld(this.joints.swordTip);
      w.particles.blood(tip.x, tip.y, this.facing * 0.1, 1, 3, 0.3);
    }
    // the shake: the blood on the blade is thrown off in one flick
    const flick = d.trail[d.trail.length - 1][0] + 2;
    if (t === flick && this.body.bloody > 0.3) {
      const b0 = this.toWorld(this.joints.swordBase), b1 = this.toWorld(this.joints.swordTip);
      for (let s = 0.45; s <= 1; s += 0.11) w.particles.blood(b0.x + (b1.x - b0.x) * s, b0.y + (b1.y - b0.y) * s, this.facing * 0.7, 0.9, 3, 0.55 + s * 0.4);
      sfx.play('swish', 0.5);
      this.body.bloody = 0.2;
    }
    if (t === d.dies && !e.dead) {
      e.slain = null; e.invuln = false; e.fell = d.fall;
      e.deathblow(w);
      if (!e.dead) e.fell = null; // (one with lives to spare gets up again)
    }
    if (t >= d.len) end();
  }

  private killBeat(w: World, b: Beat) {
    const k = this.kill!, e = k.e, at = b.at ?? [0, 30];
    const sx = e.killScale * (e.looks?.broad ?? 1), sy = e.killScale * (e.looks?.tall ?? 1);
    const where = () => ({ x: e.cx + e.facing * at[0] * sx, y: e.feetY - at[1] * sy }), { x, y } = where();
    const [dx, dy] = b.spray ?? [0.5, -0.3], bx = dx * this.facing;
    const bleed = (n: number, power: number) => (e.bleeds ? w.particles.blood(x, y, bx, dy, n, power) : w.particles.ink(x, y, bx, dy, n, VERMILION, 300));
    const cut = () => {
      sfx.play('flesh', 0.85); sfx.play('spurt', 0.4); w.time.stop(6); w.camera.addTrauma(0.25); w.camera.kick(0.03);
      bleed(22, 1.1); input.rumble(120, 0.5, 0.6); this.body.bloody = Math.max(this.body.bloody, 0.6);
      if (e.bleeds) w.particles.pulse(where, bx, dy, 0.45, 0.15, 0.7);
    };
    switch (b.kind) {
      case 'grab': sfx.play('cloth', 0.9); w.camera.addTrauma(0.12); input.rumble(80, 0.3, 0.3); break;
      case 'shield': if (e.killBeat(w, 'shield')) w.time.stop(6); else cut(); break;
      case 'cut': cut(); break;
      case 'stab': sfx.play('flesh'); sfx.play('spurt', 0.7); w.time.stop(7); w.camera.addTrauma(0.25); bleed(30, 1.2); this.body.bloody = 1; break;
      case 'out':
        sfx.play('flesh', 0.7); sfx.play('spurt', 0.5); w.camera.addTrauma(0.15); bleed(20, 1); this.body.bloody = 1;
        if (e.bleeds) w.particles.pulse(where, bx, dy, 0.8, 0.2, 0.7);
        break;
      case 'sheathe': sfx.play('sheathe'); break;
      case 'burst':
        sfx.play('spurt'); sfx.play('flesh', 0.8); bleed(55, 1.45); w.camera.addTrauma(0.4);
        if (e.bleeds) { w.particles.fountain(where, 1.1, bx * 0.3, 4); w.particles.pulse(where, -bx, -0.4, 1.2, 0.18, 1); }
        break;
      case 'kill':
        if (k.quiet) {
          // no clash, no shout: a held breath, a fountain, and the next foe none the wiser
          w.time.stop(12); w.time.slowmo(0.5, 0.3);
          w.camera.addTrauma(0.35); w.camera.kick(0.07);
          sfx.play('flesh'); sfx.play('spurt');
          input.rumble(220, 0.5, 0.9);
          bleed(36, 1.25);
          if (e.bleeds) { w.particles.fountain(where, 0.6, bx * 0.35, 2.8); w.particles.pulse(where, bx, dy, 1.5, 0.2, 0.9); }
        } else {
          w.time.stop(14); w.time.slowmo(0.6, 0.25);
          w.camera.addTrauma(0.7); w.camera.kick(0.08);
          sfx.play('deathblow'); sfx.play('flesh');
          input.rumble(320, 1, 1);
          if (e.bleeds) {
            bleed(44, 1.4); sfx.play('spurt');
            w.particles.fountain(where, 0.8, bx * 0.3, 3.2);
            w.particles.pulse(where, bx, dy, 1.5, 0.2, 0.95);
          } else w.particles.ink(x, y, bx, dy, 30, VERMILION, 380);
        }
        this.body.bloody = 1;
        this.gainChakra(20);
        break;
    }
  }

  /** The silent kill lands: no clash, no shout. A held breath, a fountain, and the next foe none the wiser. */
  private silentStrike(w: World, e: Enemy) {
    w.time.stop(12);
    w.time.slowmo(0.5, 0.3);
    w.camera.addTrauma(0.35);
    this.body.bloody = 1;
    w.camera.kick(0.07);
    sfx.play('flesh');
    sfx.play('spurt');
    input.rumble(220, 0.5, 0.9);
    const cx = e.cx, cy = e.cy - 4;
    if (e.bleeds) {
      w.particles.blood(cx, cy, this.silent === 'above' ? 0 : this.facing, this.silent === 'above' ? -1 : -0.2, 34, 1.2);
      w.particles.fountain(() => ({ x: e.cx + this.facing * 2, y: e.cy - 8 }), 0.7, this.facing * 0.35, 3.4);
    }
    e.deathblow(w);
    this.gainChakra(20);
  }

  // ───────────────────────── answering perilous attacks
  /** Would a dash right now answer this thrust? (In reach of one dash, and Sen is in front of the point.) */
  canMikiri(e: Enemy): boolean {
    if (!e.perilLive() || e.perilous !== 'thrust') return false;
    const gap = Math.abs(e.cx - this.cx) - e.w / 2 - this.w / 2;
    return gap < T.mikiriReach + 80 && Math.abs(e.feetY - (this.y + this.h)) < 60 && e.facing === (Math.sign(this.cx - e.cx) || e.facing);
  }
  private mikiriTarget(w: World): Enemy | null {
    return w.enemies.find((e) => this.canMikiri(e)) ?? null;
  }

  /** The foe striking low whom he is about to come down on: he must be in the air, above the place, and near it. */
  footholdBelow(w: World): { e: Enemy; i: number; q: Perch; dx: number } | null {
    if (this.onGround || this.clinging || this.diving || this.afloat || this.state === 'kick') return null;
    const feet = this.y + this.h, was = this.py + this.h; let best: { e: Enemy; i: number; q: Perch; dx: number } | null = null, near = Infinity;
    for (const e of w.enemies) {
      if (!e.perilLive() || e.perilous !== 'sweep' || e.kickTaken || e.perilousT < T.kickFrom || e.invuln || !e.grounded) continue;
      e.footholds().forEach((q, i) => {
        const dx = q.x - this.cx, off = Math.abs(dx) - q.r;
        const rising = this.vy < 0; // (still going up: anywhere the jump could carry him)
        if (off > (rising ? 110 : T.kickSteer) || (!rising && Math.min(feet, was) > q.y + 7) || feet < q.y - 130) return; // (beside him, or up against his flank: that is not on him)
        const d = Math.max(0, off) + (q.y - feet) * 0.2; if (d < near) { near = d; best = { e, i, q, dx }; }
      });
    }
    return best;
  }
  /** Jumping at somebody with the stick towards him: he comes down on him, and does not sail over. (Let go, or pull away, and it is only a jump.) */
  private steerOnto(q: Perch, dx: number) {
    const mx = input.moveX(), way = Math.sign(dx);
    if (mx !== 0 ? mx !== way && Math.abs(dx) > q.r : Math.sign(this.vx) !== way || this.vy < 0) return;
    const g = T.gravity * T.fallGravityMult, h = Math.max(2, q.y - (this.y + this.h)), up = Math.max(0, -this.vy) / T.gravity, t = up + (this.vy < 0 ? Math.sqrt((2 * (h + (this.vy * up) / -2)) / g) : (-this.vy + Math.sqrt(this.vy * this.vy + 2 * g * h)) / g); // until he is down at that height
    this.vx = lerp(this.vx, clamp((dx - way * Math.min(Math.abs(dx), q.r * 0.3)) / Math.max(0.05, t), -230, 230), 0.45);
  }

  /**
   * The right answer to a perilous attack works out of almost anything: mid-swing, from a guard,
   * or while the dash is still recovering. Reading the sign is the test, not escaping an animation.
   */
  private answerPeril(w: World) {
    const free = this.state === 'normal' || this.state === 'attack' || this.state === 'parry' || this.state === 'dash';
    if (!free || this.blockStun > 0) return;
    // the jump counter: over the low blow, and down on the one who struck it. Jumping is only half of it.
    const at = this.footholdBelow(w);
    if (at) {
      const { e, i, q, dx } = at, feet = this.y + this.h;
      if (this.vy > 0 && Math.abs(dx) <= q.r + 4 && feet >= q.y - 3) { this.mountOn(w, e, i); return; }
      this.steerOnto(q, dx);
      if (this.vy > 0 && Math.abs(dx) <= q.r + 8) this.vy = Math.min(this.vy + 26, 640); // straight above him: he drops
    }
    if (this.state === 'dash') return;
    if (input.buffered('dash', 8) && (this.onGround || this.dashAvail)) {
      const e = this.mikiriTarget(w);
      const mx = input.moveX();
      if (e && (mx === 0 || mx === Math.sign(e.cx - this.cx))) { input.consume('dash'); this.startDash(w); return; }
    }
    if (this.state !== 'normal' && this.onGround && input.buffered('jump', 6)
      && w.enemies.some((e) => e.perilLive() && e.perilous === 'sweep' && Math.abs(e.cx - this.cx) < 220)) {
      input.consume('jump');
      this.setState('normal');
      this.jump(w);
    }
  }

  /** what he is doing to him, which of the places on him it is, where he came down, and how fast he was going */
  mounting: { style: MountStyle; i: number; x: number; vx: number } | null = null;
  /** His feet are on him, and with all but the cut that is the blow. The one below is held down until he has done with him. */
  mountOn(w: World, e: Enemy, i = 0) {
    const go = Math.sign(this.vx) || this.facing, vx = Math.abs(this.vx); if (!e.footholds()[i]) return;
    this.setState('kick');
    this.counterFoe = e; this.mounting = { style: e.mount, i, x: this.cx, vx };
    e.kickTaken = true; e.perilousT = 999; e.pinned = 99; e.vx = 0; e.crush = 0.6;
    this.facing = go; this.vx = this.vy = 0; this.flipT = 0; this.dive = 0;
    this.y = e.footholds()[i].y - this.h; // (he sinks under him in the same moment: the soles stay on him)
    this.iframes = Math.max(this.iframes, MOUNTS[e.mount].off + 34);
    if (MOUNTS[e.mount].strike === 0) this.mountStrike(w, e); else { sfx.play('land', 1); w.particles.dust(this.cx, this.y + this.h, 5, -go); }
  }

  /** On top of him: the blow, the legs give, and he is off. His feet stay where they stand however the other sinks. */
  private stKick(w: World) {
    const e = this.counterFoe, m = this.mounting;
    if (!e || !m || e.dead || e.removed) { if (e) e.pinned = 0; this.counterFoe = null; this.mounting = null; this.setState('normal'); return; }
    const M = MOUNTS[m.style], q = e.footholds()[m.i] ?? { x: m.x, y: this.y + this.h, r: 1 }, k = easeOutCubic(clamp(this.t / 4, 0, 1));
    const off = clamp(m.x - q.x, -q.r * 0.55, q.r * 0.55); // (he stands where he came down, not always in the middle)
    this.x = lerp(m.x, q.x + off, k) - this.w / 2; this.y = q.y - this.h;
    this.vx = this.vy = 0; this.onGround = false; this.airTop = this.y;
    if (M.strike > 0 && this.t === M.strike - 2) sfx.play('swishHeavy', 0.8);
    if (M.strike > 0 && this.t === M.strike) this.mountStrike(w, e);
    if (m.style === 'plunge' && this.t === 7) { sfx.play('spurt', 0.7); if (e.bleeds) w.particles.blood(q.x, q.y, -this.facing, -1.1, 18, 1); }
    if (this.t < M.off) return;
    // off him: the stick says which way, and without it he goes back the way he came. What speed he brought, he keeps
    const mx = input.moveX(), over = mx === this.facing;
    this.counterFoe = null; this.mounting = null;
    this.vy = -480; this.vx = over ? this.facing * Math.max(225, m.vx) : -this.facing * 150;
    this.flipT = this.flipLen = 25; this.flipDir = over ? 1 : -1;
    this.airJumps = T.airJumps; this.jumpCut = false; this.dashAvail = true;
    this.airTop = this.y; this.airT = 99; this.airN++;
    e.crush = Math.max(e.crush, 0.5);
    sfx.play('jump', 1.6); sfx.play('cloth'); w.particles.dust(this.cx, q.y, 5, -Math.sign(this.vx));
    this.setState('normal');
  }

  /** the blow he came for */
  private mountStrike(w: World, e: Enemy) {
    const m = this.mounting!, M = MOUNTS[m.style];
    e.crush = 1; e.flash = 8; this.y = (e.footholds()[m.i]?.y ?? this.y + this.h) - this.h;
    e.addPosture(w, e.postureMax * T.jumpKickPosture * e.answerPostureMult);
    e.pinned = e.state === 'broken' ? 0 : M.off - M.strike + 12; // (folded a moment longer, then he reels)
    e.onMounted(w);
    jumpCounter(w, e, m.style, this.cx, this.y + this.h, this.facing);
    w.time.stop(m.style === 'stamp' || m.style === 'plunge' ? 11 : 9);
    input.rumble(200, 0.9, 1);
    this.gainChakra(T.chakraPerPerfect);
  }

  /**
   * Mikiri, the forgiving way: dashing *toward* an enemy whose marked thrust is coming (late windup
   * or the lunge itself) counters as soon as Sen reaches it, with no need to meet the spear's
   * hitbox on an exact frame.
   */
  private checkMikiri(w: World): boolean {
    const feet = this.y + this.h;
    for (const e of w.enemies) {
      if (!e.perilLive() || e.perilous !== 'thrust' || e.perilousT < T.mikiriFrom) continue;
      const toE = Math.sign(e.cx - this.cx) || this.dashDir;
      // right up against him there is no "into" and no "away": he steps out in front, and onto it
      if (Math.abs(e.cx - this.cx) < e.w / 2 + 6 && Math.abs(e.feetY - feet) <= 60) { this.startMikiri(w, e, e.facing); return true; }
      if (toE !== this.dashDir || e.facing !== -toE) continue; // dashing into its point, not away
      const gap = Math.abs(e.cx - this.cx) - e.w / 2 - this.w / 2;
      if (gap > T.mikiriReach || Math.abs(e.feetY - feet) > 60) continue;
      this.startMikiri(w, e, -toE);
      return true;
    }
    return false;
  }

  /**
   * Mikiri Counter: dash into a perilous thrust. Three beats, so it can be seen as well as felt: he slips
   * past the point, his foot drives the weapon into the ground, and he stands on it with his blade drawn back.
   */
  startMikiri(w: World, attacker: Enemy | null, dir: number) {
    this.setState('mikiri');
    this.counterFoe = attacker;
    this.pinCut = !!attacker && attacker.stampCut > 0;
    this.facing = -dir || this.facing;
    this.vx = 0;
    this.vy = Math.min(this.vy, 0);
    this.iframes = Math.max(this.iframes, 48);
    sfx.play('cloth');
    sfx.play('swish', 0.6);
    w.time.slowmo(0.2, 0.5);
    if (attacker && !attacker.dead) {
      attacker.perilousT = 999; // spent: no second Mikiri off the same thrust
      if (attacker.state !== 'broken') attacker.stagger(64);
      attacker.vx = 0;
      attacker.pinT = 1;
    }
  }

  private mikiriStomp(w: World) {
    const e = this.counterFoe;
    const foot = { x: this.cx + this.facing * 14, y: this.y + this.h };
    sfx.play('mikiri');
    sfx.play('slam', 0.5);
    w.time.stop(11);
    w.time.slowmo(0.4, 0.35);
    w.camera.addTrauma(0.45);
    w.camera.kick(0.06);
    w.screenFlash('#fff6e0', 0.3);
    w.fx.push(new TextPop(this.cx, this.y - 14, e?.pinName ?? 'Blade Pinned', GOLD, 11, 1));
    w.fx.push(new Ring(foot.x, foot.y - 1, 4, 52, 0.3, CREAM, 3));
    w.fx.push(new BurstLines(foot.x, foot.y - 2, 8, 12, 42, 0.22, INK));
    w.particles.sparks(foot.x, foot.y - 3, 26, GOLD, -Math.PI / 2, 2.8, 380);
    w.particles.dust(foot.x, foot.y, 12);
    input.rumble(180, 0.8, 0.9);
    if (e && !e.dead) e.addPosture(w, e.postureMax * T.mikiriPosture * e.answerPostureMult);
    this.gainChakra(T.chakraPerPerfect);
  }

  private stMikiri(w: World) {
    const e = this.counterFoe;
    if (e && !e.dead && this.t < T.mikiriStomp) {
      // slide in so the stamp lands on the shaft, however far out the dash was answered
      const tx = e.cx - this.facing * (e.w / 2 + e.pinReach);
      this.vx = (tx - this.cx) * this.facing > 0 ? clamp((tx - this.cx) * 18, -620, 620) : 0;
    } else this.vx = approach(this.vx, 0, 5200 * DT);
    this.applyGravity();
    this.physics(w);
    if (this.t === T.mikiriStomp) this.mikiriStomp(w);
    // the spear held down under his foot, he cuts down at the man holding it
    if (this.pinCut && e && !e.dead && this.t === T.mikiriCut) {
      const fy = this.y + this.h, reach = 58, x = this.facing > 0 ? this.cx : this.cx - reach;
      w.addHitbox(hitbox({
        x, y: fy - 62, w: reach, h: 60, team: 'player', owner: this, hitSet: new Set(),
        damage: e.stampCut, kbx: this.facing * 120, kby: -40, hitstop: 9, shake: 0.4, kind: 'heavy', srcX: this.cx,
      }));
      w.fx.push(new SlashArc(this.cx + this.facing * 10, fy - 30, 34, this.facing > 0 ? -1.9 : Math.PI + 1.9, this.facing > 0 ? 0.9 : Math.PI - 0.9, 7, 0.16, CREAM));
      sfx.play('swishHeavy');
      sfx.play('fleshHeavy', 0.8);
      w.camera.addTrauma(0.3);
    }
    if (this.t >= T.mikiriFrames) this.setState('normal');
    else if (this.t >= (this.pinCut ? T.mikiriCut + 3 : T.mikiriStomp + 5)) this.tryActions(w); // (a cut off a pinned spear is seen through first)
  }

  private stSkill(w: World) {
    const def = this.skill!;
    const done = def.update(this, w, this.t);
    if (done) {
      def.end?.(this, w);
      this.skill = null;
      this.setState('normal');
      return;
    }
    if (def.cancelFrom !== undefined && this.t >= def.cancelFrom) {
      const jumpOk = input.buffered('jump', T.jumpBufferFrames) && (this.onGround || this.coyote > 0);
      if (jumpOk || input.buffered('dash', 4) || input.buffered('parry', 3)) {
        def.end?.(this, w);
        this.skill = null;
        this.setState('normal');
        if (!jumpOk) this.tryActions(w, false);
      }
    }
  }

  hurt(w: World, dmg: number, dir: number) {
    this.dodgeT = 0;
    if (this.state === 'skill') { this.skill?.end?.(this, w); this.skill = null; }
    // caught mid-swing: a counter-hit. Trading blows is how you lose.
    const counterHit = this.state === 'attack' && !!this.atk && this.t < this.atk.startup + this.atk.active + 4;
    if (counterHit) {
      dmg = Math.round(dmg * T.counterHitMult);
      w.fx.push(new TextPop(this.cx, this.y - 8, 'Counter-hit', '#ff7a55', 7, 0.6));
    }
    this.hp = w.dev.health ? T.maxHp : this.hp - Math.round(dmg * this.ail.frail);
    this.iframes = this.blink = T.hurtIFrames;
    this.hurtFlash = 10;
    this.clinging = false;
    this.vx = dir * 230;
    this.vy = -260;
    this.onGround = false;
    w.time.stop(T.hitstopHurt);
    w.camera.addTrauma(0.45);
    w.screenFlash('#7a1f18', 0.32);
    w.particles.ink(this.cx, this.cy, dir, -0.4, 10, INK, 300);
    w.particles.blood(this.cx, this.cy - 4, dir, -0.5, 12, 0.85);
    sfx.play('hurt');
    input.rumble(220, 0.8, 0.9);
    if (this.hp <= 0) { this.hp = 0; this.die(w); return; }
    this.hurtLen = 16;
    this.recoiling = false;
    this.setState('hurt');
  }

  private stHurt(w: World) {
    this.applyGravity();
    this.vx = approach(this.vx, 0, 500 * DT);
    this.physics(w);
    if (this.t >= this.hurtLen) { this.hurtLen = 16; this.recoiling = false; this.setState('normal'); }
  }

  private spikeHit(w: World) {
    if (this.hazardT > 0) return;
    this.hp -= 15;
    sfx.play('hurt');
    w.camera.addTrauma(0.4);
    w.time.stop(5);
    w.particles.ink(this.cx, this.y + this.h, 0, -1, 14, INK, 300);
    input.rumble(200, 0.7, 0.8);
    if (this.hp <= 0) { this.hp = 0; this.die(w); return; }
    this.hazardT = 40;
    this.iframes = this.blink = 50;
    this.vx = this.vy = 0;
    w.screenFlash('#16120f', 0.5);
  }

  die(w: World) {
    if (this.state === 'dead') return;
    this.skill = null;
    this.setState('dead');
    this.vx = -this.facing * 120;
    this.vy = -220;
    w.time.slowmo(0.9, 0.35);
    w.camera.addTrauma(0.6);
    sfx.play('death');
  }

  private stDead(w: World) {
    this.applyGravity();
    this.vx = approach(this.vx, 0, 300 * DT);
    this.physics(w);
    if (this.t === 30) w.particles.ink(this.cx, this.cy, 0, -1, 30, INK, 200);
    if (this.t >= 110) w.respawn();
  }

  // ───────────────────────────────────────────── drawing
  /** True while the blade is inside the foe of a deathblow scene: then it is drawn under him (see World.draw). */
  bladeIn(): boolean {
    return this.state === 'deathblow' && !!this.kill && !!this.kill.def.inside?.some(([a, b]) => this.t >= a && this.t < b);
  }

  /** The blade on its own, drawn before the foe it is in, so his body hides the middle and the point comes out the far side. */
  drawBladeUnder(ctx: CanvasRenderingContext2D, alpha: number) {
    const ix = (this.px - this.x) * (1 - alpha), iy = (this.py - this.y) * (1 - alpha);
    const frame = this.bodyFrame(this.animClock / 60);
    if (alpha < 1 && this.prevJoints !== this.joints) frame.j = lerpJoints(this.prevJoints, this.joints, alpha);
    this.body.drawBlade(ctx, frame, ix, iy);
  }

  draw(ctx: CanvasRenderingContext2D, alpha: number) {
    const ix = (this.px - this.x) * (1 - alpha), iy = (this.py - this.y) * (1 - alpha);
    this.body.hideBlade = this.bladeIn();
    const feetX = this.cx + ix, feetY = this.y + this.h + iy;

    let a = 1;
    if (this.hazardT > 0) a = this.hazardT > 20 ? (this.hazardT - 20) / 20 : 1 - this.hazardT / 20;
    if (this.blink > 0 && this.iframes > 0 && this.state !== 'dash' && this.state !== 'dead') {
      if (Math.floor(this.iframes / 3) % 2 === 0) a *= 0.35;
    }
    ctx.globalAlpha = a;

    const frame = this.bodyFrame(this.animClock / 60);
    // in-between drawing for screens faster than 60 Hz, so a planted foot stays planted there too
    if (alpha < 1 && this.prevJoints !== this.joints) frame.j = lerpJoints(this.prevJoints, this.joints, alpha);
    // the hook rope runs from the far (rope) hand, so it goes behind the body
    if (this.state === 'grapple' && this.hook) {
      const hand = this.toWorld(this.joints.haB);
      hand.x += ix; hand.y += iy;
      const a = this.hook.a;
      const k = this.hook.zip ? 1 : Math.min(1, this.t / T.hookThrowFrames);
      const e = 1 - (1 - k) * (1 - k);
      const tip = { x: lerp(hand.x, a.x, e), y: lerp(hand.y, a.y, e) - Math.sin(e * Math.PI) * 10 };
      ctx.save();
      drawRope(ctx, hand, tip, this.hook.zip ? 0 : 1 - e * 0.7, this.animClock / 60);
      ctx.restore();
    }
    if (this.shade > 0.01) this.body.drawHidden(ctx, frame, ix, iy, this.shade);
    else this.body.draw(ctx, frame, ix, iy);
    if (this.hurtFlash > 0 && this.hurtFlash % 2 === 0) this.body.draw(ctx, frame, ix, iy, '#fff3e0');

    // posture bar over the head (grows from the centre; red as it nears a guard break)
    if (this.posture > 1 && this.state !== 'dead' && !this.barHidden) {
      const k = Math.min(1, this.posture / T.senPostureMax), bw = 26, y = this.y + iy - 14;
      ctx.save();
      ctx.globalAlpha = a * Math.min(1, this.posture / 8);
      ctx.fillStyle = 'rgba(22,18,15,0.8)';
      ctx.fillRect(feetX - bw / 2 - 1, y - 1.2, bw + 2, 3.4);
      ctx.fillStyle = k > 0.75 ? '#ff4a2a' : k > 0.45 ? '#f0a23a' : '#e8c35a';
      ctx.fillRect(feetX - (bw / 2) * k, y - 0.6, bw * k, 2.2);
      ctx.restore();
    }

    // sword smear trail (the hand-drawn "smear frame")
    if (this.trail.length >= 2) {
      const tr = this.trail.map((p) => ({ tip: { x: p.tip.x + ix, y: p.tip.y + iy }, base: { x: p.base.x + ix, y: p.base.y + iy }, life: p.life }));
      // Convert samples to polar coords around the shoulder and draw a true crescent:
      // swings always read as arcs, the way a hand-drawn smear frame is painted.
      const piv = this.toWorld(this.joints.shF);
      piv.x += ix; piv.y += iy;
      let prevA = 0;
      const pol = tr.map((p, i) => {
        let ang = Math.atan2(p.tip.y - piv.y, p.tip.x - piv.x);
        if (i > 0) { ang -= Math.PI * 2 * Math.round((ang - prevA) / (Math.PI * 2)); }
        prevA = ang;
        return { a: ang, ro: Math.hypot(p.tip.x - piv.x, p.tip.y - piv.y), ri: Math.hypot(p.base.x - piv.x, p.base.y - piv.y), life: p.life };
      });
      const ribbon = (inner: number) => {
        ctx.beginPath();
        const SUBS = 3;
        const pts: { a: number; ro: number; ri: number; life: number }[] = [];
        for (let i = 0; i < pol.length - 1; i++) {
          for (let s = 0; s < SUBS; s++) {
            const k = s / SUBS, A = pol[i], B = pol[i + 1];
            pts.push({ a: lerp(A.a, B.a, k), ro: lerp(A.ro, B.ro, k), ri: lerp(A.ri, B.ri, k), life: lerp(A.life, B.life, k) });
          }
        }
        pts.push(pol[pol.length - 1]);
        pts.forEach((q, i) => {
          const x = piv.x + Math.cos(q.a) * q.ro, y = piv.y + Math.sin(q.a) * q.ro;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        for (let i = pts.length - 1; i >= 0; i--) {
          const q = pts[i];
          const r = lerp(q.ro, q.ri, inner * q.life * q.life);
          ctx.lineTo(piv.x + Math.cos(q.a) * r, piv.y + Math.sin(q.a) * r);
        }
        ctx.closePath();
        ctx.fill();
      };
      const heavy = this.atk?.heavy || this.state === 'skill';
      if (fxReady()) {
        // the painted smear laid along the swing: the heavy cut, a rising cut, or the plain one
        const name = this.atk?.name, kind: SmearKind = heavy || this.state === 'deathblow' ? 'smear3' : name === 'slash2' || name === 'up' ? 'smear2' : 'smear1';
        ctx.globalAlpha = a * Math.min(1, pol[pol.length - 1].life * 1.4);
        drawSmear(ctx, kind, piv, pol);
      } else {
        // a clean crescent of light: soft wide glow, then a bright core that thins toward the tail
        ctx.globalAlpha = a * 0.35;
        ctx.fillStyle = heavy ? '#ffd9a0' : '#fff4dc';
        ribbon(1);
        ctx.globalAlpha = a * 0.92;
        ctx.fillStyle = heavy ? '#fff1d6' : '#fffaf0';
        ribbon(0.55);
      }
      ctx.globalAlpha = a;
      if (this.atk?.heavy && this.state === 'attack' && !fxReady()) { // (the painted heavy smear is its own drawing)
        ctx.strokeStyle = VERMILION;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        tr.forEach((p, i) => (i === 0 ? ctx.moveTo(p.tip.x, p.tip.y) : ctx.lineTo(p.tip.x, p.tip.y)));
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;
  }
}
