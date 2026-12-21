import type { Action } from './input';

/**
 * Controllers (Gamepad API): which one is in use, what its buttons mean, and what they are called.
 *
 * - The pad in use is the one last pressed, so an idle or phantom device never blocks the real one.
 * - Pads the browser knows ("standard" mapping) work at once. Others get the common DirectInput order as a first
 *   guess, and every pad can be given its own buttons (see ui/padSetup.ts), remembered by its id.
 * - Names on screen follow the make: Xbox, PlayStation or Nintendo, else button numbers.
 */
export type PadMap = Partial<Record<Action, number[]>>;
export type Brand = 'xbox' | 'playstation' | 'nintendo';

const STANDARD: PadMap = {
  jump: [0],          // A / Cross
  dash: [1],          // B / Circle
  attack: [5],        // RB / R1
  parry: [4],         // LB / L1
  heal: [13],         // d-pad down
  magic: [7],         // RT / R2, held: the face buttons become the four spell slots
  s1: [2], s2: [3], s3: [1], s4: [0], // with RT: X / Y / B / A, clockwise from the left
  tools: [6],         // LT / L2, held: they become the four tools
  t1: [2], t2: [3], t3: [1], t4: [0], // with LT: the same four (the right stick aims)
  hook: [3],          // Y / Triangle: the grappling hook
  book: [8],          // Select / Share: the spell book
  pause: [9],         // Start / Options
  sheathe: [11],      // R3: click the right stick
  // Free: X, d-pad up / left / right, and L3.
};
/** Where a d-pad reported as a hat is put among the buttons: up, down, left, right. */
const HAT = 32;
/** Pads the browser does not recognise: the order most of them use. Their d-pad is usually a hat on axis 9. */
const GENERIC: PadMap = { attack: [5], jump: [1], dash: [2], parry: [4], heal: [HAT + 1], magic: [7], s1: [0], s2: [3], s3: [2], s4: [1], tools: [6], t1: [0], t2: [3], t3: [2], t4: [1], hook: [3], book: [8], pause: [9], sheathe: [11] };
/** These only answer while the button named here is held. */
export const WITH: Partial<Record<Action, 'magic' | 'tools'>> = { s1: 'magic', s2: 'magic', s3: 'magic', s4: 'magic', t1: 'tools', t2: 'tools', t3: 'tools', t4: 'tools' };
export const SPELLS = Object.keys(WITH) as Action[];

const LABELS: Record<Brand, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Select', 'Start', 'L3', 'R3', 'D-pad ▲', 'D-pad ▼', 'D-pad ◀', 'D-pad ▶', 'Guide'],
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-pad ▲', 'D-pad ▼', 'D-pad ◀', 'D-pad ▶', 'PS', 'Pad'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', 'D-pad ▲', 'D-pad ▼', 'D-pad ◀', 'D-pad ▶', 'Home'],
};

const STORE = 'ink-ember-pads-2';
type Saved = Record<string, Partial<Record<Action, number>>>;
function load(): Saved { try { return JSON.parse(localStorage.getItem(STORE) || '{}') as Saved; } catch { return {}; } }

/**
 * Buttons saved by an earlier version. Once the left trigger was the hook and the right one held four skills; then the
 * left one held the spells and the right one two sword skills. Now right is spells and left is tools, so the two
 * triggers keep their places, and the four face buttons mean the same slot on both.
 */
function renewed(old: Partial<Record<Action, number>> | undefined): Partial<Record<Action, number>> | undefined {
  if (!old) return undefined;
  const own = { ...old } as Record<string, number>, had = (a: string, b: string) => { if (own[a] !== undefined && own[b] === undefined) own[b] = own[a]; };
  if (own.tools === undefined) {
    if (own.magic !== undefined) { own.tools = own.magic; delete own.magic; }
    else if (own.hook !== undefined) { own.tools = own.hook; delete own.hook; }
    had('skill', 'magic');
    had('bolt', 's1'); had('fang', 's2'); had('fire', 's3'); had('ripple', 's4');
    for (let i = 1; i <= 4; i++) had(`s${i}`, `t${i}`);
  }
  for (const a of Object.keys(own)) if (!(a in STANDARD)) delete own[a];
  return own as Partial<Record<Action, number>>;
}

/** A stick counts as pushed past ON, and as let go below OFF, so resting near the line never flickers. */
const ON = 0.45, OFF = 0.32, TRIGGER = 0.35;

interface Seen { id: string; btn: boolean[]; axes: number[]; awake: boolean; hat: boolean }

