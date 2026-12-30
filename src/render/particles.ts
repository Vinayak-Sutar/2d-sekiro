import { rand, Vec, TAU } from '../core/math';

export type PType = 'ink' | 'spark' | 'dust' | 'ember' | 'chakra' | 'stone' | 'glow' | 'ash' | 'blood' | 'mist' | 'drop';

interface P {
  type: PType;
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; color: string;
  rot: number; vr: number; drag: number; grav: number;
  target: (() => Vec) | null;
}

const MAX = 1600;
const ADDITIVE: Record<PType, boolean> = { ink: false, spark: true, dust: false, ember: true, chakra: true, stone: false, glow: true, ash: false, blood: false, mist: false, drop: false };

/** A stain left where blood landed: an irregular blob that dries darker and fades. */
interface Decal {
  x: number; y: number; r: number; sx: number; sy: number; rot: number;
  color: string; life: number; max: number;
  dots: [number, number, number][]; // satellite droplets: dx, dy, r
  /** a pool: it spreads to this radius at this rate (per second) */
  grow?: { to: number; rate: number };
}
const MAX_DECALS = 140;

/** A source that keeps spraying for a while: the deathblow fountain. */
interface Emitter { t: number; dur: number; at: () => Vec; dirX: number; rate: number }
/** An opened artery: jets in beats, each weaker than the last. */
interface Pulse { t: number; dur: number; at: () => Vec; dx: number; dy: number; every: number; next: number; power: number }

export const INK = '#16120f';
export const VERMILION = '#c8372d';
export const GOLD = '#e8b04a';
export const CREAM = '#f3e7cc';
export const JADE = '#5fae95';
export const BLOOD = '#9e1c15';
export const BLOOD_DARK = '#5c0e0a';
export const BLOOD_BRIGHT = '#c4261b';
const BLOOD_COLS = [BLOOD, BLOOD, BLOOD_DARK, BLOOD_BRIGHT];

export class Particles {
  list: P[] = [];
  decals: Decal[] = [];
  emitters: Emitter[] = [];
  pulses: Pulse[] = [];
  /** Set by the world: lets blood find floors and walls to stain. */
  solid: ((x: number, y: number) => boolean) | null = null;

  /**
   * Blood spray from a cut, flung along (dx, dy): a tight cone of fast fine droplets, a few heavy
   * drops that arc and land, and a short mist puff. `power` scales count and speed.
   */
  blood(x: number, y: number, dx: number, dy: number, n: number, power = 1) {
    const base = Math.atan2(dy, dx);
    for (let i = 0; i < n; i++) {
      const fine = i % 3 !== 0;
      const a = base + rand(-0.55, 0.55) * (fine ? 0.7 : 1.2);
      const s = (fine ? rand(240, 520) : rand(110, 300)) * power;
      this.spawn({
        type: 'blood', x: x + rand(-2, 2), y: y + rand(-2, 2), vx: Math.cos(a) * s, vy: Math.sin(a) * s - rand(20, 90),
        life: rand(0.5, 1.1), size: fine ? rand(0.7, 1.4) : rand(1.6, 2.8),
        color: BLOOD_COLS[(Math.random() * BLOOD_COLS.length) | 0], grav: 980, drag: fine ? 0.955 : 0.985,
      });
    }
    for (let i = 0; i < Math.ceil(n / 14); i++) {
      this.spawn({ type: 'mist', x: x + rand(-3, 3), y: y + rand(-3, 3), vx: Math.cos(base) * rand(40, 110) * power, vy: Math.sin(base) * rand(40, 110) - 20, life: rand(0.14, 0.24), size: rand(2.2, 4) * Math.min(1, power), color: BLOOD, drag: 0.85 });
    }
  }

  /** Keep spraying upward from a moving point for `dur` seconds: the deathblow fountain. */
  fountain(at: () => Vec, dur: number, dirX = 0, rate = 3) {
    this.emitters.push({ t: 0, dur, at, dirX, rate });
  }

  /** Jets of blood in beats, along (dx, dy), from a point that may move: a cut artery. */
  pulse(at: () => Vec, dx: number, dy: number, dur: number, every = 0.16, power = 1) {
    this.pulses.push({ t: 0, dur, at, dx, dy, every, next: 0, power });
  }

  /** A pool spreading out under a body on the floor at (x, y). */
  pool(x: number, y: number, r: number, grow = 1.8) {
    if (this.decals.length >= MAX_DECALS) this.decals.shift();
    const life = 45, dots: [number, number, number][] = [];
    for (let i = 0; i < 3; i++) dots.push([rand(-r * 2.2, r * 2.2), rand(-0.3, 0.3), r * rand(0.2, 0.35)]);
    this.decals.push({ x, y, r: 0.5, sx: 2.3, sy: 0.3, rot: 0, color: BLOOD, life, max: life, dots: [], grow: { to: r, rate: r / grow } });
    void dots;
  }

