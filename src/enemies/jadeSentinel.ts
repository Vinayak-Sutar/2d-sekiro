import { clamp, rand, vrot } from '../core/math';
import { sfx } from '../core/audio';
import { T } from '../tuning';
import { input } from '../core/input';
import { Hitbox } from '../combat/hitbox';
import { BurstLines, Ring, SlashArc, TextPop } from '../render/fx';
import { CREAM, GOLD, INK, JADE } from '../render/particles';
import { blob, limb, poly, stroke } from '../render/inkBrush';
import { Col, Enemy, HitResult } from './enemy';
import { Projectile } from './projectile';
import type { World } from '../world';

type Move = 'combo' | 'leap' | 'orbs' | 'shock' | 'approach';

/**
 * Jade Sentinel — warden of the Mist Gate. The final exam.
 * Phase 1: glint slashes chained into a red lunge, leap slam.
 * Phase 2 (≤50%): jade orb volleys and an unblockable ground shockwave you must jump.
 * Posture duel: deflects fill its posture; a break opens a Deathblow. Two Deathblows end it
 * (the first cracks the jade into phase 2). It guards and deflects careless spam.
 */
export class JadeSentinel extends Enemy {
  phase = 1;
  cd = 40;
  lastMove: Move | null = null;
  repeat = 0;
  awake = false;
  shotIdx = 0;
  constructor(x: number, y: number) {
    super(x, y, 40, 74, 720);
    this.name = 'Jade Sentinel';
    this.bleeds = false;
    this.isBoss = true;
    this.kbResist = 0.9;
    this.poiseMax = 99999;
    this.invuln = true;
    this.state = 'dormant';
    this.qiDrop = 0;
    this.vitalityMult = 0.6;
    this.postureMax = 200;
    this.postureRegen = 22;
    this.deflectStagger = 0;
    this.guardSkill = 0.28;
    this.deflectSkill = 0.3;
    this.guardStates = ['idle', 'walk', 'guard'];
  }

  get speed() { return this.phase === 2 ? 1.25 : 1; }
  /** windup length scaled by phase */
  wl(f: number) { return Math.round(this.phase === 2 ? f * 0.8 : f); }