/** Eight steps from -1 (up) clockwise, and beyond 1 when let go. */
function readHat(v: number, btn: boolean[]) {
  while (btn.length < HAT + 4) btn.push(false);
  if (v < -1.05 || v > 1.05) return;
  const k = Math.round(((v + 1) / 2) * 7);
  btn[HAT] = k === 7 || k <= 1;
  btn[HAT + 1] = k >= 3 && k <= 5;
  btn[HAT + 2] = k >= 5;
  btn[HAT + 3] = k >= 1 && k <= 3;
}

export class Pads {
  pad: Gamepad | null = null;
  /** what the pad in use is holding down */
  down: Partial<Record<Action, boolean>> = {};
  buttons: boolean[] = [];
  axes: number[] = [];
  /** something to tell the player (shown by the game, then cleared) */
  notice: string | null = null;
  /** the pad in use was unplugged or switched off; the game clears it */
  lost = false;
  /** setup screen: raw button presses go here, and the game hears nothing */
  capture: ((button: number) => void) | null = null;
  /** in menus the d-pad moves the choice; in play it belongs to heal and the tools */
  menu = false;
  /** in the spell book the slots' buttons answer by themselves */
  book = false;
  /** buttons that went down while one of the triggers was held, and which: they stay skills until let go */
  private cast = new Map<number, 'magic' | 'tools'>();
  /** the right stick, up to 1 long; null near its middle */
  aim: { x: number; y: number } | null = null;
  private muted = false;
  private index = -1;
  private seen = new Map<number, Seen>();
  private map: PadMap = STANDARD;
  private saved = load();

  /** Read the hardware. Called at every step and every drawn frame, so short taps in slow motion are not lost. */
  sample() {
    let list: (Gamepad | null)[] = [];
    try { list = navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; } catch { /* blocked by the page's permissions */ }
    const live = list.filter((p): p is Gamepad => !!p && p.connected);
    for (const i of [...this.seen.keys()]) if (!live.some((p) => p.index === i)) this.seen.delete(i);

    let fresh: number[] = [], chosen = live.find((p) => p.index === this.index) ?? null;
    for (const p of live) {
      const btn = p.buttons.map((b) => b.pressed || b.value > TRIGGER);
      const s = this.seen.get(p.index);
      if (s?.hat) readHat(p.axes[9] ?? 9, btn);
      if (!s || s.id !== p.id) {
        this.seen.set(p.index, { id: p.id, btn, axes: [...p.axes], awake: p.mapping === 'standard', hat: false });
        continue;
      }
      const pressed = btn.map((b, i) => (b && !s.btn[i] ? i : -1)).filter((i) => i >= 0);
      // unknown devices may report axes stuck at one end until first touched: wait for a sign of life
      if (pressed.length || p.axes.some((a, i) => Math.abs(a - (s.axes[i] ?? 0)) > 0.3)) s.awake = true;
      s.btn = btn;
      if ((p.axes[9] ?? 0) > 1.05) s.hat = true; // only a d-pad reported as a hat rests outside -1..1
      if (pressed.length && p !== chosen) { chosen = p; fresh = []; }
      if (p === chosen) fresh = pressed;
    }
    chosen ??= live.find((p) => p.mapping === 'standard') ?? live.find((p) => this.seen.get(p.index)?.awake) ?? null;

    const had = this.pad;
    if (chosen && (!had || chosen.index !== this.index || chosen.id !== had.id)) {
      this.index = chosen.index;
      this.pad = chosen;
      this.remap();
      this.notice = this.known ? `Controller ready: ${this.name}` : `Controller found: ${this.name}`;
    } else if (!chosen && had) {
      this.notice = 'Controller disconnected';
      this.lost = true;
      this.index = -1;
    }
    this.pad = chosen;
    this.down = {};
    this.buttons = chosen ? this.seen.get(chosen.index)!.btn : [];
    this.axes = chosen ? chosen.axes.map((x) => Math.round(x * 100) / 100) : [];
    this.aim = null;
    if (!chosen) { this.stick = [false, false, false, false]; this.muted = false; return; }

    if (this.capture) {
      this.muted = true;
      if (fresh.length) this.capture(fresh[0]);
      return;
    }
    if (this.muted) { // coming back from setup: wait until the last button is let go
      if (this.buttons.some((b) => b)) return;
      this.muted = false;
    }
    this.readButtons(fresh, chosen.mapping === 'standard' ? 12 : HAT);
    if (this.seen.get(chosen.index)!.awake) { this.readStick(chosen); this.readAim(chosen); }
  }

