import { clamp } from '../core/math';
import { sfx } from '../core/audio';
import { input, type Action } from '../core/input';
import { T } from '../tuning';
import { Ring, TextPop } from '../render/fx';
import { casts } from '../skills/cast';
import { Dhalait } from '../enemies/dhalait';
import { Student } from '../enemies/student';
import type { Enemy } from '../enemies/enemy';
import { learned, letterAt, letters, type Mood } from '../npc/talk';
import type { Npc } from '../npc/npc';
import type { World } from '../world';
import { Demo } from './demo';

/**
 * Learning by doing, one move at a time:
 *   card  everything stands still. A card shows the move, played over and over, and the button for it. He reads as
 *         long as he likes, and presses a button when he has understood.
 *   do    the fight goes on, and he does it, against a partner who stands or strikes. In a fight nobody reads: there is
 *         one short line low on the screen, a sign over the fighters for what to press, and a word when it goes wrong.
 *   done  a breath, a remark from the teacher, and the next card.
 * What is taught, and every word of it, is in src/story/lessons.ts; this runs it.
 *
 * Things that happen in a fight are told to the lesson with `note`, from where they happen (World.resolveHits,
 * combat/damage, the partners), so a lesson can count any of them.
 */
export type Note = 'hit' | 'block' | 'perfect' | 'hurt' | 'break' | 'kill' | 'split' | 'worn' | 'spell';
export interface Say { say: string; mood?: Mood }
export interface Step {
  id: string;
  card: {
    title: string;
    /** the move, with its buttons */
    how: string;
    /** what it is for, in a line or two */
    why: string;
    /** the buttons that light up under the picture as they are pressed in it */
    keys: Action[];
  };
  /** the line that stays up while he practises */
  task: string;
  /** what he must do now that the partner's stance is broken, if that changes it */
  open?: string;
  /** what counts, and how often */
  count: Note; need: number;
  partner: 'student' | 'shield';
  /** the partner strikes, and a deflect opens him */
  strikes?: boolean; opens?: boolean;
  /** a ring shows the moment to press; and the blow is slowed, until he has the way of it */
  help?: boolean;
  /** a word over his head when these happen: two or three words, no more */
  on?: Partial<Record<Note, string>>;
  done: Say;
}
export interface Course { id: string; steps: Step[]; end: Say }

/** the instruction while he stands where the partner may not come */
const COME = 'Step up to him  {right}';
/** frames before the blow lands in which a tap deflects it: help slows exactly these */
const NOW = T.perfectParryFrames - 1;
/** steps a card is up before a press can put it away: one meant for the fight must not */
const HOLD_CARD = 28;
const GOOD: Note[] = ['hit', 'block', 'perfect', 'kill', 'split', 'spell', 'break'];

export class Lesson {
  at = 0;
  n = 0;
  phase: 'card' | 'do' | 'done' | 'end' = 'card';
  t = 0;
  /** what the teacher is saying (once a move is done; silent in a fight) */
  line: Say | null = null;
  shown = 0;
  private lineT = 0;
  /** 0 to 1: the card coming up, and the line he practises by */
  cardK = 0; open = 0;
  demo: Demo | null = null;
  /** frames since the last count, for the marigold that opens */
  popT = 99;
  /** steps the attack button has been held, for the bar that fills toward a thrust */
  heldT = 0;
  private missed = 0;
  private helping = false;
  partner: Enemy | null = null;
  private casts = casts.n;
  private leaving = false;
  private tapped = false;
  /** he has been driven back to the teacher's side, and has to come out again */
  away = false;

  constructor(readonly course: Course, readonly npc: Npc, readonly waves: boolean) { this.begin(); }

  get step1(): Step { return this.course.steps[this.at]; }
  get task(): string { return this.away ? COME : this.step1.open && this.partner?.state === 'broken' ? this.step1.open : this.step1.task; }
  get mood(): Mood { return this.line?.mood ?? 'calm'; }
  get speaking() { return !!this.line && this.shown < letters(this.line.say); }
  /** The fight stands still behind a card. */
  get still() { return this.phase === 'card' && !this.leaving; }
  /** the card can be put away now */
  get ready() { return this.phase === 'card' && this.t >= HOLD_CARD; }
  /** How far he is from his partner, with its sign, when that is too far to do anything; else 0. */
  far(w: World) {
    const e = this.partner;
    if (!e || this.phase !== 'do' || this.step1.count === 'spell') return 0;
    const d = e.cx - w.player.cx;
    return this.step1.strikes ? (this.apart(w) ? d : 0) : Math.abs(d) > 95 ? d : 0;
  }
  /** He stands by the teacher, where the partner may not come: no use swinging at him there. */
  private apart(w: World) { const e = this.partner; return !!e && e.leash !== null && e.state !== 'broken' && w.player.cx < e.leash - 40; }
  /** 1 to 0 over the last moments before a blow lands; null when none is near, or this is not about the moment. */
  get now(): number | null {
    const h = this.step1.help && this.phase === 'do' && this.partner instanceof Student ? this.partner.toHit : -1;
    return h >= 0 && h <= 30 ? h / 30 : null;
  }
  /** a tap at this moment is a deflect */
  get lit() { const k = this.now; return k !== null && k * 30 <= NOW; }

  private say(s: Say) { this.line = s; this.shown = 0; this.lineT = 0; }
  private begin() {
    this.n = 0; this.missed = 0; this.helping = !!this.step1.help; this.away = false;
    this.reopen();
  }
  /** The card again, from the start. */
  reopen() { if (this.phase === 'end') return; this.phase = 'card'; this.t = 0; this.cardK = 0; this.line = null; this.tapped = false; sfx.play('cloth', 0.7); }
  /** A click or a tap on the screen, while the card is up. */
  tap() { this.tapped = true; }

