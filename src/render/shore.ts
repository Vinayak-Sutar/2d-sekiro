import { Camera } from '../core/camera';
import { hash2 } from '../core/rng';
import { clamp, lerp } from '../core/math';
import { C, Tones, blend, dice, palm, foliage } from './jungle';
import type { StageArt, StageDef } from './stage';

/**
 * The Moonlit Shore: a beach at night under a full moon, where the wolf comes out of the sea.
 *
 * The moon stands high over the water and lays a road of light across it to the sand. A headland with an old
 * shore temple closes the left of the bay; palms lean over the beach; the fight is on wet sand that holds the
 * moon's light. Everything is lit from the moon: cold, blue, with pale rims.
 *
 * `mood` (0..1) is set by the fight: at 1 the moon turns to blood and the whole night reddens with it.
 * Painted like the Jungle: the still distances once onto sheets, what moves (stars, clouds, water, foam) live.
 */
interface Sheet { depth: number; rise: number; cv: HTMLCanvasElement }
const HALF = 690, UP = 470, DOWN = 60;
const BACK = -20, FRONT = 96, HORIZON = -91;
const grow = (d: number) => (d - HORIZON) / -HORIZON;

const NIGHT: Tones = ['#0a0f1c', '#121a2c', '#1c2840'];

export class Shore implements StageArt {
  readonly motes: [string, string] = ['rgba(210,228,255,0.45)', 'rgba(255,255,255,0.3)']; // spray, salt
  /** 0 a white moon .. 1 a blood moon (set by the fight) */
  mood = 0;
  private red = 0;
  private sheets: Sheet[] = [];
  private ground: HTMLCanvasElement | null = null;
  private res = 0;
  private time = 0;

