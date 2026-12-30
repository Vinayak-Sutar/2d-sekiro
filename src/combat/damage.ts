import { T } from '../tuning';
import { rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Hitbox } from './hitbox';
import { perfectParry, blockHit } from './parry';
import { CustomFx, HitSpark, TextPop } from '../render/fx';
import { BLOOD_BRIGHT, CREAM, GOLD, INK, VERMILION } from '../render/particles';
import type { World } from '../world';
import type { Enemy } from '../enemies/enemy';

export type DefenseResult = 'perfect' | 'block' | 'hit' | 'ignored';

/** An enemy attack touches Sen: parry window → perfect / block, else damage. */
export function enemyHitsPlayer(w: World, hb: Hitbox): DefenseResult {
  const p = w.player;
  if (p.state === 'dead' || p.hazardT > 0) return 'ignored';
  const dir = Math.sign(p.cx - hb.srcX) || -p.facing; // attacker → player
  const owner = hb.owner as Enemy | null;
  // Mikiri Counter: dash *into* a perilous thrust and step on the blade
  if (hb.perilous === 'thrust' && (p.state === 'mikiri' || (p.state === 'dash' && p.dashDir === -dir))) {
    if (p.state !== 'mikiri') p.startMikiri(w, owner && typeof owner.addPosture === 'function' ? owner : null, dir);
    return 'perfect';
  }
  // a sweep takes the feet: in the air (or only just landed) it passes under Sen
  if (hb.perilous === 'sweep' && (p.state === 'kick' || p.airGrace > 0)) return 'ignored';
  // a guard only meets what comes at it: the high guard takes shots falling from above, the low one the rest
  const win = p.guardCovers(hb) ? p.parryWindow() : null;
  if (win) {
    // a thrust can still be deflected with perfect timing; sweeps and grabs never
    const deflectable = hb.parryable && hb.perilous !== 'sweep' && hb.perilous !== 'grab';
    if (win === 'perfect' && deflectable) { perfectParry(w, hb, dir); return 'perfect'; }
    if (!hb.unblockable && !hb.perilous) { blockHit(w, hb, dir); return 'block'; }
  }
  if (p.iframes > 0) return 'ignored';
  // a dodge slips what it moves away from; dashed into, a blow lands (the dash toward a thrust is the Mikiri, above)
  if (p.dodgeT > 0 && p.state === 'dash' && p.dashDir !== -dir) return 'ignored';
  p.hurt(w, hb.damage, dir);
  if (hb.perilous === 'grab' && owner && typeof owner.onGrab === 'function') owner.onGrab(w);
  return 'hit';
}

