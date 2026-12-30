import { Rect, TAU, Vec, clamp, easeInOut, easeOutCubic, lerp, overlap, rand, vadd, vmul, vsub } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { enemyHitsPlayer } from '../combat/damage';
import { perfectParry } from '../combat/parry';
import { FALLEN } from '../combat/kills';
import { Looks, beardShape, faceDetails, rollLooks, shade, cloth } from '../character/looks';
import { Gait } from '../character/gait';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { IDLE, Joints, Pose, mixPose, pose, solve } from '../character/skeleton';
import { GOLD_DARK, P, RimLayer, arm, band, fillWith, leg, line, mid, norm, torsoVeer } from '../character/warrior';
import { HitSpark, Ring } from '../render/fx';
import { GOLD } from '../render/particles';
import { glow } from '../render/fire';
import { lineOfSight } from '../physics/collide';
import { BLAST, Shot, blast, drawPot, flyPot, struckBy } from '../tools/flying';
import type { Actor, World } from '../world';
import { Col, DT, Enemy } from './enemy';
import { Key, choke, drawing } from './keyed';

/**
 * Golandaz, the bombardier: short, round and singed, with a basket of fire pots on his back and a smoking match-cord.
 *
 *   - He keeps his distance and lobs a pot where you are going to be. It bounces, lies there hissing, and goes off.
 *   - The pot is anybody's. Cut it and it flies the way the cut went, with a cut across straight back at him; deflect
 *     it as it falls and it goes home. Its blast is as bad for his friends as for you.
 *   - He has no other weapon. Get to him and it is two cuts, one if he never saw you.
 *   - Set him alight and he runs about, and then the whole basket goes up.
 */
const LET_GO = 42, END = 74, PULL = 1000;
const STAND: Partial<Pose> = { lean: -0.02, chest: 0.02, head: 0.02, armF: 0.2, elbF: 0.9, armB: 0.75, elbB: 1.3, twist: -0.3, two: 0, eye: 1 };
const LIGHT: Partial<Pose> = { lean: 0.1, chest: 0.12, head: 0.2, armF: 1.0, elbF: 1.45, armB: 1.35, elbB: 1.15, twist: -0.1, two: 0, eye: 1 };
const COCK: Partial<Pose> = { lean: -0.26, chest: -0.16, head: 0.18, armF: 3.5, elbF: 0.85, armB: 1.75, elbB: 0.12, twist: -0.9, two: 0, eye: 1 };
const FLING: Partial<Pose> = { lean: 0.26, chest: 0.16, head: -0.16, armF: 1.6, elbF: 0.12, armB: -0.3, elbB: 0.6, twist: 0.8, two: 0, eye: 1 };
const AFTER: Partial<Pose> = { lean: 0.36, chest: 0.2, head: -0.2, armF: 0.5, elbF: 0.2, armB: -0.5, elbB: 0.7, twist: 0.85, two: 0, eye: 1 };
const LOB: Key[] = [
  { t: 0, p: STAND, hip: 18.6, f: [7, 0], b: [-7, 0] },
  { t: 9, p: LIGHT, hip: 17.6, f: [7, 0], b: [-7, 0], ease: easeInOut },
  { t: 18, p: LIGHT, hip: 17.4, f: [7, 0], b: [-7, 0] },
  { t: 29, p: COCK, hip: 17.4, hx: -4, f: [11, 7], b: [-8, 0], ease: easeInOut },
  { t: 37, p: { ...COCK, lean: -0.3 }, hip: 17.2, hx: -4.4, f: [11, 8], b: [-8, 0] },
  { t: LET_GO, p: FLING, hip: 16.8, hx: 3.4, f: [15, 0], b: [-8, 0], ease: (u) => u * u },
  { t: LET_GO + 6, p: AFTER, hip: 16.2, hx: 4.6, f: [15, 0], b: [-8, 0], ease: easeOutCubic },
  { t: 60, p: AFTER, hip: 16.4, hx: 4.4, f: [15, 0], b: [-8, 0] },
  { t: END, p: STAND, hip: 18.6, hx: 2, f: [11, 0], b: [-5, 0], ease: easeInOut },
];
const REEL: Key = { t: 0, p: { lean: -0.26, chest: -0.12, head: 0.24, armF: 1.4, elbF: 0.5, armB: 1.1, elbB: 0.6, twist: -0.4, two: 0, eye: 3 }, hip: 18.4, hx: -2.8, f: [5, 0], b: [-11, 0] };
const BROKEN: Key = { t: 0, p: { lean: 0.26, chest: 0.16, head: 0.26, armF: 0.2, elbF: 0.3, armB: 0.3, elbB: 0.5, twist: -0.5, two: 0, eye: 3 }, hip: 13, hx: -0.6, f: [8, 0], b: [-9, 0] };

