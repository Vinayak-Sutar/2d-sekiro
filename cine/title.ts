/** The name, written in embers. */
import { clamp, easeOutCubic } from '../src/core/math';
import type { C } from './director';
import { SERIF, ramp, spread } from './words';

const N = 420, seeds = Array.from({ length: N }, (_, i) => { const r = (k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }; return { x: r(1), v: r(2), p: r(3), s: r(4), w: r(5) }; });
export function title(c: C, t: number) {
  c.globalAlpha = 1; c.fillStyle = '#070504'; c.fillRect(-2, -2, 644, 364);
  if (t < 0.3) { c.globalAlpha = 1 - t / 0.3; c.fillStyle = '#fff3d6'; c.fillRect(-2, -2, 644, 364); c.globalAlpha = 1; }
  const on = ramp(t, 0.15, 1.5), heat = 1 - ramp(t, 1.0, 4.4), out = ramp(t, 7.5, 8.3);
  c.globalAlpha = 1 - out;
  // the bed of coals below, and its breath
  const g = c.createRadialGradient(320, 372, 10, 320, 372, 330); g.addColorStop(0, `rgba(255,116,34,${0.5 * on})`); g.addColorStop(0.4, `rgba(170,46,14,${0.26 * on})`); g.addColorStop(1, 'rgba(60,10,4,0)');
  c.save(); c.translate(0, 0); c.fillStyle = g; c.fillRect(0, 0, 640, 360); c.restore();
  // the letters: burnt in from the left, white hot at the edge, cooling to paper
  const size = 76, y = 168, font = `italic $ ${SERIF}`, text = 'Ink & Ember';
  c.save(); c.globalCompositeOperation = 'source-over';
  spread(c, text, 320, y, size, 2, font, (ch, x, i) => {
    const k = clamp((t - 0.25 - i * 0.085) / 0.55, 0, 1); if (k <= 0) return;
    const e = easeOutCubic(k), h = Math.max(1 - k, heat * (0.62 + 0.38 * Math.sin(t * 7 + i * 1.7)));
    c.globalAlpha = e * (1 - out);
    c.shadowColor = `rgba(255,${Math.round(90 + 70 * h)},30,${0.35 + 0.6 * h})`; c.shadowBlur = 20 + 90 * h;
    c.lineJoin = 'round'; c.lineWidth = 2.4; c.strokeStyle = `rgba(200,58,18,${0.5 + 0.5 * h})`; c.strokeText(ch, x, y);
    const lg = c.createLinearGradient(0, y - 34, 0, y + 34); lg.addColorStop(0, h > 0.4 ? '#fffbe6' : '#fdf0d2'); lg.addColorStop(1, h > 0.25 ? '#ffb245' : '#eec98a'); c.fillStyle = lg; c.fillText(ch, x, y);
    c.shadowBlur = 0;
  });
  c.restore();
  // a stroke of the brush, and a line under it
  const L = easeOutCubic(ramp(t, 1.35, 1.8)); c.globalAlpha = 1 - out;
  if (L > 0) { c.fillStyle = '#d0501f'; c.beginPath(); c.moveTo(178, 219); c.quadraticCurveTo(178 + 150 * L, 213, 178 + 288 * L, 218); c.quadraticCurveTo(178 + 150 * L, 226, 178, 225); c.quadraticCurveTo(172, 222, 178, 219); c.fill(); }
  const k2 = ramp(t, 2.4, 3.1); if (k2 > 0) { c.globalAlpha = k2 * (1 - out); spread(c, 'a sword and a handful of fire', 320, 249, 15, 2.6, font, (ch, x) => { c.fillStyle = '#e9d5ab'; c.fillText(ch, x, 249); }); }
  // embers
  c.globalCompositeOperation = 'lighter';
  for (const s of seeds) {
    const life = 2.4 + s.v * 3.2, u = ((t + s.p * life) % life) / life; if (t < 0.15 + s.p * 0.5) continue;
    const x = s.x * 700 - 30 + Math.sin(t * (0.8 + s.w * 1.6) + s.p * 9) * (8 + 16 * s.w) + u * 22, yy = 372 - u * (230 + 190 * s.v), a = Math.sin(Math.min(1, u * 1.15) * Math.PI) * (0.5 + 0.5 * Math.sin(t * 14 * (0.4 + s.w) + s.p * 40)) * (1 - out), r = 0.5 + s.s * s.s * 1.9;
    if (a <= 0.02) continue;
    c.globalAlpha = a; c.fillStyle = s.w > 0.5 ? '#ff8a34' : '#ffc469'; c.beginPath(); c.arc(x, yy, r, 0, 7); c.fill();
    if (r > 1.3) { c.globalAlpha = a * 0.22; c.beginPath(); c.arc(x, yy, r * 3.6, 0, 7); c.fill(); }
  }
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
}
