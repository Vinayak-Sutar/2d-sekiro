import { clamp, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { circle, ellipse, smoothClosed } from '../character/shapes';
import { fillWith, line } from '../character/warrior';
import { drawPot } from '../level/loot';
import type { HoldKind } from '../render/holds';
import type { Hitbox } from '../combat/hitbox';
import type { World } from '../world';
import type { Col, HitResult } from './enemy';
import { Critter, Tone, ramp } from './critter';

/**
 * Matka Chor, the pot thief: an imp who lives in a clay pot and steals the gold out of the others.
 *
 *   - Sitting still he is one more pot. But he can't help looking: the lid lifts, and there are two eyes.
 *   - Come close and he is up on two thin legs. He squats, shivers, and jumps on his victim, pot and all.
 *   - Any hit, or a deflect, breaks the pot, and out he falls with his sack. Then he runs for it, dropping coins.
 *     Catch him for all of it. If he reaches a whole pot first he is in it, and it is one more pot again.
 */
const TELL = 30, FLIGHT = 34, LANDED = 52, GOLD = 16;
export class MatkaChor extends Critter {
  /** the pot is still round him */
  shell = true;
  private gold = GOLD;
  private hops = 0;
  private lid = 0;
  private aim = 0;
  private run = 0;
  private hid = 0;
  private pace = 0;
  private wob = 0;

  constructor(x: number, y: number) {
    super(x, y, 18, 23, 1);
    this.name = 'Matka Chor';
    this.kbResist = 0.1;
  }
  /** a pot like any other */
  get hidden() { return this.state === 'idle' && this.shell && !this.dead; }
  get toHit() { return this.state === 'blow' ? Math.max(-1, TELL + FLIGHT - 6 - this.t) : -1; }
  loseSight(w: World, frames: number) { if (!this.hidden) super.loseSight(w, frames); }
  snare(w: World, kind: HoldKind, frames: number, damage: number) { return this.shell ? (this.smash(w, w.player.facing), true) : super.snare(w, kind, frames, damage); }

  /** The pot goes, and there he is. */
  private smash(w: World, dir: number) {
    this.shell = false;
    sfx.play('pot'); sfx.play('squeak', 0.7);
    w.particles.stones(this.cx, this.cy, 12, '#9a4f2c'); w.particles.dust(this.cx, this.feetY - 4, 6);
    this.setState('tumble');
    this.vx = dir * 150; this.vy = -230; this.run = 0;
  }
  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.dead || this.invuln) return 'immune';
    if (this.shell) { this.bleeds = false; this.smash(w, Math.sign(this.cx - hb.srcX) || w.player.facing); return 'hit'; }
    this.bleeds = true;
    return super.receiveHit(hb, w);
  }
  blownOff(w: World, dir: number) { if (this.shell) this.smash(w, dir); else super.blownOff(w, dir); }
  onParried(w: World) { if (this.shell) this.smash(w, -this.facing); }
  die(w: World) { super.die(w); w.loot.spill(this.cx, this.feetY - 10, this.gold); sfx.play('coin'); }

  think(w: World) {
    const p = w.player, adx = this.distX(w), level = this.distY(w) < 46;
    switch (this.state) {
      case 'idle': {
        this.vx = 0;
        const c = this.clock % 230; // the look round
        this.lid = lerp(this.lid, c > 150 && c < 198 && adx > 70 && this.distY(w) < 200 ? 4 : 0, 0.25);
        if (c === 150 && adx < 300 && adx > 70 && level) sfx.play('clay', 0.25);
        if (level && adx < 46 && this.t > 30 && p.state !== 'dead' && !p.sneaking) { sfx.play('giggle'); sfx.play('clay', 0.6); this.setState('up'); this.vy = -200; this.facePlayer(w); }
        break;
      }
      case 'up':
        this.vx = -this.facing * 40; this.lid = lerp(this.lid, 4, 0.2);
        if (this.t >= 26) { this.cd = 14; this.setState('awake'); }
        break;
      case 'awake':
        if (this.alone(w)) { this.vx = 0; if (this.t > 120) { this.lid = 0; this.setState('idle'); } break; }
        this.facePlayer(w);
        if (this.cd > 0) this.cd--;
        // runs about on its little legs, never quite standing still
        this.vx = adx > 120 ? this.facing * 110 : adx < 60 ? -this.facing * 90 : Math.sin(this.clock * 0.1) * 40;
        if (this.dazed > 0) this.vx = Math.sin(this.clock * 0.08) * 60;
        else if (this.cd <= 0 && level && adx < 150 && this.grounded && p.state !== 'dead' && !this.crowded(w)) { this.newAttack(); this.setState('blow'); }
        break;
      case 'blow': {
        const t = this.t;
        if (t < TELL) { this.vx = 0; this.facePlayer(w); if (t === 6 || t === 16) sfx.play('clay', 0.5); break; }
        if (t === TELL) { // up and over, to come down on his head
          const g = 1750, T = FLIGHT / 60;
          this.aim = clamp((p.cx + p.vx * 0.12 - this.cx) / T, -330, 330); this.vy = -(g * T) / 2; this.grounded = false;
          sfx.play('jump', 0.8); sfx.play('giggle', 0.6);
        }
        if (t < TELL + FLIGHT && !(t > TELL + 4 && this.grounded)) {
          this.vx = this.aim;
          if (t > TELL + 14) this.emit(w, -10, -24, 20, 26, { damage: 11, kbx: this.facing * 150, kby: -40, hitstop: 5, kind: 'heavy', shake: 0.14 });
        } else {
          if (this.wob === 0) { this.wob = 1; sfx.play('clay'); w.particles.dust(this.cx, this.feetY, 7); w.camera.addTrauma(0.08); }
          this.vx = 0;
          if (t > TELL + FLIGHT + LANDED) { this.wob = 0; this.cd = Math.round(rand(30, 60)); this.setState('awake'); }
        }
        break;
      }
      case 'tumble':
        if (this.t > 10 && this.grounded) this.vx *= 0.8;
        if (this.t >= 34) { sfx.play('squeak', 0.8); this.setState('flee'); }
        break;
      case 'flee': this.flee(w, adx); break;
      case 'spent': // out of breath, hands on his knees
        this.vx = 0;
        if (this.t >= 90) this.setState('flee');
        break;
      case 'flinch': case 'stagger': if (this.t > 16) this.setState(this.shell ? 'awake' : 'flee'); break;
      default: this.setState('awake');
    }
  }

  private flee(w: World, adx: number) {
    const p = w.player, pot = this.hid < 2 ? w.loot.potNear(this.cx, this.feetY, 420, p.cx) : null;
    if (this.t === 0) this.facing = Math.sign(this.cx - p.cx) || 1;
    if (pot && Math.abs(pot.x - this.cx) < 12) { // in, and the lid shut after him
      pot.take(); this.hid++;
      this.x = pot.x - this.w / 2; this.vx = 0; this.shell = true; this.lid = 3; this.clock = 0; this.hops = 0; this.gold += 6;
      this.setState('idle'); sfx.play('clay'); w.particles.dust(this.cx, this.feetY, 5);
      return;
    }
    if (pot && (Math.sign(pot.x - this.cx) !== Math.sign(p.cx - this.cx) || Math.abs(pot.x - this.cx) < adx)) this.facing = Math.sign(pot.x - this.cx) || this.facing;
    this.vx = this.facing * 150;
    this.run++;
    // a wall, or a drop he won't take: over his head and away
    const ahead = this.cx + this.facing * 16;
    if (this.grounded && this.t > 4) {
      const wall = w.map.solidAt(ahead, this.cy), hop = wall && !w.map.solidAt(ahead, this.feetY - 74), edge = !w.map.solidAt(ahead, this.feetY + 8) && !w.map.standableAt(ahead, this.feetY + 4) && !w.map.solidAt(ahead, this.feetY + 60);
      if (hop) this.vy = -520;
      else if (wall || edge) { this.facing *= -1; this.vy = Math.sign(p.cx - this.cx) === this.facing && adx < 90 ? -470 : 0; }
    }
    if (this.run % 26 === 0 && this.gold > 6) { this.gold--; w.loot.spill(this.cx, this.feetY - 12, 1); }
    if (this.run % 130 === 0 && adx > 40) { this.setState('spent'); return; }
    if (this.run % 90 === 0) sfx.play('squeak', 0.3);
    if (adx > 700 && !pot) this.removed = true; // clean away
  }

  protected anim() { this.pace += Math.abs(this.x - this.px) * 0.16; }

  // ───────────────────────────────────────────── drawing
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const probe = c('#123456'), flat = probe !== '#123456';
    if (this.shell && this.hidden && !flat) { drawPot(ctx, fx, fy, this.clock / 60, this.lid); return; }
    if (this.shell) { this.potOnLegs(ctx, fx, fy, c, flat); return; }
    this.figure(ctx, fx, fy, c, 30, 40, 8, (g, tone) => this.imp(g, tone), '#ffe2ac', 0.5);
  }

  private potOnLegs(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, flat: boolean) {
    const s = this.state, t = this.t, air = !this.grounded;
    const squat = s === 'blow' && t < TELL ? ramp(t, 0, 14) : 0, dizzy = s === 'blow' && t >= TELL && this.grounded && t > TELL + 6 ? Math.sin(this.clock * 0.3) * 0.2 * (1 - ramp(t, TELL + FLIGHT, TELL + FLIGHT + LANDED)) : 0;
    const legs = s === 'blow' && t >= TELL && this.grounded && t > TELL + 6 ? 1.5 : air ? 7 : 6.4 - squat * 4.4, shake = squat > 0.6 ? Math.sin(this.clock * 1.7) * 1.1 : 0;
    this.figure(ctx, fx, fy, c, 30, 44, 10, (g, tone) => {
      for (const k of [-1, 1]) { // two legs like sticks, feet too big for them
        const st = air ? k * 3 : Math.sin(this.pace + (k > 0 ? Math.PI : 0)) * 5 * clamp(Math.abs(this.vx) / 60, 0, 1), up = air ? -1.5 : Math.max(0, Math.cos(this.pace + (k > 0 ? Math.PI : 0))) * 2.4 * clamp(Math.abs(this.vx) / 60, 0, 1);
        line(g, [{ x: k * 3.6, y: -legs - 2 }, { x: k * 4.6 + squat * k * 2.4, y: -legs * 0.5 - 0.6 }, { x: k * 3.6 + st, y: -1.4 - up }], tone('#6f8a5c'), 2);
        fillWith(g, tone('#8fa878'), () => ellipse(g, k * 3.6 + st + 1.4, -1.2 - up, 2.9, 1.3));
      }
    });
    ctx.save(); ctx.translate(fx + shake, fy - legs); ctx.rotate(dizzy + clamp(this.vx / 900, -0.2, 0.2)); ctx.scale(1 + squat * 0.07, 1 - squat * 0.1);
    if (flat) { ctx.fillStyle = c('#9a4f2c'); ctx.beginPath(); ctx.ellipse(0, -9, 10.5, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-6, -23, 12, 8); }
    else drawPot(ctx, 0, 0, 0, s === 'blow' && t < TELL ? 1.6 : 4 + Math.sin(this.clock * 0.3));
    ctx.restore();
    this.figure(ctx, fx, fy, c, 30, 44, 10, (g, tone) => { // hands, out of the neck
      for (const k of [-1, 1]) {
        const up = squat > 0 ? -6 * squat : air ? -5 : Math.sin(this.pace * 1.0 + k) * 1.4, y = -legs - 17;
        line(g, [{ x: k * 5.4, y: y - 2 }, { x: k * 10.4, y: y + 1 + up * 0.4 }, { x: k * 12.6, y: y - 2 + up }], tone('#6f8a5c'), 1.8);
        for (const a of [-0.8, 0, 0.8]) line(g, [{ x: k * 12.6, y: y - 2 + up }, { x: k * 12.6 + Math.sin(a) * 3, y: y - 2 + up - Math.cos(a) * 3 }], tone('#8fa878'), 0.9);
      }
    });
  }

  /** Mostly head and ears; a belly, a loincloth, and a sack nearly as big as himself. */
  private imp(g: CanvasRenderingContext2D, tone: Tone) {
    const s = this.dead ? 'dead' : this.mien, SK = '#8fa878', DK = '#5f7a50', run = s === 'flee', a = this.pace * 1.15, air = !this.grounded;
    if (s === 'tumble') { g.translate(0, -10); g.rotate(this.t < 26 ? -this.t * 0.36 : -0.3 * (34 - this.t) / 8); g.translate(0, 10); }
    else if (s === 'dead' || s === 'broken') { g.translate(0, -4); g.rotate(-1.45); g.translate(0, 4); }
    const bob = run ? Math.abs(Math.sin(a)) * 2 : s === 'spent' ? Math.sin(this.clock * 0.25) * 0.9 : 0, lean = run ? 0.32 : s === 'spent' ? 0.6 : 0;
    const leg = (k: number, near: boolean) => { const ph = a + (k > 0 ? Math.PI : 0), x = run && !air ? Math.sin(ph) * 6.4 : air ? k * 5 : k * 2.6, up = run && !air ? Math.max(0, Math.cos(ph)) * 4 : air ? 2 : 0; line(g, [{ x: k * 1.6, y: -7 - bob }, { x: k * 1.6 + x * 0.6 + 1.4, y: -4 - up }, { x, y: -1.2 - up }], tone(near ? SK : DK), 2); fillWith(g, tone(near ? SK : DK), () => ellipse(g, x + 1.2, -1 - up, 2.5, 1.1)); };
    leg(-1, false);
    g.save(); g.translate(0, -7 - bob); g.rotate(lean);
    const sw = Math.sin(a * 2) * (run ? 0.12 : 0.02); // the sack, over his shoulder
    g.save(); g.translate(-4, -9); g.rotate(sw - lean * 0.4);
    const full = 0.75 + 0.25 * clamp(this.gold / GOLD, 0, 1.3);
    fillWith(g, tone('#7d5a35'), () => smoothClosed(g, [{ x: 0, y: -0.6 }, { x: -3, y: 0.6 }, { x: -9 * full, y: 3 }, { x: -11 * full, y: 9 * full }, { x: -5, y: 12 * full }, { x: 0.4, y: 7 }], 0.9));
    line(g, [{ x: -3, y: 2 }, { x: -6.6 * full, y: 5 }, { x: -7.4 * full, y: 9 * full }], tone('#553a20'), 0.7);
    line(g, [{ x: -2.4, y: -0.2 }, { x: -0.6, y: 2.4 }], tone('#e8c27a'), 1);
    fillWith(g, tone('#ffcf5a'), () => { circle(g, -4.6, 1.2, 1); circle(g, -7.4 * full, 3.6, 0.8); });
    g.restore();
    fillWith(g, tone(SK), () => ellipse(g, 0.4, -3.6, 4.2, 4.8));                                            // belly
    fillWith(g, tone('#c2512c'), () => { g.moveTo(-3.8, -1.6); g.lineTo(4.6, -1.8); g.lineTo(3.6, 1.6); g.lineTo(0.6, 3.6); g.lineTo(-3, 1.4); g.closePath(); });
    line(g, [{ x: -3.8, y: -1.6 }, { x: 4.6, y: -1.8 }], tone('#f0b45a'), 0.8);
    line(g, [{ x: 2, y: -6.6 }, { x: 4.4, y: -4 }, { x: -1.6, y: -9.6 }], tone(DK), 1.7);                    // the arm that holds it
    g.save(); g.translate(1.6, -12); g.rotate(-lean * 0.8);
    const ear = Math.sin(a * 2 + 1) * (run ? 0.25 : 0.05) + (run ? 0.5 : 0);
    for (const [k, col] of [[1, DK], [-1, SK]] as const) { g.save(); g.translate(k > 0 ? 1 : -2.6, -1); g.rotate((k > 0 ? 0.3 : 0) - ear); fillWith(g, tone(col), () => { g.moveTo(0, 2.4); g.quadraticCurveTo(-6, 2, -10.4, -2.6); g.quadraticCurveTo(-4.8, -4.4, 0.6, -2.4); g.closePath(); }); if (k < 0) line(g, [{ x: -1, y: 0 }, { x: -7, y: -1.8 }], tone('#c98a72'), 1.1); g.restore(); }
    fillWith(g, tone(SK), () => smoothClosed(g, [{ x: -4.8, y: -1 }, { x: -2.6, y: -5.6 }, { x: 2.4, y: -6 }, { x: 5.4, y: -2.6 }, { x: 5, y: 1.4 }, { x: 2.4, y: 4.2 }, { x: -2, y: 3.8 }], 0.95));
    fillWith(g, tone(SK), () => { g.moveTo(4.6, -1.6); g.quadraticCurveTo(9.4, -0.6, 8.6, 1.6); g.quadraticCurveTo(6.4, 2.2, 4.4, 1.2); g.closePath(); }); // a nose like a radish
    for (const [x, y, b] of [[-1.4, -5.4, -0.5], [0.4, -5.8, 0], [2, -5.6, 0.5]]) line(g, [{ x, y }, { x: x + b * 2 - 0.8, y: y - 4 }], tone('#2a2018'), 0.9); // three hairs
    const scared = s === 'flee' || s === 'tumble';
    for (const [x, r] of [[0.6, 2.1], [4, 1.8]]) { fillWith(g, tone('#1d1712'), () => circle(g, x, -1.6, r + 0.5)); fillWith(g, tone('#ffe27a'), () => circle(g, x, -1.6, r)); if (s === 'dead' || s === 'spent') line(g, [{ x: x - r, y: -1.6 }, { x: x + r, y: -1.4 }], tone('#1d1712'), 0.9); else fillWith(g, tone('#1d1712'), () => circle(g, x + (scared ? -0.7 : 0.5), -1.5, scared ? 0.6 : 0.95)); }
    fillWith(g, tone('#4a1a16'), () => ellipse(g, 3, 2.3, scared || s === 'spent' ? 1.9 : 1.4, scared || s === 'spent' ? 1.3 : 0.5, -0.1));
    fillWith(g, tone('#f6ecd2'), () => { g.moveTo(2, 1.5); g.lineTo(3, 1.4); g.lineTo(2.6, 2.7); g.closePath(); });
    if (scared) line(g, [{ x: -5, y: -5 }, { x: -7, y: -6.2 }], tone('#bfe4f2'), 0.9);
    g.restore();
    line(g, [{ x: 2.6, y: -6.8 }, { x: 5, y: -4.8 }, { x: s === 'spent' ? 4 : 6.4 + Math.sin(a * 2) * (run ? 2.6 : 0), y: s === 'spent' ? 1 : -6.4 }], tone(SK), 1.7);
    g.restore();
    leg(1, true);
  }
}
