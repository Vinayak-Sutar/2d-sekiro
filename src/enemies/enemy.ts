import { Rect, Vec, approach, clamp } from '../core/math';
import { Body, lineOfSight, moveX, moveY, onGround, MOVE_LAND } from '../physics/collide';
import { Hitbox, Perilous, hitbox } from '../combat/hitbox';
import { sfx } from '../core/audio';
import { INK, VERMILION, GOLD } from '../render/particles';
import { Ring } from '../render/fx';
import { T } from '../tuning';
import { drawPromptLine } from '../ui/prompts';
import { drawPerilBadge, drawPerilGround, perilCap, perilRgb } from '../ui/perilCue';
import type { World } from '../world';

export const DT = 1 / 60;
export type HitResult = 'hit' | 'blocked' | 'deflected' | 'immune' | 'pogo';

/** Colour helper used by enemy drawing: everything turns pale during the hit flash. */
export type Col = (c: string) => string;

export abstract class Enemy implements Body {
  vx = 0; vy = 0;
  px: number; py: number;
  x: number; y: number;
  facing = -1;
  state = 'idle';
  t = 0;
  hp: number;
  flash = 0;
  dead = false;
  removed = false;
  deathT = 0;
  gravity = true;
  grounded = false;
  kbResist = 0;
  poise = 0;
  poiseMax = 30;
  isBoss = false;
  invuln = false;
  /** Static pogo targets etc. never block the way or count as threats. */
  passive = false;
  /** Down-strikes bounce off it, and air attacks above it auto-aim down. */
  pogoTarget = false;
  atkSet = new Set<unknown>();
  /**
   * Parry telegraph. While in \`cueState\`, the attack lands at frame \`cueHit\`. Every parryable attack in
   * the game follows one rule: glint + windup sound exactly T.parryCueLead frames before contact, and a
   * ring that closes on the blade at the moment of contact. Learn the beat once, parry anything.
   */
  cueState = '';
  cueHit = 0;
  cueLead = 20;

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
  /** Health damage taken from ordinary hits. Duelists shrug off chip: win by posture, not by trading. */
  vitalityMult = 1;
  /** Scales the share of posture a Mikiri or jump-kick takes (bosses shrug off more). */
  answerPostureMult = 1;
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
  /** Raise the peril / posture marks above tall heads and hats. */
  markLift = 0;
  name = 'Enemy';
  /** Flesh and blood (false for constructs: posts, lanterns, the bronze Sentinel). */
  bleeds = true;
  qiDrop = 0.5;
  readonly spawnX: number;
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
    if (this.perilous && this.perilousT < 900) {
      this.perilHops++;
      // an interrupted or finished attack stops being perilous at once (a sweep keeps a moment for a late kick)
      if (s === 'stagger' || s === 'flinch' || s === 'broken' || s === 'guard') this.perilousT = 999;
      else if (this.perilHops >= 2) this.perilousT = this.perilous === 'sweep' ? Math.max(this.perilousT, T.kickUntil - 14) : 999;
    }
  }

  /** A perilous attack is coming or landing: the matching answer works now. */
  perilLive(): boolean {
    return !this.dead && this.perilous !== null && this.perilousT <= perilCap(this.perilous);
  }

  // ───────────────────────── awareness
  /** Has not noticed Sen: open to a silent kill from behind or above. */
  get unaware(): boolean { return this.stalkable && !this.dead && this.state === 'idle'; }

  /** Clear view of Sen (both ways of facing). */
  private hasView(w: World): boolean {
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
    if (front && adx < range && this.distY(w) < dy && this.hasView(w)) {
      const near = 1 - adx / range;
      rate = (0.026 + 0.16 * near * near) * (p.sneaking ? 0.5 : 1);
    } else if (adx < T.hearRange && this.distY(w) < 56) {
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
    this.alarm(w);
    this.setState(this.recoverState());
  }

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
    if (this.dead) {
      this.deathT++;
      this.vx *= 0.9;
      this.physics(w);
      if (this.deathT > 45) this.removed = true;
      return;
    }
    this.fresh = false;
    if (this.seized > 0) { this.seized--; this.vx = 0; this.physics(w); return; }
    this.tickPosture(w);
    this.tickLost(w);
    this.noticeT++;
    if (this.state === 'broken') this.vx *= 0.85;
    else if (this.state === 'guard' && !this.ownGuardState) this.guardThink(w);
    else this.think(w);
    if (this.state === this.cueState && this.t === this.cueHit - this.cueLead) sfx.play('windup');
    this.physics(w);
    if (!this.fresh) this.t++;
  }

  physics(w: World) {
    if (this.gravity) this.vy = Math.min(this.vy + 1750 * DT, 620);
    // grounded foes don't walk (or get pushed) off a deep drop; steps and stairs are fine
    if (this.gravity && this.grounded && this.vx !== 0) {
      const ahead = this.cx + Math.sign(this.vx) * (this.w / 2 + 3);
      let floor = false;
      for (let dy = 4; dy <= 100 && !floor; dy += 12) floor = w.map.solidAt(ahead, this.feetY + dy) || w.map.standableAt(ahead, this.feetY + dy);
      if (!floor) this.vx = 0;
    }
    if (moveX(w.map, this, this.vx * DT)) this.vx = 0;
    if (this.gravity) {
      const r = moveY(w.map, this, this.vy * DT);
      if (r !== 0) this.vy = 0;
      this.grounded = r === MOVE_LAND || onGround(w.map, this);
      if (this.grounded) this.vx = approach(this.vx, 0, 900 * DT);
    } else {
      moveY(w.map, this, this.vy * DT);
    }
  }

  abstract think(w: World): void;
  abstract drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World): void;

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

  /** Declare that the windup state \`state\` lands its blow at frame \`hitT\`. */
  telegraph(state: string, hitT: number) {
    this.cueState = state;
    this.cueHit = hitT;
    this.cueLead = Math.max(6, Math.min(T.parryCueLead, hitT - 2));
  }

  /** 0..1 progress from the cue to contact, or -1 outside the cue. */
  cueProgress(): number {
    if (this.state !== this.cueState) return -1;
    const toHit = this.cueHit - this.t;
    if (toHit > this.cueLead || toHit < 0) return -1;
    return 1 - toHit / this.cueLead;
  }

  /** Glint flare + closing timing ring at the blade tip (call inside drawBody, in its local space). */
  drawCue(ctx: CanvasRenderingContext2D, x: number, y: number) {
    const k = this.cueProgress();
    if (k < 0) return;
    this.drawGlint(ctx, x, y, Math.max(0, 1 - k * 2.4) * 1.15);
    const r = 4 + 22 * (1 - k);
    ctx.save();
    ctx.globalAlpha = 0.25 + 0.6 * k;
    ctx.strokeStyle = '#fff1d6';
    ctx.lineWidth = 0.8 + 1.4 * k;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** Called when Sen perfect-deflects one of our attacks. Deflects are how posture is won. */
  onParried(w: World, hb?: Hitbox) {
    this.addPosture(w, (hb?.damage ?? 15) * T.enemyDeflectPostureMult);
    if (this.state !== 'broken' && this.deflectStagger > 0) this.stagger(this.deflectStagger);
  }

  // ───────────────────────── posture
  private tickPosture(_w: World) {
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
    if (this.postureT > T.enemyPostureDelay && this.posture > 0) {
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
    sfx.play(kind === 'thrust' ? 'warnThrust' : kind === 'sweep' ? 'warnSweep' : 'redWarn');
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
    const ambush = this.unaware;
    // Guard / deflect: hits from the front, in a neutral state, against an enemy that knows how.
    // Each hit in a quick flurry raises the odds, so spam meets a wall and then a deflect.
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
        this.addPosture(w, hb.damage * T.guardedPostureMult);
        if (this.state !== 'broken') this.onBlocked(w);
        return 'blocked';
      }
    }
    this.hitStreak++;
    this.hitStreakT = 0;
    const mult = this.state === 'stagger' || this.state === 'broken' ? 1.5 : ambush ? T.ambushMult : 1;
    if (ambush) this.notice(w);
    const bare = this.state === 'broken' || (this.state === 'stagger' && !this.staggerKeepsVitality);
    this.hp -= hb.damage * mult * (bare ? 1 : this.vitalityMult);
    if (hb.kind !== 'pogo' || this.state !== 'broken') this.addPosture(w, hb.damage * T.hitPostureMult);
    this.flash = 6;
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
    return 'hit';
  }

  onPoiseBreak(_w: World) { this.setState('flinch'); }

  die(w: World) {
    this.dead = true;
    this.deathT = 0;
    this.hp = 0;
    const c = this.center();
    if (this.bleeds) {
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
    w.fx.push(new Ring(c.x, c.y, 6, 60, 0.4, '#16120f', 4));
    w.camera.addTrauma(0.25);
    if (this.qiDrop > 0) {
      w.particles.qi(c.x, c.y, 8, () => w.player.center());
      w.player.gainQi(this.qiDrop);
    }
  }

  draw(ctx: CanvasRenderingContext2D, alpha: number, w: World) {
    const ix = (this.px - this.x) * (1 - alpha), iy = (this.py - this.y) * (1 - alpha);
    const fx = this.cx + ix, fy = this.feetY + iy;
    const flashing = this.flash > 0 && this.flash % 2 === 0;
    const c: Col = flashing ? () => '#fbf4e2' : (col) => col;
    if (this.dead) {
      ctx.globalAlpha = Math.max(0, 1 - this.deathT / 45);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(1 + this.deathT * 0.004, 1 - this.deathT * 0.01);
      ctx.translate(-fx, -fy);
      this.drawBody(ctx, fx, fy, () => INK, w);
      ctx.restore();
      ctx.globalAlpha = 1;
      return;
    }
    drawPerilGround(ctx, this, fx, fy);
    this.drawBody(ctx, fx, fy, c, w);
    this.drawSekiroMarks(ctx, fx, this.y + iy - this.markLift, w);
    if (this.state === 'stagger') {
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
    if (!this.unaware) return;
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
    if (this.passive) return;
    if (this.perilLive() && this.perilHops < 2) drawPerilBadge(ctx, fx, top - 24, this.perilous!, this.perilousT, this.perilHit, this.facing);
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

  /** Glint telegraph star (parryable attack incoming). */
  drawGlint(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, color = '#fff6d8') {
    if (k <= 0) return;
    const s = 9 * k;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - s, y); ctx.lineTo(x - s * 0.15, y - s * 0.15); ctx.lineTo(x, y - s);
    ctx.lineTo(x + s * 0.15, y - s * 0.15); ctx.lineTo(x + s, y); ctx.lineTo(x + s * 0.15, y + s * 0.15);
    ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.15, y + s * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
