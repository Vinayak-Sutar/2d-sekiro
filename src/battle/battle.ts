import { Rect, clamp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { T_EMPTY, TILE } from '../physics/tilemap';
import { moveX } from '../physics/collide';
import { spawnEntity } from '../level/spawner';
import { Dhalait } from '../enemies/dhalait';
import { Golandaz } from '../enemies/golandaz';
import { Padati } from '../enemies/padati';
import type { Enemy } from '../enemies/enemy';
import type { SpawnType } from '../level/level01';
import type { World } from '../world';
import type { Champion } from '../enemies/champion';
import { Arena } from './arena';
import { Entrance } from './entrance';
import { apart, clash, markOf } from './sides';
import { Nishanchi, enlist } from './troops';
import { Stuck, Volley } from './volley';
import { BLOWS, Ram, burstGate } from './ram';

/** A man, and the column he stands in; with no column he comes in from beyond the edge of the picture. */
export interface Post { type: SpawnType; x?: number; /** drops from the wall */ wall?: boolean; /** kept in the hero's hands: he goes for him, always */ chief?: boolean }
/** A champion of theirs, and the piece of the field he is fought on: columns `x0` to `x1`; he stands at `post`; three men of the hero's are ahead at `van`. */
export interface Boss { who: 'mahagada' | 'pattadhar' | 'gajraj' | 'senapati'; title: string; sub: string; x0: number; x1: number; post: number; van: number[] }
/** One stretch of the field: it opens when he passes `go`, and is won when the last of its waves is down, or its champion is. */
export interface Beat { name: string; go: number; waves: Post[][]; fire?: number; /** how many may be on their feet when the next wave comes */ low?: number; ram?: boolean; /** arrows fall while it lasts */ arrows?: boolean; boss?: Boss }
export interface BattleDef {
  /** columns where his own men wait at the start */
  muster: number[];
  /** how many of them there are at any time */
  men: number;
  beats: Beat[];
  /** columns between which arrows fall */
  volleys: [number, number];
  /** the gate: columns and rows, first to last */
  gate: { x0: number; x1: number; y0: number; y1: number };
  /** the column the ram starts from */
  ram: number;
  /** columns on top of the wall that men drop from */
  wall: number[];
}

/** how many may set on the hero at one time, while he has friends by him */
const ON_HIM = 2;

export class Battle {
  /** the stretch being fought or walked to; past the last one, it is over */
  at = 0;
  on = false;
  wave = 0;
  won = false;
  open = false;
  /** the ram has done its work: the gate is cracked from side to side */
  rammed = false;
  arena: Arena | null = null;
  scene: Entrance | null = null;
  champion: Champion | null = null;
  /** his men who went ahead to where a champion is */
  private van: Enemy[] = [];
  /** champions he has already seen come in: next time it goes straight to it */
  private met = new Set<number>();
  private fallen = 0;
  ram: Ram | null = null;
  volley: Volley | null = null;
  stuck = new Stuck();
  /** counts up since the last stretch was won or begun (the banner across the top) */
  t = 0;
  private clock = 0;
  private nextMan = 0;
  private nextShot = 0;
  private cheerT = 0;
  private sent = 0;
  /** of the stretch being fought */
  private men = new Set<Enemy>();
  private chiefs = new WeakSet<Enemy>();

  constructor(private w: World, readonly def: BattleDef) {}
  get beat(): Beat | null { return this.def.beats[this.at] ?? null; }
  private get gateX() { return this.def.gate.x0 * TILE; }
  /** one on one: nobody else on the field, and no way off it */
  get duel() { return this.scene !== null || !!this.arena?.shut; }
  /** the camera keeps to the arena while there is one */
  get room(): Rect | null { if (!this.duel) return null; const r = this.arena!.room; return this.scene && this.beat?.boss?.who === 'gajraj' ? { ...r, w: r.w + 2.2 * TILE } : r; }
  /** the wall still shuts off what is behind it */
  private shut(x: number) { return !this.open && x < this.gateX; }

  /** The ground under a place: the first floor below the height of a man's reach. */
  ground = (x: number): number => {
    const m = this.w.map, tx = clamp(Math.floor(x / TILE), 2, m.w - 3);
    let ty = m.h - 2;
    while (ty > 0 && m.solid(tx, ty - 1)) { if (this.w.level.hide?.(tx, ty - 1)) break; ty--; }
    return ty * TILE;
  };

  // ───────────────────────── mustering
  /** Everyone to his place: at the start, after a rest, and when the hero gets up again. What is won stays won. */
  muster() {
    const w = this.w, { def } = this;
    w.enemies = []; w.allies = []; w.camera.focus = null;
    this.arena = null; this.scene = null; this.champion = null; this.van = []; this.fallen = 0;
    if (def.beats.slice(0, this.at).some((b) => b.ram)) { this.rammed = true; if (this.met.has(this.at) || !this.beat?.boss) this.unbar(); }
    this.on = false; this.wave = 0; this.volley = null; this.men.clear(); this.sent = 0; this.clock = 0; this.nextMan = 400; this.cheerT = 0;
    def.beats.forEach((b, i) => { if (i >= this.at) for (const p of b.waves[0] ?? []) this.foe(p); });
    const home = w.checkpoint.x, start = this.at === 0;
    for (let i = 0; i < def.men; i++) this.man(start ? (def.muster[i] + 0.5) * TILE : home + [-46, 58, -84][i % 3], i);
    w.allies.push(this.stand(enlist(new Nishanchi(start ? (def.muster[def.men] + 0.5) * TILE : home - 30, this.ground(home), 11), 'ally')));
    this.ram = this.open || this.rammed ? null : new Ram((def.ram + 0.5) * TILE, this.ground((def.ram + 0.5) * TILE));
    this.prepare();
  }
  /** Straight into this champion's ring (the boss list): all that comes before it is won, and he has been seen coming in. */
  enter(who: string): boolean {
    const w = this.w, n = this.def.beats.findIndex((b) => b.boss?.who === who); if (n < 0 || this.at > n) return false;
    const b = this.def.beats[n], f = this.def.beats.slice(0, n).reverse().find((q) => q.fire !== undefined)?.fire, fire = f !== undefined ? w.shrines[f] : null;
    if (fire) { for (const s of w.shrines) s.lit = s === fire; w.checkpoint = fire.seat; }
    this.at = n; this.met.add(n); this.muster(); w.allies = [];
    const x = (Math.max(b.go, b.boss!.x0 + 5) + 0.5) * TILE; w.player.place(x, this.ground(x)); w.player.facing = 1;
    return true;
  }
  /** The next stretch belongs to a champion: he is there already, or else some of the men are, and he is not far off. */
  private prepare() {
    const w = this.w, d = this.beat?.boss;
    if (!d) return;
    const x = (d.post + 0.5) * TILE, e = enlist(spawnEntity({ type: d.who, x, y: this.ground(x), facing: -1 }, w), 'foe') as Champion;
    this.champion = this.stand(e); this.fallen = 0;
    if (this.met.has(this.at) || d.who === 'senapati') { w.enemies.push(e); e.invuln = !this.met.has(this.at); }
    if (this.met.has(this.at)) return;
    const near = d.who === 'gajraj' ? w.allies.filter((a) => !a.dead && !(a instanceof Nishanchi)) : [];
    this.van = d.van.map((c, i) => {
      const at = (c + 0.5) * TILE, there = near[i], a = there ?? this.man(d.who === 'gajraj' ? Math.max(w.camera.x - w.camera.viewW / 2 - 40, w.checkpoint.x - 90) - i * 30 : at, i + 1);
      a.order = at; if (d.who === 'gajraj') a.march = 250; return a;
    });
  }
  private stand<E extends Enemy>(e: E): E { e.order = e.cx; e.y = e.py = this.ground(e.cx) - e.h; return e; }
  private man(x: number, i: number) {
    const y = this.ground(x), e = enlist(i % 3 === 1 ? new Dhalait(x, y) : new Padati(x, y), 'ally');
    e.maxHp = e.hp = e.maxHp * 1.35;
    this.w.allies.push(this.stand(e));
    return e;
  }
  private foe(p: Post, x = ((p.x ?? 0) + 0.5) * TILE, y = this.ground(x)): Enemy {
    const w = this.w, e = enlist(spawnEntity({ type: p.type, x, y, facing: -1 }, w), 'foe');
    e.order = e.cx;
    if (p.chief) this.chiefs.add(e);
    if (e instanceof Golandaz) e.climbs = false;
    w.enemies.push(e);
    return e;
  }

  // ───────────────────────── the course of it
  /** Everything that moves in it, for one step. */
  step() {
    const w = this.w, hero = w.player;
    this.clock++; this.t++;
    if (this.cheerT > 0) this.cheer();
    this.direct();
    const duel = this.duel;
    if (!duel && (this.clock % 10 === 0 || w.allies.some((a) => a.mark?.dead) || w.enemies.some((e) => e.mark?.dead))) this.pair();
    if (duel) this.retreat(); else { this.orders(); this.clearance(); }
    for (const e of w.allies) { w.swinging = e; apart(w, e.cx, e.mark ? markOf(e.mark) : hero, w.allies, () => e.update(w)); w.swinging = null; }
    this.scene?.step();
    if (this.scene?.done) { this.scene = null; this.champion!.engaged = true; this.arena!.close(w); }
    for (const e of [...w.enemies]) {
      if (this.scene && e === this.champion) continue; // (the scene moves him)
      if (e.mark && !e.slain) apart(w, e.cx, markOf(e.mark), w.enemies, () => e.update(w)); else e.update(w);
      if (this.won && e.order !== null && Math.abs(e.cx - w.camera.x) > w.camera.viewW * 0.75) e.removed = true; // gone
    }
    w.allies = w.allies.filter((e) => !e.removed);
    if (this.arena) {
      this.arena.step(w);
      if (this.arena.shut) { this.arena.hold(hero); if (!this.scene) this.arena.hold(this.champion!, 14); }
      if (this.arena.gone && !this.scene) this.arena = null;
    }
    if (!duel) this.machines();
    else if (this.volley && (this.scene || !this.volley.update(w, this.stuck.add, []))) this.volley = null;
    this.stuck.update();
    if (!this.won && this.clock % (this.on ? 62 : 124) === 0) sfx.play('drum', this.on ? 0.22 : 0.12); // somewhere behind it all, the drums
  }

  private direct() {
    const w = this.w, hero = w.player, b = this.beat;
    if (!b || hero.state === 'dead') return;
    if (b.boss) { this.single(b, b.boss); return; }
    if (!this.on) {
      if (hero.cx < (b.go + 0.5) * TILE) return;
      this.on = true; this.t = 0; this.wave = 1; this.men.clear();
      for (const e of w.enemies) if (e.order !== null && this.belongs(e)) this.rouse(e);
      sfx.play('horn', 0.9); this.cheerT = 70;
      if (this.at === 0) w.camera.addTrauma(0.2);
      return;
    }
    for (const e of this.men) {
      if (e.dead || e.removed) this.men.delete(e);
      else if (Math.abs(e.cx - hero.cx) > 1150) e.removed = true; // left far behind: he does not hold up the battle
      else if (e.order !== null && e.grounded && e.feetY > this.ground(e.cx) - 8 && e.feetY > (this.def.gate.y0 + 1) * TILE) this.rouse(e); // down off the wall
    }
    const more = b.ram && this.rammed ? undefined : b.waves[this.wave]; // (once the gate is down, that is that)
    if (more) {
      const due = b.ram ? this.ram !== null && (this.ram.at ? this.ram.blows >= 1 : this.ram.x > (this.def.ram + (this.def.gate.x0 - this.def.ram) * (this.wave / b.waves.length)) * TILE) : true;
      if (due && this.men.size <= (b.low ?? 2)) { this.wave++; more.forEach((p, i) => this.send(p, i)); }
      return;
    }
    if (b.ram ? !this.rammed : this.men.size > 0) return;
    this.win(b);
  }
  private win(b: Beat) {
    const w = this.w;
    this.at++; this.on = false; this.t = 0; this.cheerT = 100;
    sfx.play('cheer', 1); sfx.play('horn', 0.6);
    const fire = b.fire !== undefined ? w.shrines[b.fire] : null;
    if (fire) { for (const s of w.shrines) s.lit = s === fire; w.checkpoint = fire.seat; fire.flare(w); }
    if (b.ram) for (const e of w.enemies) if (!e.dead && e.order === null) { e.hp = 0; e.die(w); } // (none of them outlives the gate)
    if (this.beat) { this.prepare(); return; }
    this.won = true;
    w.card = { title: 'The field is won', sub: '' }; w.areaTitleT = 1;
    for (const e of w.enemies) if (!e.dead) { e.mark = null; e.credit = false; e.setState('idle'); e.order = w.map.pxW - 90; e.march = rand(170, 215); } // the rest throw down their courage and run
  }
  /** A champion's stretch: he comes in (once), the ring closes, and it lasts until one of the two is down. */
  private single(b: Beat, d: Boss) {
    const w = this.w, hero = w.player, e = this.champion!;
    if (!this.on) {
      const go = this.met.has(this.at) ? Math.max(b.go, d.x0 + 5) : b.go; // (getting up again, he walks in when he is ready)
      if (hero.cx < go * TILE || !hero.onGround || hero.state === 'deathblow') return;
      this.on = true; this.t = 0;
      this.arena = new Arena(d.x0 * TILE, d.x1 * TILE, w.map.pxH, this.ground);
      w.projectiles = [];
      if (!w.enemies.includes(e)) w.enemies.push(e);
      if (!this.met.has(this.at)) { this.met.add(this.at); this.scene = new Entrance(w, this, e, d, this.van); return; }
      e.order = null; e.engaged = true; e.setState(e.recoverState()); e.wait(60);
      this.arena.close(w);
      w.card = { title: d.title, sub: d.sub }; w.areaTitleT = 1; sfx.play('horn', 0.7);
      return;
    }
    if (!this.scene && e.beaten && ++this.fallen > 70) {
      this.arena!.shut = false; this.champion = null;
      this.win(b);
      for (let i = 0; i < this.def.men; i++) this.man(Math.max(90, w.camera.x - w.camera.viewW / 2 - 50 - i * 44), this.sent++); // they come running
      if (!w.allies.some((a) => a instanceof Nishanchi)) w.allies.push(this.stand(enlist(new Nishanchi(Math.max(80, w.camera.x - w.camera.viewW / 2 - 90), 0, 11), 'ally')));
    }
  }
  /** Those who are not in it get away, back the way they came. */
  private retreat() {
    const w = this.w, x0 = this.arena!.x0;
    for (const a of w.allies) {
      if (a.dead || (this.scene && this.van.includes(a))) continue;
      a.mark = null; a.march = 235; a.order = Math.max(70, x0 - 420);
      if (a.state !== 'idle' && a.state !== a.recoverState()) a.setState(a.recoverState());
      if (a.cx < x0 - 50 || (!this.scene && this.t > 300)) a.removed = true;
    }
  }
  /** The hero's own space: other men's fights drift away from him. */
  private clearance() {
    const w = this.w, hero = w.player;
    for (const a of w.allies) {
      const e = a.mark;
      if (a.dead || !e || e.dead || e.mark !== a || a.state === 'blow' || e.state === 'blow' || a.state === 'broken' || e.state === 'broken') continue;
      const m = (a.cx + e.cx) / 2 - hero.cx, side = Math.sign(m) || 1;
      if (Math.abs(m) < 175) { a.vx += side * 46; e.vx += side * 46; moveX(w.map, a, side * 0.6); moveX(w.map, e, side * 0.6); }
    }
  }
  /** Before the hero moves (see World.step): in an entrance his hands are not his own. */
  hands() { this.scene?.hands(); }
  /** The gate goes, and what is left of the ram with it. */
  smash() {
    if (this.open) return;
    if (this.ram) { burstGate(this.w, this.ram.x, this.ram.y, 60); this.ram = null; }
    this.breakGate();
  }

  /** Posted in the stretch now begun (and not one further on). */
  private belongs(e: Enemy) {
    const next = this.def.beats[this.at + 1];
    return !next || !this.def.beats.slice(this.at + 1).some((b) => b.waves[0]?.some((p) => Math.abs((p.x! + 0.5) * TILE - e.cx) < 3));
  }
  private rouse(e: Enemy) { e.order = null; e.dropsDown = false; this.men.add(e); if (e.state === 'idle') e.setState(e.recoverState()); }

  /** Another comes: from the right, out of the picture; over the wall while it stands; or straight at them. */
  private send(p: Post, i: number) {
    const w = this.w, cam = w.camera;
    let x = p.x !== undefined ? (p.x + 0.5) * TILE : Math.max(cam.x + cam.viewW / 2 + 40 + i * 34, w.player.cx + 300), y: number | undefined;
    if (p.wall) { x = (this.def.wall[i % this.def.wall.length] + 0.5) * TILE; y = (this.def.gate.y0 - 1) * TILE; }
    else if (this.shut(w.player.cx)) x = Math.min(x, this.gateX - 40 - i * 30);
    x = clamp(x, 90, w.map.pxW - 110);
    const e = this.foe(p, x, y);
    if (p.wall) { e.order = (this.def.gate.x0 - 6.5 - i * 0.8) * TILE; e.dropsDown = true; this.men.add(e); } // he runs along the deck and jumps down (see direct)
    else this.rouse(e);
  }

  // ───────────────────────── who fights whom
  private pair() {
    const w = this.w, hero = w.player, here = hero.state !== 'dead';
    const foes = w.enemies.filter((e) => !e.dead && !e.passive && e.order === null), ours = w.allies.filter((a) => !a.dead && !(a instanceof Nishanchi));
    const gap = (a: Enemy, b: { cx: number; cy: number }) => Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy) * 1.4;
    const on = new Map<Enemy, number>();
    let his = 0;
    foes.sort((a, b) => gap(a, hero) - gap(b, hero));
    // whom he has struck, and those who came for him, are his; the rest find someone else
    for (const e of foes) {
      if (e.mark?.dead) e.mark = null;
      const d = gap(e, hero);
      if (here && (this.chiefs.has(e) || e instanceof Golandaz || (e.credit && d < 380) || (his < ON_HIM && d < (e.mark ? 90 : 300)))) { e.mark = null; his++; continue; }
      if (e.mark && gap(e, e.mark) < 360) { on.set(e.mark, (on.get(e.mark) ?? 0) + 1); continue; }
      let best: Enemy | null = null, bd = 520;
      for (const a of ours) { const q = gap(e, a) + (on.get(a) ?? 0) * 110; if (q < bd) { bd = q; best = a; } }
      e.mark = best;
      if (best) on.set(best, (on.get(best) ?? 0) + 1); else his++;
    }
    const taken = new Map<Enemy, number>();
    for (const a of ours) {
      if (a.mark && (a.mark.dead || a.mark.order !== null || gap(a, a.mark) > 330)) a.mark = null;
      if (a.mark && a.mark.mark !== null) { taken.set(a.mark, (taken.get(a.mark) ?? 0) + 1); continue; } // (well matched)
      let best: Enemy | null = null, bd = 300;
      for (const e of foes) {
        if (Math.abs(e.cy - a.cy) > 90 || (here && Math.abs(e.cx - hero.cx) > 560)) continue;
        const q = gap(a, e) + (taken.get(e) ?? 0) * 100 - (e.mark === a ? 150 : 0) + (e.mark === null && here ? 130 : 0); // (his own he is left to)
        if (q < bd) { bd = q; best = e; }
      }
      a.mark = best;
      if (best) taken.set(best, (taken.get(best) ?? 0) + 1);
    }
  }

  /** Those with no one to fight keep up with him, on both sides of him, or go back to the ram. */
  private orders() {
    const w = this.w, hero = w.player, cam = w.camera, b = this.beat;
    const hold = this.at === 0 && !this.on, front = b && !this.on ? Math.max(hero.cx, (b.go - 1) * TILE) : Infinity, wall = this.shut(hero.cx) ? this.gateX - 44 : Infinity;
    let k = 0, free = 0;
    for (const a of w.allies) {
      if (a.dead || this.van.includes(a)) continue; // (those who went ahead stay there)
      const bearer = a instanceof Nishanchi, i = bearer ? 9 : k++;
      if (a.mark) { if (a.order !== null) { a.order = null; if (a.state === 'idle') a.setState(a.recoverState()); } continue; }
      if (hold) { a.order ??= a.cx; continue; }
      const ram = this.ram && b?.ram && this.on && !bearer && free++ < 2 ? this.ram : null;
      const off = bearer ? -205 : [-120, 150, -170, 200][i % 4];
      a.order = clamp(ram ? ram.x - 30 - (free - 1) * 24 : Math.min(hero.cx + off, front, wall), 80, w.map.pxW - 80);
      if (Math.abs(a.cx - hero.cx) > 760 && Math.abs(a.cx - cam.x) > cam.viewW / 2 + 60) { const x = clamp(cam.x - cam.viewW / 2 - 40, 80, w.map.pxW - 80); a.x = a.px = x - a.w / 2; a.y = a.py = this.ground(x) - a.h; a.vy = 0; } // left behind: he turns up
    }
    // a man down, another comes up from the rear
    if (hold || this.won || k >= this.def.men || this.clock < this.nextMan) return;
    const x = cam.x - cam.viewW / 2 - 44;
    this.nextMan = this.clock + 210;
    if (x < 80 || (this.open && x > this.gateX && x < (this.def.gate.x1 + 1) * TILE)) return;
    this.man(x, this.sent++);
  }

  private machines() {
    const w = this.w, hero = w.player, [v0, v1] = this.def.volleys, m = this.ram;
    if (m) {
      const near = this.on && !!this.beat?.ram, clear = !w.enemies.some((e) => !e.dead && Math.abs(e.cx - m.x) < 130 && Math.abs(e.feetY - m.y) < 60);
      const men = w.allies.some((a) => !a.dead && a.order !== null && Math.abs(a.cx - m.x) < 62);
      if (m.update(w, near && clear && men && Math.abs(hero.cx - m.x) < 460, this.gateX, this.ground)) this.rammed = true;
    }
    if (this.volley && !this.volley.update(w, this.stuck.add, this.shields())) { this.volley = null; this.nextShot = this.clock + Math.round(rand(230, 330)); }
    const under = hero.cx > v0 * TILE && hero.cx < v1 * TILE && hero.state !== 'dead' && !!this.beat?.arrows;
    if (!under) this.nextShot = Math.max(this.nextShot, this.clock + 50);
    else if (!this.volley && this.clock >= this.nextShot) this.volley = new Volley(w, clamp(hero.cx + hero.vx * 0.45, v0 * TILE, v1 * TILE), this.ground);
  }
  /** His own shield-bearers hold their shields over whoever is by them. */
  private shields(): Rect[] {
    return this.w.allies.filter((a) => !a.dead && a instanceof Dhalait && a.shield).map((a) => ({ x: a.cx - 24, y: a.y - 6, w: 48, h: 14 }));
  }

  /** A commander's order: arrows, where the hero is standing. */
  shower() { const p = this.w.player; if (!this.volley) this.volley = new Volley(this.w, this.arena ? clamp(p.cx + p.vx * 0.3, this.arena.x0 + 130, this.arena.x1 - 130) : p.cx, this.ground); }

  private breakGate() {
    const w = this.w, { x0, x1, y0, y1 } = this.def.gate, y = (y1 + 1) * TILE;
    this.unbar();
    burstGate(w, ((x0 + x1 + 1) / 2) * TILE, y, (y1 - y0 + 1) * TILE);
    for (const e of w.enemies) if (!e.dead && e !== this.champion && Math.abs(e.cx - this.gateX) < 240 && e.feetY < y - 100) { e.hp = 0; e.die(w); } // what they stood on is gone
  }
  private unbar() {
    const w = this.w, { x0, x1, y0, y1 } = this.def.gate;
    this.open = true;
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) w.map.data[ty * w.map.w + tx] = T_EMPTY;
  }

  private cheer() {
    const w = this.w;
    if (--this.cheerT % 6) return;
    if (this.cheerT > 60 && this.cheerT % 30 === 0) sfx.play('cheer', 0.5);
    for (const a of w.allies) if (!a.dead && a.grounded && !a.mark && Math.random() < 0.34) { a.vy = -rand(110, 185); a.grounded = false; }
  }

  /** Something has gone off among his men. */
  blast(x: number, y: number, r: number) {
    for (const e of this.w.allies) {
      if (e.dead || e.invuln || Math.hypot(e.cx - x, e.cy - y) > r + 8) continue;
      const dir = Math.sign(e.cx - x) || 1;
      e.receiveHit(hitbox({ ...e.hurtbox(), team: 'player', owner: null, hitSet: new Set(), damage: 14, kind: 'proj', srcX: x, kbx: dir * 200, kby: -130 }), this.w);
    }
  }
  /** A blow one soldier swung at another. */
  meet(hb: ReturnType<typeof hitbox>, by: Enemy, e: Enemy) { clash(this.w, hb, by, e); }

  /** Along the top of the picture: where the line stands, 0..1 along the field. */
  get line() { const L = this.w.map.pxW; return { hero: this.w.player.cx / L, marks: this.def.beats.map((b, i) => ({ x: ((b.go + 6) * TILE) / L, won: i < this.at, now: i === this.at, boss: !!b.boss })) }; }
  /** What there is to do, in as few words as will do. */
  get task(): string {
    const b = this.beat;
    if (!b) return '';
    if (b.boss) return '';
    if (!this.on) return this.at === 0 ? 'Lead them out' : 'Forward';
    if (b.ram) return this.ram?.at ? `The gate: ${BLOWS - this.ram.blows}` : 'Keep them off the ram';
    return b.name;
  }

  drawBack(c: CanvasRenderingContext2D, x0: number, x1: number) { this.arena?.draw(c, this.w.frame / 60, false); this.stuck.draw(c, x0, x1); if (this.ram) this.ram.draw(c); }
  drawFront(c: CanvasRenderingContext2D, top: number) { this.volley?.draw(c, top); this.arena?.draw(c, this.w.frame / 60, true); }
}
