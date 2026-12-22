import { clamp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { CustomFx, Ring } from '../render/fx';
import type { World } from '../world';

type C = CanvasRenderingContext2D;
const INKY = '#17110f';
/** how many blows the gate takes, and the frames from one to the next */
export const BLOWS = 4, BEAT = 96;
/** how far its head stands out in front of its middle, at rest */
export const REACH = 74;

/** The ram: a roofed frame on four solid wheels, and slung under its ridge a log with a bronze ram's head. Two men push it. */
export class Ram {
  /** the log's swing: -1 drawn back, +1 on the gate */
  swing = 0;
  roll = 0;
  blows = 0;
  t = 0;
  at = false;
  moving = false;
  constructor(public x: number, public y: number) {}

  /** One step. `push`: there are men on it and nobody in its way. Returns true on the frame the gate gives. */
  update(w: World, push: boolean, gate: number, ground: (x: number) => number): boolean {
    this.moving = false;
    if (!this.at) {
      if (push) {
        const v = 34 / 60;
        this.x += v; this.roll += v / 9; this.moving = true;
        if (w.frame % 26 === 0) sfx.play('wood', 0.35 * clamp(1.2 - Math.abs(this.x - w.camera.x) / 500, 0, 1));
        if (w.frame % 9 === 0) w.particles.dust(this.x - 30, this.y, 1, -1);
      }
      this.y += (ground(this.x) - this.y) * 0.2;
      this.swing += ((this.moving ? Math.sin(w.frame * 0.09) * 0.12 : 0) - this.swing) * 0.1;
      if (this.x + REACH >= gate) { this.at = true; this.t = 0; }
      return false;
    }
    if (this.blows >= BLOWS) { this.swing *= 0.94; return false; }
    if (!push && this.t < 6) return false; // (nobody on the ropes)
    const k = ++this.t % BEAT;
    if (k === 0) this.t = 0;
    this.swing = k < 58 ? -Math.sin((k / 58) * Math.PI / 2) : k < 68 ? -1 + 2 * Math.pow((k - 58) / 10, 2) : 1 - (k - 68) / (BEAT - 68);
    if (k !== 68) return false;
    this.blows++;
    sfx.play('slam', 1); sfx.play('wood', 1.2); sfx.play('drum', 0.8);
    w.camera.addTrauma(0.34);
    w.fx.push(new Ring(gate, this.y - 34, 6, 46, 0.3, '#ffe2ad', 3));
    w.particles.stones(gate, this.y - 34, 10, '#6b472c'); w.particles.dust(gate, this.y - 6, 10, -1);
    return this.blows >= BLOWS;
  }

  draw(c: C) {
    const { x, y } = this, W = 46, top = y - 64, eave = y - 40, dx = this.swing * 20;
    c.lineJoin = 'round'; c.lineCap = 'round';
    const beam = (pts: [number, number][], w: number, col: string) => { c.beginPath(); pts.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.strokeStyle = INKY; c.lineWidth = w + 2.4; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.stroke(); };
    beam([[x - W + 6, y - 12], [x - W + 12, eave]], 4.5, '#4a3020'); beam([[x + W - 6, y - 12], [x + W - 12, eave]], 4.5, '#4a3020'); // the far posts
    for (const o of [-26, 26]) beam([[x + o * 0.7, top + 8], [x + o + dx, y - 31]], 1.6, '#c9ad7a'); // its slings
    // the log and its head
    const ly = y - 28 - Math.abs(this.swing) * 2;
    beam([[x - 48 + dx, ly], [x + 58 + dx, ly]], 10, '#7a4e2c');
    c.strokeStyle = 'rgba(255,214,150,0.35)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - 46 + dx, ly - 3); c.lineTo(x + 52 + dx, ly - 3); c.stroke();
    for (const o of [-30, 4, 36]) { c.fillStyle = INKY; c.fillRect(x + o + dx - 1, ly - 6.5, 6, 13); c.fillStyle = '#b98b45'; c.fillRect(x + o + dx, ly - 5.6, 4, 11.2); }
    c.save(); c.translate(x + 58 + dx, ly);
    const head = () => { c.beginPath(); c.moveTo(-2, -8.5); c.bezierCurveTo(6, -11, 13, -7, 17, 0); c.quadraticCurveTo(18, 5, 13, 6.4); c.bezierCurveTo(8, 9.5, 2, 9, -2, 8); c.closePath(); };
    head(); c.fillStyle = '#c08f42'; c.fill(); c.strokeStyle = INKY; c.lineWidth = 1.8; c.stroke();
    c.beginPath(); for (let a = 0.2; a < 7.4; a += 0.35) { const r = 8.6 - a * 0.92; const px = 1 - Math.cos(a) * r, py = -2.4 - Math.sin(a) * r * 0.95; a < 0.3 ? c.moveTo(px, py) : c.lineTo(px, py); } // the horn, curled
    c.strokeStyle = INKY; c.lineWidth = 4.6; c.stroke(); c.strokeStyle = '#ecc472'; c.lineWidth = 2.6; c.stroke();
    c.fillStyle = INKY; c.beginPath(); c.arc(10.6, -2.6, 1.3, 0, 7); c.fill();
    c.restore();
    // near side: sill, posts, roof of hides
    beam([[x - W, y - 11], [x + W, y - 11]], 6, '#6b4529');
    beam([[x - W + 4, y - 12], [x - W + 9, eave]], 5, '#7d5231'); beam([[x + W - 4, y - 12], [x + W - 9, eave]], 5, '#7d5231');
    c.beginPath(); c.moveTo(x - W - 8, eave + 4); c.lineTo(x - W + 14, top); c.lineTo(x + W - 14, top); c.lineTo(x + W + 8, eave + 4); c.closePath();
    c.fillStyle = '#5f3b26'; c.fill(); c.strokeStyle = INKY; c.lineWidth = 2; c.stroke();
    c.save(); c.clip();
    for (let i = 0; i < 6; i++) { const q = x - W - 4 + i * 18; c.fillStyle = i % 2 ? '#7a5032' : '#694328'; c.beginPath(); c.moveTo(q, top - 2); c.lineTo(q + 18, top - 2); c.lineTo(q + 20, eave - 2 + (i % 3) * 2); c.quadraticCurveTo(q + 9, eave + 5, q - 2, eave); c.closePath(); c.fill(); c.strokeStyle = 'rgba(23,17,15,0.55)'; c.lineWidth = 1; c.stroke(); }
    c.fillStyle = 'rgba(255,190,120,0.16)'; c.fillRect(x - W, top, W * 2, 4);
    c.restore();
    for (const o of [-29, 29]) { // the wheels: planks pegged together
      c.save(); c.translate(x + o, y - 9.5); c.rotate(this.roll);
      c.fillStyle = INKY; c.beginPath(); c.arc(0, 0, 11, 0, 7); c.fill(); c.fillStyle = '#80552f'; c.beginPath(); c.arc(0, 0, 9.3, 0, 7); c.fill();
      c.strokeStyle = '#3a2415'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-8, -3.4); c.lineTo(8, -3.4); c.moveTo(-8, 3.4); c.lineTo(8, 3.4); c.stroke();
      c.fillStyle = '#b98b45'; c.beginPath(); c.arc(0, 0, 2.6, 0, 7); c.fill(); c.restore();
    }
  }
}