  /**
   * A face button means what it meant when it went down. Pressed while a trigger is held it is a skill or a spell and
   * stays one until let go, even if the trigger is released first; pressed before, it stays a jump or a dash.
   */
  private readButtons(fresh: number[], dpad: number) {
    const m = this.map, on = (i: number) => this.buttons[i], d = this.down;
    const faces = new Set([0, 1, 2, 3, ...SPELLS.flatMap((a) => m[a] ?? [])]);
    for (const a of ['attack', 'parry'] as Action[]) for (const i of m[a] ?? []) if (!SPELLS.some((s) => m[s]?.includes(i))) faces.delete(i); // a fight is never blocked by the trigger
    for (const i of [...this.cast.keys()]) if (!on(i)) this.cast.delete(i);
    const by = this.book || (!this.menu && m.magic?.some(on)) ? 'magic' : !this.menu && m.tools?.some(on) ? 'tools' : null;
    if (by) for (const i of fresh) if (faces.has(i)) this.cast.set(i, by);
    for (const a of Object.keys(m) as Action[]) {
      if (m[a]!.some((i) => on(i) && this.cast.get(i) === WITH[a])) d[a] = true;
    }
    if (this.menu) (['up', 'down', 'left', 'right'] as Action[]).forEach((a, k) => { if (on(dpad + k)) d[a] = true; });
  }

  private stick = [false, false, false, false]; // left, right, up, down
  private readStick(p: Gamepad) {
    const x = p.axes[0] ?? 0, y = p.axes[1] ?? 0, ax = Math.abs(x), ay = Math.abs(y), was = this.stick;
    const past = (v: number, i: number) => v > (was[i] ? OFF : ON);
    const up = past(-y, 2) && ay > ax * 0.6, down = past(y, 3) && ay > ax * 0.6;
    const pulled = down && ax < ay * 0.7; // pulled down, a little off straight: not a step
    const left = past(-x, 0) && !pulled, right = past(x, 1) && !pulled;
    this.stick = [left, right, up, down];
    const d = this.down;
    if (left) d.left = true;
    if (right) d.right = true;
    if (up) d.up = true;
    if (down) d.down = true;
  }

  /** The right stick: axes 2 and 3 where the browser knows the pad, else usually 2 and 5. */
  private readAim(p: Gamepad) {
    const x = p.axes[2] ?? 0, y = p.axes[p.mapping !== 'standard' && p.axes.length > 5 ? 5 : 3] ?? 0, d = Math.hypot(x, y);
    this.aim = d < 0.24 ? null : { x: x / Math.max(1, d), y: y / Math.max(1, d) };
  }

  // ───────────────────────────────────────────── names and setup
  get name(): string {
    const n = (this.pad?.id ?? '').replace(/\s*\((?:XInput|STANDARD|Vendor).*$/i, '').replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '').trim();
    return n.length > 34 ? `${n.slice(0, 33)}…` : n || 'controller';
  }
  get brand(): Brand {
    const id = this.pad?.id ?? '';
    if (/054c|dualshock|dualsense|playstation|\bps[345]\b/i.test(id)) return 'playstation';
    if (/057e|nintendo|joy-?con|switch/i.test(id)) return 'nintendo';
    return 'xbox';
  }
  /** Do we know what its buttons are (recognised by the browser, or set up by the player)? */
  get known() { return !this.pad || this.pad.mapping === 'standard' || !!this.saved[this.pad.id]; }

  buttonName(i: number): string {
    if (i >= HAT) return LABELS.xbox[12 + i - HAT];
    if (this.pad && this.pad.mapping !== 'standard') return `#${i + 1}`;
    return LABELS[this.brand][i] ?? `#${i + 1}`;
  }
  /** The buttons that do `a`, as they are printed on this pad. */
  labels(a: Action): string[] { return (this.map[a] ?? []).map((i) => this.buttonName(i)); }

  private remap() {
    const base = !this.pad || this.pad.mapping === 'standard' ? STANDARD : GENERIC;
    const own = this.pad ? renewed(this.saved[this.pad.id]) : undefined;
    this.map = { ...base };
    if (!own) return;
    const taken = new Set((Object.keys(own) as Action[]).filter((a) => !SPELLS.includes(a)).map((a) => own[a]!));
    for (const a of Object.keys(base) as Action[]) if (!SPELLS.includes(a)) this.map[a] = base[a]!.filter((i) => !taken.has(i));
    for (const a of Object.keys(own) as Action[]) this.map[a] = [own[a]!];
  }
  /** Keep these buttons for the pad in use; null goes back to its defaults. */
  save(own: Partial<Record<Action, number>> | null) {
    if (!this.pad) return;
    if (own) this.saved[this.pad.id] = own; else delete this.saved[this.pad.id];
    try { localStorage.setItem(STORE, JSON.stringify(this.saved)); } catch { /* private mode */ }
    this.remap();
  }
}
