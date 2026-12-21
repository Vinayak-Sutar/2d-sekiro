import { TAU, clamp, easeOutCubic, rand } from '../core/math';
import { sfx } from '../core/audio';
import type { SfxName } from '../core/audio';
import { input } from '../core/input';
import { CustomFx, Ring } from './fx';
import type { World } from '../world';

/**
 * Fire, drawn the way it is drawn by hand: flat shapes laid inside one another, from a dark red edge to a
 * near-white heart, each with its own restless outline.
 */
type C = CanvasRenderingContext2D;
export const FIRE = ['#b3260f', '#ee5a18', '#ff9a28', '#ffd257', '#fff6c8'];
/** how a blast looks: its five colours, its glow, and how loud it is */
export type BlastLook = { pal: string[]; rgb: string; ember: string; spark: string; ring: string; flash: string | null; trauma: number; sound: SfxName; smoke: boolean };
const FIRE_LOOK: BlastLook = { pal: FIRE, rgb: '255,150,60', ember: '#ffb04a', spark: '#ffe3a0', ring: '#ffe9b0', flash: '#ffb35c', trauma: 0.55, sound: 'fireBoom', smoke: true };

/** A closed soft outline through points. */
function soft(c: C, pts: [number, number][]) {
  const n = pts.length, m = (i: number): [number, number] => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  c.beginPath();
  c.moveTo(...m(n - 1));
  for (let i = 0; i < n; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], ...m(i));
  c.closePath();
  c.fill();
}

export function glow(c: C, x: number, y: number, r: number, rgb: string, a: number) {
  if (a <= 0.003 || r <= 0.1) return;
  c.save();
  c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.4, `rgba(${rgb},${a * 0.4})`); g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  c.restore();
}

/** The great fireball: a rolling heart of light with its flames torn back behind it. */
export function drawFireball(c: C, x: number, y: number, r: number, dir: number, t: number, pal: string[] = FIRE, rgb = '255,140,50') {
  glow(c, x, y, r * 3.6, rgb, 0.55);
  c.save();
  c.translate(x, y); c.scale(dir, 1);
  const size = [1.16, 1, 0.82, 0.62, 0.4], N = 44;
  for (let L = 0; L < 5; L++) {
    const pts: [number, number][] = [], at = r * L * 0.055;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, back = Math.max(0, -Math.cos(a)), lick = Math.pow(0.5 + 0.5 * Math.sin(a * 8 + t * (15 + L * 4) + L * 1.9), 2);
      const q = r * size[L] * (1 + 0.045 * Math.sin(a * 5 - t * 19 + L) + 0.03 * Math.sin(a * 11 + t * 27) + Math.pow(back, 1.4) * (0.3 + 1.1 * lick) * (1 - L * 0.13));
      pts.push([at + Math.cos(a) * q, Math.sin(a) * q * (1 - 0.22 * back) - back * back * r * 0.16]);
    }
    c.fillStyle = pal[L];
    soft(c, pts);
  }
  c.lineCap = 'round'; // it turns as it goes
  for (let i = 0; i < 4; i++) {
    const a = t * 11 + (i / 4) * TAU, q = r * (0.46 + 0.2 * (i % 2));
    c.strokeStyle = i % 2 ? pal[1] : pal[2]; c.lineWidth = r * 0.085; c.globalAlpha = 0.75;
    c.beginPath(); c.arc(r * 0.12, 0, q, a, a + 1.15); c.stroke();
  }
  c.restore();
}

/** Flames standing on a line at (x, y), `w` wide and up to `h` tall. `k` = 1 burning well, 0 out. */
export function drawFlames(c: C, x: number, y: number, w: number, h: number, t: number, seed: number, k = 1) {
  if (k <= 0.02) return;
  const n = Math.max(3, Math.round(w / 5));
  for (let L = 0; L < 4; L++) {
    c.fillStyle = FIRE[L];
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : (i / (n - 1)) * 2 - 1, f = 0.6 + 0.4 * Math.sin(t * (9 + (i % 3) * 2.3) + i * 2.4 + seed);
      const hh = h * k * f * (1 - 0.45 * u * u) * (1 - L * 0.24), b = (w / n) * 0.95 * (1 - L * 0.2) * (0.5 + 0.5 * k), bx = x + (u * w) / 2, tip = bx + Math.sin(t * 7 + i * 1.7 + seed) * b * 0.8;
      c.moveTo(bx - b, y);
      c.bezierCurveTo(bx - b * 1.05, y - hh * 0.42, tip - b * 0.25, y - hh * 0.55, tip, y - hh);
      c.bezierCurveTo(tip + b * 0.1, y - hh * 0.5, bx + b * 1.1, y - hh * 0.4, bx + b, y);
      c.quadraticCurveTo(bx, y + b * 0.5, bx - b, y);
    }
    c.fill();
  }
}

