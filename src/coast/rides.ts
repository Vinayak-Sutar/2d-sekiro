import { Vec, approach, clamp, lerp } from '../core/math';
import { sfx } from '../core/audio';
import { drawPromptLine } from '../ui/prompts';
import { TILE } from '../physics/tilemap';
import { splash } from './sea';
import { drawBoat, drawPalm } from './props';
import type { World } from '../world';

type C = CanvasRenderingContext2D;
/** Something to stand on that is not the ground. `y` is where the feet go; dx, dy: how far it moved this step. */
export interface Deck { x: number; y: number; w: number; dx: number; dy: number }

/**
 * A coconut palm that leans out over the way. Its crown gives under him, and a jump from it is thrown twice as high.
 * It says so itself: it sinks, creaks, and trembles while it is bent.
 */
export class Palm implements Deck {
  dx = 0; dy = 0; y: number; x: number; w = 62;
  private bend = 0; private v = 0; private on = false;
  constructor(readonly foot: Vec, readonly crown: Vec, readonly power = 1.42) { this.x = crown.x - 31; this.y = crown.y; }
  before(w: World, riding: boolean) {
    const want = riding ? 13 : 0;
    this.v += (want - this.bend) * 0.09; this.v *= riding ? 0.72 : 0.9;
    const was = this.y; this.bend += this.v; this.y = this.crown.y + this.bend; this.dy = this.y - was;
    if (riding && !this.on) { sfx.play('roots', 0.35); this.shake(w, 5); }
    this.on = riding;
  }
  /** he has just jumped off it */
  fling(w: World) {
    const p = w.player;
    p.vy *= this.power; p.jumpCut = false; this.v = -7;
    sfx.play('twang', 1); sfx.play('swish', 0.8); this.shake(w, 9);
  }
  private shake(w: World, n: number) { for (let i = 0; i < n; i++) w.particles.spawn({ type: 'dust', x: this.crown.x + (Math.random() - 0.5) * 60, y: this.y + 4, vx: (Math.random() - 0.5) * 60, vy: 20 + Math.random() * 40, life: 0.9, size: 1.3, color: '#7fae4a', grav: 60 }); }
  draw(c: C, t: number) { drawPalm(c, this.foot, { x: this.crown.x, y: this.crown.y + this.bend }, t, 1, true); }
}

