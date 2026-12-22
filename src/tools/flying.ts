import { TAU, clamp, overlap, rand } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { playerHitsEnemy } from '../combat/damage';
import { explode, glow } from '../render/fire';
import { Ring, TextPop } from '../render/fx';
import type { TileMap } from '../physics/tilemap';
import type { Player } from '../player/player';
import type { Enemy } from '../enemies/enemy';
import type { Actor, World } from '../world';

type C = CanvasRenderingContext2D;
const DT = 1 / 60;
const INKY = '#16120f';

/** The angle from (x, y) to the nearest foe ahead, if there is one near enough and not too far up or down. Down is +. */
export function seek(p: Player, w: World, x: number, y: number, range: number, up: number, down: number): number | null {
  let best: number | null = null, bd = range;
  for (const e of w.enemies) {
    if (e.dead || e.passive) continue;
    const dx = (e.cx - x) * p.facing, dy = e.y + e.h * 0.4 - y, d = Math.hypot(dx, dy);
    if (dx < 6 || d > bd) continue;
    const a = Math.atan2(dy, dx);
    if (a < -up || a > down) continue;
    bd = d; best = a;
  }
  return best;
}

/** A leaf-shaped throwing knife lying along +x, its grip at the origin. */
export function drawKnife(c: C, s = 1) {
  const leaf = (o: number) => { c.beginPath(); c.moveTo(0.4 - o, 0); c.quadraticCurveTo(2.6, -1.9 - o, 5.2, -1.35 - o * 0.8); c.lineTo(10.6 + o * 1.5, 0); c.lineTo(5.2, 1.35 + o * 0.8); c.quadraticCurveTo(2.6, 1.9 + o, 0.4 - o, 0); c.fill(); };
  c.save(); c.scale(s, s);
  c.lineCap = 'round';
  c.strokeStyle = INKY; c.lineWidth = 2.3; c.beginPath(); c.moveTo(-3.6, 0); c.lineTo(0.8, 0); c.stroke();
  c.strokeStyle = '#c07a34'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-3.4, 0); c.lineTo(0.6, 0); c.stroke();
  c.fillStyle = INKY; leaf(0.6);
  c.fillStyle = '#e9e4d6'; leaf(0);
  c.fillStyle = '#9b988f'; c.beginPath(); c.moveTo(0.6, 0.1); c.lineTo(10.4, 0.1); c.lineTo(5.2, 1.35); c.quadraticCurveTo(2.6, 1.8, 0.6, 0.1); c.fill();
  c.restore();
}

/** One thrown knife. It stays in whatever it hits for a while: a wall, the ground, or a man. */
export class Knife implements Actor {
  private t = 0;
  private stuck = 0;
  private spun = false;
  private ang: number;
  private on: Enemy | null = null;
  private ox = 0; private oy = 0; private side = 1;
  private set = new Set<unknown>();
  constructor(private x: number, private y: number, private vx: number, private vy: number) { this.ang = Math.atan2(vy, vx); }

