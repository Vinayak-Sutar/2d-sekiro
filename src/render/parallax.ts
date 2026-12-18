import { Camera } from '../core/camera';
import { hash2 } from '../core/rng';

/**
 * Ink-wash parallax backdrop: parchment sky, vermilion sun, layered mountains,
 * temple silhouettes and old bronze machinery, separated by drifting mist.
 */
interface Layer {
  factor: number;      // horizontal parallax
  yFactor: number;     // vertical parallax
  baseY: number;       // screen y of layer origin when camera at refY
  color: string;
  path: Path2D;
  width: number;
  mist: string;        // mist colour fading the layer's foot
  mistY: number;
}

const RW = 2048;

function ridge(seed: number, amp: number, rough: number, n = 64): number[] {
  // periodic midpoint displacement
  const pts = new Array(n + 1).fill(0);
  let step = n, scale = amp;
  pts[0] = pts[n] = 0;
  while (step > 1) {
    const half = step / 2;
    for (let i = half; i < n; i += step) {
      pts[i] = (pts[i - half] + pts[i + half]) / 2 + (hash2(i * 7 + step, seed) - 0.5) * scale;
    }
    step = half;
    scale *= rough;
  }
  return pts;
}

function mountainPath(seed: number, amp: number, rough: number, base: number): { path: Path2D; ys: number[] } {
  const ys = ridge(seed, amp, rough);
  const p = new Path2D();
  const n = ys.length - 1;
  p.moveTo(0, 900);
  for (let i = 0; i <= n; i++) p.lineTo((i / n) * RW, base + ys[i]);
  p.lineTo(RW, 900);
  p.closePath();
  return { path: p, ys };
}

function pagoda(p: Path2D, x: number, y: number, s: number, tiers: number) {
  let w = 34 * s, yy = y;
  for (let t = 0; t < tiers; t++) {
    const h = 9 * s;
    // body
    p.rect(x - w * 0.32, yy - h, w * 0.64, h);
    // curved roof with upturned eaves
    const ry = yy - h;
    p.moveTo(x - w * 0.62, ry + 1 * s);
    p.quadraticCurveTo(x - w * 0.4, ry - 1 * s, x - w * 0.25, ry - 5 * s);
    p.lineTo(x + w * 0.25, ry - 5 * s);
    p.quadraticCurveTo(x + w * 0.4, ry - 1 * s, x + w * 0.62, ry + 1 * s);
    p.lineTo(x + w * 0.5, ry + 1.5 * s);
    p.lineTo(x - w * 0.5, ry + 1.5 * s);
    p.closePath();
    yy = ry - 5 * s;
    w *= 0.78;
  }
  p.rect(x - 1 * s, yy - 10 * s, 2 * s, 10 * s); // spire
}

function pine(p: Path2D, x: number, y: number, s: number) {
  p.rect(x - 0.8 * s, y - 14 * s, 1.6 * s, 14 * s);
  for (let i = 0; i < 3; i++) {
    const yy = y - 8 * s - i * 6 * s, w = (12 - i * 3) * s;
    p.moveTo(x - w, yy);
    p.quadraticCurveTo(x, yy - 7 * s, x + w, yy);
    p.quadraticCurveTo(x, yy - 2 * s, x - w, yy);
  }
}

function gear(p: Path2D, cx: number, cy: number, r: number, teeth: number) {
  for (let i = 0; i <= teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : r * 0.86;
    const a2 = a + Math.PI / teeth;
    if (i === 0) p.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    else p.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    p.lineTo(cx + Math.cos(a2) * rr, cy + Math.sin(a2) * rr);
  }
  p.closePath();
  // inner hole (drawn with evenodd)
  p.moveTo(cx + r * 0.45, cy);
  p.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    p.moveTo(cx, cy);
    p.rect(cx + Math.cos(a) * r * 0.1 - 1, cy + Math.sin(a) * r * 0.1 - 1, 2, 2);
  }
}

export class Parallax {
  layers: Layer[] = [];
  time = 0;

