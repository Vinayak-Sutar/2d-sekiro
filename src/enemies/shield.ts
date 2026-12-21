import { TAU, clamp, easeOutCubic, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { T } from '../tuning';
import type { Hitbox } from '../combat/hitbox';
import { CustomFx, Ring } from '../render/fx';
import { drawFlames, glow } from '../render/fire';
import type { Actor, World } from '../world';

type C = CanvasRenderingContext2D;

/**
 * A shield that can be lost. Any foe can carry one.
 *
 * It has a strength, and what wears it down depends on the blow (see `wear`). Flat cuts glance off the hide; the point
 * of a thrust puts all its weight on one spot and drives the boards apart. With the numbers in `tuning.ts`:
 *
 *   thrust   22 x 3.0 = 66   one thrust goes through a shield of 60
 *   cuts     13 x 0.5 = 6.5  (24 x 0.5 = 12 for the third): a whole combination takes 25, so about eight cuts
 *   knives    8 x 0.25 = 2
 *
 * A tougher shield is only a bigger number: 120 takes two thrusts, or sixteen cuts.
 * Fire does not count as wear. It adds `heat`, and at 1 the shield is alight and lost whatever its strength was.
 */
export class Shield {
  left: number;
  heat = 0;
  /** frames it has been burning, 0 = not alight */
  burning = 0;
  /** a jolt from the last blow, 1..0 */
  jolt = 0;
  constructor(public max = T.shieldStrength) { this.left = max; }

  get whole() { return this.left > 0 && this.burning === 0; }
  get worn() { return clamp(1 - this.left / this.max, 0, 1); }

  wear(hb: Hitbox): number {
    const k = hb.kind === 'thrust' ? T.shieldThrustMult : hb.kind === 'proj' ? 0.25 : T.shieldCutMult;
    return hb.damage * k;
  }
  /** A blow lands on it. What became of it? */
  take(hb: Hitbox): 'holds' | 'splits' | 'catches' {
    this.jolt = 1;
    if (hb.fire) {
      this.heat += hb.fire;
      if (this.heat >= 1) { this.burning = 1; return 'catches'; }
      return 'holds';
    }
    this.left -= this.wear(hb);
    return this.left <= 0 ? 'splits' : 'holds';
  }
  tick() {
    this.jolt *= 0.84;
    if (this.burning > 0) this.burning++;
    else this.heat = Math.max(0, this.heat - 0.0012); // it smoulders a good while before it goes out
  }
}

export const HALF = 16.5; // half its height: it covers a man from chin to shin
const HIDE = '#b98a52', HIDE_DARK = '#85572f', RIM = '#3a2417', PAINT = '#c23a22', CHALK = '#f1e4c2', IRON = '#8b8a88', WOOD = '#e0c08a', INKY = '#16120f';

function outline(c: C, w: number, grow = 0) {
  const x = w + grow, h = HALF + grow;
  c.beginPath();
  c.moveTo(-x * 0.9, h - 1.5);
  c.quadraticCurveTo(-x * 1.1, 0, -x * 0.96, -h + 7);
  c.quadraticCurveTo(-x * 0.8, -h + 0.6, 0, -h);
  c.quadraticCurveTo(x * 0.8, -h + 0.6, x * 0.96, -h + 7);
  c.quadraticCurveTo(x * 1.1, 0, x * 0.9, h - 1.5);
  c.quadraticCurveTo(0, h + 1.4, -x * 0.9, h - 1.5);
  c.closePath();
}

/** Where cuts have opened the hide down to the wood, in the order they appear. */
const GASHES: [number, number, number, number][] = [[-0.7, -9, 0.4, -5], [0.1, 2, 0.8, 6.5], [-0.8, 5, -0.1, 9], [0.0, -13, 0.7, -8], [-0.6, -2, 0.3, 1.5], [0.2, 10, 0.8, 7], [-0.8, 12, 0.2, 13], [0.3, -2, 0.85, -6]];

/** The tall shield of ox hide over a wooden frame, a painted sun on it. Upright about the origin; `w` is half its width as seen. */
export function drawShield(c: C, w: number, worn: number, heat: number, burn: number, t: number, flat: string | null = null) {
  if (flat) { c.fillStyle = flat; outline(c, w, 0.6); c.fill(); return; }
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.fillStyle = INKY; outline(c, w, 0.9); c.fill();
  c.fillStyle = RIM; outline(c, w); c.fill();
  c.save(); outline(c, w, -1.2); c.clip();
  c.fillStyle = HIDE; c.fillRect(-w - 2, -HALF - 2, w * 2 + 4, HALF * 2 + 4);
  c.fillStyle = HIDE_DARK; // the markings of the hide
  for (const [x, y, a, b, r] of [[-0.7, -9, 0.42, 4, 0.3], [0.75, 8, 0.5, 5, -0.2], [-0.55, 12, 0.4, 2.6, 0], [0.7, -5, 0.22, 2.4, 0.4]]) { c.beginPath(); c.ellipse(x * w, y, a * w, b, r, 0, TAU); c.fill(); }
  c.fillStyle = 'rgba(40,20,10,0.28)'; c.fillRect(-w - 2, -HALF - 2, w * 0.75, HALF * 2 + 4); // the side away from the light
  // the sun, painted in chalk and red earth
  c.save(); c.translate(0, -2); c.scale(w / 7.5, 1);
  c.strokeStyle = CHALK; c.lineWidth = 1;
  c.beginPath(); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; c.moveTo(Math.cos(a) * 4.9, Math.sin(a) * 4.9); c.lineTo(Math.cos(a) * 6.7, Math.sin(a) * 6.7); } c.stroke();
  c.fillStyle = CHALK; c.beginPath(); c.arc(0, 0, 4.3, 0, TAU); c.fill();
  c.fillStyle = PAINT; c.beginPath(); c.arc(0, 0, 3.5, 0, TAU); c.fill();
  c.fillStyle = INKY; c.beginPath(); c.arc(0, 0, 1.9, 0, TAU); c.fill();
  c.fillStyle = IRON; c.beginPath(); c.arc(0, 0, 1.4, 0, TAU); c.fill();
  c.fillStyle = '#e8e4da'; c.beginPath(); c.arc(0.4, -0.45, 0.5, 0, TAU); c.fill();
  c.restore();
  for (const y of [-11.4, 8.6]) { c.strokeStyle = PAINT; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-w, y); c.quadraticCurveTo(0, y + 1.2, w, y); c.stroke(); c.strokeStyle = CHALK; c.lineWidth = 0.5; c.beginPath(); c.moveTo(-w, y + 1.4); c.quadraticCurveTo(0, y + 2.6, w, y + 1.4); c.stroke(); }
  // the cuts it has taken
  const n = Math.ceil(worn * GASHES.length);
  for (let i = 0; i < n && worn < 1; i++) {
    const [x0, y0, x1, y1] = GASHES[i];
    c.strokeStyle = '#3a2012'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0 * w, y0); c.lineTo(x1 * w, y1); c.stroke();
    c.strokeStyle = WOOD; c.lineWidth = 0.6; c.beginPath(); c.moveTo(x0 * w, y0 - 0.2); c.lineTo(x1 * w, y1 - 0.2); c.stroke();
  }
  // scorched, then eaten away from where the fire struck it
  const sing = Math.max(clamp(heat, 0, 1) * 0.5, burn);
  if (sing > 0.02) {
    const r = 5 + 24 * sing, edge = (q: number) => { c.beginPath(); for (let i = 0; i <= 18; i++) { const a = (i / 18) * TAU, z = q * (1 + 0.13 * Math.sin(a * 5 + 1.3) + 0.08 * Math.sin(a * 3 + t * 2)); c.lineTo(Math.cos(a) * z * 0.8, -1 + Math.sin(a) * z); } c.closePath(); };
    c.globalAlpha = 0.5; c.fillStyle = '#2a1409'; edge(r * 1.22); c.fill();
    c.globalAlpha = 0.92; c.fillStyle = '#1a0f0a'; edge(r); c.fill();
    c.globalAlpha = 1;
    if (burn > 0) {
      c.strokeStyle = '#ff7a26'; c.lineWidth = 1.6; edge(r); c.stroke();
      c.strokeStyle = '#ffd98a'; c.lineWidth = 0.6; edge(r * 0.97); c.stroke();
      for (let i = 0; i < 9; i++) { const a = i * 2.4, q = r * 0.8 * Math.sqrt((i + 1) / 9); c.globalAlpha = 0.45 + 0.45 * Math.sin(t * 8 + i * 2); c.fillStyle = '#ff8a30'; c.beginPath(); c.arc(Math.cos(a) * q * 0.8, Math.sin(a) * q, 0.7, 0, TAU); c.fill(); }
    }
  }
  c.restore();
  // stitches round the rim, and the light on its near edge
  c.setLineDash([1.1, 1.9]); c.strokeStyle = 'rgba(240,215,165,0.65)'; c.lineWidth = 0.45; outline(c, w, -0.6); c.stroke(); c.setLineDash([]);
  c.strokeStyle = '#f0d3a0'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(w * 0.94, -HALF + 8); c.quadraticCurveTo(w * 1.1, 0, w * 0.9, HALF - 3); c.stroke();
  c.restore();
}

