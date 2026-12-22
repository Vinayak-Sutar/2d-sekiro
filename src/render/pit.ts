import { clamp } from '../core/math';
import { blend, dice, leaf, tones, type C } from './jungle';

/**
 * A pit of thorns across the yard: a trench cut towards us, its far wall red earth and roots, long acacia thorns
 * standing in the bottom. It opens out only a little as it comes nearer, much less than the ground does, so that a
 * man at the bottom of it is seen inside it. The nearest row is drawn after the fighters: whoever falls in is among them.
 */
const BACK = -10, NEAR = 100, DEEP = 60, HORIZON = -1100, THICK = 9, INK = '#1d130c';
const grow = (d: number) => (d - HORIZON) / -HORIZON;

export class ThornPit {
  private sheets = new Map<string, { cv: HTMLCanvasElement; res: number }>();
  constructor(private x0: number, private x1: number, private floorY: number) {}

  private sheet(id: string, res: number, w: number, up: number, down: number, paint: (c: C) => void) {
    const old = this.sheets.get(id);
    if (old && old.res === res) return old.cv;
    const cv = document.createElement('canvas'); cv.width = Math.ceil(w * res); cv.height = Math.ceil((up + down) * res);
    const c = cv.getContext('2d')!; c.setTransform(res, 0, 0, res, (w / 2) * res, up * res); c.lineCap = c.lineJoin = 'round'; paint(c);
    this.sheets.set(id, { cv, res });
    return cv;
  }

  /** The hole itself, as the camera sees it from `cam`: its two near edges run out from under the far one. */
  private hole(c: C, cam: number) {
    const e = (x: number, d: number) => cam + (x - cam) * grow(d), y = this.floorY;
    c.beginPath(); c.moveTo(e(this.x0, BACK), y + BACK);
    for (let i = 1; i <= 8; i++) { const d = BACK + ((NEAR - BACK) * i) / 8; c.lineTo(e(this.x0, d) + Math.sin(i * 2.3) * 1.8, y + d); }
    for (let i = 8; i >= 1; i--) { const d = BACK + ((NEAR - BACK) * i) / 8; c.lineTo(e(this.x1, d) + Math.sin(i * 1.9 + 1) * 1.8, y + d); }
    c.lineTo(e(this.x1, BACK), y + BACK); c.closePath();
  }

  drawBack(c: C, v: { x: number; w: number }, res: number) {
    if (this.x1 + 140 < v.x || this.x0 - 140 > v.x + v.w) return;
    const cam = v.x + v.w / 2, y = this.floorY, W = this.x1 - this.x0, m = (this.x0 + this.x1) / 2, e = (x: number, d: number) => cam + (x - cam) * grow(d), wallH = DEEP * grow(BACK);
    c.save();
    this.hole(c, cam); c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = '#8d5a35'; c.stroke(); // the lip, trodden and crumbling
    this.hole(c, cam); c.fillStyle = '#150d09'; c.fill(); c.clip();
    c.drawImage(this.sheet('wall', res, W + 20, 6, wallH + 10, (g) => this.wall(g, W, wallH)), e(m, BACK) - ((W + 20) * grow(BACK)) / 2, y + BACK - 6, (W + 20) * grow(BACK), wallH + 16);
    // the side walls, as much of them as he can see from where he stands
    for (const [x, col] of [[this.x0, '#3d2114'], [this.x1, '#6b3d22']] as const) {
      const a = e(x, BACK), b = e(x, NEAR), s = x === this.x0 ? 1 : -1;
      c.fillStyle = col; c.beginPath(); c.moveTo(a - s * 4, y + BACK - 2); c.lineTo(a, y + BACK); c.lineTo(a + s * THICK * 0.7, y + BACK + wallH * 0.5); c.lineTo(a + s * THICK, y + BACK + wallH); c.lineTo(b + s * (THICK + 5), y + NEAR); c.lineTo(b - s * 4, y + NEAR); c.closePath(); c.fill();
      c.strokeStyle = INK; c.lineWidth = 0.9; c.beginPath(); c.moveTo(a, y + BACK); c.lineTo(a + s * THICK * 0.7, y + BACK + wallH * 0.5); c.lineTo(a + s * THICK, y + BACK + wallH); c.stroke();
    }
    this.row(c, 0, -5, cam, res); this.row(c, 1, 0, cam, res);
    c.restore();
    c.drawImage(this.sheet('lip', res, W + 60, 40, 10, (g) => this.lip(g, W)), m - (W + 60) / 2 + (e(m, BACK) - m), y + BACK - 40, W + 60, 50);
  }

