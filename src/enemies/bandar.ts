import { Vec, clamp, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import type { Hitbox } from '../combat/hitbox';
import { TextPop } from '../render/fx';
import { capsule, circle, ellipse, smoothClosed, tube } from '../character/shapes';
import { fillWith, line } from '../character/warrior';
import type { World } from '../world';
import type { Col } from './enemy';
import { Critter, ramp } from './critter';

/**
 * Bandar, the ship's monkey: red scarf, one earring, and quick fingers. It has no quarrel with him. It wants his purse.
 *
 *   - It sits up, wriggles, and jumps for his belt. Deflect it and it goes heels over head, and drops what it had on it.
 *   - If it gets the purse, it runs. Catch it before it finds something to climb, and everything it took comes back, and
 *     some of what it took from others.
 * It is never killed: struck, it lets go of everything and is off, screaming.
 */
const LEAP = 30, OVER = 62;
export class Bandar extends Critter {
  loot = 0; private tail: Vec[] = Array.from({ length: 7 }, () => ({ x: 0, y: 0 })); private run = 0; private wall = 0; private got = false; private climb = 0; private spilt = false;
  constructor(x: number, y: number) { super(x, y, 18, 26, 1); this.name = 'Bandar'; this.killName = 'bandar'; this.bleeds = false; this.chakraDrop = 5; }
  onPoiseBreak() { this.setState('flinch'); }
  private spill(w: World, n: number) { if (n > 0) w.loot.spill(this.cx, this.cy, n); }
  onParried(w: World, _hb?: Hitbox) { this.spill(w, 5); sfx.play('squeak', 1.2); this.vx = -this.facing * 150; this.vy = -190; this.setState('tumble'); }
  update(w: World) {
    super.update(w); if (!this.dead) return;
    if (!this.spilt) { this.spilt = true; sfx.play('squeak', 1.3); this.spill(w, this.loot ? this.loot + Math.max(4, Math.round(this.loot * 0.5)) : 4); if (this.loot) w.fx.push(new TextPop(this.cx, this.y - 14, 'Got it back', '#ffd35a', 9, 0.9)); this.loot = 0; }
    if (this.deathT > 6) this.x += (this.cx < w.player.cx ? -1 : 1) * 4;
  }
  think(w: World) {
    const p = w.player, adx = this.distX(w), side = Math.sign(p.cx - this.cx) || 1; if (this.cd > 0) this.cd--; this.gravity = this.state !== 'climb';
    switch (this.state) {
      case 'idle': case 'awake': this.vx = 0; this.facing = side; if (p.state === 'dead' || this.alone(w)) break; if (this.got) { this.setState('flee'); break; } if (adx < 250 && this.distY(w) < 90 && this.cd <= 0) this.setState('come'); break;
      case 'come': this.facing = side; this.vx = side * 176; if (this.alone(w, 420)) { this.setState('awake'); break; } if (adx < 74 && this.grounded && this.distY(w) < 60) { this.vx = 0; if (!this.crowded(w)) { this.newAttack(); this.setState('blow'); } } break;
      case 'blow':
        if (this.t < LEAP) { this.vx = 0; if (this.t < LEAP - 8) this.facing = side; if (this.t === 3) sfx.play('squeak', 0.8); break; }
        if (this.t > LEAP + 6 && this.grounded) this.vx *= 0.7;
        if (this.t === LEAP) { this.vy = -230; this.vx = this.facing * clamp((adx - 8) * 3.6, 110, 290); sfx.play('swish', 0.6); }
        if (this.t < LEAP + 20) this.emit(w, -8, -30, 30, 46, { damage: 3, kbx: this.facing * 60, kby: -40, hitstop: 4, kind: 'slam', shake: 0.08 });
        if (!this.got && p.state === 'hurt' && this.t > LEAP && adx < 90) { // his hand is in it
          this.got = true; const n = Math.min(w.purse.gold, Math.max(4, Math.min(20, Math.round(w.purse.gold * 0.2)))); this.loot = n; w.purse.gold -= n; w.purse.goldT = 0; if (n) { sfx.play('coin', 1); w.fx.push(new TextPop(p.cx, p.y - 18, `-${n} gold`, '#ffd35a', 10, 1.1)); }
        }
        if (this.t >= OVER || (this.t > LEAP + 22 && this.grounded)) { this.vx = 0; this.cd = 50; this.setState(this.got ? 'flee' : 'awake'); } break;
      case 'flee': // away from him; over what it can jump, and up the first thing it cannot
        this.facing = -side; if (this.t === 0) this.run = 0; this.run++; this.vx = this.facing * 206; if (this.grounded && Math.random() < 0.02) this.vy = -200; this.wall = Math.abs(this.x - this.px) < 0.6 ? this.wall + 1 : 0; if (this.wall > 7 || this.run > 330) { this.climb = 0; this.vx = 0; this.setState('climb'); sfx.play('squeak', 1); } break;
      case 'climb': this.climb++; this.vx = 0; this.vy = 0; this.y -= Math.min(7, this.climb * 0.2); if (this.climb > 58) w.enemies = w.enemies.filter((e) => (e as unknown) !== this); break;
      case 'tumble': if (this.grounded && this.t > 10) this.vx *= 0.85; if (this.t > 84) { this.cd = 40; this.setState('awake'); } break;
      case 'flinch': case 'stagger': if (this.t > 30) this.setState('awake'); break;
      default: this.setState('awake');
    }
  }
  protected anim() { const k = this.clock * 0.09, fast = Math.min(1, Math.abs(this.vx) / 150); this.tail.forEach((q, i) => { const u = i / 6; q.x = -5 - lerp(9, 24, fast) * u; q.y = -8 - lerp(24, 9, fast) * Math.sin(u * 1.9) + Math.sin(k + u * 3) * 3 * u; }); }
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const s = this.state, t = this.t, run = this.dead || s === 'come' || s === 'flee', air = s === 'blow' && t >= LEAP, crouch = s === 'blow' && !air ? ramp(t, 0, 12) : 0, ph = this.clock * 0.55, wig = crouch * Math.sin(t * 1.1) * 1.6;
    this.figure(ctx, fx, fy, c, 48, 54, 10, (g, tone) => {
      const F = '#7a5537', D = '#3d281b', K = '#e6c6a0', L = '#a87b50', R = '#c2322a'; if (s === 'tumble' && t < 34) { g.translate(0, -12); g.rotate(-t * 0.36); g.translate(0, 12); } if (s === 'climb') { g.translate(0, -14); g.rotate(-1.35); g.translate(0, 14); }
      const lie = run || air || s === 'climb' ? 1 : 0, hip: Vec = { x: -5 + wig, y: -8 + crouch * 2 }, sh: Vec = lie ? { x: 7, y: air ? -17 : -12 } : { x: 1 + wig * 0.4, y: -17 + crouch * 5 }, hd: Vec = lie ? { x: 13, y: air ? -23 : -18 } : { x: 3.4, y: -24 + crouch * 5 + Math.sin(this.clock * 0.06) * 0.5 };
      fillWith(g, tone(D), () => tube(g, this.tail, (i) => 2.1 - i * 0.12)); fillWith(g, tone(L), () => circle(g, this.tail[6].x, this.tail[6].y, 1.9));
      const limb = (a: Vec, b: Vec, d: Vec, col: string, w: number) => { fillWith(g, tone(col), () => { capsule(g, a, b, w, w * 0.8); capsule(g, b, d, w * 0.8, w * 0.62); }); fillWith(g, tone(D), () => ellipse(g, d.x + 1, d.y, 2.5, 1.5)); }, st = (o: number, r: number) => Math.sin(ph + o) * r;
      const foot = (o: number, x: number): Vec => run ? { x: x + st(o, 9), y: -1.2 - Math.max(0, Math.cos(ph + o)) * 5 } : { x: air ? x - 9 : x, y: air ? -4 : -1.2 };
      { const a = foot(0.5, -5); limb(hip, { x: hip.x + 4, y: -5 }, a, D, 3.2); const h = run ? foot(3.4, 9) : air ? { x: 21, y: -15 } : { x: sh.x + 7, y: -8 + crouch * 5 }; limb(sh, { x: (sh.x + h.x) / 2 - 1, y: (sh.y + h.y) / 2 + 2 }, h, D, 2.5); }
      fillWith(g, tone(F), () => { capsule(g, hip, sh, 6.2, 5.4); }); fillWith(g, tone(L), () => capsule(g, { x: hip.x + 2, y: hip.y + 0.6 }, { x: sh.x + 2.6, y: sh.y + 1 }, 3.4, 3)); // the light of its belly
      fillWith(g, tone('#2b3a57'), () => { capsule(g, { x: lerp(hip.x, sh.x, 0.45), y: lerp(hip.y, sh.y, 0.45) }, sh, 6.2, 5.9); }); line(g, [{ x: sh.x + 4.6, y: sh.y + 1 }, { x: lerp(hip.x, sh.x, 0.4) + 4.6, y: lerp(hip.y, sh.y, 0.4) + 2 }], tone('#d9a94c'), 1.2); // somebody's waistcoat, cut down
      { const a = foot(3.6, -2); limb({ x: hip.x + 1, y: hip.y + 1 }, { x: hip.x + 7, y: -6 }, a, F, 3.6); }
      if (this.loot || (this.got && !this.dead)) { const q = lie ? { x: hip.x + 1, y: hip.y - 9 } : { x: hip.x - 5, y: -14 }; fillWith(g, tone('#4a2f1a'), () => ellipse(g, q.x, q.y, 6.4, 5.8)); fillWith(g, tone('#b07a3a'), () => ellipse(g, q.x, q.y + 0.3, 5.4, 4.8)); line(g, [{ x: q.x - 2.6, y: q.y - 4.4 }, { x: q.x + 2.6, y: q.y - 4.4 }], tone('#e8cf8a'), 1.8); fillWith(g, tone('#ffd35a'), () => circle(g, q.x + 1, q.y - 5.6, 1.5)); }
      g.save(); g.translate(hd.x, hd.y); g.rotate(lie ? 0.12 : -0.06 + wig * 0.05); fillWith(g, tone(F), () => circle(g, 0, 0, 6.6)); for (const x of [-4.6]) { fillWith(g, tone(D), () => circle(g, x, 0.6, 2.7)); fillWith(g, tone(K), () => circle(g, x, 0.6, 1.6)); fillWith(g, tone('#ffd35a'), () => circle(g, x - 0.2, 3.8, 1.2)); }
      fillWith(g, tone(K), () => smoothClosed(g, [{ x: 0.4, y: -2.6 }, { x: 4.6, y: -2.8 }, { x: 6.6, y: 0.4 }, { x: 7.6, y: 2.6 }, { x: 4.8, y: 4.8 }, { x: 1, y: 3.4 }], 0.9)); fillWith(g, tone('#1a0f0b'), () => { ellipse(g, 3.4, -0.6, 1.1, 1.4); circle(g, 7, 1.8, 0.6); }); fillWith(g, tone('#fff'), () => circle(g, 3.7, -1.1, 0.45)); line(g, [{ x: 1.4, y: -3.2 }, { x: 5, y: -2.8 }], tone(D), 1); line(g, [{ x: 3.4, y: 3.2 }, { x: 6.6, y: 3.3 }], tone('#6b2a22'), run && this.got ? 1.6 : 0.7);
      fillWith(g, tone(R), () => smoothClosed(g, [{ x: 5.4, y: -3 }, { x: 4, y: -6.6 }, { x: -0.6, y: -7.8 }, { x: -5.2, y: -5.6 }, { x: -6.4, y: -2 }, { x: -1, y: -3 }], 0.9)); const q = Math.sin(this.clock * 0.16) * 1.4; fillWith(g, tone('#8f1f1c'), () => { smoothClosed(g, [{ x: -5.8, y: -3.4 }, { x: -11, y: -5 + q }, { x: -13, y: -2 + q }, { x: -8, y: -1.6 }], 0.7); }); for (const [x, y] of [[-3, -5.2], [0.4, -6], [3, -4.8]]) fillWith(g, tone('#f0e2c0'), () => circle(g, x, y, 0.6)); g.restore();
      { const h = run ? foot(0.2, 11) : air ? { x: 23, y: -19 } : s === 'tumble' ? { x: 9, y: -24 } : { x: sh.x + 9 + Math.sin(this.clock * 0.07), y: lerp(-9, -3, crouch) }; limb({ x: sh.x + 1, y: sh.y + 1 }, { x: (sh.x + h.x) / 2, y: (sh.y + h.y) / 2 + 3 }, h, F, 2.9); }
    }, '#ffe0b0');
  }
}
