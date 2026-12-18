import { T } from '../tuning';

/**
 * Global time control.
 * - hitstop: whole-world freeze, counted in simulation frames (the "impact" of a hit).
 * - slowmo: real-time seconds of reduced time scale (perfect parry, kills).
 */
export class TimeCtl {
  hitstop = 0;
  private slowLeft = 0;
  private slowTotal = 0;
  private slowScale = 1;

  stop(frames: number) { this.hitstop = Math.max(this.hitstop, Math.round(frames)); }

  slowmo(seconds = T.slowmoSeconds, scale = T.slowmoScale) {
    this.slowLeft = Math.max(this.slowLeft, seconds);
    this.slowTotal = Math.max(this.slowLeft, seconds);
    this.slowScale = Math.min(this.slowLeft > 0 ? this.slowScale : 1, scale);
    this.slowScale = scale;
  }

  /** Advance in real seconds; returns the current time scale. */
  update(realDt: number): number {
    if (this.slowLeft <= 0) return 1;
    this.slowLeft -= realDt;
    if (this.slowLeft <= 0) { this.slowLeft = 0; return 1; }
    // ease back to full speed over the last 40% of the slowmo
    const k = this.slowLeft / this.slowTotal;
    return k > 0.4 ? this.slowScale : this.slowScale + (1 - this.slowScale) * (1 - k / 0.4);
  }

  get slowActive() { return this.slowLeft > 0; }
}
