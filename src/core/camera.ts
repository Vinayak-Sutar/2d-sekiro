import { clamp, damp, Rect, approach } from './math';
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
