import { rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { T } from '../tuning';
import { Hitbox } from '../combat/hitbox';
import { BurstLines, Ring, SlashArc, TextPop } from '../render/fx';
import { GOLD, INK } from '../render/particles';
import { blob, poly, stroke } from '../render/inkBrush';
import { Col, HitResult } from './enemy';
import { Ronin } from './ronin';
import type { World } from '../world';

type Move = 'combo' | 'long' | 'feint' | 'thrust' | 'sweep' | 'iai';

/**
 * Kagerō, the Masterless Blade: mini-boss. A Ronin who has mastered the duel, waiting in the Sunken Dojo.
 *
 * He keeps the Ronin's three-cut string (the rhythm you already learned) and builds on it:
 * - **Long string:** the same three cuts, then a rising fourth and a coiled, heavy fifth.
 *   Deflecting the last cut of either string staggers him.
 * - **Feint:** he coils as for the first cut, then hops back and lunges with a 危 thrust (Mikiri it).
 * - **Iai flash-step:** sheathes, a glint at the hilt, then crosses the room in one draw cut. Deflect it
 *   for a big posture hit.
 * - Perilous thrust and sweep as before.
 *
 * Two Deathblow marks, as in Sekiro. The first one brings him back on one knee, then in phase 2:
 * - faster windups and embers on the blade;
 * - a 危 thrust can break off the middle of a string;
 * - a rising cut follows the sweep to catch a careless jump.
 * Running his vitality to zero opens a Deathblow; it never kills him outright.
 */
export class Kagero extends Ronin {
  phase = 1;
  engaged = false;
  ext = false;
  private finalBlow = false;
  private lastMove: Move | null = null;

  constructor(x: number, y: number) {
    super(x, y);
    // a little taller and broader than the Ronin
    this.w = 22; this.h = 47;
    this.x = x - this.w / 2; this.y = y - this.h;
    this.px = this.x; this.py = this.y;
    this.maxHp = 240; this.hp = 240;
    this.name = 'Kagerō';
    this.isBoss = true;
    this.postureMax = 230;
    this.postureRegen = 21;
    this.answerPostureMult = 0.6;
    this.staggerKeepsVitality = true;
    this.vitalityMult = 0.4;
    this.guardSkill = 0.5;
    this.deflectSkill = 0.5;
    this.qiDrop = 3;
    this.stalkable = false; // he is waiting for you: no duel ends before it starts
    this.bodyScale = 1.12;
    this.reach = 1.2;
    this.bladeLen = 46;
    this.robe = '#241a16';
    this.collar = '#c9b48a';
    this.cord = '#e0602a';
    this.cueStates = ['c1w', 'c2w', 'c3w', 'cqw', 'c4w', 'c5w', 'feintW', 'upw'];
    this.setState('seated');
  }

  /** Deathblow marks left. */
  get marks() { return this.phase === 1 ? 2 : 1; }
  /** windup length, shorter in phase 2 */
  private wl(f: number) { return this.phase === 2 ? Math.round(f * 0.85) : f; }

  brokenLen() { return 150; }

  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.state === 'seated' || this.state === 'intro' || this.state === 'rise') return 'immune';
    return super.receiveHit(hb, w);
  }

  onParried(w: World, hb?: Hitbox) {
    const s = this.state;
    const finisher = (s === 'c3' && !this.ext) || s === 'c5';
    const iai = s === 'iai';
    w.particles.sparks(this.cx, this.cy - 10, 8, GOLD, 0, Math.PI * 2, 280);
    // skip the Ronin's own c3 check; posture as usual
    this.addPosture(w, (hb?.damage ?? 15) * T.enemyDeflectPostureMult);
    if (this.state === 'broken') return;
    if (finisher) this.stagger(32);
    else if (iai) { this.addPosture(w, 18); if (this.state !== 'broken') this.stagger(34); }
  }

  /** Vitality never kills him: it opens a Deathblow instead. */
  die(w: World) {
    if (!this.finalBlow) {
      this.hp = 1;
      if (this.state !== 'broken') this.postureBreak(w);
      return;
    }
    super.die(w);
    w.time.slowmo(1.2, 0.25);
    w.screenFlash('#fff6e0', 0.5);
    w.fx.push(new BurstLines(this.cx, this.cy, 24, 18, 180, 0.7, INK));
    w.fx.push(new Ring(this.cx, this.cy, 10, 180, 0.8, '#e0602a', 6));
    w.particles.embers(this.cx, this.cy, 36, '#ff8a4a', 200);
    w.camera.addTrauma(0.8);
    input.rumble(500, 1, 1);
    const p = w.player;
    p.hp = T.maxHp;
    w.fx.push(new TextPop(this.cx, this.y - 24, 'Kagerō has fallen', GOLD, 11, 2));
    w.duelDefeated = true;
    this.engaged = false;
  }

  deathblow(w: World) {
    if (this.phase === 1) {
      // first mark: he drops to one knee, then rises with the blade burning
      this.phase = 2;
      this.hp = this.maxHp;
      this.posture = 0;
      this.ext = false;
      this.setState('rise');
      this.vx = 0;
      this.eye = '#ff4a2a';
      this.bladeCol = '#ffd2a0';
      this.trail = '#ffb27a';
      w.fx.push(new TextPop(this.cx, this.y - 20, 'One mark remains', GOLD, 10, 1.4));
      return;
    }
    this.finalBlow = true;
    super.deathblow(w);
  }

  protected choose(w: World): string {
    const adx = this.distX(w), p2 = this.phase === 2;
    const opts: [Move, number][] = adx < 120
      ? [['combo', 2.4], ['long', p2 ? 1.8 : 0.9], ['feint', p2 ? 1.1 : 0.6], ['thrust', 0.8], ['sweep', 0.9], ['iai', 0.4]]
      : [['iai', 2], ['thrust', 1.4], ['combo', 0.6]];
    const pool = opts.filter(([m]) => m !== this.lastMove || m === 'combo');
    const total = pool.reduce((a, [, x]) => a + x, 0);
    let r = Math.random() * total, move: Move = pool[0][0];
    for (const [m, x] of pool) { if ((r -= x) <= 0) { move = m; break; } }
    this.lastMove = move;
    this.newAttack();
    this.ext = move === 'long';
    switch (move) {
      case 'combo': case 'long': return 'c1w';
      case 'feint': return 'feintW';
      case 'thrust': return 'thrustW';
      case 'sweep': return 'sweepW';
      case 'iai': return 'iaiW';
    }
  }

  private engage(w: World) {
    this.engaged = true;
    this.setState('intro');
    w.card = { title: 'Kagerō', sub: 'the Masterless Blade' };
    w.areaTitleT = 1;
    sfx.play('sheathe');
  }

  think(w: World) {
    const p = w.player;
    const adx = this.distX(w), ady = this.distY(w);
    // he fights only in his dojo: leave it and he lets you go
    if (this.engaged && this.state !== 'broken' && (adx > 520 || ady > 160 || p.state === 'dead')) {
      this.engaged = false;
      this.setState('idle');
    }
    if (this.phase === 2 && w.frame % 5 === 0) w.particles.embers(this.cx + this.facing * 14, this.cy - 4, 1, '#ff8a4a', 30);
    const step = this.phase === 2 ? 1.15 : 1;
    switch (this.state) {
      case 'seated':
        this.vx = 0;
        if (adx < 270 && ady < 60 && p.onGround && p.state !== 'dead') this.engage(w);
        break;
      case 'idle':
        this.vx = 0;
        if (adx < 270 && ady < 60 && p.state !== 'dead') { this.engaged = true; this.cd = 20; this.setState('stance'); }
        break;
      case 'intro':
        this.vx = 0;
        this.facePlayer(w);
        if (this.t === 34) { sfx.play('gate'); w.camera.addTrauma(0.25); }
        if (this.t >= 60) { this.cd = 30; this.setState('stance'); }
        break;
      case 'rise':
        this.vx = 0;
        this.facePlayer(w);
        if (this.t === 50) {
          sfx.play('roar', 0.6);
          w.fx.push(new Ring(this.cx, this.cy, 8, 90, 0.5, '#ff6a2a', 4));
          w.particles.embers(this.cx, this.cy, 24, '#ff8a4a', 160);
          w.camera.addTrauma(0.35);
        }
        if (this.t >= 80) { this.cd = 20; this.setState('stance'); }
        break;
      case 'stance': {
        this.facePlayer(w);
        this.sway += 0.04;
        const want = 92;
        if (adx > want + 24) this.vx = this.facing * 78 * step;
        else if (adx < want - 30) this.vx = -this.facing * 90 * step;
        else this.vx = Math.sin(this.sway) * 22;
        if (--this.cd <= 0 && ady < 60 && p.state !== 'dead') this.setState(this.choose(w));
        break;
      }
      // ── the string: the Ronin's three cuts, optionally extended to five
      case 'c1w': {
        const hit = this.wl(24);
        if (this.t === 0) this.telegraph('c1w', hit + 1);
        this.windStep(w, hit);
        if (this.t >= hit) this.setState('c1');
        break;
      }
      case 'c1':
        this.cut(w, 0, 16);
        if (this.t >= 6) { this.newAttack(); this.setState('c2w'); }
        break;
      case 'c2w': {
        const hit = this.wl(14);
        if (this.t === 0) this.telegraph('c2w', hit + 1);
        this.windStep(w, hit);
        if (this.t >= hit) this.setState('c2');
        break;
      }
      case 'c2':
        this.cut(w, 1, 16);
        if (this.t >= 6) {
          this.newAttack();
          this.delayed = Math.random() < (this.ext ? 0.25 : 0.5);
          // phase 2: the string can break off into a 危 thrust
          if (this.phase === 2 && !this.ext && Math.random() < 0.3) { this.facePlayer(w); this.setState('thrustW'); }
          else this.setState('c3w');
        }
        break;
      case 'c3w': {
        const hit = this.wl(this.delayed ? 44 : 22);
        if (this.t === 0) this.telegraph('c3w', hit + 1);
        this.windStep(w, hit);
        if (this.t >= hit) this.setState('c3');
        break;
      }
      case 'c3':
        this.cut(w, 2, 22);
        if (this.t >= 7) {
          if (this.ext) { this.newAttack(); this.facePlayer(w); this.setState('c4w'); }
          else { this.cd = 36 + rand(0, 26); this.setState('recover'); }
        }
        break;
      case 'c4w': {
        const hit = this.wl(12);
        if (this.t === 0) this.telegraph('c4w', hit + 1);
        this.windStep(w, hit);
        if (this.t >= hit) this.setState('c4');
        break;
      }
      case 'c4':
        this.cut(w, 1, 16);
        if (this.t >= 6) { this.newAttack(); this.delayed = Math.random() < 0.5; this.setState('c5w'); }
        break;
      case 'c5w': {
        // the coil: a long held overhead, sometimes longer still
        const hit = this.wl(this.delayed ? 46 : 28);
        if (this.t === 0) { this.telegraph('c5w', hit + 1); sfx.play('cloth', 0.7); }
        this.windStep(w, hit);
        if (this.t >= hit) this.setState('c5');
        break;
      }
      case 'c5':
        this.cut(w, 2, 26);
        if (this.t === 0) w.camera.addTrauma(0.15);
        if (this.t >= 8) { this.cd = 40 + rand(0, 26); this.setState('recover'); }
        break;
      case 'cqw': {
        const hit = this.wl(14);
        if (this.t === 0) this.telegraph('cqw', hit + 1);
        this.facePlayer(w);
        this.windStep(w, hit);
        if (this.t >= hit) this.setState('cq');
        break;
      }
      case 'cq':
        this.cut(w, 1, 18);
        if (this.t >= 6) { this.cd = 26 + rand(0, 20); this.setState('recover'); }
        break;
      // ── feint: coils like the first cut, then hops back into a 危 thrust
      case 'feintW':
        if (this.t === 0) this.telegraph('feintW', this.wl(24) + 1);
        this.vx = 0;
        if (this.t >= 13) {
          this.vx = -this.facing * 230;
          this.vy = -160;
          sfx.play('cloth');
          this.setState('thrustW');
        }
        break;
      case 'thrustW':
        if (this.grounded) this.vx = -this.facing * 14;
        if (this.t === 0) { this.announcePerilous('thrust', this.wl(T.perilWindup)); this.facePlayer(w); }
        if (this.t >= this.wl(T.perilWindup)) this.setState('thrust');
        break;
      case 'thrust':
        this.vx = this.facing * 440;
        this.emit(w, 0, -34, 54, 16, { damage: 26, unblockable: true, perilous: 'thrust', kind: 'thrust', kbx: this.facing * 280, kby: -80, shake: 0.25 });
        if (this.t % 2 === 0) w.particles.dust(this.cx, this.feetY, 1, -this.facing);
        if (this.t >= 12) { this.vx = this.facing * 60; this.cd = 36 + rand(0, 26); this.setState('recover'); }
        break;
      case 'sweepW':
        this.vx = 0;
        if (this.t === 0) { this.announcePerilous('sweep', this.wl(T.perilWindup - 4)); this.facePlayer(w); }
        if (this.t >= this.wl(T.perilWindup - 4)) this.setState('sweep');
        break;
      case 'sweep':
        if (this.t === 0) {
          sfx.play('swishHeavy', 0.9);
          this.vx = this.facing * 160;
          const a0 = this.facing > 0 ? Math.PI * 0.95 : 0.05, a1 = this.facing > 0 ? 0.15 : Math.PI * 0.85;
          w.fx.push(new SlashArc(this.cx, this.feetY - 6, 54, a0, a1, 7, 0.18, '#ffb3a0'));
        }
        if (this.t < 7) this.emit(w, -28, -14, 116, 14, { damage: 22, unblockable: true, parryable: false, perilous: 'sweep', kind: 'slash', kbx: this.facing * 160, kby: -220 });
        if (this.t >= 8) {
          // phase 2: catch the jump with a rising cut (deflect it in the air)
          if (this.phase === 2 && !p.onGround && adx < 140) { this.newAttack(); this.facePlayer(w); this.setState('upw'); }
          else { this.cd = 36 + rand(0, 26); this.setState('recover'); }
        }
        break;
      case 'upw': {
        const hit = 12;
        if (this.t === 0) this.telegraph('upw', hit + 1);
        this.vx = 0;
        if (this.t >= hit) this.setState('up');
        break;
      }
      case 'up':
        if (this.t === 0) {
          sfx.play('swishHeavy', 0.8);
          const a0 = this.facing > 0 ? 0.6 : Math.PI - 0.6, a1 = this.facing > 0 ? -1.9 : -Math.PI + 1.9;
          w.fx.push(new SlashArc(this.cx + this.facing * 10, this.feetY - 40, 46, a0, a1, 8, 0.18, this.trail));
          this.vy = -260;
        }
        if (this.t < 6) this.emit(w, -6, -112, 56, 100, { damage: 18, kbx: this.facing * 120, kby: -160, hitstop: 5 });
        if (this.t >= 10) { this.cd = 36 + rand(0, 20); this.setState('recover'); }
        break;
      // ── iai: sheathe, glint at the hilt, one flash-step draw cut across the room
      case 'iaiW': {
        const hit = this.wl(46);
        if (this.t === 0) { this.telegraph('iaiW', hit + 1); sfx.play('sheathe'); this.facePlayer(w); }
        this.vx = 0;
        if (this.t >= hit) this.setState('iai');
        break;
      }
      case 'iai':
        if (this.t === 0) {
          sfx.play('swishHeavy', 1);
          w.camera.addTrauma(0.2);
          // stop just past Sen rather than at the far wall
          this.iaiDist = Math.min(300, adx + 70);
        }
        this.vx = this.t < 7 ? this.facing * this.iaiDist * 8.6 : this.facing * 40;
        if (this.t < 7) {
          w.particles.embers(this.cx - this.facing * 10, this.cy - 6, 2, this.phase === 2 ? '#ff8a4a' : '#f3e7cc', 40);
          this.emit(w, -26, -40, 62, 34, { damage: 26, kbx: this.facing * 240, hitstop: 7, shake: 0.25 });
        }
        if (this.t === 6) {
          const a0 = this.facing > 0 ? Math.PI * 0.9 : 0.1, a1 = this.facing > 0 ? 0.1 : Math.PI * 0.9;
          w.fx.push(new SlashArc(this.cx - this.facing * 30, this.feetY - 28, 60, a0, a1, 6, 0.22, this.trail));
        }
        if (this.t >= 10) { this.cd = 30 + rand(0, 20); this.setState('iaiEnd'); }
        break;
      case 'iaiEnd':
        // slowly re-sheathes: the opening after the draw
        this.vx *= 0.8;
        if (this.t === 30) sfx.play('sheathe', 0.6);
        if (this.t >= 46) this.setState('stance');
        break;
      case 'recover':
        this.vx *= 0.85;
        if (this.t >= (this.phase === 2 ? 32 : 40)) this.setState('stance');
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 20; this.setState('stance'); }
        break;
    }
  }
  private iaiDist = 200;

  protected poseFor(s: string, t: number, set: (blade: number, lean: number, hx: number, hy: number, crouch: number) => void): boolean {
    const wind = (k: number) => set(-0.55 - 2.2 * k, -0.15 * k, 9 - 12 * k, -2 - 9 * k, 2 + 2 * k);
    switch (s) {
      case 'seated': set(2.75, 0.05, 2, 8, 13); return true;
      case 'intro': if (t < 30) { set(2.75, 0.05, 2, 8, 13 - (t > 20 ? (t - 20) : 0)); return true; } return false;
      case 'rise': if (t < 50) { set(1.6, 0.6, 6, 10, 12); return true; } return false;
      case 'feintW': wind(Math.min(1, t / 9)); return true;
      case 'c4w': { const k = Math.min(1, t / 5); set(0.8 + 1.6 * k, -0.15 * k, 9 - 12 * k, 4, 2 + 2 * k); return true; }
      case 'c4': set(-1.6, 0.25, 11, -8, 3); return true;
      case 'c5w': { const k = Math.min(1, t / 10); set(-0.55 - 2.5 * k, -0.2 * k, 9 - 13 * k, -2 - 11 * k, 2 + 3 * k); return true; }
      case 'c5': set(0.9, 0.5, 13, 4, 6); return true;
      case 'iaiW': set(Math.PI - 0.35, 0.35, -4, 5, 9); return true;
      case 'iai': set(0.05, 0.6, 18, 0, 6); return true;
      case 'iaiEnd': set(t < 30 ? 0.3 : 2.75, 0.2, t < 30 ? 14 : 2, t < 30 ? 2 : 8, 5); return true;
      case 'upw': set(1.9, -0.05, 4, 8, 9); return true;
      case 'up': set(-1.9, -0.2, 8, -14, 1); return true;
      case 'idle': set(2.75, 0.02, 2, 8, 2); return true; // blade sheathed while he waits
    }
    return false;
  }

  /** Straw kasa hat, an ember headband trailing behind, and the iai glint at the hilt. */
  protected drawExtras(ctx: CanvasRenderingContext2D, c: Col, w: World) {
    const s = this.state;
    const wave = Math.sin(w.frame * 0.18), wave2 = Math.sin(w.frame * 0.18 + 1.3);
    const run = Math.min(1, Math.abs(this.vx) / 200);
    // headband tails
    stroke(ctx, [{ x: -2, y: -27 }, { x: -9 - 4 * run, y: -26 + wave * 1.5 }, { x: -17 - 8 * run, y: -24 + wave2 * 2.5 }], 1.8, 0.5, c(this.cord), 401, 0.25, 0);
    stroke(ctx, [{ x: -2, y: -26 }, { x: -8 - 4 * run, y: -23 + wave2 * 1.5 }, { x: -14 - 6 * run, y: -20 + wave * 2 }], 1.4, 0.4, c(this.cord), 402, 0.25, 0);
    // kasa: a wide shallow cone with a frayed rim
    poly(ctx, [{ x: -12, y: -26 }, { x: 1, y: -34 }, { x: 15, y: -26 }, { x: 12, y: -24.5 }, { x: -9, y: -24.5 }], c('#2b221b'), 403, 0.45);
    stroke(ctx, [{ x: -13, y: -25.6 }, { x: 1, y: -26.4 }, { x: 16, y: -25.6 }], 1.4, 0.6, c('#c9a06a'), 404, 0.3, 0);
    blob(ctx, 1, -33.5, 1.4, 1.2, 0, c('#16120f'), 405);
    if (s === 'iaiW') this.drawCue(ctx, -1, -10);
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    if (this.state === 'iaiW') {
      // a held breath: dust lifts around his feet as the draw builds
      const k = Math.min(1, this.t / 40);
      ctx.save();
      ctx.globalAlpha = 0.25 * k;
      ctx.strokeStyle = this.phase === 2 ? '#ff8a4a' : '#f3e7cc';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(fx, fy - 1, 26 - 10 * k, 3, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    super.drawBody(ctx, fx, fy, c, w);
  }
}
