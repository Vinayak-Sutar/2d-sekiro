import { Camera } from '../core/camera';
import { hash2 } from '../core/rng';
import { clamp, lerp } from '../core/math';
import { C, blend, dice } from './jungle';
import type { StageArt, StageDef } from './stage';

/**
 * The Storm Rampart: the top of the wall of golden Lanka, in a thunderstorm. Meghanada's ground.
 *
 * Behind: the city itself, tiers of gilded towers and domes going back into the rain, lit only when the sky
 * breaks. Above: a low, heavy sky of cloud that churns and is lit from inside. The fight is on the wet stone of the
 * wall-walk, with the battlements' teeth in front and a tower closing each end.
 *
 * `flash` (0..1) is a stroke of lightning: the fight sets it when he calls one down, and the storm sets its own.
 * `mood` (0..1): at 1 the storm is at its worst (his second life): more rain, more lightning, the sky gone violet.
 */
interface Sheet { depth: number; rise: number; cv: HTMLCanvasElement }
const HALF = 690, UP = 470, DOWN = 60;
const BACK = -20, FRONT = 96, HORIZON = -91;
const grow = (d: number) => (d - HORIZON) / -HORIZON;

export class Rampart implements StageArt {
  readonly motes: [string, string] = ['rgba(200,215,255,0.35)', 'rgba(255,230,160,0.25)']; // rain-spray, gold dust
  mood = 0;
  /** a stroke of lightning, fading */
  flash = 0;
  /** where the last stroke came down, on screen (0..1 across), and its shape */
  private strokeX = 0.5;
  private strokeSeed = 0;
  private storm = 0;
  private nextFlash = 3;
  private sheets: Sheet[] = [];
  private ground: HTMLCanvasElement | null = null;
  private res = 0;
  private time = 0;

  constructor(public def: StageDef) {}

  /** The fight calls lightning down: the sky breaks, at `x` across the view (0..1), or anywhere. */
  strike(x = Math.random()) { this.flash = 1; this.strokeX = x; this.strokeSeed = Math.floor(Math.random() * 1000); }

