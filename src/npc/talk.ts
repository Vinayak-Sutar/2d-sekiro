import { clamp } from '../core/math';
import { input } from '../core/input';
import { sfx } from '../core/audio';
import { T } from '../tuning';
import type { World } from '../world';
import type { Npc } from './npc';

/**
 * Conversations. What is said lives in src/story, one file to a person; this runs it.
 *
 * - A person has a list of openings. The first one whose `when` is true is used, so put the special ones (first
 *   meeting, he has just died) above the everyday ones.
 * - Text is typed out. One press finishes the line, the next goes on.
 * - Answers appear only once the question has been read, never beside it.
 * - In a line, {parry} becomes the button for it on whatever is being played with, and *word* is picked out in red.
 */
export type Mood = 'calm' | 'smug' | 'shocked' | 'sleepy' | 'crying' | 'laughing';
export interface Line { say: string; mood?: Mood }
export interface Answer {
  text: string;
  /** the part to go to; without one the talk ends */
  to?: string;
  when?: (f: Facts) => boolean;
  /** something that happens in the world as the talk closes (a sparring partner walks in) */
  then?: (w: World) => void;
}
export interface Part { lines: Line[]; ask?: Answer[]; to?: string }
export interface Opening { when?: (f: Facts) => boolean; part: string; once?: boolean }
export interface Script { name: string; role: string; openings: Opening[]; parts: Record<string, Part> }

/** What a person can know about him. */
export interface Facts {
  /** talks had with this person before now */
  met: number;
  /** since they last spoke */
  deaths: number; wins: number;
  /** health, 0 to 1 */
  health: number;
  /** has this part been heard already? */
  heard: (part: string) => boolean;
}

interface Memory { met: number; heard: string[]; deaths: number; wins: number }
const KEY = 'ink-ember-people';
function recall(id: string): Memory {
  const none: Memory = { met: 0, heard: [], deaths: 0, wins: 0 };
  try { return { ...none, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}')[id] ?? {}) }; } catch { return none; }
}
function remember(id: string, m: Memory) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), [id]: m })); } catch { /* private window */ }
}

/** He has learned something outside a talk (a lesson done): openings can ask for it with `heard`. */
export function learned(id: string, what: string) { const m = recall(id); if (!m.heard.includes(what)) { m.heard.push(what); remember(id, m); } }

/** letters a second, and how long the marks hold it up (in letters) */
const SPEED = 46, HOLD: Record<string, number> = { '.': 11, '!': 10, '?': 11, ',': 5, '…': 14, ':': 7 };
/** how far from the person he stands to talk */
const STAND = 50;

export class Talk {
  /** 0 to 1: the window coming up, and going down again */
  open = 0;
  private closing = false;
  part!: Part;
  at = 0;
  /** letters shown, and letters in all (key caps count as one) */
  shown = 0;
  private hold = 0;
  /** the answer under the cursor, and how long the answers have been up */
  pick = 0; askT = 0;
  answers: Answer[] = [];
  t = 0;
  private then: ((w: World) => void) | null = null;
  private tapped = false;
  /** where the answers were last drawn (view units), for a click or a tap */
  boxes: { x: number; y: number; w: number; h: number }[] = [];
  private mem: Memory;
  private facts: Facts;

  constructor(public npc: Npc, w: World, part?: string) {
    this.mem = recall(npc.id);
    const m = this.mem;
    this.facts = { met: m.met, deaths: Math.max(0, w.tally.deaths - (m.deaths > w.tally.deaths ? 0 : m.deaths)), wins: Math.max(0, w.tally.wins - (m.wins > w.tally.wins ? 0 : m.wins)), health: w.player.hp / T.maxHp, heard: (p) => m.heard.includes(p) };
    const first = npc.script.openings.find((o) => !(o.once && m.heard.includes(o.part)) && (o.when?.(this.facts) ?? true)) ?? npc.script.openings[npc.script.openings.length - 1];
    m.met++; m.deaths = w.tally.deaths; m.wins = w.tally.wins;
    this.enter(part ?? first.part);
    sfx.play('cloth', 0.8);
  }

  get line(): Line { return this.part.lines[this.at]; }
  get full() { return letters(this.line.say); }
  get typed() { return this.shown >= this.full; }
  get asking() { return this.answers.length > 0 && this.typed && this.at === this.part.lines.length - 1; }
  get speaking() { return !this.typed && this.open > 0.9 && this.hold <= 0; }

