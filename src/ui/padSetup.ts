import { input } from '../core/input';
import type { Action } from '../core/input';
import { WITH } from '../core/gamepad';
import { sfx } from '../core/audio';

const FONT = '"Palatino Linotype", "Book Antiqua", Georgia, serif';
const STEPS: [Action, string][] = [
  ['jump', 'Jump'], ['attack', 'Attack'], ['parry', 'Deflect · Guard'], ['dash', 'Dash'], ['heal', 'Heal'],
  ['hook', 'Grappling hook'], ['sheathe', 'Sheathe · draw'], ['book', 'Spell book'], ['pause', 'Pause'],
  ['magic', 'Spell button (held)'], ['s1', 'Spell + … slot 1'], ['s2', 'Spell + … slot 2'], ['s3', 'Spell + … slot 3'], ['s4', 'Spell + … slot 4'],
  ['tools', 'Tool button (held)'], ['t1', 'Tool + … throwing knives'], ['t2', 'Tool + … sleep dart'], ['t3', 'Tool + … smoke bomb'], ['t4', 'Tool + … fire pot'],
];

/** Controller setup: asks for one button after another. Opened with T (or the sheathe button) on the title or pause screen. */
export class PadSetup {
  open = false;
  private i = 0;
  private map: Partial<Record<Action, number>> = {};
  private note = '';

  start() {
    if (!input.pads.pad) { input.pads.notice = 'No controller yet: plug it in and press any button on it'; return; }
    this.open = true;
    this.i = 0;
    this.map = {};
    this.note = '';
    input.pads.capture = (b) => {
      // a skill may share its button with something else (it only answers while its trigger is held)
      const now = STEPS[this.i][0];
      const used = STEPS.find(([a]) => this.map[a] === b && (WITH[a] === WITH[now] || a === 'tools' || a === 'magic'));
      if (used) { this.note = `${input.pads.buttonName(b)} is already ${used[1].replace(/^.* \+ … /, '')}`; return; }
      this.map[STEPS[this.i][0]] = b;
      sfx.play('sheathe', 0.5);
      this.next();
    };
  }
  private next() {
    this.note = '';
    if (++this.i < STEPS.length) return;
    input.pads.save(Object.keys(this.map).length ? this.map : null);
    input.pads.notice = 'Controller buttons saved';
    this.close();
  }
  private close() { this.open = false; input.pads.capture = null; input.clearBuffers(); }

  /** Keyboard only: the controller's own buttons are being captured. */
  step() {
    if (!input.pads.pad || input.pressed('pause') || input.pressed('sheathe')) { this.close(); return; }
    if (input.pressed('jump')) this.next();
    else if (input.pressed('fang')) { input.pads.save(null); input.pads.notice = 'Controller buttons reset'; this.close(); }
  }

  draw(ctx: CanvasRenderingContext2D, viewW: number, viewH: number) {
    ctx.fillStyle = 'rgba(14,12,11,0.9)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.textBaseline = 'alphabetic';
    const text = (s: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'center') => {
      ctx.font = `italic ${size}px ${FONT}`; ctx.textAlign = align; ctx.fillStyle = col; ctx.fillText(s, x, y);
    };
    const cx = viewW / 2;
    text('Controller buttons', cx, 46, 24, '#f3e7cc');
    text(input.pads.name, cx, 64, 9, 'rgba(240,217,174,0.75)');
    STEPS.forEach(([a, label], k) => {
      const y = 80 + k * 10.9, now = k === this.i, b = this.map[a];
      if (now) { ctx.fillStyle = 'rgba(208,112,47,0.28)'; ctx.fillRect(cx - 150, y - 8.4, 300, 10.9); }
      text(label, cx - 140, y, 9.5, now ? '#ffd98c' : k < this.i ? '#e9d9b4' : 'rgba(233,217,180,0.45)', 'left');
      const shown = now ? 'press a button' : b !== undefined ? input.pads.buttonName(b) : k < this.i ? `${input.pads.labels(a).join(' / ') || '—'} (kept)` : '';
      text(shown, cx + 140, y, 9.5, now ? '#ffd98c' : '#e9d9b4', 'right');
    });
    if (this.note) text(this.note, cx, 297, 10, '#ff9a6a');
    text('the left stick always moves, the right one aims', cx, 313, 9, 'rgba(240,217,174,0.75)');
    text('on the keyboard:  Space skips one  ·  R back to defaults  ·  Esc cancels', cx, 332, 9, '#e9d9b4');
  }
}
