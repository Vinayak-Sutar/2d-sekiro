import { headName } from './heroes';
import { place } from '../render/places';
import { PERIL, nearestPeril, perilHints } from './perilCue';
import { input, Action } from '../core/input';
import { T } from '../tuning';
import { SLOTS, inSlot } from '../skills/slots';
import { TOOLS, flask, toolAt } from '../tools/pouch';
import { drawSpellIcon } from '../render/spellIcons';
import type { World } from '../world';

/**
 * On-screen touch controls for phones and tablets (landscape).
 *
 * Layout, from mobile action-game practice:
 * - **Left thumb: a floating stick.** Touch anywhere on the left half and the stick appears
 *   under the thumb; it re-centres if the thumb drags past the rim (no "lost the stick" moments).
 * - **Right thumb: a fan of face buttons around the bottom-right corner.** The most-used verbs
 *   (Strike, Deflect, Jump) are the largest and nearest the thumb's rest. Dash sits above Jump.
 *   The four spell slots ring above them and the four tools ring those; Heal and Sheathe sit over the stick. The fire
 *   pot is aimed by dragging from its button and thrown by letting go. The thumb can *roll* from one button to the next without
 *   lifting, which is how deflect → strike → deflect rhythms are played on glass.
 * - **Context cues** stand in for the missing physical feel: Dash pulses red when a marked thrust or
 *   grab is coming, Jump when a marked sweep is, Strike turns red for a
 *   Deathblow, and a ring around Deflect shows Sen's posture.
 * - Everything is inset by the device safe areas, sizes scale with the screen, and the
 *   controls hide when a keyboard or controller is used and return on the next touch.
 *
 * The overlay is its own canvas above the game, drawn in CSS pixels.
 */

type Btn = {
  id: string;
  action: Action;
  /** the verb in Devanagari */
  glyph: string;
  label: string;
  /** position relative to the bottom-right corner, in layout units */
  ux: number; uy: number; ur: number;
  /** left-side buttons anchor to the bottom-left corner instead */
  left?: boolean;
  /** one of the four tools (0 to 3), or the flask (4): it shows how many are left */
  tool?: number;
  /** one of the four spell slots: it shows whatever the player has put there */
  spell?: number;
  /** only shown (and pressable) while it means something: the hook, when a ring is in reach */
  contextual?: boolean;
  x: number; y: number; r: number;
  pointer: number | null;
  flash: number;
};

const BTNS: Omit<Btn, 'x' | 'y' | 'r' | 'pointer' | 'flash'>[] = [
  // Strike + Deflect on the outer column (thumb's resting spot), Jump + Dash on the inner one
  { id: 'attack', action: 'attack', glyph: 'वार', label: 'STRIKE', ux: -1.05, uy: -0.95, ur: 0.68 },
  { id: 'parry', action: 'parry', glyph: 'रोध', label: 'DEFLECT', ux: -0.85, uy: -2.4, ur: 0.6 },
  { id: 'jump', action: 'jump', glyph: 'कूद', label: 'JUMP', ux: -2.42, uy: -0.86, ur: 0.62 },
  { id: 'dash', action: 'dash', glyph: 'वेग', label: 'DASH', ux: -2.15, uy: -2.2, ur: 0.5 },
  ...([[-3.62, -2.3], [-2.95, -3.22], [-1.72, -3.62], [-0.62, -3.78]] as const).map(([ux, uy], i) => ({ id: SLOTS[i] as string, action: SLOTS[i] as Action, glyph: '', label: '', ux, uy, ur: 0.4, spell: i })),
  ...([[-4.68, -1.85], [-4.4, -3.08], [-3.52, -4.1], [-2.3, -4.5]] as const).map(([ux, uy], i) => ({ id: TOOLS[i] as string, action: TOOLS[i] as Action, glyph: '', label: '', ux, uy, ur: 0.37, tool: i })),
  { id: 'heal', action: 'heal', glyph: '', label: 'HEAL', ux: 0.85, uy: -3.4, ur: 0.42, left: true, tool: 4 },
  { id: 'sheathe', action: 'sheathe', glyph: 'म्यान', label: 'SHEATHE', ux: 1.95, uy: -3.3, ur: 0.36, left: true },
  // appears left of Jump when a hook ring is in reach: jump → hook is a thumb slide
  { id: 'hook', action: 'hook', glyph: 'पाश', label: 'HOOK', ux: -3.72, uy: -1.18, ur: 0.46, contextual: true },
];