/** A blowhole. It breathes: the water in it bubbles and hisses for a second, and then stands up as a pillar that carries him. */
export class Spout {
  static readonly QUIET = 96; static readonly BOIL = 58; static readonly BLOW = 78;
  private t: number; private k = 0;
  constructor(readonly x: number, readonly y: number, readonly top: number, phase = 0) { this.t = phase; }
  get blowing() { return this.t >= Spout.QUIET + Spout.BOIL; }
  /** 0 quiet .. 1 about to go */
  get boil() { return clamp((this.t - Spout.QUIET) / Spout.BOIL, 0, 1); }
  step(w: World) {
    const near = Math.abs(w.camera.x - this.x) < 380 && Math.abs(w.camera.y - this.y) < 420;
    if (++this.t >= Spout.QUIET + Spout.BOIL + Spout.BLOW) this.t = 0;
    this.k = approach(this.k, this.blowing ? 1 : 0, this.blowing ? 0.14 : 0.06);
    if (near && this.boil > 0 && !this.blowing) {
      if (this.t % 14 === 0) sfx.play('bubble', 0.5 + this.boil * 0.5);
      if (this.t % 4 === 0) w.particles.spawn({ type: 'drop', x: this.x + (Math.random() - 0.5) * 24, y: this.y - 2, vx: (Math.random() - 0.5) * 50, vy: -60 - 90 * this.boil * Math.random(), life: 0.5, size: 1.4, color: '#e4fff6', grav: 420 });
    }
    if (this.t === Spout.QUIET + Spout.BOIL && near) { sfx.play('spout', 1); w.camera.addTrauma(0.12); }
    if (!this.blowing) return;
    const high = lerp(this.y, this.top, this.k), p = w.player;
    if (near && w.frame % 2 === 0) w.particles.spawn({ type: 'drop', x: this.x + (Math.random() - 0.5) * 30, y: high + 6, vx: (Math.random() - 0.5) * 190, vy: -60 - Math.random() * 120, life: 0.8, size: 1.5, color: '#e4fff6', grav: 520 });
    if (p.state !== 'dead' && p.hazardT <= 0 && Math.abs(p.cx - this.x) < 25 && p.y + p.h > high - 4 && p.y < this.y + 8) { // up he goes; at the top he dances on it
      const up = clamp((p.y + p.h - high) * 9, 0, 560);
      p.vy = Math.min(p.vy, -up); p.onGround = false; p.dashAvail = true; p.airJumps = Math.max(p.airJumps, 1); p.airTop = p.y;
    }
    for (const e of w.enemies) if (!e.dead && !e.passive && !e.isBoss && e.gravity && e.bulk < 2 && Math.abs(e.cx - this.x) < 22 && e.feetY > high && e.y < this.y + 4) e.vy = Math.min(e.vy, -420);
  }
  /** the vent itself, always there to be seen */
  drawBack(c: C, t: number) {
    const { x, y } = this, b = this.blowing ? 1 : this.boil;
    c.fillStyle = '#1d1210'; c.beginPath(); c.moveTo(x - 30, y + 3); c.quadraticCurveTo(x - 22, y - 12, x - 15, y - 9); c.lineTo(x + 15, y - 9); c.quadraticCurveTo(x + 23, y - 11, x + 31, y + 3); c.closePath(); c.fill();
    c.strokeStyle = '#c78a5a'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - 27, y - 3); c.quadraticCurveTo(x - 21, y - 11, x - 15, y - 9); c.moveTo(x + 15, y - 9); c.quadraticCurveTo(x + 22, y - 10, x + 27, y - 3); c.stroke();
    c.fillStyle = `rgba(190,246,232,${0.35 + 0.6 * b})`; c.beginPath(); c.ellipse(x, y - 9 - 3 * b * Math.abs(Math.sin(t * 9)), 14, 2.6 + 2.5 * b, 0, 0, 7); c.fill();
  }
  drawFront(c: C, t: number) {
    if (this.k <= 0.02) return;
    const { x, y, k } = this, high = lerp(y, this.top, k), H = y - high;
    c.save(); c.globalAlpha *= Math.min(1, k * 1.3);
    for (const [w0, col] of [[19, 'rgba(92,190,190,0.42)'], [13, 'rgba(176,240,228,0.5)'], [6, 'rgba(250,255,252,0.75)']] as const) {
      c.fillStyle = col; c.beginPath(); c.moveTo(x - w0 * 0.8, y - 6);
      for (let i = 1; i <= 8; i++) { const q = i / 8; c.lineTo(x - w0 * (0.8 + 0.25 * Math.sin(q * 9 - t * 17)) , y - H * q); }
      for (let i = 8; i >= 0; i--) { const q = i / 8; c.lineTo(x + w0 * (0.8 + 0.25 * Math.sin(q * 8 - t * 16 + 2)), y - H * q); }
      c.closePath(); c.fill();
    }
    for (let i = 0; i < 9; i++) { // the head of it, breaking
      const a = i * 0.7 + t * 5, r = 7 + 5 * Math.sin(t * 11 + i * 2); c.fillStyle = i % 2 ? 'rgba(250,255,252,0.85)' : 'rgba(190,240,232,0.75)';
      c.beginPath(); c.arc(x + Math.cos(a) * 19, high + 3 + Math.sin(a * 1.3) * 6, Math.abs(r) * 0.8 + 2, 0, 7); c.fill();
    }
    c.restore();
  }
}

/** The ferry: a fishing boat with an outrigger. It waits for him, takes him over, and goes back for him if he is lost. */
export class Boat implements Deck {
  dx = 0; dy = 0; y: number; x: number; w = 124;
  private v = 0; private rock = 0; private aboard = 0; private far = false;
  constructor(readonly x0: number, readonly x1: number, private at: () => number) { this.x = x0; this.y = at(); }
  /** 0 at the jetty .. 1 at the other side */
  get way() { return clamp((this.x - this.x0) / (this.x1 - this.x0), 0, 1); }
  get under() { return Math.abs(this.v) > 0.3; }
  home() { this.x = this.x0; this.v = 0; this.aboard = 0; this.far = false; }
  before(w: World, riding: boolean) {
    this.aboard = riding ? this.aboard + 1 : 0;
    const p = w.player, waits = !riding && p.state !== 'dead' && !this.under;
    if (waits && p.onGround && p.cx < this.x0 + 60 && this.far) this.far = false;                    // he is back at the jetty: so is it
    if (waits && p.onGround && p.cx > this.x1 - 20 && p.cx < this.x1 + 500 && !this.far) this.far = true;
    if (this.aboard === 26) { this.far = this.way < 0.5; sfx.play('wood', 0.5); }
    const to = this.far ? this.x1 : this.x0, d = to - this.x, want = Math.abs(d) < 1 ? 0 : Math.sign(d) * Math.min(riding ? 2.3 : 4.5, Math.abs(d) * 0.03 + 0.25);
    this.v = approach(this.v, want, 0.035);
    if (Math.abs(d) <= Math.abs(this.v)) { this.v = 0; this.dx = d; } else this.dx = this.v;
    this.x += this.dx;
    const was = this.y; this.rock = lerp(this.rock, riding ? 1 : 0, 0.08);
    this.y = this.at() + Math.sin(w.frame * 0.035) * 1.4 + this.rock * 2; this.dy = this.y - was;
    if (this.under && w.frame % 3 === 0) w.particles.spawn({ type: 'drop', x: this.v > 0 ? this.x + this.w + 6 : this.x - 6, y: this.y + 9, vx: -this.v * 30, vy: -40 - Math.random() * 60, life: 0.5, size: 1.4, color: '#eafff8', grav: 400 });
  }
  draw(c: C, t: number) { drawBoat(c, this.x, this.y, this.w, Math.sin(t * 2.1) * 0.012 - this.v * 0.006, t, this.v); }
}

