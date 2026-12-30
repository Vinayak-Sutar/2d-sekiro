import { Vec, clamp, easeInOut, easeOutCubic, lerp, overlap, rand, vadd, vmul, vsub } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { enemyHitsPlayer } from '../combat/damage';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import type { Joints, Pose } from '../character/skeleton';
import { GOLD_TRIM, fillWith, line } from '../character/warrior';
import { TextPop } from '../render/fx';
import type { Actor, World } from '../world';
import { moveX } from '../physics/collide';
import type { Enemy } from './enemy';
import { Key, drawing } from './keyed';
import { Padati } from './padati';

/**
 * Khalashi, a sailor of this coast: a bare-armed soldier with a fisherman's hooked blade, and a casting net.
 *
 *   - From far off he swings the net round his head, once, twice, and lets it go. It opens as it flies. Under it he is
 *     held where he stands for a moment, and hauled in by the rope, and the hook is on its way.
 *   - A net can be cut, like anything made of string. Deflected, it goes back over the man who threw it.
 */
const LET_GO = 48, END = 78;
const WIND: Partial<Pose> = { lean: -0.12, chest: -0.12, head: 0.1, armF: 0.4, elbF: 1.1, sword: 1.2, edge: 1, armB: 2.7, elbB: 0.5, twist: -0.7, two: 0, eye: 1 };
const CAST: Key[] = [
  { t: 0, p: { armF: 0.5, elbF: 1.1, sword: -0.9, armB: 0.6, elbB: 0.8 }, hip: 18.6, f: [7, 0], b: [-8, 0] },
  { t: 12, p: WIND, hip: 18, hx: -2, f: [7, 0], b: [-9, 0], ease: easeInOut },
  { t: LET_GO - 14, p: { ...WIND, lean: -0.22 }, hip: 17.6, hx: -3, f: [12, 6], b: [-9, 0], ease: easeInOut },
  { t: LET_GO, p: { lean: 0.34, chest: 0.2, head: -0.2, armF: -0.3, elbF: 0.8, sword: 1.4, armB: 1.6, elbB: 0.05, twist: 0.7, two: 0, eye: 1 }, hip: 16.6, hx: 4, f: [16, 0], b: [-9, 0], ease: (k) => k * k },
  { t: LET_GO + 14, p: { lean: 0.38, chest: 0.2, head: -0.2, armF: -0.2, elbF: 0.8, sword: 1.4, armB: 1.2, elbB: 0.1, twist: 0.7, two: 0, eye: 1 }, hip: 16.4, hx: 4, f: [16, 0], b: [-9, 0], ease: easeOutCubic },
  { t: END, p: { armF: 0.5, elbF: 1.1, sword: -0.9, armB: 0.6, elbB: 0.8 }, hip: 18.4, hx: 2, f: [11, 0], b: [-7, 0], ease: easeInOut },
];
export class Khalashi extends Padati {
  private netCd = Math.round(rand(10, 60)); private under = 0;
  constructor(x: number, y: number) {
    super(x, y); this.name = 'Khalashi'; const r = Math.random();
    this.wear(r < 0.4 ? '#8d5c3c' : r < 0.7 ? '#e6d7b4' : '#3f7d86', ['#c8452c', '#e2a33a', '#2f6f7c'][Math.floor(Math.random() * 3)], ['#d9c9a2', '#4d7f86', '#a44a34'][Math.floor(Math.random() * 3)]);
  }
  protected own(s: string): Pose | null { return s === 'cast' ? drawing(CAST, this.t, this.lead) : null; }
  think(w: World) {
    if (this.under > 0) this.under--;
    if (this.netCd > 0) this.netCd--;
    const adx = this.distX(w), p = w.player;
    if (this.state === 'stance' && this.netCd <= 0 && adx > 110 && adx < 290 && this.distY(w) < 90 && this.grounded && this.dazed <= 0 && p.state !== 'dead' && !this.still && !w.enemies.some((e) => e !== this && !e.dead && (e.state === 'cast' || e.state === 'blow') && Math.abs(e.cx - this.cx) < 320)) { this.facePlayer(w); this.setState('cast'); return; }
    if (this.state === 'cast') {
      this.vx = 0; const t = this.t; if (t < LET_GO - 10) this.facePlayer(w);
      if (t === 16 || t === 32) sfx.play('swish', 0.5);
      if (t === LET_GO) { sfx.play('cloth', 1.4); sfx.play('swish', 0.9); const T = clamp(adx / 300, 0.35, 0.8), x = this.cx + this.facing * 16, y = this.y + 6; w.actors.push(new Net(x, y, ((p.cx - x) || 1) / T, (p.cy - 8 - y) / T - 340 * T, this)); }
      if (t >= END) { this.netCd = Math.round(rand(230, 340)); this.cd = 10; this.setState('stance'); }
      return;
    }
    super.think(w);
  }
  /** his own net comes down on him */
  tangled(w: World) { this.under = 110; this.postureBreak(w); }
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: (k: string) => string) {
    super.drawBody(ctx, fx, fy, c);
    if (this.state === 'cast' && this.t > 4 && this.t < LET_GO) { // the net going round over his head
      const h = this.joints.haB, a = this.t * 0.36, x = fx + this.facing * h.x, y = fy + h.y; ctx.save(); ctx.translate(x, y - 6); ctx.scale(1, 0.36); ctx.rotate(a * this.facing); web(ctx, 19 + Math.min(8, this.t * 0.3), 1); ctx.restore();
    }
    if (this.under > 0) { ctx.save(); ctx.translate(fx, fy - 20); ctx.scale(0.8, 1.1); web(ctx, 26, 1); ctx.restore(); }
  }
  protected head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    super.head(g, j, tone, detail); g.save(); g.translate(j.head.x, j.head.y); g.rotate(j.headRot); g.translate(0, -1.5); const { TURBAN, TURBAN_SHADE } = this.dress;
    if (!detail) fillWith(g, tone(TURBAN), () => smoothClosed(g, [{ x: 4.2, y: -1.9 }, { x: 4.6, y: -3.8 }, { x: 2.0, y: -5.6 }, { x: -2.6, y: -5.6 }, { x: -5.0, y: -3.4 }, { x: -8.0, y: -4.4 }, { x: -7.0, y: -0.8 }, { x: -4.0, y: -1.2 }, { x: 0.8, y: -1.7 }], 0.8)); // a scarf, knotted behind
    else { line(g, [{ x: 4.2, y: -2.8 }, { x: -4.6, y: -2.6 }], TURBAN_SHADE, 0.7); fillWith(g, GOLD_TRIM, () => circle(g, -1.6, 2.6, 0.95)); }
    g.restore();
  }
  /** The hook: a short haft, and a blade that comes back round on itself. */
  protected axe(g: CanvasRenderingContext2D, j: Joints, edge: number, flat: string | null) {
    const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1, d = { x: v.x / L, y: v.y / L }, s = L / 29, e = clamp(edge, -1, 1) || 1, n = { x: -d.y * e, y: d.x * e }, at = (l: number, w: number): Vec => vadd(vadd(j.swordBase, vmul(d, l * s)), vmul(n, w)), col = (c: string) => flat ?? c;
    fillWith(g, col('#5d3a22'), () => capsule(g, j.pommel, at(9, 0), 1.3, 1.2)); line(g, [at(3, 0), at(6, 0)], col('#d8bd88'), 2.6);
    const q = (a: Vec, b: Vec, c2: Vec) => g.bezierCurveTo(a.x, a.y, b.x, b.y, c2.x, c2.y), a0 = at(8, -1.4), tip = at(17, 13);
    g.beginPath(); g.moveTo(a0.x, a0.y); q(at(20, -5), at(33, 1), at(29, 9)); q(at(27, 14), at(21, 16), tip); q(at(21, 13), at(25, 10), at(24.4, 6)); q(at(23, 1), at(16, 1), at(8, 1.6)); g.closePath(); g.fillStyle = col('#8f959c'); g.fill();
    if (flat) return; g.strokeStyle = '#eef2f4'; g.lineWidth = 0.9; g.beginPath(); const b0 = at(24, 5.4); g.moveTo(tip.x, tip.y); q(at(21, 13), at(25, 10), b0); g.stroke();
  }
}
/** the mesh of it, r wide */
function web(c: CanvasRenderingContext2D, r: number, k: number) {
  c.lineCap = 'round'; for (const [w, col] of [[2.2, 'rgba(32,22,16,0.75)'], [1, '#e9dcb4']] as const) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; c.moveTo(0, 0); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } for (const q of [0.34, 0.67, 1]) for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 2, a0 = a - Math.PI / 10; if (!i) c.moveTo(r * q, 0); else c.quadraticCurveTo(Math.cos(a0) * r * q * 0.86, Math.sin(a0) * r * q * 0.86, Math.cos(a) * r * q, Math.sin(a) * r * q); } c.stroke(); }
  c.fillStyle = '#6b6d75'; for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * r * k, Math.sin(a) * r * k, 2, 0, 7); c.fill(); }
}
/** The net in the air: small as it leaves, as wide as a man when it arrives. */
export class Net implements Actor {
  private t = 0; private mine = false; private set = new Set<unknown>(); private hold = 0; private a = 0;
  constructor(private x: number, private y: number, private vx: number, private vy: number, private from: Khalashi) {}
  private get r() { return Math.min(27, 9 + this.t * 0.9); }
  private back(w: World, dir: number) { this.mine = true; const dx = this.from.cx - this.x, T = clamp(Math.abs(dx) / 360, 0.25, 0.7); this.vx = this.from.dead ? dir * 320 : dx / T; this.vy = (this.from.cy - this.y) / T - 340 * T; sfx.play('cloth', 1.3); void w; }
  gust(w: World, box: { x: number; y: number; w: number; h: number }, dir: number) { if (!this.mine && !this.hold && this.x > box.x && this.x < box.x + box.w && this.y > box.y - 10 && this.y < box.y + box.h) this.back(w, dir); }
  update(w: World): boolean {
    const p = w.player; this.t++;
    if (this.hold > 0) { // he is under it: he can fight, but he does not get far. Any cut frees him.
      this.hold--; const f = this.from, d = f.cx - p.cx; if (!f.dead && !f.asleep && Math.abs(d) > 52 && Math.abs(d) < 330 && f.state !== 'stagger' && f.state !== 'broken') { const tug = Math.max(0, Math.sin(this.hold * 0.24)); moveX(w.map, p, Math.sign(d) * 2.2 * tug); if (this.hold % 26 === 8) sfx.play('cloth', 0.7); }
      this.x = p.cx; this.y = p.cy; p.vx = clamp(p.vx, -34, 34); if (p.vy < -170) p.vy = -170; if (p.state === 'dash') p.vx = clamp(p.vx, -120, 120);
      if (p.state === 'attack' && this.hold > 8) { this.hold = 8; sfx.play('cloth', 1); w.fx.push(new TextPop(p.cx, p.y - 14, 'Cut free', '#f1e4c2', 9, 0.7)); }
      return this.hold > 0 && p.state !== 'dead';
    }
    this.vy += 680 / 60; this.x += this.vx / 60; this.y += this.vy / 60; this.a += 0.13 * Math.sign(this.vx);
    const r = this.r * 0.72, box = { x: this.x - r, y: this.y - r * 0.8, w: r * 2, h: r * 1.6 };
    if (!this.mine) {
      for (const hb of w.hitboxes) if (hb.team === 'player' && overlap(hb, box)) { sfx.play('cloth', 1.2); sfx.play('split', 0.5); for (let i = 0; i < 12; i++) w.particles.spawn({ type: 'dust', x: this.x + rand(-r, r), y: this.y + rand(-r, r), vx: rand(-90, 90), vy: rand(-120, 20), life: 0.7, size: 1, color: '#e9dcb4', grav: 380 }); w.fx.push(new TextPop(this.x, this.y - 18, 'Net cut', '#f1e4c2', 9, 0.7)); return false; }
      if (!this.set.has(p) && overlap(box, p.hurtbox())) { this.set.add(p); const res = enemyHitsPlayer(w, hitbox({ ...box, team: 'enemy', owner: this.from, hitSet: this.set, damage: 4, kbx: 0, kby: 0, hitstop: 3, kind: 'proj', srcX: this.x - Math.sign(this.vx) * 20 })); if (res === 'perfect') { this.back(w, -Math.sign(this.vx) || p.facing); return true; } if (res === 'hit') { this.hold = 78; this.t = 60; return true; } if (res === 'block') return false; }
    } else { const e = w.enemies.find((q: Enemy) => !q.dead && !q.passive && !q.isBoss && overlap(box, q.hurtbox())); if (e) { if (e instanceof Khalashi) e.tangled(w); else e.stagger(80); sfx.play('cloth', 1.2); return false; } }
    if (w.map.solidAt(this.x, this.y + 6)) { w.particles.dust(this.x, this.y + 6, 4); return false; }
    return this.t < 240;
  }
  draw(c: CanvasRenderingContext2D) {
    if (!this.mine && !this.from.dead && Math.abs(this.from.cx - this.x) < 360) { // the rope it is on
      const f = this.from, x = f.cx + f.facing * 9, y = f.y + 16, sag = this.hold ? 4 + 10 * Math.max(0, -Math.sin(this.hold * 0.24)) : 16; c.save(); c.lineCap = 'round'; for (const [w, col] of [[2.6, '#2a1c14'], [1.3, '#d8c79a']] as const) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + this.x) / 2, (y + this.y) / 2 + sag, this.x, this.y - 6); c.stroke(); } c.restore();
    }
    c.save(); c.translate(this.x, this.y); if (this.hold) { c.scale(0.7, 0.95 + 0.05 * Math.sin(this.t * 0.4)); c.globalAlpha *= Math.min(1, this.hold / 8); } else { c.rotate(this.a * 0.3); c.scale(lerp(0.7, 1, Math.min(1, this.t / 20)), 0.72); } web(c, this.r, 1); c.restore(); void ellipse;
  }
}
