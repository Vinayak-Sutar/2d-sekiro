/** Words and curtains laid over the picture. View units: 640 × 360. */
import { clamp, easeOutCubic } from '../src/core/math';
import type { C } from './director';
export const SERIF = '"Palatino Linotype", "Book Antiqua", Georgia, serif';
export const ramp = (t: number, a: number, b: number) => clamp((t - a) / (b - a), 0, 1);
export function curtain(c: C, a: number, col = '#070504') { if (a <= 0) return; c.globalAlpha = Math.min(1, a); c.fillStyle = col; c.fillRect(-2, -2, 644, 364); c.globalAlpha = 1; }
/** black above and below: the shape of a cinema screen */
export function bars(c: C, h = 40) { c.fillStyle = '#070504'; c.fillRect(-1, -1, 642, h + 1); c.fillRect(-1, 360 - h, 642, h + 2); }
/** letters set one by one, so they can be spread */
export function spread(c: C, text: string, x: number, y: number, size: number, gap: number, font: string, paint: (ch: string, x: number, i: number) => void) {
  c.font = font.replace('$', `${size}px`); c.textAlign = 'left'; c.textBaseline = 'middle';
  const w = [...text].map((ch) => c.measureText(ch).width + gap), all = w.reduce((a, b) => a + b, 0) - gap; let q = x - all / 2;
  [...text].forEach((ch, i) => { paint(ch, q, i); q += w[i]; }); void y; return all;
}
/** quiet words over the opening: they breathe in, and out */
export function whisper(c: C, t: number, a: number, b: number, text: string, y = 180) {
  const k = Math.min(ramp(t, a, a + 0.5), 1 - ramp(t, b - 0.45, b)); if (k <= 0) return;
  c.save(); c.shadowColor = 'rgba(0,0,0,0.85)'; c.shadowBlur = 24;
  spread(c, text, 320, y, 23, 5 + 2.2 * ramp(t, a, b), `italic $ ${SERIF}`, (ch, x, i) => { c.globalAlpha = k * ramp(t, a + i * 0.025, a + i * 0.025 + 0.45); c.fillStyle = '#f7ead0'; c.fillText(ch, x, y); });
  c.restore();
}
/** one hard word on the beat, low at the left or right, with a stroke of the brush under it */
export function shout(c: C, t: number, at: number, text: string, side: -1 | 1 = -1, hold = 1.15, col = '#d8391f') {
  const k = t - at; if (k < 0 || k > hold) return;
  const inn = easeOutCubic(clamp(k / 0.16, 0, 1)), out = ramp(k, hold - 0.18, hold);
  c.save(); c.globalAlpha = inn * (1 - out);
  c.font = `italic bold 46px ${SERIF}`; const w = c.measureText(text).width, x = side < 0 ? 44 - (1 - inn) * 50 + k * 5 : 596 - w + (1 - inn) * 50 - k * 5, y = 292;
  // the stroke: wet at one end, dry at the other
  const L = (w + 34) * easeOutCubic(clamp((k - 0.03) / 0.22, 0, 1)); c.fillStyle = col; c.beginPath(); c.moveTo(x - 14, y + 8); c.quadraticCurveTo(x + L * 0.4, y + 2, x - 14 + L, y + 7); c.quadraticCurveTo(x + L * 0.5, y + 16, x - 14, y + 17); c.quadraticCurveTo(x - 21, y + 12, x - 14, y + 8); c.fill();
  c.lineJoin = 'round'; c.lineWidth = 9; c.strokeStyle = 'rgba(10,6,5,0.82)'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.strokeText(text, x, y); c.fillStyle = '#fdf2d9'; c.fillText(text, x, y);
  c.restore();
}
