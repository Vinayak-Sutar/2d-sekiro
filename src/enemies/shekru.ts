import { TAU, Vec, clamp, lerp, overlap, rand } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { enemyHitsPlayer } from '../combat/damage';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { fillWith, line } from '../character/warrior';
import type { Actor, World } from '../world';
import type { Col, Enemy } from './enemy';
import { Critter, ramp, smite } from './critter';

/**
 * Shekru, the giant squirrel of the ghats: maroon, cream and black, with a tail longer than itself, and every coconut
 * in this grove belongs to it. It throws, and is somewhere else before the nut has landed. Most it lobs; some, standing up
 * on its hind legs with both hands over its head, it hurls flat and hard. A deflected nut goes back and knocks it off its
 * perch, and one that has only rolled to a stop is anybody's: cut it, and it flies at whoever is in front of him.
 * It is never killed: struck, it drops everything and is gone up a tree, swearing.
 */
const LET_GO = 40, END = 70, PULL = 900;
export class Shekru extends Critter {
  private hop = 0; private tail = 0; private wag = 0; private hard = false; private moves = 0;
  constructor(x: number, y: number) { super(x, y, 22, 24, 1); this.name = 'Shekru'; this.bleeds = false; this.chakraDrop = 6; this.cd = Math.round(rand(40, 90)); }
  private hold = 0;
  onPoiseBreak() { this.setState('flinch'); }
  update(w: World) {
    super.update(w);
    if (this.dead && this.deathT > 6) { this.x += (this.cx < w.player.cx ? -1 : 1) * 4.2; if (this.deathT % 9 === 1) sfx.play('squeak', 0.7); }
  }
  think(w: World) {
    const p = w.player, adx = this.distX(w), far = Math.hypot(p.cx - this.cx, p.cy - this.cy);
    if (this.cd > 0) this.cd--;
    switch (this.state) {
      case 'idle': case 'awake':
        this.vx = 0; this.facePlayer(w); if (p.state === 'dead') break;
        if (adx < 74 && this.distY(w) < 60 && this.grounded) { const dir = this.edgeAhead(w, -this.facing) ? this.facing : -this.facing; this.facing = dir; this.vx = dir * 40; this.vy = -330; this.hop = dir * 205; sfx.play('squeak', 0.8); this.setState('hop'); break; } // over his head, if need be
        if (this.cd <= 0 && far < 370 && far > 80 && this.dazed <= 0 && !this.crowded(w)) { this.hard = Math.random() < 0.38 && adx > 110; this.moves = 1; this.setState('blow'); sfx.play('squeak', this.hard ? 1 : 0.6); }
        else if (this.moves > 0 && this.t > 8 && this.grounded && this.dazed <= 0) { // never twice from the same place
          this.moves--; const d = Math.random() < 0.5 ? 1 : -1, dir = this.edgeAhead(w, d) ? -d : d; if (!this.edgeAhead(w, dir)) { this.facing = dir; this.vy = -230; this.hop = dir * 128; this.setState('hop'); }
        }
        break;
      case 'hop': this.vx = this.hop; if (this.t > 4 && this.grounded) { this.vx = 0; this.cd = Math.max(this.cd, 24); this.setState('awake'); } break;
      case 'blow':
        this.vx = 0; if (this.t < LET_GO - 8) this.facePlayer(w); if (this.hard && this.t === LET_GO - 9 && this.hold < 14) { this.hold++; this.t--; }
        if (this.t === LET_GO && this.hard) { this.hold = 0; const x = this.cx + this.facing * 8, y = this.y - 8, T = clamp(far / 560, 0.22, 0.7); w.actors.push(new Nut(x, y, (p.cx - x) / T, (p.cy - y) / T - (PULL * T) / 2, this, true)); sfx.play('swishHeavy', 0.8); }
        else if (this.t === LET_GO) { const T = clamp(far / 330, 0.5, 1), x = this.cx + this.facing * 8, y = this.y - 6; w.actors.push(new Nut(x, y, clamp((p.cx + p.vx * 0.25 - x) / T, -420, 420), clamp((p.cy - y) / T - (PULL * T) / 2, -560, 300), this)); sfx.play('swish', 0.9); }
        if (this.t >= END) { this.cd = Math.round(rand(70, 130)); this.setState('awake'); } break;
      case 'flinch': case 'stagger': if (this.t > 30) this.setState('awake'); break;
      default: this.setState('awake');
    }
  }
  edgeAhead(w: World, dir: number) { return this.state === 'hop' ? false : super.edgeAhead(w, dir); }
  protected anim() { this.wag += 0.09 + (this.state === 'blow' ? 0.12 : 0); this.tail = lerp(this.tail, this.state === 'hop' || this.dead ? 1 : 0, 0.18); }
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const s = this.state, t = this.t, up = s === 'blow' ? ramp(t, 0, 18) - ramp(t, LET_GO - 5, LET_GO) * 1.7 + ramp(t, LET_GO + 10, END) * 0.7 : 0, run = this.dead || s === 'hop', look = this.clock % 160 < 20 ? 1 : 0, tall = s === 'blow' && this.hard ? ramp(t, 4, 20) - ramp(t, LET_GO - 4, LET_GO + 6) : 0;
    this.figure(ctx, fx, fy, c, 82, 84, 22, (g, tone) => {
      const R = '#7b2430', D = '#241419', K = '#efd9ac', O = '#c25a35', q = Math.sin(this.wag), T = this.tail; if (tall > 0) { g.scale(1 - 0.08 * tall, 1 + 0.2 * tall); g.rotate(-0.16 * tall); } if (run) g.rotate(this.dead ? Math.sin(this.deathT * 0.9) * 0.14 : -0.16);
      const tail: Vec[] = [{ x: -7, y: -7 }, { x: lerp(-19, -22, T), y: lerp(-10, -12, T) }, { x: lerp(-23 + q, -34, T), y: lerp(-26, -13 + q * 2, T) }, { x: lerp(-16 + q * 2, -47, T), y: lerp(-40, -11 + q * 3, T) }, { x: lerp(-5 + q * 4, -55, T), y: lerp(-43, -6 + q * 3, T) }];
brush(g, tone, tail, q, [D, R, O, K]);
      fillWith(g, tone(D), () => ellipse(g, -3, -5.4, 8, 6.4, -0.2)); fillWith(g, tone(R), () => smoothClosed(g, [{ x: -9, y: -6 }, { x: -6, y: -14 }, { x: 1, y: -20 }, { x: 6, y: -17 }, { x: 6, y: -8 }, { x: 0, y: -3 }], 0.9)); fillWith(g, tone(K), () => smoothClosed(g, [{ x: 6, y: -17 }, { x: 6.6, y: -9 }, { x: 2, y: -4 }, { x: 2.4, y: -12 }], 0.9));
      for (const x of [-4, 3]) line(g, [{ x, y: -4 }, { x: x + 1 + (run ? Math.sin(this.clock * 0.9 + x) * 5 : 0), y: -0.8 }, { x: x + 5, y: -0.8 }], tone(D), 2.6);
      g.save(); g.translate(4, -21); g.rotate(-0.1 - look * 0.25 - up * 0.2); // the head: tufted ears, a cream muzzle, outraged eyes
      for (const x of [-4, 1]) fillWith(g, tone(R), () => { g.moveTo(x - 2, -3); g.lineTo(x - 2.4, -10.4); g.lineTo(x + 2.4, -4); g.closePath(); }); fillWith(g, tone(R), () => ellipse(g, 0, 0, 7, 5.6, 0.1)); fillWith(g, tone(K), () => ellipse(g, 4, 1.8, 4.2, 3)); fillWith(g, tone('#1a0d10'), () => { circle(g, 2.6, -1.4, 1.6); circle(g, 7.8, 0.8, 1); }); fillWith(g, tone('#fff'), () => circle(g, 3.1, -2, 0.6)); if (s === 'blow') line(g, [{ x: 0.4, y: -4.4 }, { x: 4.6, y: -3 }], tone(D), 1.2); if (this.dead) fillWith(g, tone('#1a0d10'), () => ellipse(g, 6, 3.6, 1.5, 1.2)); g.restore();
      const a = up > 0 ? up : 0, h: Vec = { x: lerp(10, -3, a) + (up < 0 ? 6 : 0), y: lerp(-11, -33, a) + (up < 0 ? 2 : 0) }; for (const o of [0, 3]) { line(g, [{ x: 1 + o, y: -15 }, { x: lerp(7, 1 + o * 2, a), y: lerp(-10, -24, a) }, { x: h.x + o - 1, y: h.y }], tone(R), 2.8); fillWith(g, tone(D), () => circle(g, h.x + o - 1, h.y, 1.7)); }
      if (s === 'blow' && t < LET_GO) { g.save(); g.translate(h.x + 1, h.y - 5); coconut(g, tone, 0); g.restore(); }
    }, '#ffe0b0');
  }
}
/**
 * The tail: a thin root, then fur as thick as the animal, then a soft point. Its edge is locks of hair that lie back along
 * it, dark outside, red within, a lit parting down the middle.
 */
