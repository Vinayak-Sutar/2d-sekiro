import { Rect, Vec, approach } from '../core/math';
import { input } from '../core/input';
import { sfx } from '../core/audio';
import { rectSolid } from '../physics/collide';
import { TILE } from '../physics/tilemap';
import type { Works } from '../level/works';
import type { Player } from '../player/player';
import type { World } from '../world';
import { FLOAT, Water, WaterDef, splash } from './sea';
import { Bell, Boat, Deck, Palm, Shadow, Spout, WaterGate } from './rides';
import { Trial, TrialDef } from './trial';

type C = CanvasRenderingContext2D;

/** What is on this coast, and where (see src/level/coast.ts). */
export interface CoastPlan {
  waters: WaterDef[];
  palms: { foot: Vec; crown: Vec }[];
  spouts: { x: number; y: number; top: number; phase: number }[];
  /** a bell, and which water answers it */
  bells: { x: number; y: number; water: number }[];
  /** a slab that comes down in a doorway while that water stands high: column, first and last row */
  slabs: { water: number; col: number; rows: [number, number] }[];
  gate?: { cols: number[]; rows: [number, number]; lever: Vec };
  /** the ferry over the open sea: from, to, and the water it is on */
  ferry?: { x0: number; x1: number; sea: number };
  trials: TrialDef[];
}

/** Everything on the coast that moves: the sea and its tide, what he can ride, and the rings he has to win. */
export class Coast implements Works {
  readonly waters: Water[]; readonly palms: Palm[]; readonly spouts: Spout[]; readonly bells: Bell[]; readonly trials: Trial[];
  readonly gate: WaterGate | null; readonly boat: Boat | null;
  private shadow = new Shadow();
  private slabs: { water: Water; col: number; rows: [number, number]; k: number }[];
  /** what he is standing on, and what he stood on a step ago */
  deck: Deck | null = null; private rode: Deck | null = null;
  /** the water he is up to his chest in */
  afloat: Water | null = null; private wasAfloat = false;

  constructor(readonly w: World, readonly plan: CoastPlan) {
    this.waters = plan.waters.map((d) => new Water(d));
    this.palms = plan.palms.map((q) => new Palm(q.foot, q.crown));
    this.spouts = plan.spouts.map((q) => new Spout(q.x, q.y, q.top, q.phase));
    this.bells = plan.bells.map((b) => new Bell(b.x, b.y, () => this.waters[b.water].send()));
    this.slabs = plan.slabs.map((s) => ({ ...s, water: this.waters[s.water], k: 0 }));
    this.gate = plan.gate ? new WaterGate(w, plan.gate.cols, plan.gate.rows, plan.gate.lever) : null;
    const f = plan.ferry; this.boat = f ? new Boat(f.x0, f.x1, () => this.waters[f.sea].y - 8) : null;
    this.trials = plan.trials.map((d) => new Trial(d));
  }

  get room(): Rect | null { for (const q of this.trials) if (q.room) return q.room; return null; }
  /** the ring being fought in */
  get fight(): Trial | null { return this.trials.find((q) => q.on) ?? null; }
  /** the water in someone's ring, if it has any */
  pool(who: string): Water | null { const q = this.trials.find((k) => k.def.who === who); return q?.def.wet === undefined ? null : this.waters[q.def.wet]; }

  /** Into the ring of this one, by the shortest way. The fire nearest to it is the one he will wake at. */
  enter(who: string): boolean {
    const w = this.w, q = this.trials.find((k) => k.def.who === who); if (!q?.enter(w)) return false;
    const far = (s: { x: number; y: number }) => Math.hypot(s.x - w.player.cx, (s.y - q.def.floor) * 2), fire = [...w.shrines].sort((a, b) => far(a) - far(b))[0];
    if (fire) { for (const s of w.shrines) s.lit = s === fire; w.checkpoint = fire.seat; }
    return true;
  }