  update(w: World): boolean {
    this.t++;
    if (this.on) { if (this.on.removed) return false; return ++this.stuck < 150; }
    if (this.stuck) return ++this.stuck < 200;
    this.vy += (this.spun ? 1100 : 90) * DT;
    if (this.spun) this.ang += 0.6 * Math.sign(this.vx || 1); else this.ang = Math.atan2(this.vy, this.vx);
    for (let k = 0; k < 3; k++) {
      this.x += (this.vx * DT) / 3; this.y += (this.vy * DT) / 3;
      if (w.map.solidAt(this.x, this.y)) {
        this.stuck = 1;
        if (this.spun) this.ang = this.vx > 0 ? 0.15 : Math.PI - 0.15;
        sfx.play('stick', this.spun ? 0.3 : 0.6);
        w.particles.sparks(this.x, this.y, 3, '#ffe9c0', this.ang + Math.PI, 1.6, 160);
        return true;
      }
      if (this.spun) continue;
      const r = { x: this.x - 4, y: this.y - 4, w: 8, h: 8 };
      for (const e of w.enemies) {
        if (e.dead || e.passive || this.set.has(e) || !overlap(r, e.hurtbox())) continue;
        this.set.add(e);
        const dir = Math.sign(this.vx) || 1, hp = e.hp;
        playerHitsEnemy(w, hitbox({ ...r, team: 'player', owner: w.player, hitSet: this.set, damage: 8, kbx: dir * 70, kby: 0, hitstop: 2, shake: 0.06, kind: 'proj', chakra: 1, srcX: this.x - dir * 20 }), e);
        if (e.hp >= hp && !e.dead) { this.vx *= -0.28; this.vy = -190; this.spun = true; sfx.play('clang', 0.4); return true; } // turned aside
        this.on = e; this.side = e.facing; this.stuck = 1;
        this.ox = clamp(this.x - e.cx, -e.w * 0.3, e.w * 0.3) * e.facing; this.oy = this.y - e.feetY;
        sfx.play('stick');
        return true;
      }
    }
    return this.t < 150;
  }
  draw(c: C) {
    c.save();
    if (this.on) { // it moves with him, and turns when he turns
      if (this.on.dead) { c.restore(); return; }
      c.translate(this.on.cx + this.ox * this.on.facing, this.on.feetY + this.oy);
      if (this.on.facing !== this.side) c.scale(-1, 1);
      c.globalAlpha = clamp((150 - this.stuck) / 20, 0, 1);
      c.rotate(this.ang); c.translate(-7.5, 0);
    } else {
      c.translate(this.x, this.y);
      if (this.stuck) { c.globalAlpha = clamp((200 - this.stuck) / 30, 0, 1); c.rotate(this.ang); c.translate(-8, 0); }
      else if (!this.spun) { // a line of light behind it
        const L = Math.min(34, this.t * 11), a = this.ang;
        for (const [col, h] of [['rgba(22,18,15,0.4)', 2.2], ['rgba(255,246,220,0.9)', 1.1]] as const) {
          c.fillStyle = col; c.beginPath(); c.moveTo(-Math.cos(a) * L, -Math.sin(a) * L); c.lineTo(Math.sin(a) * h, -Math.cos(a) * h); c.lineTo(-Math.sin(a) * h, Math.cos(a) * h); c.fill();
        }
        c.rotate(a);
      } else c.rotate(this.ang);
    }
    drawKnife(c);
    c.restore();
  }
}

