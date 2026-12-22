import { hash2 } from '../core/rng';
import { clamp } from '../core/math';
import { blend, creeper, dice, fern, flower, foliage, leaf, tones, trunk, type C, type Tones } from './jungle';
import { ThornPit } from './pit';

/**
 * What stands in the jungle clearing, right behind the people: a leaf hut and a banyan with a stone seat round it for
 * the hermitage; the gate; a wrestlers' pole, a rack of weapons and straw men for the yard. Each is painted once.
 * They are kept a little pale and quiet, so that whoever is in front of them reads first.
 */
interface Prop { x: number; w: number; up: number; down: number; paint: (c: C) => void; cv?: HTMLCanvasElement; res?: number }
const INK = '#241a12', AIR = '#c3d59a';
const far = (h: string, k = 0.2) => blend(h, AIR, k);

function shape(c: C, path: () => void, fill: string, lw = 0.8, shade?: () => void) {
  c.beginPath(); path(); c.fillStyle = fill; c.fill();
  if (shade) { c.save(); c.beginPath(); path(); c.clip(); shade(); c.restore(); }
  if (lw) { c.beginPath(); path(); c.strokeStyle = far(INK, 0.12); c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(); }
}
const line = (c: C, col: string, w: number, path: () => void) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); path(); c.stroke(); };
function pole(c: C, x0: number, y0: number, x1: number, y1: number, w: number, col: string, dark: string) {
  line(c, far(INK, 0.12), w + 1.5, () => { c.moveTo(x0, y0); c.lineTo(x1, y1); }); line(c, col, w, () => { c.moveTo(x0, y0); c.lineTo(x1, y1); });
  line(c, dark, w * 0.4, () => { c.moveTo(x0 + w * 0.25, y0); c.lineTo(x1 + w * 0.25, y1); });
}
const WOOD = far('#7c5531'), WOOD_D = far('#553619'), STONE: Tones = [far('#5b6353'), far('#7f8469'), far('#aeb086')], STRAW = far('#c9a85a', 0.12), STRAW_D = far('#94733a', 0.12), STEEL = far('#a9b0a8'), RED = far('#a83a24', 0.1);

/** A hut of poles and leaves, its doorway dark, a pot by the wall. */
function hut(c: C) {
  const r = dice(1201);
  shape(c, () => c.rect(-44, -46, 88, 46), far('#8a7145', 0.26), 0.9, () => {
    for (let x = -44; x < 46; x += 5) line(c, x % 2 ? far('#6b5530', 0.26) : far('#a58a55', 0.26), 1.4, () => { c.moveTo(x + r(-1, 1), -48); c.lineTo(x + r(-1, 1), 1); });
    for (const y of [-34, -14]) line(c, far('#5a4526', 0.24), 1.6, () => { c.moveTo(-46, y); c.lineTo(46, y + 0.6); });
    c.fillStyle = far('#2c2a1c', 0.14); c.beginPath(); c.moveTo(-6, 1); c.lineTo(-6, -30); c.quadraticCurveTo(6, -38, 18, -30); c.lineTo(18, 1); c.fill();
  });
  for (const x of [-46, 46]) pole(c, x, 0, x, -50, 3.4, WOOD, WOOD_D);
  // the roof: palm leaves laid over one another, from the edge up
  for (let row = 0; row < 7; row++) {
    const k = row / 6, y = -40 - k * 44, half = 64 * (1 - k * 0.78);
    for (let i = 0, n = Math.round(half / 2.6); i <= n; i++) {
      const u = -1 + (2 * i) / n, x = u * half;
      c.fillStyle = [far('#7d7a3a', 0.22), far('#96904a', 0.22), far('#b0a75c', 0.2), far('#646530', 0.22)][Math.floor(r(0, 4))]; c.beginPath(); leaf(c, x * 0.86, y - 9, r(17, 23), r(3, 4.6), Math.PI / 2 - u * 0.5 + r(-0.12, 0.12)); c.fill();
    }
  }
  pole(c, -15, -91, 15, -91, 3, WOOD, WOOD_D);
  shape(c, () => { c.moveTo(28, 0); c.bezierCurveTo(21, -4, 22, -14, 30, -15); c.lineTo(29, -18); c.lineTo(39, -18); c.lineTo(38, -15); c.bezierCurveTo(46, -14, 47, -4, 40, 0); c.closePath(); }, far('#a9572f', 0.14), 0.8, () => { c.fillStyle = far('#7a3a1e', 0.14); c.fillRect(20, -5, 30, 8); line(c, far('#e0c79a', 0.1), 1, () => { c.moveTo(22, -10.5); c.lineTo(48, -10.5); }); });
}