const APRON = '#6a4428', APRON_LIT = '#8f6238', STRAP = '#2f1f15', BASKET = '#a9803f', BASKET_DARK = '#6b4a20', HAIR = '#16100e';

export class Golandaz extends Enemy {
  private gait = new Gait();
  private pose: Pose = IDLE;
  private joints: Joints = solve(IDLE);
  private from: Pose = IDLE;
  private blend = 99; private blendLen = 7; private key = '';
  private clock = Math.floor(rand(0, 300));
  private lead = true;
  private cd = Math.round(rand(30, 60));
  private far = new RimLayer(0.6); private body = new RimLayer(0.6); private front = new RimLayer(0.6);
  private col: { skin: string; far: string; dark: string; dhoti: string; wrap: string };

  constructor(x: number, y: number, seed?: number) {
    super(x, y, 18, 42, 30);
    const L: Looks = rollLooks(seed);
    L.broad = 1.12 + (L.broad - 1) * 0.5; L.tall = 0.9 + (L.tall - 1) * 0.4;
    this.looks = L;
    const skin = shade('#8d5c3c', L.skin);
    this.col = { skin, far: shade(skin, 0.69), dark: shade(skin, 0.7), dhoti: cloth(['#7a7362', '#8a7a5a', '#6d6a5e'], L.extra, L.fade), wrap: cloth(['#c0622a', '#a8902f', '#7d3327'], L.wrap, L.fade * 0.4) };
    this.name = 'Golandaz';
    this.killName = 'padati';
    this.swordHits = 2;
    this.poiseMax = 1;
    this.kbResist = 0.2;
    this.postureMax = 40;
    this.guardStates = [];
    this.chakraDrop = 9;
    this.stalkable = true;
    this.markLift = 6;
  }
  recoverState() { return 'stance'; }
  /** He has a pot in the air or in his hand: the next waits. */
  private busy(w: World) { return w.actors.some((a) => a instanceof Bomb && !a.mine) || w.enemies.some((e) => e !== this && !e.dead && e.state === 'lob' && Math.abs(e.cx - this.cx) < 500); }

  onPoiseBreak() { if (this.state !== 'broken' && this.state !== 'afire') this.setState('flinch'); }
  onParried() { /* (he never strikes) */ }

  /** Fire finds the powder. */
  ignite(frames: number) {
    super.ignite(Math.max(frames, 80));
    if (!this.dead && this.state !== 'afire' && this.state !== 'broken' && !this.held) { this.setState('afire'); sfx.play('fuse'); sfx.play('alert', 0.5); }
  }
  die(w: World) { if (this.burnT > 0 && this.state !== 'spent') w.actors.push(new Basket(this.cx, this.feetY - 24)); super.die(w); }

  /** Alight, he goes on burning, wherever he is blown. */
  blownOff(w: World, dir: number) { if (this.state !== 'afire') super.blownOff(w, dir); }

  update(w: World) { super.update(w); this.animate(); }

