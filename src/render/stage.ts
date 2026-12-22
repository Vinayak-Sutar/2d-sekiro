import { Camera } from '../core/camera';
import { hash2 } from '../core/rng';
import { clamp } from '../core/math';

/**
 * The Temple Court: a fighting-game stage. One flat stone court at dusk, the great temple behind it, a colonnade
 * hung with lamps and marigolds between the two.
 *
 * The picture is composed around the middle of the court and does not repeat. Colours get paler and warmer with
 * distance, and a bank of lit haze lies right behind the fighters, so their shapes always read against it.
 *
 * Back layers are drawn in screen space (x = 0 at the middle of the court, y = 0 on the ground line, up is minus).
 */
export interface StageDef {
  /** world y of the floor the fighters stand on */
  floorY: number;
  /** world x of the middle of the court, and of its two ends */
  cx: number; left: number; right: number;
  /** from here on the ground is trodden red earth, for wrestling and fighting (the jungle) */
  yard?: number;
}

/** A painted place to fight in: what lies behind the fighters, the floor under them, and what hangs in front. */
export interface StageArt {
  def: StageDef;
  /** two colours for what drifts in the air */
  readonly motes: [string, string];
  drawBack(ctx: CanvasRenderingContext2D, cam: Camera, viewW: number, viewH: number, dt: number): void;
  drawFloor(ctx: CanvasRenderingContext2D, camX: number, v: { x: number; y: number; w: number; h: number }): void;
  drawFront?(ctx: CanvasRenderingContext2D, cam: Camera, viewW: number, viewH: number): void;
  shadow(ctx: CanvasRenderingContext2D, x: number, feetY: number, r: number): void;
}

/** A colour starting with L is stroked as carved line work; `hollow` lets an inner shape cut a hole. */
interface Part { path: Path2D; color: string; hollow?: boolean }
interface Layer { depth: number; rise: number; parts: Part[] }

const CREST = 0.5; // how quickly a spire narrows

/** A north-Indian temple tower: a curved, ribbed spire over a moulded base, with its ringstone and finial. */
function shikhara(body: Path2D, lines: Path2D, x: number, y: number, w: number, h: number) {
  const base = h * 0.2, top = h * 0.8;
  const half = (k: number) => (w / 2) * (1 - 0.72 * Math.pow(k, 1 / CREST)); // k: 0 at the foot of the spire, 1 at its neck
  body.rect(x - w * 0.56, y - base * 0.3, w * 1.12, base * 0.3);
  body.rect(x - w * 0.5, y - base, w, base);
  const N = 12;
  body.moveTo(x - half(0), y - base);
  for (let i = 1; i <= N; i++) body.lineTo(x - half(i / N), y - base - (top - base) * (i / N));
  for (let i = N; i >= 0; i--) body.lineTo(x + half(i / N), y - base - (top - base) * (i / N));
  body.closePath();
  // the cushion-shaped ringstone, the pot, the point
  const nw = half(1) * 1.35, ny = y - top;
  body.moveTo(x + nw, ny - h * 0.02); body.ellipse(x, ny - h * 0.02, nw, h * 0.032, 0, 0, Math.PI * 2);
  body.moveTo(x + nw * 0.5, ny - h * 0.075); body.ellipse(x, ny - h * 0.075, nw * 0.5, h * 0.034, 0, 0, Math.PI * 2);
  body.moveTo(x - nw * 0.16, ny - h * 0.1); body.lineTo(x, ny - h * 0.19); body.lineTo(x + nw * 0.16, ny - h * 0.1); body.closePath();
  // carved courses and the upright ribs
  for (let i = 1; i < 11; i++) { const k = i / 11, yy = y - base - (top - base) * k; lines.moveTo(x - half(k), yy); lines.lineTo(x + half(k), yy); }
  for (const r of [-0.55, -0.2, 0.2, 0.55]) {
    lines.moveTo(x + half(0) * r, y - base);
    for (let i = 1; i <= N; i++) lines.lineTo(x + half(i / N) * r, y - base - (top - base) * (i / N));
  }
  lines.moveTo(x - w * 0.5, y - base); lines.lineTo(x + w * 0.5, y - base);
}