/** A timber gate in the rock, and the capstan that lifts it: worked from its far side only, and then for good. */
export class WaterGate {
  open = 0; pulled = false; private near = 0;
  constructor(private w: World, readonly cols: number[], readonly rows: [number, number], readonly lever: Vec) { this.set(1); }
  private set(v: number) { const m = this.w.map; for (const x of this.cols) for (let y = this.rows[0]; y <= this.rows[1]; y++) m.data[y * m.w + x] = v; }
  /** is this tile the gate's own (it draws itself)? */
  step(pressed: boolean) {
    const p = this.w.player, by = !this.pulled && p.onGround && Math.abs(p.cx - this.lever.x) < 30 && Math.abs(p.y + p.h - this.lever.y) < 8;
    this.near = approach(this.near, by ? 1 : 0, 0.1);
    if (by && pressed) { this.pulled = true; sfx.play('chain', 1); sfx.play('gate', 0.8); this.w.camera.addTrauma(0.2); this.w.card = { title: 'The water-gate is open', sub: 'the way back to the fire is short now' }; this.w.areaTitleT = 1; }
    if (this.pulled && this.open < 1) { this.open = Math.min(1, this.open + 1 / 80); if (this.open >= 0.6) this.set(0); }
  }
  draw(c: C) {
    for (const x of this.cols) {
      const X = x * TILE + 10, top = this.rows[0] * TILE, H = (this.rows[1] - this.rows[0] + 1) * TILE, y = top - H * this.open * 0.92;
      c.save(); c.beginPath(); c.rect(X - 4, top, 26, H); c.clip();
      c.fillStyle = '#20130e'; c.fillRect(X - 1, y, 16, H);
      for (let i = 0; i < 3; i++) { c.fillStyle = ['#5d3d26', '#6f4a2d', '#54361f'][i]; c.fillRect(X + i * 5, y, 4.2, H - 2); c.fillStyle = 'rgba(235,190,130,0.25)'; c.fillRect(X + i * 5, y, 0.9, H - 2); }
      c.fillStyle = '#2c2d33'; for (const k of [0.16, 0.8]) c.fillRect(X - 2, y + H * k, 18, 5);
      c.restore();
    }
    const { x, y } = this.lever, a = this.open * 7; // the capstan
    c.fillStyle = '#20130e'; c.fillRect(x - 9, y - 6, 18, 6); c.fillStyle = '#6f4a2d'; c.fillRect(x - 8, y - 5, 16, 4);
    c.fillStyle = '#20130e'; c.fillRect(x - 5, y - 24, 10, 19); c.fillStyle = '#805636'; c.fillRect(x - 4, y - 23, 8, 17);
    c.strokeStyle = '#d2b27a'; c.lineWidth = 1.4; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(x - 4.6, y - 9 - i * 2.4); c.lineTo(x + 4.6, y - 10.5 - i * 2.4); c.stroke(); }
    c.lineCap = 'round';
    for (const o of [0, Math.PI / 2]) { const l = 17 * Math.cos(a + o); c.strokeStyle = '#20130e'; c.lineWidth = 4.4; c.beginPath(); c.moveTo(x - l, y - 21); c.lineTo(x + l, y - 21); c.stroke(); c.strokeStyle = '#9a6b42'; c.lineWidth = 2.6; c.stroke(); }
    if (this.near > 0.02) { c.save(); c.globalAlpha = this.near; drawPromptLine(c, x, y - 40, '{up}  turn the capstan', 8, '#ffe9c0'); c.restore(); }
  }
}