/** The old banyan, its roots let down from above and a stone seat built round it. */
function banyan(c: C) {
  const t = tones(0.2, 0.3), r = dice(1231), bark: Tones = [far('#33402f', 0.2), far('#55614a', 0.2), t[2]];
  trunk(c, 1233, 0, -14, 58, 330, -18, bark, far('#c9c98a', 0.1));
  for (const [x, w, l] of [[-66, 9, 10], [52, 12, -8], [78, 6, 4], [-44, 5, -6]]) trunk(c, 1240 + x, x, -2, w, 320, l, bark, far('#b9bd80', 0.14), 0.4);
  for (let i = 0; i < 12; i++) { const x = r(-96, 96), l = r(60, 170); c.strokeStyle = bark[i % 2]; c.lineWidth = r(0.7, 1.7); c.beginPath(); c.moveTo(x, -300); c.quadraticCurveTo(x + r(-9, 9), -300 + l * 0.6, x + r(-5, 5), -240 + l); c.stroke(); }
  creeper(c, 1260, -14, -240, 22, -50, 9, t, 5);
  for (let i = 0; i < 8; i++) foliage(c, 1270 + i, -118 + i * 34, -276 + r(-14, 10) - (i % 2) * 14, 48, 26, t, 7.5);
  // the seat: two courses of old stone
  for (const [y, h, w] of [[-9, 9, 156], [-19, 10, 138]] as const) {
    shape(c, () => c.roundRect(-w / 2, y, w, h, 1.4), STONE[1], 0.9, () => { c.fillStyle = STONE[0]; c.fillRect(-w / 2, y + h * 0.62, w, h); c.fillStyle = STONE[2]; c.fillRect(-w / 2, y, w, 1.5); });
    for (let x = -w / 2 + 14 + (h % 2) * 11; x < w / 2 - 6; x += 22 + r(-3, 3)) line(c, STONE[0], 0.9, () => { c.moveTo(x, y + 1); c.lineTo(x + r(-1, 1), y + h); });
  }
  for (let i = 0; i < 9; i++) foliage(c, 1290 + i, -76 + i * 19, r(-2, 1), r(7, 13), r(3, 5), t, 3.6);
  // marigolds and a lamp someone left
  for (let i = 0; i < 9; i++) flower(c, 34 + r(-9, 9), -20.6 - r(0, 2.4), 2.4, i % 3 ? far('#f0962c', 0.05) : far('#e8662a', 0.05), '#ffd46a', r(0, 6));
  shape(c, () => { c.moveTo(-50, -21.4); c.quadraticCurveTo(-45, -16.6, -39, -21.4); c.closePath(); }, far('#a9572f', 0.1), 0.7);
}

/** Two carved posts, a beam, marigolds: this side is for talking, that side is for fighting. */
function gate(c: C) {
  const r = dice(1311), t = tones(0.14, 0.3);
  for (const x of [-30, 30]) {
    shape(c, () => c.rect(x - 7, -118, 14, 118), STONE[1], 1, () => {
      c.fillStyle = STONE[0]; c.fillRect(x + 1.5, -120, 8, 122); c.fillStyle = STONE[2]; c.fillRect(x - 7, -120, 2, 122);
      for (const y of [-100, -70, -40]) { c.strokeStyle = STONE[2]; c.lineWidth = 0.9; c.beginPath(); c.arc(x - 0.6, y, 3.6, 0, 7); c.stroke(); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; line(c, STONE[2], 0.6, () => { c.moveTo(x - 0.6 + Math.cos(a) * 1.4, y + Math.sin(a) * 1.4); c.lineTo(x - 0.6 + Math.cos(a) * 3.2, y + Math.sin(a) * 3.2); }); } }
    });
    for (const [y, w, h] of [[-8, 22, 8], [-86, 18, 5], [-56, 18, 5], [-124, 20, 7]]) shape(c, () => c.rect(x - w / 2, y, w, h), STONE[1], 0.9, () => { c.fillStyle = STONE[0]; c.fillRect(x - w / 2, y + h * 0.6, w, h); c.fillStyle = STONE[2]; c.fillRect(x - w / 2, y, w, 1.2); });
  }
  for (const [y, w, h] of [[-133, 104, 9], [-146, 88, 7]]) shape(c, () => { c.moveTo(-w / 2, y); c.quadraticCurveTo(0, y - 5, w / 2, y); c.lineTo(w / 2 - 3, y + h); c.quadraticCurveTo(0, y + h - 4, -w / 2 + 3, y + h); c.closePath(); }, STONE[1], 1, () => { c.fillStyle = STONE[0]; c.fillRect(-60, y + h * 0.45, 120, h); line(c, STONE[2], 1.2, () => { c.moveTo(-w / 2, y + 1); c.quadraticCurveTo(0, y - 4, w / 2, y + 1); }); });
  for (const x of [-14, 14]) shape(c, () => c.rect(x - 3, -141, 6, 8), STONE[1], 0.8);
  shape(c, () => { c.moveTo(-9, -150); c.bezierCurveTo(-10, -158, 10, -158, 9, -150); c.lineTo(2, -159); c.lineTo(0, -167); c.lineTo(-2, -159); c.closePath(); }, STONE[2], 0.9);
  // a string of marigolds and mango leaves under the beam
  for (let i = 0; i <= 22; i++) {
    const u = i / 22, x = -23 + 46 * u, y = -122 + Math.sin(u * Math.PI) * 11;
    if (i % 3 === 1) { c.fillStyle = t[1]; c.beginPath(); leaf(c, x, y, 10, 2.4, Math.PI / 2 + r(-0.15, 0.15)); c.fill(); }
    flower(c, x, y, 2.5, i % 4 ? far('#f0962c', 0.04) : far('#e2572a', 0.04), '#ffd46a', r(0, 6));
  }
  for (const [x, y, w] of [[-33, -132, 17], [36, -144, 13], [-34, -2, 14], [34, -2, 12]]) foliage(c, 1330 + x + w, x, y, w, w * 0.42, t, 4);
}

