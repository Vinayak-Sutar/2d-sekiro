import { TAU, Vec, approach } from '../core/math';
import { sfx } from '../core/audio';
import { CustomFx, Ring, TextPop } from '../render/fx';
import { drawFlames, glow } from '../render/fire';
import { drawPromptLine } from '../ui/prompts';
import { SEAT } from '../tools/rest';
import type { World } from '../world';

/**
 * A fire to rest at: a stepped stone hearth, as for an offering. Beside it, with nobody after him, he can sit down
 * (see tools/rest.ts). That fills his health, chakra, flask and tools, brings the foes back, and he wakes here if he dies.
 */
export class RestFire {
  /** the one he last rested at: it burns high, the others only smoulder */
  lit = false;
  private k = 0.3;
  private t = Math.random() * 50;
  private near1 = 0;
  constructor(public x: number, public y: number) {}

  /** Where he sits, and where he wakes. */
  get seat(): Vec { return { x: this.x + SEAT, y: this.y }; }
  near(p: { cx: number; y: number; h: number }) { return Math.abs(p.cx - this.x) < 62 && Math.abs(p.y + p.h - this.y) < 8; }

  update(w: World) {
    this.t += 1 / 60;
    this.k += ((this.lit ? 1 : 0.34) - this.k) * 0.05;
    this.near1 = approach(this.near1, this.near(w.player) && w.player.state === 'normal' && !w.hunted && !w.talk && !w.npcs.some((n) => n.near(w.player)) ? 1 : 0, 0.08);
    if (Math.random() < 0.16 * this.k) w.particles.embers(this.x, this.y - 16, 1, '#ffb066', 22);
  }

  flare(w: World) {
    this.k = 1.9;
    sfx.play('rest');
    w.fx.push(new Ring(this.x, this.y - 18, 6, 78, 0.8, '#ffcf6a', 3), new TextPop(this.x + SEAT, this.y - 56, 'Rested', '#ffd98c', 11, 1.6));
    w.fx.push(new CustomFx(1.1, (c, k) => glow(c, this.x, this.y - 22, 60 + 150 * k, '255,190,90', 0.42 * (1 - k))));
    w.particles.embers(this.x, this.y - 20, 34, '#ffd257', 120);
  }

  draw(c: CanvasRenderingContext2D, w?: World) {
    const { x, y, k, t } = this, u = Math.min(1.5, k), flick = 1 + 0.06 * Math.sin(t * 11) + 0.04 * Math.sin(t * 23);
    c.save(); c.translate(x, y + 2); c.scale(1, 0.2); glow(c, 0, 0, 92 * u * flick, '255,160,70', 0.5 * u); c.restore(); // its light on the ground
    glow(c, x, y - 24, 74 * u * flick, '255,150,60', 0.4 * u);
    const slab = (hw: number, y0: number, h: number, col: string, top: string) => {
      c.fillStyle = '#16120f'; c.fillRect(x - hw - 1, y0 - h - 1, hw * 2 + 2, h + 1);
      c.fillStyle = col; c.fillRect(x - hw, y0 - h, hw * 2, h);
      c.fillStyle = top; c.fillRect(x - hw, y0 - h, hw * 2, 1.3);
    };
    drawFlames(c, x, y - 9, 21, 30 * u, t + 2, 3, Math.min(1, u + 0.2));
    slab(19, y, 4.4, '#6b5a4a', '#b08a5c');
    slab(15.5, y - 4.4, 4.4, '#77634f', '#d09a5c');
    c.fillStyle = '#16120f'; c.fillRect(x - 12.5, y - 11.4, 25, 3.2);
    c.fillStyle = '#ff8a3a'; c.fillRect(x - 11.5, y - 10.6, 23, 1.6);
    c.strokeStyle = 'rgba(22,18,15,0.55)'; c.lineWidth = 0.8; c.beginPath(); // the joints of the stones, and a row of small lotus buds
    for (const o of [-11, -3, 5, 13]) { c.moveTo(x + o, y - 0.4); c.lineTo(x + o, y - 4); }
    for (const o of [-8, 0, 8]) { c.moveTo(x + o, y - 4.8); c.lineTo(x + o, y - 8.4); }
    c.stroke();
    for (const [a, b, r] of [[-9, 9, 0.24], [9, -8, -0.28]] as const) { // two split logs across the top
      c.save(); c.translate(x, y - 12); c.rotate(r); c.lineCap = 'round';
      c.strokeStyle = '#16120f'; c.lineWidth = 4.6; c.beginPath(); c.moveTo(a, 0); c.lineTo(b, 0); c.stroke();
      c.strokeStyle = '#5a3520'; c.lineWidth = 3; c.beginPath(); c.moveTo(a, 0); c.lineTo(b, 0); c.stroke();
      c.strokeStyle = '#ff7a32'; c.lineWidth = 1; c.globalAlpha = 0.6 + 0.3 * Math.sin(t * 5 + r * 9); c.beginPath(); c.moveTo(a * 0.6, 0.6); c.lineTo(b * 0.5, 0.6); c.stroke();
      c.restore();
    }
    drawFlames(c, x, y - 11, 14, 19 * u, t, 7, Math.min(1, u + 0.1));
    for (let i = 0; i < 7; i++) { // marigolds laid along the step
      const q = x - 15 + i * 5 + (i % 2), g = y - 5.4 + (i % 3) * 0.3;
      c.fillStyle = '#16120f'; c.beginPath(); c.arc(q, g, 1.9, 0, TAU); c.fill();
      c.fillStyle = i % 2 ? '#f0a020' : '#e8641e'; c.beginPath(); c.arc(q, g, 1.35, 0, TAU); c.fill();
    }
    if (this.near1 > 0.02 && w) { c.save(); c.globalAlpha = this.near1; drawPromptLine(c, x, y - 62, '{up}  rest', 8, '#ffe9c0'); c.restore(); }
  }
}
