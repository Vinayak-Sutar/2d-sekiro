import { T } from '../tuning';
import { TAU, Vec } from '../core/math';
import { TILE, TileMap } from '../physics/tilemap';
import { drawPromptLine } from '../ui/prompts';
import { GOLD, INK } from '../render/particles';
import type { World } from '../world';
import type { Player } from './player';

/**
 * The shinobi's kaginawa (hooked rope).
 *
 * Hook points are iron rings hung from beams. When one is in reach, in line of sight and
 * not below Sen, it is marked with a gold reticle and the hook button's glyph; press it and
 * Sen throws the claw (a short wind-up in which the rope pays out), is reeled in, and is
 * flung up past the ring with air dash restored. Hook points chain in mid-air, and a jump
 * during the zip lets go early.
 */
export class Anchor {
  /** where the chain is hung from (the beam or ceiling above), found once from the tile map */
  private top: number;
  private anchored = false;
  private phase = Math.random() * TAU;
  constructor(public x: number, public y: number, map: TileMap) {
    let top = y - 30;
    for (let k = 0; k < 6; k++) {
      const yy = y - 8 - k * TILE * 0.5;
      if (map.solidAt(x, yy)) { top = Math.ceil(yy / TILE) * TILE; this.anchored = true; break; }
    }
    this.top = top;
  }

  draw(ctx: CanvasRenderingContext2D, state: 'idle' | 'near' | 'target' | 'hooked', time: number) {
    const x = this.x, y = this.y;
    const sway = state === 'hooked' ? 0 : Math.sin(time * 1.3 + this.phase) * 0.8;
    // chain
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([2.2, 1.6]);
    ctx.beginPath();
    ctx.moveTo(x, this.top);
    ctx.lineTo(x + sway, y - 6);
    ctx.stroke();
    ctx.setLineDash([]);
    // hung in open air (no rock close above): a short lashed beam end holds the chain
    if (!this.anchored) {
      ctx.fillStyle = '#2a211b';
      ctx.fillRect(x - 13, this.top - 4, 26, 5);
      ctx.fillStyle = 'rgba(243,231,204,0.25)';
      ctx.fillRect(x - 13, this.top - 4, 26, 1);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x - 2.5, this.top - 4.5); ctx.lineTo(x + 2.5, this.top + 1.5); ctx.stroke();
      ctx.lineWidth = 2.6;
    }
    // iron ring
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(x + sway, y, 5.2, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = state === 'idle' ? 'rgba(232,176,74,0.45)' : GOLD;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(x + sway, y, 5.2, -2.4, -0.9);
    ctx.stroke();
    if (state === 'target' || state === 'near') {
      const k = state === 'target' ? 1 : 0.45;
      const r = 11 + Math.sin(time * 6) * 1.2;
      ctx.save();
      ctx.globalAlpha = k;
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = state === 'target' ? 1.6 : 1;
      ctx.beginPath();
      ctx.arc(x + sway, y, r, 0, TAU);
      ctx.stroke();
      if (state === 'target') {
        // four ticks turning slowly: the reticle
        for (let i = 0; i < 4; i++) {
          const a = time * 1.5 + (i * TAU) / 4;
          ctx.beginPath();
          ctx.moveTo(x + sway + Math.cos(a) * (r + 2), y + Math.sin(a) * (r + 2));
          ctx.lineTo(x + sway + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6));
          ctx.stroke();
        }
        drawPromptLine(ctx, x + sway, y - r - 9, '{hook}', 7, GOLD);
      }
      ctx.restore();
    }
  }
}

/** Is the straight line between a and b free of solid tiles (ignoring the last few px at b)? */
function lineOfSight(map: TileMap, a: Vec, b: Vec): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  const n = Math.ceil(d / 8);
  for (let i = 1; i < n - 1; i++) {
    const k = i / n;
    if (map.solidAt(a.x + dx * k, a.y + dy * k)) return false;
  }
  return true;
}

/** The hook point Sen would throw at right now, or null. Prefers points ahead of Sen, then nearer. */
export function findHookTarget(w: World, p: Player): Anchor | null {
  let best: Anchor | null = null, bestScore = Infinity;
  const c = { x: p.cx, y: p.cy };
  for (const a of w.anchors) {
    const dx = a.x - c.x, dy = a.y - c.y;
    const d = Math.hypot(dx, dy);
    if (d > T.hookRange || d < 30) continue;
    if (dy > 12) continue;                                   // never hook downward
    if (a === p.lastRing) continue;                          // the ring just left: aim for the next one
    if (!lineOfSight(w.map, c, a)) continue;
    const behind = Math.sign(dx) !== p.facing && Math.abs(dx) > 24;
    const score = d + (behind ? 140 : 0);
    if (score < bestScore) { bestScore = score; best = a; }
  }
  return best;
}

/** Anchors in reach but not chosen get a faint ring, so the player learns where they are. */
export function anchorState(w: World, a: Anchor): 'idle' | 'near' | 'target' | 'hooked' {
  const p = w.player;
  if (p.state === 'grapple' && p.hook?.a === a) return 'hooked';
  if (p.hookTarget === a) return 'target';
  return Math.hypot(a.x - p.cx, a.y - p.cy) < T.hookRange * 1.35 ? 'near' : 'idle';
}

/** The rope: sags while it pays out, then pulls taut and hums. */
export function drawRope(ctx: CanvasRenderingContext2D, hand: Vec, tip: Vec, slack: number, time: number) {
  const mx = (hand.x + tip.x) / 2, my = (hand.y + tip.y) / 2;
  const len = Math.hypot(tip.x - hand.x, tip.y - hand.y);
  const sag = slack * Math.min(28, len * 0.22);
  const hum = slack < 0.05 ? Math.sin(time * 90) * 0.6 : 0;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hand.x, hand.y);
  ctx.quadraticCurveTo(mx + hum, my + sag + hum, tip.x, tip.y);
  ctx.stroke();
  // the claw: three gold tines opening along the throw
  const ang = Math.atan2(tip.y - hand.y, tip.x - hand.x);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.3;
  for (const s of [-0.9, 0, 0.9]) {
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x + Math.cos(ang + Math.PI + s) * -4.5, tip.y + Math.sin(ang + Math.PI + s) * -4.5);
    ctx.stroke();
  }
}