const skillOf = (b: Btn) => (b.spell !== undefined ? inSlot(b.spell) : b.tool === 4 ? flask() : b.tool !== undefined ? toolAt(b.tool) : undefined);

type Settings = { size: number; opacity: number };
const STORE = 'ink-ember-touch';

/** The title screen's headwear label, in the middle between the two heroes. */
export const onHeadLabel = (x: number, y: number) => Math.abs(x - window.innerWidth / 2) < Math.max(70, window.innerHeight * 0.22) && y > window.innerHeight * 0.635 && y < window.innerHeight * 0.79;

/** The one above it, which opens the list of bosses. */
export const onBossLabel = (x: number, y: number) => Math.abs(x - window.innerWidth / 2) < Math.max(70, window.innerHeight * 0.22) && y > window.innerHeight * 0.565 && y <= window.innerHeight * 0.635;

/** And the one below it, for the place they fight in. */
export const onPlaceLabel = (x: number, y: number) => Math.abs(x - window.innerWidth / 2) < Math.max(70, window.innerHeight * 0.22) && y >= window.innerHeight * 0.79 && y < window.innerHeight * 0.92;

export class TouchControls {
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private btns: Btn[];
  private stick = { pointer: null as number | null, ox: 0, oy: 0, x: 0, y: 0, restX: 0, restY: 0, max: 50 };
  private w = 0; h = 0;
  private u = 56;
  private safe = { t: 0, r: 0, b: 0, l: 0 };
  private probe: HTMLDivElement;
  /** Shown while touch is the device in use. */
  private visible = false;
  private hookOn = false;
  private hookFade = 0;
  private fade = 0;
  private settings: Settings = { size: 1, opacity: 0.6 };
  private pauseBtns: { id: string; label: string; x: number; y: number; w: number; h: number }[] = [];
  private t = 0;

