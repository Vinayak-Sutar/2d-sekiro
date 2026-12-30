import { Rect, approach, clamp, easeInOut, lerp } from '../core/math';
import { input } from '../core/input';
import { sfx } from '../core/audio';
import { hash2 } from '../core/rng';
import { drawPromptLine } from '../ui/prompts';
import { splash } from './sea';
import type { Champion } from '../enemies/champion';
import type { World } from '../world';

type C = CanvasRenderingContext2D;

export interface TrialDef {
  /** the `name` of whoever is waiting here */
  who: string;
  /** a gate of mist: he goes in by it when he is ready, and it lets no one out. Without: walls of spray, once he is inside */
  fog?: boolean;
  /** the ring (px), its floor, and the side he comes in by */
  x0: number; x1: number; floor: number; from: 'left' | 'right';
  room: Rect;
  title: string; sub: string;
  won: string; wonSub?: string;
  /** his men, by name: the ones in the ring have to be beaten first, and then they stay beaten */
  crew?: string[];
  /** the water that belongs to it */
  wet?: number;
}

const WALK = 54;

/** One fight in a ring of its own. Beaten, it stays beaten; lost, it is all to do again, from the fire. */
export class Trial {
  state: 'wait' | 'pass' | 'on' | 'won' = 'wait';
  boss: Champion | null = null;
  /** frames of this state */
  t = 0;
  private clear = false; private k = 0; private mist: number; private near = 0; private x = 0;
  constructor(readonly def: TrialDef) { this.mist = def.fog ? 1 : 0; }
  get on() { return this.state === 'on'; }
  get room(): Rect | null { return this.state === 'on' || (this.state === 'pass' && this.t > WALK * 0.5) || (this.state === 'won' && this.t < 150 && this.t >= 0) ? this.def.room : null; }
  private get dir() { return this.def.from === 'left' ? 1 : -1; }
  private get door() { return this.def.from === 'left' ? this.def.x0 : this.def.x1; }
  private get away() { return this.def.from === 'left' ? this.def.x1 : this.def.x0; }

  reset(w: World) {
    const mine = (e: World['enemies'][number]) => e.name === this.def.who && e.cx > this.def.x0 - 40 && e.cx < this.def.x1 + 40;
    if (this.state === 'won') { w.enemies = w.enemies.filter((e) => !mine(e) && !this.hand(e)); this.t = 999; return; }
    this.state = 'wait'; this.t = 0; this.mist = this.def.fog ? 1 : 0; if (this.clear) w.enemies = w.enemies.filter((e) => !this.hand(e));
    this.boss = (w.enemies.find(mine) as Champion | undefined) ?? null;
    if (this.boss) { this.boss.invuln = true; this.boss.engaged = false; }
  }

  /** Straight to it (the boss list): his men are gone, and he is in the ring, or on his way through the mist. */
  enter(w: World): boolean {
    const D = this.def, p = w.player; if (this.state === 'won' || !this.boss) return false;
    this.clear = true; w.enemies = w.enemies.filter((e) => !this.hand(e));
    p.place(D.fog ? this.door - this.dir * 30 : this.door + this.dir * Math.max(104, (this.boss.cx - this.door) * this.dir - 300), D.floor); p.facing = this.dir;
    if (D.fog) { this.state = 'pass'; this.t = 0; this.x = p.x; sfx.play('veil', 1); }
    return true;
  }

  /** one of his men, in his ring */
  private hand(e: World['enemies'][number]) { return !!this.def.crew?.includes(e.name) && e.cx > this.def.x0 - 60 && e.cx < this.def.x1 + 60 && Math.abs(e.feetY - this.def.floor) < 260; }

  /** before he moves: at the mist, does he go in? */
  before(w: World) {
    if (!this.def.fog) return;
    const p = w.player, d = (this.door - p.cx) * this.dir, by = this.state === 'wait' && !!this.boss && p.onGround && Math.abs(p.y + p.h - this.def.floor) < 12 && d > 0 && d < 42 && p.state === 'normal';
    this.near = approach(this.near, by ? 1 : 0, 0.08);
    if (by && input.pressed('up')) { this.state = 'pass'; this.t = 0; this.x = p.x; sfx.play('veil', 1); w.projectiles = []; }
    if (this.state === 'pass') { input.quiet(); input.nudge(this.dir > 0 ? 'right' : 'left'); p.iframes = Math.max(p.iframes, 8); }
  }

