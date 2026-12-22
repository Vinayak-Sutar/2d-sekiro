import { TAU } from '../core/math';
import type { NpcLook, NpcState } from './npc';

/**
 * Ashtavakra: "bent in eight places". The eight are the ones most tellings give him: two feet, two knees, two hands,
 * the chest and the neck. A thin man, brown from the sun, matted hair tied up on his head, ash on his brow, a string of
 * seeds, a strip of ochre cloth. He leans his whole weight on a stick as crooked as he is.
 *
 * Nothing about the body is a joke, and nothing in the face knows that it is bent: he is the calmest person in the game.
 */
type C = CanvasRenderingContext2D;
type P = [x: number, y: number, w: number];
const INK = '#23140d', SKIN = '#9a6240', SKIN_D = '#734329', SKIN_L = '#bd8358', FAR = '#7d4c30', FAR_D = '#5f3621';
const HAIR = '#4a3a31', HAIR_D = '#2f2520', HAIR_L = '#8f7d6e', GREY = '#b9ab9b';
const CLOTH = '#d98b34', CLOTH_D = '#a85f1e', CLOTH_L = '#efb05c', WOOD = '#7a5230', WOOD_D = '#4f3219', WOOD_L = '#a87a4a';

function shape(c: C, path: () => void, fill: string, lw = 0.65, shade?: () => void) {
  c.beginPath(); path(); c.fillStyle = fill; c.fill();
  if (shade) { c.save(); c.beginPath(); path(); c.clip(); shade(); c.restore(); }
  if (lw) { c.beginPath(); path(); c.strokeStyle = INK; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(); }
}
const blob = (c: C, x: number, y: number, rx: number, ry: number, col: string, rot = 0) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU); c.fill(); };
const line = (c: C, col: string, w: number, path: () => void) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); path(); c.stroke(); };

/** A smooth way through the points, and how thick it is at each: limbs, locks of hair, the stick. */
function along(p: P[], n = 7) {
  const out: { x: number; y: number; w: number; nx: number; ny: number }[] = [], at = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))];
  const cr = (a: number, b: number, c1: number, d: number, k: number) => 0.5 * (2 * b + (c1 - a) * k + (2 * a - 5 * b + 4 * c1 - d) * k * k + (3 * b - a - 3 * c1 + d) * k * k * k);
  for (let i = 0; i < p.length - 1; i++) for (let j = 0; j < (i === p.length - 2 ? n + 1 : n); j++) {
    const k = j / n, q = [0, 1, 2].map((d) => cr(at(i - 1)[d], at(i)[d], at(i + 1)[d], at(i + 2)[d], k));
    out.push({ x: q[0], y: q[1], w: q[2], nx: 0, ny: 0 });
  }
  out.forEach((o, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; o.nx = -(b.y - a.y) / l; o.ny = (b.x - a.x) / l; });
  return out;
}
function strip(c: C, p: P[], fill: string, dark: string, lw = 0.65, lite?: string, open = false) {
  const q = along(p), e = q.length - 1;
  const outline = () => {
    q.forEach((o, i) => { const x = o.x + o.nx * o.w, y = o.y + o.ny * o.w; i ? c.lineTo(x, y) : c.moveTo(x, y); });
    for (let i = e; i >= 0; i--) c.lineTo(q[i].x - q[i].nx * q[i].w, q[i].y - q[i].ny * q[i].w);
  };
  c.beginPath(); outline(); c.closePath(); c.fillStyle = fill; c.fill();
  c.save(); c.beginPath(); outline(); c.closePath(); c.clip();
  // the light is above and behind him: whichever side of the limb faces down is dark
  for (const [col, off, w] of [[dark, 0.62, 0.95], ...(lite ? [[lite, -0.62, 0.42]] : [])] as [string, number, number][]) for (let i = 1; i <= e; i++) {
    const a = q[i - 1], b = q[i], s = b.ny > 0 || (Math.abs(b.ny) < 0.12 && b.nx < 0) ? 1 : -1;
    line(c, col, b.w * w, () => { c.moveTo(a.x + a.nx * a.w * off * s, a.y + a.ny * a.w * off * s); c.lineTo(b.x + b.nx * b.w * off * s, b.y + b.ny * b.w * off * s); });
  }
  c.restore();
  if (!lw) return;
  c.strokeStyle = INK; c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'butt';
  if (!open) { c.beginPath(); outline(); c.closePath(); c.stroke(); return; }
  // open at the top end: it grows out of what is behind it
  c.beginPath(); for (let i = 0; i <= e; i++) { const o = q[i], x = o.x + o.nx * o.w, y = o.y + o.ny * o.w; i ? c.lineTo(x, y) : c.moveTo(x, y); }
  for (let i = e; i >= 0; i--) c.lineTo(q[i].x - q[i].nx * q[i].w, q[i].y - q[i].ny * q[i].w); c.stroke();
}