  /** The row nearest to us. */
  drawFront(c: C, v: { x: number; w: number }, res: number) {
    if (this.x1 + 140 < v.x || this.x0 - 140 > v.x + v.w) return;
    const cam = v.x + v.w / 2;
    c.save(); this.hole(c, cam); c.clip(); this.row(c, 2, 9, cam, res); c.restore();
  }

  private row(c: C, i: number, d: number, cam: number, res: number) {
    const W = this.x1 - this.x0 + 30, m = (this.x0 + this.x1) / 2, k = grow(d), x = cam + (m - cam) * k;
    c.drawImage(this.sheet(`row${i}`, res, W, 46, 14, (g) => this.thorns(g, W, 5200 + i * 97, i)), x - (W * k) / 2, this.floorY + d + DEEP * k - 46, W * k, 60);
  }

  private wall(c: C, W: number, h: number) {
    const r = dice(5011), g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#8a4f2c'); g.addColorStop(0.4, '#5d331d'); g.addColorStop(1, '#22130c');
    c.fillStyle = g; c.fillRect(-W / 2 - 10, -6, W + 20, h + 16);
    for (const [u, col] of [[0.24, 'rgba(180,120,70,0.4)'], [0.5, 'rgba(30,14,8,0.45)'], [0.72, 'rgba(120,70,40,0.3)']] as const) { c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); for (let x = -W / 2 - 10; x <= W / 2 + 10; x += 8) { const q = h * u + r(-1.4, 1.4); x < -W / 2 - 4 ? c.moveTo(x, q) : c.lineTo(x, q); } c.stroke(); }
    for (let i = 0; i < 26; i++) { const x = r(-W / 2, W / 2), q = r(4, h), s = r(1.4, 4); c.fillStyle = blend('#7d6a55', '#22130c', clamp(q / h + r(-0.1, 0.1), 0, 0.85)); c.beginPath(); c.ellipse(x, q, s * 1.3, s, r(-0.4, 0.4), 0, 7); c.fill(); }
    for (let i = 0; i < 13; i++) { let x = r(-W / 2, W / 2), q = -2; const l = r(9, 30); c.strokeStyle = i % 2 ? '#2c190f' : '#a4754a'; c.lineWidth = r(0.6, 1.5); c.beginPath(); c.moveTo(x, q); while (q < l) { x += r(-3, 3); q += 4; c.lineTo(x, q); } c.stroke(); }
  }

  /** The edge behind: earth breaking away, grass hanging over, and a stake with a red rag at either side to warn people. */
  private lip(c: C, W: number) {
    const r = dice(5023), t = tones(0.1, 0.7);
    for (const s of [-1, 1]) {
      const x = (W / 2 + 13) * s;
      c.strokeStyle = INK; c.lineWidth = 4.4; c.beginPath(); c.moveTo(x, 4); c.lineTo(x - s * 1.6, -31); c.stroke();
      c.strokeStyle = '#8b6a3a'; c.lineWidth = 2.8; c.stroke();
      c.fillStyle = '#b5301f'; c.strokeStyle = INK; c.lineWidth = 0.8;
      c.beginPath(); c.moveTo(x - s * 3.6, -28); c.lineTo(x + s * 1.4, -28.6); c.lineTo(x + s * 1.2, -24.6); c.quadraticCurveTo(x + s * 7, -22, x + s * 6, -13); c.quadraticCurveTo(x + s * 2.6, -16, x + s * 0.4, -23.4); c.lineTo(x - s * 3.2, -24.2); c.closePath(); c.fill(); c.stroke();
      for (const [o, q] of [[-5, 4], [0, 5.4], [6, 3.6]]) { c.fillStyle = '#7f8469'; c.beginPath(); c.ellipse(x + o, 2, q, q * 0.62, 0, 0, 7); c.fill(); c.stroke(); }
    }
    for (let pass = 0; pass < 3; pass++) { c.fillStyle = t[pass]; c.beginPath(); for (let i = 0; i < 44; i++) { const x = r(-W / 2 - 4, W / 2 + 4), up = r() < 0.5; leaf(c, x, r(-1, 1.4), r(4, 9), r(0.8, 1.5), up ? -Math.PI / 2 + r(-0.7, 0.7) : Math.PI / 2 + r(-0.6, 0.6)); } c.fill(); }
  }

  /** Long pale-tipped thorns, close together, and the briars they grow on. */
  private thorns(c: C, W: number, seed: number, near: number) {
    const r = dice(seed), dim = [0.5, 0.24, 0][near], col = (h: string) => blend(h, '#150d09', dim);
    for (let i = 0; i < 7; i++) { // briars
      const x = r(-W / 2, W / 2), w = r(26, 54), h = r(9, 20);
      for (const [q, l] of [[INK, 4.2], [col('#6a4a2c'), 2.6]] as const) { c.strokeStyle = q; c.lineWidth = l; c.beginPath(); c.moveTo(x - w / 2, 4); c.quadraticCurveTo(x, -h * 1.9, x + w / 2, 4); c.stroke(); }
      for (let k = 1; k < 7; k++) { const u = k / 7, px = x - w / 2 + w * u, py = 4 - 2 * u * (1 - u) * (h * 1.9 + 4) - (1 - 1) * 0, a = -Math.PI / 2 + (u - 0.5) * 1.6 + r(-0.3, 0.3); c.fillStyle = col('#d8c39a'); c.beginPath(); c.moveTo(px - 1.2, py); c.lineTo(px + Math.cos(a) * 6, py + Math.sin(a) * 6); c.lineTo(px + 1.2, py); c.fill(); }
    }
    for (let x = -W / 2 + 4; x < W / 2 - 3; x += r(6.5, 9.5)) {
      const h = r(20, 33), l = r(-5, 5), b = r(2.4, 3.4);
      c.beginPath(); c.moveTo(x - b, 8); c.quadraticCurveTo(x - b * 0.4 + l * 0.2, -h * 0.5, x + l, -h); c.quadraticCurveTo(x + b * 0.7 + l * 0.4, -h * 0.45, x + b, 8); c.closePath();
      c.strokeStyle = INK; c.lineWidth = 1.5; c.stroke(); c.fillStyle = col('#5a3d26'); c.fill();
      c.beginPath(); c.moveTo(x + l * 0.62 - b * 0.42, -h * 0.56); c.lineTo(x + l, -h); c.lineTo(x + l * 0.62 + b * 0.5, -h * 0.54); c.closePath(); c.fillStyle = col('#e9dcb8'); c.fill();
      c.strokeStyle = col('#a67c4e'); c.lineWidth = 0.7; c.beginPath(); c.moveTo(x - b * 0.5, 2); c.quadraticCurveTo(x - b * 0.1 + l * 0.2, -h * 0.4, x + l * 0.7, -h * 0.66); c.stroke();
    }
    if (near === 1) { // someone's turban, from last time
      c.fillStyle = col('#c2562f'); c.strokeStyle = INK; c.lineWidth = 0.9; c.beginPath(); c.moveTo(24, -19); c.quadraticCurveTo(33, -26, 43, -20); c.quadraticCurveTo(50, -10, 45, -3); c.quadraticCurveTo(41, -12, 37, -12); c.quadraticCurveTo(29, -11, 24, -19); c.fill(); c.stroke();
    }
  }
}
