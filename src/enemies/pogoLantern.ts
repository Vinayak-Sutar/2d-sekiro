import { Hitbox } from '../combat/hitbox';
import { blob, poly } from '../render/inkBrush';
import { drawPromptLine } from '../ui/prompts';
import { T } from '../tuning';
import { Col, Enemy, HitResult } from './enemy';
import type { World } from '../world';

/**
 * Hanging bronze lantern: a bounce point. Strike it from above (any air attack above it aims down
 * automatically) to spring up and get your dash back. Indestructible.
 * Spawned with `y` = the lantern's bottom edge.
 */
export class PogoLantern extends Enemy {
  ceilY = 0;
  swing = 0;
  /** 0..1, eases toward 1 while Sen is in range above it. */
  ready = 0;
  /** Frames since the last bounce off this lantern (for the flare). */
  bounced = 99;

  constructor(x: number, y: number, w: World) {
    super(x, y, 30, 30, 9999);
    this.gravity = false;
    this.passive = true;
    this.pogoTarget = true;
    this.postureMax = 0;
    this.name = 'Lantern';
    this.bleeds = false;
    this.chakraDrop = 0;
    let cy = this.y;
    while (cy > 0 && !w.map.solidAt(this.cx, cy)) cy -= 8;
    this.ceilY = cy + 8;
  }

  receiveHit(hb: Hitbox): HitResult {
    const owner = hb.owner as { onGround?: boolean } | null;
    const airStrike = hb.kind === 'pogo' || hb.kind === 'dive'
      || ((hb.kind === 'slash' || hb.kind === 'heavy') && owner?.onGround === false);
    if (airStrike) {
      this.flash = 4;
      this.swing += 0.5;
      this.bounced = 0;
      return 'pogo';
    }
    this.swing += 0.15 * Math.sign(hb.kbx || 1);
    return 'immune';
  }

  think(w: World) {
    this.vx = 0; this.vy = 0;
    this.swing *= 0.95;
    this.bounced++;
    const p = w.player;
    const fy = p.y + p.h;
    const inRange = !p.onGround && p.state !== 'dead'
      && Math.abs(p.cx - this.cx) < T.pogoAssistX + this.w / 2
      && this.y > fy - 14 && this.y < fy + T.pogoAssistY;
    this.ready += ((inRange ? 1 : 0) - this.ready) * 0.3;
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const sway = Math.sin(w.frame * 0.05 + this.spawnX) * 1.5 + Math.sin(w.frame * 0.3) * this.swing * 6;
    const cy = fy - this.h / 2;
    const lx = fx + sway;
    const r = this.ready;
    const flare = Math.max(0, 1 - this.bounced / 14);

    // chain to the ceiling
    ctx.strokeStyle = c('#2a221c');
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(fx, this.ceilY);
    ctx.lineTo(lx, cy - 14);
    ctx.stroke();

    // warm glow: brighter when Sen is in range, flares on a bounce
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rad = 40 + r * 14 + flare * 30;
    const g = ctx.createRadialGradient(lx, cy, 2, lx, cy, rad);
    g.addColorStop(0, `rgba(255,205,120,${0.5 + r * 0.35 + flare * 0.4})`);
    g.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(lx - rad, cy - rad, rad * 2, rad * 2);
    ctx.restore();

    // body: roof, frame, lit paper, bottom finial
    poly(ctx, [{ x: lx - 11, y: cy - 12 }, { x: lx + 11, y: cy - 12 }, { x: lx + 13, y: cy + 8 }, { x: lx - 13, y: cy + 8 }], c('#16120f'), 240, 0.3);
    poly(ctx, [{ x: lx - 8, y: cy - 9 }, { x: lx + 8, y: cy - 9 }, { x: lx + 10, y: cy + 5 }, { x: lx - 10, y: cy + 5 }], c(r > 0.5 || flare > 0 ? '#ffd27a' : '#f2b45a'), 241, 0.3);
    poly(ctx, [{ x: lx - 15, y: cy - 12 }, { x: lx, y: cy - 19 }, { x: lx + 15, y: cy - 12 }], c('#8c6a35'), 242, 0.3);
    blob(ctx, lx, cy + 10, 7, 2.8, 0, c('#8c6a35'), 243, 0.3, 10);

    // "strike here" cue: a ring that tightens on the lantern top, plus the attack key
    if (r > 0.05) {
      ctx.globalAlpha = r;
      ctx.strokeStyle = '#fff1d6';
      ctx.lineWidth = 1.5;
      const rr = 22 - r * 4 + Math.sin(w.frame * 0.25) * 1.5;
      ctx.beginPath();
      ctx.ellipse(lx, cy - 13, rr, rr * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      drawPromptLine(ctx, lx + 24, cy - 30, '{attack}', 9, '#fff1d6');
      ctx.globalAlpha = 1;
    } else {
      // idle hint: a soft chevron pointing down at the lantern
      ctx.globalAlpha = 0.3 + Math.sin(w.frame * 0.1) * 0.12;
      poly(ctx, [{ x: lx - 5, y: cy - 32 }, { x: lx + 5, y: cy - 32 }, { x: lx, y: cy - 25 }], c('#e8d6b0'), 244, 0.2);
      ctx.globalAlpha = 1;
    }
  }
}