/** The gate goes: planks in the air, and dust. */
export function burstGate(w: World, x: number, y: number, h: number) {
  sfx.play('gate', 1.2); sfx.play('slam', 1.2); w.camera.addTrauma(0.75); w.camera.kick(0.05); w.time.stop(7);
  w.particles.dust(x, y, 30, 1); w.particles.stones(x, y - h / 2, 26, '#6b472c');
  for (let i = 0; i < 16; i++) {
    const ox = rand(-14, 14), oy = -rand(8, h - 6), vx = rand(60, 330), vy = -rand(80, 330), spin = rand(-9, 9), L = rand(16, 34), a0 = rand(0, 3), col = i % 2 ? '#7a4e2c' : '#5d3a22';
    w.fx.push(new CustomFx(1.5, (c, k) => {
      const t = k * 1.5, py = Math.min(y - 2, y + oy + vy * t + 460 * t * t), on = py >= y - 2;
      c.save(); c.globalAlpha *= Math.min(1, (1 - k) * 4); c.translate(x + ox + vx * Math.min(t, 0.9), py); c.rotate(on ? 0.06 * (i % 3) : a0 + spin * t);
      c.fillStyle = INKY; c.fillRect(-L / 2 - 1, -3.6, L + 2, 7.2); c.fillStyle = col; c.fillRect(-L / 2, -2.6, L, 5.2); c.fillStyle = 'rgba(255,210,150,0.25)'; c.fillRect(-L / 2, -2.6, L, 1.2); c.restore();
    }, i % 3 === 0));
  }
}
