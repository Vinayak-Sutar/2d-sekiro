import { input } from '../core/input';
import { sfx } from '../core/audio';
import { clamp } from '../core/math';
import { SLOTS, assign, inSlot, slotOf, spells } from '../skills/slots';
import { TINT, drawSpellIcon } from '../render/spellIcons';
import { drawPromptLine, glyph } from './prompts';

const FONT = '"Palatino Linotype", "Book Antiqua", Georgia, serif';
type Box = { x: number; y: number; w: number; h: number };
const inside = (b: Box, x: number, y: number) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

/**
 * The spell book: every spell there is, and the four slots they go in. The fight waits while it is open.
 * Move to a spell and press a slot's own button, or click (tap) the spell and then the slot.
 */
export class SpellBook {
  open = false;
  private at = 0;
  private closing = false;
  /** the slot just filled, and for how long it shines */
  private lit = [0, 0, 0, 0];
  private rows: Box[] = [];
  private slots: Box[] = [];
  private done: Box = { x: 0, y: 0, w: 0, h: 0 };
  private view = { w: 640, h: 360 };

  start() {
    this.open = true;
    this.closing = false;
    sfx.play('sheathe', 0.5);
    input.clearBuffers();
  }
  private close() {
    this.open = false;
    sfx.play('cloth', 0.8);
    input.clearBuffers();
  }

  step() {
    const all = spells();
    this.lit = this.lit.map((v) => Math.max(0, v - 1 / 30));
    if (this.closing || input.pressed('book') || input.pressed('pause')) { this.close(); return; }
    const d = (input.pressed('down') || input.pressed('right') ? 1 : 0) - (input.pressed('up') || input.pressed('left') ? 1 : 0);
    if (d) { this.at = (this.at + d + all.length) % all.length; sfx.play('cloth', 0.4); }
    SLOTS.forEach((s, i) => { if (input.pressed(s)) this.put(i); });
  }
  private put(i: number) {
    assign(i, spells()[this.at].id);
    this.lit[i] = 1;
    sfx.play('chime', 0.6);
  }

  /** A click or a tap, in page coordinates. */
  tap(px: number, py: number) {
    const s = window.innerHeight / this.view.h, x = (px - (window.innerWidth - this.view.w * s) / 2) / s, y = py / s;
    const row = this.rows.findIndex((b) => inside(b, x, y)), slot = this.slots.findIndex((b) => inside(b, x, y));
    if (row >= 0) { this.at = row; sfx.play('cloth', 0.4); }
    else if (slot >= 0) this.put(slot);
    else if (inside(this.done, x, y)) this.closing = true; // at the next step, so that the click does nothing else
  }

  draw(c: CanvasRenderingContext2D, viewW: number, viewH: number) {
    this.view = { w: viewW, h: viewH };
    const touch = input.lastDevice === 'touch', cx = viewW / 2, W = Math.min(viewW - 24, 470), x0 = cx - W / 2;
    const text = (s: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'left', font = 'italic') => {
      c.font = `${font} ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillStyle = col; c.fillText(s, x, y);
    };
    c.fillStyle = 'rgba(14,12,11,0.93)';
    c.fillRect(0, 0, viewW, viewH);
    text('Spells', x0, 32, 22, '#f3e7cc');

    // the four slots
    const sw = (W - 24) / 4;
    this.slots = SLOTS.map((s, i) => {
      const b = { x: x0 + i * (sw + 8), y: 42, w: sw, h: 56 }, def = inSlot(i), on = this.lit[i];
      c.fillStyle = `rgba(${Math.round(40 + 90 * on)},${Math.round(32 + 50 * on)},${Math.round(27 + 10 * on)},0.95)`;
      c.beginPath(); c.roundRect(b.x, b.y, b.w, b.h, 6); c.fill();
      c.strokeStyle = on > 0 ? '#ffd98c' : 'rgba(241,228,194,0.35)'; c.lineWidth = 1.2; c.stroke();
      drawSpellIcon(c, def.id, b.x + 21, b.y + 24, 13);
      text(def.name, b.x + b.w / 2, b.y + 50, 9, '#f1e4c2', 'center');
      if (touch) text(`Slot ${i + 1}`, b.x + b.w - 8, b.y + 18, 9, '#ffd98c', 'right');
      else drawPromptLine(c, b.x + b.w - (input.lastDevice === 'gamepad' ? 32 : 18), b.y + 17, `{${s}}`, 9, '#f1e4c2');
      return b;
    });

    // every spell
    const all = spells(), top = 108, h = Math.min(29, (viewH - top - 38) / all.length);
    this.at = clamp(this.at, 0, all.length - 1);
    this.rows = all.map((def, i) => {
      const b = { x: x0, y: top + i * h, w: W, h: h - 2 }, now = i === this.at, k = slotOf(def.id), mid = b.y + b.h / 2;
      c.fillStyle = now ? 'rgba(208,112,47,0.3)' : 'rgba(241,228,194,0.05)';
      c.beginPath(); c.roundRect(b.x, b.y, b.w, b.h, 4); c.fill();
      if (now) { c.strokeStyle = '#ffd98c'; c.lineWidth = 1; c.stroke(); }
      drawSpellIcon(c, def.id, b.x + 16, mid, 10);
      text(def.name, b.x + 33, mid - 1, 11.5, now ? '#ffd98c' : '#f1e4c2');
      text(def.about ?? '', b.x + 33, mid + 9, 8, 'rgba(233,217,180,0.8)');
      text(`${def.cost}`, b.x + W - 46, mid + 4, 11, '#5fe3e0', 'right', 'bold');
      if (k >= 0) { c.fillStyle = TINT[def.id] ?? '#f1e4c2'; c.beginPath(); c.arc(b.x + W - 20, mid, 8, 0, Math.PI * 2); c.fill(); text(`${k + 1}`, b.x + W - 20, mid + 3.6, 10, '#16120f', 'center', 'bold'); }
      return b;
    });

    this.done = { x: x0 + W - 62, y: 14, w: 62, h: 20 };
    c.fillStyle = 'rgba(194,53,43,0.85)'; c.beginPath(); c.roundRect(this.done.x, this.done.y, this.done.w, this.done.h, 6); c.fill();
    text('Done', this.done.x + 31, this.done.y + 14, 11, '#f7e6c6', 'center');
    const foot = viewH - 14;
    if (touch) text('tap a spell, then tap the slot it should go in', cx, foot, 10, '#e9d9b4', 'center');
    else if (input.lastDevice === 'gamepad') drawPromptLine(c, cx, foot, '{up} {down} choose a spell   ·   {s1*} {s2*} {s3*} {s4*} put it in that slot   ·   {book} done', 9.5, '#e9d9b4');
    else drawPromptLine(c, cx, foot, `{up} {down} choose a spell   ·   {s1} {s2} {s3} {s4} put it in that slot   ·   ${glyph('book')} or Esc: done`, 9.5, '#e9d9b4');
  }
}
