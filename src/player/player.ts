import { T } from '../tuning';
import { input } from '../core/input';
import { sfx } from '../core/audio';
import { Rect, Vec, approach, clamp, lerp } from '../core/math';
import { Body, moveX, moveY, onGround, onOneWay, rectSolid, touchingSpike, wallSide, MOVE_CEIL, MOVE_LAND } from '../physics/collide';
import { hitbox } from '../combat/hitbox';
import { Afterimage, Ring, TextPop } from '../render/fx';
import { stroke } from '../render/inkBrush';
import { CREAM, GOLD, INK, VERMILION } from '../render/particles';
import { skillFor } from '../skills/registry';
import type { SkillDef } from '../skills/skill';
import type { World } from '../world';
import type { Enemy } from '../enemies/enemy';
import { ATTACKS, AttackDef, attackPose } from './combat';
import { Sen, SenFrame } from '../character/sen';
import { IDLE, Joints, NUM_KEYS, Pose, lerpAngle, solve } from './monkeyRig';
import { computePose } from './poses';
import { Anchor, drawRope, findHookTarget } from './grapple';

export const DT = 1 / 60;
const anySkillBuffered = (f: number) =>
  input.buffered('skill', f) || input.buffered('ripple', f) || input.buffered('bolt', f) || input.buffered('fang', f);

export type PState = 'normal' | 'dash' | 'attack' | 'parry' | 'skill' | 'hurt' | 'dead' | 'deathblow' | 'mikiri' | 'kick' | 'grapple';