export const HERB = '#cfe8a8';
/** The dart from the bamboo pipe: next to no wound, and a drug that takes him off his guard altogether. */
export class SleepDart implements Actor {
  private t = 0;
  private gone = 0;
  private on: Enemy | null = null;
  private ox = 0; private oy = 0;
  constructor(private x: number, private y: number, private vx: number, private vy: number) {}
  update(w: World): boolean {
    this.t++;
    if (this.gone) return !(this.on?.removed || this.on?.dead) && ++this.gone < 110;
    for (let k = 0; k < 3; k++) {
      this.x += (this.vx * DT) / 3; this.y += (this.vy * DT) / 3;
      if (w.map.solidAt(this.x, this.y)) { this.gone = 1; sfx.play('stick', 0.35); return true; }
      const r = { x: this.x - 4, y: this.y - 4, w: 8, h: 8 };
      for (const e of w.enemies) {
        if (e.dead || e.passive || !overlap(r, e.hurtbox())) continue;
        this.on = e; this.gone = 1;
        this.ox = clamp(this.x - e.cx, -e.w * 0.3, e.w * 0.3) * e.facing; this.oy = this.y - e.feetY;
        sfx.play('stick', 0.5);
        if (e.covers(this.x - this.vx)) { this.ox = e.w * 0.5 + 6; w.fx.push(new TextPop(e.cx, e.y - 10, 'Shield', '#e9d9b4', 8, 0.7)); e.notice(w); } // it sticks in the shield
        else if (!e.drowse(w, 330)) w.fx.push(new TextPop(e.cx, e.y - 10, e.bleeds ? 'Resisted' : 'No effect', '#e9d9b4', 8, 0.7));
        else {
          w.fx.push(new Ring(this.x, this.y, 3, 20, 0.3, HERB, 1.5));
          for (let i = 0; i < 9; i++) { const a = rand(0, TAU), v = rand(8, 40); w.particles.spawn({ type: 'dust', x: this.x, y: this.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 14, life: rand(0.5, 0.9), size: rand(2, 4), color: 'rgba(207,232,168,0.45)', drag: 0.94 }); }
        }
        return true;
      }
    }
    if (this.t % 2 === 0) w.particles.spawn({ type: 'dust', x: this.x, y: this.y, vx: 0, vy: rand(-6, 2), life: 0.35, size: rand(1, 2), color: 'rgba(207,232,168,0.4)', drag: 0.9 });
    return this.t < 40;
  }
  draw(c: C) {
    c.save();
    const a = Math.atan2(this.vy, this.vx);
    if (this.on) c.translate(this.on.cx + this.ox * this.on.facing, this.on.feetY + this.oy); else c.translate(this.x, this.y);
    if (this.gone > 90) c.globalAlpha = (110 - this.gone) / 20;
    if (!this.gone) { c.strokeStyle = 'rgba(235,245,215,0.55)'; c.lineWidth = 0.8; c.beginPath(); const L = Math.min(30, this.t * 12); c.moveTo(-Math.cos(a) * L, -Math.sin(a) * L); c.lineTo(0, 0); c.stroke(); }
    c.rotate(a);
    if (this.gone) c.translate(-3, 0);
    c.lineCap = 'round';
    c.strokeStyle = INKY; c.lineWidth = 1.7; c.beginPath(); c.moveTo(-4, 0); c.lineTo(4, 0); c.stroke();
    c.strokeStyle = '#e9d9b4'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(-4, 0); c.lineTo(4, 0); c.stroke();
    c.fillStyle = INKY; c.beginPath(); c.moveTo(-2.6, 0); c.lineTo(-7.6, -2.9); c.lineTo(-6.6, 0); c.lineTo(-7.6, 2.9); c.fill();
    c.fillStyle = '#d24b34'; c.beginPath(); c.moveTo(-3.4, 0); c.lineTo(-7, -2.1); c.lineTo(-6, 0); c.lineTo(-7, 2.1); c.fill(); // a tuft of red down
    c.restore();
  }
}

// ───────────────────────────────────────────── the fire pot
export interface Shot { x: number; y: number; vx: number; vy: number }
export const FUSE = 72, BLAST = 56;
const R = 4;
/** One frame of its flight. The line drawn while aiming uses this too, so it goes exactly where it was shown to go. */
export function flyPot(map: TileMap, s: Shot): number {
  let knock = 0;
  s.vy += 1000 * DT;
  const nx = s.x + s.vx * DT;
  if (map.solidAt(nx + Math.sign(s.vx) * R, s.y)) { knock = Math.abs(s.vx); s.vx *= -0.45; } else s.x = nx;
  const ny = s.y + s.vy * DT;
  if (map.solidAt(s.x, ny + Math.sign(s.vy) * R)) {
    knock = Math.max(knock, Math.abs(s.vy));
    s.vx *= s.vy > 0 ? 0.62 : 1;
    s.vy *= -0.36;
    if (Math.abs(s.vy) < 60) { s.vy = 0; s.vx *= 0.9; }
  } else s.y = ny;
  return knock;
}
/** The foe it would go off against here. */
export const struckBy = (w: World, s: Shot): Enemy | undefined => w.enemies.find((e) => !e.dead && !e.passive && overlap({ x: s.x - R, y: s.y - R, w: R * 2, h: R * 2 }, e.hurtbox()));