/** A cusped, pointed arch opening. */
function arch(p: Path2D, x: number, y: number, w: number, h: number) {
  p.moveTo(x - w / 2, y); p.lineTo(x - w / 2, y - h * 0.6);
  p.quadraticCurveTo(x - w / 2, y - h * 0.88, x, y - h);
  p.quadraticCurveTo(x + w / 2, y - h * 0.88, x + w / 2, y - h * 0.6);
  p.lineTo(x + w / 2, y); p.closePath();
}

interface Garland { x0: number; x1: number; y: number; sag: number }
interface Lamp { x: number; y: number; s: number; phase: number }

export class Stage implements StageArt {
  readonly motes: [string, string] = ['rgba(236,150,48,0.55)', 'rgba(255,226,170,0.4)']; // marigold petals, incense ash
  private layers: Layer[] = [];
  private cols: { body: Path2D; lit: Path2D; lines: Path2D };
  private garlands: Garland[] = [];
  private lamps: Lamp[] = [];
  private bells: { x: number; y: number; l: number }[] = [];
  private time = 0;

  constructor(public def: StageDef) {
    // 1. across the river: low hills, small towers, all but lost in the haze
    const hills = new Path2D(), far = new Path2D(), farL = new Path2D();
    hills.moveTo(-900, 40);
    for (let i = 0; i <= 60; i++) { const x = -900 + i * 30; hills.lineTo(x, -34 - 26 * Math.sin(x * 0.006 + 1) - 12 * Math.sin(x * 0.017) - hash2(i, 4) * 5); }
    hills.lineTo(900, 40); hills.closePath();
    for (const [x, w, h] of [[-470, 34, 92], [-420, 22, 60], [-330, 26, 74], [330, 40, 108], [384, 24, 66], [470, 30, 84], [-620, 30, 80], [600, 34, 92]]) shikhara(far, farL, x, -22, w, h);
    this.layers.push({ depth: 0.07, rise: 0.1, parts: [{ path: hills, color: '#d18a63' }, { path: far, color: '#c67d5c' }] });

    // 2. the great temple, its two lesser towers and porch
    const tb = new Path2D(), tl = new Path2D(), doors = new Path2D();
    shikhara(tb, tl, 40, -10, 150, 232);
    shikhara(tb, tl, -86, -10, 82, 138);
    shikhara(tb, tl, 166, -10, 82, 138);
    shikhara(tb, tl, -158, -10, 50, 88);
    shikhara(tb, tl, 238, -10, 50, 88);
    tb.rect(-196, -26, 472, 66);
    for (let i = 0; i < 4; i++) { tb.rect(-214 - i * 14, -10 + i * 6, 508 + i * 28, 7); tl.moveTo(-214 - i * 14, -10 + i * 6); tl.lineTo(294 + i * 14, -10 + i * 6); }
    arch(doors, 40, -10, 34, 46); arch(doors, -86, -10, 18, 26); arch(doors, 166, -10, 18, 26);
    for (const x of [-30, -8, 88, 110]) arch(doors, x, -12, 9, 18);
    this.layers.push({ depth: 0.2, rise: 0.22, parts: [{ path: tb, color: '#96584b' }, { path: tl, color: 'L#b9745a' }, { path: doors, color: '#ffc877' }] });

    // 3. an old banyan on one side, broken walls on the other
    const tree = new Path2D(), leaf = new Path2D(), wall = new Path2D();
    const T = -372;
    tree.moveTo(T - 30, 30); tree.quadraticCurveTo(T - 10, -60, T - 34, -128); tree.lineTo(T - 8, -138); tree.quadraticCurveTo(T + 6, -84, T + 40, -140);
    tree.lineTo(T + 56, -128); tree.quadraticCurveTo(T + 18, -60, T + 40, 30); tree.closePath();
    for (let i = 0; i < 17; i++) { // roots let down from the boughs
      const x = T - 130 + i * 17 + hash2(i, 8) * 8, l = 46 + hash2(i, 9) * 86;
      if (Math.abs(x - T) < 26) continue;
      tree.rect(x, -142, 1.3 + hash2(i, 10) * 1.8, l);
    }
    for (let i = 0; i < 24; i++) {
      const a = hash2(i, 21), r = 24 + hash2(i, 22) * 26, x = T - 150 + a * 300, y = -166 - Math.sin(a * Math.PI) * 44 + hash2(i, 23) * 26;
      leaf.moveTo(x + r, y); leaf.ellipse(x, y, r * 1.25, r * 0.72, 0, 0, Math.PI * 2);
    }
    wall.moveTo(330, 30); wall.lineTo(330, -60); wall.lineTo(352, -66); wall.lineTo(366, -48); wall.lineTo(392, -50); wall.lineTo(404, -96); wall.lineTo(470, -100); wall.lineTo(482, -74); wall.lineTo(520, -80); wall.lineTo(700, -84); wall.lineTo(700, 30); wall.closePath();
    arch(wall, 436, 30, 34, 92);
    this.layers.push({ depth: 0.36, rise: 0.4, parts: [{ path: tree, color: '#6d3f3c' }, { path: leaf, color: '#744641' }, { path: wall, color: '#73443f', hollow: true }] });

    // 4. the colonnade round the court, open in the middle so the temple stands between its pillars
    const body = new Path2D(), lit = new Path2D(), lines = new Path2D();
    body.rect(-1000, -30, 2000, 64); lit.rect(-1000, -31.5, 2000, 2.4);
    for (let i = 0; i < 84; i++) { const x = -1000 + i * 24; lines.moveTo(x + 3, -22); lines.lineTo(x + 12, -9); lines.lineTo(x + 21, -22); }
    lines.moveTo(-1000, -25); lines.lineTo(1000, -25); lines.moveTo(-1000, -6); lines.lineTo(1000, -6);
    const xs = [-720, -540, -360, -190, 190, 360, 540, 720], H = 206;
    for (const x of xs) this.pillar(body, lit, lines, x, -30, H - 30);
    for (const [a, b] of [[-900, -190], [190, 900]]) { // the beam over each wing, with a deep eave
      body.rect(a - 22, -H - 22, b - a + 44, 22); lit.rect(a - 22, -H - 24, b - a + 44, 2.2);
      body.moveTo(a - 36, -H - 20); body.lineTo(b + 36, -H - 20); body.lineTo(b + 22, -H - 32); body.lineTo(a - 22, -H - 32); body.closePath();
      for (let x = a - 10; x < b + 14; x += 22) { lines.moveTo(x, -H - 4); lines.arc(x + 8, -H - 4, 7, Math.PI, 0); }
    }
    for (let i = 0; i < xs.length - 1; i++) if (i !== 3) this.garlands.push({ x0: xs[i] + 9, x1: xs[i + 1] - 9, y: -H + 6, sag: 30 });
    for (const x of xs) this.bells.push({ x: x + (x < 0 ? 40 : -40), y: -H, l: 30 + hash2(x, 3) * 16 });
    for (let i = 0; i < 15; i++) this.lamps.push({ x: -672 + i * 96, y: -33, s: 1, phase: i * 1.7 });
    this.cols = { body, lit, lines };
  }