/** Fire standing all the way up it. `k` 0..1: how well it burns. */
export function drawShieldFire(c: C, w: number, t: number, k: number) {
  glow(c, 0, -4, 46 * k, '255,140,50', 0.5 * k);
  c.save(); c.globalAlpha *= 0.93;
  drawFlames(c, 0, -2, w * 2.2, 33, t + 1.4, 5, k);       // off the top, behind the rest
  drawFlames(c, 0, HALF * 0.62, w * 2.5, 25, t, 2, k);
  drawFlames(c, 1, HALF + 1, w * 2.1, 17, t + 3.1, 8, k * 0.9);
  c.restore();
}

/** Split: the hide torn open round the hole, and the pieces flying. */
export class Splinters implements Actor {
  private t = 0;
  private bits: { a0: number; a1: number; x: number; y: number; vx: number; vy: number; rot: number; vr: number; still: boolean }[];
  constructor(w: World, x: number, y: number, dir: number, private face: number, private floor: number, private worn: number, plain = false) {
    const cuts = [0.2, 1.35, 2.5, 3.75, 5.1].map((a) => a + rand(-0.2, 0.2));
    this.bits = cuts.map((a0, i) => {
      const a1 = i < 4 ? cuts[i + 1] : cuts[0] + TAU, m = (a0 + a1) / 2;
      return { a0, a1, x: x + Math.cos(m) * 5 * face, y: y + Math.sin(m) * 9, vx: dir * rand(70, 210) + Math.cos(m) * 110 * face, vy: -rand(90, 250) + Math.sin(m) * 110, rot: 0, vr: rand(-12, 12), still: false };
    });
    sfx.play('split');
    w.time.stop(10);
    w.camera.addTrauma(0.4);
    w.camera.kick(0.04);
    input.rumble(200, 0.6, 1);
    if (!plain) w.fx.push(new Ring(x, y, 6, 52, 0.3, '#fff0cc', 4));
    if (!plain) w.fx.push(new CustomFx(0.2, (c, k) => { // the line of the thrust, right through it
      c.fillStyle = '#fffdf0'; c.globalAlpha = 1 - k;
      const L = 40 + 60 * easeOutCubic(k), h = 5 * (1 - k);
      c.beginPath(); c.moveTo(x - dir * 34, y); c.lineTo(x, y - h); c.lineTo(x + dir * L, y); c.lineTo(x, y + h); c.fill(); c.globalAlpha = 1;
    }));
    chips(w, x, y, dir, 26);
    w.particles.sparks(x, y, 12, '#ffe9c0', dir > 0 ? 0 : Math.PI, 1.3, 420);
  }
  update(): boolean {
    this.t++;
    for (const b of this.bits) {
      if (b.still) continue;
      b.vy += 1100 / 60; b.x += b.vx / 60; b.y += b.vy / 60; b.rot += b.vr / 60; b.vx *= 0.985;
      if (b.y > this.floor - 3) {
        b.y = this.floor - 3;
        if (b.vy < 110) { b.still = true; b.rot = Math.round(b.rot / Math.PI) * Math.PI + Math.PI / 2 + rand(-0.12, 0.12); } else { b.vy *= -0.3; b.vx *= 0.55; b.vr *= 0.5; }
      }
    }
    return this.t < 200;
  }
  draw(c: C) {
    for (const b of this.bits) {
      const m = (b.a0 + b.a1) / 2, cx = Math.cos(m) * 5, cy = Math.sin(m) * 9;
      c.save();
      c.globalAlpha = clamp((200 - this.t) / 40, 0, 1);
      c.translate(b.x, b.y); c.rotate(b.rot); c.scale(this.face, 1); c.translate(-cx, -cy);
      c.beginPath(); c.moveTo(0, -2);
      for (let i = 0; i <= 5; i++) { const a = b.a0 + ((b.a1 - b.a0) * i) / 5; c.lineTo(Math.cos(a) * 40, -2 + Math.sin(a) * 40); }
      c.closePath(); c.clip();
      drawShield(c, 7.5, Math.min(0.9, this.worn), 0, 0, 0);
      c.restore();
    }
  }
}