  think(w: World) {
    const p = w.player, adx = this.distX(w);
    switch (this.state) {
      case 'idle':
        this.patrol(28, 40);
        if (this.notices(w, 300, 190)) { this.cd = Math.round(rand(16, 34)); this.setState('stance'); }
        break;
      case 'stance': {
        this.facePlayer(w);
        this.vx = 0;
        if (p.state === 'dead') { if (this.t > 90) this.setState('idle'); break; }
        if (adx < 96 && this.distY(w) < 70) { this.vx = -this.facing * 92; this.facing *= -1; } // turns tail
        else if (adx > 260) this.vx = this.facing * 60;
        if (this.cd > 0) this.cd--;
        else if (this.dazed <= 0 && adx > 64 && adx < 320 && Math.abs(p.cy - this.cy) < 200 && this.grounded && !this.busy(w) && lineOfSight(w.map, { x: this.cx, y: this.y - 6 }, p.center())) { this.facePlayer(w); this.lead = this.joints.anF.x >= this.joints.anB.x; this.setState('lob'); }
        break;
      }
      case 'lob': this.lob(w); break;
      case 'afire': // round and round
        if (this.t % 22 === 0) this.facing = this.t ? -this.facing : Math.sign(this.cx - p.cx) || 1;
        this.vx = this.facing * 150;
        if (this.t % 10 === 0) sfx.play('fuse', 0.6);
        this.burnT = Math.max(this.burnT, 4);
        if (this.t >= 72) { this.burnT = 5; this.hp = 0; this.die(w); }
        break;
      case 'flinch': if (this.t >= 24) { this.cd = Math.max(this.cd, 20); this.setState('stance'); } break;
      case 'stagger': if (this.t >= this.staggerFrames) { this.cd = 24; this.setState('stance'); } break;
    }
  }

  private lob(w: World) {
    const p = w.player, t = this.t;
    this.vx = 0;
    if (t < LET_GO - 8) this.facePlayer(w);
    if (t === 10) sfx.play('fuse');
    if (t === LET_GO - 4) sfx.play('swish', 0.7);
    if (t === LET_GO) {
      const x = this.cx + this.facing * 11, y = this.feetY - 40, T = clamp(0.5 + Math.abs(p.cx - x) / 700, 0.55, 0.85);
      const vx = clamp((p.cx + p.vx * 0.22 - x) / T, -420, 420), vy = clamp((p.cy + 8 - y) / T - (PULL * T) / 2, -660, 200);
      w.actors.push(new Bomb({ x, y, vx, vy }, this));
    }
    if (t >= END) { this.cd = Math.round(rand(80, 130)); this.setState('stance'); }
  }

  // ───────────────────────────────────────────── moving
  private animate() {
    this.clock++;
    const s = this.dead ? 'dead' : this.mien, sl = !this.dead && this.slain?.kill.foe ? this.slain : null, held = !this.dead && (this.seized > 0 || !!this.slain), afoot = !held && (s === 'stance' || s === 'idle' || s === 'afire');
    const key = sl ? 'slain' : held ? 'held' : afoot ? 'afoot' : s;
    if (key !== this.key) { this.key = key; this.from = this.pose; this.blend = 0; this.blendLen = sl ? 7 : s === 'flinch' ? 4 : s === 'dead' ? (this.fell ? 20 : 14) : afoot ? 12 : 8; }
    let target: Pose;
    if (afoot) {
      target = this.gait.update({ cx: this.cx, vx: (this.x - this.px) / DT, facing: this.facing, dt: DT, time: this.clock / 60, ready: s === 'stance' ? 0.6 : 0, sneaking: false, crouching: false, free: s === 'idle' ? 1 : 0.4 }, this.joints);
      const br = Math.sin(this.clock * 0.05) * 0.04;
      if (s === 'afire') Object.assign(target, { armF: 2.7 + Math.sin(this.clock * 0.7) * 0.4, elbF: 0.4, armB: 2.6 - Math.sin(this.clock * 0.7) * 0.4, elbB: 0.4, two: 0, eye: 3 });
      else Object.assign(target, { armF: target.armF * 0.6 + 0.15 + br, elbF: 0.7, armB: 0.7 + br, elbB: 1.35, two: 0, fore: 0 });
      if (this.dazed > 0) choke(target, this.clock);
    } else {
      this.gait.release();
      target = sl ? drawing(sl.kill.foe!, sl.t, this.lead) : held ? drawing([REEL], 0, this.lead) : s === 'lob' ? drawing(LOB, this.t, this.lead) : s === 'dead' ? FALLEN[this.fell ?? 'back'] : s === 'broken' ? drawing([BROKEN], 0, this.lead) : drawing([REEL], 0, this.lead);
    }
    this.blend++;
    const k = clamp(this.blend / this.blendLen, 0, 1), out = k < 1 ? mixPose(this.from, target, s === 'dead' ? k * k : easeInOut(k)) : { ...target };
    out.ground = false; out.roll = 1; out.two = 0;
    if (afoot) this.gait.resolve(out);
    this.pose = out; this.joints = solve(out);
  }