  /** A carved pillar: square foot, faceted shaft with a pot and bands, spreading bracket. */
  private pillar(b: Path2D, lit: Path2D, l: Path2D, x: number, y: number, h: number) {
    b.rect(x - 15, y - 16, 30, 16); b.rect(x - 12, y - 24, 24, 8);
    b.rect(x - 8.5, y - h, 17, h - 20);
    b.moveTo(x + 13, y - h * 0.42); b.ellipse(x, y - h * 0.42, 13, 9, 0, 0, Math.PI * 2);
    b.rect(x - 11, y - h * 0.74, 22, 6);
    b.moveTo(x - 8, y - h + 24); b.quadraticCurveTo(x - 10, y - h + 8, x - 30, y - h); b.lineTo(x + 30, y - h); b.quadraticCurveTo(x + 10, y - h + 8, x + 8, y - h + 24); b.closePath();
    const s = x < 0 ? 1 : -1; // lit on the side toward the sun
    lit.rect(x + s * 8.5 - (s > 0 ? 2 : 0), y - h + 24, 2, h - 48);
    lit.rect(x - 15, y - 17, 30, 1.6);
    for (const k of [0.2, 0.26, 0.56, 0.62, 0.8]) { l.moveTo(x - 8.5, y - h * k); l.lineTo(x + 8.5, y - h * k); }
    for (const d of [-4.5, 0, 4.5]) { l.moveTo(x + d * 2, y - h * 0.42 - 7); l.quadraticCurveTo(x + d * 2.6, y - h * 0.42, x + d * 2, y - h * 0.42 + 7); }
    for (let k = 0; k < 4; k++) { const yy = y - h * 0.62 - 6 - k * 5.5; l.moveTo(x - 5, yy); l.lineTo(x, yy - 4); l.lineTo(x + 5, yy); }
  }

