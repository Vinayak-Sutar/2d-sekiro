import { rand, Vec, TAU } from '../core/math';

export type PType = 'ink' | 'spark' | 'dust' | 'ember' | 'qi' | 'stone' | 'glow' | 'ash';

interface P {
  type: PType;
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; color: string;
  rot: number; vr: number; drag: number; grav: number;
  target: (() => Vec) | null;
}

const MAX = 1600;
const ADDITIVE: Record<PType, boolean> = { ink: false, spark: true, dust: false, ember: true, qi: true, stone: false, glow: true, ash: false };

export const INK = '#16120f';
export const VERMILION = '#c8372d';
export const GOLD = '#e8b04a';
export const CREAM = '#f3e7cc';
export const JADE = '#5fae95';

export class Particles {
  list: P[] = [];

  spawn(o: Partial<P> & { type: PType }) {
    if (this.list.length >= MAX) this.list.shift();
    this.list.push({
      x: 0, y: 0, vx: 0, vy: 0, life: 0.5, max: 0.5, size: 2, color: INK,
      rot: 0, vr: 0, drag: 1, grav: 0, target: null,
      ...o,
    } as P);
    const p = this.list[this.list.length - 1];
    p.max = p.life;
  }

  /** Ink splatter flying along (dx, dy). */
  ink(x: number, y: number, dx: number, dy: number, n: number, color = INK, speed = 260) {
    const base = Math.atan2(dy, dx);
    for (let i = 0; i < n; i++) {
      const a = base + rand(-0.7, 0.7);
      const s = rand(0.3, 1) * speed;
      this.spawn({ type: 'ink', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.35, 0.7), size: rand(1.5, 4.5), color, grav: 700, drag: 0.9 });
    }
  }

  sparks(x: number, y: number, n: number, color = CREAM, angle = 0, spread = TAU, speed = 380) {
    for (let i = 0; i < n; i++) {
      const a = angle + rand(-spread / 2, spread / 2);
      const s = rand(0.4, 1) * speed;
      this.spawn({ type: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.12, 0.3), size: rand(0.8, 1.6), color, drag: 0.86, grav: 200 });
    }
  }

  dust(x: number, y: number, n: number, dirX = 0, color = 'rgba(120,104,86,0.55)') {
    for (let i = 0; i < n; i++) {
      this.spawn({ type: 'dust', x: x + rand(-4, 4), y: y + rand(-2, 1), vx: dirX * rand(20, 90) + rand(-40, 40), vy: rand(-40, -5), life: rand(0.3, 0.55), size: rand(3, 6), color, drag: 0.9 });
    }
  }

  embers(x: number, y: number, n: number, color = GOLD, speed = 60) {
    for (let i = 0; i < n; i++) {
      this.spawn({ type: 'ember', x: x + rand(-6, 6), y: y + rand(-6, 6), vx: rand(-speed, speed), vy: rand(-speed * 1.6, -speed * 0.2), life: rand(0.4, 0.9), size: rand(0.8, 1.8), color, drag: 0.96, grav: -30 });
    }
  }

  qi(x: number, y: number, n: number, target: () => Vec) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      this.spawn({ type: 'qi', x, y, vx: Math.cos(a) * rand(80, 200), vy: Math.sin(a) * rand(80, 200), life: rand(0.6, 0.9), size: rand(1.2, 2.2), color: GOLD, drag: 0.9, target });
    }
  }

  stones(x: number, y: number, n: number, color = '#2a2420') {
    for (let i = 0; i < n; i++) {
      this.spawn({ type: 'stone', x: x + rand(-8, 8), y, vx: rand(-120, 120), vy: rand(-380, -150), life: rand(0.5, 0.9), size: rand(1.5, 3.5), color, grav: 1200, rot: rand(0, TAU), vr: rand(-12, 12), drag: 0.99 });
    }
  }

  glow(x: number, y: number, size: number, color: string, life = 0.25) {
    this.spawn({ type: 'glow', x, y, size, color, life });
  }

  update(dt: number) {
    const keep: P[] = [];
    for (const p of this.list) {
      p.life -= dt;
      if (p.life <= 0) continue;
      if (p.target) {
        const t = p.target();
        const k = 1 - p.life / p.max;
        const ax = (t.x - p.x) * 40 * k, ay = (t.y - p.y) * 40 * k;
        p.vx += ax * dt; p.vy += ay * dt;
        if (Math.hypot(t.x - p.x, t.y - p.y) < 6 && k > 0.3) continue;
      }
      p.vy += p.grav * dt;
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      keep.push(p);
    }
    this.list = keep;
  }

  draw(ctx: CanvasRenderingContext2D, additive: boolean) {
    for (const p of this.list) {
      if (ADDITIVE[p.type] !== additive) continue;
      const k = p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 1.5);
      switch (p.type) {
        case 'ink':
        case 'ember':
        case 'qi': {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.2, p.size * (p.type === 'ink' ? 0.4 + 0.6 * k : 1)), 0, TAU);
          ctx.fill();
          break;
        }
        case 'spark': {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
          ctx.stroke();
          break;
        }
        case 'dust': {
          ctx.globalAlpha = k * 0.8;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1.6 - k * 0.6), 0, TAU);
          ctx.fill();
          break;
        }
        case 'stone': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
          ctx.restore();
          break;
        }
        case 'glow': {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
          g.addColorStop(0, p.color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = k;
          ctx.fillStyle = g;
          ctx.fillRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
          break;
        }
        case 'ash': {
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, p.size, p.size);
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}