/** A foot turned on its side, heel at (0, 0), the toes along +x. */
function foot(c: C, x: number, y: number, a: number, flip: number, col: string, dark: string) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(flip, 1);
  shape(c, () => { c.moveTo(-1.8, -2.9); c.bezierCurveTo(-2.6, -1.4, -2.5, 0.2, -1.3, 0.3); c.lineTo(5.6, 0.4); c.bezierCurveTo(6.9, 0.2, 6.9, -1, 5.7, -1.35); c.bezierCurveTo(3.6, -1.8, 2.2, -2.6, 1.4, -3.4); }, col, 0.6, () => { c.fillStyle = dark; c.fillRect(-4, -0.75, 13, 2); });
  for (let i = 0; i < 3; i++) line(c, dark, 0.35, () => { c.moveTo(5.9 - i * 0.75, -1.1 - i * 0.12); c.lineTo(6.3 - i * 0.75, -0.2); });
  c.restore();
}

/** His head, about 17 across round (0, 0), looking to +x. The chin is at (4, 10). */
export function sageHead(c: C, s: NpcState) {
  const m = s.mood, t = s.t, sway = Math.sin(t * 1.1) * 0.5, shut = m === 'sleepy' || m === 'laughing';
  const lock = (p: P[], col = HAIR) => strip(c, p, col, HAIR_D, 0.55, HAIR_L);
  // locks down his back
  lock([[-5.6, -4, 1.5], [-9.4, 1, 1.7], [-9.6 + sway * 0.4, 7, 1.45], [-11.6 + sway, 13.4, 0.9], [-11 + sway, 16.4, 0.3]], HAIR_D);
  lock([[-4.8, -3, 1.6], [-7.6, 3, 1.8], [-7 + sway * 0.3, 9, 1.5], [-8.6 + sway * 0.8, 15.4, 0.95], [-7.6 + sway, 19, 0.3]]);
  // the crown of hair: matted ropes wound up and tied
  shape(c, () => { c.moveTo(-4.4, -8.8); c.bezierCurveTo(-9.6, -11.4, -8.8, -17.4, -3.6, -18.4); c.bezierCurveTo(1.8, -19.4, 5.4, -13.6, 1.6, -9.6); c.closePath(); }, HAIR, 0.7, () => {
    c.fillStyle = HAIR_D; c.beginPath(); c.moveTo(-8, -8); c.quadraticCurveTo(-2, -12, 5, -11); c.lineTo(5, -7); c.lineTo(-8, -7); c.fill();
    for (const [a, b] of [[-17.6, 1.4], [-15.4, 1.8], [-13.2, 1.5]]) { line(c, HAIR_D, 0.7, () => { c.moveTo(-7.4, a + 1.6); c.quadraticCurveTo(-1.6, a - 1.8, 5, a + b); }); line(c, HAIR_L, 0.4, () => { c.moveTo(-6.6, a + 0.7); c.quadraticCurveTo(-1.6, a - 2.6, 3.6, a + 0.3); }); }
  });
  lock([[-6, -15.6, 0.8], [-8.8, -15, 0.8], [-10, -12, 0.6], [-9.2, -9.6, 0.15]]); // one end has come loose
  for (let i = 0; i <= 6; i++) { const u = i / 6, x = -4.6 + 7.8 * u, y = -9.7 - Math.sin(u * Math.PI) * 1.2; blob(c, x, y, 0.98, 0.98, INK); blob(c, x, y, 0.68, 0.68, i % 2 ? '#7a3b22' : '#99512f'); }
  // the skull: a high brow, hollow cheeks
  shape(c, () => {
    c.moveTo(-6.4, -3.4); c.bezierCurveTo(-6.6, -9.8, 0, -10.8, 4.2, -9.4); c.bezierCurveTo(6.8, -8.4, 7.4, -5.6, 7.1, -3.4);
    c.quadraticCurveTo(6.9, -1.9, 7.3, 0.4); c.bezierCurveTo(7.4, 3.4, 6.6, 6.6, 4, 8.6); c.bezierCurveTo(1, 9.8, -3.2, 7.4, -4.6, 3.6); c.closePath();
  }, SKIN, 0.75, () => {
    c.fillStyle = SKIN_D; c.beginPath(); c.moveTo(-8, -7); c.bezierCurveTo(-3.6, -3, -3.4, 2, -0.6, 4.2); c.bezierCurveTo(1, 5.4, 4, 5.4, 8, 3.8); c.lineTo(8, 12); c.lineTo(-9, 12); c.closePath(); c.fill();
    blob(c, 2, -7.9, 3.6, 1.35, SKIN_L, 0.05); blob(c, 4.7, 1.5, 1.7, 0.9, SKIN_L, 0.35);
  });
  // hair drawn back from the brow
  shape(c, () => { c.moveTo(-6.9, 0.6); c.bezierCurveTo(-8.8, -5.6, -5.4, -11.6, 0.4, -10.9); c.quadraticCurveTo(3, -10.6, 4.6, -9.4); c.quadraticCurveTo(0.4, -9.8, -2.2, -6.6); c.quadraticCurveTo(-3.8, -4.4, -3.9, -0.8); c.quadraticCurveTo(-4.6, 1.4, -6.9, 0.6); c.closePath(); }, HAIR, 0.6, () => {
    for (let i = 0; i < 4; i++) line(c, i % 2 ? HAIR_L : HAIR_D, 0.45, () => { c.moveTo(-6.8 + i * 1.1, 0); c.quadraticCurveTo(-7 + i * 1.7, -6.4, 0.6 + i, -10.6 + i * 0.2); });
  });
  // the ear, and a seed in it
  shape(c, () => { c.moveTo(-3.6, -1.6); c.bezierCurveTo(-6.4, -3.2, -6.6, 1, -4.6, 3.2); c.quadraticCurveTo(-3.2, 4.2, -3, 2); c.closePath(); }, SKIN, 0.6, () => line(c, SKIN_D, 0.6, () => { c.moveTo(-3.8, -0.6); c.quadraticCurveTo(-5.4, 0.2, -4, 2); }));
  blob(c, -4, 4.4, 1.15, 1.15, INK); blob(c, -4, 4.4, 0.8, 0.8, '#99512f');
  // ash and the mark
  for (let i = 0; i < 3; i++) line(c, 'rgba(240,232,216,0.9)', 0.62, () => { c.moveTo(-0.8, -7.4 + i * 1.15); c.quadraticCurveTo(2.8, -8 + i * 1.15, 6.4, -7.1 + i * 1.1); });
  blob(c, 4.1, -5.9, 0.7, 1, '#b8291c');
  // the eyes: wide, pale, very still
  for (const [x, y, r] of [[0.7, -1.4, 2.05], [5.45, -1.5, 1.3]] as const) {
    const blink = (t % 5.6) < 0.12, wide = m === 'shocked' ? 1.18 : 1;
    if (shut || blink) { line(c, INK, 0.75, () => { c.moveTo(x - r, y + (m === 'laughing' ? 0.7 : 0)); c.quadraticCurveTo(x, y + (m === 'laughing' ? -1.1 : 1.3), x + r, y + (m === 'laughing' ? 0.6 : -0.1)); }); continue; }
    shape(c, () => { c.moveTo(x - r, y + 0.25); c.quadraticCurveTo(x - 0.2, y - 1.95 * wide, x + r, y - 0.1); c.quadraticCurveTo(x, y + 1.7 * wide, x - r, y + 0.25); c.closePath(); }, '#f6eedd', 0.4, () => {
      blob(c, x + 0.45, y - 0.12, 1.02, 1.12, '#5a3a1c'); blob(c, x + 0.45, y - 0.12, 0.55, 0.62, '#150c08'); blob(c, x + 0.8, y - 0.55, 0.3, 0.3, '#fff');
      if (m === 'smug') { c.fillStyle = SKIN; c.fillRect(x - r - 1, y - 3, r * 2 + 2, 2.35); }
    });
    line(c, INK, 0.75, () => { const up = m === 'smug' ? 0.65 : 1.95 * wide; c.moveTo(x - r, y + 0.25); c.quadraticCurveTo(x - 0.2, y - up, x + r, y - 0.1); });
    line(c, SKIN_D, 0.4, () => { c.moveTo(x - r * 0.7, y + 1.9); c.quadraticCurveTo(x + 0.2, y + 2.5, x + r * 0.8, y + 1.7); });
  }
  line(c, SKIN_D, 0.4, () => { c.moveTo(-1.2, -1.6); c.lineTo(-2.4, -2.2); c.moveTo(-1.2, -1); c.lineTo(-2.5, -0.7); }); // he has laughed a good deal
  // brows
  const lift = m === 'shocked' ? -1.1 : m === 'laughing' ? -0.6 : m === 'crying' ? -0.2 : 0, inn = m === 'crying' ? -0.8 : 0;
  for (const [x, w, k] of [[0.6, 2.3, 1], [5.5, 1.5, -1]] as const) { const y = -4.35 + lift; line(c, INK, 1.1, () => { c.moveTo(x - w, y + (k > 0 ? 1.1 : 0.1) - (k < 0 ? inn : 0)); c.quadraticCurveTo(x, y - 1, x + w, y + (k > 0 ? 0.1 : 0.9) + (k > 0 ? inn : 0)); }); line(c, HAIR_L, 0.6, () => { c.moveTo(x - w * 0.9, y + (k > 0 ? 0.95 : 0) - (k < 0 ? inn : 0)); c.quadraticCurveTo(x, y - 1.05, x + w * 0.9, y + (k > 0 ? 0 : 0.75) + (k > 0 ? inn : 0)); }); }
  // the mouth, inside the beard
  const o = m === 'laughing' ? Math.max(0.5, s.mouth) : m === 'shocked' ? Math.max(0.2, s.mouth) : s.mouth;
  // the beard: long, thin, grey down the middle, with a bend of its own
  const bw = Math.sin(t * 0.9) * 0.5 + o * 0.5;
  shape(c, () => {
    c.moveTo(-4, 2.6); c.bezierCurveTo(-2.6, 4.4, 0, 3.6, 2.2, 3.5); c.quadraticCurveTo(5, 3, 7.3, 3.6);
    c.bezierCurveTo(8.2, 6.4, 7.8, 9.6, 6.8 + bw * 0.3, 12.4); c.quadraticCurveTo(6.6 + bw, 15.6, 8.4 + bw, 18.6); c.bezierCurveTo(5 + bw, 17.8, 2.4 + bw * 0.6, 14.6, 1, 11.4); c.bezierCurveTo(-1.4, 9.6, -3.8, 6.6, -4, 2.6); c.closePath();
  }, HAIR, 0.65, () => {
    c.fillStyle = HAIR_D; c.beginPath(); c.moveTo(-5, 3); c.quadraticCurveTo(-1, 8, 3.4, 12.6); c.quadraticCurveTo(5, 16, 8, 19); c.lineTo(-2, 19); c.closePath(); c.fill();
    for (const [x, g] of [[3.4, GREY], [4.7, GREY], [5.9, HAIR_L], [1.6, HAIR_L]] as const) line(c, g, 0.6, () => { c.moveTo(x, 6.4); c.quadraticCurveTo(x + 1, 10.6, x * 0.6 + 4 + bw, 16.6); });
  });
  if (o > 0.08) shape(c, () => c.ellipse(4.7, 5.5 + o * 0.5, 1.75, 0.3 + 1.35 * o, 0, 0, TAU), '#4a130f', 0.45, () => { blob(c, 4.7, 6.8 + o * 0.6, 1.2, 0.7, '#b9544a'); if (m === 'laughing') { c.fillStyle = '#f1e6d0'; c.fillRect(2.6, 4.2, 4.4, 1); } });
  else line(c, '#5a231a', 0.75, () => { c.moveTo(3, 5.5); c.quadraticCurveTo(4.8, m === 'crying' ? 5.2 : 6.5, 6.7, 5.1); });
  strip(c, [[4.9, 3.5, 0.55], [2.7, 3.9, 0.85], [0.6, 5.6, 0.6], [-0.2, 7.2, 0.15]], HAIR, HAIR_D, 0.45, HAIR_L); strip(c, [[5.1, 3.5, 0.5], [6.8, 3.9, 0.7], [7.9, 5.4, 0.5], [8.1, 6.8, 0.12]], HAIR, HAIR_D, 0.45, HAIR_L);
  // a straight nose, the only straight thing about him
  shape(c, () => { c.moveTo(2.9, -2.6); c.quadraticCurveTo(3.2, 0.2, 2.1, 1.8); c.quadraticCurveTo(2.7, 3.3, 4.2, 2.9); c.quadraticCurveTo(6.1, 3.1, 5.9, 1.6); c.quadraticCurveTo(4.9, -0.3, 4.3, -2.8); }, SKIN, 0, () => { blob(c, 3.5, 2.8, 2.1, 0.75, SKIN_D); blob(c, 4.6, 0.8, 0.5, 1.6, SKIN_L, -0.25); });
  line(c, INK, 0.5, () => { c.moveTo(2.4, 1.4); c.quadraticCurveTo(2, 2.9, 3.7, 3); c.quadraticCurveTo(5.8, 3.3, 6, 1.8); c.quadraticCurveTo(5.4, 0.3, 4.75, -1); });
}

