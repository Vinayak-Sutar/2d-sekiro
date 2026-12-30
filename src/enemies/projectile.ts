import { Rect, Vec, overlap } from '../core/math';
import { Perilous, hitbox } from '../combat/hitbox';
import { enemyHitsPlayer, playerHitsEnemy } from '../combat/damage';
import { T } from '../tuning';
import { sfx } from '../core/audio';
import { GOLD, INK, VERMILION, JADE, CREAM } from '../render/particles';
import { Ring, StoneSpike } from '../render/fx';
import { blob, stroke } from '../render/inkBrush';
import { drawFireball, explode, glow } from '../render/fire';
import { drawStormBall, stormBurst } from '../render/lightning';
import type { World } from '../world';
import type { Enemy } from './enemy';

const DT = 1 / 60;
export type ProjKind = 'orb' | 'ember' | 'jadeOrb' | 'shock' | 'shuriken' | 'fireball' | 'moon' | 'vajra' | 'dart' | 'venom' | 'water';

export class Projectile {
  dead = false;
  age = 0;
  hitSet = new Set<unknown>();
  trail: Vec[] = [];
  reflected = false;
  parryable = true;
  unblockable = false;
  perilous?: Perilous;
  pierce = 0;
  /** ground y for shockwaves */
  gy = 0;
  /** a shockwave through sand under the moon (Vrika's), not stone and fire */
  sand = false;
  traveled = 0;
  maxDist = 9999;
  spikeAcc = 0;

  constructor(
    public kind: ProjKind,
    public x: number, public y: number, public vx: number, public vy: number,
    public team: 'player' | 'enemy', public damage: number, public owner: unknown,
    public r = 6, public life = 240,
  ) {}

  rect(): Rect {
    if (this.kind === 'shock') return { x: this.x - 12, y: this.gy - 30, w: 24, h: 30 };
    if (this.kind === 'vajra') return { x: this.x - 20, y: this.y - 9, w: 40, h: 18 };
    return { x: this.x - this.r, y: this.y - this.r, w: this.r * 2, h: this.r * 2 };
  }

