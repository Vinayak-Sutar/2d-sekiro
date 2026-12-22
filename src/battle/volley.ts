import { Rect, clamp, overlap, rand } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { enemyHitsPlayer } from '../combat/damage';
import { T_ONEWAY, TILE } from '../physics/tilemap';
import type { World } from '../world';

const DT = 1 / 60;
/** frames from the shout until the first arrow is down; how wide it falls, either side of its middle */
export const WARN = 84, WIDE = 118;
const N = 30, VX = -230, VY = 640, FALL = 0.62;
interface Shaft { x: number; y: number; at: number; down: number }

/**
 * A flight of arrows. First it is seen and heard: the whole flight climbs across the sky, and its shadow settles on the
 * ground where it is going to fall. Then it falls, slantwise. A roof stops it, and so does a tall shield held up, his
 * own guard, or not being there. However many arrows touch him, it is one wound.
 */
export class Volley {
  t = 0;
  private shafts: Shaft[] = [];
  private met = new Set<unknown>();
  constructor(w: World, readonly x: number, private ground: (x: number) => number) {
    for (let i = 0; i < N; i++) {
      const tx = x + ((i + 0.5) / N * 2 - 1) * WIDE + rand(-5, 5), y = ground(tx);
      this.shafts.push({ x: tx - VX * FALL, y: y - VY * FALL, at: WARN - Math.round(FALL * 60) + Math.round(rand(0, 26)), down: 0 });
    }
    sfx.play('alert', 0.6);
    void w;
  }

  /** false once every arrow is down */
  update(w: World, stuck: (x: number, y: number) => void, roofs: Rect[]): boolean {
    const t = ++this.t, p = w.player;
    if (t === 26) sfx.play('arrows', 1.2);
    let left = false, hits = 0;
    for (const s of this.shafts) {
      if (s.down) continue;
      left = true;
      if (t < s.at) continue;
      for (let k = 0; k < 2 && !s.down; k++) {
        s.x += (VX * DT) / 2; s.y += (VY * DT) / 2;
        const tip = { x: s.x - 1, y: s.y - 3, w: 2, h: 6 };
        if (!this.met.has(p) && p.state !== 'dead' && overlap(tip, p.hurtbox())) {
          const r = enemyHitsPlayer(w, hitbox({ ...tip, team: 'enemy', owner: null, hitSet: this.met, damage: 12, kind: 'proj', srcX: s.x + 24, parryable: true, crush: 0.6 }));
          if (r !== 'ignored') { this.met.add(p); s.down = 1; break; }
        }
        if (roofs.some((q) => s.x > q.x && s.x < q.x + q.w && s.y > q.y && s.y < q.y + 14)) { s.down = 1; w.particles.sparks(s.x, s.y, 2, '#ffe9c0', -Math.PI / 2, 2, 150); hits++; break; } // caught on a friend's shield
        if (w.map.solidAt(s.x, s.y) || (w.map.get(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) === T_ONEWAY && s.y % TILE < 10)) { s.down = 1; stuck(s.x, s.y); hits++; }
      }
    }
    if (hits && t % 3 === 0) sfx.play('stick', 0.35);
    return left;
  }

  draw(c: CanvasRenderingContext2D, top: number) {
    const t = this.t, k = clamp(t / 60, 0, 1), gone = clamp((t - WARN - 20) / 20, 0, 1);
    // its shadow, gathering on the ground
    c.save();
    const y = this.ground(this.x);
    c.fillStyle = `rgba(14,8,12,${0.42 * k * (1 - gone)})`;
    c.beginPath(); c.ellipse(this.x, y + 1, WIDE * (0.5 + 0.5 * k), 5 + 2 * k, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = `rgba(14,8,12,${0.4 * k * (1 - gone)})`;
    for (let i = 0; i < 16; i++) { const u = (i + 0.5) / 8 - 1, x = this.x + u * WIDE * (1.5 - 0.5 * k) + Math.sin(t * 0.2 + i) * 2, g = this.ground(x); c.fillRect(x - 5, g - 0.5, 10, 2); }
    c.restore();
    c.lineCap = 'round';
    // on its way up, over there: a dark flock crossing the top of the picture
    if (t < WARN - 24) {
      const u = t / (WARN - 24);
      c.strokeStyle = 'rgba(24,12,16,0.75)'; c.lineWidth = 1.3; c.beginPath();
      for (let i = 0; i < N; i++) {
        const lag = (i % 7) * 0.02, v = clamp(u - lag, 0, 1), x = this.x + 480 - 330 * v + (i * 37) % 110, yy = top + 70 + (i * 23) % 46 - Math.sin(v * Math.PI * 0.62) * 118, a = -0.9 + v * 1.0;
        c.moveTo(x, yy); c.lineTo(x + Math.cos(a) * 11, yy - Math.sin(a) * 11);
      }
      c.stroke();
    }
    const L = Math.hypot(VX, VY), ux = VX / L, uy = VY / L;
    for (const [col, lw, back] of [['rgba(255,236,196,0.35)', 1, 34], ['#1b1214', 2.6, 15], ['#d9c49a', 1.1, 14]] as const) {
      c.strokeStyle = col; c.lineWidth = lw; c.beginPath();
      for (const s of this.shafts) if (!s.down && t >= s.at) { c.moveTo(s.x, s.y); c.lineTo(s.x - ux * back, s.y - uy * back); }
      c.stroke();
    }
  }
}

/** Arrows standing where they fell. */
export class Stuck {
  private list: { x: number; y: number; a: number; t: number }[] = [];
  add = (x: number, y: number) => { this.list.push({ x, y, a: rand(-0.16, 0.16), t: 0 }); if (this.list.length > 130) this.list.shift(); };
  update() { for (const s of this.list) s.t++; if (this.list.length && this.list[0].t > 2400) this.list.shift(); }
  draw(c: CanvasRenderingContext2D, x0: number, x1: number) {
    const base = Math.atan2(-VY, -VX), seen = this.list.filter((s) => s.x > x0 && s.x < x1);
    if (!seen.length) return;
    c.lineCap = 'round';
    const pass = (col: string, lw: number, from: number, to: number) => {
      c.strokeStyle = col; c.lineWidth = lw; c.beginPath();
      for (const s of seen) { const a = base + s.a + (s.t < 14 ? Math.sin(s.t * 1.9) * 0.1 * (1 - s.t / 14) : 0), q = Math.cos(a), r = Math.sin(a); c.moveTo(s.x + q * from, s.y + r * from); c.lineTo(s.x + q * to, s.y + r * to); }
      c.stroke();
    };
    pass('#1b1214', 2.4, -1, 13); pass('#a98a5c', 1, 0, 13); pass('#1b1214', 3.8, 10, 14); pass('#e8dcc0', 2.2, 10, 13.6);
  }
}
