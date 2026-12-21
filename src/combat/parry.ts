import { T } from '../tuning';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Hitbox } from './hitbox';
import { HitSpark, Ring } from '../render/fx';
import { CREAM, GOLD } from '../render/particles';
import type { World } from '../world';
import type { Enemy } from '../enemies/enemy';

/**
 * The deflect. It is a beat, not a set piece: a bright clink, a short freeze, a spray of sparks, and both
 * fighters still in reach for the next blow. Strung together the bell climbs in pitch (see audio 'perfect'),
 * so a long exchange plays as clink, clink, clink. Slow motion is kept for the things that end an exchange.
 */
export function perfectParry(w: World, hb: Hitbox, dir: number) {
  const p = w.player;
  const high = p.guardHigh && !!hb.from;
  const cx = high ? p.cx + p.facing * 7 : p.cx - dir * 13, cy = high ? p.y - 5 : p.cy - 7;
  p.onPerfectParry(w, dir);
  p.addPosture(w, hb.damage * T.deflectPostureMult, false); // a deflect never breaks Sen
  w.time.stop(T.hitstopPerfect);
  w.camera.addTrauma(0.2);
  w.camera.kick(0.025);
  w.screenFlash('#fff8e6', 0.13);
  w.fx.push(new Ring(cx, cy, 3, 24, 0.18, CREAM, 2));
  w.fx.push(new HitSpark(cx, cy, 17, 0.13, GOLD));
  w.fx.push(new HitSpark(cx, cy, 10, 0.09, '#ffffff'));
  // the sparks leave along the blade, up one side and down the other
  const up = p.deflectN % 2 ? -1 : 1;
  w.particles.sparks(cx, cy, 15, GOLD, (dir > 0 ? Math.PI : 0) + up * dir * 0.7, 1.1, 460);
  w.particles.sparks(cx, cy, 8, CREAM, (dir > 0 ? 0 : Math.PI) + up * dir * 0.7, 0.9, 300);
  w.particles.chakra(cx, cy, 4, () => p.center());
  sfx.play('perfect');
  input.rumble(80, 0.5, 0.8);
  const owner = hb.owner as Enemy | null;
  if (owner && typeof (owner as Enemy).onParried === 'function' && hb.kind !== 'proj') owner.onParried(w, hb);
  if (owner && hb.kind !== 'proj' && !owner.isBoss) owner.vx = -dir * 80;
}

/** Imperfect block: chip damage, pushback, a duller clang. */
export function blockHit(w: World, hb: Hitbox, dir: number) {
  const p = w.player;
  p.onBlock(w, dir, hb.damage * T.blockPostureMult * (hb.crush ?? 1));
  w.time.stop(4);
  w.camera.addTrauma(0.15);
  const high = p.guardHigh && !!hb.from;
  const cx = high ? p.cx + p.facing * 6 : p.cx - dir * 9, cy = high ? p.y - 4 : p.cy - 4;
  w.fx.push(new HitSpark(cx, cy, 14, 0.12, CREAM));
  w.particles.sparks(cx, cy, 8, CREAM, dir > 0 ? Math.PI : 0, 1.6, 300);
  sfx.play('block');
  input.rumble(70, 0.3, 0.3);
}