  update(w: World) {
    this.age++;
    this.life--;
    if (this.life <= 0) { this.burst(w, false); return; }
    if (this.kind === 'venom' && !this.reflected) this.vy += 420 * DT; // (it is thrown, not shot)
    const sx = this.vx * DT, sy = this.vy * DT;
    this.x += sx; this.y += sy;
    this.traveled += Math.hypot(sx, sy);
    this.trail.unshift({ x: this.x, y: this.y });
    if (this.trail.length > 8) this.trail.pop();

    if (this.kind === 'fireball') {
      this.r = 7 + 10 * Math.min(1, this.age / 18); // it swells as it goes, and sinks to the height of a man's chest
      this.y += Math.min(0.9, Math.max(0, this.gy - 27 - this.y) * 0.1);
      if (this.age % 2 === 0) w.particles.embers(this.x - Math.sign(this.vx) * this.r, this.y, 2, Math.random() < 0.5 ? '#ff9a4a' : '#ffd257', 50);
      if (this.age % 5 === 0) w.particles.dust(this.x, this.gy, 1, -Math.sign(this.vx));
      for (const o of w.projectiles) if (o !== this && !o.dead && o.team === 'enemy' && o.kind !== 'shock' && overlap(this.rect(), o.rect())) o.burst(w, false); // it burns up what is thrown at it
    }
    if (this.kind === 'shock') {
      const dir = Math.sign(this.vx);
      const ahead = this.x + dir * 8;
      if (w.map.solidAt(ahead, this.gy - 8) || !w.map.standableAt(ahead, this.gy + 4) || this.traveled > this.maxDist) { this.dead = true; return; }
      this.spikeAcc += Math.abs(sx);
      while (this.spikeAcc > 12) {
        this.spikeAcc -= 12;
        if (this.sand) w.fx.push(new StoneSpike(this.x, this.gy, 12 + Math.random() * 10, 0.4, '#3b4252', '#d6e8ff'));
        else w.fx.push(new StoneSpike(this.x, this.gy, 18 + Math.random() * 12, 0.45, '#1d2a25', '#ff7a55'));
      }
      if (this.sand && this.age % 2 === 0) w.particles.dust(this.x, this.gy, 2, Math.sign(this.vx) * 0.6, 'rgba(170,160,140,0.6)');
      else if (this.age % 3 === 0) w.particles.stones(this.x, this.gy - 2, 1, '#2a3a33');
    } else if (w.map.solidAt(this.x + (this.kind === 'fireball' ? Math.sign(this.vx) * this.r * 0.7 : 0), this.y)) {
      this.burst(w, true);
      return;
    }
    if (this.kind === 'ember' && this.age % 2 === 0) w.particles.embers(this.x, this.y, 1, '#ff9a4a', 30);
    if (this.kind === 'vajra') {
      // lightning running along the ground: it hugs the floor, throws sparks, and scorches where it has been
      if (this.age % 2 === 0) w.particles.sparks(this.x - Math.sign(this.vx) * 14, this.y + 4, 2, '#cfe4ff', -Math.PI / 2, 2.2, 220);
      if (this.age % 4 === 0) w.particles.dust(this.x, this.gy, 1, -Math.sign(this.vx) * 0.5, 'rgba(120,130,160,0.5)');
      if (this.traveled > this.maxDist) { this.burst(w, false); return; }
    }
    if (this.kind === 'dart') {
      // a ball of lightning: it swells as it leaves the spear and sheds sparks behind it
      this.r = 5 + 5 * Math.min(1, this.age / 14);
      if (this.age % 2 === 0) w.particles.embers(this.x - Math.sign(this.vx) * this.r, this.y, 2, this.reflected ? '#ff9a4a' : Math.random() < 0.5 ? '#8cb2ff' : '#e6efff', 50);
      if (this.age % 4 === 0) w.particles.sparks(this.x, this.y, 1, this.reflected ? GOLD : '#e6efff', 0, Math.PI * 2, 140);
    }
    if ((this.kind === 'venom' || this.kind === 'water') && this.age % 3 === 0) w.particles.spawn({ type: 'drop', x: this.x, y: this.y, vx: this.vx * 0.2, vy: 10, life: 0.4, size: 1.3, color: this.kind === 'venom' ? '#d6f06a' : '#d9fff6', grav: 360 });
    if (this.kind === 'moon' && this.age % 2 === 0) w.particles.glow(this.x, this.y, 5, this.reflected ? 'rgba(232,176,74,0.5)' : 'rgba(190,225,255,0.45)', 0.25);
    if ((this.kind === 'orb' || this.kind === 'jadeOrb') && this.age % 3 === 0) w.particles.embers(this.x, this.y, 1, this.reflected ? GOLD : this.kind === 'orb' ? '#ff6a3a' : JADE, 20);

    // collisions
    const r = this.rect();
    if (this.team === 'enemy') {
      const p = w.player;
      if (!this.hitSet.has(p) && overlap(r, p.hurtbox())) {
        const res = enemyHitsPlayer(w, hitbox({ ...r, team: 'enemy', owner: this.owner, hitSet: this.hitSet, damage: this.damage, srcX: this.x - Math.sign(this.vx || 1) * 20, from: this.heading(), parryable: this.parryable, unblockable: this.unblockable, perilous: this.perilous, kind: 'proj' }));
        if (res === 'perfect' && this.kind !== 'shock') this.reflect(w);
        else if (res === 'block' && this.kind !== 'shock') this.burst(w, true);
        else if (res === 'hit' && this.kind !== 'shock') this.burst(w, true);
        if (res === 'hit' && (this.kind === 'venom' || this.kind === 'water')) p.ail.add(w, this.kind === 'venom' ? 'venom' : 'chill', T.auraShot);
        if (res !== 'ignored') this.hitSet.add(p);
      }
    } else {
      for (const e of w.enemies) {
        if (e.dead || e.passive || this.hitSet.has(e)) continue;
        if (overlap(r, e.hurtbox())) {
          this.hitSet.add(e);
          const ball = this.kind === 'fireball';
          if (ball || this.kind === 'ember') e.ignite(ball ? 90 : 40);
          playerHitsEnemy(w, hitbox({ ...r, team: 'player', owner: w.player, hitSet: this.hitSet, damage: this.damage, kbx: Math.sign(this.vx) * (ball ? 260 : 160), kby: ball ? -120 : -60, hitstop: ball ? 8 : 4, shake: 0.15, fire: ball ? 1 : this.kind === 'ember' ? 0.4 : undefined, srcX: this.x - Math.sign(this.vx) * 20, kind: 'proj', chakra: 0.1 }), e);
          if (this.pierce-- <= 0) { this.burst(w, true); return; }
        }
      }
    }
  }