  private paint(res: number) {
    this.res = res;
    const sheet = (depth: number, rise: number, soft: number, draw: (c: C) => void): Sheet => {
      const s = Math.max(0.5, Math.min(res, 2.5) * soft), cv = document.createElement('canvas');
      cv.width = Math.ceil(HALF * 2 * s); cv.height = Math.ceil((UP + DOWN) * s);
      const c = cv.getContext('2d')!;
      c.setTransform(s, 0, 0, s, HALF * s, UP * s);
      c.lineJoin = 'round';
      draw(c);
      return { depth, rise, cv };
    };
    /** a stepped tower: tiers narrowing to a rounded crown and a finial, its edges picked out in gold */
    const tower = (c: C, x: number, base: number, w: number, tiers: number, col: string, gold: string, dome = false) => {
      let y = base, half = w / 2;
      c.fillStyle = col;
      for (let i = 0; i < tiers; i++) {
        const h = w * 0.34 - i * 0.6;
        c.fillRect(x - half, y - h, half * 2, h + 0.5);
        c.fillStyle = gold; c.fillRect(x - half - 1.2, y - h - 1.2, half * 2 + 2.4, 1.4); c.fillStyle = col;
        y -= h; half *= 0.82;
      }
      c.beginPath();
      if (dome) { c.moveTo(x - half * 1.25, y); c.bezierCurveTo(x - half * 1.4, y - half * 1.6, x + half * 1.4, y - half * 1.6, x + half * 1.25, y); }
      else { c.moveTo(x - half, y); c.quadraticCurveTo(x - half * 0.3, y - half * 1.2, x, y - half * 2.4); c.quadraticCurveTo(x + half * 0.3, y - half * 1.2, x + half, y); }
      c.fill();
      c.fillStyle = gold; c.fillRect(x - 0.7, y - half * (dome ? 1.5 : 2.4) - 7, 1.4, 7);
      c.beginPath(); c.arc(x, y - half * (dome ? 1.5 : 2.4) - 7.5, 1.6, 0, Math.PI * 2); c.fill();
      return y;
    };
    this.sheets = [
      // far: the golden city, tier on tier, fading into the rain
      sheet(0.05, 0.08, 0.6, (c) => {
        const r = dice(901), H = -150;
        for (let row = 0; row < 3; row++) {
          const col = ['#1a1a2a', '#15161f', '#101119'][row], gold = ['rgba(150,120,60,0.35)', 'rgba(170,135,60,0.45)', 'rgba(200,160,70,0.55)'][row];
          const base = H + row * 14, n = 9 + row * 2;
          for (let i = 0; i < n; i++) {
            const x = -HALF + (i + r(0.2, 0.8)) * (HALF * 2) / n, w = r(26, 46) - row * 2;
            tower(c, x, base, w, Math.floor(r(3, 6)), col, gold, r(0, 1) < 0.35);
          }
          c.fillStyle = col; c.fillRect(-HALF, base - 2, HALF * 2, 40);
        }
      }),
      // middle: the wall running away to the left and right, its battlements, standards on poles
      sheet(0.35, 0.45, 0.8, (c) => {
        const r = dice(911), y = -8;
        c.fillStyle = '#0d0e15';
        c.fillRect(-HALF, y - 34, HALF * 2, 80);
        for (let x = -HALF; x < HALF; x += 22) { c.fillRect(x, y - 46, 13, 13); }
        c.fillStyle = 'rgba(210,170,80,0.25)'; c.fillRect(-HALF, y - 34, HALF * 2, 1.2);
        // gate towers along it
        for (const x of [-520, -260, 300, 560]) {
          c.fillStyle = '#0b0c12';
          const top = tower(c, x, y - 30, 54, 4, '#0b0c12', 'rgba(210,170,80,0.45)');
          void top;
          // a lit window or two
          for (let k = 0; k < 2; k++) { c.fillStyle = `rgba(255,170,80,${r(0.25, 0.5)})`; c.fillRect(x - 8 + k * 12, y - 48 - k * 10, 3, 5); }
        }
      }),
    ];
    this.paintGround(res);
  }

  /** The wall-walk: big wet flagstones, seen from a little above, with the sky lying in the puddles. */
  private paintGround(res: number) {
    const { left, right } = this.def, W = right - left + 560, s = Math.min(res, 3), cv = document.createElement('canvas');
    cv.width = Math.ceil(W * s); cv.height = Math.ceil((FRONT - BACK + 30) * s);
    const c = cv.getContext('2d')!, r = dice(921);
    c.setTransform(s, 0, 0, s, (W / 2) * s, (-BACK + 20) * s);
    const g = c.createLinearGradient(0, BACK, 0, FRONT);
    g.addColorStop(0, '#4a4c5c'); g.addColorStop(0.25, '#3a3c49'); g.addColorStop(0.6, '#272833'); g.addColorStop(1, '#121219');
    c.fillStyle = g; c.fillRect(-W / 2, BACK, W, FRONT - BACK + 20);
    const at = (x: number, d: number) => x * grow(d);
    // joints of the flagstones: rows that widen toward us, and the seams between them
    c.strokeStyle = 'rgba(10,10,16,0.55)'; c.lineWidth = 0.9;
    for (let d = -14, row = 0; d < FRONT; d += 6 + row * 2.2, row++) {
      c.beginPath(); c.moveTo(-W / 2, d); c.lineTo(W / 2, d); c.stroke();
      const step = 34 * grow(d), off = (row % 2) * step * 0.5;
      for (let x = -W / 2 + off; x < W / 2; x += step) { c.beginPath(); c.moveTo(x, d); c.lineTo(x * 1.04, d + 6 + row * 2.2); c.stroke(); }
    }
    // puddles holding the sky
    for (let i = 0; i < 26; i++) { const d = r(-10, 60), x = at(r(-420, 420), d), k = grow(d); c.fillStyle = 'rgba(150,165,210,0.16)'; c.beginPath(); c.ellipse(x, d, r(12, 40) * k, r(1.2, 3) * k, 0, 0, Math.PI * 2); c.fill(); }
    // worn gold inlay at the edge of the walk
    c.fillStyle = 'rgba(190,150,70,0.35)'; c.fillRect(-W / 2, BACK + 1, W, 1.4);
    this.ground = cv;
  }