  wake() {
    this.awake = true;
    this.setState('intro');
  }

  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.state === 'dormant' || this.state === 'intro' || this.state === 'roar') return 'immune';
    const r = super.receiveHit(hb, w);
    if (r === 'hit' && this.phase === 1 && this.hp <= this.maxHp / 2 && !this.dead) {
      this.phase = 2;
      this.setState('roar');
    }
    return r;
  }

  onParried(w: World, hb?: Hitbox) {
    w.particles.sparks(this.cx, this.cy - 10, 10, JADE, 0, Math.PI * 2, 300);
    super.onParried(w, hb);
  }

  recoverState() { return 'idle'; }
  brokenLen() { return 160; }
  /** Deathblow marks left (Sekiro-style lives). */
  get marks() { return this.phase === 1 ? 2 : 1; }

  deathblow(w: World) {
    if (this.phase === 1) {
      // first Deathblow: the jade cracks; it rises again, faster
      this.phase = 2;
      this.hp = Math.min(this.hp, this.maxHp / 2);
      this.posture = 0;
      this.setState('roar');
      w.fx.push(new TextPop(this.cx, this.y - 20, 'One mark remains', GOLD, 10, 1.4));
      return;
    }
    super.deathblow(w);
  }

  /** Deflected Sen's swing: answer at once with the second cut of its string. */
  onDeflectSen(_w: World) {
    this.newAttack();
    this.setState('c2w');
  }

  stagger(frames: number) {
    this.setState('stagger');
    this.staggerFrames = frames;
    this.vx = -this.facing * 80;
  }

  die(w: World) {
    super.die(w);
    w.time.slowmo(1.4, 0.2);
    w.screenFlash('#fff6e0', 0.6);
    w.fx.push(new BurstLines(this.cx, this.cy, 28, 20, 200, 0.8, INK));
    w.fx.push(new Ring(this.cx, this.cy, 10, 220, 0.9, INK, 8));
    w.particles.ink(this.cx, this.cy, 0, -1, 60, INK, 500);
    w.particles.embers(this.cx, this.cy, 40, JADE, 200);
    w.camera.addTrauma(1);
    input.rumble(600, 1, 1);
    w.onBossDefeated();
  }

  private choose(w: World): string {
    const adx = this.distX(w);
    const opts: [Move, number][] = adx < 120
      ? [['combo', 3], ['leap', 1], ['shock', this.phase === 2 ? 1.6 : 0]]
      : [['leap', 2], ['approach', 2.2], ['orbs', this.phase === 2 ? 2.2 : 0], ['shock', this.phase === 2 ? 1 : 0]];
    const pool = opts.filter(([m, wgt]) => wgt > 0 && !(m === this.lastMove && this.repeat >= 1));
    let total = pool.reduce((a, [, x]) => a + x, 0), r = Math.random() * total;
    let move: Move = pool[0][0];
    for (const [m, x] of pool) { if ((r -= x) <= 0) { move = m; break; } }
    this.repeat = move === this.lastMove ? this.repeat + 1 : 0;
    this.lastMove = move;
    void total;
    switch (move) {
      case 'combo': return 'c1w';
      case 'leap': return 'leapW';
      case 'orbs': return 'orbW';
      case 'shock': return 'shockW';
      default: return 'walk';
    }
  }

  think(w: World) {
    const p = w.player;
    const adx = this.distX(w);
    switch (this.state) {
      case 'dormant':
        this.vx = 0;
        return;
      case 'intro':
        this.invuln = true;
        if (this.t === 20) { sfx.play('roar'); w.camera.addTrauma(0.5); w.fx.push(new Ring(this.cx, this.cy - 20, 10, 140, 0.6, JADE, 5)); }
        if (this.t >= 100) { this.invuln = false; this.setState('idle'); }
        return;
      case 'roar':
        this.vx = 0;
        if (this.t === 1) {
          sfx.play('roar');
          w.camera.addTrauma(0.7);
          w.screenFlash('#c8372d', 0.3);
          w.fx.push(new Ring(this.cx, this.cy, 10, 180, 0.7, '#c8372d', 6));
          w.fx.push(new TextPop(this.cx, this.y - 10, 'The jade cracks…', '#ff7a55', 11, 1.4));
          const dir = Math.sign(p.cx - this.cx) || 1;
          if (Math.abs(p.cx - this.cx) < 140) { p.vx = dir * 360; p.vy = -200; }
        }
        if (this.t >= 80) { this.cd = 20; this.setState('idle'); }
        return;
      case 'idle':
        this.facePlayer(w);
        this.vx = 0;
        if (--this.cd <= 0 && p.state !== 'dead') { this.newAttack(); this.setState(this.choose(w)); }
        return;
      case 'walk':
        this.facePlayer(w);
        this.vx = this.facing * 90 * this.speed;
        if (adx < 100 || this.t > 70) { this.cd = 6; this.setState('idle'); }
        return;
      case 'c1w':
        this.vx = 0;
        if (this.t < 6) this.facePlayer(w);
        if (this.t === 0) this.telegraph('c1w', this.wl(22) + 1);
        if (this.t >= this.wl(22)) this.setState('c1');
        return;
      case 'c1':
        this.slash(w, 0);
        if (this.t >= 6) { this.newAttack(); this.setState('c2w'); }
        return;
      case 'c2w':
        this.vx = 0;
        if (this.t < 4) this.facePlayer(w);
        if (this.t === 0) this.telegraph('c2w', this.wl(16) + 1);
        if (this.t >= this.wl(16)) this.setState('c2');
        return;
      case 'c2':
        this.slash(w, 1);
        if (this.t >= 6) { this.newAttack(); this.setState(Math.random() < 0.75 ? 'thrustW' : 'recover'); }
        return;
      case 'thrustW':
        this.vx = -this.facing * 15;
        if (this.t === 0) { this.announcePerilous('thrust', this.wl(T.perilWindup - 4)); this.facePlayer(w); }
        if (this.t >= this.wl(T.perilWindup - 4)) this.setState('thrust');
        return;
      case 'thrust':
        this.vx = this.facing * 430 * this.speed;
        this.emit(w, -4, -46, 64, 30, { damage: 26, unblockable: true, perilous: 'thrust', kind: 'thrust', kbx: this.facing * 300, kby: -150, shake: 0.3 });
        if (this.t % 2 === 0) w.particles.dust(this.cx, this.feetY, 2, -this.facing);
        if (this.t >= 14) { this.vx = this.facing * 80; this.setState('recover'); }
        return;
      case 'leapW':
        this.vx = 0;
        this.facePlayer(w);
        if (this.t === this.wl(12)) sfx.play('windup');
        if (this.t >= this.wl(24)) {
          this.vy = -660;
          this.vx = clamp((p.cx - this.cx) / 0.75, -420, 420);
          this.grounded = false;
          sfx.play('jump');
          w.particles.dust(this.cx, this.feetY, 10);
          this.setState('leap');
        }
        return;
      case 'leap':
        if (this.t > 4 && this.grounded) {
          sfx.play('slam');
          w.camera.addTrauma(0.5);
          w.fx.push(new Ring(this.cx, this.feetY - 4, 8, 80, 0.35, CREAM, 4));
          w.particles.stones(this.cx, this.feetY - 2, 14, '#2a3a33');
          w.particles.dust(this.cx, this.feetY, 14);
          this.newAttack();
          this.setState('slam');
        }
        return;
      case 'slam':
        this.vx = 0;
        if (this.t < 6) this.emit(w, -56, -40, 112, 42, { damage: 24, kbx: 0, kby: -250, shake: 0.3 });
        if (this.t >= 6) this.setState('recover');
        return;
      case 'orbW':
        this.vx = 0;
        this.facePlayer(w);
        if (this.t === 0) sfx.play('windup', 0.8);
        if (this.t >= this.wl(30)) { this.shotIdx = 0; this.setState('orbs'); }
        return;
      case 'orbs':
        if (this.t % 6 === 0 && this.shotIdx < 5) {
          const base = Math.atan2(p.cy - (this.y + 16), p.cx - this.cx);
          const a = base + (this.shotIdx - 2) * 0.2;
          w.projectiles.push(new Projectile('jadeOrb', this.cx + Math.cos(a) * 18, this.y + 16 + Math.sin(a) * 18, Math.cos(a) * 235, Math.sin(a) * 235, 'enemy', 16, this, 6, 260));
          sfx.play('shoot', 0.8);
          this.shotIdx++;
        }
        if (this.t >= 34) this.setState('recover');
        return;
      case 'shockW':
        this.vx = 0;
        if (this.t === 0) this.announcePerilous('sweep', this.wl(T.perilWindup - 4));
        if (this.t >= this.wl(T.perilWindup - 4)) {
          sfx.play('slam');
          sfx.play('ripple', 0.7);
          w.camera.addTrauma(0.6);
          for (const d of [-1, 1]) {
            const s = new Projectile('shock', this.cx + d * 20, this.feetY - 10, d * 330, 0, 'enemy', 22, this, 12, 220);
            s.gy = this.feetY; s.unblockable = true; s.parryable = false; s.perilous = 'sweep'; s.maxDist = 900;
            w.projectiles.push(s);
          }
          this.newAttack();
          this.emit(w, -40, -30, 80, 32, { damage: 20, unblockable: true, parryable: false, perilous: 'sweep', kind: 'slam' });
          this.setState('recover');
        }
        return;
      case 'recover':
        this.vx *= 0.85;
        if (this.t >= (this.phase === 2 ? 30 : 42)) { this.cd = this.phase === 2 ? 10 + rand(0, 20) : 24 + rand(0, 30); this.setState('idle'); }
        return;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 20; this.setState('idle'); }
        return;
    }
  }

  private slash(w: World, idx: number) {
    if (this.t === 0) {
      this.vx = this.facing * 120;
      sfx.play('swishHeavy', 0.8);
      const up = idx === 0;
      const a0 = this.facing > 0 ? (up ? -2.2 : 1.2) : (up ? -0.94 : 1.94);
      const a1 = this.facing > 0 ? (up ? 0.8 : -1.4) : (up ? -3.94 : -1.74);
      w.fx.push(new SlashArc(this.cx + this.facing * 14, this.feetY - 40, 44, a0, a1, 12, 0.2, '#d9f2e8', INK));
    }
    if (this.t < 6) this.emit(w, -10, -64, 84, 60, { damage: 22, kbx: this.facing * 240, hitstop: 6, shake: 0.25 });
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const s = this.state, t = this.t;
    const dormant = s === 'dormant';
    if (s === 'thrustW' || s === 'thrust' || s === 'shockW') this.drawRedAura(ctx, fx, fy, Math.min(1, t / 10), w);

    let glaive = 1.2, lean = 0.05, crouch = 0, kneel = dormant ? 1 : 0;
    if (s === 'intro') kneel = Math.max(0, 1 - t / 60);
    if (s === 'c1w') { const k = Math.min(1, t / 10); glaive = 1.2 - 3.6 * k; lean = -0.15 * k; }
    else if (s === 'c1') { glaive = 0.9; lean = 0.3; }
    else if (s === 'c2w') { glaive = 1.9; lean = 0.25; }
    else if (s === 'c2') { glaive = -1.3; lean = 0.1; }
    else if (s === 'thrustW') { glaive = Math.PI - 0.1; lean = -0.2; crouch = 6; }
    else if (s === 'thrust') { glaive = 0; lean = 0.5; crouch = 4; }
    else if (s === 'leapW' || s === 'shockW') { glaive = -1.7; crouch = 10 * Math.min(1, t / 12); }
    else if (s === 'leap') { glaive = -1.9; }
    else if (s === 'slam') { glaive = 1.5; crouch = 12; lean = 0.5; }
    else if (s === 'orbW' || s === 'orbs') { glaive = -1.2; lean = -0.1; }
    else if (s === 'recover') { glaive = 1.35; lean = 0.25; crouch = 3; }
    else if (s === 'stagger' || s === 'broken') { glaive = 1.6; lean = 0.6; crouch = 16; kneel = s === 'broken' ? 0.9 : 0.7; }
    else if (s === 'guard') { glaive = -0.25; lean = -0.12; crouch = 4; }
    else if (s === 'roar') { glaive = -2.4; lean = -0.35; }

    // halo
    const hx = fx - this.facing * 3, hy = fy - 70 + crouch + kneel * 14;
    ctx.save();
    ctx.globalAlpha = dormant ? 0.35 : 1;
    ctx.strokeStyle = c('#16120f');
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(hx, hy, 17, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = c(this.phase === 2 ? '#e0603a' : '#d9a441');
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hx, hy, 17, 0, Math.PI * 2); ctx.stroke();
    const spin = w.frame * (this.phase === 2 ? 0.06 : 0.02);
    for (let i = 0; i < 6; i++) {
      const a = spin + (i / 6) * Math.PI * 2;
      blob(ctx, hx + Math.cos(a) * 17, hy + Math.sin(a) * 17, 2.4, 2.4, 0, c(JADE), 160 + i, 0.2, 8);
    }
    ctx.restore();

    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(this.facing, 1);
    if (dormant) ctx.globalAlpha = 0.85;
    const hip = { x: 0, y: -32 + crouch + kneel * 14 };
    const walk = Math.abs(this.vx) > 10 && this.grounded ? Math.sin(w.frame * 0.2) : 0;
    // legs (bronze greaves)
    const kB = { x: -7 - walk * 4, y: -16 + kneel * 10 }, kF = { x: 8 + walk * 4, y: -17 + kneel * 4 };
    limb(ctx, hip, kB, 8, 7, c('#2b241f'), 170); limb(ctx, kB, { x: -9 - walk * 5 - kneel * 8, y: 0 }, 7, 5.5, c('#2b241f'), 171);
    limb(ctx, hip, kF, 8, 7, c('#16120f'), 172); limb(ctx, kF, { x: 9 + walk * 5, y: 0 }, 7, 5.5, c('#16120f'), 173);
    stroke(ctx, [{ x: kF.x - 1, y: kF.y + 2 }, { x: kF.x + 1, y: kF.y + 10 }], 4, 3, c('#8c6a35'), 174, 0.3, 0);

    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    // robe skirt
    poly(ctx, [{ x: -13, y: 4 }, { x: -10, y: -8 }, { x: 11, y: -8 }, { x: 14, y: 6 }, { x: 4, y: 10 }, { x: -4, y: 9 }], c('#16120f'), 175, 0.5);
    // torso
    stroke(ctx, [{ x: 0, y: -4 }, { x: 1, y: -18 }, { x: 2, y: -30 }], 20, 24, c('#16120f'), 176);
    poly(ctx, [{ x: -6, y: -26 }, { x: 9, y: -26 }, { x: 7, y: -12 }, { x: -4, y: -12 }], c('#3f6f60'), 177, 0.4);
    poly(ctx, [{ x: -3, y: -24 }, { x: 6, y: -24 }, { x: 5, y: -15 }, { x: -2, y: -15 }], c(JADE), 178, 0.3);
    if (this.phase === 2) {
      stroke(ctx, [{ x: -2, y: -24 }, { x: 2, y: -19 }, { x: 0, y: -15 }], 1.4, 0.8, c('#ff6a3a'), 179, 0.3, 0);
      stroke(ctx, [{ x: 5, y: -24 }, { x: 3, y: -20 }], 1.2, 0.6, c('#ff6a3a'), 180, 0.3, 0);
    }
    // pauldrons
    blob(ctx, -7, -30, 7, 5, -0.3, c('#8c6a35'), 181);
    blob(ctx, 10, -30, 7, 5, 0.3, c('#8c6a35'), 182);
    // head: jade mask
    blob(ctx, 3, -40, 7.5, 8.5, 0, c('#16120f'), 183);
    blob(ctx, 5, -40, 5.5, 7, 0, c(dormant ? '#7f9e92' : '#a8d8c6'), 184, 0.3);
    const eye = this.phase === 2 ? '#ff4a2a' : dormant ? '#3a4a44' : '#16120f';
    stroke(ctx, [{ x: 4, y: -42 }, { x: 9, y: -41.5 }], 1.6, 1.2, c(eye), 185, 0.15, 0);
    poly(ctx, [{ x: -1, y: -47 }, { x: 4, y: -54 }, { x: 9, y: -47 }], c('#8c6a35'), 186);
    // glaive arm
    const sh = { x: 6, y: -28 };
    const gd = vrot({ x: 1, y: 0 }, glaive - lean);
    const hand = { x: sh.x + gd.x * 10, y: sh.y + gd.y * 10 + 4 };
    limb(ctx, sh, hand, 6, 5, c('#16120f'), 187);
    const butt = { x: hand.x - gd.x * 22, y: hand.y - gd.y * 22 };
    const head = { x: hand.x + gd.x * 34, y: hand.y + gd.y * 34 };
    stroke(ctx, [butt, hand, head], 2.6, 2.6, c('#3a2c20'), 188, 0.2, 0);
    const n = { x: -gd.y, y: gd.x };
    const bt = { x: head.x + gd.x * 22, y: head.y + gd.y * 22 };
    poly(ctx, [
      { x: head.x - n.x * 1.5, y: head.y - n.y * 1.5 },
      { x: head.x + gd.x * 10 - n.x * 6, y: head.y + gd.y * 10 - n.y * 6 },
      bt,
      { x: head.x + gd.x * 8 + n.x * 2.5, y: head.y + gd.y * 8 + n.y * 2.5 },
    ], c('#16120f'), 189, 0.3);
    poly(ctx, [
      { x: head.x + gd.x * 1 - n.x * 0.5, y: head.y + gd.y * 1 - n.y * 0.5 },
      { x: head.x + gd.x * 10 - n.x * 4.5, y: head.y + gd.y * 10 - n.y * 4.5 },
      { x: bt.x - gd.x * 2, y: bt.y - gd.y * 2 },
      { x: head.x + gd.x * 8 + n.x * 1.2, y: head.y + gd.y * 8 + n.y * 1.2 },
    ], c('#e6f2ec'), 190, 0.2);
    blob(ctx, head.x, head.y, 2.6, 2.6, 0, c('#d9a441'), 191, 0.2, 8);
    if (s === 'c1w' || s === 'c2w') this.drawCue(ctx, bt.x, bt.y);
    else if (s === 'leapW' && t >= this.wl(8) && t <= this.wl(20)) this.drawGlint(ctx, bt.x, bt.y, 1 - Math.abs(t - this.wl(14)) / 6);
    ctx.restore();
    ctx.restore();
  }
}
