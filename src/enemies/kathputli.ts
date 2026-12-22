import { Rect, TAU, Vec, clamp, easeInOut, easeOutCubic, lerp, overlap, rand } from '../core/math';
import { sfx } from '../core/audio';
import { CustomFx, Ring } from '../render/fx';
import { GOLD } from '../render/particles';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { fillWith, line } from '../character/warrior';
import { glow } from '../render/fire';
import type { HoldKind } from '../render/holds';
import type { Hitbox } from '../combat/hitbox';
import type { World } from '../world';
import type { Col, Enemy, HitResult } from './enemy';
import { DT } from './enemy';
import { Critter, Tone, smite } from './critter';

/**
 * Kathputli, the string puppet: a painted wooden head, a skirt where its legs should be, two little sabres, and the
 * crossed sticks it hangs from going about on their own.
 *
 *   - Hit the body and it only swings away on its strings. Swung hard, it knocks down whoever is behind it.
 *   - Cut the strings (an up-cut, or any cut in the air above its head) and it is a heap of wood.
 *   - Its blow: hauled up and back, held there rattling, then let go through him. A deflect sends it spinning, wound
 *     up in its own strings; then every hit counts double.
 */
const TELL = 38, SWING = 24, HIT = TELL + 11, ROPE = 58, TALL = 40, R = ROPE + TALL / 2;
const SWORD = ['slash', 'heavy', 'spin', 'pogo', 'thrust'];
export class Kathputli extends Critter {
  /** the crossed sticks */
  private bar: Vec;
  private barY: number;
  /** how far it swings, and how fast */
  private th = 0; private om = 0;
  private side = 1;
  private dir = 1;
  /** frames for which it is a weapon in the hero's hands */
  private flung = 0;
  private hit = new Set<Enemy>();
  private wound = 0;
  private hands: Vec[] = [{ x: 8, y: 6 }, { x: -8, y: 6 }];

  constructor(x: number, y: number) {
    super(x, y, 18, TALL, 4);
    this.name = 'Kathputli';
    this.bleeds = false;
    this.wooden = true;
    this.gravity = false;
    this.poiseMax = 9999;
    this.chakraDrop = 9;
    this.barY = y - ROPE - TALL - 5;
    this.bar = { x, y: this.barY };
    this.y = this.py = y - TALL - 5;
  }
  get toHit() { return this.state === 'blow' ? Math.max(-1, HIT - this.t) : -1; }
  /** The strings, from the sticks (which will do as well) to its head: wide enough that a leap anywhere near them will serve. */
  strings(): Rect { const x = this.cx, a = Math.min(this.bar.x, x), b = Math.max(this.bar.x, x); return { x: a - 9, y: this.bar.y - 14, w: b - a + 18, h: ROPE + 4 }; }

  loseSight(_w: World, frames: number) { this.dazed = frames; }
  snare(w: World, kind: HoldKind, frames: number, damage: number) { return kind === 'frost' && super.snare(w, kind, frames, damage); }
  physics(w: World) { if (this.dead) { this.gravity = true; super.physics(w); } } // (where it is, is up to its strings)

  onParried(w: World, _hb?: Hitbox) {
    this.setState('stagger'); this.staggerFrames = 120; this.wound = 1;
    this.fling(-this.dir * 7.5); sfx.play('wood'); sfx.play('twang', 0.5);
    w.particles.sparks(this.cx, this.cy, 8, GOLD);
  }
  /** It hangs: the wind sends it swinging, into whoever is behind it. */
  windSwung(w: World, dir: number, power: number) {
    if (this.state !== 'stagger') { this.setState('awake'); this.cd = Math.max(this.cd, 50); }
    this.fling(dir * 10.5 * power); sfx.play('wood', 0.8); sfx.play('twang', 0.4);
    this.bruise(w, 8);
    return true;
  }
  private fling(om: number) { this.om = om; this.flung = 34; this.hit.clear(); }

