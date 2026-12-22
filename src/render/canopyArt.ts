import { Camera } from '../core/camera';
import { hash2 } from '../core/rng';
import { clamp } from '../core/math';
import { C, Tones, blend, MIST, tones, dice, trunk, foliage, creeper, fern, paddle } from './jungle';

/**
 * The sky behind a tall jungle level: looking up through the trees, from the dim floor to the light in the crowns.
 *
 * Three distances of trunks, each painted once onto a strip that repeats from side to side and is as tall as that
 * distance ever shows (the far trees move least, so their strip is shortest). Between them, mist. What moves is
 * drawn live: shafts of light from the canopy (stronger the higher he is) and fireflies by the floor.
 */
interface Layer { depth: number; cv: HTMLCanvasElement; s: number; h: number; haze: number }

const TW = 520; // a strip repeats every this many pixels

export class CanopyBack {
  private layers: Layer[] = [];
  private res = 0;
  private time = 0;

  constructor(private levelH: number) {}

  private paint(res: number, viewH: number) {
    this.res = res;
    const span = this.levelH - viewH;
    const strip = (depth: number, soft: number, haze: number, draw: (c: C, h: number) => void): Layer => {
      const h = Math.ceil(viewH + depth * span + 80), s = Math.max(0.5, Math.min(res, 2) * soft), cv = document.createElement('canvas');
      cv.width = Math.ceil(TW * s); cv.height = Math.ceil(h * s);
      const c = cv.getContext('2d')!;
      c.setTransform(s, 0, 0, s, 0, 0);
      c.lineJoin = 'round';
      // everything is drawn three times, a strip to either side, so it joins itself seamlessly
      for (const dx of [-TW, 0, TW]) { c.save(); c.translate(dx, 0); draw(c, h); c.restore(); }
      return { depth, cv, s, h, haze };
    };
    const ZONE = (h: number, k: number) => h * k; // a height in the strip, 0 = the crowns, 1 = the floor
    this.layers = [
      // far: pale columns in the mist, the canopy a band of light green at the top
      strip(0.14, 0.5, 0.55, (c, h) => {
        const r = dice(201), t: Tones = [blend('#3b7a66', MIST, 0.66), blend('#4f8a5c', MIST, 0.7), blend('#84ab5c', MIST, 0.72)];
        for (let i = 0; i < 6; i++) {
          const x = i * (TW / 6) + r(-20, 20), w = r(10, 22);
          trunk(c, 210 + i, x, h + 10, w, h + 40, r(-8, 8), t, blend('#e8f0c0', MIST, 0.3), 0);
        }
        for (let i = 0; i < 9; i++) foliage(c, 230 + i, i * (TW / 8) + r(-20, 20), r(-10, 50), r(60, 90), r(30, 46), t, 10, 0.7);
        for (let i = 0; i < 5; i++) foliage(c, 250 + i, r(0, TW), ZONE(h, r(0.25, 0.8)), r(24, 40), r(14, 22), t, 7, 0.6);
      }),
      // middle: darker trunks, creepers slung between them, ferns on their shoulders
      strip(0.32, 0.65, 0.4, (c, h) => {
        const r = dice(301), t = tones(0.48, 0.3), lit = blend('#d8e69a', MIST, 0.3);
        const xs: number[] = [];
        for (let i = 0; i < 4; i++) {
          const x = i * (TW / 4) + r(10, 60), w = r(18, 34);
          xs.push(x);
          trunk(c, 310 + i, x, h + 10, w, h + 40, r(-12, 12), t, lit, 0);
        }
        for (let i = 0; i < 7; i++) {
          const a = xs[i % 4], b = xs[(i + 1) % 4] + (i % 4 === 3 ? TW : 0), y0 = ZONE(h, r(0.08, 0.9));
          creeper(c, 320 + i, a, y0, b, y0 + r(-30, 30), r(20, 60), t, 4);
        }
        for (let i = 0; i < 8; i++) foliage(c, 340 + i, r(0, TW), ZONE(h, r(0.02, 0.85)), r(30, 56), r(18, 30), t, 8, 0.85);
        for (let i = 0; i < 7; i++) foliage(c, 360 + i, i * (TW / 6), r(-20, 30), r(60, 90), r(34, 50), t, 10, 0.9);
        for (let i = 0; i < 5; i++) fern(c, 380 + i, r(0, TW), h - r(0, 30), r(24, 40), t, 7);
      }),
      // near: almost black trunks with great leaves, hung with vines
      strip(0.58, 0.8, 0, (c, h) => {
        const r = dice(401), t = tones(0.22, 0.15), lit = blend('#c7d98a', MIST, 0.25);
        for (let i = 0; i < 3; i++) {
          const x = i * (TW / 3) + r(30, 120), w = r(30, 48);
          trunk(c, 410 + i, x, h + 10, w, h + 40, r(-10, 10), t, lit, 0);
          for (let j = 0; j < 5; j++) paddle(c, 420 + i * 9 + j, x + r(-6, 6), ZONE(h, r(0.1, 0.95)), r(30, 52), (r() < 0.5 ? -0.4 : Math.PI + 0.4) + r(-0.3, 0.3), r(0.3, 0.8), t);
        }
        for (let i = 0; i < 9; i++) {
          const x = r(0, TW), y0 = ZONE(h, r(0, 0.7)), l = r(60, 200);
          creeper(c, 460 + i, x, y0, x + r(-10, 10), y0 + l, 4, t, 3.4);
        }
        for (let i = 0; i < 6; i++) foliage(c, 480 + i, i * (TW / 5), r(-30, 20), r(50, 80), r(30, 44), t, 9, 1);
      }),
    ];
  }

