import { Vec, clamp, rand, overlap, Rect } from '../core/math';
import { sfx } from '../core/audio';
import { TILE } from '../physics/tilemap';
import { TextPop } from '../render/fx';
import type { World } from '../world';
import type { Enemy } from '../enemies/enemy';
import type { LootDef } from './level01';

/**
 * What a level gives back for clearing it.
 *
 * - **Pran** (life breath): taken from every foe who falls, as wisps that fly into him. The currency of growth.
 *   Dying drops all of it where he last stood; reach that spot again to take it back. Die again first, and it is gone.
 * - **Gold**: coins, from pots, chests and now and then a foe. They spill and bounce; walk near and they come to you.
 * - **Relics**: five to a level, put where only the curious go. They are counted, nothing more yet.
 *
 * The purse belongs to the world and outlives a change of level; what has been broken, opened or taken in a level
 * stays so until that level is loaded again.
 */
export class Purse {
  pran = 0;
  gold = 0;
  /** level id : relic id */
  relics = new Set<string>();
  /** frames since each last changed (the HUD brightens the number) */
  pranT = 99;
  goldT = 99;
  relicT = 99;
  /** what was dropped on dying, and where */
  lost: { x: number; y: number; pran: number; level: string } | null = null;

  addPran(n: number) { if (n > 0) { this.pran += n; this.pranT = 0; } }
  addGold(n: number) { if (n > 0) { this.gold += n; this.goldT = 0; } }
  tick() { this.pranT++; this.goldT++; this.relicT++; }
}

/** What each foe's breath is worth, and how much gold he may carry. */
const WORTH: Record<string, [pran: number, gold: number]> = {
  Padati: [30, 4], Dhalait: [45, 6], Gadadhar: [60, 8], Dvarapala: [160, 25],
  'Maha Gadadhar': [220, 40], Pattadhar: [240, 40], Gajraj: [260, 40], Senapati: [420, 60],
  Husk: [20, 3], Spearman: [30, 4], Shadow: [35, 4], Ronin: [60, 8], 'Oni Monk': [70, 8], 'Shield Brute': [60, 6],
  Chamgadar: [10, 0], 'Matka Chor': [15, 0], Bichhu: [25, 3], Kathputli: [35, 5], Golandaz: [30, 6],
  Khekda: [15, 0], Chhatri: [10, 0], Udan: [10, 0], Shekru: [15, 0], Khalashi: [30, 4], Dakait: [40, 8], Bandukchi: [40, 8], Bandar: [12, 0],
  Chekavar: [230, 40], Karkata: [240, 40], Tandel: [260, 45], Kalinga: [420, 60], Rakhandar: [460, 70], Makara: [600, 100],
  'Lantern Archer': [25, 3], 'Kagerō': [300, 40], 'Jade Sentinel': [400, 50],
};

export const RELICS: Record<string, { name: string; color: string }> = {
  floor: { name: 'Conch of the Floor', color: '#f1e4c2' },
  'under-bridge': { name: 'Rudraksha Bead', color: '#c8733a' },
  'hook-branch': { name: 'Peacock Feather', color: '#3fb3a6' },
  shaft: { name: 'Bronze Temple Bell', color: '#d9a441' },
  crown: { name: 'Lotus Seal', color: '#e88aa0' },
  tide: { name: 'Shell of the Low Tide', color: '#f3c9b0' },
  treetop: { name: 'Double Coconut', color: '#b98a4a' },
  'cliff-head': { name: 'Sea Eagle Feather', color: '#e9e2cf' },
  urchins: { name: 'Black Pearl', color: '#8f86c8' },
  crow: { name: 'Sailor\'s Compass', color: '#e0b357' },
  sluice: { name: 'Gold Fanam', color: '#ffd35a' },
};

const GRAV = 900;

/** One coin: thrown out, falls, bounces, settles; comes to him when he is near. */
class Coin {
  vx: number; vy: number;
  t = 0;
  rest = false;
  taken = false;
  spin = rand(0, 6);
  constructor(public x: number, public y: number, public value: number) {
    const a = rand(-Math.PI * 0.85, -Math.PI * 0.15);
    const s = rand(110, 230);
    this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s;
  }