  // ───────────────────────────────────────────── drawing
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const j = this.joints, L = this.looks!, { skin, far, dark, dhoti } = this.col, probe = c('#123456'), flat = probe === '#123456' ? null : probe;
    const local = (g: CanvasRenderingContext2D, fn: () => void) => { g.save(); g.translate(fx, fy); g.scale(this.facing, 1); g.lineCap = 'round'; g.lineJoin = 'round'; fn(); g.restore(); };
    const bx = fx - 60, by = fy - 76, bw = 120, bh = 90, rim = '#f2d09a', B = 1.08, { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
    this.far.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, shade(dhoti, 0.66), far, j.hpB, j.knB, j.anB, j.toeB, j.tdB, B);
      arm(g, j.shB, j.elB, j.haB, tone(far), B);
      fillWith(g, tone(STRAP), () => capsule(g, mid(j.elB, j.haB, 0.35), mid(j.elB, j.haB, 0.9), 2, 1.6));
      // the basket, riding on his back
      const o = P(chest, fUp, -8.4, uUp, -2.4), up = Math.atan2(uUp.x, -uUp.y);
      g.save(); g.translate(o.x, o.y); g.rotate(up);
      for (const [x, y] of [[-2.8, -8.6], [2.6, -9]]) { fillWith(g, tone('#a4522c'), () => { ellipse(g, x, y + 1.4, 3.4, 3); g.rect(x - 1.7, y - 3, 3.4, 3); }); line(g, [{ x: x - 1.8, y: y - 3 }, { x: x + 1.8, y: y - 3 }], tone('#3a1c12'), 0.9); line(g, [{ x, y: y - 3 }, { x: x + 1, y: y - 5 }], tone('#e6d9b8'), 0.7); }
      fillWith(g, tone(BASKET), () => smoothClosed(g, [{ x: -6, y: -7 }, { x: 5.6, y: -7 }, { x: 5, y: 3 }, { x: 2.6, y: 7.4 }, { x: -3, y: 7.4 }, { x: -5.6, y: 3 }], 0.6));
      for (const y of [-4, -0.6, 2.8]) line(g, [{ x: -5.6, y }, { x: 0, y: y + 0.8 }, { x: 5.2, y }], tone(BASKET_DARK), 0.8);
      for (const x of [-3, 0, 3]) line(g, [{ x: x * 1.1, y: -6.4 }, { x: x * 0.8, y: 6.6 }], tone(BASKET_DARK), 0.6);
      line(g, [{ x: -6, y: -7 }, { x: 0, y: -6.2 }, { x: 5.8, y: -7 }], tone('#d2a95c'), 1.5);
      g.restore();
    }), flat, rim, 0.32, null);
    if (!flat && !this.dead && this.state !== 'broken') { // the match-cord, wound on a stick, its end alight
      const h = j.haB, tip = { x: h.x + 6.5, y: h.y - 7 };
      local(ctx, () => { line(ctx, [{ x: h.x - 2, y: h.y + 3 }, tip], '#3a2517', 1.5); line(ctx, [mid(h, tip, 0.5), { x: tip.x + 1.4, y: tip.y - 0.6 }], '#d8c79a', 1); glow(ctx, tip.x + 1.4, tip.y - 0.8, 7 + Math.sin(this.clock * 0.3), '255,140,50', 0.7); fillWith(ctx, '#ffd98a', () => circle(ctx, tip.x + 1.4, tip.y - 0.8, 0.9)); });
    }
    const th = norm(vsub(j.knF, j.hpF)), hang = norm({ x: th.x * 0.5 - uLow.x * 0.5, y: th.y * 0.5 - uLow.y * 0.5 + 0.2 }), side = { x: -hang.y, y: hang.x };
    const a0 = P(hip, fLow, 5.4, uLow, 0.4), b0 = P(hip, fLow, -1.6, uLow, 0.2);
    this.body.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, dhoti, skin, j.hpF, j.knF, j.anF, j.toeF, j.tdF, B);
      torsoVeer(g, j, tone(skin));
      const bl = P(spine, fLow, 2.4, uLow, -2.2); fillWith(g, tone(skin), () => ellipse(g, bl.x, bl.y, 5.2, 5.4, 0.1)); // a well-fed man
      fillWith(g, tone(APRON), () => smoothClosed(g, [P(chest, fUp, 3.6, uUp, -0.6), P(spine, fLow, 7.6, uLow, -1.2), a0, vadd(vadd(a0, vmul(hang, 8)), vmul(side, -0.8)), vadd(b0, vmul(hang, 9)), b0, P(spine, fLow, 0, uLow, -1), P(chest, fUp, -0.2, uUp, -0.8)], 0.7));
      this.head(g, j, tone, false);
    }), flat, rim, 0.46, 'rgba(60,60,100,0.22)');
    if (!flat) local(ctx, () => {
      line(ctx, [P(chest, fUp, 1.6, uUp, -1.4), P(spine, fLow, 4.6, uLow, -1.6), mid(a0, b0, 0.4), vadd(mid(a0, b0, 0.4), vmul(hang, 7))], APRON_LIT, 0.6);
      for (const [f, u, r] of [[4.6, 0.6, 1.2], [2.4, -3.6, 0.9]]) { const q = P(spine, fLow, f, uLow, u); fillWith(ctx, 'rgba(18,12,10,0.55)', () => ellipse(ctx, q.x, q.y, r * 1.4, r, 0.4)); } // scorched
      line(ctx, [P(hip, fLow, -3.4, uLow, 1.8), P(hip, fLow, 5.4, uLow, 1.2)], STRAP, 1.9);
      line(ctx, [P(neck, fUp, -1.8, uUp, 0.2), P(chest, fUp, 1.8, uUp, -1.4), P(chest, fUp, -1.8, uUp, -5.2)], STRAP, 1.6); // the basket's strap
      const bk = P(chest, fUp, 1.8, uUp, -1.4); fillWith(ctx, GOLD_DARK, () => circle(ctx, bk.x, bk.y, 1.1));
      this.head(ctx, j, (k) => k, true);
    });
    const t = this.t, lit = this.state === 'lob' && !this.dead && t > 4 && t < LET_GO;
    if (lit) local(ctx, () => { const d = norm(vsub(j.haF, j.elF)); ctx.save(); ctx.translate(j.haF.x + d.x * 5, j.haF.y + d.y * 5); ctx.rotate(Math.atan2(d.y, d.x) + Math.PI / 2 - (t > 26 ? 0 : 1.2)); if (flat) { fillWith(ctx, flat, () => circle(ctx, 0, 0, 5)); } else drawPot(ctx, this.clock, t > 13); ctx.restore(); });
    this.front.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      arm(g, j.shF, j.elF, j.haF, tone(skin), B);
      fillWith(g, tone(STRAP), () => capsule(g, mid(j.elF, j.haF, 0.35), mid(j.elF, j.haF, 0.88), 2.1, 1.7));
      fillWith(g, tone(skin), () => circle(g, j.haF.x, j.haF.y, 1.7));
    }), flat, rim, 0.42, null);
    if (!flat) local(ctx, () => { band(ctx, j.elF, j.haF, 0.42, 2, GOLD_DARK, 0.6); band(ctx, j.elF, j.haF, 0.82, 1.7, GOLD_DARK, 0.6); line(ctx, [mid(j.shF, j.elF, 0.3), mid(j.shF, j.elF, 0.8)], dark, 0.5); });
    void L;
  }

  /** A round sooty face, brows burnt off, a rag tied round a bald head. */
  private head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const L = this.looks!, { skin, dark, wrap } = this.col;
    if (!detail) fillWith(g, tone(dark), () => capsule(g, vadd(j.neck, vmul(j.uUp, -1.2)), vadd(j.head, vmul(j.uUp, -0.6)), 2.5, 2.2));
    g.save(); g.translate(j.head.x, j.head.y); g.rotate(j.headRot); g.translate(0, -1.5);
    if (!detail) {
      fillWith(g, tone(skin), () => smoothClosed(g, [{ x: 1.6, y: -5.8 }, { x: 3.6, y: -3 }, { x: 3.5, y: -0.6 }, { x: 4.9, y: 1.1 }, { x: 3.6, y: 1.8 }, { x: 3.6, y: 3.3 }, { x: 1.6, y: 4.3 }, { x: -1, y: 3.2 }, { x: -3, y: 0.9 }, { x: -3.6, y: -2.6 }, { x: -1.6, y: -5.6 }], 0.9));
      beardShape(g, L, tone(HAIR));
      const f = Math.sin(this.clock * 0.08) * 0.5; // the knot at the back
      fillWith(g, tone(shade(wrap, 0.7)), () => { g.moveTo(-3, -2.6); g.quadraticCurveTo(-6, -2.6, -8.4, 0.6 + f); g.lineTo(-6.4, 1.4 + f); g.quadraticCurveTo(-4.6, -0.6, -3, -1.2); g.closePath(); });
      fillWith(g, tone(wrap), () => smoothClosed(g, [{ x: 3.9, y: -1.9 }, { x: 3.7, y: -4.1 }, { x: 0.4, y: -4.6 }, { x: -3.6, y: -3.7 }, { x: -3.7, y: -1.4 }, { x: 0.4, y: -2.4 }], 0.7));
      g.restore(); return;
    }
    g.lineCap = 'round';
    line(g, [{ x: 3.6, y: -3.1 }, { x: 0.4, y: -3.6 }, { x: -3.4, y: -2.6 }], shade(wrap, 0.66), 0.55);
    line(g, [{ x: 0.2, y: -5.2 }, { x: 1.6, y: -5 }], shade(skin, 1.5), 0.6); // the shine on his crown
    faceDetails(g, L, HAIR, skin, GOLD_DARK);
    g.globalAlpha *= 0.5; fillWith(g, HAIR, () => { ellipse(g, 1.2, 1.2, 1.5, 0.8, 0.5); ellipse(g, -1.6, -0.6, 1, 0.7, 0); }); g.globalAlpha /= 0.5; // soot
    const hurt = this.state === 'broken' || this.state === 'flinch' || this.dead || this.seized > 0;
    if (hurt) line(g, [{ x: 1.8, y: -0.4 }, { x: 3.1, y: -0.1 }], HAIR, 0.6);
    else { const big = this.state === 'afire' ? 1.5 : 1.15; fillWith(g, '#f4ead6', () => ellipse(g, 2.4, -0.4, 0.95 * big, 0.72 * big, 0.1)); fillWith(g, HAIR, () => circle(g, 2.8, -0.35, 0.42)); }
    g.restore();
  }
}

