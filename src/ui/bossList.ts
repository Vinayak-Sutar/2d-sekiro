import { input } from '../core/input';
import { sfx } from '../core/audio';
import { clamp } from '../core/math';
import { BOSSES, BossStop } from '../level/bosses';
import { drawPromptLine } from './prompts';

const FONT = '"Palatino Linotype", "Book Antiqua", Georgia, serif';
type Box = { x: number; y: number; w: number; h: number };
const inside = (b: Box, x: number, y: number) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

/** Every boss, and straight into his ring. The game waits while it is open. */
export class BossList {
  open = false;
  private col = 0; private row = 0;
  private cards: { b: Box; col: number; row: number }[] = [];
  private done: Box = { x: 0, y: 0, w: 0, h: 0 };
  private view = { w: 640, h: 360 };
  /** chosen or put away by a click: done at the next step, so that the click does nothing else */
  private next: 'go' | 'close' | null = null;
  constructor(private go: (b: BossStop) => void) {}

  start() { this.open = true; this.next = null; sfx.play('sheathe', 0.5); input.clearBuffers(); }
  private close() { this.open = false; this.next = null; sfx.play('cloth', 0.8); input.clearBuffers(); }
  /** the Enter key */
  confirm() { this.next = 'go'; }

  step() {
    const pad = input.lastDevice === 'gamepad';
    if (this.next === 'go' || input.pressed('jump')) { const b = BOSSES[this.col].list[this.row]; this.close(); this.go(b); input.clearBuffers(); return; }
    if (this.next === 'close' || input.pressed('bosses') || input.pressed('pause') || (pad && (input.pressed('dash') || input.pressed('parry')))) { this.close(); return; }
    const dx = (input.pressed('right') ? 1 : 0) - (input.pressed('left') ? 1 : 0), dy = (input.pressed('down') ? 1 : 0) - (input.pressed('up') ? 1 : 0);
    if (!dx && !dy) return;
    this.col = (this.col + dx + BOSSES.length) % BOSSES.length;
    const n = BOSSES[this.col].list.length;
    this.row = dy ? (this.row + dy + n) % n : clamp(this.row, 0, n - 1);
    sfx.play('cloth', 0.4);
  }

  private at(px: number, py: number): [number, number] { const s = window.innerHeight / this.view.h; return [(px - (window.innerWidth - this.view.w * s) / 2) / s, py / s]; }
  /** A click or a tap, in page coordinates. */
  tap(px: number, py: number) {
    const [x, y] = this.at(px, py), hit = this.cards.find((c) => inside(c.b, x, y));
    if (hit) { this.col = hit.col; this.row = hit.row; this.next = 'go'; } else if (inside(this.done, x, y)) this.next = 'close';
  }
  /** The mouse has moved: what is under it is the one meant. */
  hover(px: number, py: number) {
    const [x, y] = this.at(px, py), hit = this.cards.find((c) => inside(c.b, x, y));
    if (hit) { this.col = hit.col; this.row = hit.row; }
  }

  draw(c: CanvasRenderingContext2D, viewW: number, viewH: number) {
    this.view = { w: viewW, h: viewH };
    const touch = input.lastDevice === 'touch', W = Math.min(viewW - 24, 600), x0 = (viewW - W) / 2, gap = 12, cw = (W - gap * 2) / 3, top = 68, h = 42;
    const text = (s: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'left') => { c.font = `italic ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillStyle = col; c.fillText(s, x, y); };
    c.fillStyle = 'rgba(14,12,11,0.93)'; c.fillRect(0, 0, viewW, viewH);
    text('Bosses', x0, 34, 22, '#f3e7cc');
    this.cards = [];
    BOSSES.forEach((g, col) => {
      const x = x0 + col * (cw + gap);
      text(g.head, x + 2, top - 9, 11, '#e8b04a');
      g.list.forEach((b, row) => {
        const box = { x, y: top + row * h, w: cw, h: h - 5 }, now = col === this.col && row === this.row;
        this.cards.push({ b: box, col, row });
        c.fillStyle = now ? 'rgba(208,112,47,0.34)' : 'rgba(241,228,194,0.06)'; c.beginPath(); c.roundRect(box.x, box.y, box.w, box.h, 5); c.fill();
        if (now) { c.strokeStyle = '#ffd98c'; c.lineWidth = 1.1; c.stroke(); }
        text(b.name, box.x + 10, box.y + 16, 13.5, now ? '#ffd98c' : '#f1e4c2');
        text(b.sub, box.x + 10, box.y + 29, 8.8, 'rgba(233,217,180,0.8)');
        for (let i = 0; i < b.lives; i++) { c.fillStyle = '#c2352b'; c.beginPath(); c.arc(box.x + box.w - 11 - i * 10, box.y + 12, 3.2, 0, Math.PI * 2); c.fill(); } // the deathblows he takes, as over his bar
      });
    });
    const x2 = x0 + 2 * (cw + gap) + 2, y2 = top + BOSSES[2].list.length * h + 18;
    ['Red dots: deathblows needed.', 'You start with everything full.', 'If you fall, you start again', 'in front of the same boss.'].forEach((s, i) => text(s, x2, y2 + i * 13, 9.5, 'rgba(233,217,180,0.75)'));
    this.done = { x: x0 + W - 62, y: 16, w: 62, h: 20 };
    c.fillStyle = 'rgba(194,53,43,0.85)'; c.beginPath(); c.roundRect(this.done.x, this.done.y, this.done.w, this.done.h, 6); c.fill();
    text('Close', this.done.x + 31, this.done.y + 14, 11, '#f7e6c6', 'center');
    const foot = viewH - 14;
    if (touch) text('tap a boss to fight', viewW / 2, foot, 10, '#e9d9b4', 'center');
    else drawPromptLine(c, viewW / 2, foot, input.lastDevice === 'gamepad' ? '{left} {right} {up} {down} choose   ·   {jump} fight   ·   {dash} close' : 'click a boss, or {up} {down} {left} {right} and {jump}   ·   {bosses} or Esc: close', 9.5, '#e9d9b4');
  }
}