  reset() {
    for (const v of this.waters) if (v.def.by === 'bell') v.still();
    for (const s of this.slabs) { s.k = 0; this.bar(s, false); }
    this.boat?.home(); this.deck = this.rode = null; this.afloat = null;
    for (const q of this.trials) q.reset(this.w);
  }
  private bar(s: { col: number; rows: [number, number] }, on: boolean) { const m = this.w.map; for (let y = s.rows[0]; y <= s.rows[1]; y++) m.data[y * m.w + s.col] = on ? 1 : 0; }

  before() {
    const w = this.w, p = w.player;
    for (const v of this.waters) v.step(w);
    for (const s of this.slabs) {
      const up = s.water.k > 0.02, was = s.k;
      s.k = approach(s.k, up ? 1 : 0, 0.05);
      if (up && was === 0) sfx.play('gate', 0.5);
      if (was < 1 && s.k >= 1) { this.bar(s, true); w.camera.addTrauma(0.2); } else if (was >= 1 && s.k < 1) this.bar(s, false);
      const X = s.col * TILE; // (it does not come down on him)
      if (s.k > 0.5 && p.x + p.w > X && p.x < X + TILE && p.y + p.h > s.rows[0] * TILE && p.y < (s.rows[1] + 1) * TILE) p.x = p.cx < X + 16 ? X - p.w : X + TILE;
    }
    for (const d of this.palms) d.before(w, this.deck === d);
    this.boat?.before(w, this.deck === this.boat);
    this.gate?.step(input.pressed('up'));
    for (const q of this.trials) q.before(w);
    this.rode = this.deck; this.deck = null;
    this.wasAfloat = !!this.afloat; this.afloat = null; p.sea = null;
    if (p.state === 'dead' || p.hazardT > 0) return;
    // the sea lifts him: up through it, and no faster than is pleasant
    for (const v of this.waters) {
      const feet = p.y + p.h; if (!v.has(p.cx, feet)) continue;
      if (feet > v.y) p.sea = { y: v.y, dark: v.def.dark }; if (p.diving) break;
      const deep = feet - (v.y + FLOAT);
      if (deep > 3 && deep < 24 && rectSolid(w.map, p.x, p.y - 2, p.w, 2)) p.vy = Math.max(p.vy, 0); // (his head against the roof)
      else if (deep > 3) { p.vy = p.vy > 0 ? p.vy * 0.86 - 40 : Math.max(p.vy - 34, -250); p.airTop = p.y; p.airJumps = Math.max(p.airJumps, 1); if (w.frame % 9 === 0) w.particles.spawn({ type: 'drop', x: p.cx, y: p.y, vx: 0, vy: -50, life: 0.5, size: 1.3, color: '#dffcf4' }); }
      if (deep > -6) {
        if (this.wasAfloat && p.state === 'normal') p.x -= p.vx * 0.2 / 60; // (heavy going, a little)
        const d = input.moveX(), x = d > 0 ? p.x + p.w + 3 : p.x - 3; // over the edge of the pool, and out
        if (d && this.wasAfloat && w.map.solidAt(x, feet - 2) && !w.map.solidAt(x, feet - 38) && !w.map.solidAt(x, feet - 62) && p.vy > -60) { p.vy = -345; p.onGround = false; p.coyote = 0; }
      }
      break;
    }
  }

  bear(p: Player, feet0: number): boolean {
    if (p.state === 'dead' || p.dropT > 0 || p.diving) return false;
    const feet = p.y + p.h, m = this.w.map;
    for (const d of this.decks()) {
      if (p.x + p.w < d.x || p.x > d.x + d.w || feet < d.y - 3 || feet0 > d.y - d.dy + 6) continue;
      const y = d.y - p.h; if (rectSolid(m, p.x, y, p.w, p.h - 2)) continue;
      p.y = y; p.vy = 0; if (!rectSolid(m, p.x + d.dx, y, p.w, p.h - 2)) p.x += d.dx;
      this.deck = d; return true;
    }
    for (const v of this.waters) {
      if (!v.has(p.cx, feet)) continue;
      const to = v.y + FLOAT + Math.sin(this.w.frame * 0.06) * 1.2, off = feet - to;
      if (off < -3 || off > 26) continue;
      let y = to - p.h, low = 0; while (low < 20 && rectSolid(m, p.x, y, p.w, p.h)) { y++; low++; } // (a roof right over the water: his head against it)
      if (low >= 20 || off > (this.wasAfloat ? 9 : 26) + low) continue;
      p.y = y; p.vy = 0; this.afloat = v; return true;
    }
    return false;
  }
  private *decks(): Iterable<Deck> { if (this.boat) yield this.boat; yield* this.palms; }