  /** which way it flies, as a unit vector */
  heading() { const l = Math.hypot(this.vx, this.vy) || 1; return { x: this.vx / l, y: this.vy / l }; }

  reflect(w: World) {
    this.team = 'player';
    this.reflected = true;
    this.hitSet = new Set();
    const o = this.owner as Enemy | null;
    let dx = -this.vx, dy = -this.vy;
    if (o && !o.dead && 'cx' in o) { dx = o.cx - this.x; dy = o.cy - this.y; }
    const len = Math.hypot(dx, dy) || 1;
    const sp = Math.max(380, Math.hypot(this.vx, this.vy) * 1.8);
    this.vx = (dx / len) * sp; this.vy = (dy / len) * sp;
    this.damage = this.kind === 'shuriken' ? 9 : Math.max(30, this.damage * 2.5);
    this.life = 120;
    w.fx.push(new Ring(this.x, this.y, 4, 30, 0.3, GOLD, 3));
  }

  burst(w: World, loud: boolean) {
    if (this.dead) return;
    this.dead = true;
    if (this.kind === 'fireball') { this.blast(w); return; }
    if ((this.kind === 'dart' || this.kind === 'vajra') && !this.reflected) { stormBurst(w, this.x, this.y, this.kind === 'vajra' ? 30 : 22); return; }
    if (this.kind === 'dart') { explode(w, this.x, this.y, null, 26); return; } // deflected, it went up in fire
    if (this.kind === 'venom' || this.kind === 'water') { for (let i = 0; i < 12; i++) w.particles.spawn({ type: 'drop', x: this.x, y: this.y, vx: (Math.random() - 0.5) * 260, vy: -40 - Math.random() * 150, life: 0.5, size: 1.7, color: this.kind === 'venom' ? (i % 2 ? '#d6f06a' : '#7fa82c') : i % 2 ? '#f0fffb' : '#7fd8d0', grav: 520 }); if (loud) sfx.play('splash', 0.6); return; }
    const col = this.kind === 'ember' || this.reflected ? '#ff9a4a' : this.kind === 'jadeOrb' ? JADE : this.kind === 'moon' ? '#cfe6ff' : VERMILION;
    w.particles.embers(this.x, this.y, 10, col, 120);
    w.particles.ink(this.x, this.y, -this.vx, -this.vy, 5, INK, 120);
    w.fx.push(new Ring(this.x, this.y, 2, 22, 0.25, col, 2.5));
    if (loud) sfx.play('boltBurst', 0.6);
    if (this.kind === 'ember') {
      // small explosion that can tag nearby enemies
      const set = this.hitSet;
      w.addHitbox(hitbox({ x: this.x - 28, y: this.y - 28, w: 56, h: 56, team: 'player', owner: w.player, hitSet: set, damage: 10, kbx: Math.sign(this.vx) * 120, kby: -120, hitstop: 3, kind: 'proj', chakra: 0.05 }));
    }
  }

