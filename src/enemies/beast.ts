import { approach, clamp, easeInOut, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import type { Hitbox, Perilous } from '../combat/hitbox';
import { Ring, TextPop } from '../render/fx';
import { GOLD } from '../render/particles';
import { RimLayer } from '../character/warrior';
import { AIL, AilKind } from '../combat/ailment';
import { T } from '../tuning';
import { Stage } from '../render/body3';
import { form } from '../render/solid';
import type { Champion, Threat } from './champion';
import { Col, Enemy, HitResult } from './enemy';
import { STAMP, STEP } from './keyed';
import type { World } from '../world';

export type C = CanvasRenderingContext2D;
export type Tone = (c: string) => string;
type Num = number | number[];
type RigLike<R> = { [K in keyof R]: Num };
export interface BKey<R> { t: number; r: Partial<R>; ease?: (k: number) => number }
export interface BeastBlow<R> {
  hit: number; next: number; end: number; dmg: number; peril?: Perilous;
  box: { ox: number; oy: number; w: number; h: number };
  /** how far from him his step brings the hero: he comes on until then */
  reach: number; frames?: number; kbx?: number; kby?: number; crush?: number;
  /** a thrust that is stepped on: how it is held to the ground */
  pinned?: Partial<R>;
  keys: BKey<R>[];
}
export function between<R extends RigLike<R>>(a: R, b: R, k: number): R {
  const out = {} as R;
  for (const q in a) { const x = a[q] as Num, y = b[q] as Num; out[q] = (Array.isArray(x) ? x.map((v, i) => lerp(v, (y as number[])[i], k)) : lerp(x, y as number, k)) as R[typeof q]; }
  return out;
}
export function rigAt<R extends RigLike<R>>(stand: R, keys: BKey<R>[], t: number): R {
  const full = (k: BKey<R>): R => ({ ...stand, ...k.r }), z = keys.length - 1;
  if (t >= keys[z].t) return full(keys[z]);
  for (let i = 0; i < z; i++) if (t < keys[i + 1].t) { const a = keys[i], b = keys[i + 1], k = clamp((t - a.t) / (b.t - a.t), 0, 1); return between(full(a), full(b), b.ease ? b.ease(k) : k); }
  return full(keys[0]);
}

/**
 * A beast large enough for a ring of its own. Nothing with two legs moves like it, so each has its own rig (`R`: named
 * numbers) and keys; what they share is the way they fight, which is everybody's: a windup that can be read, one sign
 * STEP frames before the blow lands, a string that leaves an opening when its last blow is turned, one life or two.
 */
export abstract class Beast<R extends RigLike<R>> extends Enemy implements Champion {
  protected rig: R; private from: R; private blend = 99; private blendLen = 10; private key = '';
  protected clock = 0; protected shaken = 0; protected walk = 0; protected pace = 0;
  protected string: string[] = []; protected idx = 0; protected hold = 0; protected cd = 46; protected last = '';
  protected acting = false; protected landed = false; protected final = false; protected goal = 0;
  protected book: Record<string, BeastBlow<R>> = {};
  protected strings: { blows: string[]; near: number; far: number }[] = [];
  protected want = 100; protected span = 170; protected farAt = 120; protected speed = 58; protected reel = 48; protected riseLen = 74;
  protected layers = [new RimLayer(1), new RimLayer(1), new RimLayer(1), new RimLayer(1)];

  /**
   * Its weight. Every footfall and every blow presses it down (`sag`, px) and tips it (`lurch`, radians), and it comes
   * back slowly, past where it was; it takes a while to get going and to stop. `mass` 0 = it does not walk.
   */
  protected sag = 0; private sagV = 0; protected lurch = 0; private lurchV = 0; protected mass = 1; protected stride = 30; private foot = 0;
  protected press(down: number, tip = 0) { this.sagV += down; this.lurchV += tip; }

  /**
   * Which way its body is turned: 0 = right, a quarter turn = at us, a half = left. It stands a little askew (`askew`), so
   * that there is always a far side to it, and comes round by way of facing us (see render/body3).
   */
  protected yaw = 0; private yawV = 0; protected askew = 0.42; private setYaw = false;
  protected stage(g: C, tone: Tone, look = 0.13) { return new Stage(g, tone, this.yaw, look, 1 / Math.cos(this.askew)); }
  /** 1 = turned as far right as it stands, -1 = as far left */
  protected get side() { return clamp((Math.PI / 2 - this.yaw) / (Math.PI / 2 - this.askew), -1, 1); }

  /** Its breath: off, about to come, or on it. Close to it then, the gauge fills (see combat/ailment). */
  protected breath: AilKind | null = null; protected breathR = 92; private air_: 'off' | 'tell' | 'on' = 'off'; private airT = 0; protected airK = 0;
  get breathing() { return this.air_ === 'on'; }
  /** put out: thrown back, or brought to its knees */
  protected douse(frames = 0) { if (this.air_ !== 'off') sfx.play('gust', 0.6); this.air_ = 'off'; this.airT = -frames; }
  private breathe(w: World) {
    if (!this.breath) return; const p = w.player, a = AIL[this.breath], live = !this.dead && !this.invuln && !['idle', 'broken', 'rise', 'dead'].includes(this.state) && !this.slain; this.airT++;
    if (!live) { this.air_ = 'off'; this.airT = Math.min(this.airT, 120); }
    if (this.air_ === 'off') { if (live && this.airT > T.auraOff * (this.phase === 2 ? 0.7 : 1)) { this.air_ = 'tell'; this.airT = 0; sfx.play('inhale', 1); } }
    else if (this.air_ === 'tell') { if (w.frame % 2 === 0) { const q = Math.random() * 6.3, r = this.breathR * (1.1 + Math.random() * 0.4); w.particles.spawn({ type: 'drop', x: this.cx + Math.cos(q) * r, y: this.feetY - Math.abs(Math.sin(q)) * r * 0.8, vx: -Math.cos(q) * r * 1.6, vy: Math.abs(Math.sin(q)) * r * 0.8, life: 0.55, size: 1.6, color: a.col }); } if (this.airT >= T.auraTell) { this.air_ = 'on'; this.airT = 0; sfx.play(this.breath === 'venom' ? 'hiss' : 'gust', 1); w.camera.addTrauma(0.15); } }
    else {
      if (w.frame % 4 === 0) { const x = this.cx + rand(-1, 1) * this.breathR; w.particles.spawn({ type: 'mist', x, y: this.feetY - rand(2, 60), vx: rand(-14, 14), vy: rand(-26, -8), life: 1, size: rand(4, 8), color: `rgba(${a.rgb},0.4)`, drag: 0.97 }); }
      if (Math.abs(p.cx - this.cx) < this.breathR && p.y + p.h > this.feetY - 130 && p.y < this.feetY + 30) p.ail.add(w, this.breath, T.auraFill);
      if (this.airT >= T.auraOn) this.douse();
    }
    this.airK += ((this.air_ === 'on' ? 1 : this.air_ === 'tell' ? 0.35 * (this.airT / T.auraTell) : 0) - this.airK) * 0.12;
  }
  /** the reach of it, on the ground: inside this line it is on him */
  protected drawBreath(ctx: C, fx: number, fy: number) {
    const k = this.airK; if (!this.breath || k < 0.02) return; const a = AIL[this.breath], R = this.breathR, t = this.clock * 0.05; ctx.save(); ctx.translate(fx, fy);
    const g = ctx.createRadialGradient(0, -26, 10, 0, -26, R * 1.05); g.addColorStop(0, `rgba(${a.rgb},${0.26 * k})`); g.addColorStop(0.7, `rgba(${a.rgb},${0.13 * k})`); g.addColorStop(1, `rgba(${a.rgb},0)`); ctx.fillStyle = g; ctx.fillRect(-R * 1.1, -140, R * 2.2, 146);
    ctx.lineCap = 'round'; for (const [w, al] of [[5, 0.25], [1.8, 0.85]]) { ctx.strokeStyle = `rgba(${a.rgb},${al * k})`; ctx.lineWidth = w; ctx.beginPath(); ctx.ellipse(0, 1, R * Math.min(1, 0.6 + 0.4 * k), 7, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = `rgba(${a.rgb},${0.6 * k})`; for (let i = 0; i < 9; i++) { const q = i / 9 * Math.PI * 2 + t * 0.3, x = Math.cos(q) * R * 0.97, h = 7 + 5 * Math.sin(t * 2 + i * 1.9), s = Math.sin(q) * 6; if (this.breath === 'chill') { ctx.beginPath(); ctx.moveTo(x - 2.6, s + 1); ctx.lineTo(x + Math.sign(x) * 1.5, s - h - 4); ctx.lineTo(x + 2.6, s + 1); ctx.fill(); } else { ctx.beginPath(); ctx.ellipse(x, s - h * 0.6, 2.2, h * 0.7, 0, 0, 7); ctx.fill(); } }
    ctx.restore();
  }

  /** What it does to whoever stands under it, or has cut at it four times running: the name of a blow. */
  protected shove = ''; private near = 0;
  protected fedUp(_w: World) { if (!this.shove || this.near < -120 || !this.grounded || !['stance', 'turn'].includes(this.state)) return false; this.near = -240; this.start([this.shove]); this.hold = 0; return false; } // (the cut lands; it has made up its mind)

  constructor(x: number, y: number, w: number, h: number, name: string, hp: number, lives: 1 | 2, protected stand: R) {
    super(x, y, w, h, hp);
    this.name = name; this.killName = name.toLowerCase(); this.rig = this.from = stand;
    this.isBoss = true; this.lives = lives; this.poiseMax = 99999; this.kbResist = 1;
    this.vitalityMult = 0.36; this.staggerKeepsVitality = true; this.answerPostureMult = 0.6; this.deflectStagger = 0; this.guardStates = [];
    this.chakraDrop = 50; this.markLift = 24;
  }
  get marks() { return this.lives === 2 && this.phase === 1 ? 2 : 1; }
  get beaten() { return this.dead; }
  get ready() { return this.state === 'stance'; }
  get lands() { return this.landed; }
  get bulk() { return 4; }
  recoverState() { return 'stance'; }
  brokenLen() { return 180; }

  // ───────────────────────────────────────────── blows
  wait(frames: number) { this.cd = frames; if (this.state === 'idle') this.setState('stance'); }
  act(blows: string[]) { this.acting = true; this.start(blows); }
  /** how long it stands between one string and the next: 1 as a champion does, less for a boss */
  protected calm = 1;
  protected start(blows: string[]) { this.string = blows; this.idx = 0; this.blow(); }
  protected blow() { this.hold = this.acting ? 0 : Math.random() < 0.35 ? 14 : 0; this.last = this.string[0]; this.newAttack(); this.setState('blow'); }
  protected get blowName() { return this.string[this.idx]; }
  protected get current(): BeastBlow<R> { return this.book[this.blowName]; }
  protected timeline(t = this.t): number { const still = this.current.hit - STEP; return t <= still ? t : Math.max(still, t - this.hold); }
  protected answerTo(k?: Perilous): Threat['answer'] { return k === 'sweep' ? 'jump' : k === 'grab' ? 'dodge' : k === 'thrust' ? 'stamp' : 'deflect'; }
  threat(): Threat | null {
    if (this.state !== 'blow') return null;
    const t = this.timeline(), b = this.current, still = b.hit - STEP;
    if (t >= b.hit) return null;
    return { in: b.hit - t + (this.t <= still ? this.hold : t === still ? Math.max(0, this.hold - (this.t - still)) : 0), answer: this.answerTo(b.peril) };
  }
  onParried(w: World, hb?: Hitbox) {
    super.onParried(w, hb); this.airT -= 40; this.shaken = 1; this.press(-1.6, -0.05);
    if (this.state === 'blow' && this.idx >= this.string.length - 1 && this.opens()) { this.stagger(this.reel); this.douse(200); }
  }
  /** does turning this blow leave him open? */
  protected opens() { return true; }
  receiveHit(hb: Hitbox, w: World): HitResult { if (this.state === 'rise') return 'immune'; const r = super.receiveHit(hb, w); if (r === 'hit') { this.shaken = Math.max(this.shaken, 0.35); this.press(0.5, -0.008); } return r; }
  protected cry = 'roar' as 'roar' | 'growl' | 'hiss' | 'trumpet' | 'clack';
  protected voice(v = 1) { sfx.play(this.cry, v); }
  die(w: World) {
    if (!this.final) { this.hp = 1; if (this.state !== 'broken') this.postureBreak(w); return; }
    super.die(w); w.time.slowmo(this.lives === 2 ? 1.2 : 0.8, 0.32); input.rumble(420, 1, 1); w.camera.addTrauma(0.6);
  }
  postureBreak(w: World) { super.postureBreak(w); this.douse(300); this.press(5); this.voice(0.9); sfx.play('slam', 1); w.camera.addTrauma(0.45); for (const x of [-34, 0, 34]) w.particles.dust(this.cx + x, this.feetY, 8); }
  deathblow(w: World) {
    if (this.marks === 1) { this.final = true; super.deathblow(w); return; }
    this.phase = 2; this.hp = this.maxHp; this.posture = 0; this.perilousT = 999; this.setState('rise'); this.vx = 0; this.turned(w);
    w.fx.push(new TextPop(this.cx, this.y - 26, 'One mark remains', GOLD, 10, 1.4));
  }
  /** what its second life brings */
  protected turned(_w: World) { /* nothing */ }

  // ───────────────────────────────────────────── deciding
  update(w: World) { this.landed = false; super.update(w); this.animate(w); this.breathe(w); }
  /** something only it does, between strings: true if it has begun it */
  protected fancy(_w: World, _adx: number): boolean { return false; }
  /** a state only it has: true if this was one */
  protected own(_w: World): boolean { return false; }
  think(w: World) {
    const p = w.player, adx = this.distX(w), side = Math.sign(p.cx - this.cx) || 1; this.goal = p.cx;
    switch (this.state) {
      case 'idle': this.vx = 0; if (!this.invuln && this.notices(w, 380, 160)) this.setState('stance'); break;
      case 'stance': {
        const was = this.vx; let go = 0; this.vx = 0; if (this.invuln) { this.facing = side; break; }
        this.acting = false; if (!w.works && !w.battle) this.engaged = true; if (p.state === 'dead') break;
        this.near = adx < this.w * 0.5 + 16 ? this.near + 1 : Math.min(0, this.near + 1); if (this.shove && this.near > 22 && !this.busy(w)) { this.near = -240; this.start([this.shove]); break; } // (once, and then he may fight there a while)
        if (side !== this.facing && adx > 14) { this.setState('turn'); break; }
        if (adx > this.want + 26) go = this.facing * this.speed; else if (adx < this.want - 40) go = -this.facing * this.speed * 0.6;
        this.vx = approach(was, go, this.mass ? 5.5 : 12);
        if (this.cd > 0) { this.cd--; break; }
        if (!this.busy(w) && (this.fancy(w, adx) || adx >= this.span)) break;
        if (!this.busy(w)) this.start(this.choose(adx));
        break;
      }
      case 'turn': this.vx = 0; if (this.t === 11) this.facing *= -1; if (this.t >= 22) { this.cd = Math.max(8, this.cd - 14); this.setState('stance'); } break;
      case 'blow': this.strike(w); break;
      case 'rise': this.vx = 0; if (this.t === 34) { this.voice(1); w.camera.addTrauma(0.5); w.fx.push(new Ring(this.cx, this.cy, 10, 130, 0.5, '#ffe6b0', 4)); } if (this.t >= this.riseLen) { this.cd = 10; this.setState('stance'); } break;
      case 'flinch': this.setState('stance'); break;
      case 'stagger': if (this.t >= this.staggerFrames) { this.cd = 24; this.setState('stance'); } break;
      default: if (!this.own(w)) this.setState('stance');
    }
  }
  /** its own shots are in the air: it does not come at him as well */
  protected busy(w: World) { return w.projectiles.some((q) => q.owner === this && q.team === 'enemy'); }
  protected choose(adx: number): string[] {
    const far = adx > this.farAt, list = this.strings.map((s) => [s.blows, (far ? s.far : s.near) * (s.blows[0] === this.last ? 0.4 : 1)] as const);
    let r = Math.random() * list.reduce((a, [, k]) => a + k, 0);
    for (const [b, k] of list) if ((r -= k) <= 0) return b;
    return this.strings[0].blows;
  }

  protected strike(w: World) {
    const b = this.current, t = this.timeline(), still = b.hit - STEP, moved = this.t === 0 || t !== this.timeline(this.t - 1); this.vx = 0;
    if (b.peril && this.t === 1) this.announcePerilous(b.peril, b.hit + this.hold);
    const ahead = (w.player.cx - this.cx) * this.facing;
    if (t < still - 6 && ahead < -10) this.facing *= -1;
    if (moved && t >= still + 3 && t <= b.hit - STAMP + 2 && ahead > 0) this.vx = this.facing * clamp((ahead - b.reach) * 8, 0, 250);
    if (moved && t === b.hit - 3) sfx.play('swishHeavy', 1);
    if (moved && t === b.hit) { this.landed = true; this.press(b.dmg ? 2.6 : 0.8, 0.035); this.lands_(w, this.blowName); }
    if (moved) this.during(w, this.blowName, t);
    if (this.state !== 'blow') return;
    if (t >= b.hit && t < b.hit + (b.frames ?? 5)) this.hurt(w, b);
    if (this.idx < this.string.length - 1 && t >= b.next) {
      if (this.distX(w) < this.span + 50 && w.player.state !== 'dead') { this.idx++; if (ahead < -12) this.facing *= -1; this.blow(); return; }
      this.string = this.string.slice(0, this.idx + 1);
    }
    if (t >= b.end) { this.cd = Math.round(rand(26, 56) * this.calm); this.setState('stance'); }
  }
  protected hurt(w: World, b: BeastBlow<R>, box = b.box) {
    this.emit(w, box.ox, box.oy, box.w, box.h, b.peril
      ? { damage: b.dmg, perilous: b.peril, unblockable: true, parryable: b.peril === 'thrust', kind: 'heavy', kbx: this.facing * (b.kbx ?? 230), kby: b.kby ?? -220, hitstop: 7, shake: 0.35 }
      : { damage: b.dmg, kbx: this.facing * (b.kbx ?? 280), kby: b.kby ?? -110, hitstop: 8, kind: 'heavy', shake: 0.35, crush: b.crush ?? 1.2 });
  }
  /** the frame a blow lands: noise, dust */
  protected lands_(_w: World, _name: string) { /* quiet */ }
  /** every drawn frame of a blow */
  protected during(_w: World, _name: string, _t: number) { /* nothing */ }

  // ───────────────────────────────────────────── moving
  /** its body in every state that is not a blow */
  protected abstract rest(mode: string, w: World): R;
  private animate(w: World) {
    this.clock++; this.shaken *= 0.92; const v = (this.x - this.px) * this.facing; this.pace += (Math.abs(v) - this.pace) * 0.2; this.walk += v;
    this.sagV += -this.sag * 0.075; this.sagV *= 0.84; this.sag = clamp(this.sag + this.sagV, -7, 12); this.lurchV += -this.lurch * 0.075; this.lurchV *= 0.86; this.lurch = clamp(this.lurch + this.lurchV, -0.16, 0.16);
    if (this.mass && this.grounded && !this.dead) { const f = Math.floor(this.walk / this.stride); if (f !== this.foot) { this.foot = f; if (this.pace > 0.35) this.footfall(w, f); } }
    { const to = (this.state === 'turn' && this.t < 11 ? -this.facing : this.facing) > 0 ? this.askew : Math.PI - this.askew; if (!this.setYaw) { this.yaw = to; this.setYaw = true; } this.yawV += (to - this.yaw) * 0.05; this.yawV *= 0.72; this.yaw = clamp(this.yaw + this.yawV, this.askew - 0.12, Math.PI - this.askew + 0.12); }
    const held = this.seized > 0 || !!this.slain, s = this.dead ? 'dead' : held ? 'broken' : this.mien, mode = s === 'stagger' && this.pin >= 0 ? 'pinned' : s === 'blow' ? `blow${this.idx}${this.blowName}` : s === 'turn' || s === 'idle' ? 'stance' : s;
    if (mode !== this.key) { this.key = mode; this.from = this.rig; this.blend = 0; this.blendLen = s === 'broken' || s === 'dead' ? 18 : s === 'stagger' ? 9 : s === 'blow' && this.idx ? 8 : 13; }
    const under = s === 'stagger' && this.pin >= 0 && this.string.length ? this.current : null; // (the hero's foot is on it)
    const r = under?.pinned ? between(rigAt(this.stand, under.keys, under.hit), { ...this.stand, ...under.pinned }, this.pin) : s === 'blow' ? rigAt(this.stand, this.current.keys, this.timeline()) : this.rest(mode, w);
    this.blend++; const k = clamp(this.blend / this.blendLen, 0, 1); this.rig = k < 1 ? between(this.from, r, easeInOut(k)) : r;
  }

  /** a foot comes down: it is heard, and felt */
  protected footfall(w: World, f: number) {
    this.press(1.5 * this.mass, (f % 2 ? 1 : -1) * 0.012); sfx.play('land', 0.55 * this.mass); sfx.play('step', 0.8);
    w.particles.dust(this.cx + this.facing * (f % 2 ? 34 : -30), this.feetY, 3, -this.facing); w.camera.addTrauma(0.07 * this.mass);
  }

  // ───────────────────────────────────────────── drawing
  /** the shadow it stands in */
  protected ground(ctx: C, fx: number, fy: number, rx: number, a = 0.42) {
    ctx.save(); ctx.translate(fx, fy + 1); ctx.scale(1, 0.09); const g = ctx.createRadialGradient(0, 0, rx * 0.25, 0, 0, rx); g.addColorStop(0, `rgba(16,8,24,${a})`); g.addColorStop(0.6, `rgba(16,8,24,${a * 0.6})`); g.addColorStop(1, 'rgba(16,8,24,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, 7); ctx.fill(); ctx.restore();
  }
  /** One part of it, with the light along its edge. Its feet at 0,0; which way it is turned is the stage's business. */
  protected part(i: number, ctx: C, fx: number, fy: number, c: Col, box: number[], paint: (g: C, tone: Tone, plain: boolean) => void, rim = '#ffd9a0', rimW = 0.9, shade: string | null = 'rgba(40,40,90,0.24)') {
    const probe = c('#123456'), flat = probe === '#123456' ? null : probe, [reach, up, down, off = 0] = box; // (a box no larger than the part: every pixel of it is worked on several times over)
    form.quick = true; this.layers[i].draw(ctx, fx - reach + off, fy - up, reach * 2, up + down, (g, tone) => { g.save(); g.translate(fx, fy); g.lineCap = 'round'; g.lineJoin = 'round'; paint(g, tone, tone('#123456') === '#123456'); g.restore(); }, flat, rim, rimW, flat ? null : shade); form.quick = false;
  }
}
