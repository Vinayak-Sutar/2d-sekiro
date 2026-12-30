import { TAU, easeOutCubic } from '../core/math';
import { sfx } from '../core/audio';
import type { SfxName } from '../core/audio';
import { BurstLines, CustomFx, TextPop } from '../render/fx';
import { CREAM, GOLD } from '../render/particles';
import { dust as paintedDust } from '../art/fx';
import { stormBurst } from '../render/lightning';
import type { Enemy } from '../enemies/enemy';
import type { MountStyle } from '../player/mount';
import type { World } from '../world';

type C = CanvasRenderingContext2D;
/** What comes off him when he is stamped on, and what is heard: the first sounds at once, the last a moment later (his voice). */
interface Stuff { /** what flies off: colour, how many */ bits: [string, number][]; /** the light of the blow */ glow: string; hit: [SfxName, number][]; cry?: [SfxName, number]; more?: (w: World, x: number, y: number) => void }

/** bronze goes on ringing: circles that leave the bell one after another */
const rings = (w: World, x: number, y: number) => w.fx.push(new CustomFx(1.1, (c, k) => {
  c.save(); c.strokeStyle = GOLD;
  for (let i = 0; i < 4; i++) { const q = k * 1.5 - i * 0.16; if (q <= 0 || q >= 1) continue; c.globalAlpha = 0.8 * (1 - q); c.lineWidth = 3 * (1 - q) + 0.4; c.beginPath(); c.ellipse(x, y + 14, 26 + 120 * easeOutCubic(q), 16 + 62 * easeOutCubic(q), 0, 0, TAU); c.stroke(); }
  c.restore();
}));
/** drops thrown up off a wet back */
const wet = (col: string) => (w: World, x: number, y: number) => { for (let i = 0; i < 22; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, s = 120 + Math.random() * 240; w.particles.spawn({ type: 'ink', x: x + (Math.random() - 0.5) * 30, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.4 + Math.random() * 0.4, size: 1.4 + Math.random() * 2.6, color: col, grav: 800, drag: 0.97 }); } };

const MAN: Stuff = { bits: [['#8a8f98', 6]], glow: '#ffe6b8', hit: [['plates', 0.8]], cry: ['oof', 1] };
const OF: Record<string, Stuff> = {
  // a belt of spring steel, and a red sash
  Chekavar: { bits: [['#c2352b', 6], ['#e9e2d0', 4]], glow: '#e4f1ff', hit: [['ribbon', 1]], cry: ['oof', 1.18], more: (w, x, y) => w.particles.sparks(x, y, 16, '#e4f1ff', -Math.PI / 2, 2.6, 420) },
  // plaited straw, a painted crown, and bells round his ankles
  Rakhandar: { bits: [['#f0cf6a', 14], ['#c2352b', 5], ['#fff3d8', 4]], glow: '#ffd98c', hit: [['straw', 1], ['anklets', 1]], cry: ['oof', 0.78] },
  Tandel: { bits: [['#7c5333', 10], ['#3a4656', 4]], glow: '#ffe6b8', hit: [['split', 0.7], ['chain', 1]], cry: ['oof', 0.7] },
  Senapati: { bits: [['#d9a441', 7], ['#8a8f98', 7]], glow: '#ffe6b8', hit: [['plates', 1.1]], cry: ['oof', 0.92] },
  Meghanada: { bits: [['#3c4a78', 6], ['#d9a441', 5]], glow: '#cfe0ff', hit: [['plates', 0.8]], cry: ['oof', 0.84], more: (w, x, y) => stormBurst(w, x, y, 22) },
  // a tiger's skin over iron
  'Maha Gadadhar': { bits: [['#e08a35', 8], ['#2a2420', 6]], glow: '#ffe6b8', hit: [['drum', 0.9], ['plates', 0.8]], cry: ['growl', 1.6] },
  Gajraj: { bits: [['#8d8a9c', 8], ['#d9a441', 6]], glow: '#ffe6b8', hit: [['drum', 1.2], ['slam', 0.6]], cry: ['trumpet', 0.9] },
  Karkata: { bits: [['#d9a441', 5], ['#4a55a8', 8]], glow: '#ffd98c', hit: [], cry: ['clack', 1.2], more: rings }, // (the bell rings by itself: see his `onMounted`)
  Kalinga: { bits: [['#1f8a7a', 12], ['#f0dca0', 4]], glow: '#9ff5e2', hit: [['scales', 1]], cry: ['hiss', 1.1], more: wet('#5fd87a') },
  Makara: { bits: [['#1f7f8a', 9], ['#e0644a', 8]], glow: '#bff4ff', hit: [['scales', 1], ['splash', 0.9]], more: wet('#c9f6ff') },
  Vrika: { bits: [['#26242c', 14], ['#5a5866', 6]], glow: '#dfe8ff', hit: [['claw', 1]], cry: ['yelp', 1] },
};

