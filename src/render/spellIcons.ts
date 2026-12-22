import { TAU } from '../core/math';
import { drawFireball } from './fire';
import { crystal } from './holds';
import { drawKnife, drawPot } from '../tools/flying';
import { drawFlask } from '../tools/flask';

type C = CanvasRenderingContext2D;

/** The colour each spell and tool is known by. */
export const TINT: Record<string, string> = {
  fireDart: '#ff9a4a', fireball: '#ff6a2a', roots: '#8fd06a', levitate: '#b79cff', frost: '#a8e4ff', wind: '#8fe3cf', earthRipple: '#d8b070', risingFang: '#f1e4c2',
  knives: '#dcd6c4', sleepDart: '#cfe8a8', smokeBomb: '#a9a2ac', firePot: '#ff9a4a', flask: '#ffcf6a',
};

/** A small picture of a spell or a tool, in a circle of radius `r`. */
export function drawSpellIcon(c: C, id: string, x: number, y: number, r: number) {
  const u = r / 10;
  c.save();
  c.translate(x, y); c.scale(u, u);
  c.lineCap = 'round'; c.lineJoin = 'round';
  const path = (pts: [number, number][], col: string, w: number) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); };
  switch (id) {
    case 'fireDart':
      for (const [a, b, l] of [[-3.4, -2.6, 4], [-4.6, 0.6, 5], [-3, 3.6, 3.4]]) path([[a - l, b + l * 0.25], [a, b]], 'rgba(255,150,60,0.75)', 1.2);
      c.save(); c.rotate(-0.25); drawFireball(c, 2.4, 0, 3.3, 1, 0.31); c.restore();
      break;
    case 'fireball': drawFireball(c, 1.8, 0, 4.7, 1, 0.12); break;
    case 'roots':
      for (const [col, w] of [['#2a1c11', 3], ['#8d6b3d', 1.7]] as const) {
        c.strokeStyle = col; c.lineWidth = w;
        for (const s of [-1, 1]) { c.beginPath(); c.moveTo(6.5 * s, 6.5); c.bezierCurveTo(4 * s, 1, -6 * s, 3.5, -3.6 * s, -0.8); c.bezierCurveTo(-2 * s, -3.6, 4.6 * s, -2.6, 2.6 * s, -6.6); c.stroke(); }
      }
      c.fillStyle = '#8fd06a';
      for (const [a, b, t] of [[5.2, -3.4, 0.5], [-5.6, -2.6, 2.7], [5.4, 2.4, 0.2]]) { c.beginPath(); c.ellipse(a, b, 2, 1, t, 0, TAU); c.fill(); }
      break;
    case 'levitate':
      c.strokeStyle = '#b79cff'; c.lineWidth = 1.1;
      for (const [a, b] of [[6.8, 5.6], [4.8, 3.2]]) { c.beginPath(); c.ellipse(0, b, a, a * 0.28, 0, 0, TAU); c.stroke(); }
      c.fillStyle = '#e9e0ff'; c.beginPath(); c.arc(0, -4.6, 1.7, 0, TAU); c.fill();
      path([[0, -3], [0, 0.4]], '#e9e0ff', 1.7); path([[-3.6, -3.4], [0, -2.2], [3.6, -3.4]], '#e9e0ff', 1.2); path([[-1.8, 2.8], [0, 0.4], [2.2, 2.2]], '#e9e0ff', 1.2);
      break;
    case 'frost':
      crystal(c, -3.6, 6, 4, 8.5, -0.35, 1); crystal(c, 3.8, 6, 4, 7.5, 0.4, 1); crystal(c, 0, 6.6, 5, 13.4, 0.03, 1);
      break;
    case 'wind':
      for (const [y, x0, x1, r, d] of [[-2.6, -7.6, 2.6, 2.7, -1], [1.2, -8, 4.6, 2.3, -1], [4.6, -5.6, 0.6, 1.9, 1]]) {
        const go = () => { c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.arc(x1, y + d * r, r, d > 0 ? -Math.PI / 2 : Math.PI / 2, d > 0 ? Math.PI * 0.95 : -Math.PI * 0.95, d < 0); c.stroke(); };
        c.strokeStyle = '#17443c'; c.lineWidth = 2.6; go(); c.strokeStyle = y === 1.2 ? '#e8fff6' : '#8fe3cf'; c.lineWidth = 1.4; go();
      }
      break;
    case 'earthRipple':
      for (const [a, h] of [[-6.4, 4], [-3.6, 6.4], [3.6, 6.4], [6.4, 4]]) { c.fillStyle = '#b98f55'; c.beginPath(); c.moveTo(a - 1.7, 5.6); c.lineTo(a + Math.sign(a) * 0.8, 5.6 - h); c.lineTo(a + 1.7, 5.6); c.fill(); }
      path([[0, -7], [0, 4]], '#f1e4c2', 1.6); path([[-2, -3.6], [2, -3.6]], '#d8b070', 1.4); path([[-7.6, 6], [7.6, 6]], '#d8b070', 1.1);
      break;
    case 'risingFang':
      c.fillStyle = '#f1e4c2'; c.beginPath(); c.moveTo(-5.6, 5.4); c.bezierCurveTo(3.4, 5.4, 6.6, -0.6, 3.6, -7); c.bezierCurveTo(3.4, -1.6, 0.4, 2.6, -5.6, 5.4); c.fill();
      path([[-6, 0.6], [-2.4, -5]], 'rgba(241,228,194,0.55)', 1.1);
      break;
    case 'knives':
      for (const a of [-0.5, 0, 0.5]) { c.save(); c.translate(0, 6.4); c.rotate(-Math.PI / 2 + a); c.translate(2.6, 0); drawKnife(c, 1); c.restore(); }
      break;
    case 'sleepDart':
      c.save(); c.rotate(-0.5);
      path([[-9, 2.6], [4, 2.6]], '#16120f', 4.4); path([[-9, 2.6], [4, 2.6]], '#c39a4a', 2.8); path([[-5, 1.4], [-5, 3.8]], '#6f4f1c', 0.9); path([[0, 1.4], [0, 3.8]], '#6f4f1c', 0.9);
      path([[5, 2.6], [9, 2.6]], '#e9d9b4', 1.1); c.fillStyle = '#d24b34'; c.beginPath(); c.moveTo(6, 2.6); c.lineTo(3.6, 0.6); c.lineTo(3.6, 4.6); c.fill();
      c.restore();
      path([[2, -7.4], [6, -7.4], [2, -3.2], [6, -3.2]], '#cfe8a8', 1.3);
      break;
    case 'smokeBomb':
      for (const [col, o] of [['#5d5664', 0], ['#a9a2ac', -1.4]] as const) { c.fillStyle = col; c.beginPath(); for (const [a, b, q] of [[-4.2, 2.6, 4], [4.2, 2.8, 3.8], [0, -1.6, 5], [0, 4, 4]]) { c.moveTo(a + q + o * 0.3, b + o); c.arc(a + o * 0.3, b + o, q + o * 0.9, 0, TAU); } c.fill(); }
      c.fillStyle = '#16120f'; c.beginPath(); c.arc(0, 3, 2.6, 0, TAU); c.fill(); c.fillStyle = '#d9c9a0'; c.fillRect(-2.2, 2.6, 4.4, 0.9);
      break;
    case 'firePot': c.translate(-0.6, 2.4); c.scale(1.12, 1.12); drawPot(c, 3, true); break;
    case 'flask': c.translate(0, 0.4); c.rotate(-Math.PI / 2); c.scale(1.15, 1.15); drawFlask(c, true); break;
  }
  c.restore();
}