  /** Screen y of the ground line, given the camera. */
  private ground(cam: Camera, viewH: number) { return this.def.floorY - cam.y + viewH / 2; }

  drawBack(ctx: CanvasRenderingContext2D, cam: Camera, viewW: number, viewH: number, dt: number) {
    this.time += dt;
    const t = this.time, off = cam.x - this.def.cx, gy = this.ground(cam, viewH), rest = viewH * 0.8, up = gy - rest;
    ctx.save();
    const sky = ctx.createLinearGradient(0, 0, 0, rest);
    sky.addColorStop(0, '#34304f'); sky.addColorStop(0.3, '#6f4759'); sky.addColorStop(0.58, '#c5714f'); sky.addColorStop(0.82, '#efac67'); sky.addColorStop(1, '#f6cd8f');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, viewW, viewH);

    // the sun, half behind the great tower
    const sx = viewW / 2 - off * 0.05 - 46, sy = rest - 128 + up * 0.06;
    const halo = ctx.createRadialGradient(sx, sy, 20, sx, sy, 210);
    halo.addColorStop(0, 'rgba(255,226,160,0.75)'); halo.addColorStop(0.35, 'rgba(255,190,110,0.28)'); halo.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = halo; ctx.fillRect(sx - 210, sy - 210, 420, 420);
    ctx.fillStyle = '#fff0c6'; ctx.beginPath(); ctx.arc(sx, sy, 44, 0, Math.PI * 2); ctx.fill();
    // long thin clouds
    ctx.fillStyle = 'rgba(120,66,78,0.28)';
    for (let i = 0; i < 6; i++) {
      const x = viewW * hash2(i, 51) * 1.3 - viewW * 0.15 - off * 0.04 + Math.sin(t * 0.02 + i) * 14, y = 34 + i * 19 + up * 0.05;
      ctx.beginPath(); ctx.ellipse(x, y, 90 + hash2(i, 52) * 90, 2.2 + hash2(i, 53) * 2.6, 0, 0, Math.PI * 2); ctx.fill();
    }
    this.birds(ctx, viewW / 2 - off * 0.06, rest - 190 + up * 0.08, t);

    for (const L of this.layers) {
      ctx.save();
      ctx.translate(viewW / 2 - off * L.depth, rest - 16 + up * L.rise);
      for (const p of L.parts) {
        if (p.color[0] === 'L') { ctx.strokeStyle = p.color.slice(1); ctx.lineWidth = 0.9; ctx.globalAlpha = 0.6; ctx.stroke(p.path); ctx.globalAlpha = 1; }
        else { ctx.fillStyle = p.color; ctx.fill(p.path, p.hollow ? 'evenodd' : 'nonzero'); }
      }
      ctx.restore();
      this.haze(ctx, viewW, rest + up * L.rise, 120, 'rgba(246,190,128,', 0.62 - L.depth * 0.5);
    }