/** Fire breathed out from (x, y): thin at the lips, wide and ragged where it ends. */
export function drawBreath(c: C, x: number, y: number, dir: number, len: number, t: number, k = 1) {
  if (len < 2 || k <= 0.02) return;
  glow(c, x + (dir * len) / 2, y, len * 0.8, '255,140,50', 0.4 * k);
  c.save();
  c.translate(x, y); c.scale(dir, 1);
  const N = 12;
  for (let L = 0; L < 5; L++) {
    const l = len * (1 - L * 0.12), top: [number, number][] = [], low: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, w = (0.7 + 10 * Math.pow(u, 0.75) * (1 - 0.35 * u * u)) * (1 - L * 0.19) * k, j = u * 2.6;
      top.push([u * l, -w + j * Math.sin(u * 15 - t * 34 + L)]); low.push([u * l, w + j * Math.sin(u * 13 - t * 31 + L * 2 + 2)]);
    }
    top.push([l + 7 + 4 * Math.sin(t * 30 + L), -3 + 3 * Math.sin(t * 23)]);
    c.fillStyle = FIRE[L];
    soft(c, [...top, ...low.reverse()]);
  }
  c.restore();
}

/** It bursts: lobes of flame thrown out, a ring of air, smoke going up, and the ground left burning. */
export function explode(w: World, x: number, y: number, ground: number | null, r = 46, look: BlastLook = FIRE_LOOK) {
  const lobes = Array.from({ length: 15 }, (_, i) => ({ a: (i / 15) * TAU + rand(-0.2, 0.2), d: rand(0.35, 1), s: rand(0.3, 0.56), wait: rand(0, 0.14), seed: rand(0, 9) }));
  const FIRE = look.pal;
  sfx.play(look.sound);
  w.camera.addTrauma(look.trauma);
  w.camera.kick(0.04 * look.trauma / 0.55);
  if (look.flash) w.screenFlash(look.flash, 0.3);
  input.rumble(260, 0.7 * look.trauma / 0.55, look.trauma / 0.55);
  w.particles.embers(x, y, Math.round(34 * r / 46), look.ember, 190);
  w.particles.sparks(x, y, 18, look.spark, 0, TAU, 420);
  if (look.smoke) w.fx.push(new CustomFx(1.3, (c, k) => { // smoke, behind the fire
    c.fillStyle = '#3a322c';
    for (const l of lobes) {
      const e = easeOutCubic(k), q = r * l.s * (0.5 + 0.7 * e);
      c.globalAlpha = 0.34 * Math.min(1, k * 5) * (1 - k);
      c.beginPath(); c.arc(x + Math.cos(l.a) * r * l.d * e * 0.9, y + Math.sin(l.a) * r * l.d * e * 0.6 - 34 * k * (0.6 + l.d), q, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
  }, false));
  w.fx.push(new CustomFx(0.6, (c, k) => {
    glow(c, x, y, r * (1.6 + k), look.rgb, 0.75 * (1 - k));
    const set = k < 0.14 ? [2, 3, 4] : k < 0.5 ? [0, 2, 3] : [0, 1, 2];
    set.forEach((col, L) => {
      c.fillStyle = FIRE[col];
      for (const l of lobes) {
        const q = clamp((k - l.wait) / (1 - l.wait), 0, 1), g = q < 0.22 ? easeOutCubic(q / 0.22) : 1 - Math.pow((q - 0.22) / 0.78, 1.3);
        const s = r * l.s * g * (1 - L * 0.3);
        if (s < 2.6) continue;
        const e = easeOutCubic(q), cx = x + Math.cos(l.a) * r * l.d * e, cy = y + Math.sin(l.a) * r * l.d * e * 0.85 - 20 * q * q;
        const pts: [number, number][] = [];
        for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, o = Math.max(0, Math.cos(a - l.a)), z = s * (1 + (i % 2 ? 0.2 : -0.1) + 0.5 * o * (i % 2) + 0.06 * Math.sin(a * 3 + k * 30 + l.seed)); pts.push([cx + Math.cos(a) * z, cy + Math.sin(a) * z]); }
        soft(c, pts);
      }
    });
    if (k < 0.16) { c.fillStyle = '#fffdf0'; c.beginPath(); c.arc(x, y, r * 0.8 * (1 - k / 0.16), 0, TAU); c.fill(); }
  }));
  w.fx.push(new Ring(x, y, r * 0.3, r * 1.9, 0.34, look.ring, 4));
  if (ground === null) return;
  const seed = rand(0, 9);
  w.fx.push(new CustomFx(3.4, (c, k) => { // scorched earth
    c.globalAlpha = 0.5 * (1 - k); c.fillStyle = '#16100c';
    c.beginPath(); c.ellipse(x, ground + 2, r * 0.85, 5, 0, 0, TAU); c.fill();
    c.globalAlpha = 1;
  }, false));
  w.fx.push(new CustomFx(1.9, (c, k) => {
    const on = Math.min(1, k * 8) * (1 - k);
    glow(c, x, ground - 4, r * 1.1, '255,130,40', 0.35 * on);
    drawFlames(c, x, ground + 2, r * 1.3, 19, k * 1.9, seed, on);
  }));
  w.particles.dust(x, ground, 8);
}
