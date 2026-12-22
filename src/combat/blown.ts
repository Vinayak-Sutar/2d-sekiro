import { approach, clamp, overlap } from '../core/math';
import { sfx } from '../core/audio';
import { TILE, T_SPIKE } from '../physics/tilemap';
import { Ring } from '../render/fx';
import type { Enemy } from '../enemies/enemy';
import type { World } from '../world';

/**
 * Carried off by the wind. How far depends on how much of him there is (`Enemy.bulk`):
 *
 *   0 small creatures   off the ground, over and over, a long way
 *   1 soldiers          off their feet, thrown, down on their backs
 *   2 the big men       kept on their feet, driven back a few steps
 *   3 champions, bosses give a little ground, and do not stop what they were doing
 *   4 an elephant       hardly notices
 *
 * What does the harm is what he meets on the way: a wall, his own friends, a long fall, or a pit.
 */
export interface Blown { dir: number; v: number; t: number; bulk: number; air: boolean; down: boolean; top: number; hops: number; met: Set<Enemy> }

const DT = 1 / 60;
const SPEED = [500, 420, 345], UP = [330, 250, 0], GRIP = [760, 800, 600];
/** the breath itself, by bulk; it never kills anyone it can carry: the landing does */
const BREATH = [8, 8, 10, 4, 4], SHOVE = [0, 0, 0, 170, 75];
const LANDING = 6, WALL = 14, FRIEND = 9;

/** Is there a pit of spikes under here? */
function overPit(w: World, x: number, y: number): boolean {
  const tx = Math.floor(x / TILE);
  for (let ty = Math.floor(y / TILE), n = 0; n < 5; ty++, n++) { if (w.map.solid(tx, ty)) return false; if (w.map.get(tx, ty) === T_SPIKE) return true; }
  return false;
}

/** The wind reaches him. `power` 1 = right in front of the hands. False if it did nothing at all. */
export function blowAway(w: World, e: Enemy, dir: number, power = 1): boolean {
  if (e.dead || e.passive || e.invuln || e.slain || e.spared || e.seized > 0 || e.blown) return false;
  const held = e.held?.kind;
  let bulk = e.bulk;
  e.credit = true;
  e.barsT = 0;
  if (e.unaware || e.asleep) e.notice(w);
  if (e.windSwung(w, dir, power)) return true;
  if (bulk >= 3) { // he leans into it
    e.drift = dir * SHOVE[bulk] * power;
    e.addPosture(w, 8);
    e.bruise(w, BREATH[bulk]);
    return true;
  }
  if (held === 'lift') { bulk = Math.max(0, bulk - 1); power *= 1.15; } // nothing to hold on to
  if (held === 'root') power *= 0.45; // (the roots tear, but not at once)
  e.freed(w); // out of whatever held him; ice breaks, and cuts
  e.facing = -dir;
  e.blownOff(w, dir);
  e.bruise(w, Math.min(BREATH[bulk] + (held === 'frost' ? 12 : 0), bulk < 2 ? Math.max(0, e.hp - 1) : 999));
  e.addPosture(w, bulk === 2 ? 14 : 8);
  if (e.dead) return true;
  e.blown = { dir, v: SPEED[bulk] * power, t: 0, bulk, air: UP[bulk] > 0, down: false, top: e.feetY, hops: bulk === 0 ? 1 : 0, met: new Set([e]) };
  if (UP[bulk]) { e.vy = -UP[bulk] * (0.6 + 0.4 * power); e.y -= 1; e.grounded = false; }
  return true;
}

export function tickBlown(w: World, e: Enemy) {
  const b = e.blown!, was = e.grounded;
  b.t++; e.barsT = 0;
  if (e.grounded && b.t > 2) b.v = approach(b.v, 0, GRIP[b.bulk] * DT);
  // the edge of a drop: past it he goes, and into a pit he goes straight down
  if (e.grounded && e.edgeAhead(w, b.dir) && b.v > 20) b.v = Math.max(b.v, 150);
  if (!e.grounded && overPit(w, e.cx, e.feetY)) b.v *= 0.94;
  const v = b.v;
  e.vx = b.dir * v;
  e.physics(w);
  if (e.dead || !e.blown) { e.blown = null; return; }
  b.top = Math.min(b.top, e.feetY);
  if (b.t % 3 === 0 && e.grounded && v > 60) w.particles.dust(e.cx - b.dir * e.w * 0.3, e.feetY, b.bulk === 2 ? 3 : 1, -b.dir * 0.5);
  if (b.air && !b.down) e.tipped = b.bulk === 0 ? e.tipped + b.dir * 0.3 : approach(e.tipped, b.dir * 1.25, 0.1);

  if (e.vx === 0 && v > 60 && w.map.solidAt(e.cx + b.dir * (e.w / 2 + 3), e.cy)) { slam(w, e, b, v); if (e.dead) return; }
  for (const o of w.enemies) { // into his friends
    if (b.v < 130 || o.dead || o.passive || o.invuln || b.met.has(o) || !overlap(e.hurtbox(), o.hurtbox())) continue;
    b.met.add(o);
    sfx.play('hit', 0.7); w.time.stop(3); w.camera.addTrauma(0.12);
    const k = b.v / SPEED[b.bulk], big = o.bulk > b.bulk;
    o.credit = true;
    if (o.bulk < 3 && blowAway(w, o, b.dir, 0.55 * k * (big ? 0.6 : 1))) o.blown?.met.add(e); else o.addPosture(w, 12);
    if (!o.dead) o.bruise(w, FRIEND);
    b.v *= big ? 0.2 : 0.5;
    e.bruise(w, FRIEND);
    if (e.dead) return;
  }
  if (e.grounded && !was) {
    const fall = e.feetY - b.top;
    sfx.play('land', b.bulk ? 1.1 : 0.7);
    w.particles.dust(e.cx, e.feetY, b.bulk ? 9 : 5, b.dir);
    if (b.bulk < 2 || fall > 90) e.bruise(w, LANDING + clamp((fall - 90) * 0.12, 0, 24));
    b.top = e.feetY;
    if (e.dead) return;
    if (b.hops-- > 0 && b.v > 90) { e.vy = -150; e.y -= 1; e.grounded = false; b.v *= 0.7; return; }
    if (!b.down) { b.down = true; b.v *= 0.72; e.crush = 0.4; if (b.bulk < 2) e.thrownDown(w); }
  }
  if ((e.grounded && b.v < 25 && b.t > 4) || b.t > 260) { e.blown = null; e.vx = 0; }
}

/** The wall he is thrown against. */
function slam(w: World, e: Enemy, b: Blown, v: number) {
  const k = clamp(v / 330, 0, 1), x = e.cx + b.dir * e.w * 0.5;
  b.v = 0;
  if (k < 0.3) return;
  sfx.play('slam', 0.5 + 0.4 * k); w.time.stop(4); w.camera.addTrauma(0.22 * k);
  w.fx.push(new Ring(x, e.cy, 4, 34, 0.25, '#e9efe2', 3));
  w.particles.dust(x, e.cy, 10, -b.dir); w.particles.stones(x, e.cy, 5, '#6d6557');
  e.addPosture(w, 22 * k);
  e.bruise(w, WALL * k);
}
