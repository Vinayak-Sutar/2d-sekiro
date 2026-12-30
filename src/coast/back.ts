import { Camera } from '../core/camera';
import { Rect, clamp, lerp } from '../core/math';
import { hash2 } from '../core/rng';
import { TILE } from '../physics/tilemap';
import { blend, dice, foliage, frond, Tones } from '../render/jungle';
import { drawFlames, glow } from '../render/fire';
import type { LevelDef } from '../level/level01';
import { CAVES, HALLS, SHIP } from '../level/coast';
import { drawPalm, drawRigging, drawShip } from './props';

type C = CanvasRenderingContext2D;
interface Strip { cv: HTMLCanvasElement; w: number; h: number; s: number }
const F = 34 * TILE;
const mix = (a: string, b: string, k: number) => blend(a, b, clamp(k, 0, 1));

/**
 * The coast's own light: a wide clean morning over a turquoise sea, that has turned to copper by the time he stands on
 * the sea wall. Sky and water are drawn live (they are only gradients and glints); the hills, the clouds, the fort and
 * the palms are painted once onto strips. Underground there is none of it: wet rock, and a light that comes from the water.
 */
export class CoastBack {
  private res = 0; private time = 0;
  private hills!: Strip; private clouds!: Strip; private palms!: Strip; private fort!: Strip; private rock!: Strip; private wall!: Strip; private temple!: Strip;
  constructor(private level: LevelDef) { void this.level; }

