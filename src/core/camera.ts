import { clamp, damp, Rect, approach, lerp } from './math';
import { noise1 } from './rng';

/** Smooth follow camera with look-ahead, room clamping, trauma shake and zoom kicks. */
export class Camera {
  x = 0; y = 0;
  px = 0; py = 0;
  viewW = 640; viewH = 360;
  trauma = 0;
  shakeX = 0; shakeY = 0;
  zoomKick = 0;
  private lookX = 0;
  private time = 0;
  room: Rect | null = null;
  /** a close-up: the place in the world to look at and how near; null = none. The whole picture is enlarged (see `close`) */
  focus: { x: number; y: number; zoom: number; /** how quickly it gets there (1 = at once) */ ease?: number } | null = null;
  cineZoom = 1;
  private cineX = 0; private cineY = 0;

  /** Move towards the close-up, or back out of it. */
  updateFocus() {
    const f = this.focus, e = f?.ease ?? 0.07;
    if (f && this.cineZoom < 1.002) { this.cineX = this.x; this.cineY = this.y; }
    this.cineZoom += ((f?.zoom ?? 1) - this.cineZoom) * e;
    if (!f && this.cineZoom < 1.002) this.cineZoom = 1;
    this.cineX += ((f ? f.x : this.x) - this.cineX) * e; this.cineY += ((f ? f.y : this.y) - this.cineY) * e;
  }
  /** Enlarge everything drawn after this, never showing past the edge of the picture. */
  close(ctx: CanvasRenderingContext2D, alpha = 1) {
    const z = this.cineZoom;
    if (z === 1) return;
    const mx = (this.viewW / 2) * (1 - 1 / z), my = (this.viewH / 2) * (1 - 1 / z);
    ctx.translate(this.viewW / 2, this.viewH / 2); ctx.scale(z, z);
    ctx.translate(-this.viewW / 2 - clamp(this.cineX - lerp(this.px, this.x, alpha), -mx, mx), -this.viewH / 2 - clamp(this.cineY - lerp(this.py, this.y, alpha), -my, my));
  }

  addTrauma(t: number) { this.trauma = Math.min(1, this.trauma + t); }
  kick(z: number) { this.zoomKick = Math.max(this.zoomKick, z); }

  /** Debug/inspection zoom multiplier (console: game.world().camera.extraZoom = 2). */
  extraZoom = 1;
  get zoom() { return (1 + this.zoomKick) * this.extraZoom; }

  private clampToRoom(tx: number, ty: number): [number, number] {
    const r = this.room;
    if (!r || this.extraZoom !== 1) return [tx, ty];
    const hw = this.viewW / 2, hh = this.viewH / 2;
    const cx = r.w <= this.viewW ? r.x + r.w / 2 : clamp(tx, r.x + hw, r.x + r.w - hw);
    const cy = r.h <= this.viewH ? r.y + r.h / 2 : clamp(ty, r.y + hh, r.y + r.h - hh);
    return [cx, cy];
  }

  snap(tx: number, ty: number) {
    [this.x, this.y] = this.clampToRoom(tx, ty - 30);
    this.px = this.x; this.py = this.y;
  }

  follow(tx: number, ty: number, facing: number, vx: number, vy: number, dt: number) {
    this.px = this.x; this.py = this.y;
    const lookTarget = facing * 36 + clamp(vx * 0.12, -36, 36);
    this.lookX += (lookTarget - this.lookX) * damp(2.5, dt);
    const fallLook = vy > 320 ? clamp((vy - 320) * 0.18, 0, 70) : 0;
    const [cx, cy] = this.clampToRoom(tx + this.lookX, ty - 30 + fallLook);
    this.x += (cx - this.x) * damp(7, dt);
    this.y += (cy - this.y) * damp(vy > 320 ? 10 : 5, dt);
  }

  updateShake(dt: number) {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const s = this.trauma * this.trauma;
    this.shakeX = (noise1(this.time * 32, 11) * 2 - 1) * 11 * s;
    this.shakeY = (noise1(this.time * 32, 23) * 2 - 1) * 9 * s;
    this.zoomKick = approach(this.zoomKick, 0, dt * 0.35);
  }
}