  drawBack(ctx: CanvasRenderingContext2D, cam: Camera, viewW: number, viewH: number, dt: number) {
    const m = ctx.getTransform(), res = clamp(Math.ceil((m.a / cam.cineZoom) * 2) / 2, 1, 3);
    if (res !== this.res || !this.layers.length) this.paint(res, viewH);
    this.time += dt;
    const t = this.time;
    // 0 at the top of the level, 1 at the floor
    const top = cam.y - viewH / 2, span = Math.max(1, this.levelH - viewH), k = clamp(top / span, 0, 1);
    const left = cam.x - viewW / 2;

    // the light: bright through the crowns, a green dusk by the floor
    const sky = ctx.createLinearGradient(0, 0, 0, viewH);
    sky.addColorStop(0, blend('#d9ecb0', '#4f7d5c', k * 0.85));
    sky.addColorStop(0.5, blend('#b9d79a', '#3c6550', k * 0.85));
    sky.addColorStop(1, blend('#9cc48d', '#2a4a3c', k * 0.85));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, viewW, viewH);
    if (k < 0.6) { // the sun somewhere above the leaves
      const a = (0.6 - k) / 0.6, sx = viewW * 0.38 - left * 0.03, sy = -40 + top * 0.05, g = ctx.createRadialGradient(sx, sy, 10, sx, sy, 300);
      g.addColorStop(0, `rgba(255,252,220,${0.85 * a})`); g.addColorStop(1, 'rgba(255,245,180,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, viewW, viewH);
    }

    this.layers.forEach((L, i) => {
      const y = -top * L.depth, x0 = (((-left * L.depth) % TW) + TW) % TW - TW;
      for (let x = x0; x < viewW; x += TW) ctx.drawImage(L.cv, x, y, TW, L.h);
      // mist between the distances: thicker low down
      const hz = (i === 0 ? 0.35 : 0.18) + k * 0.12;
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      g.addColorStop(0, `rgba(214,232,180,${hz * 0.6})`); g.addColorStop(1, `rgba(170,205,150,${hz})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, viewW, viewH);
      if (i === 1) this.shafts(ctx, viewW, viewH, t, 1 - k, left);
    });
    this.fireflies(ctx, viewW, viewH, t, k, left, top);
    // the near dark: the edges of the picture sink a little, so the stone and the fighters stand out
    const v = ctx.createLinearGradient(0, 0, 0, viewH);
    v.addColorStop(0, 'rgba(20,34,26,0)'); v.addColorStop(1, `rgba(20,34,26,${0.12 + k * 0.18})`);
    ctx.fillStyle = v; ctx.fillRect(0, 0, viewW, viewH);
  }

  /** Light falling slantwise from the canopy. */
  private shafts(ctx: C, viewW: number, viewH: number, t: number, high: number, left: number) {
    const s = 0.35 + 0.65 * high;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const a = (0.08 + 0.07 * Math.sin(t * (0.21 + i * 0.05) + i * 2.3)) * s;
      if (a <= 0.015) continue;
      const span = viewW + 300, x0 = ((((i * 173 - left * 0.4) % span) + span) % span) - 150, w = 12 + (i * 29) % 24, run = 120;
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      g.addColorStop(0, `rgba(255,246,190,${a * 0.5})`); g.addColorStop(0.7, `rgba(250,240,170,${a * 0.22})`); g.addColorStop(1, 'rgba(240,240,170,0)');
      ctx.fillStyle = g;
      for (let n = 0; n < 4; n++) {
        const q = n * 0.11, w1 = w * 3;
        ctx.beginPath(); ctx.moveTo(x0 + w * q, -10); ctx.lineTo(x0 + w * (1 - q), -10); ctx.lineTo(x0 + run + w1 * (1 - q), viewH); ctx.lineTo(x0 + run + w1 * q, viewH); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Fireflies: in the dim near the floor, few in the light above. */
  private fireflies(ctx: C, viewW: number, viewH: number, t: number, k: number, left: number, top: number) {
    const n = Math.round(6 + 20 * k);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const b = Math.sin(t * (0.9 + hash2(i, 81) * 0.8) + i * 2.3);
      if (b < 0) continue;
      const span = viewW + 80, x = ((((hash2(i, 82) * 1600 - left * 0.8 + Math.sin(t * 0.35 + i * 1.3) * 26) % span) + span) % span) - 40;
      const y = ((((hash2(i, 83) * 900 - top * 0.8 + Math.sin(t * 0.5 + i * 2.7) * 13) % (viewH + 40)) + viewH + 40) % (viewH + 40)) - 20;
      const r = 4 + 3 * b, g = ctx.createRadialGradient(x, y, 0.2, x, y, r);
      g.addColorStop(0, `rgba(250,255,170,${0.8 * b})`); g.addColorStop(0.3, `rgba(214,240,110,${0.3 * b})`); g.addColorStop(1, 'rgba(190,230,90,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }
}