/** A bronze bell under a beam. Struck, it sends for the water, or sends it away. */
export class Bell {
  private swing = 0; private v = 0; private quiet = 0; private lit = 0; private rope = 0;
  constructor(readonly x: number, readonly y: number, readonly send: () => void) {}
  step(w: World) {
    if (!this.rope) { this.rope = 18; while (this.rope < 620 && !w.map.solidAt(this.x, this.y - 12 - this.rope)) this.rope += 6; } // (it hangs from whatever is over it)
    this.quiet = Math.max(0, this.quiet - 1); this.lit *= 0.985;
    this.v += -this.swing * 0.02; this.v *= 0.985; this.swing += this.v;
    if (this.quiet) return;
    for (const h of w.hitboxes) if (h.team === 'player' && h.x < this.x + 13 && h.x + h.w > this.x - 13 && h.y < this.y + 42 && h.y + h.h > this.y) {
      this.quiet = 100; this.lit = 1; this.v = 0.11 * (Math.sign(this.x - h.srcX) || 1);
      sfx.play('bell', 1); w.time.stop(4); w.camera.addTrauma(0.15); this.send(); return;
    }
  }
  draw(c: C, t: number) {
    const { x, y } = this;
    c.save(); c.translate(x, y - 12); c.strokeStyle = '#20130e'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -this.rope); c.lineTo(0, 12); c.stroke();
    c.rotate(this.swing);
    if (this.lit > 0.05) { const g = c.createRadialGradient(0, 28, 4, 0, 28, 60); g.addColorStop(0, `rgba(255,220,140,${0.5 * this.lit})`); g.addColorStop(1, 'rgba(255,200,110,0)'); c.fillStyle = g; c.fillRect(-60, -32, 120, 120); }
    const body = (e: number) => { c.beginPath(); c.moveTo(-3 - e, 10 - e); c.quadraticCurveTo(-10 - e, 13, -10.5 - e, 28); c.quadraticCurveTo(-11 - e, 36, -15 - e, 41 + e); c.lineTo(15 + e, 41 + e); c.quadraticCurveTo(11 + e, 36, 10.5 + e, 28); c.quadraticCurveTo(10 + e, 13, 3 + e, 10 - e); c.closePath(); c.fill(); };
    c.fillStyle = '#20130e'; c.beginPath(); c.arc(Math.sin(t * 2) * 1.5 * Math.abs(this.v) * 40, 44, 3.4, 0, 7); c.fill(); body(1.3);
    const g = c.createLinearGradient(-14, 0, 14, 0); g.addColorStop(0, '#f0c873'); g.addColorStop(0.3, '#c48a36'); g.addColorStop(1, '#6d451a'); c.fillStyle = g; body(0);
    c.strokeStyle = 'rgba(60,34,12,0.7)'; c.lineWidth = 1.1; for (const q of [19, 33]) { c.beginPath(); c.moveTo(-10.6, q); c.quadraticCurveTo(0, q + 3, 10.6, q); c.stroke(); }
    c.strokeStyle = 'rgba(255,246,206,0.8)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-6, 15); c.quadraticCurveTo(-8, 22, -7.4, 30); c.stroke();
    c.restore();
  }
}

/**
 * What swims under the open sea. It leaves him alone at first, and only keeps him company. Then it draws off to one side,
 * its eye lights, and it comes straight through where he is: out of its line, up, down or with a dash, and it has missed.
 */