/** The blow of a jump counter, seen and heard. It has to read in the frozen frame: everything is at its fullest at once, and then goes. */
export function jumpCounter(w: World, e: Enemy, s: MountStyle, x: number, y: number, f: number) {
  const m = OF[e.name] ?? MAN, big = e.bulk >= 4, blade = s === 'cut' || s === 'plunge', R = big ? 1.35 : 1, floor = e.feetY;
  sfx.play('stomp', blade ? 0.8 : 1);
  if (blade) sfx.play('fleshHeavy', 0.9);
  for (const [n, k] of m.hit) sfx.play(n, k);
  if (m.cry) { const [n, k] = m.cry; w.actors.push(later(7, () => sfx.play(n, k))); }

  w.screenFlash(m.glow, 0.2);
  w.particles.glow(x, y, 66 * R, m.glow, 0.24);
  // light thrown flat along him, and up past the hero
  w.fx.push(new CustomFx(0.3, (c, k) => star(c, x, y, 58 * R, k, m.glow), false));
  w.fx.push(new BurstLines(x, y, 15, 24, 84 * R, 0.26, CREAM));
  w.fx.push(new CustomFx(0.4, (c, k) => lotus(c, x, y, 21 * R, k)));
  if (s === 'cut') w.fx.push(new CustomFx(0.32, (c, k) => slit(c, x, y, f, k)));
  // and it goes through him into the ground
  w.fx.push(new CustomFx(0.46, (c, k) => wave(c, e.cx, floor, (big ? 120 : 76), k), false));
  if (!paintedDust(w.fx, e.cx - e.w * 0.6, floor, 46 * R, -1) || !paintedDust(w.fx, e.cx + e.w * 0.6, floor, 46 * R, 1)) for (const d of [-1, 1]) w.particles.dust(e.cx + d * e.w * 0.6, floor, 8, d);
  for (const [col, n] of m.bits) w.particles.stones(x, y - 2, n, col);
  if (e.bleeds && blade) w.particles.blood(x + f * 6, y, s === 'cut' ? f : 0, -0.9, 26, 1.2);
  m.more?.(w, x, y);
  w.fx.push(new TextPop(x - f * 62, y - 34, 'Jump Counter', GOLD, 14, 0.9));
  w.camera.addTrauma(big || s === 'stamp' ? 0.6 : 0.5); w.camera.kick(0.055);
}

/** does something once, `n` steps from now */
const later = (n: number, act: () => void) => ({ update: () => { if (--n > 0) return true; act(); return false; }, draw: () => { /* nothing to see */ } });