  /** Something happened in the fight. */
  note(n: Note, w: World) {
    if (this.phase !== 'do') return;
    const s = this.step1, word = s.on?.[n];
    if (word) w.fx.push(new TextPop(w.player.cx, w.player.y - 16, word, GOOD.includes(n) && n === s.count ? '#fff0c0' : '#ffb27a', 11, 1));
    if (n === s.count) {
      this.n++; this.popT = 0; this.missed = 0;
      sfx.play('coin', 0.8);
      if (this.n >= s.need) { this.phase = 'done'; this.t = 0; this.say(s.done); sfx.play('relic', 0.6); return; }
      this.helping = false; // (he has done it once: now at full speed)
    } else if (s.help && (n === 'hurt' || n === 'block') && ++this.missed >= 2) { this.helping = true; this.missed = 0; }
    if (n === 'worn') this.t = 0;
  }

  /** On to the next, whether or not this one was done. */
  skip() { if (this.phase === 'end') return; if (this.at < this.course.steps.length - 1) { this.at++; this.begin(); } else this.finish(); }
  private finish() { this.phase = 'end'; this.t = 0; this.say(this.course.end); learned(this.npc.id, `did:${this.course.id}`); }
  leave() { this.leaving = true; }

  /** While the card is up only this runs: nothing else in the world moves. */
  private read(w: World) {
    this.cardK = clamp(this.cardK + 1 / 14, 0, 1);
    this.open = 0;
    if (this.demo?.id !== this.step1.id) this.demo = new Demo(this.step1.id, w.player.body.look);
    this.demo.step();
    const go = this.tapped || input.pressed('jump') || input.pressed('attack') || input.pressed('hook'), skip = input.pressed('dash');
    this.tapped = false;
    input.quiet();
    if (!this.ready) return;
    if (go) { this.phase = 'do'; this.t = 0; sfx.play('wood', 0.5); } else if (skip) { sfx.play('cloth', 0.5); this.skip(); }
  }

  /** One step. False once it is over; the arena is then as it was before. */
  step(w: World): boolean {
    this.t++; this.lineT++; this.popT++;
    if (this.still) { this.read(w); return true; }
    this.cardK = clamp(this.cardK - 1 / 10, 0, 1);
    this.open = clamp(this.open + (this.leaving ? -1 : 1) / 14, 0, 1);
    if (this.leaving && this.open <= 0) { this.dismiss(w); w.lessonOver(this.waves); return false; }
    const p = w.player, line = this.line;
    if (line) {
      const full = letters(line.say), was = Math.floor(this.shown);
      this.shown = Math.min(full, this.shown + 0.9);
      const now = Math.floor(this.shown);
      if (now > was && now % 3 === 0 && /\S/.test(letterAt(line.say, now - 1))) sfx.play('voice', 0.8 * this.npc.voice);
      const read = this.shown >= full && this.lineT > full / 0.9 + 55;
      if (this.phase === 'done' && read && this.t > 80 && p.state !== 'deathblow' && p.state !== 'skill') { this.skip(); return true; }
      if (this.phase === 'end' && read && this.t > 110) this.leaving = true;
    }
    // no one is hurt for long at a lesson, and no spell is short of breath
    p.hp = Math.min(T.maxHp, p.hp + 0.7);
    if (p.hp < 45 && p.state !== 'dead') p.hp = 45;
    if (this.step1.count === 'spell') p.chakra = T.maxChakra;
    if (casts.n !== this.casts) { this.casts = casts.n; this.note('spell', w); }
    this.heldT = input.held('attack') ? this.heldT + 1 : 0;

    this.direct(w);
    if (this.now !== null) p.sinceWhiff = 999; // (an early tap does not narrow the window he is being shown)
    // the moment, held still for him: only while help is on, and only until he answers
    if (this.helping && this.lit && p.state !== 'parry' && p.state !== 'hurt') w.time.slowmo(0.16, 0.16);
    return true;
  }

  /** The partner: there, of the right kind, and doing what this step needs of him. */
  private direct(w: World) {
    const s = this.step1, kind = s.partner === 'shield' ? Dhalait : Student, here = !!this.partner && w.enemies.includes(this.partner);
    if (this.phase === 'end') { this.dismiss(w); return; }
    const spent = this.partner instanceof Dhalait && !this.partner.shield && this.phase === 'do'; // (cut to pieces, not split: he fetches another)
    if (!here || !(this.partner instanceof kind) || (spent && this.t > 90)) {
      if (this.phase === 'done') return;
      this.dismiss(w);
      const right = w.level.stage ? w.level.stage.right - 60 : w.map.pxW - 60, x = Math.min(right, Math.max(this.npc.x + 250, w.player.cx + 90));
      const e = new kind(x, this.npc.y);
      e.facing = -1; e.leash = this.npc.x + 75; e.still = true;
      if (e.state !== 'stance') e.setState('stance');
      w.enemies.push(e); this.partner = e; this.t = 0;
      w.particles.dust(x, e.feetY, 12); sfx.play('land', 0.6);
    }
    const e = this.partner!;
    e.still = !(this.phase === 'do' && s.strikes) || this.apart(w);
    this.away = this.phase === 'do' && !!s.strikes && this.apart(w);
    if (e instanceof Student) e.opens = !!s.opens && this.phase === 'do';
  }

  private dismiss(w: World) {
    const e = this.partner;
    if (e && w.enemies.includes(e)) {
      w.enemies = w.enemies.filter((q) => q !== e);
      w.particles.dust(e.cx, e.feetY, 16); w.fx.push(new Ring(e.cx, e.cy, 4, 34, 0.3, '#e9d9b4', 2)); sfx.play('puff', 0.7);
    }
    this.partner = null;
  }
}