const PATIENCE = 300, AIM = 56, RUSH = 700;
export class Shadow {
  private t = 0; x = 0; y = 0; private a = 0; private dir = 1; private mood: 'about' | 'aim' | 'rush' = 'about'; private m = 0; private hit = false;
  step(w: World, inIt: boolean, surface: number, x0: number, x1: number, boat: Boat | null) {
    const p = w.player, here = p.cx > x0 && p.cx < x1 && p.state !== 'dead';
    this.t = here && inIt && p.hazardT <= 0 ? this.t + 1 : Math.max(0, this.t - 3);
    const ride = !!boat && boat.under && here;
    if (this.a < 0.02) { this.x = clamp(p.cx - 300, x0 + 80, x1 - 80); this.y = surface + 130; this.mood = 'about'; }
    this.a = approach(this.a, this.t > 0 || ride || this.mood !== 'about' ? 1 : 0, 0.016); this.m++;
    const was = this.x;
    if (this.mood === 'about') {
      const goal = this.t > 0 ? p.cx + Math.sin(w.frame * 0.013) * 190 : ride ? boat!.x + 62 + Math.sin(w.frame * 0.011) * 210 : this.x, deep = this.t > 0 ? p.cy + 70 + 30 * Math.cos(w.frame * 0.013) : surface + 92;
      this.x = lerp(this.x, goal, this.t > 0 ? 0.03 : 0.012); this.y = lerp(this.y, deep, 0.03); if (Math.abs(this.x - was) > 0.3) this.dir = Math.sign(this.x - was);
      if (this.t > PATIENCE) { this.mood = 'aim'; this.m = 0; this.hit = false; sfx.play('growl', 0.9); w.camera.addTrauma(0.12); this.dir = p.cx > this.x ? 1 : -1; }
      return;
    }
    if (this.mood === 'aim') { // it backs away, on his level, looking at him; and in the last moments looks no more
      const k = this.m / AIM; this.x = lerp(this.x, clamp(p.cx - this.dir * 250, x0 - 60, x1 + 60), 0.09); if (k < 0.72) this.y = lerp(this.y, p.cy + 4, 0.16);
      if (this.m % 4 === 0) w.particles.spawn({ type: 'drop', x: this.x + this.dir * 80, y: this.y, vx: 0, vy: -60, life: 0.6, size: 1.6, color: '#c8fff0', grav: -60 });
      if (this.m >= AIM) { this.mood = 'rush'; this.m = 0; sfx.play('surge', 1); }
      return;
    }
    this.x += this.dir * RUSH / 60 * Math.min(1, this.m / 6);
    if (this.m % 2 === 0) w.particles.spawn({ type: 'drop', x: this.x - this.dir * 60, y: this.y + (Math.random() - 0.5) * 30, vx: 0, vy: -50, life: 0.7, size: 1.8, color: '#dffff4', grav: -50 });
    if (!this.hit && Math.abs(this.x + this.dir * 62 - p.cx) < 44 && Math.abs(this.y - p.cy) < 27 && p.state !== 'dead' && p.iframes <= 0 && p.dodgeT <= 0) {
      this.hit = true; sfx.play('bite', 1); w.camera.addTrauma(0.7); w.time.stop(8); w.screenFlash('#0d2a38', 0.6);
      p.hp -= 16; p.iframes = p.blink = 60; if (p.hp <= 0) { p.hp = 0; p.die(w); return; }
      p.hurtLen = 22; p.setState('hurt'); p.vx = this.dir * 260; p.vy = -60;
    }
    if (this.m > 48) { this.mood = 'about'; this.m = 0; this.t = Math.min(this.t, PATIENCE - 170); }
  }
  draw(c: C, t: number) {
    if (this.a < 0.02) return;
    const lit = this.mood === 'aim' ? 0.4 + 0.6 * Math.min(1, this.m / 24) : this.mood === 'rush' ? 1 : 0.15; c.save(); c.globalAlpha *= 0.62 * this.a; c.translate(this.x, this.y); c.scale(this.dir, 1); c.fillStyle = '#04141f';
    const wv = (k: number) => Math.sin(t * 3 - k * 4) * 7 * k;
    c.beginPath(); c.moveTo(92, -2); c.quadraticCurveTo(60, -22, 10, -20); c.quadraticCurveTo(-50, -16 + wv(0.5), -112, wv(1) - 3); c.lineTo(-146, wv(1.3) - 20); c.lineTo(-136, wv(1.2)); c.lineTo(-148, wv(1.3) + 18); c.lineTo(-108, wv(1) + 5); c.quadraticCurveTo(-46, 18 + wv(0.5), 12, 17); c.quadraticCurveTo(54, 18, 92, -2); c.fill();
    c.beginPath(); c.moveTo(6, -18); c.lineTo(-14, -34); c.lineTo(-26, -15); c.fill(); c.beginPath(); c.moveTo(24, 14); c.lineTo(4, 34); c.lineTo(-4, 14); c.fill();
    c.globalAlpha = this.a; const e = c.createRadialGradient(62, -7, 0, 62, -7, 26); e.addColorStop(0, `rgba(170,255,232,${0.75 * lit})`); e.addColorStop(1, 'rgba(120,240,220,0)'); c.fillStyle = e; c.fillRect(36, -33, 52, 52); c.fillStyle = '#c9fff0'; c.beginPath(); c.ellipse(62, -7, 3.2, 1.9, -0.2, 0, 7); c.fill();
    c.restore();
  }
}