/** A pot in flight: his until someone hits it. */
export class Bomb implements Actor {
  /** struck by the hero: it goes off against the first foe it meets */
  mine = false;
  private t = 0;
  private spin = 0;
  private fuse = 118;
  private met = false;
  constructor(private s: Shot, private thrower: Enemy) {}
  get at(): Vec { return this.s; }

  /** On its way back to the man who threw it (or just away, if he is not over there). */
  private home(w: World, dir: number, vx: number, vy: number) {
    const e = this.thrower, s = this.s, dx = e.cx - s.x;
    this.mine = true; this.fuse = Math.max(this.fuse, 60);
    if (!e.dead && Math.sign(dx) === dir && Math.abs(dx) < 380 && Math.abs(e.cy - s.y) < 230) { const T = clamp(Math.abs(dx) / 470, 0.24, 0.7); s.vx = dx / T; s.vy = (e.cy - s.y) / T - (PULL * T) / 2; } else { s.vx = vx; s.vy = vy; }
    w.fx.push(new Ring(s.x, s.y, 3, 22, 0.22, GOLD, 2.5)); w.fx.push(new HitSpark(s.x, s.y, 18, 0.13, '#fff1c8'));
  }

  /** The wind sends it back. */
  gust(w: World, box: Rect, dir: number) { const s = this.s; if (!this.mine && s.x > box.x && s.x < box.x + box.w && s.y > box.y && s.y < box.y + box.h) this.home(w, dir, dir * 470, -200); }