/** Mallakhamb: the wrestlers' pole, standing in a square of stones. */
function wrestler(c: C) {
  shape(c, () => { c.moveTo(-5.4, 0); c.quadraticCurveTo(-4.4, -60, -3.4, -104); c.quadraticCurveTo(-3.4, -109, -2, -110.4); c.quadraticCurveTo(-5.4, -114, -4.4, -118); c.quadraticCurveTo(0, -122.6, 4.4, -118); c.quadraticCurveTo(5.4, -114, 2, -110.4); c.quadraticCurveTo(3.4, -109, 3.4, -104); c.quadraticCurveTo(4.4, -60, 5.4, 0); c.closePath(); }, far('#a97443', 0.16), 0.9, () => {
    c.fillStyle = far('#77481f', 0.16); c.fillRect(0.8, -122, 7, 124); c.fillStyle = far('#d3a269', 0.14); c.fillRect(-3.4, -112, 1.3, 112);
  });
  for (const y of [-30, -33, -36]) line(c, RED, 1.7, () => { c.moveTo(-4.8, y); c.lineTo(4.8, y - 0.6); });
  for (const [x, w] of [[-15, 11], [-4, 9], [6, 10], [15, 8]]) shape(c, () => c.roundRect(x - w / 2, -5, w, 5.6, 1.6), STONE[1], 0.8, () => { c.fillStyle = STONE[0]; c.fillRect(x - w, -1.6, w * 2, 4); });
}

/** A rack of what the yard is practised with: spears, a mace, clubs, a round shield. */
function rack(c: C) {
  for (const x of [-38, 38]) { pole(c, x - 7, 0, x, -46, 3, WOOD, WOOD_D); pole(c, x + 7, 0, x, -46, 3, WOOD, WOOD_D); }
  for (const [x, l] of [[-28, 76], [-18, 82], [-8, 72]]) { pole(c, x - 2, -2, x + 4, -l, 1.7, WOOD, WOOD_D); shape(c, () => { c.moveTo(x + 2, -l); c.quadraticCurveTo(x + 0.6, -l - 6, x + 5.4, -l - 14); c.quadraticCurveTo(x + 7.6, -l - 5, x + 6, -l); c.closePath(); }, STEEL, 0.8); line(c, RED, 1.8, () => { c.moveTo(x + 2.8, -l + 3); c.lineTo(x + 4.8, -l + 3.2); }); }
  pole(c, 8, -2, 6, -38, 2.2, WOOD, WOOD_D);
  shape(c, () => c.ellipse(5.6, -45, 9, 9.6, 0, 0, 7), far('#8d7c54'), 0.9, () => { c.fillStyle = far('#5e5135'); c.beginPath(); c.ellipse(8, -41, 9, 8, 0, 0, 7); c.fill(); for (const x of [-4, 0, 4]) line(c, far('#c3b27e'), 0.8, () => { c.moveTo(5.6 + x * 0.3, -54.6); c.quadraticCurveTo(5.6 + x * 2.2, -45, 5.6 + x * 0.3, -35.6); }); });
  for (const x of [20, 29]) shape(c, () => { c.moveTo(x - 1.2, -40); c.lineTo(x + 1.2, -40); c.lineTo(x + 1.6, -28); c.bezierCurveTo(x + 7, -20, x + 6, -6, x + 3, 0); c.lineTo(x - 3, 0); c.bezierCurveTo(x - 6, -6, x - 7, -20, x - 1.6, -28); c.closePath(); }, far('#8f5d34'), 0.9, () => { c.fillStyle = far('#603a1b'); c.fillRect(x + 1, -42, 8, 44); line(c, RED, 1.6, () => { c.moveTo(x - 6, -15); c.lineTo(x + 6, -15.4); }); });
  pole(c, -42, -44, 42, -45, 3, WOOD, WOOD_D);
  shape(c, () => c.ellipse(-22, -16, 13, 14, 0, 0, 7), far('#5d3422', 0.16), 1, () => { c.fillStyle = far('#3d2015', 0.16); c.beginPath(); c.ellipse(-18, -11, 13, 12, 0, 0, 7); c.fill(); c.strokeStyle = far('#b98d3f', 0.12); c.lineWidth = 1.5; c.beginPath(); c.ellipse(-22, -16, 11, 12, 0, 0, 7); c.stroke(); for (const [x, y] of [[-26, -20], [-18, -20], [-26, -12], [-18, -12]]) { c.fillStyle = far('#d3aa56', 0.1); c.beginPath(); c.arc(x, y, 1.7, 0, 7); c.fill(); } });
}