  constructor() {
    // Far peaks
    const far = mountainPath(3, 180, 0.55, 210);
    this.layers.push({ factor: 0.06, yFactor: 0.04, baseY: 0, color: '#bdb6a5', path: far.path, width: RW, mist: 'rgba(226,216,193,1)', mistY: 300 });

    // Mid range with pagodas & pines
    const mid = mountainPath(17, 130, 0.5, 270);
    const ys = mid.ys, n = ys.length - 1;
    for (let i = 4; i < n; i += 9) {
      const x = (i / n) * RW, y = 270 + ys[i];
      if (hash2(i, 5) < 0.6) pagoda(mid.path, x, y + 3, 1.1 + hash2(i, 6) * 0.5, 3 + Math.floor(hash2(i, 7) * 3));
      for (let k = 0; k < 4; k++) {
        const j = Math.min(n, i + k + 1);
        pine(mid.path, (j / n) * RW + hash2(j, 9) * 10, 272 + ys[j], 0.9 + hash2(j, 8) * 0.6);
      }
    }
    this.layers.push({ factor: 0.18, yFactor: 0.1, baseY: 0, color: '#958c7c', path: mid.path, width: RW, mist: 'rgba(214,203,180,1)', mistY: 330 });

    // Near: ruined temple pillars, arches, gears, chains
    const near = new Path2D();
    for (let i = 0; i < 9; i++) {
      const x = i * 230 + hash2(i, 31) * 60;
      const h = 150 + hash2(i, 32) * 120;
      const kind = hash2(i, 33);
      if (kind < 0.4) {
        // twin pillars with a roof beam
        near.rect(x, 420 - h, 16, h + 200);
        near.rect(x + 90, 420 - h + 20, 16, h + 180);
        near.moveTo(x - 24, 420 - h);
        near.quadraticCurveTo(x + 50, 420 - h - 22, x + 130, 420 - h + 6);
        near.lineTo(x + 126, 420 - h + 14);
        near.quadraticCurveTo(x + 50, 420 - h - 8, x - 20, 420 - h + 10);
        near.closePath();
      } else if (kind < 0.75) {
        gear(near, x + 60, 420 - h * 0.6, 38 + hash2(i, 34) * 30, 12);
        near.rect(x + 56, 420 - h * 0.6, 8, h);
      } else {
        // broken arch
        near.rect(x, 420 - h, 22, h + 200);
        near.moveTo(x + 22, 420 - h + 10);
        near.quadraticCurveTo(x + 70, 420 - h - 30, x + 100, 420 - h + 30);
        near.lineTo(x + 96, 420 - h + 40);
        near.quadraticCurveTo(x + 70, 420 - h - 14, x + 22, 420 - h + 28);
        near.closePath();
      }
      // hanging chain
      const cx = x + 40 + hash2(i, 35) * 80;
      for (let k = 0; k < 12; k++) near.rect(cx - 1, k * 14 - 40, 2.5, 9);
    }
    this.layers.push({ factor: 0.38, yFactor: 0.2, baseY: 0, color: '#6c6357', path: near, width: RW, mist: 'rgba(205,193,170,1)', mistY: 400 });
  }

  draw(ctx: CanvasRenderingContext2D, cam: Camera, viewW: number, viewH: number, dt: number, tint: number) {
    this.time += dt;
    const camY = cam.y;
    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, viewH);
    sky.addColorStop(0, '#efe6d1');
    sky.addColorStop(0.6, '#e2d6bc');
    sky.addColorStop(1, '#cdbf9f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, viewW, viewH);

    // Sun
    const sx = viewW * 0.7 - cam.x * 0.01 % 40, sy = 92 - (camY - 600) * 0.02;
    const halo = ctx.createRadialGradient(sx, sy, 30, sx, sy, 140);
    halo.addColorStop(0, 'rgba(214,92,62,0.25)');
    halo.addColorStop(1, 'rgba(214,92,62,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 140, sy - 140, 280, 280);
    ctx.fillStyle = '#c8452f';
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(sx, sy, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    for (let li = 0; li < this.layers.length; li++) {
      const L = this.layers[li];
      const ox = -((cam.x * L.factor) % L.width);
      const oy = L.baseY - (camY - 600) * L.yFactor;
      ctx.fillStyle = L.color;
      for (let k = -1; k * L.width + ox < viewW + L.width; k++) {
        ctx.save();
        ctx.translate(ox + k * L.width, oy);
        ctx.fill(L.path, 'evenodd');
        ctx.restore();
      }
      // mist band at the layer's foot
      const my = L.mistY + oy;
      const mg = ctx.createLinearGradient(0, my - 90, 0, my + 40);
      mg.addColorStop(0, L.mist.replace(',1)', ',0)'));
      mg.addColorStop(1, L.mist);
      ctx.fillStyle = mg;
      ctx.fillRect(0, my - 90, viewW, viewH - my + 90 + 400);

      // drifting mist ribbons
      ctx.globalAlpha = 0.35;
      for (let m = 0; m < 3; m++) {
        const w = 420 + m * 120;
        const mx = ((this.time * (8 + li * 6 + m * 3) - cam.x * (L.factor + 0.05) + m * 500) % (viewW + w)) - w * 0.5;
        const myy = my - 50 - m * 26 + Math.sin(this.time * 0.3 + m) * 6;
        const rg = ctx.createRadialGradient(mx, myy, 4, mx, myy, w * 0.5);
        rg.addColorStop(0, 'rgba(245,238,222,0.9)');
        rg.addColorStop(1, 'rgba(245,238,222,0)');
        ctx.fillStyle = rg;
        ctx.save();
        ctx.translate(mx, myy);
        ctx.scale(1, 0.18);
        ctx.translate(-mx, -myy);
        ctx.fillRect(mx - w * 0.5, myy - w * 0.5, w, w);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    // Area tint (deeper sepia in the low chambers, ember red in the arena)
    if (tint !== 0) {
      ctx.fillStyle = tint > 0 ? `rgba(120,30,20,${tint * 0.25})` : `rgba(40,30,25,${-tint * 0.3})`;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }
}
