import { clamp } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Ring } from '../render/fx';
import { TILE } from '../physics/tilemap';
import type { Champion } from '../enemies/champion';
import type { Enemy } from '../enemies/enemy';
import type { World } from '../world';
import { markOf } from './sides';
import type { Battle, Boss } from './battle';

/** One of his men sent flying: how fast along the ground, how fast up, how many times over. */
type Toss = [along: number, up: number, turns: number];
interface Act { /** not before this frame */ at: number; blows: string[]; /** for each blow that lands, those it takes */ takes: Toss[][] }
interface Script { /** where the hero stands to see it, columns into the ring (6.5) */ stand?: number; /** nearest he comes to the hero, px */ off?: number; /** men who keep their place instead of going at him */ wait?: number; /** when the others go at him (24) */ wake?: number; /** where he comes from, in px past his post */ from: number; /** the picture: px left of his post, and how near */ look: number; zoom: number; acts: Act[]; /** what happens before he is seen */ before?: (s: Entrance, t: number) => void; /** frames he stands over them at the end */ after: number }

const thud = (w: World, x: number, y: number, k: number) => { sfx.play('slam', k); sfx.play('drum', k); w.camera.addTrauma(0.22 + 0.2 * k); w.particles.dust(x, y, Math.round(8 * k)); };

const SCRIPTS: Record<Boss['who'], Script> = {
  // out of the smoke, over everyone's heads, and down in the middle of them
  mahagada: {
    from: 190, look: 90, zoom: 1.18, after: 66,
    before: (s, t) => { if (t === 14 || t === 34) thud(s.w, s.boss.cx - 160, s.boss.feetY, t === 14 ? 0.5 : 0.9); },
    acts: [
      { at: 46, blows: ['leap'], takes: [[[-250, 400, 1], [240, 330, 1]]] },
      { at: 150, blows: ['swing'], takes: [[[-420, 330, 2]]] },
    ],
  },
  // he walks up to three men, and through them
  pattadhar: {
    from: 40, look: 110, zoom: 1.24, after: 74,
    acts: [
      { at: 40, blows: ['whirl'], takes: [[[-210, 300, 1]], [[190, 260, 1]], [[-300, 360, 2]]] },
    ],
  },
  // the gate shakes from the other side
  gajraj: {
    from: 460, look: -50, zoom: 1.1, after: 80, stand: 10.5, off: 172, wait: 1, wake: 150,
    before: (s, t) => {
      const w = s.w, x = s.battle.def.gate.x0 * TILE;
      if (t === 60 || t === 104) { const k = t === 60 ? 0.7 : 1.1; thud(w, x, s.boss.feetY, k); w.particles.stones(x, s.boss.feetY - 60, 14, '#6b472c'); w.fx.push(new Ring(x, s.boss.feetY - 50, 8, 60 * k, 0.3, '#ffe2ad', 3)); }
      if (t === 128) sfx.play('trumpet', 1);
      if (t === 146) s.battle.smash();
    },
    acts: [
      { at: 146, blows: ['trample'], takes: [[[-330, 360, 1]], [[-240, 460, 2]]] },
      { at: 230, blows: ['gore'], takes: [[[-380, 470, 2]]] },
    ],
  },
  // he has been waiting. One blow for each of them
  senapati: {
    from: 0, look: 110, zoom: 1.28, after: 84,
    acts: [{ at: 56, blows: ['side', 'rise', 'cleave'], takes: [[[-230, 260, 1]], [[-170, 420, 1]], [[-300, 210, 1]]] }],
  },
};

/**
 * A champion comes in. The men who were ahead find out who he is, the rest run, and then there are only two people there.
 * The hero is held where he can see it (`stand`); the first time only, and holding `dash` ends it at once.
 */
export class Entrance {
  t = 0; done = false;
  private act = 0; private blow = 0; private over = -1; private held = 0;
  private s: Script;
  constructor(readonly w: World, readonly battle: Battle, readonly boss: Champion, private def: Boss, private van: Enemy[]) {
    this.s = SCRIPTS[def.who];
    boss.x = boss.px = boss.x + this.s.from; boss.order = null; boss.facing = -1; boss.invuln = true;
    boss.setState(boss.recoverState());
    w.camera.focus = { x: this.post - this.s.look, y: boss.feetY - 60, zoom: this.s.zoom, ease: 0.05 };
    w.projectiles = [];
    sfx.play('horn', 0.7);
  }
  private get post() { return (this.def.post + 0.5) * TILE; }
  private get stand() { return (this.def.x0 + (this.s.stand ?? 6.5)) * TILE; }
  /** where the picture is, while it lasts */
  get eye() { return this.post - this.s.look - 30; }
  /** how far along holding the button to pass it over is, 0..1 */
  get skip() { return clamp(this.held / 30, 0, 1); }