    // the colonnade
    ctx.save();
    ctx.translate(viewW / 2 - off * 0.62, rest - 10 + up * 0.72);
    ctx.fillStyle = '#573338'; ctx.fill(this.cols.body);
    ctx.strokeStyle = '#7d4b47'; ctx.lineWidth = 1; ctx.stroke(this.cols.lines);
    ctx.fillStyle = '#d98d5c'; ctx.fill(this.cols.lit);
    this.hangings(ctx, t);
    ctx.restore();
    // smoke and light lying low behind the fighters
    this.haze(ctx, viewW, rest + up * 0.8, 130, 'rgba(250,200,140,', 0.5);
    ctx.save();
    ctx.globalAlpha = 0.16;
    for (let i = 0; i < 4; i++) {
      const w = 340 + i * 90, x = ((t * (6 + i * 3) - off * 0.6 + i * 370) % (viewW + w) + viewW + w) % (viewW + w) - w / 2, y = rest - 26 - i * 17 + up * 0.8;
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, w / 2);
      g.addColorStop(0, '#ffe6bd'); g.addColorStop(1, 'rgba(255,230,189,0)');
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.13); ctx.fillStyle = g; ctx.fillRect(-w / 2, -w / 2, w, w); ctx.restore();
    }
    ctx.restore();
    ctx.restore();
  }

  private haze(ctx: CanvasRenderingContext2D, viewW: number, y: number, h: number, rgb: string, a: number) {
    const g = ctx.createLinearGradient(0, y - h, 0, y + 10);
    g.addColorStop(0, rgb + '0)'); g.addColorStop(1, rgb + clamp(a, 0, 1) + ')');
    ctx.fillStyle = g; ctx.fillRect(0, y - h, viewW, h + 60);
  }

  private birds(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
    ctx.strokeStyle = 'rgba(70,38,52,0.6)'; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const px = x + 150 + ((t * 5 + i * 17) % 260) - 130 + (i % 3) * 9, py = y + (i % 4) * 9 - Math.sin(t * 0.3 + i) * 4, f = Math.sin(t * 7 + i * 1.9) * 2.4;
      ctx.moveTo(px - 4.5, py - f); ctx.quadraticCurveTo(px - 1.8, py - 1.4, px, py); ctx.quadraticCurveTo(px + 1.8, py - 1.4, px + 4.5, py - f);
    }
    ctx.stroke();
  }

  /** Marigold garlands, brass bells and little oil lamps. */
  private hangings(ctx: CanvasRenderingContext2D, t: number) {
    for (const g of this.garlands) {
      const n = 26, sw = Math.sin(t * 0.9 + g.x0) * 3;
      for (let i = 0; i <= n; i++) {
        const k = i / n, s = 4 * k * (1 - k), x = g.x0 + (g.x1 - g.x0) * k + sw * s, y = g.y + g.sag * s;
        ctx.fillStyle = i % 2 ? '#e08a2c' : '#f0b03c';
        ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    for (const b of this.bells) {
      const a = Math.sin(t * 1.1 + b.x) * 0.05;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(a);
      ctx.strokeStyle = '#8a5a34'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, b.l); ctx.stroke();
      ctx.fillStyle = '#c8923f';
      ctx.beginPath(); ctx.moveTo(-2, b.l); ctx.quadraticCurveTo(-5, b.l + 3, -5.5, b.l + 11); ctx.lineTo(-7.5, b.l + 13); ctx.lineTo(7.5, b.l + 13); ctx.lineTo(5.5, b.l + 11); ctx.quadraticCurveTo(5, b.l + 3, 2, b.l); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(0, b.l + 14, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (const l of this.lamps) this.diya(ctx, l, t);
  }

  private diya(ctx: CanvasRenderingContext2D, l: Lamp, t: number) {
    const f = 1 + Math.sin(t * 11 + l.phase) * 0.1 + Math.sin(t * 23 + l.phase * 2) * 0.07, { x, y, s } = l;
    ctx.fillStyle = '#7a3f28';
    ctx.beginPath(); ctx.moveTo(x - 6 * s, y - 2 * s); ctx.quadraticCurveTo(x, y + 4.5 * s, x + 6 * s, y - 2 * s); ctx.closePath(); ctx.fill();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const r = 24 * s * f, g = ctx.createRadialGradient(x, y - 6 * s, 1, x, y - 6 * s, r);
    g.addColorStop(0, 'rgba(255,190,90,0.5)'); g.addColorStop(1, 'rgba(255,130,50,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - 6 * s - r, r * 2, r * 2);
    ctx.restore();
    ctx.fillStyle = '#ffe2a0';
    ctx.beginPath(); ctx.moveTo(x, y - (11 * f) * s); ctx.quadraticCurveTo(x + 2.8 * s, y - 4 * s, x, y - 2 * s); ctx.quadraticCurveTo(x - 2.8 * s, y - 4 * s, x, y - (11 * f) * s); ctx.fill();
  }

  // ───────────────────────────────────────────── the court itself (world space)
  /**
   * The floor is a plane seen from a little above: it starts behind the fighters' feet and runs out under the
   * camera. `s(d)` is how large things look at d px below (or above) the line they stand on.
   */
  drawFloor(ctx: CanvasRenderingContext2D, camX: number, v: { x: number; y: number; w: number; h: number }) {
    const { floorY: fy, cx, left, right } = this.def, BACK = -20, FRONT = 96, HORIZON = -91;
    const s = (d: number) => (d - HORIZON) / -HORIZON, at = (x: number, d: number) => camX + (x - camX) * s(d);
    ctx.save();
    const g = ctx.createLinearGradient(0, fy + BACK, 0, fy + FRONT);
    g.addColorStop(0, '#c98a5f'); g.addColorStop(0.16, '#a96b50'); g.addColorStop(0.5, '#74453f'); g.addColorStop(1, '#3c262e');
    ctx.fillStyle = g; ctx.fillRect(v.x - 20, fy + BACK, v.w + 40, FRONT - BACK + 60);

    // flagstones
    ctx.strokeStyle = 'rgba(58,30,34,0.42)'; ctx.lineWidth = 0.9;
    ctx.beginPath();
    const rows = [-13, -4, 9, 27, 52, 86];
    for (const d of rows) { ctx.moveTo(v.x - 20, fy + d); ctx.lineTo(v.x + v.w + 20, fy + d); }
    const spans = [BACK, ...rows];
    for (let r = 0; r < spans.length - 1; r++) for (let x = left - 320 + (r % 2) * 32; x < right + 320; x += 64) {
      const a = at(x, spans[r]), b = at(x, spans[r + 1]);
      if (Math.max(a, b) < v.x - 20 || Math.min(a, b) > v.x + v.w + 20) continue;
      ctx.moveTo(a, fy + spans[r]); ctx.lineTo(b, fy + spans[r + 1]);
    }
    ctx.stroke();

    // the lotus set into the middle of the court
    const d0 = 12, mx = at(cx, d0), k = s(d0);
    ctx.save();
    ctx.translate(mx, fy + d0); ctx.scale(k, k * 0.17);
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(240,184,112,0.5)';
    for (const r of [52, 124, 136]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = 'rgba(70,34,38,0.3)';
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, w = 0.16, P = (r: number, o: number): [number, number] => [Math.cos(a + o) * r, Math.sin(a + o) * r];
      ctx.moveTo(...P(54, 0)); ctx.quadraticCurveTo(...P(92, -w * 1.25), ...P(120, 0)); ctx.quadraticCurveTo(...P(92, w * 1.25), ...P(54, 0));
    }
    ctx.fill(); ctx.stroke();
    ctx.restore();

    // a warm edge where the court meets the steps behind
    ctx.fillStyle = 'rgba(255,214,150,0.5)'; ctx.fillRect(v.x - 20, fy + BACK - 0.8, v.w + 40, 1.4);
    // the two great pillars that close the court
    this.endPillar(ctx, left, -1, fy, v.y); this.endPillar(ctx, right, 1, fy, v.y);
    ctx.restore();
  }

  private endPillar(ctx: CanvasRenderingContext2D, x: number, side: number, fy: number, top: number) {
    const out = (d: number) => x + side * d, y0 = Math.min(top, fy - 400) - 10;
    const box = (a: number, b: number, y: number, h: number) => ctx.fillRect(Math.min(out(a), out(b)), y, Math.abs(b - a), h);
    ctx.fillStyle = '#3d2329'; box(0, 90, y0, fy - y0 + 8);
    ctx.fillStyle = '#4c2c30'; box(4, 90, fy - 46, 54); box(2, 90, fy - 58, 8); box(2, 90, fy - 190, 10); box(2, 90, fy - 330, 10);
    ctx.fillStyle = '#c47a50'; box(0, 1.6, y0, fy - y0 + 8);
    ctx.strokeStyle = '#6b403d'; ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let y = fy - 70; y > y0; y -= 26) { ctx.moveTo(out(8), y); ctx.lineTo(out(19), y - 12); ctx.lineTo(out(30), y); ctx.moveTo(out(19), y - 17); ctx.lineTo(out(19), y - 24); }
    for (const d of [6, 32]) { ctx.moveTo(out(d), fy - 60); ctx.lineTo(out(d), y0); }
    ctx.stroke();
  }

  /** The soft shadow under a fighter, smaller and fainter the higher he is. */
  shadow(ctx: CanvasRenderingContext2D, x: number, feetY: number, r: number) {
    const h = Math.max(0, this.def.floorY - feetY), k = clamp(1 - h / 220, 0.25, 1);
    ctx.save();
    ctx.globalAlpha *= 0.42 * k; ctx.fillStyle = '#2a1418';
    ctx.beginPath(); ctx.ellipse(x, this.def.floorY + 1.5, r * (0.65 + 0.35 * k), 3.6 * (0.6 + 0.4 * k), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