  private enter(id: string) {
    this.part = this.npc.script.parts[id];
    if (!this.part) throw new Error(`${this.npc.id}: no part called ${id}`);
    if (!this.mem.heard.includes(id)) this.mem.heard.push(id);
    this.at = 0; this.shown = 0; this.hold = 0; this.pick = 0; this.askT = 0;
    this.answers = (this.part.ask ?? []).filter((a) => a.when?.(this.facts) ?? true);
  }

  /** A click or a tap, in view units: on an answer it chooses it, anywhere else it goes on. */
  tap(x: number, y: number) {
    this.tapped = true;
    if (!this.asking) { this.next(); return; }
    const i = this.boxes.findIndex((b) => x >= b.x && x <= b.x + b.w && y >= b.y - 2 && y <= b.y + b.h + 2);
    if (i >= 0) { this.pick = i; this.next(); }
  }

  private next() {
    if (this.open < 0.6 || this.closing) return;
    if (!this.typed) { this.shown = this.full; return; }
    if (this.at < this.part.lines.length - 1) { this.at++; this.shown = 0; this.hold = 0; sfx.play('cloth', 0.35); return; }
    if (this.answers.length) {
      if (this.askT < 8) return; // (a press meant for the line above does not choose for him)
      const a = this.answers[this.pick];
      sfx.play('wood', 0.35);
      if (a.then) this.then = a.then;
      if (a.to) this.enter(a.to); else this.close();
      return;
    }
    if (this.part.to) this.enter(this.part.to); else this.close();
  }
  close() { if (!this.closing) { this.closing = true; sfx.play('cloth', 0.6); } }

  /** One step. False once it is over. */
  step(w: World): boolean {
    this.t++;
    this.open = clamp(this.open + (this.closing ? -1 : 1) / 16, 0, 1);
    if (this.closing && this.open <= 0) { remember(this.npc.id, this.mem); this.then?.(w); return false; }
    // the buttons
    const go = !this.tapped && (input.pressed('attack') || input.pressed('jump') || input.pressed('hook'));
    this.tapped = false;
    if (this.asking) {
      this.askT++;
      const d = (input.pressed('down') ? 1 : 0) - (input.pressed('up') ? 1 : 0), n = this.answers.length;
      if (d) { this.pick = (this.pick + d + n) % n; sfx.play('cloth', 0.35); }
    }
    if (go) this.next();
    else if (input.pressed('dash') || input.pressed('pause')) this.close();
    // the typing
    if (this.open > 0.9 && !this.closing && !this.typed) {
      if (this.hold > 0) this.hold -= SPEED / 60;
      else {
        const was = Math.floor(this.shown);
        this.shown = Math.min(this.full, this.shown + SPEED / 60);
        const now = Math.floor(this.shown);
        if (now > was) {
          const c = letterAt(this.line.say, now - 1);
          this.hold = HOLD[c] ?? 0;
          if (now % 3 === 0 && /\S/.test(c)) sfx.play('voice', this.npc.voice * (this.line.mood === 'shocked' ? 1.35 : this.line.mood === 'sleepy' ? 0.85 : 1));
        }
      }
    }
    this.place(w);
    return true;
  }

  /** He walks to where he can be spoken to, turns, and stands; every other button is let go. */
  private place(w: World) {
    const p = w.player, side = Math.sign(p.cx - this.npc.x) || -1, dx = this.npc.x + side * STAND - p.cx;
    input.quiet();
    if (this.t === 2 && !p.sheathed) input.press('sheathe'); // no blades at a lesson
    if (Math.abs(dx) > 5 && this.t < 90 && !this.closing) input.nudge(dx > 0 ? 'right' : 'left');
    else if (p.onGround) { p.vx *= 0.7; p.facing = -side as 1 | -1; }
  }
}

/** A line cut into words: plain, picked out, or a button. */
export interface Word { text: string; key?: boolean; red?: boolean; n: number; glued?: boolean }
const cut = new Map<string, Word[]>();
export function words(say: string): Word[] {
  let v = cut.get(say);
  if (!v) {
    v = [];
    let red = false;
    for (const chunk of say.split(' ')) {
      let first = true;
      for (const bit of chunk.split(/(\{\w+\}|\*)/)) {
        if (!bit) continue;
        if (bit === '*') { red = !red; continue; }
        const key = /^\{\w+\}$/.test(bit);
        v.push({ text: key ? bit.slice(1, -1) : bit, key, red, n: key ? 1 : bit.length, glued: !first });
        first = false;
      }
    }
    cut.set(say, v);
  }
  return v;
}
export const letters = (say: string) => words(say).reduce((n, w) => n + w.n, 0);
export function letterAt(say: string, i: number): string {
  for (const w of words(say)) { if (i < w.n) return w.key ? 'k' : w.text[i]; i -= w.n; }
  return '';
}
