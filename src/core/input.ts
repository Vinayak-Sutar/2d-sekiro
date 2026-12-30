import { Pads } from './gamepad';

/**
 * Action-based input: keyboard, mouse, touch and controllers (see gamepad.ts).
 *
 * - poll() runs every fixed step (even during hitstop) and records fresh presses.
 * - frame() runs on every drawn frame and only catches controller presses. In slow motion steps are far apart,
 *   and a quick tap could otherwise fall between two of them.
 * - tick() runs only when gameplay advances, ageing the press buffers.
 *   So a button tapped during a hitstop freeze is still buffered when the world resumes.
 */
export type Action =
  | 'left' | 'right' | 'up' | 'down'
  | 'jump' | 'attack' | 'parry' | 'dash' | 'skill' | 'heal'
  | 'ripple' | 'fang' | 's1' | 's2' | 's3' | 's4' | 'magic' | 't1' | 't2' | 't3' | 't4' | 'tools' | 'book' | 'hook' | 'sheathe'
  | 'pause' | 'debug' | 'bosses';

export const ACTIONS: Action[] = ['left', 'right', 'up', 'down', 'jump', 'attack', 'parry', 'dash', 'skill', 'heal', 'ripple', 'fang', 's1', 's2', 's3', 's4', 'magic', 't1', 't2', 't3', 't4', 'tools', 'book', 'hook', 'sheathe', 'pause', 'debug', 'bosses'];
export type Device = 'keyboard' | 'gamepad' | 'touch';

const KEYMAP: Record<string, Action> = {
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  Space: 'jump', KeyK: 'jump',
  KeyJ: 'attack', KeyX: 'attack',
  KeyL: 'parry', KeyC: 'parry',
  ShiftLeft: 'dash', ShiftRight: 'dash', Semicolon: 'dash', KeyV: 'dash',
  // the four spell slots (left hand stays on WASD, right hand on the mouse), and the two sword skills
  Digit1: 's1', Digit2: 's2', Digit3: 's3', Digit4: 's4', KeyQ: 's1',
  // the four tools; the knives also within reach of the left hand
  Digit5: 't1', Digit6: 't2', Digit7: 't3', Digit8: 't4', KeyG: 't1',
  KeyE: 'ripple', KeyR: 'fang',
  Tab: 'book',
  KeyB: 'bosses',
  KeyF: 'hook', KeyO: 'hook',
  KeyT: 'sheathe',
  // legacy: skill button + direction
  KeyI: 'skill',
  KeyZ: 'heal', KeyU: 'heal', KeyN: 'heal',
  Escape: 'pause', KeyP: 'pause',
  F1: 'debug', Backquote: 'debug',
};

/** Mouse buttons (MouseEvent.button): left = attack, right = parry. */
const MOUSEMAP: Record<number, Action> = { 0: 'attack', 2: 'parry' };

const mk = <V>(val: V) => Object.fromEntries(ACTIONS.map((a) => [a, val])) as Record<Action, V>;

/** Buttons that are not the player's: what the hero in a lesson's picture plays with. */
export class Hands {
  readonly down = mk(false); readonly pressedNow = mk(false); readonly releasedNow = mk(false); readonly age = mk(Infinity);
  /** exactly these are held in this step */
  set(hold: Action[]) {
    for (const a of ACTIONS) {
      const d = hold.includes(a), was = this.down[a];
      this.pressedNow[a] = d && !was; this.releasedNow[a] = !d && was; this.down[a] = d;
      if (d && !was) this.age[a] = 0;
    }
  }
  tick() { for (const a of ACTIONS) if (this.age[a] !== Infinity) this.age[a]++; }
}

export class Input {
  private lent = false;
  private keyCount = mk(0);
  private latched = new Set<Action>();
  private down = mk(false);
  private prev = mk(false);
  private pressedNow = mk(false);
  private releasedNow = mk(false);
  private age = mk(Infinity);
  private mouseHeld = new Set<number>();
  /** On-screen touch controls write here (see ui/touch.ts). */
  private touchDown = mk(false);
  /** where a thumb is dragging from a tool that is aimed, up to 1 long (see ui/touch.ts) */
  touchAim: { x: number; y: number } | null = null;
  /** the mouse on the page, and when it last moved */
  readonly mouse = { x: 0, y: 0, at: -1e9 };
  /** Browsers synthesise mouse events after a touch; ignore mouse input right after one. */
  lastTouchAt = -1e9;