/** The stick: a branch that grew the way it liked. Its foot at (0, 0). */
function stick(c: C) {
  strip(c, [[0, 0, 0.8], [1.5, -9, 1], [-0.9, -18, 1.05], [1.1, -27, 1.15], [-0.6, -34.5, 1.25], [0.7, -40, 1.6], [3.2, -41.6, 1.3], [4.6, -39.8, 0.5]], WOOD, WOOD_D, 0.65, WOOD_L);
  for (const [x, y] of [[0.8, -12], [0, -21.5], [0.4, -30.6]]) { blob(c, x, y, 0.75, 1.05, WOOD_D, 0.3); blob(c, x - 0.1, y - 0.1, 0.3, 0.45, INK, 0.3); }
  for (let i = 0; i < 4; i++) line(c, i % 2 ? '#a8341f' : '#c9502e', 0.9, () => { c.moveTo(-1.3, -36.6 + i * 0.95); c.lineTo(1.5, -37.2 + i * 0.95); });
}

/** A thin hand, bent at the wrist, closed over something; (0, 0) is the wrist, the knuckles toward +x. */
function grip(c: C, x: number, y: number, a: number, col: string, dark: string) {
  c.save(); c.translate(x, y); c.rotate(a);
  shape(c, () => { c.moveTo(-0.9, -1.3); c.quadraticCurveTo(1.4, -2.3, 3.6, -1.7); c.quadraticCurveTo(5.1, -1, 4.8, 0.8); c.quadraticCurveTo(4.5, 2.5, 2.7, 2.5); c.quadraticCurveTo(0.6, 2.3, -0.8, 1.3); }, col, 0.55, () => { c.fillStyle = dark; c.fillRect(-2, 1.1, 9, 3); });
  for (let i = 0; i < 3; i++) line(c, dark, 0.4, () => { c.moveTo(2 + i * 0.95, -1.4 + i * 0.35); c.lineTo(2.1 + i * 0.85, 1.9 - i * 0.2); });
  c.restore();
}
/** The teaching hand: thumb and first finger meet, the others stand open. (0, 0) is the wrist, the fingers up. */
function teach(c: C, x: number, y: number, a: number) {
  c.save(); c.translate(x, y); c.rotate(a);
  for (const [fx, tx, ty] of [[1.2, 3.1, -7.6], [0.3, 1.3, -8.4], [-0.7, -0.7, -7.9]]) strip(c, [[fx, -3, 0.62], [(fx + tx) / 2 + 0.3, -5.4, 0.55], [tx, ty, 0.38]], SKIN, SKIN_D, 0.45);
  shape(c, () => { c.moveTo(-1.1, 0.6); c.quadraticCurveTo(-2, -2.2, -1.3, -3.8); c.lineTo(1.7, -3.8); c.quadraticCurveTo(2, -1.4, 1.1, 0.6); }, SKIN, 0.5, () => { c.fillStyle = SKIN_D; c.fillRect(-3, -1.2, 6, 3); });
  strip(c, [[-1, -3.4, 0.6], [-2.9, -4.7, 0.5], [-3.7, -3.2, 0.36]], SKIN, SKIN_D, 0.45); strip(c, [[-1, -1.2, 0.62], [-2.6, -1.8, 0.5], [-3.6, -3, 0.36]], SKIN, SKIN_D, 0.45);
  c.restore();
}

