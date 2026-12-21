import { TAU, easeOutCubic } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { CustomFx, Ring } from './fx';
import type { World } from '../world';

/**
 * Lightning, drawn as lightning and not as fire: everything is angular and redrawn on twos (a new shape every other
 * frame, like a hand-drawn effect). A ball of it has a hard white heart, a jagged shell that never holds its shape,
 * threads of light running out from the heart to the shell, sparks leaping off it, and a forked tail it leaves
 * behind as it goes.
 */
type C = CanvasRenderingContext2D;
const DEEP = '#22307f', BLUE = '#3f63d8', PALE = '#9dbcff', HOT = '#e4eeff', WHITE = '#ffffff';

/** a repeatable random number for this stretch of frames: the drawing holds still for two frames, then jumps */
const rnd = (seed: number, i: number) => { const v = Math.sin(seed * 78.233 + i * 12.9898) * 43758.5453; return v - Math.floor(v); };

/** a jagged line from a to b: `n` kinks thrown sideways by up to `amp` */
function zig(seed: number, salt: number, ax: number, ay: number, bx: number, by: number, n: number, amp: number): [number, number][] {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, pts: [number, number][] = [[ax, ay]];
  for (let i = 1; i < n; i++) { const k = i / n, o = (rnd(seed, salt + i) - 0.5) * 2 * amp * Math.sin(Math.PI * k); pts.push([ax + dx * k + nx * o, ay + dy * k + ny * o]); }
  pts.push([bx, by]);
  return pts;
}
/** a bolt drawn as light is: a wide soft blue under a thin white core */
function bolt(c: C, pts: [number, number][], w: number, a = 1) {
  const path = () => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.stroke(); };
  c.globalAlpha = a * 0.35; c.strokeStyle = BLUE; c.lineWidth = w * 2.6; path();
  c.globalAlpha = a * 0.7; c.strokeStyle = PALE; c.lineWidth = w * 1.3; path();
  c.globalAlpha = a; c.strokeStyle = WHITE; c.lineWidth = w * 0.55; path();
  c.globalAlpha = 1;
}
function poly(c: C, pts: [number, number][], col: string) {
  c.fillStyle = col; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); c.fill();
}
function halo(c: C, x: number, y: number, r: number, a: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(150,185,255,${a})`); g.addColorStop(0.35, `rgba(90,130,240,${a * 0.35})`); g.addColorStop(1, 'rgba(60,90,220,0)');
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}

/**
 * A ball of lightning at (x, y), radius `r`, flying toward `dir`. `age` in frames.
 * `floor`, if given, is the ground under it: some of its sparks strike down to it.
 */
export function drawStormBall(c: C, x: number, y: number, r: number, dir: number, age: number, floor?: number) {
  const seed = Math.floor(age / 2);
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'miter';
  c.globalCompositeOperation = 'lighter';
  halo(c, x, y, r * 3.4, 0.5 + 0.2 * rnd(seed, 1));
  // the forked tail it leaves behind: three bolts trailing back, one with a fork
  for (let k = 0; k < 3; k++) {
    const len = r * (3.2 + 1.6 * rnd(seed, 10 + k)), off = (k - 1) * r * 0.55 + (rnd(seed, 20 + k) - 0.5) * r * 0.5;
    const tail = zig(seed, 30 + k * 9, x - dir * r * 0.4, y + off * 0.3, x - dir * len, y + off, 5, r * 0.45);
    bolt(c, tail, Math.max(0.45, r * (k === 1 ? 0.1 : 0.06)), k === 1 ? 0.95 : 0.55);
    if (k === 1) { const m = tail[2]; bolt(c, zig(seed, 70, m[0], m[1], m[0] - dir * r * 1.4, m[1] + (rnd(seed, 71) - 0.5) * r * 2.4, 3, r * 0.3), Math.max(0.35, r * 0.05), 0.55); }
  }
  // sparks leaping off the shell: short forked arcs, now and then all the way to the floor
  for (let k = 0; k < 3; k++) {
    const a = rnd(seed, 40 + k) * TAU, l = r * (1.5 + rnd(seed, 45 + k) * 1.1);
    const toFloor = floor !== undefined && k === 0 && rnd(seed, 49) < 0.7;
    const ex = toFloor ? x + (rnd(seed, 48) - 0.6) * dir * r * 2 : x + Math.cos(a) * l, ey = toFloor ? floor! : y + Math.sin(a) * l;
    bolt(c, zig(seed, 50 + k * 7, x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, ex, ey, toFloor ? 5 : 3, r * 0.35), Math.max(0.35, r * 0.055), 0.85);
  }
  c.globalCompositeOperation = 'source-over';
  // the shell: angular, a new outline every other frame, drawn in three hard layers
  const shell = (scale: number, salt: number, spikes: number): [number, number][] => {
    const pts: [number, number][] = [], spin = age * 0.09 * dir;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * TAU + spin, back = Math.max(0, -Math.cos(a) * dir);
      const q = r * scale * (i % 2 ? 0.84 + 0.08 * rnd(seed, salt + i) : 1 + 0.16 * rnd(seed, salt + i) + back * 0.35);
      pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]);
    }
    return pts;
  };
  poly(c, shell(1.08, 100, 11), DEEP);
  poly(c, shell(0.9, 200, 10), BLUE);
  poly(c, shell(0.68, 300, 9), PALE);
  poly(c, shell(0.48, 350, 8), HOT);
  // the threads of light inside it, out from the heart, each forking once
  c.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 5; k++) {
    const a = rnd(seed, 400 + k) * TAU, l = r * (0.75 + 0.25 * rnd(seed, 410 + k));
    const th = zig(seed, 420 + k * 5, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 3, r * 0.22);
    c.strokeStyle = HOT; c.lineWidth = Math.max(0.4, r * 0.07); c.beginPath(); c.moveTo(th[0][0], th[0][1]); for (const p of th) c.lineTo(p[0], p[1]); c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
  // the hard white heart: a small angular star, slightly forward of the middle
  const hx = x + dir * r * 0.12, heart: [number, number][] = [];
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + seed * 0.7, q = r * (i % 2 ? 0.2 : 0.38 + 0.08 * rnd(seed, 500 + i)); heart.push([hx + Math.cos(a) * q, y + Math.sin(a) * q]); }
  poly(c, heart, WHITE);
  c.restore();
}

/**
 * The ball breaks: a white flash, forked bolts thrown out in every direction that grow and then go out, a ring of
 * blown air and a shower of sparks. Small and sharp, not a fire's slow bloom.
 */
export function stormBurst(w: World, x: number, y: number, r = 24) {
  sfx.play('zap'); sfx.play('crackle', 0.7);
  w.camera.addTrauma(0.22);
  input.rumble(140, 0.4, 0.6);
  w.particles.sparks(x, y, 20, '#e6efff', 0, TAU, 380);
  w.particles.embers(x, y, 10, '#9dbcff', 160);
  const seed0 = Math.floor(Math.random() * 1000);
  const arms = Array.from({ length: 7 }, (_, i) => ({ a: (i / 7) * TAU + Math.random() * 0.5, l: r * (1.1 + Math.random() * 0.9) }));
  w.fx.push(new CustomFx(0.32, (c, k) => {
    const seed = seed0 + Math.floor(k * 10);
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'miter';
    halo(c, x, y, r * (1.8 + k), 0.8 * (1 - k));
    const grow = easeOutCubic(Math.min(1, k / 0.3)), fade = k < 0.4 ? 1 : 1 - (k - 0.4) / 0.6;
    arms.forEach((m, i) => {
      const ex = x + Math.cos(m.a) * m.l * grow, ey = y + Math.sin(m.a) * m.l * grow;
      const pts = zig(seed, i * 13, x, y, ex, ey, 5, m.l * 0.18);
      bolt(c, pts, 1.1 * fade + 0.2, fade);
      if (i % 2 === 0) { const q = pts[2]; bolt(c, zig(seed, i * 13 + 7, q[0], q[1], q[0] + Math.cos(m.a + 0.8) * m.l * 0.45 * grow, q[1] + Math.sin(m.a + 0.8) * m.l * 0.45 * grow, 3, m.l * 0.1), 0.6 * fade + 0.1, fade); }
    });
    c.globalCompositeOperation = 'source-over';
    if (k < 0.25) { // the flash at its heart
      const s = r * 0.7 * (1 - k / 0.25), pts: [number, number][] = [];
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, q = s * (i % 2 ? 0.45 : 1); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
      poly(c, pts, WHITE);
    }
    c.restore();
  }));
  w.fx.push(new Ring(x, y, r * 0.3, r * 1.6, 0.25, '#cfe0ff', 2.5));
}