/** a flash with long points to both sides and a short one up, ink round it */
function star(c: C, x: number, y: number, r: number, k: number, col: string) {
  const q = 1 - k; c.save(); c.globalAlpha *= Math.min(1, q * 1.6); c.translate(x, y);
  const pts = (s: number) => { c.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, l = i % 2 ? 0.3 : i % 8 === 0 ? 1 : i % 4 === 0 ? 0.62 : 0.5; c.lineTo(Math.cos(a) * r * l * s, Math.sin(a) * r * l * s * 0.72); } c.closePath(); };
  c.fillStyle = '#16120f'; pts(1.08 * (0.5 + 0.5 * q)); c.fill(); c.fillStyle = col; pts(0.5 + 0.5 * q); c.fill(); c.fillStyle = '#fffdf4'; pts((0.5 + 0.5 * q) * 0.6); c.fill();
  c.restore();
}
/** The sign of it: a lotus struck open under his feet, seen from the side, its petals driven outwards. Nothing else in the game looks like this. */
function lotus(c: C, x: number, y: number, r: number, k: number) {
  const o = 0.55 + 0.45 * easeOutCubic(Math.min(1, k * 2.4)), a = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55; c.save(); c.globalAlpha *= a; c.translate(x, y + 2);
  for (const back of [true, false]) for (let i = 0; i < 12; i++) {
    const t = (i / 12) * TAU + 0.26, sx = Math.cos(t), sy = Math.sin(t); if (sy < 0 !== back) continue;
    const L = r * o * 1.5, W = r * 0.24, ex = sx * L, ey = sy * L * 0.3 - (back ? 7 : 2) * (1 - k), nx = -sy * W, ny = sx * W * 0.34 + (Math.abs(sx) > 0.8 ? W * 0.3 : 0), mx = sx * L * 0.55, my = sy * L * 0.18 - 4 * (1 - k);
    c.fillStyle = back ? '#d0702f' : '#ffcf6a'; c.strokeStyle = '#2b1410'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(sx * r * 0.28, sy * r * 0.08); c.quadraticCurveTo(mx + nx, my - Math.abs(ny), ex, ey); c.quadraticCurveTo(mx - nx, my + Math.abs(ny), sx * r * 0.28, sy * r * 0.08); c.closePath(); c.fill(); c.stroke();
  }
  c.restore();
}
/** the cut left behind by a blade drawn along a back */
function slit(c: C, x: number, y: number, f: number, k: number) {
  const o = easeOutCubic(Math.min(1, 0.4 + k * 2.4)), q = 1 - k; c.save(); c.globalAlpha *= q; c.translate(x - f * 34, y + 3); c.scale(f, 1);
  for (const [w, col] of [[7, '#16120f'], [4.6, '#e2473a'], [1.8, '#fff6e2']] as const) { c.fillStyle = col; c.beginPath(); c.moveTo(0, 2); c.quadraticCurveTo(44 * o, -10 - w * q, 92 * o, -4); c.quadraticCurveTo(44 * o, -10 + w * q, 0, 2); c.fill(); }
  c.restore();
}
/** along the ground on both sides of him, a low wall of pushed air and the cracks it leaves */
function wave(c: C, x: number, y: number, r: number, k: number) {
  const o = 0.35 + 0.65 * easeOutCubic(k), q = 1 - k; c.save(); c.globalAlpha *= q; c.strokeStyle = CREAM; c.lineCap = 'round';
  for (const d of [-1, 1]) { c.lineWidth = 4.4 * q + 0.4; c.beginPath(); c.moveTo(x + d * r * o * 0.4, y - 1); c.quadraticCurveTo(x + d * r * o * 0.9, y - 1, x + d * r * o, y - 17 * q - 3); c.stroke(); c.lineWidth = 2 * q + 0.3; c.beginPath(); c.moveTo(x + d * r * o * 0.7, y - 1); c.quadraticCurveTo(x + d * r * o * 1.15, y - 1, x + d * r * o * 1.22, y - 9 * q - 2); c.stroke(); }
  c.strokeStyle = '#1c1210'; c.lineWidth = 1.6; for (let i = 0; i < 6; i++) { const d = i % 2 ? 1 : -1, a = r * (0.16 + 0.12 * i); c.beginPath(); c.moveTo(x + d * a * 0.4, y + 1); c.lineTo(x + d * a * 0.75, y + 3 + (i % 3)); c.lineTo(x + d * a, y + 2); c.stroke(); }
  c.restore();
}