/** The chest: pushed forward and to one side, the back humped behind it. The seat at (0, 0), the neck at about (9, -17). */
function trunk(c: C, br: number) {
  const b = br * 0.35;
  shape(c, () => {
    c.moveTo(-4.2, 0.6); c.bezierCurveTo(-6.4, -4, -6.6 - b * 0.4, -9, -5.4, -13); c.bezierCurveTo(-4, -18.4, 1.6, -20.2, 6, -18.8); c.bezierCurveTo(9.4, -18.4, 11.4, -16, 10.6 + b, -12.4);
    c.bezierCurveTo(9.8 + b, -9, 5.6, -7.6, 5, -4.4); c.quadraticCurveTo(4.8, -1.6, 5, 0.6); c.closePath();
  }, SKIN, 0.75, () => {
    c.fillStyle = SKIN_D; c.beginPath(); c.moveTo(-8, -15); c.bezierCurveTo(-3.6, -11, -2.6, -5, 0.6, -3); c.bezierCurveTo(3, -4, 5, -8, 11.6, -10); c.lineTo(12, 3); c.lineTo(-9, 3); c.closePath(); c.fill();
    blob(c, 0.4, -17.4, 4.6, 1.5, SKIN_L, -0.22); blob(c, 7.6, -14.6, 2.2, 1.5, SKIN_L, 0.4);
    for (let i = 0; i < 4; i++) line(c, i ? 'rgba(74,38,22,0.6)' : SKIN_D, 0.55, () => { c.moveTo(0.4 - i * 0.3, -11.4 + i * 1.9); c.quadraticCurveTo(4.2, -8.8 + i * 1.5, 9.6 - i * 1.3, -11.8 + i * 1.9); });
    line(c, SKIN_D, 0.6, () => { c.moveTo(2.6, -16.6); c.quadraticCurveTo(6, -15, 9.6, -16.4); });
  });
}
function beads(c: C) {
  line(c, '#f1e8d2', 0.7, () => { c.moveTo(-1, -18.6); c.bezierCurveTo(1.4, -12, 3.2, -6, 3.6, -1); }); // the thread
  for (let i = 0; i <= 10; i++) { const u = i / 10, x = 0.6 + 9 * u, y = -18.6 + Math.sin(u * Math.PI) * 8.6 + u; blob(c, x, y, 0.92, 0.92, INK); blob(c, x, y, 0.64, 0.64, i === 5 ? '#c9963f' : i % 2 ? '#7a3b22' : '#99512f'); }
}
/** A strip of ochre cloth over the hump and down. */
function shawl(c: C, sway: number) {
  shape(c, () => { c.moveTo(3.4, -19.6); c.bezierCurveTo(-1, -22, -6.6, -18.6, -7.4, -12); c.bezierCurveTo(-8.4, -5, -9.4 + sway * 0.5, 0, -10.6 + sway, 5.6); c.lineTo(-5 + sway, 6.8); c.bezierCurveTo(-4.6, 0, -3.8, -5, -2.8, -10); c.quadraticCurveTo(-1.6, -15, 4, -16.6); c.closePath(); }, CLOTH, 0.7, () => {
    c.fillStyle = CLOTH_D; c.beginPath(); c.moveTo(-3.6, -13); c.quadraticCurveTo(-6, -3, -6.6 + sway, 8); c.lineTo(0, 8); c.lineTo(4, -17); c.closePath(); c.fill();
    line(c, CLOTH_L, 0.8, () => { c.moveTo(1.6, -19.2); c.quadraticCurveTo(-5.4, -18.6, -6.6, -11); c.quadraticCurveTo(-7.6, -4, -9.6 + sway, 4); });
    line(c, CLOTH_D, 0.55, () => { c.moveTo(-1, -17.8); c.quadraticCurveTo(-5, -13, -6.6, -4); c.moveTo(-6.2, -4); c.lineTo(-8 + sway, 5); });
    line(c, '#8f2413', 0.9, () => { c.moveTo(-10.6 + sway, 4); c.lineTo(-4.6 + sway, 5.2); });
  });
}

