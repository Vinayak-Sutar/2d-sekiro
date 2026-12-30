/** The scripted fighter that champions are measured with: presses the hero's own buttons, answering `threat()` as well as his level lets him. */
import { input } from '../src/core/input';

export const SKILL: Record<string, { perfect: number; block: number; jump: number; mount: number; dodge: number }> = { master: { perfect: 0.95, block: 0.04, jump: 1, mount: 0.8, dodge: 1 }, good: { perfect: 0.7, block: 0.2, jump: 0.85, mount: 0.5, dodge: 0.75 }, first: { perfect: 0.4, block: 0.35, jump: 0.65, mount: 0.2, dodge: 0.5 },
  /** answers like `good`, but strikes a few blows and then keeps away for a while, as people do: what a foe gets back shows only against him */
  careful: { perfect: 0.7, block: 0.2, jump: 0.85, mount: 0.5, dodge: 0.75 } };
const MAX = 100, set = (a: string, on: boolean) => input.setTouch(a as never, on);
export class Duelist {
  plan = ''; was = 999; gap = 0; flasks = 0; /** jump counters done, and tried */ mounts = 0; tries = 0; private up = 0; private n = 0;
  private hold = 0; private jump = 0; private dash = 0; private tap = 0; private drink = 0;
  constructor(private level: string) {}
  /** the buttons for one step */
  press(p: any, e: any) {
    const k = SKILL[this.level]; let { plan, was, hold, jump, dash, tap, drink, flasks } = this;
    for (const a of ['left', 'right', 'attack', 'parry', 'jump', 'dash', 'heal']) set(a, false);
    const t = e.threat(), dx = e.cx - p.cx, gap = Math.abs(dx) - (e.w > 60 ? 50 : 0), face = Math.sign(dx) || 1, r = Math.random();
    if (t && (was === 999 || t.in > was + 1)) plan = t.answer === 'deflect' ? (r < k.perfect ? 'perfect' : r < k.perfect + k.block ? 'block' : 'hit') : t.answer === 'jump' ? (r < k.jump * k.mount ? 'mount' : r < k.jump ? 'jump' : 'hit') : r < k.dodge ? t.answer : 'hit';
    was = t ? t.in : 999;
    const near = gap < (e.throwing ? 280 : 190);
    if (t && near && plan === 'perfect' && t.in <= 4 && hold <= 0) { p.facing = face; hold = 5; } else if (t && near && plan === 'block' && t.in <= 14) { p.facing = face; hold = 14; }
    if (t && near && plan === 'jump' && t.in === 10) jump = 16;
    // onto him: up in good time, towards him all the way, and nothing else until he is off him again
    if (t && near && plan === 'mount' && p.onGround && this.up === 0 && t.in <= 26 && t.in > 4) { this.up = 1; this.tries++; }
    if (this.up > 0) {
      if (p.state === 'kick') { if (this.up < 1000) { this.up = 1000; this.mounts++; } } else if (this.up >= 1000 || (this.up > 24 && p.onGround) || this.up > 80) this.up = this.up >= 1000 && !p.onGround ? this.up : 0;
      if (this.up > 0) { this.up++; if (this.up < 1000) { set('jump', p.onGround ? this.up % 6 !== 0 : this.up < 40); set(face > 0 ? 'right' : 'left', true); } Object.assign(this, { plan, was, gap }); return; }
    }
    if (t && near && (plan === 'stamp' || plan === 'dodge') && t.in === 9) dash = 3;
    if (hold > 0) { hold--; set('parry', true); }
    else if (jump > 0) { jump--; set('jump', true); }
    else if (dash > 0) { dash--; set('dash', true); set((face > 0) !== /wring|squat/.test(e.blowName ?? '') ? 'right' : 'left', true); } // (out of the coils, not across them)
    else if (drink > 0) { drink--; set('heal', drink > 40); if (t && t.in < 20) drink = 0; }
    else if (p.hp < MAX * 0.5 && flasks < 3 && !t && p.onGround && p.state === 'normal' && e.state !== 'broken') { set('heal', true); drink = 50; flasks++; }
    else if (this.level === 'careful' && e.state !== 'broken' && ++this.n % 210 > 70) { if (gap < 110) set(face > 0 ? 'left' : 'right', true); else if (gap > 170) set(face > 0 ? 'right' : 'left', true); }
    else if (!t || t.in > 26 || plan === 'hit') {
      if (gap > (e.state === 'broken' ? 40 : 48)) set(face > 0 ? 'right' : 'left', true); else if (p.facing !== face) set(face > 0 ? 'right' : 'left', true); else if (tap++ % 9 < 3) set('attack', true);
    }
    Object.assign(this, { plan, was, hold, jump, dash, tap, drink, flasks, gap });
  }
}