  lastDevice: Device = 'keyboard';
  readonly pads = new Pads();
  private padPrev = mk(false);
  anyPressed = false;
  private onFirstGesture: (() => void) | null = null;

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      const a = KEYMAP[e.code];
      if (a) {
        e.preventDefault();
        if (!e.repeat) {
          this.keyCount[a]++;
          this.latched.add(a);
        }
      }
      if (!e.repeat) this.anyPressed = true;
      this.lastDevice = 'keyboard';
      this.onFirstGesture?.();
    });
    target.addEventListener('keyup', (e) => {
      const a = KEYMAP[e.code];
      if (a) {
        e.preventDefault();
        this.keyCount[a] = Math.max(0, this.keyCount[a] - 1);
      }
    });
    target.addEventListener('blur', () => {
      for (const a of ACTIONS) this.keyCount[a] = 0;
      this.mouseHeld.clear();
    });
    // Mouse: only clicks on the game canvas count (not the debug tuning panel).
    // mousedown/mouseup fire per button, so left+right chords work.
    target.addEventListener('mousedown', (e) => {
      this.onFirstGesture?.();
      if (!(e.target instanceof HTMLCanvasElement) || e.target.id !== 'game') return;
      if (performance.now() - this.lastTouchAt < 1000) return;
      e.preventDefault();
      this.anyPressed = true;
      this.lastDevice = 'keyboard';
      const a = MOUSEMAP[e.button];
      if (a && !this.mouseHeld.has(e.button)) {
        this.mouseHeld.add(e.button);
        this.keyCount[a]++;
        this.latched.add(a);
      }
    });
    target.addEventListener('mousemove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.at = performance.now(); });
    target.addEventListener('mouseup', (e) => {
      const a = MOUSEMAP[e.button];
      if (a && this.mouseHeld.delete(e.button)) this.keyCount[a] = Math.max(0, this.keyCount[a] - 1);
    });
    target.addEventListener('contextmenu', (e) => {
      if (e.target instanceof HTMLCanvasElement) e.preventDefault();
    });
  }

  /** Press or release an action from the on-screen touch controls. */
  setTouch(a: Action, down: boolean) {
    this.lastTouchAt = performance.now();
    this.lastDevice = 'touch';
    if (down && !this.touchDown[a]) { this.latched.add(a); this.anyPressed = true; }
    this.touchDown[a] = down;
  }
  releaseAllTouch() { for (const a of ACTIONS) this.touchDown[a] = false; }

  /** Called once on the first key/click so the audio context can start. */
  onGesture(fn: () => void) { this.onFirstGesture = fn; }

  /** Read the controllers and remember anything newly pressed until the next poll. */
  frame() {
    this.pads.sample();
    for (const a of ACTIONS) {
      const d = !!this.pads.down[a];
      if (d && !this.padPrev[a]) { this.latched.add(a); this.lastDevice = 'gamepad'; this.anyPressed = true; }
      this.padPrev[a] = d;
    }
  }

  poll() {
    this.frame();
    for (const a of ACTIONS) {
      const d = this.keyCount[a] > 0 || this.padPrev[a] || this.touchDown[a];
      const fresh = (d && !this.prev[a]) || this.latched.has(a);
      this.pressedNow[a] = fresh;
      this.releasedNow[a] = !d && this.prev[a];
      this.down[a] = d || this.latched.has(a);
      if (fresh) this.age[a] = 0;
      this.prev[a] = d;
    }
    this.latched.clear();
  }

  /** Advance buffer ages; call only on frames the world simulates. */
  tick() {
    for (const a of ACTIONS) if (this.age[a] !== Infinity) this.age[a]++;
  }

  /** Nothing is held or pressed for the rest of this step (a conversation has the buttons). */
  quiet() { for (const a of ACTIONS) { this.down[a] = this.pressedNow[a] = this.releasedNow[a] = false; this.age[a] = Infinity; } }
  /** Press something for him. */
  press(a: Action) { this.pressedNow[a] = true; this.age[a] = 0; }
  /** Hold something for this step on his behalf. */
  nudge(a: Action) { this.down[a] = true; }

  /** While `run` runs, every question about the buttons is answered by these hands; the player's own are untouched. */
  lend(h: Hands, run: () => void) {
    const { down, pressedNow, releasedNow, age } = this;
    this.down = h.down; this.pressedNow = h.pressedNow; this.releasedNow = h.releasedNow; this.age = h.age; this.lent = true;
    try { run(); } finally { this.down = down; this.pressedNow = pressedNow; this.releasedNow = releasedNow; this.age = age; this.lent = false; }
  }

  held(a: Action) { return this.down[a]; }
  pressed(a: Action) { return this.pressedNow[a]; }
  released(a: Action) { return this.releasedNow[a]; }
  /** True if `a` was pressed within the last `frames` simulated frames and not consumed. */
  buffered(a: Action, frames: number) { return this.age[a] <= frames; }
  consume(a: Action) { this.age[a] = Infinity; }
  clearBuffers() { for (const a of ACTIONS) this.age[a] = Infinity; }

  /** Aimed with the right stick, or with a thumb: a direction up to 1 long, or null when neither is pushed. */
  aim(): { x: number; y: number } | null { return this.lent ? null : this.lastDevice === 'touch' ? this.touchAim : this.lastDevice === 'gamepad' ? this.pads.aim : null; }

  moveX(): number { return (this.down.right ? 1 : 0) - (this.down.left ? 1 : 0); }
  moveY(): number { return (this.down.down ? 1 : 0) - (this.down.up ? 1 : 0); }

  rumble(ms: number, weak: number, strong: number) {
    if (this.lent) return;
    // phones: a short buzz (Android; iOS Safari has no vibration API)
    if (this.lastDevice === 'touch') {
      if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false && Math.max(weak, strong) >= 0.3) navigator.vibrate(Math.min(70, Math.round(ms * 0.35)));
      return;
    }
    if (this.lastDevice !== 'gamepad') return;
    const act = (this.pads.pad as unknown as { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } } | null)?.vibrationActuator;
    if (act && act.playEffect) {
      act.playEffect('dual-rumble', { duration: ms, weakMagnitude: weak, strongMagnitude: strong, startDelay: 0 }).catch(() => {});
    }
  }
}

export const input = new Input();
