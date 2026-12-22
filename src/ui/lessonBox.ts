import { TAU, clamp, easeOutCubic } from '../core/math';
import { input, type Action } from '../core/input';
import { T } from '../tuning';
import { drawPromptLine } from './prompts';
import { INK, RED, FONT, lay, leaf, write } from './talkBox';
import { letters } from '../npc/talk';
import type { Lesson } from '../lesson/lesson';
import type { World } from '../world';

/**
 * A lesson on the screen. Everything is in the lower half, where the fighters are and the eyes already rest:
 *   the card      large, with the move playing in it, its button, and what it is for; the fight waits behind it
 *   the line      while he practises: one short instruction under their feet, and a marigold for each time it was done
 *   the signs     over the hero's head, in the world: the button, whether to tap or hold it, and the moment to press
 */
type C = CanvasRenderingContext2D;
const PALE = '#ffe9c0';

function marigold(c: C, x: number, y: number, on: boolean, pop: number) {
  c.save(); c.translate(x, y); const s = 1.12 * (1 + 0.6 * pop); c.scale(s, s);
  if (!on) { c.strokeStyle = 'rgba(255,233,192,0.6)'; c.lineWidth = 1.1; c.beginPath(); c.arc(0, 0, 4, 0, TAU); c.stroke(); c.restore(); return; }
  for (const [n, r, w, col] of [[9, 4, 2.3, '#c8480f'], [7, 2.3, 2, '#f08a1c'], [1, 0, 1.9, '#ffc84a']] as [number, number, number, string][]) {
    c.fillStyle = col; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r; c.beginPath(); c.arc(Math.cos(a) * r, Math.sin(a) * r, w, 0, TAU); c.fill(); }
  }
  c.restore();
}

function portrait(c: C, l: Lesson, x: number, y: number, R: number) {
  c.fillStyle = INK; c.beginPath(); c.arc(x, y, R + 1.8, 0, TAU); c.fill();
  c.save(); c.beginPath(); c.arc(x, y, R, 0, TAU); c.clip(); c.fillStyle = '#2a6460'; c.fillRect(x - R, y - R, R * 2, R * 2); c.translate(x - 1, y + 0.6); c.scale(R / 21, R / 21); l.npc.drawPortrait(c); c.restore();
  c.strokeStyle = '#c9963f'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, R + 0.4, 0, TAU); c.stroke();
}

/** How wide a line with buttons in it comes out. */
function wide(c: C, text: string, size: number) { c.save(); c.globalAlpha = 0; const w = drawPromptLine(c, -4000, -4000, text, size, '#000'); c.restore(); return w; }
/** The largest size at which it fits. */
function fit(c: C, text: string, size: number, room: number) { while (size > 7.5 && wide(c, text, size) > room) size -= 0.5; return size; }