  private stain(x: number, y: number, size: number, color: string, onFloor: boolean, onWall: boolean) {
    if (this.decals.length >= MAX_DECALS) this.decals.shift();
    const r = size * rand(0.8, 1.4);
    const dots: [number, number, number][] = [];
    const nd = (Math.random() * 3) | 0;
    for (let i = 0; i < nd; i++) dots.push([rand(-r * 2.6, r * 2.6), onFloor ? rand(-0.4, 0.4) : rand(-r * 2, r * 3), r * rand(0.25, 0.5)]);
    const life = rand(22, 30);
    this.decals.push({
      x, y, r, color, life, max: life, dots,
      sx: onFloor ? rand(1.4, 2.2) : 1, sy: onFloor ? rand(0.35, 0.55) : onWall ? rand(1.4, 2.4) : 1,
      rot: 0,
    });
  }

  /** Stains go under characters, on top of the level. */
  drawDecals(ctx: CanvasRenderingContext2D) {
    for (const d of this.decals) {
      const k = Math.min(1, d.life / 4);               // fade out in the last 4 s
      const dry = 1 - d.life / d.max;
      ctx.globalAlpha = k * (0.85 - dry * 0.25);
      ctx.fillStyle = dry > 0.35 ? BLOOD_DARK : d.color;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r * d.sx, d.r * d.sy, d.rot, 0, TAU);
      for (const [ox, oy, r] of d.dots) { ctx.moveTo(d.x + ox + r, d.y + oy); ctx.arc(d.x + ox, d.y + oy, r, 0, TAU); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  clearDecals() { this.decals = []; this.emitters = []; this.pulses = []; }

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

  chakra(x: number, y: number, n: number, target: () => Vec) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      this.spawn({ type: 'chakra', x, y, vx: Math.cos(a) * rand(80, 200), vy: Math.sin(a) * rand(80, 200), life: rand(0.6, 0.9), size: rand(1.2, 2.2), color: '#5fe3e0', drag: 0.9, target });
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
    for (const e of this.emitters) {
      e.t += dt;
      const pos = e.at();
      const fade = 1 - e.t / e.dur;
      const n = Math.max(1, Math.round(e.rate * fade + Math.random()));
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + e.dirX * 0.35 + rand(-0.32, 0.32);
        const s = rand(220, 500) * (0.45 + 0.55 * fade);
        this.spawn({ type: 'blood', x: pos.x + rand(-2, 2), y: pos.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.7, 1.2), size: rand(0.8, 2.1), color: BLOOD_COLS[(Math.random() * BLOOD_COLS.length) | 0], grav: 980, drag: 0.975 });
      }
    }
    this.emitters = this.emitters.filter((e) => e.t < e.dur);
    for (const p of this.pulses) {
      p.t += dt;
      if (p.t < p.next) continue;
      p.next += p.every * (0.85 + Math.random() * 0.3);
      const fade = Math.max(0, 1 - p.t / p.dur), at = p.at();
      this.blood(at.x, at.y, p.dx, p.dy, Math.round(4 + 10 * fade), (0.45 + 0.75 * fade) * p.power);
    }
    this.pulses = this.pulses.filter((p) => p.t < p.dur);
    for (const d of this.decals) { d.life -= dt; if (d.grow && d.r < d.grow.to) d.r = Math.min(d.grow.to, d.r + d.grow.rate * dt); }
    if (this.decals.length && this.decals[0].life <= 0) this.decals = this.decals.filter((d) => d.life > 0);

    const keep: P[] = [];
    for (const p of this.list) {
      p.life -= dt;
      if (p.life <= 0) continue;
      if (p.type === 'blood' && this.solid) {
        const nx = p.x + p.vx * dt, ny = p.y + (p.vy + p.grav * dt) * dt;
        if (this.solid(nx, ny)) {
          // which face did it hit? floor/ceiling if moving vertically into it, else a wall
          const hitFloor = this.solid(p.x, ny);
          const hitWall = !hitFloor && this.solid(nx, p.y);
          let sx = p.x, sy = p.y;
          if (hitFloor && p.vy > 0) { while (!this.solid(sx, sy + 1) && sy < ny + 2) sy += 1; }
          else if (hitWall) { const st = Math.sign(p.vx); while (!this.solid(sx + st, sy) && Math.abs(sx - p.x) < 8) sx += st; }
          if (p.size > 1.7 ? Math.random() < 0.45 : Math.random() < 0.05) this.stain(sx, sy, p.size * 0.8, p.color, hitFloor && p.vy > 0, hitWall);
          continue;
        }
      }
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
        case 'chakra': {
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
        case 'blood': {
          // a streak along its motion, thicker at the head: reads as flung liquid, not dots
          ctx.globalAlpha = Math.min(1, k * 3);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.lineCap = 'round';
          const sl = Math.min(0.022, 6 / Math.max(1, Math.hypot(p.vx, p.vy)) + 0.008);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * sl, p.y - p.vy * sl);
          ctx.stroke();
          break;
        }
        case 'drop': { // water: round where it hangs, long where it flies
          ctx.globalAlpha = Math.min(1, k * 2.5);
          ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.022 + 0.01, p.y - p.vy * 0.022); ctx.stroke();
          break;
        }
        case 'mist': {
          ctx.globalAlpha = k * 0.35;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1.8 - k * 0.8), 0, TAU);
          ctx.fill();
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}