  constructor(public def: StageDef) {}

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
    this.sheets = [
      // the headland, the shore temple on it, islands far out (they stand on the horizon: y = -150)
      sheet(0.06, 0.1, 0.6, (c) => {
        const r = dice(501), H = -150;
        c.fillStyle = '#0e1424';
        c.beginPath(); c.moveTo(-HALF, H + 6);
        for (let x = -HALF; x <= -90; x += 10) c.lineTo(x, x > -305 && x < -145 ? H - 53 : H - 38 - 18 * Math.sin((x + 600) * 0.008) - r(0, 4) + Math.max(0, x + 200) * 0.3); // flat where the temple stands
        c.lineTo(-60, H + 2); c.closePath(); c.fill();
        // the temple: two stepped towers, the taller behind, a wall and a pillar on the point
        const tower = (x: number, base: number, w: number, tiers: number) => {
          let y = base, half = w / 2;
          for (let i = 0; i < tiers; i++) { const h = 9 - i * 0.6; c.fillRect(x - half, y - h, half * 2, h + 0.5); y -= h; half *= 0.8; c.fillRect(x - half - 1.5, y - 1.4, half * 2 + 3, 1.6); }
          c.beginPath(); c.moveTo(x - half, y); c.quadraticCurveTo(x, y - half * 1.6, x + half, y); c.fill();
          c.fillRect(x - 0.6, y - half * 1.6 - 5, 1.2, 5);
        };
        c.fillStyle = '#0b101e';
        tower(-250, H - 56, 34, 5); tower(-205, H - 52, 24, 4);
        c.fillRect(-290, H - 58, 120, 6); c.fillRect(-150, H - 40, 3, 12);
        // moonlight on their edges
        c.strokeStyle = 'rgba(190,210,250,0.35)'; c.lineWidth = 0.8;
        c.beginPath(); c.moveTo(-233, H - 56); c.lineTo(-233, H - 96); c.moveTo(-193, H - 52); c.lineTo(-193, H - 82); c.stroke();
        // islands
        c.fillStyle = '#131b2e';
        for (const [x, w, h] of [[260, 90, 12], [380, 50, 7], [520, 130, 16]]) { c.beginPath(); c.ellipse(x, H + 1, w / 2, h, 0, Math.PI, 0); c.fill(); }
      }),
      // the near beach: rocks and leaning palms, black against the sea
      sheet(0.5, 0.62, 0.9, (c) => {
        const r = dice(601);
        const rock = (x: number, y: number, w: number, h: number) => {
          c.fillStyle = '#0c111d';
          c.beginPath(); c.moveTo(x - w / 2, y);
          for (let i = 0; i <= 8; i++) { const k = i / 8; c.lineTo(x - w / 2 + w * k, y - h * Math.sin(k * Math.PI) * r(0.75, 1.05)); }
          c.closePath(); c.fill();
          c.strokeStyle = 'rgba(180,205,250,0.4)'; c.lineWidth = 1.2;
          c.beginPath(); c.moveTo(x - w * 0.35, y - h * 0.8); c.quadraticCurveTo(x, y - h * 1.02, x + w * 0.3, y - h * 0.85); c.stroke();
        };
        palm(c, 611, -560, 14, 250, 70, NIGHT);
        palm(c, 612, -470, 14, 190, 40, NIGHT);
        palm(c, 613, 470, 14, 230, -60, NIGHT);
        palm(c, 614, 590, 14, 280, -90, NIGHT);
        foliage(c, 620, -640, 6, 80, 40, NIGHT, 8, 0.8);
        foliage(c, 621, 650, 8, 90, 44, NIGHT, 8, 0.8);
        rock(-610, 18, 120, 46); rock(-520, 18, 70, 26); rock(560, 18, 90, 34); rock(640, 18, 110, 52);
      }),
    ];
    this.paintGround(res);
  }

  /** Wet sand seen from a little above, with the moon's light lying on it. */
  private paintGround(res: number) {
    const { left, right } = this.def, W = right - left + 560, s = Math.min(res, 3), cv = document.createElement('canvas');
    cv.width = Math.ceil(W * s); cv.height = Math.ceil((FRONT - BACK + 30) * s);
    const c = cv.getContext('2d')!, r = dice(701);
    c.setTransform(s, 0, 0, s, (W / 2) * s, (-BACK + 20) * s);
    const g = c.createLinearGradient(0, BACK, 0, FRONT);
    g.addColorStop(0, '#6a7487'); g.addColorStop(0.2, '#525a6b'); g.addColorStop(0.55, '#363c4a'); g.addColorStop(1, '#171a22');
    c.fillStyle = g; c.fillRect(-W / 2, BACK, W, FRONT - BACK + 20);
    const at = (x: number, d: number) => x * grow(d);
    // ripples the tide left in the sand
    c.strokeStyle = 'rgba(20,24,34,0.35)'; c.lineWidth = 0.8;
    for (let i = 0; i < 160; i++) { const d = r(-14, 80), x = at(r(-500, 500), d), l = r(10, 40) * grow(d); c.beginPath(); c.moveTo(x, d); c.quadraticCurveTo(x + l / 2, d - 1.2, x + l, d); c.stroke(); }
    // pools of water holding the moon
    for (let i = 0; i < 18; i++) { const d = r(-12, 40), x = at(r(-360, 360), d), k = grow(d); c.fillStyle = 'rgba(160,190,235,0.18)'; c.beginPath(); c.ellipse(x, d, r(14, 46) * k, r(1.2, 3) * k, 0, 0, Math.PI * 2); c.fill(); }
    // shells and stones
    for (let i = 0; i < 90; i++) { const d = r(-12, 86), x = at(r(-460, 460), d), k = grow(d); c.fillStyle = i % 4 ? '#262a35' : '#c9cbd6'; c.globalAlpha = i % 4 ? 0.7 : 0.5; c.beginPath(); c.ellipse(x, d, r(0.8, 2.4) * k, r(0.5, 1.2) * k, 0, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    this.ground = cv;
  }

  drawBack(ctx: C, cam: Camera, viewW: number, viewH: number, dt: number) {
    const m = ctx.getTransform(), res = clamp(Math.ceil((m.a / cam.cineZoom) * 2) / 2, 1, 3);
    if (res !== this.res) this.paint(res);
    this.time += dt;
    this.red += (this.mood - this.red) * Math.min(1, dt * 0.8);
    const t = this.time, R = this.red, off = cam.x - this.def.cx, rest = viewH * 0.8, up = this.def.floorY - cam.y + viewH / 2 - rest, mid = viewW / 2;
    const horizon = rest - 150 + up * 0.1;
    ctx.save();

    // the sky
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, blend('#070c1c', '#12040a', R)); sky.addColorStop(0.6, blend('#14223f', '#3a0d10', R)); sky.addColorStop(1, blend('#2b3f66', '#6a2016', R));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, viewW, horizon + 2);
    // stars, fewer once the moon has turned
    for (let i = 0; i < 110; i++) {
      const x = ((hash2(i, 1) * 1400 - off * 0.02) % viewW + viewW) % viewW, y = hash2(i, 2) * (horizon - 20) + up * 0.04;
      const tw = 0.5 + 0.5 * Math.sin(t * (1 + hash2(i, 3) * 2) + i);
      ctx.globalAlpha = (0.25 + 0.6 * tw * hash2(i, 4)) * (1 - R * 0.7);
      ctx.fillStyle = '#eef3ff'; ctx.fillRect(x, y, hash2(i, 5) < 0.1 ? 1.6 : 0.9, hash2(i, 5) < 0.1 ? 1.6 : 0.9);
    }
    ctx.globalAlpha = 1;

    // the moon
    const mx = mid + 110 - off * 0.03, my = rest - 255 + up * 0.06, mr = 40;
    const halo = ctx.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 5);
    halo.addColorStop(0, R > 0.5 ? `rgba(255,90,60,${0.32 + 0.1 * R})` : 'rgba(220,232,255,0.35)'); halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo; ctx.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
    const disc = ctx.createRadialGradient(mx - 10, my - 10, 4, mx, my, mr);
    disc.addColorStop(0, blend('#fbfaf2', '#ff9a74', R)); disc.addColorStop(1, blend('#d9dcd4', '#b8321f', R));
    ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = blend('#b6bcb8', '#8a2214', R); ctx.globalAlpha = 0.45;
    for (const [dx, dy, rr] of [[-12, -8, 9], [10, 6, 12], [-4, 16, 6], [16, -16, 5], [-20, 10, 4]]) { ctx.beginPath(); ctx.arc(mx + dx, my + dy, rr, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    // clouds drifting across it
    for (let i = 0; i < 4; i++) {
      const span = viewW + 500, x = ((t * (4 + i * 2) + i * 330 - off * 0.05) % span + span) % span - 250, y = 40 + i * 34 + up * 0.05, w = 160 + i * 50;
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.16);
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, w / 2);
      g.addColorStop(0, blend('#2b3654', '#3a1012', R)); g.addColorStop(0.7, blend('#26304a', '#2c0c0e', R)); g.addColorStop(1, 'rgba(20,26,44,0)');
      ctx.globalAlpha = 0.75; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // the sea, from the horizon to the beach
    const shore = rest - 20 + up * 0.55;
    const sea = ctx.createLinearGradient(0, horizon, 0, shore);
    sea.addColorStop(0, blend('#24375e', '#4a1712', R)); sea.addColorStop(0.4, blend('#152340', '#2a0b0c', R)); sea.addColorStop(1, blend('#0d1529', '#16070a', R));
    ctx.fillStyle = sea; ctx.fillRect(0, horizon, viewW, shore - horizon + 2);
    // the road of light to the moon: short strokes that come and go, wider toward us
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const road = mx - (mx - mid) * 0.2;
    for (let i = 0; i < 140; i++) {
      const k = hash2(i, 11), y = lerp(horizon + 1, shore - 2, k * k), wdt = lerp(6, 70, k * k) * (0.4 + hash2(i, 12));
      const x = road + (hash2(i, 13) - 0.5) * lerp(20, 150, k * k) + Math.sin(t * 0.8 + i) * 3;
      const a = Math.max(0, Math.sin(t * (1.2 + hash2(i, 14) * 1.6) + i * 1.7)) * (0.55 - 0.25 * k);
      if (a < 0.03) continue;
      ctx.strokeStyle = R > 0.5 ? `rgba(255,120,90,${a})` : `rgba(220,232,255,${a})`; ctx.lineWidth = lerp(0.6, 1.6, k);
      ctx.beginPath(); ctx.moveTo(x - wdt / 2, y); ctx.lineTo(x + wdt / 2, y); ctx.stroke();
    }
    ctx.restore();
    // swell: faint lines rolling in
    ctx.strokeStyle = 'rgba(150,180,230,0.12)'; ctx.lineWidth = 1;
    for (let i = 0; i < 9; i++) { const k = ((i / 9 + t * 0.02) % 1), y = lerp(horizon + 4, shore - 4, k * k); ctx.beginPath(); ctx.moveTo(0, y); for (let x = 0; x <= viewW; x += 40) ctx.lineTo(x, y + Math.sin(x * 0.03 + t + i) * 0.8); ctx.stroke(); }

    this.sheets.forEach((L, i) => {
      const x = mid - off * L.depth, y = rest - 14 + up * L.rise;
      if (i === 1) this.surf(ctx, viewW, shore, t, R);
      ctx.drawImage(L.cv, x - HALF, y - UP, HALF * 2, UP + DOWN);
    });
    // mist over the water's edge, right behind the fighters
    const hz = ctx.createLinearGradient(0, rest + up * 0.8 - 80, 0, rest + up * 0.8 + 10);
    hz.addColorStop(0, 'rgba(140,165,215,0)'); hz.addColorStop(1, R > 0.5 ? 'rgba(160,70,60,0.28)' : 'rgba(150,175,225,0.28)');
    ctx.fillStyle = hz; ctx.fillRect(0, rest + up * 0.8 - 80, viewW, 120);
    ctx.restore();
  }

  /** The waves running up the beach: a line of foam that comes in, spreads thin and draws back. */
  private surf(ctx: C, viewW: number, y: number, t: number, R: number) {
    const sand = ctx.createLinearGradient(0, y - 4, 0, y + 60);
    sand.addColorStop(0, blend('#3d4660', '#3a1a1a', R * 0.6)); sand.addColorStop(1, blend('#5b6478', '#4a2a28', R * 0.6));
    ctx.fillStyle = sand; ctx.fillRect(0, y, viewW, 80);
    for (let n = 0; n < 2; n++) {
      const ph = (t * 0.22 + n * 0.5) % 1, reach = Math.sin(ph * Math.PI) * 16, a = 0.55 * Math.sin(ph * Math.PI);
      ctx.fillStyle = `rgba(12,20,38,${0.5 * a})`;
      ctx.beginPath(); ctx.moveTo(0, y - 2);
      for (let x = 0; x <= viewW; x += 16) ctx.lineTo(x, y + reach + Math.sin(x * 0.04 + n * 2) * 2.5);
      ctx.lineTo(viewW, y - 2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = `rgba(225,235,255,${a})`; ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = 0; x <= viewW; x += 8) { const yy = y + reach + Math.sin(x * 0.04 + n * 2) * 2.5; x ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); }
      ctx.stroke();
    }
  }

  drawFloor(ctx: C, camX: number, v: { x: number; y: number; w: number; h: number }) {
    const { floorY: fy, cx, left, right } = this.def, W = right - left + 560;
    if (!this.ground) this.paintGround(this.res || 2);
    const shift = cx - camX;
    ctx.fillStyle = '#0d1018'; ctx.fillRect(v.x - 20, fy + FRONT * 0.45, v.w + 40, FRONT * 0.6); // (leaned over at the far ends, the sheet does not reach the corners)
    ctx.save();
    ctx.transform(1, 0, shift / -HORIZON, 1, cx, fy);
    ctx.drawImage(this.ground!, -W / 2, BACK - 20, W, FRONT - BACK + 30);
    ctx.restore();
    // the moon's light lying across the wet sand, toward us
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(camX + 30, fy + 14); ctx.scale(1, 0.22);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 150);
    g.addColorStop(0, this.red > 0.5 ? 'rgba(255,110,80,0.16)' : 'rgba(200,220,255,0.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(-150, -150, 300, 300);
    ctx.restore();
    ctx.fillStyle = '#0d1018'; ctx.fillRect(v.x - 20, fy + FRONT - 2, v.w + 40, 140);
    // boulders close the ends
    for (const [x, s] of [[left, -1], [right, 1]] as [number, number][]) {
      ctx.fillStyle = '#0b0f19';
      ctx.beginPath(); ctx.moveTo(x - s * 30, fy + 10);
      ctx.quadraticCurveTo(x - s * 26, fy - 70, x + s * 10, fy - 92); ctx.quadraticCurveTo(x + s * 70, fy - 110, x + s * 160, fy - 60);
      ctx.lineTo(x + s * 200, fy + 20); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(190,210,250,0.4)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x - s * 26, fy - 50); ctx.quadraticCurveTo(x - s * 20, fy - 80, x + s * 10, fy - 92); ctx.stroke();
    }
  }

  shadow(ctx: C, x: number, feetY: number, r: number) {
    const h = Math.max(0, this.def.floorY - feetY), k = clamp(1 - h / 220, 0.25, 1);
    ctx.save();
    ctx.globalAlpha *= 0.5 * k; ctx.fillStyle = '#05070c';
    ctx.beginPath(); ctx.ellipse(x, this.def.floorY + 1.5, r * (0.65 + 0.35 * k), 3.6 * (0.6 + 0.4 * k), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