  constructor(private getWorld: () => World, private getMode: () => 'title' | 'play' | 'pause', private book: { readonly open: boolean; tap(x: number, y: number): void }) {
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { /* defaults */ }
    this.btns = BTNS.map((b) => ({ ...b, x: 0, y: 0, r: 0, pointer: null, flash: 0 }));
    this.cv = document.createElement('canvas');
    this.cv.id = 'touch';
    this.cv.dataset.touch = '1';
    Object.assign(this.cv.style, {
      position: 'fixed', inset: '0', width: '100vw', height: '100dvh', zIndex: '5',
      touchAction: 'none', pointerEvents: 'none', userSelect: 'none',
    } as Partial<CSSStyleDeclaration>);
    document.body.appendChild(this.cv);
    this.ctx = this.cv.getContext('2d')!;
    // read the safe-area insets through a probe element (CSS env() is not readable from JS directly)
    this.probe = document.createElement('div');
    Object.assign(this.probe.style, {
      position: 'fixed', inset: '0', visibility: 'hidden', pointerEvents: 'none',
      padding: 'env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)',
    } as Partial<CSSStyleDeclaration>);
    document.body.appendChild(this.probe);

    window.addEventListener('resize', () => this.layout());
    window.addEventListener('orientationchange', () => setTimeout(() => this.layout(), 200));
    this.layout();

    // any touch on the page switches touch mode on (also for touchscreen laptops)
    window.addEventListener('touchstart', () => this.show(), { passive: true });
    if (matchMedia('(pointer: coarse)').matches) this.show();

    const opts = { passive: false } as AddEventListenerOptions;
    this.cv.addEventListener('pointerdown', (e) => this.down(e), opts);
    this.cv.addEventListener('pointermove', (e) => this.move(e), opts);
    this.cv.addEventListener('pointerup', (e) => this.up(e), opts);
    this.cv.addEventListener('pointercancel', (e) => this.up(e), opts);
    this.cv.addEventListener('contextmenu', (e) => e.preventDefault());
    // losing focus (notification shade, app switch) must not leave a button stuck down
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });

    const loop = () => { this.draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  get active() { return this.visible; }

  private show() {
    if (!this.visible) {
      this.visible = true;
      this.cv.style.pointerEvents = 'auto';
      input.lastDevice = 'touch';
      input.lastTouchAt = performance.now();
      this.layout();
    }
  }
  private hide() {
    if (this.visible) { this.visible = false; this.cv.style.pointerEvents = 'none'; this.releaseAll(); }
  }

  private save() { try { localStorage.setItem(STORE, JSON.stringify(this.settings)); } catch { /* private mode */ } }

  // ───────────────────────────────────────────── layout
  private layout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.cv.width = Math.round(this.w * dpr); this.cv.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(this.probe);
    this.safe = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    // one layout unit ≈ a fingertip; scales with the short side of the screen, clamped for tablets
    const short = Math.min(this.w, this.h);
    this.u = Math.max(40, Math.min(74, short / 6.4)) * this.settings.size;
    const u = this.u;
    const R = { x: this.w - this.safe.r - 0.15 * u, y: this.h - this.safe.b - 0.12 * u };
    const L = { x: this.safe.l + 0.15 * u, y: this.h - this.safe.b - 0.12 * u };
    for (const b of this.btns) {
      const o = b.left ? L : R;
      b.x = o.x + b.ux * u; b.r = b.ur * u; b.y = Math.max(this.safe.t + b.r + 18, o.y + b.uy * u);
    }
    this.stick.max = 0.85 * u;
    this.stick.restX = L.x + 1.75 * u;
    this.stick.restY = L.y - 1.55 * u;
  }

  // ───────────────────────────────────────────── input
  private hit(x: number, y: number, slop = 1.22): Btn | null {
    let best: Btn | null = null, bd = Infinity;
    for (const b of this.btns) {
      if (b.contextual && !this.hookOn) continue;
      const d = Math.hypot(x - b.x, y - b.y) / b.r;
      if (d < slop && d < bd) { bd = d; best = b; }
    }
    return best;
  }

  private press(b: Btn, id: number) {
    b.pointer = id;
    b.flash = 1;
    if (b.action === 't4') input.touchAim = null;
    input.setTouch(b.action, true);
    if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(8);
  }
  private release(b: Btn) {
    b.pointer = null;
    if (!this.btns.some((o) => o !== b && o.pointer !== null && o.action === b.action)) input.setTouch(b.action, false);
  }
  private releaseAll() {
    for (const b of this.btns) b.pointer = null;
    this.stick.pointer = null;
    input.touchAim = null;
    input.releaseAllTouch();
  }

  private down(e: PointerEvent) {
    e.preventDefault(); // also stops the browser's synthetic mouse events
    this.show();
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* fine */ }
    const mode = this.getMode();
    const x = e.clientX, y = e.clientY;
    if (this.book.open) { this.book.tap(x, y); return; }
    const talk = mode === 'play' ? this.getWorld().talk : null;
    if (talk) { const cam = this.getWorld().camera, s = this.h / cam.viewH; this.releaseAll(); talk.tap((x - (this.w - cam.viewW * s) / 2) / s, y / s); return; }
    const lesson = mode === 'play' ? this.getWorld().lesson : null;
    if (lesson?.still && !this.inPauseBtn(x, y)) { this.releaseAll(); lesson.tap(); return; }
    if (mode === 'title') {
      const side: Action = onBossLabel(x, y) ? 'bosses' : onHeadLabel(x, y) ? 'down' : onPlaceLabel(x, y) ? 'hook' : x < this.w / 2 ? 'left' : 'right'; // a tap chooses a hero; a second tap on the same one begins
      input.setTouch(side, true);
      setTimeout(() => input.setTouch(side, false), 60);
      this.enterFullscreen();
      return;
    }
    // pause button (top-right) and the pause screen's own buttons
    if (this.inPauseBtn(x, y)) { input.setTouch('pause', true); setTimeout(() => input.setTouch('pause', false), 60); return; }
    if (mode === 'pause') { this.pauseTap(x, y); return; }
    const b = this.hit(x, y);
    if (b) { this.press(b, e.pointerId); return; }
    if (x < this.w * 0.5 && this.stick.pointer === null) {
      const m = this.stick.max;
      this.stick.pointer = e.pointerId;
      this.stick.ox = Math.max(this.safe.l + m * 0.6, Math.min(this.w * 0.5 - m, x));
      this.stick.oy = Math.max(this.safe.t + m * 1.2, Math.min(this.h - this.safe.b - m * 0.6, y));
      this.stick.x = x; this.stick.y = y;
      this.applyStick();
    }
  }

  private move(e: PointerEvent) {
    if (!this.visible) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    if (e.pointerId === this.stick.pointer) {
      this.stick.x = x; this.stick.y = y;
      // drag past the rim: the base follows, so direction changes stay instant
      const dx = x - this.stick.ox, dy = y - this.stick.oy, d = Math.hypot(dx, dy), m = this.stick.max;
      if (d > m * 1.25) { const k = (d - m * 1.25) / d; this.stick.ox += dx * k; this.stick.oy += dy * k; }
      this.applyStick();
      return;
    }
    // thumb rolling between face buttons
    const cur = this.btns.find((b) => b.pointer === e.pointerId);
    if (!cur) return;
    if (cur.action === 't4') { // the fire pot: pulling away from its button aims it
      const dx = (x - cur.x) / (this.u * 1.5), dy = (y - cur.y) / (this.u * 1.5), d = Math.hypot(dx, dy);
      input.touchAim = d < 0.2 ? null : { x: dx / Math.max(1, d), y: dy / Math.max(1, d) };
      return;
    }
    const stillOn = Math.hypot(x - cur.x, y - cur.y) < cur.r * 1.35;
    if (stillOn) return;
    const next = this.hit(x, y, 1.0);
    this.release(cur);
    if (next && next.pointer === null) this.press(next, e.pointerId);
  }

  private up(e: PointerEvent) {
    if (e.pointerId === this.stick.pointer) {
      this.stick.pointer = null;
      for (const a of ['left', 'right', 'up', 'down'] as Action[]) input.setTouch(a, false);
      return;
    }
    for (const b of this.btns) if (b.pointer === e.pointerId) this.release(b);
  }

  private applyStick() {
    const s = this.stick;
    const nx = (s.x - s.ox) / s.max, ny = (s.y - s.oy) / s.max;
    const mag = Math.hypot(nx, ny);
    const dz = 0.22;
    const ax = Math.abs(nx);
    const pulled = ny > 0.55 && ax < ny * 0.7; // pulled down, a little off straight: not a step
    input.setTouch('right', mag > dz && nx > 0.3 && !pulled);
    input.setTouch('left', mag > dz && nx < -0.3 && !pulled);
    // up/down need a clearer push so running is never mistaken for aiming
    input.setTouch('up', ny < -0.55 && -ny > ax * 0.75);
    input.setTouch('down', ny > 0.55 && ny > ax * 0.75);
  }

  private enterFullscreen() {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      if (!document.fullscreenElement && el.requestFullscreen) {
        el.requestFullscreen({ navigationUI: 'hide' }).then(() => {
          const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
          o.lock?.('landscape').catch(() => { /* iOS / desktop: not supported */ });
        }).catch(() => { /* not allowed: play windowed */ });
      } else el.webkitRequestFullscreen?.();
    } catch { /* iPhone Safari: no element fullscreen; Add to Home Screen gives a full-screen app */ }
  }

  // ───────────────────────────────────────────── pause screen controls
  private pauseRect() {
    const u = this.u;
    return { x: this.w - this.safe.r - 0.95 * u, y: this.safe.t + 0.25 * u, w: 0.7 * u, h: 0.7 * u };
  }
  private inPauseBtn(x: number, y: number) {
    const r = this.pauseRect(), pad = 10;
    return x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad;
  }
  private pauseTap(x: number, y: number) {
    for (const b of this.pauseBtns) {
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      if (b.id === 'resume') { input.setTouch('pause', true); setTimeout(() => input.setTouch('pause', false), 60); }
      if (b.id === 'hero') { input.setTouch('right', true); setTimeout(() => input.setTouch('right', false), 60); }
      if (b.id === 'head') { input.setTouch('down', true); setTimeout(() => input.setTouch('down', false), 60); }
      if (b.id === 'place') { input.setTouch('hook', true); setTimeout(() => input.setTouch('hook', false), 60); }
      if (b.id === 'book') { input.setTouch('book', true); setTimeout(() => input.setTouch('book', false), 60); }
      if (b.id === 'bosses') { input.setTouch('bosses', true); setTimeout(() => input.setTouch('bosses', false), 60); }
      if (b.id === 'size-') this.settings.size = Math.max(0.75, +(this.settings.size - 0.1).toFixed(2));
      if (b.id === 'size+') this.settings.size = Math.min(1.35, +(this.settings.size + 0.1).toFixed(2));
      if (b.id === 'op-') this.settings.opacity = Math.max(0.25, +(this.settings.opacity - 0.1).toFixed(2));
      if (b.id === 'op+') this.settings.opacity = Math.min(1, +(this.settings.opacity + 0.1).toFixed(2));
      if (b.id === 'fs') this.enterFullscreen();
      this.save();
      this.layout();
      if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(8);
    }
  }

  // ───────────────────────────────────────────── drawing
  private draw() {
    const ctx = this.ctx;
    this.t += 1 / 60;
    // keyboard/controller took over: fade the controls away
    if (this.visible && input.lastDevice !== 'touch' && performance.now() - input.lastTouchAt > 1500) this.hide();
    this.fade += ((this.visible ? 1 : 0) - this.fade) * 0.2;
    ctx.clearRect(0, 0, this.w, this.h);
    if (this.fade < 0.02) return;
    ctx.save();
    ctx.globalAlpha = this.fade;
    const portrait = this.h > this.w;
    if (portrait) { this.drawRotate(); ctx.restore(); return; }
    const mode = this.getMode();
    if (mode === 'title' || this.book.open) { ctx.restore(); return; }
    this.drawPauseBtn();
    if (mode === 'pause') { this.drawPauseMenu(); ctx.restore(); return; }
    const w = this.getWorld();
    if (w.talk || w.lesson?.still) { ctx.restore(); return; } // (a tap anywhere answers)
    this.drawStick();
    this.hookOn = !!w.player.hookTarget || w.player.state === 'grapple';
    this.hookFade += ((this.hookOn ? 1 : 0) - this.hookFade) * 0.25;
    for (const b of this.btns) {
      if (b.contextual && this.hookFade < 0.02) continue;
      this.drawBtn(b, w);
    }
    ctx.restore();
  }

  private drawRotate() {
    const ctx = this.ctx, cx = this.w / 2, cy = this.h / 2;
    ctx.fillStyle = 'rgba(14,12,11,0.94)';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.save();
    ctx.translate(cx, cy - 30);
    ctx.rotate(-Math.PI / 2 * (0.5 + 0.5 * Math.sin(this.t * 2)));
    ctx.strokeStyle = '#f1e4c2'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-22, -38, 44, 76, 7); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#f1e4c2';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'italic 20px "Palatino Linotype", Georgia, serif';
    ctx.fillText('Turn your phone sideways', cx, cy + 50);
    ctx.font = 'italic 13px "Palatino Linotype", Georgia, serif';
    ctx.fillStyle = 'rgba(241,228,194,0.7)';
    ctx.fillText('Ink & Ember is played in landscape', cx, cy + 76);
  }

  private drawPauseBtn() {
    const ctx = this.ctx, r = this.pauseRect();
    ctx.globalAlpha = this.fade * this.settings.opacity;
    ctx.fillStyle = 'rgba(14,12,11,0.55)';
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.fillStyle = '#f1e4c2';
    const bw = r.w * 0.14, bh = r.h * 0.44;
    ctx.fillRect(r.x + r.w * 0.33, r.y + (r.h - bh) / 2, bw, bh);
    ctx.fillRect(r.x + r.w * 0.53, r.y + (r.h - bh) / 2, bw, bh);
    ctx.globalAlpha = this.fade;
  }

  private drawPauseMenu() {
    const ctx = this.ctx, u = Math.max(40, Math.min(70, Math.min(this.w, this.h) / 6.4));
    // one compact row: [Buttons size − 100% +]   [Opacity − 60% +]
    const rows: [string, string, string][] = [
      ['Button size', 'size-', 'size+'],
      ['Opacity', 'op-', 'op+'],
    ];
    this.pauseBtns = [];
    const bw = u * 0.72, bh = u * 0.62;
    const groupW = u * 1.9 + bw * 2 + u * 0.95;
    const y = this.h - this.safe.b - 2 * (bh + 10) - 4;
    ctx.textBaseline = 'middle';
    rows.forEach(([label, minus, plus], i) => {
      const gx = this.w / 2 + (i === 0 ? -groupW - u * 0.2 : u * 0.2);
      ctx.fillStyle = 'rgba(241,228,194,0.85)';
      ctx.font = `italic ${Math.round(u * 0.27)}px "Palatino Linotype", Georgia, serif`;
      ctx.textAlign = 'left';
      ctx.fillText(label, gx, y + bh / 2);
      const val = i === 0 ? `${Math.round(this.settings.size * 100)}%` : `${Math.round(this.settings.opacity * 100)}%`;
      const bx = gx + u * 1.9;
      for (const [k, id, sym] of [[0, minus, '−'], [1, plus, '+']] as [number, string, string][]) {
        const x = bx + k * (bw + u * 0.95);
        this.pauseBtns.push({ id, label: sym, x, y, w: bw, h: bh });
        ctx.fillStyle = 'rgba(14,12,11,0.75)'; ctx.strokeStyle = 'rgba(241,228,194,0.6)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f1e4c2'; ctx.textAlign = 'center';
        ctx.font = `bold ${Math.round(u * 0.45)}px Georgia, serif`;
        ctx.fillText(sym, x + bw / 2, y + bh / 2 + 1);
      }
      ctx.font = `${Math.round(u * 0.26)}px Georgia, serif`;
      ctx.fillText(val, bx + bw + u * 0.475, y + bh / 2);
    });
    // resume + fullscreen
    const ry = y + bh + 10;
    const names: [string, string][] = [['resume', 'Resume'], ['book', 'Spells'], ['bosses', 'Bosses'], ['hero', 'Other hero'], ['head', headName()], ['place', place().name]];
    if (document.fullscreenEnabled && !document.fullscreenElement) names.push(['fs', 'Full screen']);
    const rw = Math.min(u * 2.6, (this.w - this.safe.l - this.safe.r - 24) / names.length - 12);
    const btns = names.map(([id, label], i): [string, string, number] => [id, label, this.w / 2 + (i - names.length / 2) * (rw + 12) + 6]);
    for (const [id, label, x] of btns) {
      this.pauseBtns.push({ id, label, x, y: ry, w: rw, h: bh });
      ctx.fillStyle = id === 'resume' ? 'rgba(194,53,43,0.85)' : 'rgba(14,12,11,0.75)';
      ctx.strokeStyle = 'rgba(241,228,194,0.6)';
      ctx.beginPath(); ctx.roundRect(x, ry, rw, bh, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f1e4c2'; ctx.textAlign = 'center';
      ctx.font = `italic ${Math.round(u * 0.34)}px "Palatino Linotype", Georgia, serif`;
      ctx.fillText(label, x + rw / 2, ry + bh / 2 + 1);
    }
  }

  private drawStick() {
    const ctx = this.ctx, s = this.stick, m = s.max;
    const live = s.pointer !== null;
    const ox = live ? s.ox : s.restX, oy = live ? s.oy : s.restY;
    let kx = ox, ky = oy;
    if (live) {
      const dx = s.x - s.ox, dy = s.y - s.oy, d = Math.hypot(dx, dy);
      const k = d > m ? m / d : 1;
      kx = ox + dx * k; ky = oy + dy * k;
    }
    const op = this.settings.opacity * (live ? 1 : 0.55);
    ctx.globalAlpha = this.fade * op;
    // base: an ink ring with four faint direction ticks
    ctx.fillStyle = 'rgba(14,12,11,0.35)';
    ctx.beginPath(); ctx.arc(ox, oy, m, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(241,228,194,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ox, oy, m, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(241,228,194,0.5)';
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const px = ox + Math.cos(a) * m * 0.78, py = oy + Math.sin(a) * m * 0.78;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a) * 6, py + Math.sin(a) * 6);
      ctx.lineTo(px + Math.cos(a + 2.4) * 5, py + Math.sin(a + 2.4) * 5);
      ctx.lineTo(px + Math.cos(a - 2.4) * 5, py + Math.sin(a - 2.4) * 5);
      ctx.fill();
    }
    // knob
    ctx.fillStyle = live ? 'rgba(241,228,194,0.85)' : 'rgba(241,228,194,0.45)';
    ctx.beginPath(); ctx.arc(kx, ky, m * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(14,12,11,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(kx, ky, m * 0.42, 0, Math.PI * 2); ctx.stroke();
    if (!live) {
      ctx.globalAlpha = this.fade * op;
      ctx.fillStyle = 'rgba(241,228,194,0.8)';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `italic ${Math.round(this.u * 0.2)}px "Palatino Linotype", Georgia, serif`;
      ctx.fillText('MOVE', ox, oy + m + this.u * 0.22);
    }
    ctx.globalAlpha = this.fade;
  }

  /** What this button means right now (the cue that replaces physical feel). */
  private cue(b: Btn, w: World): { color: string; text?: string; pulse: boolean; dim: boolean; ring?: number } {
    const p = w.player;
    const none = { color: '', pulse: false, dim: false };
    const peril = perilHints.on ? nearestPeril(w)?.perilous : null; // without the hints the buttons don't give the answer away
    switch (b.id) {
      case 'dash':
        if (peril === 'thrust') return { color: PERIL.thrust.color, text: 'MIKIRI', pulse: true, dim: false };
        if (peril === 'grab') return { color: PERIL.grab.color, text: 'DODGE', pulse: true, dim: false };
        return { ...none, dim: p.dashCD > 0, ring: p.dashCD > 0 ? 1 - p.dashCD / T.dashCooldownFrames : undefined };
      case 'jump':
        if (peril === 'sweep') return { color: PERIL.sweep.color, text: p.footholdBelow(w) ? 'LAND!' : 'JUMP!', pulse: true, dim: false };
        return none;
      case 'attack':
        if (p.findDeathblow(w)) return { color: '#ff3b26', text: 'DEATHBLOW', pulse: true, dim: false };
        if (p.findSilentKill(w)) return { color: '#ff3b26', text: 'SILENT KILL', pulse: true, dim: false };
        return none;
      case 'parry':
        return { ...none, ring: p.posture / T.senPostureMax };
      case 'hook':
        return p.hookTarget ? { color: '#e8b04a', pulse: true, dim: false } : none;
      case 'sheathe':
        return { ...none, text: p.sheathed ? 'DRAW' : 'SHEATHE' };
      default: {
        const def = skillOf(b);
        return { ...none, text: def?.hud?.toUpperCase(), dim: !!def && (def.stock !== undefined ? p.left(def) <= 0 : p.chakra < def.cost) };
      }
    }
  }

  private drawBtn(b: Btn, w: World) {
    const ctx = this.ctx;
    const FADE = this.fade * (b.contextual ? this.hookFade : 1);
    const held = b.pointer !== null;
    const c = this.cue(b, w);
    b.flash = Math.max(0, b.flash - 0.08);
    const pulse = c.pulse ? 0.5 + 0.5 * Math.sin(this.t * 12) : 0;
    const r = b.r * (held ? 0.93 : 1);
    const base = this.settings.opacity * (c.dim ? 0.5 : 1);
    ctx.globalAlpha = FADE * Math.min(1, base + (c.pulse ? 0.3 : 0));
    // body
    ctx.fillStyle = held ? 'rgba(241,228,194,0.42)' : 'rgba(14,12,11,0.45)';
    ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
    // brush rim (thicker on the low side, like a single ink stroke)
    ctx.strokeStyle = c.color || 'rgba(241,228,194,0.7)';
    ctx.lineWidth = c.color ? 3 + pulse * 2 : 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, r, -Math.PI * 0.95, Math.PI * 0.75); ctx.stroke();
    ctx.lineWidth = (c.color ? 2 : 1.2);
    ctx.beginPath(); ctx.arc(b.x, b.y, r, Math.PI * 0.8, Math.PI * 1.02); ctx.stroke();
    if (c.pulse) {
      ctx.globalAlpha = FADE * (0.5 - pulse * 0.4);
      ctx.strokeStyle = c.color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x, b.y, r * (1.12 + pulse * 0.18), 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = FADE * Math.min(1, base + 0.3);
    }
    // meter ring: Sen's posture around Deflect, cooldown around Dash
    if (c.ring !== undefined && c.ring > 0.01) {
      const k = Math.min(1, c.ring);
      ctx.strokeStyle = b.id === 'parry' ? (k > 0.75 ? '#ff4a2a' : k > 0.45 ? '#f0a23a' : '#e8c35a') : 'rgba(241,228,194,0.8)';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(b.x, b.y, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
    }
    // press flash
    if (b.flash > 0) {
      ctx.globalAlpha = FADE * b.flash * 0.5;
      ctx.fillStyle = '#fff6e0';
      ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = FADE * Math.min(1, base + (c.pulse ? 0.3 : 0));
    }
    // the word and its label
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = held ? '#16120f' : (c.color || '#f1e4c2');
    ctx.font = `bold ${Math.round(r * (b.ur < 0.45 ? 0.66 : 0.6))}px "Noto Serif Devanagari", "Kohinoor Devanagari", "Nirmala UI", Mangal, serif`;
    const own = skillOf(b);
    if (own) drawSpellIcon(ctx, own.id, b.x, b.y, r * 0.78);
    else ctx.fillText(b.glyph, b.x, b.y - r * (b.ur < 0.45 ? 0 : 0.12));
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const small = b.ur < 0.45;
    ctx.font = `bold ${Math.max(8, Math.round(small ? 9 : r * 0.24))}px "Palatino Linotype", Georgia, serif`;
    ctx.fillStyle = held && !small ? '#16120f' : 'rgba(241,228,194,0.85)';
    if (small) {
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(14,12,11,0.7)';
      ctx.strokeText(c.text ?? b.label, b.x, b.y + r + 8);
      ctx.fillText(c.text ?? b.label, b.x, b.y + r + 8);
    } else ctx.fillText(c.text ?? b.label, b.x, b.y + r * 0.52);
    // what the spell takes from the chakra bar, or how many of the tool are left
    const def = own;
    if (def) {
      ctx.font = 'bold 9px "Palatino Linotype", Georgia, serif';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(14,12,11,0.7)';
      const tool = def.stock !== undefined, n = !tool ? `${def.cost}` : w.dev.stock ? '∞' : `${w.player.left(def)}`;
      ctx.strokeText(n, b.x, b.y - r - 6);
      ctx.fillStyle = tool ? '#f7e6c6' : '#5fe3e0';
      ctx.fillText(n, b.x, b.y - r - 6);
    }
    ctx.globalAlpha = FADE;
  }
}