const DEG = Math.PI / 180;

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

  // resources
  hp = T.maxHp;
  hpGhost = T.maxHp;
  qi = 0;
  qiFlash = 0;
  qiFail = 0;

  // combat
  combo = 0;
  comboT = 0;
  atk: AttackDef | null = null;
  atkSet = new Set<unknown>();
  pogoDone = false;
  blockStun = 0;
  counterWindow = 0;
  flourish = 0;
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
  postureT = 999;
  /** Length of the current hurt/recoil state. */
  hurtLen = 16;
  private dbTarget: Enemy | null = null;
  /** This deathblow is a silent kill: from 'behind', or dropping in from 'above'. */
  silent: 'behind' | 'above' | null = null;
  /** The foe being answered (slid into for a Mikiri, sprung onto for a Jump Kick). */
  private counterFoe: Enemy | null = null;
  /** Frames for which a sweep still passes underneath (in the air, or only just landed). */
  airGrace = 0;
  /** Down held on the ground: slow, low and silent. */
  sneaking = false;
  /** 0 = at ease (blade low, upright) .. 1 = in a fight (coiled stance). */
  ready = 0;
  runPhase = 0;
  /** Blade edge side for drawing (see drawSword). */
  edgeSide = 1;
  private prevSword = IDLE.sword;
  private stepPhase = 0;
  animClock = 0;
  hurtFlash = 0;
  pose: Pose = IDLE;
  joints: Joints = solve(IDLE);
  /** silhouette renderer + cloth/tail secondary motion */
  sen: Sen;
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
    this.sen = new Sen(feetX, feetY);
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  center(): Vec { return { x: this.cx, y: this.cy - 4 }; }
  hurtbox(): Rect { return { x: this.x + 1, y: this.y + 3, w: this.w - 2, h: this.h - 3 }; }

  setState(s: PState) { this.state = s; this.t = 0; }

  gainQi(amount: number) {
    const before = Math.floor(this.qi);
    this.qi = clamp(this.qi + amount, 0, T.maxQi);
    if (Math.floor(this.qi) > before) { this.qiFlash = 20; sfx.play('qi'); }
  }

  /** Teleport (respawn / checkpoint). */
  place(feetX: number, feetY: number) {
    this.x = feetX - this.w / 2;
    this.y = feetY - this.h;
    this.px = this.x; this.py = this.y;
    this.vx = this.vy = 0;
    this.sen.reset(feetX, feetY);
    this.trail = [];
  }

  // ───────────────────────────────────────────── update
  update(w: World) {
    this.px = this.x; this.py = this.y;
    this.animClock++;
    if (this.iframes > 0) this.iframes--;
    if (this.dashCD > 0) this.dashCD--;
    if (this.wallLock > 0) this.wallLock--;
    if (this.flipT > 0) this.flipT--;
    if (this.counterWindow > 0) this.counterWindow--;
    if (this.comboT > 0) this.comboT--;
    if (this.flourish > 0) this.flourish--;
    if (this.landT > 0) this.landT--;
    if (this.landLag > 0) this.landLag--;
    this.sinceWhiff++;
    this.postureT++;
    if (this.postureT > T.senPostureDelay && this.posture > 0 && this.state !== 'dead') {
      const guarding = this.state === 'parry' ? T.senPostureGuardMult : 1;
      this.posture = Math.max(0, this.posture - T.senPostureRecover * guarding * DT);
    }
    if (this.dropT > 0) this.dropT--;
    if (this.hurtFlash > 0) this.hurtFlash--;
    if (this.qiFlash > 0) this.qiFlash--;
    if (this.qiFail > 0) this.qiFail--;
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

    this.sneaking = this.state === 'normal' && this.onGround && input.held('down');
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

  /** Ease between the calm stance and the fighting stance, by whether anyone is after Sen. */
  private updateReady(w: World) {
    const busy = this.state !== 'normal' && this.state !== 'dash' && this.state !== 'grapple';
    const threat = busy || this.counterWindow > 0 || w.enemies.some((e) => !e.passive && !e.dead && !e.unaware && e.state !== 'idle' && Math.abs(e.cx - this.cx) < 330 && Math.abs(e.cy - this.cy) < 140);
    this.ready = approach(this.ready, threat ? 1 : 0, threat ? 0.12 : 0.012);
  }

  /** Keep the blade edge facing down at rest; in sword skills it follows the swing direction. */
  private updateEdge() {
    const a = this.pose.sword;
    const da = Math.atan2(Math.sin(a - this.prevSword), Math.cos(a - this.prevSword));
    this.prevSword = a;
    if (this.state === 'attack') return; // locked at attack start
    if (this.state === 'skill' && this.skill?.usesSword) {
      if (Math.abs(da) > 0.15) this.edgeSide = da > 0 ? 1 : -1;
      return;
    }
    const c = Math.cos(a);
    if (Math.abs(c) > 0.3) this.edgeSide = c > 0 ? 1 : -1;
  }

  /** Soft footfalls synced to the run cycle (two per cycle), plus a skid on hard turns. */
  private footsteps(w: World) {
    if (!this.onGround || this.state === 'dash') { this.stepPhase = this.runPhase; return; }
    const before = Math.floor(this.stepPhase * 2 + 0.25), after = Math.floor(this.runPhase * 2 + 0.25);
    if (after !== before && Math.abs(this.vx) > 60 && !this.sneaking) sfx.play('step', Math.min(1, Math.abs(this.vx) / T.runSpeed));
    this.stepPhase = this.runPhase;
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
    if (this.onGround && Math.abs(this.vx) > 25) this.runPhase += (Math.abs(this.vx) * DT) / (this.sneaking ? T.runStride * 0.72 : T.runStride);
    this.sx = lerp(this.sx, 1, 0.22);
    this.sy = lerp(this.sy, 1, 0.22);
    this.pose = this.smoothPose(this.debugPose ?? computePose(this, false));
    this.joints = solve(this.pose);
    this.updateEdge();
    this.footsteps(w);
    this.updateChains(w);
    this.updateTrail();
    this.t++;
  }

  toWorld(v: Vec): Vec {
    return { x: this.cx + v.x * this.facing * this.sx, y: this.y + this.h + v.y * this.sy };
  }

  /** Drive the cape, ribbons, tail and crest from this frame's pose. */
  private updateChains(w: World) {
    this.sen.update(this.senFrame(w.frame / 60));
  }

  senFrame(time: number): SenFrame {
    return {
      feetX: this.cx, feetY: this.y + this.h, facing: this.facing, sx: this.sx, sy: this.sy,
      pose: this.pose, j: this.joints, vx: this.vx, vy: this.vy,
      onGround: this.onGround, clinging: this.clinging, time, dt: DT,
      groundY: this.onGround ? this.y + this.h : null, edge: this.edgeSide,
    };
  }

  /**
   * Locomotion poses ease toward their target (springy, no pops between states); attacks and
   * skills snap so their frame data stays exact.
   */
  private poseKey = '';
  private blendT = 0;
  private smoothPose(target: Pose): Pose {
    // Blend only across a change of pose source (idle → run, air → land, attack → idle ...);
    // once settled, cycles like the run play at full amplitude.
    const key = this.debugPose ? 'dbg' : this.state !== 'normal' ? this.state
      : this.flourish > 0 ? 'flourish' : this.clinging ? 'cling' : !this.onGround ? 'air'
      : this.landT > 0 ? 'land' : this.sneaking ? 'sneak' : Math.abs(this.vx) > 25 ? 'run' : 'idle';
    if (key !== this.poseKey) {
      this.poseKey = key;
      // attacks and skills snap (exact frame data); everything else eases in
      this.blendT = key === 'attack' || key === 'skill' || key === 'hurt' || key === 'deathblow' || key === 'mikiri' || key === 'kick' ? 0 : key === 'land' ? 4 : 9;
    }
    if (this.blendT <= 0) return target;
    const k = 0.22 + 0.5 * (1 - this.blendT / 9);
    this.blendT--;
    const out = { ...target };
    for (const key of NUM_KEYS) {
      const a = this.pose[key] as number, b = target[key] as number;
      (out[key] as number) = key === 'sword' ? lerpAngle(a, b, k) : a + (b - a) * k;
    }
    return out;
  }

  private updateTrail() {
    for (const p of this.trail) p.life -= 0.2;
    this.trail = this.trail.filter((p) => p.life > 0);
    let swinging = false;
    if (this.state === 'attack' && this.atk) {
      const a = this.atk;
      swinging = this.t >= a.startup && this.t <= a.startup + a.active + 1;
    } else if (this.state === 'skill' && this.skill?.usesSword) swinging = true;
    else if (this.flourish > 12) swinging = true;
    if (swinging) {
      // 4 sub-samples per frame so fast swings draw a smooth crescent, not a polygon
      const SUB = 4;
      for (let k = 1; k <= SUB; k++) {
        const tt = this.t - 1 + k / SUB;
        const rp = solve(this.state === 'normal' ? computePose(this, true) : computePose(this, true, tt));
        const tip = this.toWorld(rp.swordTip);
        const base = this.toWorld({ x: lerp(rp.swordBase.x, rp.swordTip.x, 0.4), y: lerp(rp.swordBase.y, rp.swordTip.y, 0.4) });
        this.trail.push({ tip, base, life: 1 - (SUB - k) * 0.05 });
      }
    }
  }

  // ───────────────────────────────────────────── shared helpers
  applyGravity(mult = 1) {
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
    const wasGround = this.onGround;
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
    this.onGround = this.vy >= 0 && (this.dropT > 0 ? rectSolid(w.map, this.x, this.y + this.h, this.w, 1) : onGround(w.map, this));
    if (!this.onGround) this.airTop = Math.min(this.airTop, this.y);
    if (this.onGround) {
      if (!wasGround) this.land(w, vyBefore);
      this.airTop = this.y;
      this.coyote = T.coyoteFrames;
      this.dashAvail = true;
      this.clingT = 0;
      this.risingUsed = false;
      this.clinging = false;
    } else if (this.coyote > 0) this.coyote--;
  }

  private land(w: World, impact: number) {
    const k = clamp(impact / 600, 0.25, 1);
    this.sx = 1 + 0.38 * k;
    this.sy = 1 - 0.32 * k;
    if (this.state === 'normal') this.landT = Math.round(4 + 4 * k);
    if (this.state === 'normal' && this.y - this.airTop > T.hardLandDrop) {
      this.landT = Math.max(this.landT, T.hardLandFrames + 3);
      this.landLag = T.hardLandFrames;
      this.vx *= 0.4;
      w.camera.addTrauma(0.08);
    }
    w.particles.dust(this.cx, this.y + this.h, Math.round(3 + 6 * k));
    sfx.play('land', k);
  }

  squash(sx: number, sy: number) { this.sx = sx; this.sy = sy; }

  private jump(w: World) {
    this.vy = -T.jumpVel;
    this.coyote = 0;
    this.onGround = false;
    this.jumpCut = true;
    this.landT = 0;
    this.squash(0.72, 1.3);
    w.particles.dust(this.cx, this.y + this.h, 5);
    sfx.play('jump');
    sfx.play('cloth');
  }

  private wallJump(w: World, side: number, climb: boolean) {
    this.vx = -side * (climb ? T.wallClimbVx : T.wallJumpVx);
    this.vy = -T.wallJumpVy;
    this.wallLock = climb ? T.wallClimbLockFrames : T.wallJumpLockFrames;
    this.wallLockDir = side;
    this.flipT = climb ? 0 : 24;
    this.facing = -side;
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
      this.fizzle(w, 'Nothing to hook');
    }
    if (allowAttack && input.buffered('attack', T.attackBufferFrames)) {
      input.consume('attack');
      const counter = skillFor('counter');
      if (this.counterWindow > 0 && counter && !this.findDeathblow(w)) { this.counterWindow = 0; this.startSkill(w, counter, true); return true; }
      this.startAttack(w);
      return true;
    }
    // dedicated skill keys (Q / E / R) …
    for (const [act, slot] of [['ripple', 'down'], ['bolt', 'side'], ['fang', 'up']] as const) {
      if (input.buffered(act, 6)) {
        input.consume(act);
        const def = skillFor(slot);
        if (def) return this.trySkill(w, def);
      }
    }
    // … or skill button + direction (controller)
    if (input.buffered('skill', 6)) {
      input.consume('skill');
      const dir = input.held('down') ? 'down' : input.held('up') ? 'up' : 'side';
      const def = skillFor(dir);
      if (def) return this.trySkill(w, def);
    }
    if (input.held('heal') && this.onGround) {
      const def = skillFor('heal');
      if (def && this.qi >= def.cost && this.hp < T.maxHp) return this.trySkill(w, def);
      if (input.pressed('heal')) this.fizzle(w, this.hp >= T.maxHp ? 'Health full' : 'Not enough Qi');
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
    if (zt % 3 === 0) w.fx.push(new Afterimage(this.joints, this.pose, this.cx, this.y + this.h, this.facing, '#3b302a', 0.16));
  }

  private releaseHook(w: World, vy: number) {
    const dir = Math.sign(this.vx) || this.facing;
    this.vy = vy;
    this.vx = dir * Math.max(Math.abs(this.vx) * 0.5, T.hookFlingVx);
    this.lastRing = this.hook?.a ?? null;
    this.hook = null;
    this.hookCD = 5;
    this.dashAvail = true;
    this.risingUsed = false;
    this.jumpCut = false;
    this.airTop = this.y;
    this.squash(0.8, 1.22);
    this.setState('normal');
    sfx.play('cloth');
    sfx.play('jump', 0.7);
    w.particles.dust(this.cx, this.cy, 3, 0, 'rgba(60,50,45,0.35)');
  }

  private fizzle(w: World, msg: string) {
    this.qiFail = 24;
    sfx.play('fizzle');
    w.particles.dust(this.cx, this.cy, 4, 0, 'rgba(60,50,45,0.5)');
    w.fx.push(new TextPop(this.cx, this.y - 6, msg, CREAM, 8, 0.7));
  }

  private trySkill(w: World, def: SkillDef): boolean {
    if (this.qi < def.cost) { this.fizzle(w, 'Not enough Qi'); return false; }
    if (!this.onGround && !def.allowAir) { this.fizzle(w, 'Needs footing'); return false; }
    if (def.canUse && !def.canUse(this, w)) { this.fizzle(w, 'Not yet'); return false; }
    this.startSkill(w, def, false);
    return true;
  }

  startSkill(w: World, def: SkillDef, free: boolean) {
    this.setState('skill');
    this.skill = def;
    this.skillData = {};
    this.clinging = false;
    if (!free) this.qi = Math.max(0, this.qi - def.cost);
    def.start(this, w);
  }

  // ───────────────────────────────────────────── states
  private stNormal(w: World) {
    const mx0 = input.moveX();
    let mx = mx0;
    if (this.wallLock > 0 && mx === this.wallLockDir) mx = 0;

    const target = mx * (this.sneaking ? T.sneakSpeed : T.runSpeed * (this.landLag > 0 ? 0.35 : 1));
    let accel: number;
    if (this.onGround) accel = mx !== 0 ? T.groundAccel : T.groundDecel;
    else accel = mx !== 0 ? T.airAccel : T.airDecel;
    if (this.wallLock > 0 && mx === 0) accel = 0; // keep the kick-off momentum
    if (Math.abs(this.vx) > T.runSpeed && Math.sign(this.vx) === mx) accel = T.airDecel * 0.5;
    this.vx = approach(this.vx, target, accel * DT);
    if (mx !== 0 && this.wallLock <= 0) this.facing = mx;

    // wall cling: hand and foot grip the stone
    const wall = this.onGround ? 0 : wallSide(w.map, this, 2);
    const wantsCling = wall !== 0 && mx0 === wall && this.vy >= -30;
    if (wantsCling) {
      if (!this.clinging) {
        this.clinging = true;
        this.vx = 0;
        sfx.play('wallGrab');
        w.particles.dust(wall > 0 ? this.x + this.w : this.x, this.cy, 3, -wall);
      }
      this.facing = -wall;
      this.clingT++;
      this.airTop = this.y; // a wall slide is not a fall
      if (input.held('down')) this.vy = approach(this.vy, T.wallSlideFastSpeed, 2400 * DT);
      else if (this.clingT < T.wallClingFrames) this.vy = approach(this.vy, 0, 3200 * DT);
      else this.vy = approach(this.vy, T.wallSlideSpeed, 900 * DT);
      if (this.vy > 60 && w.frame % 5 === 0) w.particles.dust(wall > 0 ? this.x + this.w : this.x, this.y + 6, 1, -wall);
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
    this.iframes = Math.max(this.iframes, T.dashIFrames);
    if (!this.onGround) this.dashAvail = false;
    this.squash(1.35, 0.78);
    w.particles.dust(this.cx, this.y + this.h - 4, 6, -this.dashDir);
    sfx.play('dash');
  }

  private stDash(w: World) {
    this.vx = this.dashDir * T.dashSpeed;
    this.vy = 0;
    if (this.t % 2 === 0) {
      w.fx.push(new Afterimage(this.joints, this.pose, this.cx, this.y + this.h, this.facing, '#2a2528'));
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
    this.atk = def;
    // the cutting edge leads the strike: compare blade angle at wind-up vs end of the active frames
    this.edgeSide = attackPose(def.name, def.startup + def.active, def).sword >= attackPose(def.name, 0, def).sword ? 1 : -1;
    this.atkSet = new Set();
    this.pogoDone = false;
    this.setState('attack');
    if (this.onGround) this.vx *= 0.5; // plant for the wind-up
  }

  private stAttack(w: World) {
    const a = this.atk!;
    const t = this.t;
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
        const counter = skillFor('counter');
        input.consume('attack');
        if (this.counterWindow > 0 && counter && !this.findDeathblow(w)) { this.counterWindow = 0; this.startSkill(w, counter, true); return; }
        this.startAttack(w);
        return;
      }
      if (input.buffered('jump', T.jumpBufferFrames) && (this.onGround || this.coyote > 0 || wallSide(w.map, this, 7) !== 0)) {
        this.setState('normal');
        return;
      }
      if (this.tryActions(w, false)) return;
    }
    if (t >= activeEnd + a.recovery || (!a.ground && this.onGround && t >= activeEnd)) this.setState('normal');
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
    this.blockStun = 0;
    this.parryCaught = false;
    this.guardHeld = false;
    this.clinging = false;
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
      this.tryActions(w);
      return;
    }
    const recovery = this.parryCaught || this.guardHeld ? 5 : T.parryWhiffRecovery;
    if (this.t >= T.blockFrames + recovery) this.setState('normal');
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
    this.sinceWhiff = 999;
    if (input.held('parry')) {
      // still holding: stay in guard, ready for the next blow of the string
      this.setState('parry');
      this.t = T.blockFrames;
      this.parryCaught = true;
      this.guardHeld = true;
    } else this.setState('normal');
    // the clash throws both apart a little: space to read the next move, and a clean counter dash
    if (dir) this.vx = dir * 150;
    this.flourish = 18;
    sfx.play('sheathe');
    this.counterWindow = T.counterWindowFrames;
    this.iframes = Math.max(this.iframes, 8);
    this.gainQi(T.qiPerPerfect);
    this.squash(1.12, 0.92);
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

  /** An enemy turned Sen's swing aside: a recoil that leaves him open to their counter. */
  onDeflected(w: World, awayDir: number) {
    this.hurtLen = 22;
    this.setState('hurt');
    this.vx = awayDir * 170;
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
      if (!e.unaware) continue;
      const dx = this.cx - e.cx, gap = Math.abs(dx) - e.w / 2 - this.w / 2;
      const behind = Math.sign(dx) === -e.facing || Math.abs(dx) < 4;
      if (behind && gap < T.backstabRange && Math.abs(e.feetY - fy) < 30) return e;
      if (!this.onGround && !this.clinging && this.vy > -80 && e.y - fy > -12 && e.y - fy < 120 && Math.abs(dx) < 52) return e;
    }
    return null;
  }

  private startDeathblow(w: World, e: Enemy, silent = false) {
    this.silent = silent ? (e.y - (this.y + this.h) > -12 && !this.onGround ? 'above' : 'behind') : null;
    if (silent) e.seized = 60;
    this.dbTarget = e;
    this.facing = Math.sign(e.cx - this.cx) || this.facing;
    this.setState('deathblow');
    this.iframes = Math.max(this.iframes, 50);
    this.clinging = false;
    this.counterWindow = 0;
    sfx.play('sheathe');
    void w;
  }

  private stDeathblow(w: World) {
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
    if (this.t === 11) w.fx.push(new Afterimage(this.joints, this.pose, this.cx, this.y + this.h, this.facing, VERMILION, 0.3));
    if (this.t === 13) {
      w.time.stop(14);
      w.time.slowmo(0.6, 0.25);
      w.screenFlash('#fff2dc', 0.55);
      w.camera.addTrauma(0.7);
      w.camera.kick(0.08);
      sfx.play('deathblow');
      input.rumble(320, 1, 1);
      const cx = e.cx, cy = e.cy;
      w.fx.push(new Ring(cx, cy, 8, 90, 0.45, VERMILION, 5));
      w.fx.push(new Ring(cx, cy, 4, 56, 0.35, INK, 4));
      w.particles.ink(cx, cy, this.facing, -0.3, 22, INK, 420);
      if (e.bleeds) {
        // Sekiro's signature: the deathblow fountain
        w.particles.blood(cx, cy, this.facing, -0.3, 40, 1.35);
        w.particles.fountain(() => ({ x: e.cx - this.facing * 2, y: e.cy - 8 }), 0.75, -this.facing * 0.3, 4);
        sfx.play('spurt');
      } else w.particles.ink(cx, cy, this.facing, -0.3, 16, VERMILION, 360);
      w.fx.push(new TextPop(cx, e.y - 14, 'Deathblow', GOLD, 11, 1));
      e.deathblow(w);
      this.gainQi(1);
    }
    if (this.t >= 42) { this.dbTarget = null; this.setState('normal'); }
  }

  /** The silent kill lands: no clash, no shout. A held breath, a fountain, and the next foe none the wiser. */
  private silentStrike(w: World, e: Enemy) {
    w.time.stop(12);
    w.time.slowmo(0.5, 0.3);
    w.screenFlash('#16120f', 0.5);
    w.camera.addTrauma(0.35);
    w.camera.kick(0.07);
    sfx.play('flesh');
    sfx.play('spurt');
    input.rumble(220, 0.5, 0.9);
    const cx = e.cx, cy = e.cy - 4;
    if (e.bleeds) {
      w.particles.blood(cx, cy, this.silent === 'above' ? 0 : this.facing, this.silent === 'above' ? -1 : -0.2, 34, 1.2);
      w.particles.fountain(() => ({ x: e.cx + this.facing * 2, y: e.cy - 8 }), 0.7, this.facing * 0.35, 3.4);
    }
    w.fx.push(new TextPop(cx, e.y - 14, 'Silent Kill', '#e8483a', 10, 1));
    e.deathblow(w);
    this.gainQi(1);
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

  /** The sweeping foe Sen could spring onto right now (he must be in the air). */
  kickTarget(w: World): Enemy | null {
    if (this.onGround || this.clinging) return null;
    const fy = this.y + this.h;
    let best: Enemy | null = null, bd = Infinity;
    for (const e of w.enemies) {
      if (!e.perilLive() || e.perilous !== 'sweep' || e.kickTaken || e.perilousT < T.kickFrom) continue;
      const gap = Math.abs(e.cx - this.cx) - e.w / 2 - this.w / 2;
      if (gap > T.kickReach || fy > e.feetY + 6 || fy < e.y - 110) continue;
      if (gap < bd) { bd = gap; best = e; }
    }
    return best;
  }

  /**
   * The right answer to a perilous attack works out of almost anything: mid-swing, from a guard,
   * or while the dash is still recovering. Reading the sign is the test, not escaping an animation.
   */
  private answerPeril(w: World) {
    const free = this.state === 'normal' || this.state === 'attack' || this.state === 'parry' || this.state === 'dash';
    if (!free || this.blockStun > 0) return;
    const foe = this.kickTarget(w);
    if (foe && (input.buffered('jump', 6) || input.buffered('attack', 6))) {
      input.consume('jump'); input.consume('attack');
      this.startKick(foe);
      return;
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

  /** Jump Kick: spring onto the sweeper's head. */
  private startKick(e: Enemy) {
    this.setState('kick');
    this.counterFoe = e;
    e.kickTaken = true;
    this.facing = Math.sign(e.cx - this.cx) || this.facing;
    this.iframes = Math.max(this.iframes, 36);
    sfx.play('cloth');
    sfx.play('dash', 0.6);
  }

  private stKick(w: World) {
    const e = this.counterFoe;
    if (!e || e.dead) { this.setState('normal'); return; }
    const left = Math.max(1, 9 - this.t);
    const dx = e.cx - this.facing * 5 - this.cx, dy = e.y + 5 - (this.y + this.h);
    this.vx = clamp(dx / left / DT, -900, 900);
    this.vy = clamp(dy / left / DT, -700, 900);
    this.physics(w);
    this.onGround = false;
    if (this.t % 2 === 0) w.fx.push(new Afterimage(this.joints, this.pose, this.cx, this.y + this.h, this.facing, '#2a2528', 0.16));
    if (this.t < 8 && Math.hypot(dx, dy) > 9) return;
    // the foot lands
    this.counterFoe = null;
    e.perilousT = 999;
    e.vx = 0;
    e.addPosture(w, e.postureMax * T.jumpKickPosture * e.answerPostureMult);
    if (e.state !== 'broken') e.stagger(40);
    sfx.play('mikiri');
    sfx.play('heavyHit', 0.5);
    w.time.stop(9);
    w.time.slowmo(0.3, 0.35);
    w.camera.addTrauma(0.35);
    w.screenFlash('#fff6e0', 0.3);
    w.fx.push(new TextPop(e.cx, e.y - 14, 'Jump Kick', GOLD, 11, 0.9));
    w.fx.push(new Ring(e.cx, e.y + 4, 4, 46, 0.3, CREAM, 3));
    w.particles.sparks(e.cx, e.y + 4, 16, GOLD, -Math.PI / 2, 2.6, 320);
    input.rumble(160, 0.7, 0.8);
    this.counterWindow = T.counterWindowFrames;
    this.gainQi(T.qiPerPerfect);
    // and springs off it, turning over backwards
    this.vy = -440;
    this.vx = -this.facing * 95;
    this.flipT = 24;
    this.jumpCut = false;
    this.dashAvail = true;
    this.airTop = this.y;
    this.setState('normal');
  }

  /**
   * Mikiri, the forgiving way: dashing *toward* an enemy whose 危 thrust is coming (late windup
   * or the lunge itself) counters as soon as Sen reaches it, with no need to meet the spear's
   * hitbox on an exact frame.
   */
  private checkMikiri(w: World): boolean {
    const feet = this.y + this.h;
    for (const e of w.enemies) {
      if (!e.perilLive() || e.perilous !== 'thrust' || e.perilousT < T.mikiriFrom) continue;
      const toE = Math.sign(e.cx - this.cx) || this.dashDir;
      if (toE !== this.dashDir || e.facing !== -toE) continue; // dashing into its point, not away
      const gap = Math.abs(e.cx - this.cx) - e.w / 2 - this.w / 2;
      if (gap > T.mikiriReach || Math.abs(e.feetY - feet) > 60) continue;
      this.startMikiri(w, e, -toE);
      return true;
    }
    return false;
  }

  /** Mikiri Counter: dash into a perilous thrust and pin the blade underfoot. */
  startMikiri(w: World, attacker: Enemy | null, dir: number) {
    this.setState('mikiri');
    this.counterFoe = attacker;
    this.facing = -dir || this.facing;
    this.vx = 0;
    this.vy = Math.min(this.vy, 0);
    this.iframes = Math.max(this.iframes, 34);
    this.counterWindow = T.counterWindowFrames;
    sfx.play('mikiri');
    w.time.stop(9);
    w.time.slowmo(0.35, 0.3);
    w.camera.addTrauma(0.35);
    w.screenFlash('#fff6e0', 0.35);
    w.fx.push(new TextPop(this.cx, this.y - 12, 'Mikiri', GOLD, 11, 0.9));
    w.particles.sparks(this.cx + this.facing * 14, this.y + this.h - 2, 18, GOLD, 0, Math.PI * 2, 340);
    w.particles.dust(this.cx, this.y + this.h, 8);
    if (attacker && !attacker.dead) {
      attacker.perilousT = 999; // spent: no second Mikiri off the same thrust
      attacker.vx = 0;
      attacker.addPosture(w, attacker.postureMax * T.mikiriPosture * attacker.answerPostureMult);
      if (attacker.state !== 'broken') attacker.stagger(40);
    }
    this.gainQi(T.qiPerPerfect);
  }

  private stMikiri(w: World) {
    const e = this.counterFoe;
    if (e && !e.dead && this.t < 6) {
      // slide in so the stamp lands on the shaft, however far out the dash was answered
      const tx = e.cx - this.facing * (e.w / 2 + 15);
      this.vx = (tx - this.cx) * this.facing > 0 ? clamp((tx - this.cx) * 16, -560, 560) : 0;
    } else this.vx = approach(this.vx, 0, 3600 * DT);
    this.applyGravity();
    this.physics(w);
    if (this.t >= 22) this.setState('normal');
    else if (this.t >= 12) this.tryActions(w);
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
    if (this.state === 'skill') { this.skill?.end?.(this, w); this.skill = null; }
    // caught mid-swing: a counter-hit. Trading blows is how you lose.
    const counterHit = this.state === 'attack' && !!this.atk && this.t < this.atk.startup + this.atk.active + 4;
    if (counterHit) {
      dmg = Math.round(dmg * T.counterHitMult);
      w.fx.push(new TextPop(this.cx, this.y - 8, 'Counter-hit', '#ff7a55', 7, 0.6));
    }
    this.hp -= dmg;
    this.iframes = T.hurtIFrames;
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
    this.setState('hurt');
  }

  private stHurt(w: World) {
    this.applyGravity();
    this.vx = approach(this.vx, 0, 500 * DT);
    this.physics(w);
    if (this.t >= this.hurtLen) { this.hurtLen = 16; this.setState('normal'); }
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
    this.iframes = 50;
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
  draw(ctx: CanvasRenderingContext2D, alpha: number) {
    const ix = (this.px - this.x) * (1 - alpha), iy = (this.py - this.y) * (1 - alpha);
    const feetX = this.cx + ix, feetY = this.y + this.h + iy;

    let a = 1;
    if (this.hazardT > 0) a = this.hazardT > 20 ? (this.hazardT - 20) / 20 : 1 - this.hazardT / 20;
    if (this.iframes > 0 && this.state !== 'dash' && this.state !== 'dead' && this.flourish <= 0 && this.state !== 'skill'
      && this.state !== 'deathblow' && this.state !== 'mikiri' && this.state !== 'kick' && this.counterWindow <= 0) {
      if (Math.floor(this.iframes / 3) % 2 === 0) a *= 0.35;
    }
    ctx.globalAlpha = a;

    const frame = this.senFrame(this.animClock / 60);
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
    this.sen.draw(ctx, frame, ix, iy);
    if (this.hurtFlash > 0 && this.hurtFlash % 2 === 0) this.sen.draw(ctx, frame, ix, iy, '#fff3e0');

    // posture bar over the head (grows from the centre; red as it nears a guard break)
    if (this.posture > 1 && this.state !== 'dead') {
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
        if (i > 0) { while (ang - prevA > Math.PI) ang -= Math.PI * 2; while (ang - prevA < -Math.PI) ang += Math.PI * 2; }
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
      // a clean crescent of light: soft wide glow, then a bright core that thins toward the tail
      const heavy = this.atk?.heavy || this.state === 'skill';
      ctx.globalAlpha = a * 0.35;
      ctx.fillStyle = heavy ? '#ffd9a0' : '#fff4dc';
      ribbon(1);
      ctx.globalAlpha = a * 0.92;
      ctx.fillStyle = heavy ? '#fff1d6' : '#fffaf0';
      ribbon(0.55);
      ctx.globalAlpha = a;
      if (this.atk?.heavy && this.state === 'attack') {
        ctx.strokeStyle = VERMILION;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        tr.forEach((p, i) => (i === 0 ? ctx.moveTo(p.tip.x, p.tip.y) : ctx.lineTo(p.tip.x, p.tip.y)));
        ctx.stroke();
      }
    }

    // perfect-window glint on the blade while guarding
    if (this.state === 'parry' && this.parryWindow() === 'perfect') {
      const tip = this.toWorld(this.joints.swordTip);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(tip.x + ix, tip.y + iy, 0, tip.x + ix, tip.y + iy, 12);
      g.addColorStop(0, 'rgba(255,240,200,0.9)');
      g.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = g;
      ctx.fillRect(tip.x + ix - 12, tip.y + iy - 12, 24, 24);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
