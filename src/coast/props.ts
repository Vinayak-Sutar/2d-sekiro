import { Vec, lerp } from '../core/math';
import { hash2 } from '../core/rng';
import { frond } from '../render/jungle';

type C = CanvasRenderingContext2D;
const INK = '#1d120e';

/** A coconut palm: a ringed trunk that leans, and a crown that moves in the wind. */
export function drawPalm(c: C, foot: Vec, crown: Vec, t: number, seed = 1, ride = false) {
  const s = foot.x * 0.013 + seed, dx = crown.x - foot.x, dy = crown.y - foot.y, mx = foot.x + dx * 0.22, my = foot.y + dy * 0.62;
  const at = (k: number): Vec => ({ x: (1 - k) ** 2 * foot.x + 2 * k * (1 - k) * mx + k * k * crown.x, y: (1 - k) ** 2 * (foot.y + 4) + 2 * k * (1 - k) * my + k * k * (crown.y + 3) });
  const n = 22, side = (o: number, w0: number, w1: number) => { c.beginPath(); for (let i = 0; i <= n; i++) { const p = at(i / n), w = lerp(w0, w1, i / n) + (i < 2 ? 3 - i * 1.5 : 0); c.lineTo(p.x - w + o, p.y); } for (let i = n; i >= 0; i--) { const p = at(i / n), w = lerp(w0, w1, i / n) + (i < 2 ? 3 - i * 1.5 : 0); c.lineTo(p.x + w + o, p.y); } c.closePath(); c.fill(); };
  const W = ride ? 7 : 5.5;
  // fronds behind
  const wind = (i: number) => Math.sin(t * 1.3 + s + i * 1.1) * 0.05 + Math.sin(t * 2.9 + i) * 0.015;
  const fan = (list: [number, number, number][], col: string, w: number) => { for (const [i, a, l] of list) frond(c, crown.x, crown.y + 1, l, a + wind(i), Math.cos(a) > 0 ? 1.25 : -1.25, col, w); };
  fan([[0, -2.35, 74], [1, -0.8, 76], [2, -1.62, 50], [3, 3.05, 62], [4, 0.1, 64]], '#1f4a33', 0.34);
  c.fillStyle = INK; side(0, W + 1.5, 5); c.fillStyle = '#7a5b42'; side(0, W, 3.8);
  c.fillStyle = '#a98560'; side(-W * 0.42, W * 0.42, 1.5);
  c.strokeStyle = 'rgba(40,24,18,0.6)'; c.lineWidth = 1.1;
  for (let i = 1; i < n; i++) { const p = at(i / n), w = lerp(W, 3.8, i / n); c.beginPath(); c.moveTo(p.x - w, p.y - 1); c.quadraticCurveTo(p.x, p.y + 2.4, p.x + w, p.y - 1); c.stroke(); }
  // nuts, then the fronds he stands on
  for (const [x, y, r] of [[-7, 8, 5], [6, 9, 5.4], [0, 11, 5]]) { c.fillStyle = INK; c.beginPath(); c.arc(crown.x + x, crown.y + y, r + 1, 0, 7); c.fill(); c.fillStyle = '#8a9a3c'; c.beginPath(); c.arc(crown.x + x, crown.y + y, r, 0, 7); c.fill(); c.fillStyle = '#c6cf72'; c.beginPath(); c.arc(crown.x + x - 1.6, crown.y + y - 1.8, r * 0.36, 0, 7); c.fill(); }
  fan([[5, -2.8, 70], [6, -0.36, 72], [7, -2.05, 62], [8, -1.12, 62]], '#3f8143', 0.32);
  fan([[9, -3.05, 56], [10, -0.1, 58]], '#7fb04c', 0.26);
  if (ride) { // a mat of woven leaf laid in the crown: this one is for standing on
    c.fillStyle = INK; c.beginPath(); c.ellipse(crown.x, crown.y + 3.4, 32, 5.4, 0, 0, 7); c.fill(); c.fillStyle = '#b8a15a'; c.beginPath(); c.ellipse(crown.x, crown.y + 2.6, 30.5, 4, 0, 0, 7); c.fill();
    c.strokeStyle = '#7d6a34'; c.lineWidth = 1; for (let i = -5; i <= 5; i++) { c.beginPath(); c.moveTo(crown.x + i * 5.6 - 2, crown.y - 0.8); c.lineTo(crown.x + i * 5.2 + 2, crown.y + 6); c.stroke(); }
  }
}