/** Sen's attack touches an enemy. */
export function playerHitsEnemy(w: World, hb: Hitbox, e: Enemy) {
  const p = w.player;
  e.credit = true;
  // struck down at in the middle of a low blow, from above: he comes down on him with all of it (the jump counter)
  if (hb.kind === 'pogo' && !e.kickTaken) { const at = p.footholdBelow(w); if (at?.e === e && p.vy > 0 && Math.abs(at.dx) <= at.q.r + 10) { p.mountOn(w, e, at.i); return; } }
  const res = e.receiveHit(hb, w);
  const c = e.center();
  const dir = Math.sign(c.x - hb.srcX) || p.facing;
  const heavy = hb.kind === 'heavy' || hb.kind === 'ripple' || hb.damage >= 20;

  if (res === 'hit') {
    w.lesson?.note('hit', w);
    w.time.stop(hb.hitstop);
    w.camera.addTrauma(hb.shake);
    const hx = c.x - dir * 4 + rand(-3, 3), hy = c.y + rand(-6, 6);
    const ang = rand(-0.6, 0.6) + (hb.kind === 'pogo' ? Math.PI / 2 : 0);
    if (e.bleeds) {
      // blood follows the blade: flung along the cut's direction and away from Sen
      const sdx = dir * 0.9 + Math.cos(ang) * 0.3, sdy = -0.35 + Math.sin(ang) * 0.4;
      w.particles.blood(hx, hy, sdx, sdy, heavy ? 26 : 14, heavy ? 1.2 : 0.95);
      w.particles.ink(hx, hy, dir, -0.25, heavy ? 8 : 4, INK, heavy ? 320 : 240);
    } else {
      w.particles.ink(hx, hy, dir, -0.25, heavy ? 16 : 9, INK, heavy ? 360 : 260);
      w.particles.ink(hx, hy, dir, -0.4, heavy ? 6 : 3, VERMILION, 240);
    }
    w.particles.sparks(hx, hy, heavy ? 10 : 5, CREAM, dir > 0 ? 0 : Math.PI, 1.4, 360);
    w.fx.push(new HitSpark(hx, hy, heavy ? 24 : 16, 0.14, CREAM));
    // a quick white "cut" line across the target, with a red wound line left behind it
    w.fx.push(new CustomFx(heavy ? 0.3 : 0.22, (ctx, k) => {
      const L = (heavy ? 34 : 24) * (1 - k * 0.3);
      ctx.lineCap = 'round';
      if (e.bleeds) {
        ctx.strokeStyle = BLOOD_BRIGHT;
        ctx.globalAlpha = 1 - k;
        ctx.lineWidth = (heavy ? 2.6 : 1.8);
        ctx.beginPath();
        ctx.moveTo(hx - Math.cos(ang) * L * 0.8, hy - Math.sin(ang) * L * 0.8 + 1);
        ctx.lineTo(hx + Math.cos(ang) * L * 0.8, hy + Math.sin(ang) * L * 0.8 + 1);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const kk = Math.min(1, k * 2.2);
      if (kk < 1) {
        ctx.strokeStyle = CREAM;
        ctx.lineWidth = (heavy ? 3.2 : 2.2) * (1 - kk);
        ctx.beginPath();
        ctx.moveTo(hx - Math.cos(ang) * L, hy - Math.sin(ang) * L);
        ctx.lineTo(hx + Math.cos(ang) * L, hy + Math.sin(ang) * L);
        ctx.stroke();
      }
    }));
    if (e.bleeds) sfx.play(heavy ? 'heavyHit' : 'hit');
    else { sfx.play('clang', 0.5); sfx.play(heavy ? 'slam' : 'land', heavy ? 0.5 : 1.4); }
    p.gainChakra(hb.chakra >= 0 ? hb.chakra : T.chakraPerHit);
    input.rumble(heavy ? 110 : 50, heavy ? 0.5 : 0.25, heavy ? 0.6 : 0.15);
    if (hb.kind === 'thrust') p.vx *= 0.2; // the point is in: stop on him
    // Hollow-Knight-style recoil keeps Sen from sliding into the target
    if ((hb.kind === 'slash' || hb.kind === 'heavy') && p.state === 'attack') p.vx -= dir * (p.onGround ? 70 : 110);
  } else if (res === 'blocked') {
    w.time.stop(4);
    w.camera.addTrauma(0.12);
    if (e.wooden) { if (!hb.fire) sfx.play('wood', heavy ? 1 : 0.8); w.fx.push(new HitSpark(c.x - dir * 12, c.y, 13, 0.1, '#ffe9c0')); } // (the shield throws its own splinters)
    else {
      w.particles.sparks(c.x - dir * 12, c.y, 12, GOLD, dir > 0 ? Math.PI : 0, 1.5, 380);
      w.fx.push(new HitSpark(c.x - dir * 12, c.y, 15, 0.12, GOLD));
      sfx.play('clang', 0.8);
    }
    if (hb.kind !== 'pogo' && hb.kind !== 'proj') p.vx = -dir * 90; // pressed, not thrown: stay in the exchange
  } else if (res === 'deflected') {
    // the enemy turned Sen's blade: the price of swinging into a raised guard
    w.time.stop(7);
    w.camera.addTrauma(0.22);
    const sx = c.x - dir * 10, sy = c.y - 4;
    w.particles.sparks(sx, sy, 16, GOLD, dir > 0 ? Math.PI : 0, 1.8, 420);
    w.fx.push(new HitSpark(sx, sy, 20, 0.16, '#fff6d8'));
    w.fx.push(new TextPop(c.x, e.y - 6, 'Deflected', '#ff9a6a', 8, 0.6));
    sfx.play('deflected');
    input.rumble(120, 0.5, 0.5);
    p.onDeflected(w, -dir);
  } else if (res === 'pogo') {
    w.time.stop(2);
    w.particles.sparks(c.x, c.y - 4, 8, GOLD, -Math.PI / 2, 1.8, 260);
    w.fx.push(new HitSpark(c.x, c.y - 4, 12, 0.1, GOLD));
  }
  if (e.pogoTarget && res === 'pogo') p.pogo(w, e.y - T.lanternApex);
  else if (hb.kind === 'pogo' && res !== 'immune') p.pogo(w);
  if (res !== 'immune') hb.onHit?.(e, w);
}