  /** Before the hero moves: his hands are taken off the buttons, and he is walked to where he can see. */
  hands() {
    const p = this.w.player, dx = this.stand - p.cx;
    this.held = this.t > 20 && input.held('dash') ? this.held + 1 : 0;
    input.quiet();
    p.iframes = Math.max(p.iframes, 12);
    if (Math.abs(dx) > 8 && this.t < 200) input.nudge(dx > 0 ? 'right' : 'left'); else if (p.onGround && p.state === 'normal') p.facing = 1;
    if (this.held >= 30) this.end();
  }

  step() {
    if (this.done) return;
    const { w, boss, s } = this, t = ++this.t;
    s.before?.(this, t);
    if (this.done) return;
    const alive = this.van.filter((e) => !e.dead);
    for (const e of alive) { if (t > (s.wake ?? 24) && this.van.indexOf(e) < this.van.length - (s.wait ?? 0) && e.mark !== boss) { e.mark = boss; e.order = null; if (e.state === 'idle') e.setState(e.recoverState()); } }
    const next = alive.sort((a, b) => Math.abs(a.cx - boss.cx) - Math.abs(b.cx - boss.cx))[0] ?? null, a = s.acts[this.act];
    if (a && this.blow === 0 && t === Math.max(t, a.at) && boss.ready && next) { this.as(next, () => boss.act(a.blows)); this.blow = 1; }
    this.as(next, () => boss.update(w));
    const near = this.stand + (s.off ?? 120); // (he does not walk over the hero)
    if (boss.cx < near) { boss.x = near - boss.w / 2; if (boss.state === 'charge') { boss.vx = 0; boss.setState(boss.recoverState()); w.particles.dust(boss.cx - 40, boss.feetY, 16, -1); w.camera.addTrauma(0.3); } }
    if (a && this.blow > 0 && boss.lands) {
      const takes = a.takes[this.blow - 1] ?? [];
      takes.forEach(([vx, up, turns], i) => { const e = alive[i]; if (e && !e.dead) this.take(e, vx, up, turns); });
      if (takes.length) { w.time.stop(8); w.camera.addTrauma(0.45); }
      if (++this.blow > a.takes.length) { this.act++; this.blow = 0; }
    }
    if (this.act >= s.acts.length && this.over < 0) this.over = t;
    if (this.over < 0 && t > 520) this.over = t; // (whatever has gone wrong, he is not kept waiting)
    if (this.over >= 0) {
      const u = t - this.over;
      if (u === 24) { w.card = { title: this.def.title, sub: this.def.sub }; w.areaTitleT = 1; sfx.play('drum', 1); w.camera.focus = { x: boss.cx - 12, y: boss.feetY - 52, zoom: Math.max(1.5, s.zoom), ease: 0.08 }; }
      if (u === 40) this.battle.arena?.close(w);
      if (u >= s.after && (boss.ready || u > 200)) this.end();
    }
  }
  private as(e: Enemy | null, fn: () => void) { const w = this.w, hero = w.player; if (e) w.player = markOf(e); try { fn(); } finally { w.player = hero; } }

  private take(e: Enemy, vx: number, up: number, turns: number) {
    const w = this.w, d = Math.sign(vx);
    e.mark = null;
    sfx.play('heavyHit', 1); sfx.play('spurt', 0.7);
    w.particles.blood(e.cx, e.cy - 4, d, -0.6, 38, 1.4);
    w.particles.pulse(() => ({ x: e.cx, y: e.cy }), d, -0.4, 0.8, 0.12, 0.9);
    w.fx.push(new Ring(e.cx, e.cy, 6, 54, 0.28, '#fff0d0', 4));
    e.hurl(w, vx, up, turns);
  }

  /** Whatever had not happened yet has happened; it is his now. */
  end() {
    if (this.done) return;
    const { w, boss, battle } = this;
    this.done = true;
    if (this.def.who === 'gajraj') battle.smash();
    for (const e of this.van) if (!e.dead) e.removed = true;
    if (this.act < this.s.acts.length) { boss.x = boss.px = this.post - boss.w / 2; boss.y = boss.py = battle.ground(this.post) - boss.h; boss.vx = boss.vy = 0; }
    boss.invuln = false; boss.wait(54);
    w.camera.focus = null;
    if (w.card?.title !== this.def.title) { w.card = { title: this.def.title, sub: this.def.sub }; w.areaTitleT = 1; }
    input.quiet();
  }
}