  private strip(w: number, h: number, s: number, wrap: boolean, draw: (c: C) => void): Strip {
    const cv = document.createElement('canvas'); cv.width = Math.ceil(w * s); cv.height = Math.ceil(h * s);
    const c = cv.getContext('2d')!; c.setTransform(s, 0, 0, s, 0, 0); c.lineJoin = c.lineCap = 'round';
    for (const dx of wrap ? [-w, 0, w] : [0]) { c.save(); c.translate(dx, 0); draw(c); c.restore(); }
    return { cv, w, h, s };
  }
  private paint(res: number) {
    this.res = res; const S = Math.min(2, res);
    this.clouds = this.strip(900, 170, S * 0.6, true, (c) => { // monsoon cloud, flat below and heaped above
      const r = dice(11);
      for (let i = 0; i < 7; i++) { const x = r(0, 900), y = r(70, 140), w = r(70, 150);
        for (const [o, col] of [[5, '#a9cfd4'], [0, '#f6fbf4']] as const) { c.fillStyle = col; const q = dice(20 + i); for (let k = 0; k < 9; k++) { const u = q(-1, 1), rr = (1 - u * u) * w * 0.24 + 7; c.beginPath(); c.arc(x + u * w * 0.6, y + o - rr * 0.55, rr, 0, 7); c.fill(); } c.clearRect(x - w, y + 7, w * 2, 60); }
      }
    });
    this.hills = this.strip(1100, 210, S * 0.6, true, (c) => { // the ghats: stepped, flat-headed, wet green, falling to the sea
      const ridge = (seed: number, y: number, amp: number, col: string, lit: string, cut: string) => {
        const r = dice(seed), pts: [number, number][] = []; let x = 0; while (x < 1100) { const h = r(0.2, 1) * amp, w = r(50, 120); pts.push([x, y - h], [x + w * 0.62, y - h - r(-6, 6)]); x += w; }
        c.beginPath(); c.moveTo(0, 210); for (const [a, b] of pts) c.lineTo(a, b); c.lineTo(1100, pts[0][1]); c.lineTo(1100, 210); c.closePath(); c.fillStyle = col; c.fill(); c.save(); c.clip();
        for (const [a, b] of pts) { c.fillStyle = lit; c.beginPath(); c.moveTo(a, b); c.lineTo(a + 34, b); c.lineTo(a + 6, b + 80); c.lineTo(a - 26, b + 96); c.closePath(); c.fill(); c.strokeStyle = cut; c.lineWidth = 1.4; for (let k = 1; k < 5; k++) { c.beginPath(); c.moveTo(a - 14, b + k * 15); c.lineTo(a + 60, b + k * 15 + 5); c.stroke(); } }
        c.restore();
      };
      ridge(31, 120, 84, '#8fb9bb', '#a5cbc4', 'rgba(110,160,168,0.5)'); ridge(41, 150, 62, '#5f9a8b', '#7fb596', 'rgba(62,120,112,0.5)');
      c.strokeStyle = 'rgba(250,255,250,0.8)'; for (const [x, y, l] of [[214, 104, 60], [640, 112, 48], [655, 118, 40], [930, 108, 54]]) { c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 2, y + l); c.stroke(); }
      ridge(51, 184, 44, '#3b7a5c', '#5a9a62', 'rgba(36,92,70,0.6)');
      const t: Tones = ['#1f5540', '#2f7048', '#5e9a50']; for (let i = 0; i < 20; i++) foliage(c, 60 + i, i * 55, 196 + (i % 3) * 5, 40, 17, t, 7, 0.8);
      const m = c.createLinearGradient(0, 90, 0, 210); m.addColorStop(0, 'rgba(214,240,232,0)'); m.addColorStop(1, 'rgba(214,240,232,0.55)'); c.globalCompositeOperation = 'source-atop'; c.fillStyle = m; c.fillRect(0, 0, 1100, 210); c.globalCompositeOperation = 'source-over';
    });
    this.fort = this.strip(420, 190, S * 0.8, false, (c) => this.paintFort(c));
    this.palms = this.strip(760, 330, S * 0.75, true, (c) => { // the grove, further back
      const r = dice(71); for (let i = 0; i < 9; i++) { const x = 40 + i * 84 + r(-22, 22), h = r(150, 250), l = r(-60, 60), y = 336; c.save(); c.globalAlpha = 1; const col = i % 2 ? '#2d6a55' : '#3c7d5c';
        c.strokeStyle = i % 2 ? '#4a6a58' : '#5c7a5c'; c.lineWidth = 7; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l * 0.2, y - h * 0.6, x + l, y - h); c.stroke();
        for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * 0.56; frond(c, x + l, y - h, r(46, 66), a, Math.cos(a) > 0 ? 1.2 : -1.2, col, 0.34, 0.08); } c.restore(); }
      const t: Tones = ['#1d5244', '#2c6b4c', '#4f8c54']; for (let i = 0; i < 14; i++) foliage(c, 80 + i, i * 56, 322 + r(-8, 8), r(34, 54), r(18, 30), t, 9, 0.9);
    });
    this.rock = this.strip(512, 512, S * 0.6, true, (c) => { // wet rock: ribs, hollows, weed
      c.fillStyle = '#132a36'; c.fillRect(0, 0, 512, 512); const r = dice(91);
      for (const dy of [-512, 0, 512]) { const q = dice(92); c.save(); c.translate(0, dy); for (let i = 0; i < 46; i++) { const x = q(0, 512), y = q(0, 512), w = q(30, 90), h = q(18, 60); c.fillStyle = ['#0f222e', '#183542', '#1c3f4a', '#122833'][i % 4]; c.beginPath(); c.moveTo(x - w * 0.5, y); c.quadraticCurveTo(x - w * 0.4, y - h * 0.7, x, y - h * 0.5); c.quadraticCurveTo(x + w * 0.55, y - h * 0.5, x + w * 0.5, y + h * 0.1); c.quadraticCurveTo(x + w * 0.2, y + h * 0.6, x - w * 0.2, y + h * 0.4); c.closePath(); c.fill(); }
        c.strokeStyle = 'rgba(88,160,164,0.22)'; c.lineWidth = 1.4; for (let i = 0; i < 40; i++) { const x = q(0, 512), y = q(0, 512), l = q(14, 44); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l * 0.5, y - 7, x + l, y + q(-5, 5)); c.stroke(); } c.restore(); }
      void r;
    });
    this.wall = this.strip(384, 384, S * 0.7, true, (c) => { // the fort inside: laterite blocks, lamp niches
      const g = c.createLinearGradient(0, 0, 0, 384); g.addColorStop(0, '#5a2a22'); g.addColorStop(1, '#41201d'); c.fillStyle = g; c.fillRect(0, 0, 384, 384);
      for (let y = 0; y < 12; y++) for (let x = 0; x < 7; x++) { const h = hash2(x + y * 7, 3), ox = (y % 2) * 28; c.fillStyle = h < 0.3 ? 'rgba(150,76,52,0.35)' : h > 0.76 ? 'rgba(26,10,12,0.3)' : 'rgba(110,52,40,0.25)'; c.fillRect(x * 56 + ox + 1.5, y * 32 + 1.5, 53, 29); c.fillStyle = 'rgba(28,12,12,0.4)'; for (let k = 0; k < 4; k++) c.fillRect(x * 56 + ox + 6 + hash2(k, x + y) * 42, y * 32 + 5 + hash2(k + 9, x + y) * 20, 2.4, 1.8); }
      for (const x of [96, 288]) { c.fillStyle = '#1d0f10'; c.beginPath(); c.moveTo(x - 14, 214); c.lineTo(x - 14, 180); c.quadraticCurveTo(x - 12, 164, x, 156); c.quadraticCurveTo(x + 12, 164, x + 14, 180); c.lineTo(x + 14, 214); c.closePath(); c.fill(); c.strokeStyle = '#a3603f'; c.lineWidth = 2; c.stroke(); }
    });
    this.temple = this.strip(448, 352, S * 0.7, true, (c) => { // the drowned temple: a colonnade cut out of the same rock
      for (let i = 0; i < 2; i++) { const x = 112 + i * 224;
        c.fillStyle = 'rgba(6,18,28,0.75)'; c.beginPath(); c.moveTo(x - 78, 352); c.lineTo(x - 78, 150); c.quadraticCurveTo(x - 60, 74, x, 60); c.quadraticCurveTo(x + 60, 74, x + 78, 150); c.lineTo(x + 78, 352); c.closePath(); c.fill();
        c.strokeStyle = '#3f7c82'; c.lineWidth = 3; c.stroke(); c.strokeStyle = 'rgba(90,170,168,0.4)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - 68, 352); c.lineTo(x - 68, 152); c.quadraticCurveTo(x - 52, 86, x, 73); c.quadraticCurveTo(x + 52, 86, x + 68, 152); c.lineTo(x + 68, 352); c.stroke();
        const p = x + 112; c.fillStyle = '#1b3d4a'; c.fillRect(p - 16, 60, 32, 292); c.fillStyle = '#285561'; c.fillRect(p - 16, 60, 6, 292); for (const [y, w, h] of [[56, 27, 12], [70, 21, 8], [120, 20, 7], [214, 20, 7], [330, 25, 22]]) { c.fillStyle = '#1b3d4a'; c.fillRect(p - w, y, w * 2, h); c.fillStyle = '#4c8e90'; c.fillRect(p - w, y, w * 2, 1.6); }
        c.fillStyle = '#3b7378'; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(p, 146 + k * 14, 4.4, 0, 7); c.fill(); } c.fillStyle = '#1b3d4a'; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(p, 146 + k * 14, 2, 0, 7); c.fill(); }
      }
    });
  }
  private paintFort(c: C) { // seen from the beach: red walls standing in the sea, round bastions, a lamp tower, one flag
    const wall = (x: number, y: number, w: number, h: number, col: string, lit: string) => { c.fillStyle = col; c.fillRect(x, y, w, h); c.fillStyle = lit; c.fillRect(x, y, w, 3); for (let i = 0; i < w / 9; i++) { c.fillStyle = col; c.beginPath(); c.moveTo(x + i * 9, y); c.lineTo(x + i * 9, y - 5); c.quadraticCurveTo(x + i * 9 + 3.2, y - 9, x + i * 9 + 6.4, y - 5); c.lineTo(x + i * 9 + 6.4, y); c.fill(); } };
    c.fillStyle = '#6f8f86'; c.beginPath(); c.moveTo(6, 190); c.quadraticCurveTo(60, 160, 210, 164); c.quadraticCurveTo(360, 160, 414, 190); c.fill();
    wall(120, 62, 180, 110, '#a26a5a', '#c08a70'); wall(170, 34, 74, 60, '#ad7460', '#cf9a7c'); wall(44, 104, 330, 74, '#93594b', '#b87e66');
    for (const [x, y, r] of [[52, 92, 26], [150, 96, 24], [262, 96, 24], [364, 90, 28]]) { c.fillStyle = '#8b5145'; c.fillRect(x - r, y, r * 2, 90); c.fillStyle = '#c48a6e'; c.fillRect(x - r, y, r * 0.5, 90); c.fillStyle = '#743f37'; c.fillRect(x + r * 0.55, y, r * 0.45, 90); wall(x - r - 2, y, r * 2 + 4, 7, '#8b5145', '#c48a6e'); c.fillStyle = '#4a2726'; c.fillRect(x - 3, y + 30, 5, 9); }
    c.fillStyle = '#a77260'; c.beginPath(); c.moveTo(310, 100); c.lineTo(315, 18); c.lineTo(327, 18); c.lineTo(332, 100); c.fill(); c.strokeStyle = '#7f5146'; c.lineWidth = 2; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(306 + i * 0.7, 90 - i * 12); c.lineTo(336 - i * 0.7, 90 - i * 12); c.stroke(); }
    c.strokeStyle = '#6d4a40'; c.lineWidth = 2; c.beginPath(); c.moveTo(206, 30); c.lineTo(206, -2); c.stroke(); c.fillStyle = '#d9722e'; c.beginPath(); c.moveTo(207, 0); c.lineTo(238, 5); c.lineTo(226, 10); c.lineTo(236, 16); c.lineTo(207, 14); c.fill();
    const m = c.createLinearGradient(0, 60, 0, 190); m.addColorStop(0, 'rgba(196,232,228,0.2)'); m.addColorStop(1, 'rgba(210,240,232,0.62)'); c.globalCompositeOperation = 'source-atop'; c.fillStyle = m; c.fillRect(0, 0, 420, 190); c.globalCompositeOperation = 'source-over';
  }
  private lay(c: C, q: Strip, off: number, y: number, viewW: number, a = 1) {
    if (a <= 0.01) return; c.globalAlpha = a; for (let x = -(((off % q.w) + q.w) % q.w); x < viewW; x += q.w) c.drawImage(q.cv, x, y, q.w, q.h); c.globalAlpha = 1;
  }

  drawBack(c: C, cam: Camera, viewW: number, viewH: number, dt: number) {
    const m = c.getTransform(), res = clamp(Math.ceil((m.a / cam.cineZoom) * 2) / 2, 1, 3); if (res !== this.res) this.paint(res);
    this.time += dt; const t = this.time, tx = cam.x / TILE, dusk = clamp((tx - 262) / 100, 0, 1), left = cam.x - viewW / 2;
    if (CAVES.some((r) => cam.y - viewH / 2 > r.y + 60 && cam.y + viewH / 2 < r.y + r.h + 200 && left > r.x + 40 && left + viewW < r.x + r.w - 40)) return; // (rock all round: see drawWall)
    const hor = Math.round(viewH * 0.6 - (cam.y - F + 60) * 0.14);
    const sky = c.createLinearGradient(0, 0, 0, Math.max(hor, 10)); sky.addColorStop(0, mix('#4fa9c9', '#4b4a7c', dusk)); sky.addColorStop(0.55, mix('#a5dcdc', '#d87d5e', dusk)); sky.addColorStop(1, mix('#fdf0c8', '#ffd07a', dusk)); c.fillStyle = sky; c.fillRect(0, 0, viewW, hor + 1);
    const sx = viewW * lerp(0.74, 0.62, dusk), sy = lerp(hor - 128, hor - 26, dusk), g = c.createRadialGradient(sx, sy, 4, sx, sy, 170); g.addColorStop(0, mix('#fff8dc', '#fff0b8', dusk) + 'ee'); g.addColorStop(0.16, mix('#fff0c0', '#ffb45e', dusk) + '88'); g.addColorStop(1, 'rgba(255,220,150,0)'); c.fillStyle = g; c.fillRect(0, 0, viewW, hor);
    c.fillStyle = mix('#fffbe8', '#fff2c4', dusk); c.beginPath(); c.arc(sx, sy, lerp(13, 21, dusk), 0, 7); c.fill();
    this.lay(c, this.clouds, cam.x * 0.03 + t * 3, hor - 178, viewW, lerp(0.9, 0.42, dusk));
    this.lay(c, this.hills, cam.x * 0.06, hor - 196, viewW, lerp(1, 0.55, dusk));
    // the sea to the horizon
    const s = c.createLinearGradient(0, hor, 0, viewH); s.addColorStop(0, mix('#9fe0d4', '#f0a565', dusk)); s.addColorStop(0.12, mix('#4fbdbb', '#a9626a', dusk)); s.addColorStop(1, mix('#1c7f98', '#3b3c66', dusk)); c.fillStyle = s; c.fillRect(0, hor, viewW, viewH - hor);
    if (tx < 262) { const fx = 9100 * 0.12 - cam.x * 0.12 + viewW * 0.42 - 380; c.drawImage(this.fort.cv, fx, hor - 150, this.fort.w * 0.85, this.fort.h * 0.85); }
    c.lineCap = 'round';
    for (let i = 0; i < 46; i++) { const u = hash2(i, 7), d = u * u, y = hor + 2 + d * (viewH - hor), par = 0.06 + d * 0.34, span = viewW + 120, x = ((((hash2(i, 9) * 4000 - cam.x * par + t * (4 + d * 14)) % span) + span) % span) - 60, w = 5 + d * 44, b = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.7 + u) + i * 2.4)), near = Math.max(0, 1 - Math.abs(x - sx) / 130); c.strokeStyle = near > 0.05 ? `rgba(255,240,190,${(0.3 + 0.6 * near) * b})` : `rgba(226,252,244,${0.42 * b})`; c.lineWidth = 0.9 + d * 1.7; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y - 1 - d * 3, x + w, y); c.stroke(); }
    if (tx < 190) this.lay(c, this.palms, cam.x * 0.4, viewH - 322 + 90 - (cam.y - F + 60) * 0.4, viewW, clamp((184 - tx) / 14, 0, 1) * clamp((tx - 58) / 20, 0, 1));
    // gulls
    c.strokeStyle = mix('#35545e', '#3a2738', dusk); c.lineWidth = 1.4; for (let i = 0; i < 5; i++) { const x = ((hash2(i, 13) * 900 + t * (11 + i * 2) - cam.x * 0.08) % (viewW + 80) + viewW + 80) % (viewW + 80) - 40, y = 34 + hash2(i, 15) * 74 + Math.sin(t * 0.6 + i) * 5, f = Math.sin(t * 5 + i * 2) * 3; c.beginPath(); c.moveTo(x - 7, y - f); c.quadraticCurveTo(x - 3, y - 3, x, y); c.quadraticCurveTo(x + 3, y - 3, x + 7, y - f); c.stroke(); }
  }

  drawWall(c: C, v: Rect) {
    const t = this.time, vis = (r: Rect) => r.x < v.x + v.w && r.x + r.w > v.x && r.y < v.y + v.h && r.y + r.h > v.y;
    const tile = (r: Rect, q: Strip, par: number) => { c.save(); c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip(); const ox = v.x * par, oy = v.y * par; for (let x = Math.floor((v.x - ox) / q.w) * q.w + ox; x < v.x + v.w; x += q.w) for (let y = Math.floor((v.y - oy) / q.h) * q.h + oy; y < v.y + v.h; y += q.h) c.drawImage(q.cv, x, y, q.w + 0.6, q.h + 0.6); c.restore(); };
    for (const [i, r] of CAVES.entries()) if (vis(r)) {
      const a = { x: Math.max(r.x, v.x), y: Math.max(r.y, v.y), w: 0, h: 0 }; a.w = Math.min(r.x + r.w, v.x + v.w) - a.x; a.h = Math.min(r.y + r.h, v.y + v.h) - a.y;
      c.fillStyle = '#142833'; c.fillRect(a.x - (i === 0 ? 5 : 0), a.y, a.w + (i === 0 ? 10 : 0), a.h); tile(a, this.rock, 0.3);
      if (i === 0) { const g = c.createLinearGradient(0, r.y, 0, r.y + 420); g.addColorStop(0, 'rgba(150,216,214,0.78)'); g.addColorStop(0.5, 'rgba(110,180,190,0.3)'); g.addColorStop(1, 'rgba(110,180,190,0)'); c.fillStyle = g; c.fillRect(a.x - 5, a.y, a.w + 10, a.h); }
    }
    if (v.y + v.h > 41 * TILE && v.x < 168 * TILE) {
      // the temple's arches stand behind the bells and Kalinga
      const T0 = 106 * TILE, T1 = 149 * TILE, y = 52 * TILE - 352; if (v.x + v.w > T0 && v.x < T1) { c.save(); c.beginPath(); c.rect(T0, 41 * TILE, T1 - T0, 12 * TILE); c.clip(); for (let x = T0; x < T1; x += 448) c.drawImage(this.temple.cv, x, y, 448, 352); c.restore(); }
      for (let i = 0; i < 34; i++) { // sparks in the dark: whatever lives in this water shines when it is stirred
        const x = 4 * TILE + hash2(i, 21) * 162 * TILE, yy = 43 * TILE + hash2(i, 23) * 8 * TILE + Math.sin(t * 0.6 + i) * 9; if (x < v.x - 30 || x > v.x + v.w + 30) continue;
        glow(c, x + Math.sin(t * 0.4 + i * 2) * 16, yy, 13 + 6 * Math.sin(t * 1.4 + i), '96,236,214', 0.4);
      }
      for (let i = 0; i < 9; i++) { const x = (26 + i * 17) * TILE; if (x < v.x - 160 || x > v.x + v.w + 160) continue; const g = c.createLinearGradient(0, 40 * TILE, 0, 52 * TILE); g.addColorStop(0, 'rgba(150,232,220,0.16)'); g.addColorStop(1, 'rgba(120,220,212,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x - 14, 40 * TILE); c.lineTo(x + 18, 40 * TILE); c.lineTo(x + 96 + Math.sin(t * 0.3 + i) * 10, 52 * TILE); c.lineTo(x + 6, 52 * TILE); c.fill(); }
    }
    for (const r of HALLS) if (vis(r)) {
      tile(r, this.wall, 0);
      for (let x = Math.floor(r.x / 192) * 192 + 96; x < r.x + r.w; x += 192) { const y = Math.floor((r.y + r.h - 60) / 384) * 384 + 210; for (const yy of [y, y - 384]) if (yy > r.y + 30 && yy < r.y + r.h - 20) { glow(c, x, yy - 6, 74, '255,176,96', 0.4); drawFlames(c, x, yy + 2, 7, 13, t, x, 1); } }
      const g = c.createLinearGradient(0, r.y, 0, r.y + 90); g.addColorStop(0, 'rgba(20,8,10,0.55)'); g.addColorStop(1, 'rgba(20,8,10,0)'); c.fillStyle = g; c.fillRect(r.x, r.y, r.w, 90);
    }
    // the ship, whose hull and deck stand where the ground would be
    if (v.x + v.w > SHIP.x0 - 260 && v.x < SHIP.x1 + 260) { drawRigging(c, SHIP.x0, SHIP.x1, SHIP.deck, 25 * TILE, t); drawShip(c, SHIP.x0, SHIP.x1, SHIP.deck, F + 8, t); }
    this.standing(c, v, t);
  }

  /** What stands on the ground behind the fight. */
  private standing(c: C, v: Rect, t: number) {
    const at = (x: number, r: number) => x > v.x - r && x < v.x + v.w + r;
    if (v.y < F + 40) for (const [x, y, lean, h, s] of [[147, 34, -40, 190, 3], [151.5, 34, 54, 216, 5], [128.5, 34, 26, 170, 7], [118, 34, -50, 230, 9], [104, 34, -20, 160, 4], [95, 28, 40, 170, 6], [88, 28, -30, 206, 8], [73, 28, 36, 190, 2], [64.5, 28, -34, 150, 5], [23, 25, 30, 140, 3], [270, 34, 24, 150, 4], [372, 34, -26, 130, 6]] as const) if (at(x * TILE, 160)) drawPalm(c, { x: x * TILE, y: y * TILE }, { x: x * TILE + lean, y: y * TILE - h }, t, s);
    // drying nets and a beached hull at the start
    if (at(143 * TILE, 200) && v.y < F) { const x = 148 * TILE, y = F; c.strokeStyle = '#1d120e'; c.lineWidth = 3.4; for (const q of [0, 58]) { c.beginPath(); c.moveTo(x + 150 + q, y); c.lineTo(x + 152 + q, y - 52); c.stroke(); } c.strokeStyle = 'rgba(240,226,190,0.75)'; c.lineWidth = 0.8; for (let i = 0; i <= 9; i++) { c.beginPath(); c.moveTo(x + 152 + i * 6.4, y - 50 + Math.sin(i * 0.35) * 9); c.lineTo(x + 148 + i * 7.2, y - 13 + Math.sin(i * 0.5 + t) * 2); c.stroke(); } for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(x + 151, y - 48 + k * 8); c.quadraticCurveTo(x + 181, y - 34 + k * 8, x + 210, y - 48 + k * 8); c.stroke(); } }
    // the watchman's court: a stone lamp tower with every arm alight
    for (const x of [333.5, 347.5]) if (at(x * TILE, 120) && v.y < 23 * TILE) lampTower(c, x * TILE, 22 * TILE, t);
    // the last wall: parapets, and the sea past them
    if (at(388 * TILE, 560) && v.y < F) { const y = F; c.fillStyle = '#3a1c1d'; c.fillRect(374 * TILE, y - 38, 29 * TILE, 40); c.fillStyle = '#6b3630'; c.fillRect(374 * TILE, y - 36, 29 * TILE, 36); c.fillStyle = '#a65c44'; c.fillRect(374 * TILE, y - 36, 29 * TILE, 3); for (let i = 0; i < 29; i++) { const X = (374 + i) * TILE; c.fillStyle = '#3a1c1d'; c.beginPath(); c.moveTo(X + 3, y - 35); c.lineTo(X + 3, y - 54); c.quadraticCurveTo(X + 13, y - 66, X + 23, y - 54); c.lineTo(X + 23, y - 35); c.fill(); c.fillStyle = '#7d4236'; c.beginPath(); c.moveTo(X + 5, y - 35); c.lineTo(X + 5, y - 53); c.quadraticCurveTo(X + 13, y - 63, X + 21, y - 53); c.lineTo(X + 21, y - 35); c.fill(); } }
  }
}
/** a deepmala: a tapering stone tower, its brackets full of small flames */
function lampTower(c: C, x: number, y: number, t: number) {
  const H = 210; glow(c, x, y - 120, 150, '255,180,90', 0.42);
  const body = (e: number) => { c.beginPath(); c.moveTo(x - 25 - e, y); c.lineTo(x - 11 - e, y - H - e); c.lineTo(x + 11 + e, y - H - e); c.lineTo(x + 25 + e, y); c.closePath(); c.fill(); };
  c.fillStyle = '#1d1012'; body(2); c.fillStyle = '#6a3b33'; body(0); c.fillStyle = '#925a46'; c.beginPath(); c.moveTo(x - 25, y); c.lineTo(x - 11, y - H); c.lineTo(x - 6, y - H); c.lineTo(x - 15, y); c.fill();
  c.fillStyle = '#1d1012'; c.fillRect(x - 32, y - 13, 64, 14); c.fillStyle = '#7d4a3c'; c.fillRect(x - 30, y - 11, 60, 11); c.fillStyle = '#1d1012'; c.beginPath(); c.ellipse(x, y - H - 3, 17, 7, 0, 0, 7); c.fill(); drawFlames(c, x, y - H - 3, 16, 32, t, x, 1);
  for (let i = 0; i < 8; i++) { const yy = y - 34 - i * 21, w = lerp(25, 11, (34 + i * 21) / H) + 9; for (const s of i % 2 ? [-1, 1] : [-1, 0, 1]) { const X = x + s * w; c.fillStyle = '#1d1012'; c.fillRect(X - 4.6, yy, 9.2, 4.4); c.fillStyle = '#b87a52'; c.fillRect(X - 3.6, yy + 0.6, 7.2, 2); drawFlames(c, X, yy, 4.4, 8, t, i * 3 + s, 1); } }
}
