import { T } from '../tuning';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Hitbox } from './hitbox';
import { BurstLines, HitSpark, Ring, TextPop } from '../render/fx';
import { CREAM, GOLD, INK } from '../render/particles';
import type { World } from '../world';
import type { Enemy } from '../enemies/enemy';

/**
 * Perfect parry: the core verb. Everything here exists to make that moment feel decisive:
 * freeze, slow motion, white flash, ink ring, speed lines, a bell-like clang and rumble.
 */
export function perfectParry(w: World, hb: Hitbox, dir: number) {
  const p = w.player;
  const cx = p.cx - dir * 10, cy = p.cy - 6;
  p.onPerfectParry(w, dir);
  p.addPosture(w, hb.damage * T.deflectPostureMult, false); // a deflect never breaks Sen
  w.time.stop(T.hitstopPerfect);
  w.time.slowmo();
  w.camera.addTrauma(0.32);
  w.camera.kick(0.06);
  w.screenFlash('#fff8e6', 0.4);
  w.fx.push(new Ring(cx, cy, 6, 70, 0.35, CREAM, 5));
  w.fx.push(new Ring(cx, cy, 4, 44, 0.3, INK, 3));
  w.fx.push(new BurstLines(cx, cy, 16, 18, 90, 0.3, INK));
  w.fx.push(new HitSpark(cx, cy, 26, 0.18, GOLD));
  w.fx.push(new TextPop(p.cx, p.y - 10, 'Perfect', GOLD, 10, 0.7));
  w.particles.sparks(cx, cy, 22, GOLD, 0, Math.PI * 2, 420);
  w.particles.qi(cx, cy, 6, () => p.center());
  sfx.play('perfect');
  input.rumble(140, 0.6, 1.0);
  const owner = hb.owner as Enemy | null;
  if (owner && typeof (owner as Enemy).onParried === 'function' && hb.kind !== 'proj') owner.onParried(w, hb);
  if (owner && hb.kind !== 'proj' && !owner.isBoss) owner.vx = -dir * 170;
}

/** Imperfect block: chip damage, pushback, a duller clang. */
export function blockHit(w: World, hb: Hitbox, dir: number) {
  const p = w.player;
  p.onBlock(w, dir, hb.damage * T.blockPostureMult);
  w.time.stop(4);
  w.camera.addTrauma(0.15);
  const cx = p.cx - dir * 9, cy = p.cy - 4;
  w.fx.push(new HitSpark(cx, cy, 14, 0.12, CREAM));
  w.particles.sparks(cx, cy, 8, CREAM, dir > 0 ? Math.PI : 0, 1.6, 300);
  sfx.play('block');
  input.rumble(70, 0.3, 0.3);
}