/** A man of straw, hacked about. */
function strawman(c: C, seed: number) {
  const r = dice(seed);
  pole(c, 0, 0, 1, -58, 3.2, WOOD, WOOD_D); pole(c, -20, -42, 21, -45, 2.6, WOOD, WOOD_D);
  const sheaf = (x: number, y: number, w: number, h: number) => shape(c, () => { c.moveTo(x - w * 0.6, y - h); c.quadraticCurveTo(x - w * 1.1, y - h * 0.5, x - w, y); c.lineTo(x + w, y); c.quadraticCurveTo(x + w * 1.1, y - h * 0.5, x + w * 0.6, y - h); c.closePath(); }, STRAW, 0.9, () => { for (let i = 0; i < 16; i++) line(c, i % 2 ? STRAW_D : far('#e2c77c', 0.1), 0.7, () => { const u = x + r(-w, w); c.moveTo(u, y + 1); c.lineTo(u * 0.8 + x * 0.2, y - h); }); c.fillStyle = 'rgba(80,60,24,0.25)'; c.fillRect(x + w * 0.2, y - h, w, h); });
  for (const d of [-1, 1]) for (let i = 0; i < 9; i++) line(c, i % 2 ? STRAW_D : STRAW, 1.3, () => { c.moveTo(d * 13, -43 - d * 0.8); c.lineTo(d * (22 + r(0, 5)), -43 - d * 1.4 + r(-5, 6)); }); // straw at the end of each arm
  for (const d of [-1, 1]) shape(c, () => { c.moveTo(d * 5, -48); c.lineTo(d * 18, -47.4 - d); c.lineTo(d * 18, -40 - d); c.lineTo(d * 5, -37); c.closePath(); }, STRAW, 0.9, () => { c.fillStyle = 'rgba(80,60,24,0.25)'; c.fillRect(-20, -42, 40, 6); });
  sheaf(0, -16, 10, 33);
  shape(c, () => c.ellipse(1, -59, 7.4, 8.4, 0, 0, 7), far('#b99a62', 0.12), 0.9, () => { c.fillStyle = 'rgba(80,60,24,0.28)'; c.beginPath(); c.ellipse(4.4, -55, 7, 8, 0, 0, 7); c.fill(); }); // a sack for a head, tied at the neck
  for (const x of [-2, 3.4]) line(c, far('#4a3319', 0.1), 1, () => { c.moveTo(x - 1.3, -61); c.lineTo(x + 1.3, -58.4); c.moveTo(x + 1.3, -61); c.lineTo(x - 1.3, -58.4); });
  for (let i = 0; i < 7; i++) line(c, STRAW_D, 1, () => { c.moveTo(1, -66.4); c.lineTo(-5 + i * 2, -72 + Math.abs(i - 3) * 0.8); });
  for (const y of [-22, -50.4]) line(c, RED, 1.9, () => { const q = y < -45 ? 5.4 : 9.6; c.moveTo(-q, y); c.quadraticCurveTo(0, y + 2, q + 1, y - 0.6); });
  for (let i = 0; i < 12; i++) line(c, STRAW_D, 0.8, () => { const x = r(-15, 15); c.moveTo(x, r(-1.5, 0.5)); c.lineTo(x + r(-7, 7), r(-2, 0.5)); });
  line(c, far('#6d5122', 0.1), 1.2, () => { c.moveTo(-7, -38); c.lineTo(7, -28); });
}

