import { approach } from '../core/math';
import { drawPromptLine } from '../ui/prompts';
import type { World } from '../world';
import type { Mood, Script } from './talk';

/** Someone who can be spoken to: how he is drawn, and what he does with himself while no one is speaking to him. */
export interface NpcLook {
  /** the whole person, feet at (0, 0), facing +x, as big as the hero */
  draw(c: CanvasRenderingContext2D, s: NpcState): void;
  /** head and shoulders for the window, about 40 units wide round (0, 0), facing +x */
  portrait(c: CanvasRenderingContext2D, s: NpcState): void;
  /** where the prompt hangs above him */
  top: number;
}
export interface NpcState { mood: Mood; t: number; /** 0 to 1: how far the mouth is open */ mouth: number; /** seconds in this mood */ since: number }
export interface NpcDef { id: string; script: Script; look: NpcLook; voice: number; /** nothing startles him: he is awake or he meditates */ serene?: boolean; /** not a person: it does not turn to look at him, and this is what the prompt says */ thing?: string }
export interface NpcSpawn { id: string; x: number; y: number; facing?: 1 | -1 }

const REACH = 66;

export class Npc {
  readonly id: string;
  readonly script: Script;
  readonly voice: number;
  private look: NpcLook;
  private serene: boolean;
  private thing?: string;
  x: number; y: number;
  facing: 1 | -1;
  state: NpcState = { mood: 'sleepy', t: Math.random() * 20, mouth: 0, since: 0 };
  private near1 = 0;
  private startled = 0;
  /** a lesson is going on */
  private busy = false;

  constructor(def: NpcDef, at: NpcSpawn) {
    this.id = def.id; this.script = def.script; this.look = def.look; this.voice = def.voice; this.serene = !!def.serene; this.thing = def.thing;
    this.x = at.x; this.y = at.y; this.facing = at.facing ?? 1;
  }

  near(p: { cx: number; y: number; h: number }) { return Math.abs(p.cx - this.x) < REACH && Math.abs(p.y + p.h - this.y) < 8; }

  update(w: World) {
    const s = this.state, p = w.player, talk = w.talk?.npc === this ? w.talk : null;
    this.busy = !!w.lesson;
    s.t += 1 / 60; s.since += 1 / 60;
    let mood: Mood = s.mood;
    if (talk) {
      mood = talk.line.mood ?? 'calm';
      s.mouth += ((talk.speaking ? 0.35 + 0.65 * Math.abs(Math.sin(s.t * 17) * Math.sin(s.t * 7.3 + 1)) : 0) - s.mouth) * 0.45;
    } else if (w.lesson?.npc === this) {
      mood = w.lesson.mood;
      s.mouth += ((w.lesson.speaking ? 0.35 + 0.65 * Math.abs(Math.sin(s.t * 17) * Math.sin(s.t * 7.3 + 1)) : 0) - s.mouth) * 0.45;
    } else {
      s.mouth *= 0.7;
      const d = Math.abs(p.cx - this.x), fight = w.enemies.some((e) => !e.dead && !e.passive && e.state !== 'idle' && Math.abs(e.cx - this.x) < 230);
      if (this.startled > 0) this.startled--;
      if (this.serene) mood = d < 170 ? 'calm' : s.since > 4 ? 'sleepy' : s.mood;
      else if (fight) mood = 'shocked';
      else if (s.mood === 'sleepy') { if (d < 105) { mood = 'shocked'; this.startled = 40; } } // caught napping
      else if (this.startled <= 0) mood = d < 260 ? 'calm' : s.since > 5 || s.mood === 'shocked' ? 'sleepy' : s.mood;
    }
    if (!this.thing && (talk || Math.abs(p.cx - this.x) < 200)) this.facing = p.cx < this.x ? -1 : 1;
    if (mood !== s.mood) { s.mood = mood; s.since = 0; }
    this.near1 = approach(this.near1, !w.talk && this.near(p) && p.state === 'normal' && (w.lesson ? w.canStop : !w.hunted) ? 1 : 0, 0.08);
  }

  draw(c: CanvasRenderingContext2D) {
    c.save(); c.translate(this.x, this.y); c.scale(this.facing, 1);
    this.look.draw(c, this.state);
    c.restore();
    if (this.near1 > 0.02) { c.save(); c.globalAlpha *= this.near1; drawPromptLine(c, this.x, this.y - this.look.top - 2 * this.near1, this.busy ? '{up}  stop the lesson' : `{up}  ${this.thing ?? 'talk'}`, 8, '#ffe9c0'); c.restore(); }
  }
  drawPortrait(c: CanvasRenderingContext2D) { this.look.portrait(c, this.state); }
}
