/** The scripted fighter that champions are measured with: presses the hero's own buttons, answering `threat()` as well as his level lets him. */
import { input } from '../src/core/input';

export const SKILL: Record<string, { perfect: number; block: number; jump: number; dodge: number }> = { master: { perfect: 0.95, block: 0.04, jump: 1, dodge: 1 }, good: { perfect: 0.7, block: 0.2, jump: 0.85, dodge: 0.75 }, first: { perfect: 0.4, block: 0.35, jump: 0.65, dodge: 0.5 } };
const MAX = 100, set = (a: string, on: boolean) => input.setTouch(a as never, on);
export class Duelist {
  plan = ''; was = 999; gap = 0; flasks = 0;
  private hold = 0; private jump = 0; private dash = 0; private tap = 0; private drink = 0;
  constructor(private level: string) {}
  /** the buttons for one step */
  press(p: any, e: any) {
    const k = SKILL[this.level]; let { plan, was, hold, jump, dash, tap, drink, flasks } = this;
    for (const a of ['left', 'right', 'attack', 'parry', 'jump', 'dash', 'heal']) set(a, false);
    const t = e.threat(), dx = e.cx - p.cx, gap = Math.abs(dx) - (e.w > 60 ? 50 : 0), face = Math.sign(dx) || 1, r = Math.random();
    if (t && (was === 999 || t.in > was + 1)) plan = t.answer === 'deflect' ? (r < k.perfect ? 'perfect' : r < k.perfect + k.block ? 'block' : 'hit') : t.answer === 'jump' ? (r < k.jump ? 'jump' : 'hit') : r < k.dodge ? t.answer : 'hit';
    was = t ? t.in : 999;
    const near = gap < 190;
    if (t && near && plan === 'perfect' && t.in <= 4 && hold <= 0) { p.facing = face; hold = 5; } else if (t && near && plan === 'block' && t.in <= 14) { p.facing = face; hold = 14; }
    if (t && near && plan === 'jump' && t.in === 10) jump = 16;
    if (t && near && (plan === 'stamp' || plan === 'dodge') && t.in === 9) dash = 3;
    if (hold > 0) { hold--; set('parry', true); }
    else if (jump > 0) { jump--; set('jump', true); }
    else if (dash > 0) { dash--; set('dash', true); set(face > 0 ? 'right' : 'left', true); }
    else if (drink > 0) { drink--; set('heal', drink > 40); if (t && t.in < 20) drink = 0; }
    else if (p.hp < MAX * 0.5 && flasks < 3 && !t && p.onGround && p.state === 'normal' && e.state !== 'broken') { set('heal', true); drink = 50; flasks++; }
    else if (!t || t.in > 26 || plan === 'hit') {
      if (gap > (e.state === 'broken' ? 40 : 48)) set(face > 0 ? 'right' : 'left', true); else if (p.facing !== face) set(face > 0 ? 'right' : 'left', true); else if (tap++ % 9 < 3) set('attack', true);
    }
    Object.assign(this, { plan, was, hold, jump, dash, tap, drink, flasks, gap });
  }
}