export class Grove {
  private props: Prop[];
  private flags: { x: number; h: number; col: string; s: number }[] = [];
  private pit: ThornPit;
  constructor(private floorY: number, gateX: number, right: number, pit: [number, number]) {
    this.pit = new ThornPit(pit[0], pit[1], floorY);
    const g = gateX;
    this.props = [
      { x: 560, w: 150, up: 104, down: 6, paint: hut },
      { x: 900, w: 330, up: 330, down: 8, paint: banyan },
      { x: 700, w: 60, up: 44, down: 5, paint: (c) => { fern(c, 1401, -8, 2, 30, tones(0.2, 0.3), 8); fern(c, 1402, 14, 2, 22, tones(0.2, 0.3), 7); } },
      { x: g, w: 130, up: 176, down: 8, paint: gate },
      { x: g + 300, w: 60, up: 128, down: 6, paint: wrestler },
      { x: g + 520, w: 110, up: 104, down: 6, paint: rack },
      { x: g + 760, w: 64, up: 80, down: 6, paint: (c) => strawman(c, 1431) }, { x: g + 836, w: 64, up: 80, down: 6, paint: (c) => strawman(c, 1441) },
      { x: g + 1010, w: 60, up: 128, down: 6, paint: wrestler },
    ];
    [[g + 200, 128], [g + 410, 142], [g + 650, 134], [g + 920, 146], [right - 36, 132]].forEach(([x, h], i) => this.flags.push({ x, h, col: i % 2 ? '#c8862e' : '#b04426', s: i }));
  }

  draw(ctx: C, v: { x: number; w: number }, t: number) {
    const m = ctx.getTransform(), res = clamp(Math.ceil(m.a * 2) / 2, 1, 3), y = this.floorY - 3;
    this.pit.drawBack(ctx, v, res);
    for (const f of this.flags) if (f.x > v.x - 60 && f.x < v.x + v.w + 60) this.flag(ctx, f, y, t);
    for (const p of this.props) {
      if (p.x + p.w / 2 < v.x || p.x - p.w / 2 > v.x + v.w) continue;
      if (!p.cv || p.res !== res) {
        p.res = res; p.cv = document.createElement('canvas'); p.cv.width = Math.ceil(p.w * res); p.cv.height = Math.ceil((p.up + p.down) * res);
        const c = p.cv.getContext('2d')!; c.setTransform(res, 0, 0, res, (p.w / 2) * res, p.up * res); c.lineJoin = 'round'; p.paint(c);
      }
      ctx.fillStyle = 'rgba(20,30,14,0.24)'; ctx.beginPath(); ctx.ellipse(p.x, y + 1.5, p.w * 0.34, 3, 0, 0, 7); ctx.fill();
      ctx.drawImage(p.cv, p.x - p.w / 2, y - p.up, p.w, p.up + p.down);
    }
  }

  drawFront(ctx: C, v: { x: number; w: number }) { this.pit.drawFront(ctx, v, clamp(Math.ceil(ctx.getTransform().a * 2) / 2, 1, 3)); }

  /** A long pennant on a bamboo, moving in the wind. */
  private flag(c: C, f: { x: number; h: number; col: string; s: number }, y: number, t: number) {
    pole(c, f.x, y, f.x + 3, y - f.h, 2, far('#9b8d4a', 0.24), far('#6d6330', 0.24));
    const at = (k: number, e: number): [number, number] => [f.x + 3 + k * 46, y - f.h + 3 + e * (26 * (1 - k * 0.9)) + k * 8 + Math.sin(t * 2.6 - k * 5 + f.s * 2) * 4.4 * k];
    shape(c, () => { for (let i = 0; i <= 8; i++) { const q = at(i / 8, 0); i ? c.lineTo(...q) : c.moveTo(...q); } for (let i = 8; i >= 0; i--) c.lineTo(...at(i / 8, 1)); c.closePath(); }, far(f.col, 0.24), 0.8, () => { for (let i = 0; i < 8; i += 2) { const a = at(i / 8, 0), b = at((i + 1) / 8, 1); c.fillStyle = `rgba(60,20,8,${0.12 + 0.05 * hash2(i, f.s)})`; c.fillRect(a[0], a[1] - 4, b[0] - a[0], 40); } });
  }
}
