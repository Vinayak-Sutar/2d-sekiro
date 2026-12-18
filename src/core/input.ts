/**
 * Action-based input. Keyboard + Gamepad API (standard mapping).
 *
 * - poll() runs every fixed step (even during hitstop) and records fresh presses.
 * - tick() runs only when gameplay advances, ageing the press buffers.
 *   So a button tapped during a hitstop freeze is still buffered when the world resumes.
 */
export type Action =
  | 'left' | 'right' | 'up' | 'down'
  | 'jump' | 'attack' | 'parry' | 'dash' | 'skill' | 'heal'
  | 'ripple' | 'bolt' | 'fang' | 'hook'
  | 'pause' | 'debug';

export const ACTIONS: Action[] = ['left', 'right', 'up', 'down', 'jump', 'attack', 'parry', 'dash', 'skill', 'heal', 'ripple', 'bolt', 'fang', 'hook', 'pause', 'debug'];
export type Device = 'keyboard' | 'gamepad' | 'touch';

const KEYMAP: Record<string, Action> = {
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  Space: 'jump', KeyK: 'jump', KeyZ: 'jump',
  KeyJ: 'attack', KeyX: 'attack',
  KeyL: 'parry', KeyC: 'parry',
  ShiftLeft: 'dash', ShiftRight: 'dash', Semicolon: 'dash', KeyV: 'dash',
  // one key per skill (left hand stays on WASD, right hand on the mouse)
  KeyQ: 'bolt', KeyE: 'ripple', KeyR: 'fang', KeyF: 'heal',
  KeyG: 'hook', KeyO: 'hook',
  // legacy: skill button + direction
  KeyI: 'skill', KeyB: 'skill',
  KeyU: 'heal', KeyN: 'heal',
  Escape: 'pause', KeyP: 'pause',
  F1: 'debug', Backquote: 'debug',
};

/** Standard gamepad mapping button indices. */
/** Mouse buttons (MouseEvent.button): left = attack, right = parry. */
const MOUSEMAP: Record<number, Action> = { 0: 'attack', 2: 'parry' };

const PAD: Partial<Record<Action, number[]>> = {
  jump: [0],          // A / Cross
  dash: [1, 7],       // B / Circle, RT
  attack: [2],        // X / Square
  skill: [3],         // Y / Triangle
  heal: [4],          // LB / L1
  parry: [5],         // RB / R1
  hook: [6],          // LT / L2: the grappling hook
  debug: [8],         // Select / Share
  pause: [9],         // Start / Options
  up: [12], down: [13], left: [14], right: [15],
};

const mk = <V>(val: V) => Object.fromEntries(ACTIONS.map((a) => [a, val])) as Record<Action, V>;

export class Input {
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
  /** Browsers synthesise mouse events after a touch; ignore mouse input right after one. */
  lastTouchAt = -1e9;

  lastDevice: Device = 'keyboard';
  padId: string | null = null;
  padButtons: boolean[] = [];
  padAxes: number[] = [];
  anyPressed = false;
  private pad: Gamepad | null = null;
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

  poll() {
    const padDown = mk(false);
    this.pad = null;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (p && p.connected) { this.pad = p; break; }
    }
    if (this.pad) {
      const pad = this.pad;
      this.padId = pad.id;
      this.padButtons = pad.buttons.map((b) => b.pressed || b.value > 0.5);
      this.padAxes = pad.axes.slice(0, 4).map((x) => Math.round(x * 100) / 100);
      for (const a of ACTIONS) {
        const idx = PAD[a];
        if (!idx) continue;
        for (const i of idx) {
          const b = pad.buttons[i];
          if (b && (b.pressed || b.value > 0.5)) padDown[a] = true;
        }
      }
      const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
      if (ax < -0.45) padDown.left = true;
      if (ax > 0.45) padDown.right = true;
      if (ay < -0.5 && -ay > Math.abs(ax) * 0.6) padDown.up = true;
      if (ay > 0.5 && ay > Math.abs(ax) * 0.6) padDown.down = true;
      if (ACTIONS.some((a) => padDown[a] && !this.prev[a])) {
        this.lastDevice = 'gamepad';
        this.anyPressed = true;
      }
    } else {
      this.padId = null;
    }

    for (const a of ACTIONS) {
      const d = this.keyCount[a] > 0 || padDown[a] || this.touchDown[a];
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

  held(a: Action) { return this.down[a]; }
  pressed(a: Action) { return this.pressedNow[a]; }
  released(a: Action) { return this.releasedNow[a]; }
  /** True if `a` was pressed within the last `frames` simulated frames and not consumed. */
  buffered(a: Action, frames: number) { return this.age[a] <= frames; }
  consume(a: Action) { this.age[a] = Infinity; }
  clearBuffers() { for (const a of ACTIONS) this.age[a] = Infinity; }

  moveX(): number { return (this.down.right ? 1 : 0) - (this.down.left ? 1 : 0); }
  moveY(): number { return (this.down.down ? 1 : 0) - (this.down.up ? 1 : 0); }

  rumble(ms: number, weak: number, strong: number) {
    // phones: a short buzz (Android; iOS Safari has no vibration API)
    if (this.lastDevice === 'touch') {
      if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false && Math.max(weak, strong) >= 0.3) navigator.vibrate(Math.min(70, Math.round(ms * 0.35)));
      return;
    }
    const act = (this.pad as unknown as { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } } | null)?.vibrationActuator;
    if (act && act.playEffect) {
      act.playEffect('dual-rumble', { duration: ms, weakMagnitude: weak, strongMagnitude: strong, startDelay: 0 }).catch(() => {});
    }
  }
}

export const input = new Input();