function brush(g: CanvasRenderingContext2D, tone: (c: string) => string, spine: Vec[], q: number, [dark, red, lit, pale]: string[]) {
  const N = 18, at = (k: number): Vec => { const f = Math.min(3.999, k * 4), i = Math.floor(f), t = f - i, P = (n: number) => spine[clamp(n, 0, 4)], a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), h = (p0: number, p1: number, p2: number, p3: number) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t); return { x: h(a.x, b.x, c.x, d.x), y: h(a.y, b.y, c.y, d.y) }; };
  const S = Array.from({ length: N + 1 }, (_, i) => at(i / N)), nor = S.map((_, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(N, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }; });
  const wide = (k: number) => 2.4 + 9.4 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(k, 0.72) * 0.97)), 0.8);
  const shape = (m: number, shag: number) => { // down one side in locks, round the point, and back up the other
    const e = (i: number, s: number, more: number): Vec => { const w = wide(i / N) * m + more; return { x: S[i].x + nor[i].x * s * w, y: S[i].y + nor[i].y * s * w }; }, tip = { x: S[N].x + nor[N].y * 7 * m, y: S[N].y - nor[N].x * 7 * m }, o: Vec[] = [];
    for (let i = 0; i < N; i++) { o.push(e(i, 1, 0)); if (i % 2) o.push(e(Math.min(N, i + 1), 1, shag * (0.7 + 0.5 * Math.sin(i * 2.7 + q)))); } o.push(tip); for (let i = N - 1; i >= 0; i--) { if (i % 2) o.push(e(Math.min(N, i + 1), -1, shag * (0.7 + 0.5 * Math.cos(i * 1.9 + q)))); o.push(e(i, -1, 0)); }
    smoothClosed(g, o, 0.85);
  };
  fillWith(g, tone(dark), () => shape(1, 2.3)); fillWith(g, tone(red), () => shape(0.76, 1.7));
  const hair = (from: number, to: number, off: number, len: number, col: string, w: number) => { for (let i = from; i < to; i++) { const s = i % 2 ? 1 : -1, z = wide(i / N) * off * (0.6 + 0.4 * Math.sin(i * 3.1)), a = { x: S[i].x + nor[i].x * s * z, y: S[i].y + nor[i].y * s * z }, d = { x: nor[i].y, y: -nor[i].x }; line(g, [a, { x: a.x + d.x * len * 0.5 + nor[i].x * s * 0.8, y: a.y + d.y * len * 0.5 + nor[i].y * s * 0.8 }, { x: a.x + d.x * len + nor[i].x * s * 2.4, y: a.y + d.y * len + nor[i].y * s * 2.4 }], tone(col), w); } };
  hair(2, N, 0.66, 6, dark, 1); hair(1, N, 0.3, 6.6, lit, 1.5); hair(3, N, 0.5, 5, lit, 0.8); hair(N - 4, N + 1, 0.4, 6, pale, 1.1);
}
function coconut(g: CanvasRenderingContext2D, tone: (c: string) => string, a: number) {
  g.rotate(a); fillWith(g, tone('#2a170f'), () => circle(g, 0, 0, 6.6)); fillWith(g, tone('#7d4e2d'), () => circle(g, 0, 0, 5.4)); g.lineCap = 'round'; for (let i = 0; i < 5; i++) line(g, [{ x: -4 + i * 2, y: -2.8 + (i % 2) }, { x: -3.4 + i * 2, y: 2.6 }], tone('#b07c4a'), 0.8); fillWith(g, tone('#2a170f'), () => { circle(g, 2.2, -2.4, 0.9); circle(g, 4, -0.4, 0.9); circle(g, 1.6, 0.2, 0.9); });
}
/** A thrown coconut. Anyone's: it can be cut, deflected, or blown back. */
export class Nut implements Actor {
  mine = false; private n = 0; private slow = 0; private free = 0; private t = 0; private a = 0; private set = new Set<unknown>();
  constructor(private x: number, private y: number, private vx: number, private vy: number, private from: Enemy, private hard = false) {}
  /** nothing but the edge of a step between it, a little off the ground, and him */
  private sees(w: World, q: Enemy) { for (let k = 0; k <= 1; k += 0.1) if (w.map.solidAt(this.x + (q.cx - this.x) * k, this.y - 40 + (q.cy - this.y + 40) * k)) return false; return true; }
  private back(w: World, dir: number) {
    // (one that is only lying there goes for whoever is nearest in front of him)
    const near = this.n ? w.enemies.filter((q) => !q.dead && !q.passive && !q.invuln && Math.sign(q.cx - this.x) === dir && Math.abs(q.cx - this.x) < 420 && Math.abs(q.cy - this.y) < 220 && this.sees(w, q)).sort((a, b) => Math.abs(a.cx - this.x) - Math.abs(b.cx - this.x))[0] : undefined;
    this.free = near ? 1 : 0; this.n = this.slow = 0; const e = near ?? this.from, dx = e.cx - this.x, T = clamp(Math.abs(dx) / 460, 0.25, 0.7); this.mine = true; this.set = new Set();
    if (!e.dead && Math.sign(dx) === dir) { this.vx = dx / T; this.vy = (e.cy - this.y) / T - (PULL * T) / 2; } else { this.vx = dir * 430; this.vy = -190; }
    sfx.play('wood', 1); void w;
  }
  gust(w: World, box: { x: number; y: number; w: number; h: number }, dir: number) { if (!this.mine && this.x > box.x && this.x < box.x + box.w && this.y > box.y && this.y < box.y + box.h) this.back(w, dir); }
  update(w: World): boolean {
    this.t++; if (this.slow) { this.slow++; if (!w.map.standableAt(this.x, this.y + 9)) this.slow = 0; else { this.vy = 0; this.vx *= 0.975; this.y = Math.round((this.y + 6) / 32) * 32 - 6; } } if (!this.slow) this.vy += PULL / 60; this.x += this.vx / 60; this.y += this.vy / 60; this.a += this.vx * 0.0016;
    const box = { x: this.x - 7, y: this.y - 7, w: 14, h: 14 }, p = w.player;
    if (!this.mine) {
      for (const hb of w.hitboxes) if (hb.team === 'player' && overlap(hb, box)) { this.back(w, p.facing); return true; }
      if (this.slow > 330) return this.split(w);
      if (!this.n && !this.set.has(p) && overlap(box, p.hurtbox())) { this.set.add(p); const r = enemyHitsPlayer(w, hitbox({ ...box, team: 'enemy', owner: this.from, hitSet: this.set, damage: this.hard ? 13 : 8, kbx: Math.sign(this.vx) * (this.hard ? 200 : 130), kby: -60, hitstop: 4, kind: 'proj', srcX: this.x - Math.sign(this.vx) * 20 })); if (r === 'perfect') { this.back(w, -Math.sign(this.vx) || p.facing); return true; } if (r !== 'ignored') return this.split(w); }
    } else for (const e of w.enemies) if (!e.dead && !e.passive && overlap(box, e.hurtbox())) { smite(w, e, e.isBoss ? 10 : 26, Math.sign(this.vx), this.x); return this.split(w); }
    if (!this.mine && !this.hard && this.vy >= 0 && (w.map.solidAt(this.x, this.y + 7) || (this.t > 14 && w.map.standableAt(this.x, this.y + 7) && !w.map.standableAt(this.x, this.y - 8)))) { // it bounces, rolls, and lies there
      if (this.slow) return true; this.n++; sfx.play('wood', 0.5); w.particles.dust(this.x, this.y + 6, 2); this.y -= 3; this.vx *= 0.55; this.vy *= -0.42; if (this.n > 2) { this.slow = 1; this.vy = 0; } return true;
    }
    if (this.slow && w.map.solidAt(this.x + Math.sign(this.vx) * 7, this.y - 2)) this.vx *= -0.5;
    if (this.free && this.free++ < 45) return true; // (struck off the ground, it clears the step in front of it)
    if (w.map.solidAt(this.x, this.y + 5) || (this.vy > 0 && w.map.standableAt(this.x, this.y + 6) && !w.map.standableAt(this.x, this.y - 8) && this.t > 14)) return this.split(w);
    return this.t < 700;
  }
  private split(w: World) { sfx.play('split', 0.6); w.particles.stones(this.x, this.y, 6, '#7d4e2d'); for (let i = 0; i < 7; i++) w.particles.spawn({ type: 'drop', x: this.x, y: this.y, vx: (Math.random() - 0.5) * 220, vy: -40 - Math.random() * 130, life: 0.5, size: 1.5, color: '#fbfdf6', grav: 520 }); return false; }
  draw(c: CanvasRenderingContext2D) { c.save(); c.translate(this.x, this.y); coconut(c, (k) => k, this.a); c.restore(); void TAU; void capsule; }
}