  step(w: World) {
    const p = w.player, D = this.def;
    this.t++;
    this.k = approach(this.k, this.on && !D.fog ? 1 : 0, this.on ? 0.06 : 0.025);
    if (this.state === 'won' || (D.fog && !this.boss)) this.mist = approach(this.mist, 0, 0.012);
    const inside = p.y + p.h > D.floor - 260 && p.y + p.h < D.floor + 60;
    if (this.state === 'pass') {
      const to = this.door + this.dir * 34 - p.w / 2;
      p.x = lerp(this.x, to, easeInOut(clamp(this.t / WALK, 0, 1))); p.vx = 0;
      if (this.t % 4 === 0) w.particles.spawn({ type: 'mist', x: this.door + (Math.random() - 0.5) * 30, y: D.floor - Math.random() * 70, vx: this.dir * 20, vy: -14, life: 0.8, size: 5, color: '#ffe9b8', drag: 0.97 });
      if (this.t >= WALK) this.begin(w);
      return;
    }
    if (this.state === 'wait') {
      if (!this.boss || p.state === 'dead') return;
      if (D.crew && !this.clear) { if (w.enemies.some((e) => !e.dead && this.hand(e))) return; this.clear = true; }
      if (D.fog) { if (inside) for (const x of [D.x0, D.x1]) this.bar(p, x); }
      else if (inside && p.cx > D.x0 + 84 && p.cx < D.x1 - 84 && p.onGround && Math.abs(p.y + p.h - D.floor) < 40) this.begin(w);
      return;
    }
    if (this.state !== 'on') return;
    const b = this.boss!;
    if (inside || D.fog) { const lo = D.x0 + 12, hi = D.x1 - 12 - p.w, x = clamp(p.x, lo, hi); if (x !== p.x) { if (p.vx * (p.x - x) > 0) p.vx = 0; p.x = x; } }
    const lo = D.x0 + 20, hi = D.x1 - 20 - b.w, x = clamp(b.x, lo, hi); if (x !== b.x) { if (b.vx * (b.x - x) > 0) b.vx = 0; b.x = x; }
    if (!b.beaten) return;
    this.state = 'won'; this.t = -70;
  }

  /** what is left to say once he is down */
  after(w: World) {
    if (this.state !== 'won' || this.t !== 0) return;
    w.card = { title: this.def.won, sub: this.def.wonSub ?? '' }; w.areaTitleT = 1;
    sfx.play('shrine', 1); if (this.def.fog) { sfx.play('bell', 0.7); w.screenFlash('#ffe6b0', 0.35); }
  }

  /** the mist lets nothing by */
  private bar(p: World['player'], x: number) {
    if (p.x + p.w < x - 9 || p.x > x + 9) return;
    const left = p.px + p.w / 2 < x; p.x = left ? x - 9 - p.w : x + 9; if (left ? p.vx > 0 : p.vx < 0) p.vx = 0;
  }

  private begin(w: World) {
    this.state = 'on'; this.t = 0;
    const b = this.boss!; b.invuln = false; b.engaged = true; b.wait(this.def.fog ? 70 : 54); b.facePlayer(w);
    w.card = { title: this.def.title, sub: this.def.sub }; w.areaTitleT = 1;
    sfx.play('gate', 0.7); w.camera.addTrauma(0.3);
    if (this.def.fog) sfx.play('roar', 0.5); else for (const x of [this.def.x0, this.def.x1]) splash(w, x, this.def.floor, 2);
  }

  draw(c: C, t: number, v: Rect, front: boolean) {
    const D = this.def;
    if (D.x1 < v.x - 80 || D.x0 > v.x + v.w + 80 || D.floor < v.y - 20 || D.floor > v.y + v.h + 260) return;
    if (this.k > 0.01) for (const [i, x] of [D.x0, D.x1].entries()) spray(c, x, D.floor, 190 * this.k, t, i, front);
    if (!D.fog) return;
    for (const x of [D.x0, D.x1]) { if (!front) doorway(c, x, D.floor); if (this.mist > 0.01) mist(c, x, D.floor, this.mist, t, front); }
    if (front && this.near > 0.02) { c.save(); c.globalAlpha *= this.near; drawPromptLine(c, this.door, D.floor - 118, '{up}  pass through the mist', 9, '#ffe9c0'); c.restore(); }
    void this.away;
  }
}