  /** The fireball goes off: whoever is near is thrown back and set alight. */
  private blast(w: World) {
    const R = 46;
    explode(w, this.x, this.y, this.gy, R);
    for (const e of w.enemies) if (!e.dead && !e.passive && Math.hypot(e.cx - this.x, e.cy - this.y) < R + 12) e.ignite(90);
    w.addHitbox(hitbox({ x: this.x - R, y: this.y - R, w: R * 2, h: R * 2, team: 'player', owner: w.player, hitSet: this.hitSet, damage: 40, fire: 1, kbx: Math.sign(this.vx) * 200, kby: -160, hitstop: 5, kind: 'proj', srcX: this.x - Math.sign(this.vx) * 20, chakra: 0 }));
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (this.kind === 'fireball') {
      const t = this.age / 60, dir = Math.sign(this.vx) || 1;
      ctx.save(); ctx.translate(this.x, this.gy + 2); ctx.scale(1, 0.2); glow(ctx, 0, 0, this.r * 4.2, '255,150,60', 0.6); ctx.restore(); // its light on the ground
      drawFireball(ctx, this.x, this.y, this.r, dir, t);
      return;
    }
    if (this.kind === 'shock') {
      // glowing crest of the wave
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(this.x, this.gy - 12, 2, this.x, this.gy - 12, 26);
      g.addColorStop(0, this.sand ? 'rgba(190,220,255,0.6)' : 'rgba(255,90,60,0.6)');
      g.addColorStop(1, this.sand ? 'rgba(150,190,255,0)' : 'rgba(255,60,40,0)');
      ctx.fillStyle = g;
      ctx.fillRect(this.x - 26, this.gy - 38, 52, 52);
      ctx.restore();
      return;
    }
    if (this.kind === 'shuriken') {
      // a spinning four-point star with a faint steel streak
      if (this.trail.length > 2) stroke(ctx, this.trail.slice(0, 5), 2.2, 0.3, this.reflected ? 'rgba(232,176,74,0.6)' : 'rgba(230,225,210,0.45)', 3, 0.3, 0);
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.age * 0.55);
      ctx.fillStyle = INK;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, r = i % 2 === 0 ? 6 : 1.8;
        i === 0 ? ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = this.reflected ? GOLD : '#d8d2c2';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, r = i % 2 === 0 ? 4.6 : 1.2;
        i === 0 ? ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }
    if (this.kind === 'moon') { // a shard of moonlight: a thin crescent turned along its flight, its trail a pale streak
      const a = Math.atan2(this.vy, this.vx), core = this.reflected ? '#ffd27a' : '#eaf4ff';
      if (this.trail.length > 2) stroke(ctx, this.trail.slice(0, 6), 3, 0.4, this.reflected ? 'rgba(232,176,74,0.5)' : 'rgba(170,210,255,0.45)', 5, 0.5, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(this.x, this.y, 1, this.x, this.y, 16);
      g.addColorStop(0, this.reflected ? 'rgba(255,210,120,0.7)' : 'rgba(200,230,255,0.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(this.x - 16, this.y - 16, 32, 32);
      ctx.restore();
      ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(a);
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.moveTo(9, 0); ctx.quadraticCurveTo(-2, -9, -9, -5); ctx.quadraticCurveTo(-2, -4, 9, 0); ctx.quadraticCurveTo(-2, 4, -9, 5); ctx.quadraticCurveTo(-2, 9, 9, 0); ctx.fill();
      ctx.fillStyle = core;
      ctx.beginPath(); ctx.moveTo(7.5, 0); ctx.quadraticCurveTo(-2, -7, -7, -4); ctx.quadraticCurveTo(-2, -3, 7.5, 0); ctx.quadraticCurveTo(-2, 3, -7, 4); ctx.quadraticCurveTo(-2, 7, 7.5, 0); ctx.fill();
      ctx.restore();
      return;
    }
    if (this.kind === 'ember') { drawFireball(ctx, this.x, this.y, this.r, Math.sign(this.vx) || 1, this.age / 60); return; }
    if (this.kind === 'vajra') { drawVajra(ctx, this); return; }
    if (this.kind === 'dart') { drawDart(ctx, this); return; }
    if (this.kind === 'venom' || this.kind === 'water') { drawGlob(ctx, this); return; }
    const core = this.reflected ? GOLD : this.kind === 'orb' ? '#ff6a3a' : '#7fd4b8';
    if (this.trail.length > 2) stroke(ctx, this.trail, this.r * 1.6, 0.5, this.reflected ? 'rgba(232,176,74,0.5)' : this.kind === 'orb' ? 'rgba(200,55,45,0.45)' : 'rgba(95,174,149,0.45)', 5, 0.6, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(this.x, this.y, 1, this.x, this.y, this.r * 3);
    g.addColorStop(0, core);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(this.x - this.r * 3, this.y - this.r * 3, this.r * 6, this.r * 6);
    ctx.restore();
    blob(ctx, this.x, this.y, this.r + 1.2, this.r + 1.2, 0, INK, 7, 0.6, 10);
    blob(ctx, this.x, this.y, this.r * 0.75, this.r * 0.75, 0, core, 8, 0.5, 10);
    blob(ctx, this.x - 1, this.y - 1, this.r * 0.3, this.r * 0.3, 0, CREAM, 9, 0.2, 8);
  }
}

/** Meghanada's bolt thrown along the ground: a ball of lightning rolling at knee height, striking the floor as it goes. Jump it. */
function drawVajra(ctx: CanvasRenderingContext2D, b: Projectile) {
  const dir = Math.sign(b.vx) || 1;
  ctx.save(); ctx.translate(b.x - dir * 10, b.gy + 1); ctx.scale(1, 0.18); glow(ctx, 0, 0, 70, '140,180,255', 0.6); ctx.restore();
  drawStormBall(ctx, b.x, b.y, 10, dir, b.age, b.gy);
}

/** Meghanada's dart off the spear's point: a ball of lightning swelling as it flies at Sen's chest. Deflected, it turns to fire. */
function drawDart(ctx: CanvasRenderingContext2D, b: Projectile) {
  const dir = Math.sign(b.vx) || 1;
  if (b.reflected) drawFireball(ctx, b.x, b.y, b.r, dir, b.age / 60);
  else drawStormBall(ctx, b.x, b.y, b.r, dir, b.age);
}

/** A mouthful of something wet: venom, or the sea. It stretches the way it flies. */
function drawGlob(ctx: CanvasRenderingContext2D, b: Projectile) {
  const v = b.kind === 'venom', [dark, mid, lit, rgb] = b.reflected ? ['#6a3a10', '#e8a03a', '#fff0b8', '255,190,90'] : v ? ['#2b3a0e', '#9cc832', '#f2ffae', '190,240,80'] : ['#0d3f52', '#48b6bb', '#f4fffb', '130,230,220'];
  glow(ctx, b.x, b.y, b.r * 3.6, rgb, 0.5); ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx)); const r = b.r, w = Math.sin(b.age * 0.6) * 1.2;
  for (const [c, m] of [[dark, 1.25], [mid, 1], [lit, 0.42]] as const) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(r * 1.15 * m, 0); ctx.bezierCurveTo(r * m, -r * 1.1 * m, -r * 0.6 * m, (-r + w) * m, -r * 2.3 * m, w); ctx.bezierCurveTo(-r * 0.6 * m, (r + w) * m, r * m, r * 1.1 * m, r * 1.15 * m, 0); ctx.fill(); }
  ctx.restore();
}
