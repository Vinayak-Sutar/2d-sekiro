import { Rect, Vec, clamp, rand } from '../core/math';
import { sfx } from '../core/audio';
import type { Hitbox } from '../combat/hitbox';
import type { Enemy } from '../enemies/enemy';
import type { Player } from '../player/player';
import { CREAM, GOLD } from '../render/particles';
import { HitSpark } from '../render/fx';
import type { World } from '../world';

/**
 * Two sides. Every soldier was written to fight the hero: he looks at `w.player`, and what he swings is a hitbox of
 * team 'enemy'. In a battle a soldier may be given someone else to fight. For his turn, `w.player` is then that man
 * (as a `Mark`), and `w.enemies` are his own comrades; what he swings is taken for `melee`, which only soldiers feel.
 * So every foe there is can fight on either side, with all he can do, and none of them knows it.
 */
export class Mark {
  constructor(private e: Enemy) {}
  get x() { return this.e.x; } get y() { return this.e.y; } get w() { return this.e.w; } get h() { return this.e.h; }
  get vx() { return this.e.vx; } get vy() { return this.e.vy; }
  get cx() { return this.e.cx; } get cy() { return this.e.cy; }
  get facing() { return this.e.facing; }
  get onGround() { return this.e.grounded; }
  get state() { return this.e.dead ? 'dead' : this.e.state === 'blow' ? 'attack' : 'normal'; }
  sneaking = false; hidden = false;
  hurtbox(): Rect { return this.e.hurtbox(); }
  center(): Vec { return this.e.center(); }
  parryWindow() { return null; }
  findSilentKill() { return null; }
  gainChakra() { /* (nothing to him) */ }
  pogo() { /* (he does not) */ }
}
const marks = new WeakMap<Enemy, Mark>();
export const markOf = (e: Enemy): Player => { let m = marks.get(e); if (!m) marks.set(e, m = new Mark(e)); return m as unknown as Player; };

/** How loud and how strong a thing is felt that happens to someone else, over there. */
const near = (w: World, x: number) => clamp(1.15 - Math.abs(x - w.camera.x) / (w.camera.viewW * 0.85), 0, 1);

/** Runs `fn` with `target` in the hero's place and `own` as the foes' list, and lets nothing of it stop the clock or shake the hero's picture. */
export function apart(w: World, at: number, target: Player, own: Enemy[], fn: () => void) {
  const { player, enemies } = w, { hitstop } = w.time, { trauma, zoomKick } = w.camera, { flashA } = w, loud = sfx.far, k = near(w, at);
  w.player = target; w.enemies = own; sfx.far = 0.42 * k;
  try { fn(); } finally {
    w.player = player; w.enemies = enemies; sfx.far = loud;
    w.time.hitstop = hitstop; w.camera.trauma = trauma + Math.max(0, w.camera.trauma - trauma) * 0.12 * k; w.camera.zoomKick = zoomKick; w.flashA = flashA;
  }
}

/**
 * One soldier's blow reaches another. It is worth far less than against the hero or from him, and as often as not it is
 * turned: left alone the two lines hold each other, and it is the hero who decides it. With him close by they do not
 * take the kill from him either; they beat a man's guard down and leave him open.
 */
export function clash(w: World, hb: Hitbox, by: Enemy, e: Enemy) {
  const hero = w.player, dir = Math.sign(e.cx - by.cx) || by.facing;
  apart(w, e.cx, markOf(by), e.camp === 'ally' ? w.allies : w.enemies, () => {
    if (e.state === e.recoverState() && e.facing === -dir && Math.random() < 0.45) { // steel on steel
      const x = e.cx - dir * 13, y = e.feetY - rand(24, 38);
      sfx.play('clang', 0.7);
      w.particles.sparks(x, y, 7, GOLD, dir > 0 ? Math.PI : 0, 2, 300); w.fx.push(new HitSpark(x, y, 12, 0.1, CREAM));
      e.vx = dir * 110; by.vx = -dir * 50;
      return;
    }
    let damage = hb.damage * 0.5;
    const spare = e.camp === 'foe' && hero.state !== 'dead' && Math.abs(hero.cx - e.cx) < 170 && e.hp - damage * 1.5 <= 0;
    if (spare) damage = 0;
    const n = e.swordHits, drop = e.chakraDrop, up = e.postureMax;
    e.swordHits = 0; e.chakraDrop = e.credit ? drop : 0;
    const r = e.receiveHit({ ...hb, team: 'player', damage, kbx: dir * 90, kby: 0, hitstop: 0, shake: 0, chakra: 0, perilous: undefined, onHit: undefined, srcX: by.cx }, w);
    e.swordHits = n; e.chakraDrop = drop;
    if (r === 'blocked' || r === 'deflected') { sfx.play(e.wooden ? 'wood' : 'clang', 0.7); w.particles.sparks(e.cx - dir * 11, e.cy, 5, GOLD, dir > 0 ? Math.PI : 0, 1.6, 260); return; }
    if (r !== 'hit') return;
    sfx.play('hit', 0.6);
    if (e.bleeds) w.particles.blood(e.cx - dir * 3, e.cy, dir, -0.35, 7, 0.75);
    w.fx.push(new HitSpark(e.cx - dir * 4, e.cy + rand(-6, 6), 11, 0.1, CREAM));
    if (spare && !e.dead && e.state !== 'broken' && up > 0) e.addPosture(w, up); // open: the rest is his
  });
}
