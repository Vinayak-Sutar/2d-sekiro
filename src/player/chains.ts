/** Verlet chain for secondary motion (tail, scarf). Simulated in world space so it trails naturally. */
interface Pt { x: number; y: number; px: number; py: number }

export class Chain {
  pts: Pt[] = [];

  constructor(public n: number, public seg: number, x: number, y: number) {
    this.reset(x, y);
  }

  reset(x: number, y: number) {
    this.pts = [];
    for (let i = 0; i < this.n; i++) this.pts.push({ x: x - i * this.seg, y, px: x - i * this.seg, py: y });
  }

  /**
   * @param rest world-space rest angle for each segment (length n-1)
   * @param stiff0/stiff1 shape-spring stiffness at root/tip
   */
  update(ax: number, ay: number, rest: number[], stiff0: number, stiff1: number, gravity: number, damping: number, dt: number) {
    const p0 = this.pts[0];
    p0.px = p0.x; p0.py = p0.y;
    p0.x = ax; p0.y = ay;
    for (let i = 1; i < this.n; i++) {
      const p = this.pts[i];
      const vx = (p.x - p.px) * damping, vy = (p.y - p.py) * damping;
      p.px = p.x; p.py = p.y;
      p.x += vx;
      p.y += vy + gravity * dt * dt;
    }
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 1; i < this.n; i++) {
        const a = this.pts[i - 1], b = this.pts[i];
        if (iter === 0) {
          const k = stiff0 + (stiff1 - stiff0) * ((i - 1) / (this.n - 2));
          const tx = a.x + Math.cos(rest[i - 1]) * this.seg, ty = a.y + Math.sin(rest[i - 1]) * this.seg;
          b.x += (tx - b.x) * k;
          b.y += (ty - b.y) * k;
        }
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        const diff = (d - this.seg) / d;
        b.x -= dx * diff;
        b.y -= dy * diff;
      }
    }
  }
}
