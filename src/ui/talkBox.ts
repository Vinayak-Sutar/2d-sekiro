import { TAU, clamp, easeOutCubic } from '../core/math';
import { input } from '../core/input';
import { drawPromptLine, glyph } from './prompts';
import { words, type Talk, type Word } from '../npc/talk';
import type { Action } from '../core/input';

/**
 * The window for a conversation: a leaf from a palm-leaf book, two holes in it for the string, the way such books
 * were bound. Dark ink on a pale leaf reads in any light. The speaker looks out from a round at the left, his name on
 * a red tag; his answers are smaller leaves tied on above the right end, and only come out once the line is read.
 */
type C = CanvasRenderingContext2D;
export const FONT = '"Palatino Linotype", "Book Antiqua", Georgia, serif';
export const INK = '#2a1a10', RED = '#a5281a';
export const BOX_H = 78;

/** A long leaf: straight sides, ends worn round, the edge a little uneven. */
export function leaf(c: C, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y);
  const n = Math.max(2, Math.round(w / 70));
  for (let i = 1; i <= n; i++) { const a = x + r + ((w - 2 * r) * (i - 1)) / n, b = x + r + ((w - 2 * r) * i) / n; c.quadraticCurveTo((a + b) / 2, y + (i % 2 ? 0.9 : -0.7), b, y); }
  c.quadraticCurveTo(x + w, y + h * 0.1, x + w, y + h / 2); c.quadraticCurveTo(x + w, y + h * 0.9, x + w - r, y + h);
  for (let i = n; i >= 1; i--) { const a = x + r + ((w - 2 * r) * i) / n, b = x + r + ((w - 2 * r) * (i - 1)) / n; c.quadraticCurveTo((a + b) / 2, y + h + (i % 2 ? -0.7 : 0.9), b, y + h); }
  c.quadraticCurveTo(x, y + h * 0.9, x, y + h / 2); c.quadraticCurveTo(x, y + h * 0.1, x + r, y); c.closePath();
}

interface Laid { w: Word; x: number; line: number; text: string; width: number }
const laidOut = new Map<string, { words: Laid[]; lines: number }>();
/** Break the line into rows that fit. */
export function lay(c: C, say: string, width: number, size: number) {
  const id = `${say}|${width | 0}|${size}|${input.lastDevice}|${input.pads.brand}`;
  let v = laidOut.get(id);
  if (!v) {
    const out: Laid[] = []; let x = 0, line = 0;
    c.font = `${size}px ${FONT}`; const space = c.measureText(' ').width;
    for (const w of words(say)) {
      const text = w.key ? glyph(w.text as Action) : w.text;
      c.font = w.key ? `bold ${size * 0.8}px ${FONT}` : w.red ? `bold ${size}px ${FONT}` : `${size}px ${FONT}`;
      const width1 = c.measureText(text).width + (w.key ? size * 0.7 : 0);
      if (!w.glued && x > 0) x += space;
      if (x + width1 > width && x > 0) { x = 0; line++; }
      out.push({ w, x, line, text, width: width1 }); x += width1;
    }
    v = { words: out, lines: line + 1 };
    if (laidOut.size > 60) laidOut.clear();
    laidOut.set(id, v);
  }
  return v;
}

/** The words laid out, as many letters of them as have been said. */
export function write(c: C, L: { words: Laid[] }, x: number, y: number, size: number, gap: number, shown: number, ink = INK, red = RED) {
  let left = Math.floor(shown);
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  for (const q of L.words) {
    if (left <= 0) break;
    const qx = x + q.x, qy = y + q.line * gap;
    if (q.w.key) {
      const h = size * 1.15; c.fillStyle = INK; c.beginPath(); c.roundRect(qx, qy - h * 0.8, q.width, h, 3); c.fill();
      c.fillStyle = '#f7e6c6'; c.font = `bold ${size * 0.8}px ${FONT}`; c.fillText(q.text, qx + size * 0.35, qy - 0.6);
    } else { c.fillStyle = q.w.red ? red : ink; c.font = q.w.red ? `bold ${size}px ${FONT}` : `${size}px ${FONT}`; c.fillText(left >= q.w.n ? q.text : q.text.slice(0, left), qx, qy); }
    left -= q.w.n;
  }
}