  splash(p: Player, impact: number): boolean {
    if (p.diving || (p.sea && !this.afloat)) { const s = p.sea; if (s && Math.abs(p.y + p.h - s.y) < 30) splash(this.w, p.cx, s.y, Math.min(1.6, impact / 320)); return true; }
    if (!this.afloat) return false;
    splash(this.w, p.cx, this.afloat.y, Math.min(1.6, impact / 320)); return true;
  }

  step() {
    const w = this.w, p = w.player;
    if (this.rode instanceof Palm && !this.deck && p.vy < -380 && p.state !== 'dead') this.rode.fling(w);
    for (const s of this.spouts) s.step(w);
    for (const b of this.bells) b.step(w);
    for (const q of this.trials) { q.step(w); q.after(w); if (q.state === 'won' && q.def.wet !== undefined) this.waters[q.def.wet].send(0); } // (its water goes with him, and the slab in the way on lifts)
    const f = this.plan.ferry;
    if (f) { const v = this.waters[f.sea]; this.shadow.step(w, this.afloat === v || (p.diving && v.has(p.cx, p.y + p.h)), v.y, v.def.x0, v.def.x1, this.boat); }
    if (this.afloat && Math.abs(p.vx) > 60 && w.frame % 5 === 0) w.particles.spawn({ type: 'drop', x: p.cx + Math.sign(p.vx) * 7, y: this.afloat.y, vx: -p.vx * 0.3, vy: -40 - Math.random() * 50, life: 0.35, size: 1.2, color: '#eafff8', grav: 420 });
  }

  drawBack(c: C, v: Rect) {
    const t = this.w.frame / 60;
    for (const q of this.palms) if (q.crown.x > v.x - 260 && q.crown.x < v.x + v.w + 260) q.draw(c, t);
    for (const s of this.waters) s.drawBack(c, v, t);
    if (this.plan.ferry) this.shadow.draw(c, t);
    for (const s of this.spouts) if (s.x > v.x - 60 && s.x < v.x + v.w + 60) s.drawBack(c, t);
    for (const b of this.bells) if (b.x > v.x - 80 && b.x < v.x + v.w + 80) b.draw(c, t);
    this.gate?.draw(c);
    for (const s of this.slabs) if (s.k > 0) { const X = s.col * TILE, Y = s.rows[0] * TILE, H = (s.rows[1] - s.rows[0] + 1) * TILE; c.save(); c.beginPath(); c.rect(X, Y, TILE, H); c.clip(); c.translate(0, -H * (1 - s.k)); c.fillStyle = '#1c100d'; c.fillRect(X, Y, TILE, H); c.fillStyle = '#5a3a30'; c.fillRect(X + 4, Y, TILE - 8, H - 3); c.fillStyle = '#a06a48'; c.fillRect(X + 4, Y, 2.4, H - 3); c.strokeStyle = '#1c100d'; c.lineWidth = 1.4; c.strokeRect(X + 9, Y + 7, TILE - 18, H - 18); c.restore(); }
    this.boat?.draw(c, t);
    for (const q of this.trials) q.draw(c, t, v, false);
  }
  drawFront(c: C, v: Rect) {
    const t = this.w.frame / 60;
    for (const s of this.spouts) if (s.x > v.x - 60 && s.x < v.x + v.w + 60) s.drawFront(c, t);
    for (const s of this.waters) s.drawFront(c, v, t);
    for (const q of this.trials) q.draw(c, t, v, true);
  }
}
/** the sea in this level, if there is one */
export const coastOf = (w: World): Coast | null => (w.works instanceof Coast ? w.works : null);