/** Thrown away: turning over in the air, then lying where it fell. Alight, it burns down to nothing there. */
export class Cast implements Actor {
  private t = 0;
  private rot: number;
  private vr: number;
  private down = 0;
  constructor(private x: number, private y: number, private vx: number, private vy: number, private face: number, private floor: number, private worn: number, private alight: boolean) {
    this.rot = 0; this.vr = (vx > 0 ? 1 : -1) * 9;
  }
  update(w: World): boolean {
    this.t++;
    if (!this.down) {
      this.vy += 900 / 60;
      const nx = this.x + this.vx / 60;
      if (w.map.solidAt(nx + Math.sign(this.vx) * 8, this.y)) this.vx *= -0.3; else this.x = nx;
      this.y += this.vy / 60; this.rot += this.vr / 60;
      if (this.y >= this.floor - 4) {
        this.y = this.floor - 4; this.down = 1;
        sfx.play('wood', 0.8); w.particles.dust(this.x, this.floor, 7);
        if (this.alight) w.particles.embers(this.x, this.floor - 6, 18, '#ffb04a', 120);
        this.rot = (Math.round((this.rot - Math.PI / 2) / Math.PI) * Math.PI) + Math.PI / 2;
      }
    } else this.down++;
    if (this.alight && this.t % 3 === 0 && this.down < 190) w.particles.embers(this.x + rand(-12, 12), this.y - 6, 1, Math.random() < 0.5 ? '#ff9a4a' : '#ffd257', 34);
    return this.down < (this.alight ? 240 : 170);
  }
  draw(c: C) {
    const t = this.t / 60, burn = this.alight ? clamp(0.55 + this.down / 260, 0, 1) : 0, k = this.alight ? clamp((230 - this.down) / 110, 0, 1) : 0;
    c.save();
    c.translate(this.x, this.y);
    c.globalAlpha = clamp(((this.alight ? 240 : 170) - this.down) / 45, 0, 1);
    c.save();
    if (this.down) c.scale(1, 0.42); // lying flat, seen from the side
    c.rotate(this.rot); c.scale(this.face, 1);
    drawShield(c, 7.5, this.worn, 0, burn, t);
    c.restore();
    if (k > 0) {
      glow(c, 0, -6, 52 * k, '255,140,50', 0.5 * k);
      const flat = this.down ? 1 : Math.abs(Math.sin(this.rot));
      drawFlames(c, 0, 4 + 6 * (1 - flat), 14 + 22 * flat, 30 * (0.55 + 0.45 * k), t, 3, k);
    }
    c.restore();
  }
}

/** Splinters of wood and shreds of hide. */
export function chips(w: World, x: number, y: number, dir: number, n: number) {
  for (let i = 0; i < n; i++) w.particles.spawn({ type: 'stone', x: x + rand(-3, 3), y: y + rand(-9, 9), vx: dir * rand(-60, 200), vy: rand(-260, 20), life: rand(0.35, 0.8), size: rand(0.9, 2.3), color: [WOOD, HIDE, HIDE_DARK][i % 3], grav: 900, rot: rand(0, TAU), vr: rand(-16, 16), drag: 0.98 });
}