/** The ferry: a long narrow hull with a high painted bow, a float on two spars out to one side, and a short sail that is never up. */
export function drawBoat(c: C, x: number, y: number, w: number, tilt: number, t: number, v: number) {
  c.save(); c.translate(x + w / 2, y); c.rotate(tilt); const h = w / 2;
  // the float, on the far side
  c.strokeStyle = INK; c.lineWidth = 4.4; c.lineCap = 'round'; for (const q of [-26, 24]) { c.beginPath(); c.moveTo(q, 2); c.quadraticCurveTo(q + 4, -9, q + 12, 5); c.stroke(); } c.strokeStyle = '#8b6440'; c.lineWidth = 2.4; for (const q of [-26, 24]) { c.beginPath(); c.moveTo(q, 2); c.quadraticCurveTo(q + 4, -9, q + 12, 5); c.stroke(); }
  // hull
  const hull = (e: number) => { c.beginPath(); c.moveTo(-h - 20 - e, -21 - e); c.quadraticCurveTo(-h - 6, -3 - e, -h + 4, -e); c.lineTo(h - 4, -e); c.quadraticCurveTo(h + 8, -4 - e, h + 26 + e, -28 - e); c.quadraticCurveTo(h + 18 + e, 6, h - 12, 17 + e); c.lineTo(-h + 10, 17 + e); c.quadraticCurveTo(-h - 12 - e, 8, -h - 20 - e, -21 - e); c.closePath(); c.fill(); };
  c.fillStyle = INK; hull(1.7); c.fillStyle = '#6b4429'; hull(0);
  c.save(); hull(0); c.clip(); c.fillStyle = '#2f7f86'; c.fillRect(-h - 30, -40, w + 70, 43.5); c.fillStyle = '#e7cf96'; c.fillRect(-h - 30, 3.5, w + 70, 2.2); c.fillStyle = '#4a2d1c'; c.fillRect(-h - 30, 11, w + 70, 9);
  c.fillStyle = 'rgba(255,240,210,0.35)'; c.fillRect(-h - 30, -40, w + 70, 41.4); c.restore();
  // stitched seams, an eye on the bow
  c.strokeStyle = '#efdcae'; c.lineWidth = 0.9; for (let i = -9; i <= 9; i++) { c.beginPath(); c.moveTo(i * 6 - 1.6, 7.4); c.lineTo(i * 6 + 1.6, 9.8); c.moveTo(i * 6 + 1.6, 7.4); c.lineTo(i * 6 - 1.6, 9.8); c.stroke(); }
  c.fillStyle = '#f6efd9'; c.beginPath(); c.ellipse(h + 9, -8, 4.6, 2.7, -0.8, 0, 7); c.fill(); c.fillStyle = INK; c.beginPath(); c.arc(h + 9.6, -8.4, 1.5, 0, 7); c.fill();
  // the deck he stands on
  c.fillStyle = INK; c.fillRect(-h + 1, -1.6, w - 2, 5); c.fillStyle = '#c89a62'; c.fillRect(-h + 2, -0.6, w - 4, 2.8); c.fillStyle = 'rgba(70,40,20,0.6)'; for (let i = 0; i < 10; i++) c.fillRect(-h + 8 + i * 12, -0.6, 1, 2.8);
  // the mast, its yard lashed down, a lantern
  c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.moveTo(-34, 0); c.lineTo(-37, -78); c.stroke(); c.strokeStyle = '#94693f'; c.lineWidth = 3; c.stroke();
  c.strokeStyle = INK; c.lineWidth = 8; c.beginPath(); c.moveTo(-62, -60); c.lineTo(-8, -76); c.stroke(); c.strokeStyle = '#d8c39a'; c.lineWidth = 5.6; c.stroke(); c.strokeStyle = '#8c6b42'; c.lineWidth = 1; for (let i = 0; i < 5; i++) { const q = -54 + i * 10; c.beginPath(); c.moveTo(q, -66 - i * 2.9); c.lineTo(q + 3, -58.5 - i * 2.9); c.stroke(); }
  const s = Math.sin(t * 1.7) * 0.12 - v * 0.05; c.save(); c.translate(-10, -75); c.rotate(s); c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 9); c.stroke(); c.fillStyle = INK; c.fillRect(-3.6, 8, 7.2, 10); c.fillStyle = '#ffce78'; c.fillRect(-2.2, 10, 4.4, 6); c.restore();
  c.restore();
}