const TALL = 92;
/** two carved posts and a lintel: a gate that was here before the fort was */
function doorway(c: C, x: number, y: number) {
  const post = (px: number, w: number) => {
    c.fillStyle = '#1c100d'; c.fillRect(px - w / 2 - 1.5, y - TALL - 2, w + 3, TALL + 3);
    c.fillStyle = '#6d3a29'; c.fillRect(px - w / 2, y - TALL, w, TALL + 1); c.fillStyle = '#93543a'; c.fillRect(px - w / 2, y - TALL, 2.4, TALL); c.fillStyle = '#4b251c'; c.fillRect(px + w / 2 - 2, y - TALL, 2, TALL);
    c.fillStyle = '#1c100d'; for (const q of [0.1, 0.34, 0.62, 0.86]) c.fillRect(px - w / 2, y - TALL * q - 3, w, 1.2);
    c.strokeStyle = '#d99a62'; c.lineWidth = 0.9; for (const q of [0.22, 0.48, 0.74]) { c.beginPath(); c.arc(px, y - TALL * q - 2, 3, 0, 7); c.stroke(); }
  };
  post(x - 17, 11); post(x + 17, 11);
  c.fillStyle = '#1c100d'; c.beginPath(); c.moveTo(x - 33, y - TALL + 2); c.lineTo(x - 30, y - TALL - 15); c.quadraticCurveTo(x, y - TALL - 30, x + 30, y - TALL - 15); c.lineTo(x + 33, y - TALL + 2); c.closePath(); c.fill();
  c.fillStyle = '#7d4530'; c.beginPath(); c.moveTo(x - 30, y - TALL); c.lineTo(x - 28, y - TALL - 13); c.quadraticCurveTo(x, y - TALL - 27, x + 28, y - TALL - 13); c.lineTo(x + 30, y - TALL); c.closePath(); c.fill();
  c.strokeStyle = '#e0a66c'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - 28, y - TALL - 12); c.quadraticCurveTo(x, y - TALL - 26, x + 28, y - TALL - 12); c.stroke();
  // a sea beast's face over the way in: curled trunk, one round eye each side
  c.fillStyle = '#1c100d'; c.beginPath(); c.arc(x, y - TALL - 9, 6.5, 0, 7); c.fill(); c.fillStyle = '#c98a55'; c.beginPath(); c.arc(x, y - TALL - 9, 5, 0, 7); c.fill();
  c.fillStyle = '#1c100d'; for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * 2, y - TALL - 10, 0.9, 0, 7); c.fill(); } c.strokeStyle = '#1c100d'; c.lineWidth = 1; c.beginPath(); c.arc(x + 1, y - TALL - 5.5, 1.8, 2.4, 6); c.stroke();
}
function mist(c: C, x: number, y: number, a: number, t: number, front: boolean) {
  c.save(); c.beginPath(); c.rect(x - 12, y - TALL, 24, TALL); c.clip();
  if (!front) { const g = c.createLinearGradient(0, y - TALL, 0, y); g.addColorStop(0, `rgba(255,236,184,${0.75 * a})`); g.addColorStop(1, `rgba(236,250,240,${0.9 * a})`); c.fillStyle = g; c.fillRect(x - 12, y - TALL, 24, TALL); }
  c.lineCap = 'round';
  for (let i = 0; i < 13; i++) {
    const h = hash2(i, 41), sp = 9 + h * 16, yy = y - ((t * sp + h * 200 + i * 23) % (TALL + 30)) + 12, xx = x + Math.sin(t * 0.7 + i * 1.9) * 9;
    c.strokeStyle = i % 3 ? `rgba(255,248,222,${(front ? 0.4 : 0.55) * a})` : `rgba(240,190,110,${0.32 * a})`; c.lineWidth = 4 + h * 7;
    c.beginPath(); c.moveTo(xx - 7, yy + 8); c.bezierCurveTo(xx + 8, yy + 3, xx - 8, yy - 6, xx + 6, yy - 14); c.stroke();
  }
  c.restore();
  if (front) return;
  const g = c.createRadialGradient(x, y - 44, 6, x, y - 44, 92); g.addColorStop(0, `rgba(255,232,176,${0.34 * a})`); g.addColorStop(1, 'rgba(255,226,160,0)'); c.fillStyle = g; c.fillRect(x - 92, y - 136, 184, 138);
}
/** The sea itself keeps the ring: water standing up out of the ground. */
function spray(c: C, x: number, y: number, H: number, t: number, seed: number, front: boolean) {
  c.save(); c.globalAlpha *= front ? 0.55 : 0.9;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const h = hash2(i, 51 + seed), bx = x + (i - (n - 1) / 2) * 5.5, top = H * (0.6 + 0.4 * h) * (0.86 + 0.14 * Math.sin(t * (7 + h * 6) + i)), w = 7 + h * 5, col = i % 3 === 0 ? 'rgba(250,255,252,0.75)' : i % 3 === 1 ? 'rgba(150,226,216,0.6)' : 'rgba(66,168,176,0.55)';
    if (front && i % 2) continue;
    c.fillStyle = col; c.beginPath(); c.moveTo(bx - w, y + 3); c.quadraticCurveTo(bx - w * 0.5 + Math.sin(t * 9 + i) * 2, y - top * 0.6, bx + Math.sin(t * 6 + i * 2) * 4, y - top); c.quadraticCurveTo(bx + w * 0.6, y - top * 0.55, bx + w, y + 3); c.closePath(); c.fill();
  }
  for (let i = 0; i < 10; i++) { const u = (t * (1.1 + hash2(i, 61) * 0.8) + hash2(i, 63)) % 1, dx = (hash2(i, 65) - 0.5) * 62 * u; c.fillStyle = `rgba(248,255,250,${0.8 * (1 - u)})`; c.beginPath(); c.arc(x + dx, y - H * 0.95 + (u * u * 190 - u * 70), 1.6 + hash2(i, 67) * 1.8, 0, 7); c.fill(); }
  c.fillStyle = 'rgba(248,255,250,0.85)'; c.beginPath(); c.ellipse(x, y + 1, 32 * Math.min(1, H / 60), 5 + Math.sin(t * 13), 0, 0, 7); c.fill();
  c.restore();
}