export const ASHTAVAKRA_LOOK: NpcLook = {
  top: 76,
  draw(c, s) {
    const t = s.t, m = s.mood, br = Math.sin(t * (m === 'sleepy' ? 1.1 : 1.5)), lean = Math.sin(t * 0.55) * 0.35;
    // one hand comes off the stick to teach, while he is speaking and has been for a moment
    const up = m === 'calm' && s.mouth > 0.12, k = TEACH.of(s, up), shake = m === 'laughing' ? Math.sin(t * 19) * 0.35 : 0;
    c.save(); c.scale(1.06, 1.06);
    const hip: [number, number] = [-6.4 + lean * 0.5, -20.6], tip: [number, number] = [20, 0];
    // the far leg: the knee has given way forward, the heel does not reach the ground
    strip(c, [[hip[0] + 2, hip[1], 2.6], [4.8, -14.6, 2.2], [7.2, -11.2, 1.95], [5.4, -7, 1.35], [2.4, -4, 0.95]], FAR, FAR_D, 0.6);
    line(c, FAR_D, 0.5, () => { c.moveTo(6.2, -12.4); c.quadraticCurveTo(8, -11.4, 6.6, -9.8); });
    foot(c, 2.2, -2.6, 0.42, 1, FAR, FAR_D);
    // the far arm holds the stick low down
    const chest: [number, number] = [hip[0] + 0.6 + lean, hip[1] + 0.4 + br * 0.12];
    const hold: [number, number] = [tip[0] - 0.4 + lean * 0.4, -27.5];
    strip(c, [[chest[0] + 11, chest[1] - 11.4, 1.6], [chest[0] + 14.4, chest[1] - 5, 1.4], [chest[0] + 16.6, chest[1] - 0.6, 1.4], [chest[0] + 19, chest[1] - 2.2, 1.2], [hold[0] - 2.2, hold[1] + 1.8, 0.95]], FAR, FAR_D, 0.6);
    // the near leg: bowed out behind him, then in, and the foot turned the wrong way
    strip(c, [[hip[0] - 0.6, hip[1], 2.8], [-11, -14.6, 2.4], [-12.6, -10.8, 2.05], [-9, -6.8, 1.45], [-6.4, -2.4, 0.95]], SKIN, SKIN_D, 0.65, SKIN_L);
    line(c, SKIN_D, 0.55, () => { c.moveTo(-13.6, -11.8); c.quadraticCurveTo(-12, -9.9, -10.4, -11); });
    foot(c, -6.4, -0.2, 0.03, -1, SKIN, SKIN_D);
    // the chest and what it wears
    c.save(); c.translate(chest[0] + shake * 0.4, chest[1] - 1.8); c.rotate(0.3 + lean * 0.012); trunk(c, br); beads(c); c.restore();
    // the cloth round his hips, to the knee, longer on one side
    const f = Math.sin(t * 1.2) * 0.5;
    shape(c, () => {
      c.moveTo(hip[0] - 5, hip[1] - 2.6); c.quadraticCurveTo(hip[0] + 0.6, hip[1] - 1.2, hip[0] + 5.8, hip[1] - 3); c.bezierCurveTo(4, -18.6, 7.4, -17, 8 + f * 0.4, -12.4); c.quadraticCurveTo(3, -10, -1.4, -10.8);
      c.quadraticCurveTo(-3.4 + f * 0.5, -8.8, -5.6 + f, -7.2); c.quadraticCurveTo(-8.2, -10.2, -14.2, -12); c.bezierCurveTo(-14.6, -16.4, -13.2, -20.2, hip[0] - 5, hip[1] - 2.6); c.closePath();
    }, CLOTH, 0.75, () => {
      c.fillStyle = CLOTH_D; c.beginPath(); c.moveTo(-14, -13); c.quadraticCurveTo(-6, -15, -3.6, -21); c.quadraticCurveTo(0, -14.4, 7, -15); c.lineTo(8, -5); c.lineTo(-14, -5); c.closePath(); c.fill();
      line(c, CLOTH_L, 0.7, () => { c.moveTo(-10, -22); c.quadraticCurveTo(-11.8, -18, -11.2, -13); c.moveTo(-1.4, -21.6); c.quadraticCurveTo(2.6, -18, 3.8, -13.4); });
      for (const [x0, x1] of [[-7.4, -9], [-5.6, -5.8], [-4, -2.4], [-2.6, 1.4]]) line(c, '#8a4a14', 0.5, () => { c.moveTo(x0, -23); c.quadraticCurveTo((x0 + x1) / 2 - 0.6, -16, x1, -9.4); });
      line(c, '#8f2413', 0.9, () => { c.moveTo(-14.6, -13); c.quadraticCurveTo(-8.2, -11, -5.6 + f, -8.2); c.quadraticCurveTo(-3.4, -9.8, -1.4, -11.8); c.quadraticCurveTo(3, -11, 8.2, -13.4); });
    });
    // over it, the strip of cloth on his back
    c.save(); c.translate(chest[0] + shake * 0.4, chest[1] - 1.8); c.rotate(0.3 + lean * 0.012); shawl(c, Math.sin(t * 0.9) * 0.7); c.restore();
    line(c, '#8f2413', 1.5, () => { c.moveTo(hip[0] - 4.8, hip[1] - 2.2); c.quadraticCurveTo(hip[0] + 0.6, hip[1] - 0.8, hip[0] + 5.6, hip[1] - 2.7); });
    // the stick, and the far hand round it
    c.save(); c.translate(tip[0], tip[1]); c.rotate(-0.025 + lean * 0.01); stick(c); c.restore();
    grip(c, hold[0] - 2.3, hold[1] + 1.4, -0.5, FAR, FAR_D);
    // the neck goes forward and down, and the head comes up again from it, tipped to one side
    const nod = m === 'sleepy' ? 0.2 + br * 0.02 : m === 'laughing' ? -0.18 + shake * 0.1 : m === 'crying' ? 0.12 : s.mouth * 0.04;
    const base: [number, number] = [chest[0] + 10.4, chest[1] - 16.8], head: [number, number] = [chest[0] + 17.4 + shake, chest[1] - 22.6 + br * 0.15 + (m === 'sleepy' ? 1.2 : 0)];
    strip(c, [[base[0] - 2.4, base[1] + 0.6, 2.9], [base[0] + 3, base[1] + 0.9, 2.2], [head[0] - 1.8, head[1] + 3, 2.2]], SKIN, SKIN_D, 0.65, SKIN_L, true);
    line(c, SKIN_D, 0.55, () => { c.moveTo(base[0] + 0.6, base[1] + 2); c.quadraticCurveTo(base[0] + 3.4, base[1] + 1.6, head[0] - 1, head[1] + 5); });
    c.save(); c.translate(...head); c.rotate(0.17 + nod); c.scale(0.86, 0.86); sageHead(c, s); c.restore();
    // the near arm: the elbow stands out sharply, the wrist bends back. On top of the stick, or raised to teach
    const sh: [number, number] = [chest[0] + 5, chest[1] - 14.6], g = k * k * (3 - 2 * k), mix = (a: number, b: number) => a + (b - a) * g;
    const wr: [number, number] = [mix(tip[0] - 4.6, 17.4) + lean * 0.4, mix(-32.6, -25.6 + Math.sin(t * 2.1) * 0.7)], el: [number, number] = [mix(chest[0] + 4.4, chest[0] + 8), mix(chest[1] - 4.6, chest[1] - 1.6)];
    strip(c, [[sh[0] + 0.6, sh[1] - 2.7, 0.35], [sh[0] + 0.1, sh[1] - 1.4, 1.75], [sh[0] - 0.4, sh[1] + 0.6, 2.05], [(sh[0] + el[0]) / 2 - 1.1, (sh[1] + el[1]) / 2, 1.7], [el[0], el[1], 1.45], [(el[0] + wr[0]) / 2 + 0.6, (el[1] + wr[1]) / 2 + 1.3, 1.4], [wr[0], wr[1], 0.9]], SKIN, SKIN_D, 0.65, SKIN_L);
    line(c, '#7a3b22', 1.3, () => { c.moveTo(sh[0] - 2.7, sh[1] + 2.6); c.lineTo(sh[0] + 1.3, sh[1] + 3.2); });
    if (g < 0.5) grip(c, wr[0] - 0.2, wr[1], 0.12, SKIN, SKIN_D); else teach(c, wr[0] + 0.1, wr[1] + 0.3, 0.2 + Math.sin(t * 2.1) * 0.05);
    c.restore();
  },
  portrait(c, s) {
    const br = Math.sin(s.t * 1.5), m = s.mood;
    c.save();
    c.translate(-1, 6.5); c.scale(1.22, 1.22);
    c.save(); c.translate(-9.4, 23 + br * 0.2); c.rotate(0.1); trunk(c, br); beads(c); shawl(c, 0); c.restore();
    strip(c, [[-4, 5.4, 3.2], [0.4, 4.4, 2.7], [0.6, 0, 2.6]], SKIN, SKIN_D, 0.6, SKIN_L, true);
    c.save(); c.translate(1.4 + (m === 'laughing' ? Math.sin(s.t * 19) * 0.3 : 0), -3.6 + br * 0.15); c.rotate(0.14 + (m === 'sleepy' ? 0.12 : m === 'laughing' ? -0.16 : 0)); sageHead(c, s); c.restore();
    c.restore();
  },
};

/** How far the teaching hand is up, 0 to 1, kept for each person drawn. It rises soon and is slow to come down. */
const TEACH = {
  k: new WeakMap<NpcState, { v: number; t: number; hold: number }>(),
  of(s: NpcState, up: boolean) {
    const q = this.k.get(s) ?? { v: 0, t: s.t, hold: 0 }, dt = Math.max(0, Math.min(0.1, s.t - q.t));
    q.t = s.t; q.hold = up ? 1.1 : q.hold - dt;
    q.v = Math.max(0, Math.min(1, q.v + (q.hold > 0 ? dt / 0.4 : -dt / 0.6)));
    this.k.set(s, q);
    return q.v;
  },
};