  update(w: World): boolean {
    this.t++; this.fuse--;
    const s = this.s, p = w.player, knock = flyPot(w.map, s);
    if (knock > 80) { sfx.play('clay', clamp(knock / 500, 0.3, 1)); w.particles.dust(s.x, s.y + 3, 3); }
    this.spin += s.vx * DT * 0.05;
    if (this.t % 2 === 0) w.particles.embers(s.x, s.y - 6, 1, '#ffd257', 26);
    if (this.fuse === 34) sfx.play('fuse', 1.4);
    const box = { x: s.x - 9, y: s.y - 9, w: 18, h: 18 };
    for (const hb of w.hitboxes) { // his sword finds it
      if (hb.team !== 'player' || hb.kind === 'proj' || hb.hitSet.has(this) || !overlap(hb, box)) continue;
      hb.hitSet.add(this);
      const f = p.facing;
      sfx.play('clay'); sfx.play('hit', 0.4); w.time.stop(5); w.camera.addTrauma(0.15);
      if (hb.kind === 'pogo') { s.vx = f * 90; s.vy = 60; this.mine = true; this.fuse = Math.max(this.fuse, 30); p.pogo(w); }
      else if (hb.kby <= -280) { s.vx = f * 50; s.vy = -520; this.mine = true; this.fuse = Math.max(this.fuse, 60); }
      else if (hb.kind === 'sweep') { s.vx = f * 440; s.vy = -50; this.mine = true; this.fuse = Math.max(this.fuse, 50); }
      else this.home(w, f, f * (hb.kind === 'slash' ? 390 : 500), -210);
      break;
    }
    if (!this.mine && !this.met && p.state !== 'dead' && p.state !== 'attack' && // (his blade is on its way: let it come)
      overlap(box, p.hurtbox()) && Math.hypot(s.vx, s.vy) > 90) {
      const dir = Math.sign(s.vx) || -p.facing, win = p.parryWindow();
      this.met = true;
      if (win === 'perfect') { perfectParry(w, hitbox({ ...box, team: 'enemy', owner: this.thrower, hitSet: new Set(), damage: 12, kind: 'proj' }), dir); this.home(w, -dir, -dir * 420, -240); }
      else { s.vx *= -0.3; s.vy = -110; sfx.play('clay', 0.7); } // it only knocks against him: the fuse is what matters
    }
    if (this.fuse > 0 && !(this.mine && struckBy(w, s))) return true;
    burst(w, s.x, s.y, this.thrower);
    return false;
  }
  draw(c: CanvasRenderingContext2D) {
    const hot = this.fuse < 34 && this.fuse % 8 < 4, k = this.fuse < 34 ? 1 + 0.14 * Math.sin(this.fuse * 0.8) : 1;
    if (this.fuse < 50 && !this.mine) glow(c, this.s.x, this.s.y, BLAST * 0.6, '255,90,40', 0.25 + (hot ? 0.25 : 0));
    c.save(); c.translate(this.s.x, this.s.y); c.rotate(this.spin); c.scale(1.15 * k, 1.15 * k); drawPot(c, this.t, true);
    if (hot) { c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(255,140,60,0.75)'; c.beginPath(); c.arc(0, 0.8, 4.6, 0, TAU); c.fill(); }
    c.restore();
  }
}

/** The basket, a moment after its owner. */
class Basket implements Actor {
  private t = 0;
  constructor(private x: number, private y: number) {}
  update(w: World) { if (++this.t % 3 === 0) w.particles.sparks(this.x, this.y, 2, '#ffd257'); if (this.t < 9) return true; burst(w, this.x, this.y, null); return false; }
  draw(c: CanvasRenderingContext2D) { glow(c, this.x, this.y, lerp(10, 40, this.t / 9), '255,170,70', 0.7); }
}

/** It goes off, and it does not ask whose side anyone is on. */
function burst(w: World, x: number, y: number, by: Enemy | null) {
  blast(w, x, y);
  const p = w.player, h = p.hurtbox(), d = Math.hypot(clamp(x, h.x, h.x + h.w) - x, clamp(y, h.y, h.y + h.h) - y);
  if (d < BLAST - 8) enemyHitsPlayer(w, hitbox({ ...h, team: 'enemy', owner: by, hitSet: new Set(), damage: Math.round(22 * (1 - 0.4 * (d / BLAST))), kind: 'slam', srcX: x, crush: 1.6, parryable: true }));
}
