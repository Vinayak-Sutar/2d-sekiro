import { clamp, rand } from '../core/math';
import { hitbox } from '../combat/hitbox';
import { playerHitsEnemy } from '../combat/damage';
import { RimLayer } from '../character/warrior';
import { Col, Enemy } from './enemy';
import type { World } from '../world';

type G = CanvasRenderingContext2D;
export type Tone = (c: string) => string;

/**
 * The small things that live in a keep. Each does one thing, shows it in its shape, and can be beaten in one clever
 * way as well as the plain one. They have no posture and no bars: a hit or two and they are done. Many of them can be
 * turned on the others (`smite`).
 *
 * A blow of theirs is the state 'blow', as every foe's here is, so they and the soldiers take turns.
 */
export abstract class Critter extends Enemy {
  protected cd = Math.round(rand(20, 50));
  protected clock = Math.floor(rand(0, 400));
  private layer = new RimLayer(1);

  constructor(x: number, y: number, w: number, h: number, hits: number) {
    super(x, y, w, h, hits * 13);
    this.swordHits = hits;
    this.postureMax = 0;
    this.poiseMax = 1;
    this.deflectStagger = 0;
    this.guardStates = [];
    this.chakraDrop = 5;
  }
  recoverState() { return 'awake'; }
  get bulk() { return 0; }
  update(w: World) { this.clock++; super.update(w); this.anim(); }
  /** Moves whatever of it moves by itself (a tail, wings): once a step, never in the drawing. */
  protected anim() {}

  /** Is someone close by already striking? Then this one waits. */
  protected crowded(w: World) { return w.enemies.some((e) => e !== this && !e.dead && e.state === 'blow' && Math.abs(e.cx - this.cx) < 280 && Math.abs(e.cy - this.cy) < 170); }
  /** Has he made a noise that carries? */
  protected loud(w: World) { const s = w.player.state; return s === 'attack' || s === 'skill' || s === 'dash'; }
  /** He is gone, or dead: nothing to fight. */
  protected alone(w: World, far = 460) { return w.player.state === 'dead' || this.distX(w) > far || Math.abs(w.player.cy - this.cy) > 300; }

  /** Drawn as one figure with the light along its edge. The painter works facing right, its feet at 0,0; every colour goes through `tone`. */
  protected figure(ctx: G, fx: number, fy: number, c: Col, reach: number, up: number, down: number, paint: (g: G, tone: Tone) => void, rim = '#f0d3a0', rimW = 0.5) {
    const probe = c('#123456'), flat = probe === '#123456' ? null : probe;
    if (this.grounded) { ctx.save(); ctx.fillStyle = 'rgba(16,8,24,0.32)'; ctx.beginPath(); ctx.ellipse(fx, fy + 0.6, this.w * 0.72, 2.2, 0, 0, 7); ctx.fill(); ctx.restore(); }
    this.layer.draw(ctx, fx - reach, fy - up, reach * 2, up + down, (g, tone) => {
      g.save(); g.translate(fx, fy); g.scale(this.facing, 1); g.lineCap = 'round'; g.lineJoin = 'round';
      paint(g, tone);
      g.restore();
    }, flat, rim, rimW, null);
  }
}

/** Something of theirs, or thrown back at them, catches one of them: it counts as the hero's own work. */
export function smite(w: World, e: Enemy, damage: number, dir: number, x: number) {
  playerHitsEnemy(w, hitbox({ ...e.hurtbox(), team: 'player', owner: w.player, hitSet: new Set(), damage, kbx: dir * 260, kby: -150, hitstop: 5, shake: 0.18, kind: 'slam', chakra: 0, srcX: x }), e);
}

/** 0 before a, 1 after b, smooth between. */
export const ramp = (t: number, a: number, b: number) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