/** A clay pot packed with oil and powder, a burning rag in its neck. Upright at the origin, about 10 px tall. */
export function drawPot(c: C, t: number, lit: boolean) {
  c.fillStyle = INKY; c.beginPath(); c.ellipse(0, 0.8, 5.3, 4.9, 0, 0, TAU); c.fill(); c.fillRect(-2.9, -5.6, 5.8, 3);
  c.fillStyle = '#a4522c'; c.beginPath(); c.ellipse(0, 0.8, 4.5, 4.1, 0, 0, TAU); c.fill(); c.fillRect(-2.2, -5, 4.4, 2.2);
  c.fillStyle = '#c9743f'; c.beginPath(); c.ellipse(-1.2, -0.2, 2.3, 2.4, 0.3, 0, TAU); c.fill();
  c.strokeStyle = '#f0dcb0'; c.lineWidth = 0.8; c.beginPath(); c.ellipse(0, 1, 4.4, 1.1, 0, 0.15, Math.PI - 0.15); c.stroke(); // a painted band
  c.strokeStyle = INKY; c.lineWidth = 1.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -5); c.quadraticCurveTo(0.6, -7.4, 2.6, -8); c.stroke();
  if (!lit) return;
  const f = 1 + 0.25 * Math.sin(t * 1.7);
  glow(c, 2.8, -8.6, 9 * f, '255,180,70', 0.8);
  c.fillStyle = '#ffb03a'; c.beginPath(); c.moveTo(1.2, -7.6); c.quadraticCurveTo(1.6, -11.6 * f, 3.4, -12.4 * f); c.quadraticCurveTo(4.6, -9.6, 4, -7.6); c.fill();
  c.fillStyle = '#fff3c0'; c.beginPath(); c.arc(2.6, -8.2, 1.1, 0, TAU); c.fill();
}

export class Pot implements Actor {
  private t = 0;
  private spin = 0;
  constructor(private s: Shot) {}
  update(w: World): boolean {
    this.t++;
    const s = this.s, knock = flyPot(w.map, s);
    if (knock > 80) { sfx.play('clay', clamp(knock / 500, 0.3, 1)); w.particles.dust(s.x, s.y + 3, 3); }
    this.spin += s.vx * DT * 0.05;
    if (this.t % 2 === 0) w.particles.embers(s.x, s.y - 6, 1, '#ffd257', 26);
    if (this.t < FUSE && !struckBy(w, s)) return true;
    blast(w, this.s.x, this.s.y);
    return false;
  }
  draw(c: C) {
    c.save(); c.translate(this.s.x, this.s.y); c.rotate(this.spin);
    drawPot(c, this.t, true);
    c.restore();
  }
}

/** A fire pot goes off at (x, y), whoever threw it: every foe near is burnt and thrown back, and pots and chests are broken. */
export function blast(w: World, x: number, y: number) {
  let gy: number | null = null;
  for (let d = 0; d < 70 && gy === null; d += 2) if (w.map.solidAt(x, y + d)) gy = y + d;
  explode(w, x, y, gy, BLAST);
  for (let i = 0; i < 8; i++) { const a = rand(-Math.PI, 0), v = rand(120, 300); w.particles.spawn({ type: 'stone', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.5, 0.9), size: rand(1.4, 2.8), color: '#a4522c', grav: 1200, rot: rand(0, TAU), vr: rand(-14, 14), drag: 0.99 }); }
  for (const e of w.enemies) {
    if (e.dead || e.passive) continue;
    const d = Math.hypot(clamp(x, e.x, e.x + e.w) - x, clamp(y, e.y, e.y + e.h) - y);
    if (d > BLAST) continue;
    const dir = Math.sign(e.cx - x) || 1;
    e.ignite(75);
    playerHitsEnemy(w, hitbox({ ...e.hurtbox(), team: 'player', owner: w.player, hitSet: new Set(), damage: Math.round(50 * (1 - 0.45 * (d / BLAST))), fire: 1, kbx: dir * 300, kby: -190, hitstop: 6, shake: 0.2, kind: 'proj', chakra: 0, srcX: x }), e);
    if (!e.dead) e.addPosture(w, 22);
  }
  w.battle?.blast(x, y, BLAST);
  w.loot.strike(w, { x: x - 30, y: y - 30, w: 60, h: 60, hitSet: new Set() });
}
