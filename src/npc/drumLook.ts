import { TAU } from '../core/math';
import type { NpcLook, NpcState } from './npc';

/** The war drum of the training ground (a nagara: a copper bowl with a skin stretched over it), on a stand, its sticks across it. */
type C = CanvasRenderingContext2D;
const INK = '#23140d';
function shape(c: C, path: () => void, fill: string, lw = 0.8, shade?: () => void) {
  c.beginPath(); path(); c.fillStyle = fill; c.fill();
  if (shade) { c.save(); c.beginPath(); path(); c.clip(); shade(); c.restore(); }
  if (lw) { c.beginPath(); path(); c.strokeStyle = INK; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(); }
}
const line = (c: C, col: string, w: number, path: () => void) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); path(); c.stroke(); };

/** The bowl; the middle of its skin at (0, 0). */
function bowl(c: C, s: NpcState) {
  const hum = Math.sin(s.t * 60) * s.mouth * 0.7;
  shape(c, () => { c.moveTo(-20, 0); c.bezierCurveTo(-20, 15, -10, 25, 0, 25.6); c.bezierCurveTo(10, 25, 20, 15, 20, 0); c.closePath(); }, '#b4622f', 1, () => {
    c.fillStyle = '#7f3d1b'; c.beginPath(); c.moveTo(-22, 8); c.bezierCurveTo(-8, 22, 4, 18, 9, 0); c.lineTo(24, 0); c.lineTo(24, 30); c.lineTo(-22, 30); c.fill();
    line(c, '#e9a566', 1.6, () => { c.moveTo(-15.6, 5); c.quadraticCurveTo(-14, 14, -7, 20); });
    for (let i = -4; i <= 4; i++) line(c, i % 2 ? '#e8d6a6' : '#cdb47c', 0.9, () => { c.moveTo(i * 4.9, 2); c.lineTo((i + 0.5) * 3.4, 13); c.lineTo((i + 1) * 4.9, 2); }); // the lacing
    line(c, '#8f2413', 2, () => { c.moveTo(-17, 13.4); c.quadraticCurveTo(0, 18.6, 17, 13.4); });
  });
  shape(c, () => c.ellipse(0, 0, 21, 5.6, 0, 0, TAU), '#8c2a19', 1);
  shape(c, () => c.ellipse(0, -0.5 + hum, 18.4, 4.5, 0, 0, TAU), '#ead9b2', 0.7, () => { c.fillStyle = '#cdb68a'; c.beginPath(); c.ellipse(3, 1.6, 17, 3.4, 0, 0, TAU); c.fill(); c.fillStyle = '#3a2a20'; c.beginPath(); c.ellipse(-1, -0.6 + hum, 6.4, 1.7, 0, 0, TAU); c.fill(); });
  for (let i = 0; i <= 12; i++) { const a = Math.PI * (i / 12), x = Math.cos(a) * 20.4, y = Math.sin(a) * 5.4 + 0.8; c.fillStyle = i % 3 ? '#f0962c' : '#e2572a'; c.beginPath(); c.arc(x, y, 1.6, 0, TAU); c.fill(); }
}
function sticks(c: C) {
  for (const [a, x] of [[-0.24, -3], [0.2, 4]] as const) { c.save(); c.translate(x, -4.4); c.rotate(a); line(c, INK, 2.7, () => { c.moveTo(-13, 0); c.lineTo(12, 0); }); line(c, '#a87443', 1.5, () => { c.moveTo(-13, 0); c.lineTo(12, 0); }); shape(c, () => c.ellipse(13, 0, 3.3, 2.3, 0, 0, TAU), '#c23c22', 0.7); c.restore(); }
}
export const DRUM_LOOK: NpcLook = {
  top: 58,
  draw(c, s) {
    c.fillStyle = 'rgba(20,14,8,0.28)'; c.beginPath(); c.ellipse(0, 0, 24, 3.4, 0, 0, TAU); c.fill();
    for (const [x0, x1] of [[-19, 9], [19, -9]]) { line(c, INK, 4.4, () => { c.moveTo(x0, 0); c.lineTo(x1, -21); }); line(c, '#7c5531', 3, () => { c.moveTo(x0, 0); c.lineTo(x1, -21); }); line(c, '#a5794a', 0.9, () => { c.moveTo(x0 - 0.8, -0.4); c.lineTo(x1 - 0.8, -21); }); }
    c.save(); c.translate(0, -36); bowl(c, s); sticks(c); c.restore();
    line(c, INK, 4, () => { c.moveTo(-15, -6); c.lineTo(15, -6); }); line(c, '#8d6238', 2.6, () => { c.moveTo(-15, -6); c.lineTo(15, -6); });
  },
  portrait(c, s) { c.save(); c.translate(0, -7); c.scale(0.86, 0.86); bowl(c, s); sticks(c); c.restore(); },
};