  update(w: World, dt: number) {
    this.t += dt;
    const p = w.player, dx = p.cx - this.x, dy = p.cy - this.y, d = Math.hypot(dx, dy);
    if (this.t > 0.35 && p.state !== 'dead' && d < 80) {
      // drawn in: faster the nearer it gets
      const pull = 520 * (1 - d / 96) + 120;
      this.x += (dx / (d || 1)) * pull * dt; this.y += (dy / (d || 1)) * pull * dt;
      this.rest = false; this.vx = this.vy = 0;
      if (d < 12) { this.taken = true; w.purse.addGold(this.value); sfx.play('coin', this.value > 1 ? 0.8 : 0.5); }
      return;
    }
    if (this.rest) return;
    this.vy = Math.min(this.vy + GRAV * dt, 600);
    const nx = this.x + this.vx * dt;
    if (w.map.solidAt(nx, this.y - 2)) this.vx *= -0.5; else this.x = nx;
    const ny = this.y + this.vy * dt;
    // lands on anything that can be stood on (branches too), from above only
    if (this.vy > 0 && Math.floor(ny / TILE) > Math.floor(this.y / TILE) && w.map.standableAt(this.x, ny)) {
      this.y = Math.floor(ny / TILE) * TILE;
      if (this.vy > 120) { this.vy *= -0.38; this.vx *= 0.6; if (this.vy < -40) sfx.play('coin', 0.15); }
      else { this.vy = 0; this.vx = 0; this.rest = true; }
    } else if (this.vy < 0 && w.map.solidAt(this.x, ny - 3)) this.vy = 0;
    else this.y = ny;
    this.vx *= 0.995;
  }