  receiveHit(hb: Hitbox, w: World): HitResult {
    const tied = this.wound > 0.3, was = this.state;
    this.swordHits = tied ? 2 : 4;
    const r = super.receiveHit(hb, w);
    if (r !== 'hit' || this.dead) return r;
    sfx.play('wood', 0.7);
    w.particles.stones(this.cx, this.cy, 4, '#8a5a30');
    const d = Math.sign(this.cx - hb.srcX) || w.player.facing;
    this.fling(d * (hb.kind === 'heavy' || hb.damage >= 20 ? 8.4 : 5.2));
    if (was === 'blow' && this.t < TELL) return r; // it does not let itself be put off, once it is hauled up
    if (was !== 'stagger') { this.setState('awake'); this.cd = Math.max(this.cd, 26); }
    return r;
  }

  /** Every string at once. */
  cut(w: World) {
    const bar = { ...this.bar }, top = { x: this.cx, y: this.y }, th = this.th;
    sfx.play('twang'); sfx.play('split', 0.7);
    w.time.stop(8); w.camera.addTrauma(0.25); w.camera.kick(0.03);
    w.fx.push(new Ring(top.x, top.y - ROPE * 0.4, 3, 34, 0.25, GOLD, 2));
    w.fx.push(new CustomFx(0.9, (c, k) => { // the ends whip up, the sticks drop
      const y = bar.y + 260 * k * k;
      c.globalAlpha = 1 - k * k; c.strokeStyle = '#efe2c4'; c.lineWidth = 0.9;
      for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(bar.x + i * 9, y); c.quadraticCurveTo(bar.x + i * 14 + Math.sin(k * 20 + i) * 8, y - 16 * (1 - k), bar.x + i * 6 - th * 20, y - 22 * easeOutCubic(k) + 8); c.stroke(); }
      c.save(); c.translate(bar.x, y); c.rotate(k * 2.4); sticks(c, (q) => q); c.restore(); c.globalAlpha = 1;
    }));
    w.particles.sparks(top.x, top.y - ROPE * 0.4, 10, '#efe2c4');
    this.hp = 0; this.wound = 0; this.fell = 'back'; this.vx = Math.cos(this.th) * this.om * R * 0.4; this.vy = 0;
    this.chakraDrop = 18;
    this.die(w);
  }
  die(w: World) { super.die(w); this.om = 0; sfx.play('wood'); w.particles.stones(this.cx, this.cy, 9, '#8a5a30'); }

  /** Puts the body where its strings say. */
  private hang() { this.x = this.bar.x + Math.sin(this.th) * R - this.w / 2; this.y = this.bar.y + Math.cos(this.th) * R - this.h / 2; }
  private blocked(w: World) { const { map } = w; for (const s of [-1, 1]) for (const y of [this.y + 8, this.y + this.h - 8]) if (map.solidAt(this.cx + s * 9, y)) return true; return false; }

  think(w: World) {
    const p = w.player, adx = Math.abs(p.cx - this.bar.x);
    this.vx = this.vy = 0;
    if (this.flung > 0) this.flung--;
    // a blade through the strings?
    for (const hb of w.hitboxes) if (hb.team === 'player' && SWORD.includes(hb.kind) && overlap(hb, this.strings())) { this.cut(w); return; }
    const old = { th: this.th, x: this.bar.x };
    let free = true;
    switch (this.state) {
      case 'idle': // hung up and forgotten, its head on its chest
        if (this.t > 20 && p.state !== 'dead' && Math.abs(p.cy - this.cy) < 90 && this.distX(w) < (p.sneaking ? 34 : 150)) { this.setState('wake'); sfx.play('clack'); }
        break;
      case 'wake':
        this.facePlayer(w);
        if (this.t === 12 || this.t === 20 || this.t === 26) sfx.play('clack', 0.7);
        if (this.t >= 34) { this.side = Math.sign(this.bar.x - p.cx) || 1; this.cd = Math.round(rand(20, 44)); this.setState('awake'); }
        break;
      case 'awake': {
        if (this.alone(w)) { this.steer(this.spawnX, 50); if (this.t > 200 && Math.abs(this.bar.x - this.spawnX) < 4) this.setState('idle'); break; }
        this.facePlayer(w);
        if (this.cd > 0) this.cd--;
        this.side = Math.sign(this.bar.x - p.cx) || this.side;
        this.steer(this.dazed > 0 ? this.bar.x : clamp(p.cx + this.side * 74, this.spawnX - 270, this.spawnX + 270), 96);
        if (this.clock % 23 === 0) sfx.play('clack', 0.18);
        if (this.cd <= 0 && this.dazed <= 0 && this.flung <= 0 && adx < 130 && Math.abs(p.cy - this.cy) < 70 && Math.abs(this.th) < 0.6 && p.state !== 'dead' && !this.crowded(w)) { this.dir = -this.side; this.newAttack(); this.setState('blow'); sfx.play('twang', 0.35); }
        break;
      }
      case 'blow': {
        const t = this.t; free = false;
        this.om = 0;
        if (t < TELL) {
          if (t < TELL - 10) this.facing = this.dir = Math.sign(p.cx - this.cx) || this.dir;
          this.steer(clamp(p.cx - this.dir * 34, this.spawnX - 300, this.spawnX + 300), t < TELL - 8 ? 190 : 0);
          this.th = lerp(this.th, -this.dir * 1.12, 0.13) + (t > 14 ? Math.sin(this.clock * 1.6) * 0.012 : 0);
          if (t === 8 || t === 15 || t === 21 || t === 26 || t === 30) sfx.play('clack', 0.6);
        } else {
          if (t === TELL) sfx.play('swishHeavy', 0.8);
          const u = (t - TELL + 1) / SWING;
          this.th = lerp(-this.dir * 1.12, this.dir * 0.95, easeInOut(Math.min(1, u)));
          if (t >= TELL + 4 && t < TELL + 17) this.emit(w, -17, -TALL + 2, 34, TALL - 4, { damage: 12, kbx: this.dir * 170, hitstop: 5, kind: 'slash', shake: 0.14, srcX: this.cx - this.dir * 24 });
          if (u >= 1) { this.om = -this.dir * 0.6; this.cd = Math.round(rand(56, 100)); this.setState('awake'); }
        }
        break;
      }
      case 'stagger':
        this.wound = Math.min(1, this.wound);
        if (this.t >= this.staggerFrames) { this.wound = 0; this.cd = 40; this.setState('awake'); sfx.play('twang', 0.4); }
        break;
      default: this.setState('awake');
    }
    if (this.state !== 'stagger') this.wound *= 0.9;
    if (free) { // a weight on a string
      this.om += -10.5 * Math.sin(this.th) * DT * 1.6; this.om *= 0.982;
      this.th = clamp(this.th + this.om * DT, -1.35, 1.35);
    }
    this.hang();
    if (this.blocked(w)) { // against a wall
      if (Math.abs(this.om) > 3) { sfx.play('wood', 0.6); w.particles.dust(this.cx, this.cy, 3); }
      this.bar.x = old.x; this.th = old.th; this.om *= -0.45; this.hang();
      if (this.blocked(w)) { this.th *= 0.9; this.bar.x += Math.sign(this.spawnX - this.bar.x) * 1.5; this.hang(); }
    }
    // knocked into his friends
    if (this.flung > 0 && Math.abs(this.om) > 2) for (const e of w.enemies) {
      if (e === this || e.dead || e.passive || this.hit.has(e) || !overlap(this.hurtbox(), e.hurtbox())) continue;
      this.hit.add(e); smite(w, e, 20, Math.sign(this.om), this.cx - Math.sign(this.om) * 10); this.om *= -0.4;
    }
  }
  private steer(x: number, v: number) { const d = clamp((x - this.bar.x) * 0.09, -v * DT, v * DT); this.bar.x += d; this.om -= d * 0.012; this.bar.y = this.barY + Math.sin(this.clock * 0.06) * 2; }

  protected anim() {
    const s = this.dead ? 'dead' : this.state, t = this.t, k = 9 * Math.sin(Math.floor(this.clock / 5) * 5 * 0.13);
    const to: Vec[] = s === 'dead' ? [{ x: 14, y: 12 }, { x: -13, y: 13 }] : s === 'idle' || this.asleep ? [{ x: 8, y: 9 }, { x: -8, y: 9 }]
      : s === 'blow' ? (t < TELL ? [{ x: 10, y: -21 }, { x: -9, y: -22 }] : [{ x: 16, y: -2 + 4 * Math.sin(t * 0.9) }, { x: -15, y: -4 - 4 * Math.sin(t * 0.9) }])
      : s === 'stagger' ? [{ x: 3, y: 4 }, { x: -3, y: 5 }] : s === 'awake' ? [{ x: 11, y: 2 + k }, { x: -11, y: 2 - k }] : [{ x: 9, y: 9 }, { x: -9, y: 9 }];
    this.hands.forEach((h, i) => { h.x = lerp(h.x, to[i].x, 0.4); h.y = lerp(h.y, to[i].y, 0.4); });
  }

  // ───────────────────────────────────────────── drawing
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const s = this.dead ? 'dead' : this.state, t = this.t, k12 = Math.floor(this.clock / 5) * 5; // it moves by jerks, as they do
    const probe = c('#123456'), flat = probe === '#123456' ? null : probe, col = (q: string) => flat ?? q;
    const cx = fx, cy = fy - TALL / 2, bar = { x: this.bar.x + (fx - this.cx), y: this.bar.y + (fy - this.feetY) };
    const heap = this.dead ? easeOutCubic(Math.min(1, this.deathT / 14)) : 0, tilt = this.dead ? 0 : -this.th * 0.85;
    let nod = 0;
    if (s === 'idle' || this.asleep) nod = 0.42; else if (s === 'wake') nod = t < 12 ? 0.42 : Math.sin(t) * 0.12; else if (s === 'awake') nod = 0.1 * Math.sin(k12 * 0.13);
    const co = Math.cos(tilt), si = Math.sin(tilt), W = (x: number, y: number): Vec => ({ x: cx + (x * co - y * si) * 1, y: cy + x * si + y * co });
    if (!this.dead) { // strings: crown, hands, and one to the small of its back
      if (!flat) glow(ctx, bar.x, bar.y, 17, '150,190,255', s === 'idle' ? 0.12 : 0.34);
      ctx.strokeStyle = col('#e9dcc0'); ctx.lineWidth = 0.75; ctx.globalAlpha *= 0.9; ctx.beginPath();
      const f = this.facing, tw = this.wound * Math.sin(this.clock * 0.3) * 7;
      for (const [a, h] of [[-4, W(-2, -19)], [4, W(2, -19)], [12, W(this.hands[0].x * f, this.hands[0].y)], [-12, W(this.hands[1].x * f, this.hands[1].y)]] as [number, Vec][]) { ctx.moveTo(bar.x + a, bar.y); ctx.quadraticCurveTo((bar.x + a + h.x) / 2 + tw * Math.sign(-a), (bar.y + h.y) / 2, h.x, h.y); }
      ctx.stroke(); ctx.globalAlpha /= 0.9;
      ctx.save(); ctx.translate(bar.x, bar.y); ctx.rotate(-this.th * 0.25 + Math.sin(k12 * 0.13) * 0.09); sticks(ctx, col); ctx.restore();
    }
    this.figure(ctx, fx, fy, c, 48, 68, 34, (g, tone) => {
      g.translate(0, -TALL / 2); g.rotate(tilt * this.facing);
      g.translate(0, heap * 11); g.scale(1 + heap * 0.25, 1 - heap * 0.42);
      this.puppet(g, tone, nod + heap * 0.9, s);
    }, '#ffe0a4', 0.55);
  }

  private puppet(g: CanvasRenderingContext2D, tone: Tone, nod: number, s: string) {
    const RED = '#a82430', DEEP = '#6b1420', GO = '#e8b04a', WOOD = '#d08a4e', INK = '#1d1210', sway = clamp(-this.om * 0.9, -5, 5) * this.facing, fl = Math.sin(this.clock * 0.12);
    const sabre = (h: Vec, a: number) => { g.save(); g.translate(h.x, h.y); g.rotate(a); fillWith(g, tone('#c9d0d6'), () => { g.moveTo(1, -1); g.quadraticCurveTo(9, -3.4, 15.4, -8.4); g.quadraticCurveTo(11, 0.8, 1, 1.3); g.closePath(); }); line(g, [{ x: 2, y: 0.7 }, { x: 9, y: -0.6 }, { x: 14, y: -6 }], tone('#ffffff'), 0.5); line(g, [{ x: 0.6, y: -2.6 }, { x: 0.6, y: 2.6 }], tone(GO), 1.4); line(g, [{ x: -2.6, y: 0.2 }, { x: 0.4, y: 0 }], tone(DEEP), 1.5); g.restore(); };
    const ang = (i: number) => s === 'blow' && this.t < TELL ? (i ? -2.1 : -0.9) : s === 'blow' ? (i ? Math.PI - 0.1 : 0.1) + Math.sin(this.t * 0.9) * 0.5 : s === 'idle' || s === 'dead' ? (i ? 2.5 : 0.7) : i ? Math.PI + 0.5 : -0.5;
    const sleeve = (i: number, col: string) => { const h = this.hands[i], sh = { x: i ? -4.6 : 4.6, y: -5 }, m = { x: (sh.x + h.x) / 2 + (i ? -2 : 2), y: (sh.y + h.y) / 2 + 2.4 }; fillWith(g, tone(col), () => { capsule(g, sh, m, 2.6, 2.4); capsule(g, m, h, 2.4, 1.8); }); line(g, [{ x: h.x - 1.6, y: h.y - 0.6 }, { x: h.x + 1.6, y: h.y + 0.6 }], tone(GO), 1.2); fillWith(g, tone(WOOD), () => circle(g, h.x, h.y, 1.7)); };
    sabre(this.hands[1], ang(1)); sleeve(1, DEEP);
    // the skirt: long, full, nothing in it
    const hem = 19 + fl * 0.4;
    fillWith(g, tone(RED), () => smoothClosed(g, [{ x: -3.4, y: 0 }, { x: 3.4, y: 0 }, { x: 8 + sway * 0.4, y: 9 }, { x: 11.6 + sway, y: hem }, { x: 5 + sway, y: hem + 1.4 }, { x: sway, y: hem }, { x: -5 + sway, y: hem + 1.4 }, { x: -11.6 + sway, y: hem }, { x: -8 + sway * 0.4, y: 9 }], 0.7));
    for (const x of [-6.4, -2.4, 1.8, 6]) line(g, [{ x: x * 0.4, y: 2 }, { x: x * 0.86 + sway * 0.4, y: 10 }, { x: x * 1.1 + sway, y: hem - 1 }], tone(DEEP), 0.9);
    line(g, [{ x: -11 + sway, y: hem - 2.6 }, { x: sway, y: hem - 1.6 }, { x: 11 + sway, y: hem - 2.6 }], tone(GO), 1.5);
    line(g, [{ x: -9.4 + sway * 0.8, y: hem - 6 }, { x: sway * 0.8, y: hem - 5 }, { x: 9.4 + sway * 0.8, y: hem - 6 }], tone(GO), 0.6);
    for (const x of [-6, 0, 6]) fillWith(g, tone('#2f7f78'), () => circle(g, x + sway * 0.9, hem - 4, 0.9));
    fillWith(g, tone('#25565a'), () => smoothClosed(g, [{ x: -5.4, y: -6 }, { x: 0, y: -7.4 }, { x: 5.4, y: -6 }, { x: 4, y: 1.4 }, { x: 0, y: 2.2 }, { x: -4, y: 1.4 }], 0.7)); // the coat
    line(g, [{ x: 0.4, y: -6.6 }, { x: 0.8, y: 1.6 }], tone(GO), 1); line(g, [{ x: -4, y: 0.6 }, { x: 4, y: 0.6 }], tone(GO), 1.6);
    sabre(this.hands[0], ang(0)); sleeve(0, RED);
    // the head: carved, lacquered, all eyes and moustache
    g.save(); g.translate(0.6, -8); g.rotate(nod); g.translate(0, -6.4);
    fillWith(g, tone('#a8652f'), () => capsule(g, { x: 0, y: 3 }, { x: 0, y: 7 }, 2, 2));
    fillWith(g, tone(WOOD), () => smoothClosed(g, [{ x: -5.8, y: -3 }, { x: 0, y: -5.6 }, { x: 6, y: -3 }, { x: 5.6, y: 1.8 }, { x: 3, y: 5.4 }, { x: 0.4, y: 6.4 }, { x: -2.6, y: 5.2 }, { x: -5.4, y: 1.8 }], 0.9));
    line(g, [{ x: -5, y: 1.6 }, { x: -3, y: 4.6 }, { x: 0, y: 5.8 }], tone('#a8652f'), 0.8);
    const tw = this.wound > 0.3, wide = s === 'blow';
    for (const [x, w] of [[-2.4, 2.3], [3, 2.4]]) {
      fillWith(g, tone(INK), () => { g.moveTo(x - w - 1.3, -0.4); g.quadraticCurveTo(x, -3.6, x + w + 1, -1.2); g.quadraticCurveTo(x, 2, x - w - 1.3, -0.4); g.closePath(); });
      if (s !== 'idle' && s !== 'dead') { fillWith(g, tone('#fff6dc'), () => { g.moveTo(x - w, -0.5); g.quadraticCurveTo(x, wide ? -3.2 : -2.6, x + w, -0.9); g.quadraticCurveTo(x, 1.4, x - w, -0.5); g.closePath(); }); fillWith(g, tone(wide ? '#c21d1d' : INK), () => circle(g, x + (tw ? Math.sin(this.clock * 0.4) : 0.5), -0.7, 0.95)); }
      line(g, [{ x: x - w - 0.6, y: -3 }, { x, y: -4.3 }, { x: x + w + 0.4, y: -3.4 }], tone(INK), 0.8);
    }
    line(g, [{ x: 0.6, y: -0.8 }, { x: 1, y: 1.8 }, { x: 0, y: 2 }], tone('#8a4f24'), 0.7);
    line(g, [{ x: 0.6, y: 2.8 }, { x: -2.6, y: 3 }, { x: -5, y: 1.4 }, { x: -5.4, y: 0 }], tone(INK), 1.2); line(g, [{ x: 0.6, y: 2.8 }, { x: 3.6, y: 3 }, { x: 5.8, y: 1.4 }, { x: 6.2, y: 0 }], tone(INK), 1.2);
    const jaw = s === 'wake' || s === 'blow' ? Math.abs(Math.sin(this.clock * 0.7)) * 1.5 : 0;
    fillWith(g, tone('#b3202a'), () => ellipse(g, 0.6, 4.2 + jaw * 0.4, 1.4, 0.55 + jaw * 0.5));
    line(g, [{ x: 0.6, y: -5 }, { x: 0.6, y: -3.2 }], tone('#c81f1f'), 1);
    // its turban, and a plume
    fillWith(g, tone('#d8892a'), () => smoothClosed(g, [{ x: -6.6, y: -3 }, { x: -7, y: -6.6 }, { x: -2.6, y: -10 }, { x: 3.4, y: -9.8 }, { x: 7.2, y: -6.4 }, { x: 6.8, y: -3 }, { x: 0.4, y: -5 }], 0.85));
    line(g, [{ x: -6.4, y: -5.4 }, { x: 0, y: -7.2 }, { x: 6.6, y: -5 }], tone('#a35c14'), 0.8); line(g, [{ x: -4.6, y: -8 }, { x: 1, y: -8.8 }, { x: 5.4, y: -7.4 }], tone('#a35c14'), 0.7);
    fillWith(g, tone('#2f7f78'), () => { g.moveTo(3, -8.6); g.quadraticCurveTo(4, -15, 9.4, -16.4); g.quadraticCurveTo(8.4, -11, 4.8, -8); g.closePath(); });
    fillWith(g, tone('#c81f1f'), () => circle(g, 3.4, -7.6, 1.3)); fillWith(g, tone('#ffe08a'), () => circle(g, 3.1, -7.9, 0.5));
    g.restore();
    if (tw) for (let i = 0; i < 4; i++) line(g, [{ x: -6.4, y: -4 + i * 4 }, { x: 0, y: -2.4 + i * 4 }, { x: 6.4, y: -5 + i * 4 }], tone('#efe2c4'), 0.8);
  }
}

/** Two crossed sticks, as a puppeteer holds them. Nobody does. */
function sticks(c: CanvasRenderingContext2D, col: (q: string) => string) {
  c.lineCap = 'round';
  for (const [w, q] of [[4.4, '#1a110c'], [2.6, '#8a5a30']] as [number, string][]) { c.strokeStyle = col(q); c.lineWidth = w; c.beginPath(); c.moveTo(-14, 1); c.lineTo(14, -1); c.moveTo(-5, -3.6); c.lineTo(5, 3.6); c.stroke(); }
  c.strokeStyle = col('#d8a25e'); c.lineWidth = 0.7; c.beginPath(); c.moveTo(-13, 0.2); c.lineTo(13, -1.8); c.stroke();
  c.fillStyle = col('#c81f1f'); c.beginPath(); c.arc(0, 0, 2.2, 0, TAU); c.fill();
}