/** A button by itself, large: pressed in and glowing while `lit` is up. */
function button(c: C, x: number, y: number, a: Action, size: number, lit: number) {
  c.save(); c.translate(x, y);
  if (lit > 0) {
    const g = c.createRadialGradient(0, 0, 3, 0, 0, size * 2.3); g.addColorStop(0, `rgba(255,190,70,${0.85 * lit})`); g.addColorStop(1, 'rgba(255,170,40,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, size * 2.3, 0, TAU); c.fill();
  }
  const s = 1 - 0.13 * lit; c.scale(s, s); c.translate(0, 1.6 * lit);
  drawPromptLine(c, 0, 0, `{${a}}`, size, '#fff');
  c.restore();
}

function drawCard(c: C, l: Lesson, viewW: number, viewH: number) {
  const k = easeOutCubic(l.cardK); if (k <= 0) return;
  const s = l.step1, card = s.card, W = Math.min(viewW - 28, 520), H = 180, x = (viewW - W) / 2, y = viewH - 10 - H + (1 - k) * (H + 40);
  c.save();
  const shade = c.createLinearGradient(0, 0, 0, viewH); shade.addColorStop(0, `rgba(11,8,7,${0.28 * k})`); shade.addColorStop(1, `rgba(11,8,7,${0.72 * k})`);
  c.fillStyle = shade; c.fillRect(0, 0, viewW, viewH);
  c.fillStyle = 'rgba(8,5,4,0.5)'; leaf(c, x + 2, y + 4, W, H, 9); c.fill();
  const g = c.createLinearGradient(0, y, 0, y + H); g.addColorStop(0, '#f3e4bc'); g.addColorStop(1, '#dcc287');
  leaf(c, x, y, W, H, 9); c.fillStyle = g; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();

  // the move, being made
  const pw = Math.min(232, W * 0.46), ph = H - 26, px = x + 13, py = y + 13;
  l.demo?.draw(c, px, py, pw, ph);
  c.strokeStyle = INK; c.lineWidth = 1.8; c.beginPath(); c.roundRect(px, py, pw, ph, 5); c.stroke();
  c.strokeStyle = 'rgba(201,150,63,0.9)'; c.lineWidth = 0.9; c.beginPath(); c.roundRect(px + 2, py + 2, pw - 4, ph - 4, 4); c.stroke();
  if (l.demo) { // and its buttons, at the moment they are pressed
    const now = l.demo.now;
    c.save(); c.beginPath(); c.roundRect(px + 2, py + 2, pw - 4, ph - 4, 4); c.clip();
    card.keys.forEach((a, i) => {
      const bx = px + 44 + i * 76, by = py + 24; // (over the hero's side, clear of what the other holds up)
      if (now !== null && i === 0) { c.strokeStyle = 'rgba(42,26,16,0.75)'; c.lineWidth = 2; c.beginPath(); c.arc(bx, by, 16 + 24 * now, 0, TAU); c.stroke(); }
      button(c, bx, by, a, 14, l.demo!.lit[a] ?? 0);
    });
    c.restore();
  }

  // what to do, and what for
  const tx = px + pw + 16, tw = x + W - 14 - tx;
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.font = `bold 21px ${FONT}`; c.fillStyle = RED; c.fillText(card.title, tx, y + 32);
  const many = l.course.steps.length;
  if (many > 1) { const at = tx + c.measureText(card.title).width + 9; c.font = `italic 10.5px ${FONT}`; c.fillStyle = 'rgba(42,26,16,0.7)'; c.fillText(`${l.at + 1} of ${many}`, at, y + 31); }
  portrait(c, l, x + W - 27, y + 23, 17);
  c.strokeStyle = 'rgba(165,40,26,0.55)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(tx, y + 41); c.lineTo(x + W - 50, y + 41); c.stroke();
  const L = lay(c, card.how, tw, 14.5); write(c, L, tx, y + 62, 14.5, 19, letters(card.how));
  const M = lay(c, card.why, tw, 12.5); write(c, M, tx, y + 62 + L.lines * 19 + 3, 12.5, 15.5, letters(card.why));

  // and when he has understood
  const on = l.ready ? 1 : 0.35, beat = l.ready ? 0.5 + 0.5 * Math.sin(l.t * 0.1) : 0, touch = input.lastDevice === 'touch', go = touch ? 'Tap to try it' : '{jump}  Got it, let me try', by = y + H - 23;
  c.globalAlpha = on;
  const gs = fit(c, go, 13, tw - (touch ? 20 : 74)), gw = wide(c, go, gs) + 22;
  c.fillStyle = '#2f2019'; c.beginPath(); c.roundRect(tx, by - 12, gw, 24, 5); c.fill();
  c.strokeStyle = `rgba(240,170,60,${0.45 + 0.55 * beat})`; c.lineWidth = 1.6; c.stroke();
  drawPromptLine(c, tx + gw / 2, by, go, gs, PALE);
  if (!touch) { const q = '{dash}  Skip', w = wide(c, q, 9.5); drawPromptLine(c, x + W - 15 - w / 2, by, q, 9.5, 'rgba(42,26,16,0.85)'); }
  c.restore(); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
}

/** One dark strip under their feet: what to do now; or, when that is done, what the teacher says to it. */
function drawLine(c: C, l: Lesson, viewW: number, viewH: number) {
  const k = easeOutCubic(l.open); if (k <= 0) return;
  const s = l.step1, spell = s.count === 'spell' && input.lastDevice !== 'touch', line = l.line, need = l.phase === 'end' ? 0 : s.need, room = need * 14;
  c.save(); c.globalAlpha = k;
  const max = spell ? viewW - 338 : Math.min(400, viewW - 40), drop = (1 - k) * 40;
  if (line) {
    const size = 12.5, tw = Math.min(max - 62 - room, 290), L = lay(c, line.say, tw, size), W = 62 + tw + room, H = L.lines > 1 ? 40 : 30, x = spell ? viewW - 12 - W : (viewW - W) / 2, y = viewH - 10 - H + drop;
    c.fillStyle = l.phase === 'end' ? 'rgba(38,26,20,0.94)' : 'rgba(43,74,40,0.95)'; leaf(c, x, y, W, H, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 1.4; c.stroke();
    write(c, L, x + 48, y + (L.lines > 1 ? 17 : 19.5), size, 15, l.shown, '#fbeccb', '#ffb45a');
    for (let i = 0; i < need; i++) marigold(c, x + W - 14 - (need - 1 - i) * 14, y + H / 2, i < l.n, i === l.n - 1 ? Math.max(0, 1 - l.popT / 16) : 0);
    portrait(c, l, x + 20, y + H / 2 - 3, 21);
  } else {
    const size = fit(c, l.task, 15, max - 30 - room), W = wide(c, l.task, size) + 32 + room, H = 27, x = spell ? viewW - 12 - W : (viewW - W) / 2, y = viewH - 12 - H + drop;
    c.fillStyle = 'rgba(38,26,20,0.92)'; leaf(c, x, y, W, H, 6); c.fill(); c.strokeStyle = 'rgba(214,160,74,0.9)'; c.lineWidth = 1.3; c.stroke();
    drawPromptLine(c, x + (W - room) / 2, y + H / 2 + 0.5, l.task, size, PALE);
    for (let i = 0; i < need; i++) marigold(c, x + W - 13 - (need - 1 - i) * 14, y + H / 2, i < l.n, i === l.n - 1 ? Math.max(0, 1 - l.popT / 16) : 0);
  }
  // the spells, pointed at where they are
  if (spell && l.phase === 'do') {
    const pad = input.lastDevice === 'gamepad' ? 20 : 0, b = Math.sin(l.t * 0.13);
    for (let i = 0; i < 4; i++) { c.strokeStyle = `rgba(255,214,120,${0.55 + 0.4 * b})`; c.lineWidth = 2; c.beginPath(); c.arc(22 + pad + i * 29, viewH - 30, 13.6 + b, 0, TAU); c.stroke(); }
    const ax = 22 + pad + 1.5 * 29, ay = viewH - 60 + b * 3;
    c.beginPath(); c.moveTo(ax - 8, ay - 7); c.lineTo(ax, ay + 2); c.lineTo(ax + 8, ay - 7); c.lineJoin = 'round'; c.strokeStyle = 'rgba(22,14,10,0.85)'; c.lineWidth = 6.5; c.stroke(); c.strokeStyle = '#ffd98c'; c.lineWidth = 3.2; c.stroke();
  }
  c.restore(); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
}

export function drawLesson(c: C, l: Lesson, viewW: number, viewH: number) {
  if (l.cardK > 0) drawCard(c, l, viewW, viewH);
  if (l.phase !== 'card') drawLine(c, l, viewW, viewH);
}

/** A word under a sign, small and outlined. */
function under(c: C, x: number, y: number, text: string, col: string) {
  c.font = `italic bold 9px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.lineWidth = 2.8; c.strokeStyle = '#16120f'; c.strokeText(text, x, y); c.fillStyle = col; c.fillText(text, x, y);
}

/** Over the hero's head: which way to go, what to press, whether to tap or to hold, and when. */
export function drawLessonCue(c: C, w: World, l: Lesson, x: number, top: number) {
  if (l.phase !== 'do' || w.player.state === 'dead' || w.player.state === 'deathblow') return;
  const far = l.far(w), s = l.step1, y = top - 38, f = w.frame;
  c.save();
  if (far) {
    const d = Math.sign(far), b = Math.sin(f * 0.14) * 3, ax = x + d * (28 + b);
    button(c, x, y, d > 0 ? 'right' : 'left', 11, 0.3 + 0.3 * Math.sin(f * 0.14));
    c.lineJoin = 'round'; c.beginPath(); c.moveTo(ax - d * 6, y - 8); c.lineTo(ax + d * 5, y); c.lineTo(ax - d * 6, y + 8);
    c.strokeStyle = 'rgba(22,14,10,0.8)'; c.lineWidth = 6.5; c.stroke(); c.strokeStyle = '#ffd98c'; c.lineWidth = 3.2; c.stroke();
  } else if (s.open && l.partner?.state === 'broken') {
    button(c, x, y, 'attack', 13, f % 24 < 12 ? 1 : 0); under(c, x, y + 15, 'now!', '#ff9a7a');
  } else if (s.help) {
    const n = l.now, lit = l.lit;
    if (n !== null) {
      const r = 14 + 30 * n;
      c.globalAlpha = Math.min(1, (1 - n) * 3);
      c.lineWidth = 4.8; c.strokeStyle = 'rgba(22,14,10,0.75)'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
      c.lineWidth = 2.6; c.strokeStyle = lit ? '#fff6dc' : '#e2a53c'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
      button(c, x, y, 'parry', lit ? 13 : 11, lit ? 1 : 0);
      if (lit) under(c, x, y + 19, 'now!', '#fff0c0');
      else under(c, x, y + 17, 'wait', '#e8d2a4');
    }
  } else if (s.id === 'guard') {
    const held = w.player.state === 'parry';
    button(c, x, y, 'parry', 11.5, held ? 0.8 : 0.4 + 0.4 * Math.sin(f * 0.12)); under(c, x, y + 15, held ? 'keep holding' : 'hold', held ? '#c8f0b0' : '#ffe9c0');
  } else if (s.id === 'thrust') {
    const full = T.thrustHoldFrames + 4, k = clamp(l.heldT / full, 0, 1);
    button(c, x, y, 'attack', 11.5, l.heldT ? 1 : 0);
    c.fillStyle = 'rgba(22,14,10,0.85)'; c.beginPath(); c.roundRect(x - 22, y + 11, 44, 6, 3); c.fill();
    if (k > 0) { c.fillStyle = k >= 1 ? '#fff0c0' : '#e2a53c'; c.beginPath(); c.roundRect(x - 21, y + 12, 42 * k, 4, 2); c.fill(); }
    under(c, x, y + 25, k >= 1 ? 'let go!' : 'hold', k >= 1 ? '#fff0c0' : '#ffe9c0');
  } else if (s.id === 'cut') { button(c, x, y, 'attack', 11.5, f % 30 < 9 ? 1 : 0); under(c, x, y + 15, 'tap', '#ffe9c0'); }
  c.restore();
}