  draw(ctx: CanvasRenderingContext2D, frame: number) {
    const r = this.value > 1 ? 3.6 : 2.6, sq = Math.abs(Math.cos(this.spin + frame * 0.09));
    ctx.fillStyle = '#5a3c12';
    ctx.beginPath(); ctx.ellipse(this.x, this.y - r, r * Math.max(0.25, sq) + 0.6, r + 0.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = this.value > 1 ? '#ffd56a' : '#e8b04a';
    ctx.beginPath(); ctx.ellipse(this.x, this.y - r, r * Math.max(0.2, sq), r, 0, 0, Math.PI * 2); ctx.fill();
    if (sq > 0.6) { ctx.fillStyle = '#fff3c4'; ctx.fillRect(this.x - 0.6, this.y - r * 1.5, 1.2, r * 0.7); }
  }
}

/** A wisp of breath, flying from the fallen into him. */
class Wisp {
  t = 0;
  vx = rand(-140, 140);
  vy = rand(-220, -80);
  done = false;
  trail: Vec[] = [];
  constructor(public x: number, public y: number, public value: number, public delay: number) {}
  update(w: World, dt: number) {
    if ((this.delay -= dt) > 0) return;
    this.t += dt;
    const p = w.player, dx = p.cx - this.x, dy = p.cy - 6 - this.y, d = Math.hypot(dx, dy);
    const pull = clamp(this.t * 2.2, 0, 1);
    this.vx += ((dx / (d || 1)) * 520 - this.vx) * pull * 0.12;
    this.vy += ((dy / (d || 1)) * 520 - this.vy) * pull * 0.12;
    this.trail.unshift({ x: this.x, y: this.y }); if (this.trail.length > 7) this.trail.pop();
    this.x += this.vx * dt; this.y += this.vy * dt;
    if ((d < 14 && this.t > 0.15) || this.t > 2.5) {
      this.done = true;
      w.purse.addPran(this.value);
      w.particles.glow(p.cx, p.cy - 6, 14, 'rgba(190,240,255,0.5)', 0.18);
      sfx.play('pran', 0.35);
    }
  }
  draw(ctx: CanvasRenderingContext2D) {
    if (this.delay > 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.trail.forEach((q, i) => {
      ctx.globalAlpha = 0.35 * (1 - i / this.trail.length);
      ctx.fillStyle = '#9fe6ff';
      ctx.beginPath(); ctx.arc(q.x, q.y, 2.6 - i * 0.25, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(this.x, this.y, 0.3, this.x, this.y, 7);
    g.addColorStop(0, 'rgba(250,255,255,0.95)'); g.addColorStop(0.35, 'rgba(150,225,255,0.5)'); g.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = g; ctx.fillRect(this.x - 7, this.y - 7, 14, 14);
    ctx.restore();
  }
}

/** Something that stands in the level: a pot to break, a chest to open, a relic to take. */
class Thing {
  done = false;
  hits = 0;
  /** walked off with (Matka Chor): not even shards are left */
  gone = false;
  t = rand(0, 10);
  open = 0;
  constructor(public def: LootDef, public key: string) {}
  get box(): Rect {
    const { x, y, kind } = this.def;
    if (kind === 'pot') return { x: x - 9, y: y - 22, w: 18, h: 22 };
    if (kind === 'chest') return { x: x - 15, y: y - 20, w: 30, h: 20 };
    return { x: x - 9, y: y - 34, w: 18, h: 22 };
  }
}

export class Loot {
  private things: Thing[] = [];
  private coins: Coin[] = [];
  private wisps: Wisp[] = [];
  private paid = new WeakSet<Enemy>();
  /** how many relics the level holds */
  total = 0;

  constructor(private levelId: string, defs: LootDef[], purse: Purse) {
    for (const d of defs) {
      const key = `${levelId}:${d.id ?? `${d.kind}@${d.x},${d.y}`}`;
      const t = new Thing(d, key);
      if (d.kind === 'relic') { this.total++; if (purse.relics.has(key)) t.done = true; }
      this.things.push(t);
    }
  }

  /** relics found in this level */
  found(purse: Purse) { return this.things.filter((t) => t.def.kind === 'relic' && purse.relics.has(t.key)).length; }

  update(w: World, dt: number) {
    const p = w.player, purse = w.purse;
    // the fallen give up their breath
    for (const e of w.enemies) {
      if (!(e.dead || e.spared) || this.paid.has(e)) continue;
      this.paid.add(e);
      if (w.battle && !e.credit) continue; // (another man's work)
      const worth = WORTH[e.name];
      if (!worth) continue; // training posts and lanterns have none
      const [pran, gold] = worth, n = Math.max(3, Math.min(10, Math.round(pran / 15)));
      for (let i = 0; i < n; i++) this.wisps.push(new Wisp(e.cx + rand(-6, 6), e.cy + rand(-10, 4), Math.round(pran / n) + (i === 0 ? pran % n : 0), 0.35 + i * 0.05));
      if (gold && Math.random() < 0.6) this.spill(e.cx, e.feetY - 10, Math.round(gold * rand(0.5, 1.2)));
    }
    // his own breath, waiting where he fell
    const lost = purse.lost?.level === this.levelId ? purse.lost : null;
    if (lost && p.state !== 'dead' && Math.abs(p.cx - lost.x) < 18 && Math.abs(p.y + p.h - lost.y) < 30) {
      purse.addPran(lost.pran);
      w.fx.push(new TextPop(lost.x, lost.y - 46, `Pran regained  +${lost.pran}`, '#bfeaff', 9, 1.4));
      w.particles.sparks(lost.x, lost.y - 16, 16, '#bfeaff');
      sfx.play('relic', 0.6);
      purse.lost = null;
    }
    // relics: walk into them
    const hb = p.hurtbox();
    for (const t of this.things) {
      t.t += dt;
      if (t.done) { if (t.def.kind === 'chest') t.open = Math.min(1, t.open + dt * 4); continue; }
      if (t.def.kind === 'relic' && p.state !== 'dead' && overlap(hb, t.box)) {
        t.done = true;
        purse.relics.add(t.key); purse.relicT = 0;
        const r = RELICS[t.def.id ?? ''] ?? { name: 'A relic', color: '#e8b04a' };
        w.fx.push(new TextPop(t.def.x, t.def.y - 52, `${r.name}  (${this.found(purse)}/${this.total})`, r.color, 10, 2));
        w.particles.sparks(t.def.x, t.def.y - 24, 22, r.color);
        w.particles.glow(t.def.x, t.def.y - 24, 40, 'rgba(255,230,160,0.6)', 0.4);
        w.time.hitstop = Math.max(w.time.hitstop, 4);
        sfx.play('relic');
      }
    }
    for (const c of this.coins) c.update(w, dt);
    this.coins = this.coins.filter((c) => !c.taken);
    for (const s of this.wisps) s.update(w, dt);
    this.wisps = this.wisps.filter((s) => !s.done);
  }

  /** His blade (or fire) struck something: pots and chests answer. */
  strike(w: World, hb: Rect & { hitSet: Set<unknown> }) {
    for (const t of this.things) {
      if (t.done || t.def.kind === 'relic' || hb.hitSet.has(t) || !overlap(hb, t.box)) continue;
      hb.hitSet.add(t);
      const { x, y } = t.def;
      if (t.def.kind === 'pot') {
        t.done = true;
        sfx.play('pot');
        w.particles.stones(x, y - 10, 9, '#9a4f2c');
        w.particles.dust(x, y - 4, 6);
        this.spill(x, y - 10, Math.round(rand(4, 9)));
      } else {
        t.hits++;
        sfx.play('wood', 0.7);
        w.particles.stones(x, y - 12, 4, '#4a3020');
        if (t.hits >= 2) {
          t.done = true;
          sfx.play('relic', 0.7);
          w.particles.sparks(x, y - 18, 20, '#ffd56a', -Math.PI / 2, 1.6, 260);
          this.spill(x, y - 18, 60);
          w.fx.push(new TextPop(x, y - 46, 'Treasure', '#ffd56a', 10, 1.2));
        }
      }
    }
  }

  /** The nearest whole pot on this floor, for one who wants to hide in it (never one under the hero's nose). */
  potNear(x: number, y: number, reach: number, notNear: number): { x: number; take: () => void } | null {
    let best: Thing | null = null;
    for (const t of this.things) if (!t.done && t.def.kind === 'pot' && Math.abs(t.def.y - y) < 6 && Math.abs(t.def.x - x) < reach && Math.abs(t.def.x - notNear) > 60 && (!best || Math.abs(t.def.x - x) < Math.abs(best.def.x - x))) best = t;
    return best && { x: best.def.x, take: () => { best!.done = best!.gone = true; } };
  }

  /** Throw out this much gold as coins (big ones are worth five). */
  spill(x: number, y: number, gold: number) {
    const big = Math.floor(gold / 10);
    for (let i = 0; i < big; i++) this.coins.push(new Coin(x, y, 5));
    for (let i = 0; i < gold - big * 5; i++) this.coins.push(new Coin(x, y, 1));
  }

  /** What stands in the level (drawn with the scenery, behind the fighters). */
  drawBack(ctx: CanvasRenderingContext2D, w: World) {
    const lost = w.purse.lost;
    if (lost?.level === this.levelId) drawLost(ctx, lost.x, lost.y, w.frame / 60);
    for (const t of this.things) {
      const { x, y, kind } = t.def;
      if (kind === 'pot') { if (!t.done) drawPot(ctx, x, y, t.t); else if (!t.gone) drawShards(ctx, x, y); }
      else if (kind === 'chest') drawChest(ctx, x, y, t.open, t.hits && !t.done ? Math.sin(t.t * 60) * 1.2 : 0);
      else if (!t.done) drawRelic(ctx, x, y, t.t, RELICS[t.def.id ?? '']?.color ?? '#e8b04a', t.def.id ?? '');
    }
  }

  /** Coins and wisps, over the fighters. */
  drawFront(ctx: CanvasRenderingContext2D, w: World) {
    for (const c of this.coins) c.draw(ctx, w.frame);
    for (const s of this.wisps) s.draw(ctx);
  }
}

// ───────────────────────────────────────────── drawing

/** `lid`: how far it is lifted, by something inside. */
export function drawPot(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, lid = 0) {
  const wob = Math.sin(t * 1.3) * 0.02;
  ctx.save(); ctx.translate(x, y); ctx.rotate(wob);
  ctx.fillStyle = '#16120f';
  ctx.beginPath(); ctx.ellipse(0, -9, 10.5, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(-5.5, -22, 11, 6);
  ctx.fillStyle = '#9a4f2c';
  ctx.beginPath(); ctx.ellipse(0, -9, 9, 8.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(-4.2, -21, 8.4, 5);
  ctx.fillStyle = '#c06a3b';
  ctx.beginPath(); ctx.ellipse(-2.6, -11, 4, 5, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e8c27a'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(-8.5, -11); ctx.quadraticCurveTo(0, -8, 8.5, -11); ctx.stroke(); // a painted band
  ctx.fillStyle = '#16120f'; ctx.fillRect(-6, -23, 12, 2.2);
  if (lid > 0.1) {
    ctx.fillStyle = '#0c0808'; ctx.fillRect(-5, -23 - lid, 10, lid + 2);
    for (const s of [-1, 1]) { ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.ellipse(s * 2.1, -21.6 - lid * 0.4, 1.35, Math.min(1.5, lid * 0.4), 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#16120f'; ctx.fillRect(s * 2.1 - 0.35, -22.6 - lid * 0.4, 0.8, 2); }
    ctx.fillStyle = '#16120f'; ctx.beginPath(); ctx.ellipse(0, -23.4 - lid, 7.2, 2.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9a4f2c'; ctx.beginPath(); ctx.ellipse(-0.6, -24 - lid, 5.4, 1.2, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawShards(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = '#6e3a22';
  for (const [dx, w, h] of [[-8, 5, 2.4], [-2, 4, 3], [4, 6, 2], [9, 3, 2]]) ctx.fillRect(x + dx - w / 2, y - h, w, h);
}

function drawChest(ctx: CanvasRenderingContext2D, x: number, y: number, open: number, shake: number) {
  ctx.save(); ctx.translate(x + shake, y);
  ctx.fillStyle = '#16120f'; ctx.fillRect(-16, -16, 32, 16);
  ctx.fillStyle = '#5b3a22'; ctx.fillRect(-14.5, -14.5, 29, 13.5);
  ctx.fillStyle = '#c9963c'; ctx.fillRect(-14.5, -9, 29, 2); ctx.fillRect(-2, -12, 4, 6);
  if (open > 0) { // light from inside
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, -16, 1, 0, -16, 26);
    g.addColorStop(0, `rgba(255,220,120,${0.6 * open})`); g.addColorStop(1, 'rgba(255,200,90,0)');
    ctx.fillStyle = g; ctx.fillRect(-28, -44, 56, 34); ctx.restore();
  }
  // the lid, swinging back on its hinge
  ctx.translate(-15, -16); ctx.rotate(-open * 1.9);
  ctx.fillStyle = '#16120f';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -5); ctx.quadraticCurveTo(15, -12, 31, -5); ctx.lineTo(31, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6d4628';
  ctx.beginPath(); ctx.moveTo(1.4, -0.8); ctx.lineTo(1.4, -4.4); ctx.quadraticCurveTo(15, -10.4, 29.6, -4.4); ctx.lineTo(29.6, -0.8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c9963c'; ctx.fillRect(13.5, -9.5, 4, 9);
  ctx.restore();
}

/** A relic hangs in the air in its own light, turning slowly. */
function drawRelic(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, color: string, id: string) {
  const cy = y - 24 + Math.sin(t * 2.2) * 3;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 0.75 + 0.25 * Math.sin(t * 3.1);
  const g = ctx.createRadialGradient(x, cy, 1, x, cy, 22 * pulse + 6);
  g.addColorStop(0, 'rgba(255,240,190,0.75)'); g.addColorStop(0.4, 'rgba(255,214,120,0.28)'); g.addColorStop(1, 'rgba(255,200,90,0)');
  ctx.fillStyle = g; ctx.fillRect(x - 30, cy - 30, 60, 60);
  // a few motes rising from it
  for (let i = 0; i < 4; i++) {
    const k = (t * 0.5 + i / 4) % 1;
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = '#fff2c0';
    ctx.fillRect(x + Math.sin(i * 2.1 + t) * 8, cy + 6 - k * 26, 1.4, 1.4);
  }
  ctx.restore();
  ctx.save(); ctx.translate(x, cy); ctx.rotate(Math.sin(t * 1.4) * 0.12);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const ink = '#16120f';
  if (id === 'floor') { // conch
    ctx.fillStyle = ink; ctx.beginPath(); ctx.ellipse(0, 0, 8, 5.6, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(0, 0, 6.6, 4.3, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9a77a'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(-1.5, 0.5, 2.4, 0, Math.PI * 1.6); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(5, -3); ctx.lineTo(10, -6); ctx.lineTo(7, -1); ctx.closePath(); ctx.fill();
  } else if (id === 'under-bridge') { // a string of beads
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, u = Math.cos(a) * 6, v = Math.sin(a) * 6;
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(u, v, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(u, v, 1.9, 0, Math.PI * 2); ctx.fill(); }
  } else if (id === 'hook-branch') { // peacock feather
    ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, 9); ctx.quadraticCurveTo(1, 0, 0, -9); ctx.stroke();
    ctx.fillStyle = '#2b6b3a'; ctx.beginPath(); ctx.ellipse(0, -3, 4.6, 7.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(0, -5, 3, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1d3a8a'; ctx.beginPath(); ctx.ellipse(0, -5, 1.6, 2, 0, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'shaft') { // bell
    ctx.fillStyle = ink; ctx.beginPath(); ctx.moveTo(-7.5, 5.5); ctx.quadraticCurveTo(-6.5, -7, 0, -8); ctx.quadraticCurveTo(6.5, -7, 7.5, 5.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-6, 4.5); ctx.quadraticCurveTo(-5.2, -6, 0, -6.8); ctx.quadraticCurveTo(5.2, -6, 6, 4.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(0, 7, 1.8, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-1, -11, 2, 3.5);
  } else { // lotus seal
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2;
      ctx.fillStyle = ink; ctx.beginPath(); ctx.ellipse(Math.cos(a) * 4.4, Math.sin(a) * 4.4, 4.2, 2.2, a, 0, Math.PI * 2); ctx.fill(); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2;
      ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(Math.cos(a) * 4.4, Math.sin(a) * 4.4, 3.3, 1.5, a, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#ffd56a'; ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** His lost breath: a pale flame, low to the ground, that leans after him. */
function drawLost(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y - 10, 1, x, y - 10, 26);
  g.addColorStop(0, 'rgba(200,245,255,0.7)'); g.addColorStop(0.5, 'rgba(110,190,255,0.22)'); g.addColorStop(1, 'rgba(90,160,255,0)');
  ctx.fillStyle = g; ctx.fillRect(x - 30, y - 40, 60, 44);
  for (let i = 0; i < 3; i++) {
    const s = 1 - i * 0.28, sway = Math.sin(t * 4 + i * 1.7) * 3;
    ctx.fillStyle = ['rgba(120,200,255,0.5)', 'rgba(170,230,255,0.6)', 'rgba(240,255,255,0.85)'][i];
    ctx.beginPath(); ctx.moveTo(x - 7 * s, y);
    ctx.quadraticCurveTo(x - 8 * s, y - 12 * s, x + sway, y - 26 * s - Math.sin(t * 7 + i) * 2);
    ctx.quadraticCurveTo(x + 8 * s, y - 12 * s, x + 7 * s, y); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