  drawBack(ctx: C, cam: Camera, viewW: number, viewH: number, dt: number) {
    const m = ctx.getTransform(), res = clamp(Math.ceil((m.a / cam.cineZoom) * 2) / 2, 1, 3);
    if (res !== this.res) this.paint(res);
    this.time += dt;
    this.storm += (this.mood - this.storm) * Math.min(1, dt * 0.8);
    // the storm's own lightning, more often in his second life
    this.nextFlash -= dt;
    if (this.nextFlash <= 0) { this.strike(); this.flash = 0.55 + 0.3 * Math.random(); this.nextFlash = lerp(4, 1.6, this.storm) + Math.random() * lerp(5, 2, this.storm); }
    this.flash = Math.max(0, this.flash - dt * 2.6);
    const t = this.time, S = this.storm, F = this.flash, off = cam.x - this.def.cx, rest = viewH * 0.8, up = this.def.floorY - cam.y + viewH / 2 - rest, mid = viewW / 2;
    const horizon = rest - 150 + up * 0.1;
    ctx.save();

    // the sky: low and heavy, lit from within when it breaks
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, blend(blend('#07080f', '#0e0618', S), '#5a6488', F * 0.6));
    sky.addColorStop(0.6, blend(blend('#151829', '#1e1030', S), '#7a84ad', F * 0.6));
    sky.addColorStop(1, blend(blend('#262a40', '#2e1a3e', S), '#9aa4cc', F * 0.5));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, viewW, horizon + 2);
    // the bolt itself, far off
    if (F > 0.25) {
      const rnd = (i: number) => hash2(this.strokeSeed, i);
      const x0 = this.strokeX * viewW;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(220,230,255,${F})`; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x0, 0);
      let x = x0;
      for (let i = 1; i <= 9; i++) { x += (rnd(i) - 0.5) * 34; ctx.lineTo(x, (horizon * i) / 9); if (i === 4) { ctx.moveTo(x, (horizon * i) / 9); } }
      ctx.stroke();
      ctx.restore();
    }
    // clouds: dark masses rolling over, their undersides lit when it flashes
    for (let i = 0; i < 9; i++) {
      const span = viewW + 600, sp = 6 + (i % 3) * 4 + S * 8, x = ((t * sp + i * 260 - off * 0.05) % span + span) % span - 300;
      const y = 20 + (i % 4) * 30 + up * 0.04, w = 220 + (i % 3) * 90;
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.32);
      const g = ctx.createRadialGradient(0, 0, 10, 0, 0, w / 2);
      g.addColorStop(0, blend(blend('#1f2234', '#2a1838', S), '#b4bce0', F * 0.55)); g.addColorStop(0.7, blend('#171a28', '#8890b8', F * 0.35)); g.addColorStop(1, 'rgba(15,17,28,0)');
      ctx.globalAlpha = 0.85; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // the city and the wall
    this.sheets.forEach((L) => {
      const x = mid - off * L.depth, y = rest - 14 + up * L.rise;
      ctx.drawImage(L.cv, x - HALF, y - UP, HALF * 2, UP + DOWN);
    });
    // lightning lights the gold for an instant
    if (F > 0.05) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(150,160,210,${F * 0.18})`; ctx.fillRect(0, 0, viewW, rest + up); ctx.restore(); }
    // rain mist low over the wall
    const hz = ctx.createLinearGradient(0, rest + up * 0.8 - 90, 0, rest + up * 0.8 + 10);
    hz.addColorStop(0, 'rgba(120,130,170,0)'); hz.addColorStop(1, `rgba(120,130,170,${0.22 + 0.1 * S})`);
    ctx.fillStyle = hz; ctx.fillRect(0, rest + up * 0.8 - 90, viewW, 130);
    ctx.restore();
  }

  drawFloor(ctx: C, camX: number, v: { x: number; y: number; w: number; h: number }) {
    const { floorY: fy, cx, left, right } = this.def, W = right - left + 560;
    if (!this.ground) this.paintGround(this.res || 2);
    const shift = cx - camX;
    ctx.fillStyle = '#0d0d14'; ctx.fillRect(v.x - 20, fy + FRONT * 0.45, v.w + 40, FRONT * 0.6); // (leaned over at the far ends, the sheet does not reach the corners)
    ctx.save();
    ctx.transform(1, 0, shift / -HORIZON, 1, cx, fy);
    ctx.drawImage(this.ground!, -W / 2, BACK - 20, W, FRONT - BACK + 30);
    ctx.restore();
    // the flash on the wet stone
    if (this.flash > 0.05) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(170,185,240,${this.flash * 0.22})`; ctx.fillRect(v.x - 20, fy + BACK, v.w + 40, FRONT - BACK); ctx.restore(); }
    // the battlements' teeth along the front edge of the walk
    ctx.fillStyle = '#0a0a10';
    ctx.fillRect(v.x - 20, fy + FRONT - 2, v.w + 40, 140);
    for (let x = Math.floor((v.x - 40) / 60) * 60; x < v.x + v.w + 40; x += 60) ctx.fillRect(x, fy + FRONT - 22, 34, 22);
    ctx.fillStyle = 'rgba(200,160,80,0.28)';
    for (let x = Math.floor((v.x - 40) / 60) * 60; x < v.x + v.w + 40; x += 60) ctx.fillRect(x, fy + FRONT - 22, 34, 1.2);
    // a tower closes each end of the walk
    for (const [x, s] of [[left, -1], [right, 1]] as [number, number][]) {
      ctx.fillStyle = '#0b0b12';
      ctx.fillRect(s < 0 ? x - 220 : x, fy - 260, 220, 380);
      ctx.fillStyle = 'rgba(200,160,80,0.35)';
      for (let k = 0; k < 4; k++) ctx.fillRect(s < 0 ? x - 220 : x, fy - 40 - k * 60, 220, 1.4);
      ctx.fillStyle = 'rgba(255,170,90,0.35)'; ctx.fillRect(x + s * 40 - 3, fy - 150, 6, 12);
    }
  }

  /** Rain, slanting across everything, heavier as the storm grows. */
  drawFront(ctx: C, cam: Camera, viewW: number, viewH: number) {
    const t = this.time, n = Math.round(lerp(70, 150, this.storm));
    ctx.save();
    ctx.strokeStyle = `rgba(190,200,235,${0.22 + 0.08 * this.storm + this.flash * 0.3})`; ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sp = 520 + hash2(i, 1) * 200, x = ((hash2(i, 2) * viewW * 1.3 - t * 90 - cam.x * 0.3) % (viewW * 1.3) + viewW * 1.3) % (viewW * 1.3) - viewW * 0.15;
      const y = ((hash2(i, 3) * viewH + t * sp) % (viewH + 40)) - 20, l = 9 + hash2(i, 4) * 8;
      ctx.moveTo(x, y); ctx.lineTo(x - l * 0.28, y + l);
    }
    ctx.stroke();
    ctx.restore();
  }

  shadow(ctx: C, x: number, feetY: number, r: number) {
    const h = Math.max(0, this.def.floorY - feetY), k = clamp(1 - h / 220, 0.25, 1);
    ctx.save();
    ctx.globalAlpha *= 0.5 * k; ctx.fillStyle = '#04040a';
    ctx.beginPath(); ctx.ellipse(x, this.def.floorY + 1.5, r * (0.65 + 0.35 * k), 3.6 * (0.6 + 0.4 * k), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