export function drawTalk(c: C, talk: Talk, viewW: number, viewH: number) {
  const k = easeOutCubic(clamp(talk.open, 0, 1)), W = Math.min(viewW - 40, 500), x = (viewW - W) / 2 + 14, w = W - 14, y = viewH - 12 - BOX_H + (1 - k) * (BOX_H + 40);
  c.save();
  // the picture closes in: black above and below
  const bar = 20 * k; c.fillStyle = '#0b0807'; c.fillRect(0, 0, viewW, bar);
  const g = c.createLinearGradient(0, viewH - 130, 0, viewH); g.addColorStop(0, 'rgba(11,8,7,0)'); g.addColorStop(1, `rgba(11,8,7,${0.82 * k})`); c.fillStyle = g; c.fillRect(0, viewH - 130, viewW, 130);
  c.globalAlpha = Math.min(1, k * 1.6);

  // the leaf
  c.fillStyle = 'rgba(8,5,4,0.5)'; leaf(c, x + 2, y + 4, w, BOX_H, 9); c.fill();
  const lg = c.createLinearGradient(x, y, x, y + BOX_H); lg.addColorStop(0, '#f0dfb4'); lg.addColorStop(0.55, '#e6d09a'); lg.addColorStop(1, '#d2b576');
  leaf(c, x, y, w, BOX_H, 9); c.fillStyle = lg; c.fill();
  c.save(); leaf(c, x, y, w, BOX_H, 9); c.clip();
  c.strokeStyle = 'rgba(140,100,44,0.17)'; c.lineWidth = 0.7; // the grain of the leaf
  for (let i = 0; i < 13; i++) { const q = y + 4 + i * 6; c.beginPath(); c.moveTo(x, q); c.bezierCurveTo(x + w * 0.3, q + (i % 3) - 1, x + w * 0.7, q - (i % 2) * 1.6 + 1, x + w, q + 0.6); c.stroke(); }
  for (const [px, r] of [[x, 34], [x + w, 40]] as const) { const e = c.createRadialGradient(px, y + BOX_H * 0.6, 2, px, y + BOX_H * 0.6, r); e.addColorStop(0, 'rgba(112,66,22,0.5)'); e.addColorStop(1, 'rgba(112,66,22,0)'); c.fillStyle = e; c.fillRect(px - r, y, r * 2, BOX_H); } // worn at the ends
  c.restore();
  leaf(c, x, y, w, BOX_H, 9); c.strokeStyle = INK; c.lineWidth = 1.5; c.stroke();
  c.strokeStyle = 'rgba(165,40,26,0.7)'; c.lineWidth = 0.7; c.strokeRect(x + 7, y + 5.5, w - 14, BOX_H - 11);

  // the string through the right-hand hole
  const hx = x + w - 21, hy = y + 17;
  const hole = (px: number, py: number) => { c.fillStyle = '#1c110a'; c.beginPath(); c.arc(px, py, 3, 0, TAU); c.fill(); c.strokeStyle = 'rgba(120,70,26,0.8)'; c.lineWidth = 0.8; c.beginPath(); c.arc(px, py, 4.1, 0, TAU); c.stroke(); };
  hole(hx, hy);

  // who is speaking
  const px = x + 31, py = y + BOX_H / 2 - 8, R = 34;
  c.fillStyle = INK; c.beginPath(); c.arc(px, py, R + 2.4, 0, TAU); c.fill();
  c.save(); c.beginPath(); c.arc(px, py, R, 0, TAU); c.clip();
  const pg = c.createRadialGradient(px + 6, py - 12, 4, px, py, R * 1.2); pg.addColorStop(0, '#3f8a80'); pg.addColorStop(1, '#173a3c'); c.fillStyle = pg; c.fillRect(px - R, py - R, R * 2, R * 2);
  c.strokeStyle = 'rgba(240,223,180,0.16)'; c.lineWidth = 1; for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; c.beginPath(); c.moveTo(px + Math.cos(a) * 20, py + Math.sin(a) * 20); c.lineTo(px + Math.cos(a) * 40, py + Math.sin(a) * 40); c.stroke(); }
  c.translate(px - 2, py + 1); c.scale(1.62, 1.62); talk.npc.drawPortrait(c);
  c.restore();
  c.strokeStyle = '#c9963f'; c.lineWidth = 1.5; c.beginPath(); c.arc(px, py, R + 0.6, 0, TAU); c.stroke();
  // his name on a tag
  c.font = `bold 9.5px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle';
  const name = talk.npc.script.name, nw = c.measureText(name).width + 20, nx = x + 70, ny = y - 8;
  c.beginPath(); c.moveTo(nx, ny); c.lineTo(nx + nw, ny); c.lineTo(nx + nw - 5, ny + 8); c.lineTo(nx + nw, ny + 16); c.lineTo(nx, ny + 16); c.lineTo(nx + 5, ny + 8); c.closePath();
  c.fillStyle = RED; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke();
  c.fillStyle = '#fbeccb'; c.fillText(name, nx + 11, ny + 8.6);

  // the words
  const size = 13.5, tx = x + 76, ty = y + 26, tw = w - 76 - 40, L = lay(c, talk.line.say, tw, size), gap = L.lines > 3 ? 14.5 : 17.5;
  write(c, L, tx, ty, size, gap, talk.shown);
  // more to come
  if (talk.typed && !talk.asking) {
    const b = Math.sin(talk.t * 0.13) * 1.6, ax = x + w - 24, ay = y + BOX_H - 17 + b;
    c.fillStyle = RED; c.beginPath(); c.moveTo(ax - 5, ay - 4); c.lineTo(ax + 5, ay - 4); c.lineTo(ax, ay + 3.4); c.closePath(); c.fill();
  }

  // his answers
  talk.boxes = [];
  if (talk.asking) {
    const n = talk.answers.length, bh = 21, bw = Math.min(188, w * 0.42), bx0 = x + w - bw - 6;
    c.strokeStyle = '#7d2418'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx, y - 12 - n * (bh + 5) + 10); c.stroke(); // the string they are tied on
    talk.answers.forEach((a, i) => {
      const u = easeOutCubic(clamp((talk.askT - (n - 1 - i) * 3) / 11, 0, 1)), on = i === talk.pick, bx = bx0 - (on ? 9 : 0) + (1 - u) * 34, by = y - 14 - (n - i) * (bh + 5);
      talk.boxes.push({ x: bx0 - 9, y: by, w: bw + 9, h: bh });
      c.globalAlpha = u;
      c.fillStyle = 'rgba(8,5,4,0.45)'; leaf(c, bx + 1.5, by + 2.5, bw, bh, 5); c.fill();
      leaf(c, bx, by, bw, bh, 5); c.fillStyle = on ? '#fbeabf' : '#cbb27c'; c.fill(); c.strokeStyle = on ? RED : INK; c.lineWidth = on ? 1.7 : 1.1; c.stroke();
      if (on) { c.fillStyle = RED; c.beginPath(); c.moveTo(bx + 8, by + bh / 2 - 4); c.lineTo(bx + 14, by + bh / 2); c.lineTo(bx + 8, by + bh / 2 + 4); c.closePath(); c.fill(); }
      c.fillStyle = on ? INK : '#4c3520'; c.font = `${on ? 'bold ' : ''}11.5px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(a.text, bx + 20, by + bh / 2 + 0.8);
      c.fillStyle = '#1c110a'; c.beginPath(); c.arc(hx, by + bh / 2, 1.9, 0, TAU); c.fill();
    });
    c.globalAlpha = Math.min(1, k * 1.6);
  }
  // the buttons, small, under the leaf
  const touch = input.lastDevice === 'touch', hint = touch ? (talk.asking ? 'tap an answer' : 'tap to go on') : talk.asking ? '{up} {down} choose   ·   {jump} answer   ·   {dash} leave' : '{jump} go on   ·   {dash} leave';
  c.globalAlpha *= 0.85; drawPromptLine(c, x + w / 2 + 20, viewH - 5.4, hint, 6.5, '#e9d9b4');
  c.restore();
  c.textBaseline = 'alphabetic';
}