/** The captain's ship, lying at anchor across the strait: its deck is `deck`, from x0 to x1. */
export function drawShip(c: C, x0: number, x1: number, deck: number, sea: number, t: number) {
  const L = x1 - x0, keel = sea + 34;
  const hull = (e: number) => { c.beginPath(); c.moveTo(x0 - 62 - e, deck - 58 - e); c.quadraticCurveTo(x0 - 26, deck - 12, x0 + 4, deck - e); c.lineTo(x1 - 6, deck - e); c.lineTo(x1 + 4, deck - 46 - e); c.lineTo(x1 + 44 + e, deck - 50 - e); c.quadraticCurveTo(x1 + 42 + e, deck + 26, x1 - 8, keel + e); c.lineTo(x0 + 40, keel + e); c.quadraticCurveTo(x0 - 24 - e, deck + 40, x0 - 62 - e, deck - 58 - e); c.closePath(); c.fill(); };
  c.fillStyle = INK; hull(2.4); c.fillStyle = '#5b3423'; hull(0);
  c.save(); hull(0); c.clip();
  for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#643a27' : '#533020'; c.fillRect(x0 - 80, deck + 6 + i * 11, L + 160, 10); c.fillStyle = 'rgba(24,12,8,0.5)'; c.fillRect(x0 - 80, deck + 15.4 + i * 11, L + 160, 1.4); }
  c.fillStyle = '#8f2f24'; c.fillRect(x0 - 80, deck + 16, L + 160, 13); c.fillStyle = '#e3bd6a'; c.fillRect(x0 - 80, deck + 14.6, L + 160, 2); c.fillRect(x0 - 80, deck + 28.4, L + 160, 2);
  for (let i = 0; i < 6; i++) { const q = x0 + 90 + i * (L - 160) / 5; c.fillStyle = INK; c.fillRect(q - 11, deck + 36, 22, 17); c.fillStyle = '#7a4a30'; c.fillRect(q - 11, deck + 33, 22, 3.4); c.fillStyle = '#33343b'; c.beginPath(); c.arc(q, deck + 45, 5.4, 0, 7); c.fill(); c.fillStyle = '#0b090a'; c.beginPath(); c.arc(q, deck + 45, 2.7, 0, 7); c.fill(); }
  c.fillStyle = 'rgba(255,214,150,0.12)'; c.fillRect(x0 - 80, deck - 70, L + 160, 82); c.restore();
  // the beaked bow
  c.fillStyle = INK; c.beginPath(); c.moveTo(x0 - 60, deck - 61); c.quadraticCurveTo(x0 - 92, deck - 66, x0 - 104, deck - 88); c.quadraticCurveTo(x0 - 80, deck - 82, x0 - 50, deck - 44); c.closePath(); c.fill(); c.fillStyle = '#d9a64c'; c.beginPath(); c.moveTo(x0 - 62, deck - 58); c.quadraticCurveTo(x0 - 86, deck - 63, x0 - 97, deck - 81); c.quadraticCurveTo(x0 - 78, deck - 77, x0 - 54, deck - 46); c.closePath(); c.fill();
  // the deck itself
  c.fillStyle = INK; c.fillRect(x0 - 2, deck - 1.4, L + 3, 7); c.fillStyle = '#c1925c'; c.fillRect(x0, deck - 0.4, L, 4); c.fillStyle = 'rgba(70,38,18,0.55)'; for (let q = x0 + 12; q < x1; q += 17) c.fillRect(q, deck - 0.4, 1.1, 4);
  void t;
}
/** Its two masts and their sails, which stand behind whoever fights on it. */
export function drawRigging(c: C, x0: number, x1: number, deck: number, nest: number, t: number) {
  for (const [mx, H, sail] of [[x0 + 432, deck - nest + 70, 1], [x0 + 700, 250, 0.72]] as const) {
    c.strokeStyle = INK; c.lineWidth = 11; c.lineCap = 'butt'; c.beginPath(); c.moveTo(mx, deck); c.lineTo(mx + 5, deck - H); c.stroke(); c.strokeStyle = '#80572f'; c.lineWidth = 8; c.stroke(); c.strokeStyle = '#b5834d'; c.lineWidth = 2; c.beginPath(); c.moveTo(mx - 2.4, deck); c.lineTo(mx + 2.6, deck - H); c.stroke();
    const b = 10 + Math.sin(t * 0.9 + mx) * 6, a = { x: mx - 130 * sail, y: deck - H * 0.44 }, z = { x: mx + 96 * sail, y: deck - H * 1.06 }, low = { x: mx + 118 * sail + b, y: deck - H * 0.34 };
    const cloth = () => { c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(z.x, z.y); c.quadraticCurveTo(z.x + 34 * sail + b, (z.y + low.y) / 2, low.x, low.y); c.quadraticCurveTo(mx, low.y + 14 + b * 0.4, a.x, a.y); c.closePath(); };
    c.save(); c.globalAlpha *= 0.94; cloth(); c.fillStyle = '#cfa469'; c.fill(); c.clip(); c.fillStyle = 'rgba(140,58,38,0.8)'; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(mx - 150 + i * 74, deck - H * 1.1); c.lineTo(mx - 122 + i * 74, deck - H * 1.1); c.lineTo(mx - 112 + i * 74 + b, deck - 10); c.lineTo(mx - 144 + i * 74 + b, deck - 10); c.fill(); }
    c.fillStyle = 'rgba(60,24,18,0.2)'; c.fillRect(mx - 200, deck - H * 0.62, 400, H); c.restore(); cloth(); c.strokeStyle = 'rgba(40,20,14,0.7)'; c.lineWidth = 1.2; c.stroke();
    c.strokeStyle = INK; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(a.x - 10, a.y + 7); c.lineTo(z.x + 9, z.y - 9); c.stroke(); c.strokeStyle = '#94683b'; c.lineWidth = 3.6; c.stroke();
    c.strokeStyle = 'rgba(38,22,16,0.7)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(mx + 5, deck - H); c.lineTo(mx - 170 * sail, deck); c.moveTo(mx + 5, deck - H); c.lineTo(mx + 190 * sail, deck); c.stroke();
  }
  // the crow's nest
  const nx = x0 + 11 * 32, nw = 5 * 32; c.fillStyle = INK; c.fillRect(nx - 1, nest - 1.4, nw + 2, 9); c.fillStyle = '#b3804a'; c.fillRect(nx, nest - 0.4, nw, 4); c.fillStyle = '#6f4728'; c.fillRect(nx, nest + 3.6, nw, 3);
  void x1; void hash2;
}
