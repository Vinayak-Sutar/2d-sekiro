import { Vec, clamp, lerp, vadd, vmul, vrot, vsub } from '../core/math';
import type { Pose, Joints } from './skeleton';
import { capsule, circle, ellipse, offsets, smoothClosed, smoothOpen } from './shapes';
import { Air, ClothStrip } from './cloth';

/**
 * Sen: a lone shinobi under a straw hat.
 *
 * Three tones and one hot point, so he reads at a glance on any background:
 *   charcoal (coat, limbs, steel fittings), pale linen (scarf and cowl), dull straw (hat, rope),
 *   and the red of his eyes, which is the only saturated colour on him.
 * The silhouette does the rest: a wide frayed kasa, a thick cowl, a long split coat whose torn tails
 * trail behind, a second hilt over the shoulder, one armoured shoulder, and the blade held low.
 *
 * Layers, back to front:
 *   eye streak -> coat tail, scarf end -> second sword, far limbs -> near leg, torso, front coat panel
 *   -> belt, rope, mask -> hat, eyes -> blade -> sword arm + shoulder plate -> cowl
 */

export const SEN_PAL = {
  ink: '#17151a',        // coat
  inkLight: '#2a262c',   // sleeves: one step up, so the layers separate
  hakama: '#3d382f',     // trousers: a warmer step again, the faintest olive
  hakamaFar: '#2f2b26',
  far: '#252227',
  plate: '#39363e',
  seam: '#4a4348',       // seams, wraps, coat edges
  belt: '#3d3230',
  rim: '#e9d8b8',
  bounce: 'rgba(84,104,140,0.22)',
  linen: '#bfae8d',
  linenShade: '#75684f',
  linenHi: '#e4d6b6',
  straw: '#a88a55',
  strawHi: '#d3b981',
  strawShade: '#5e4a2c',
  shadow: '#0b090b',     // the face under the hat
  eye: '#ff2a1c',
  blade: '#e6e4e0',
  bladeBack: '#8d8c90',
  bladeEdge: '#ffffff',
  fitting: '#8a7550',    // tsuba and rims: aged bronze
};

/** Live-tweakable look settings (the Character Lab edits these). */
export const senConfig = {
  wind: 20,                // px/s, blowing from the front by default
  windFollowsFacing: true, // anime wind: cloth always streams behind Sen
  flutter: 1,
  rimWidth: 0.6,
  rim: true,
  bounce: true,
  cape: true,
  showBones: false,
};

// world-space light direction (from the upper left); the ink copy shifts away from it
const LX = 0.5, LY = 0.866;

export interface SenFrame {
  feetX: number; feetY: number;    // simulation position (not interpolated)
  facing: number; sx: number; sy: number;
  pose: Pose; j: Joints;
  vx: number; vy: number;
  onGround: boolean; clinging: boolean;
  time: number; dt: number;
  groundY: number | null;
  edge: number;                    // blade edge side (+1 / -1)
}

/** Maps a part's own colour to what this pass paints: the rim, a hit flash, or the colour itself. */
type Tone = (c: string) => string;

/** Draws a group of shapes twice into an offscreen layer to leave a lit crescent on the light side. */
class RimLayer {
  cv = document.createElement('canvas');
  c = this.cv.getContext('2d')!;

  draw(main: CanvasRenderingContext2D, bx: number, by: number, bw: number, bh: number,
    paint: (c: CanvasRenderingContext2D, tone: Tone) => void, flash: string | null, rim: string, rimW: number, bounce: string | null) {
    const ink: Tone = flash ? () => flash : (k) => k;
    if (!senConfig.rim) { paint(main, ink); return; }
    const m = main.getTransform();
    const s = Math.hypot(m.a, m.b);
    const X0 = Math.floor(m.a * bx + m.e), Y0 = Math.floor(m.d * by + m.f);
    const W = Math.ceil(bw * s) + 2, H = Math.ceil(bh * s) + 2;
    if (W <= 2 || H <= 2 || W > 4096 || H > 4096) { paint(main, ink); return; }
    if (this.cv.width < W || this.cv.height < H) {
      this.cv.width = Math.max(this.cv.width, W);
      this.cv.height = Math.max(this.cv.height, H);
    }
    const c = this.c;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, W, H);
    c.setTransform(m.a, m.b, m.c, m.d, m.e - X0, m.f - Y0);
    paint(c, () => rim);
    c.globalCompositeOperation = 'source-atop';
    c.save();
    c.translate(LX * rimW, LY * rimW);
    paint(c, ink);
    c.restore();
    if (bounce) {
      const g = c.createLinearGradient(0, by, 0, by + bh);
      g.addColorStop(0.5, 'rgba(0,0,0,0)');
      g.addColorStop(1, bounce);
      c.fillStyle = g;
      c.fillRect(bx, by, bw, bh);
    }
    c.globalCompositeOperation = 'source-over';
    main.save();
    main.setTransform(1, 0, 0, 1, 0, 0);
    main.drawImage(this.cv, 0, 0, W, H, X0, Y0, W, H);
    main.restore();
  }
}

const P = (o: Vec, f: Vec, fa: number, u: Vec, ua: number): Vec => ({ x: o.x + f.x * fa + u.x * ua, y: o.y + f.y * fa + u.y * ua });
const norm = (v: Vec): Vec => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
const mid = (a: Vec, b: Vec, k: number): Vec => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

function fillWith(c: CanvasRenderingContext2D, col: string, build: () => void) {
  c.fillStyle = col;
  c.beginPath();
  build();
  c.fill();
}
function polyFill(c: CanvasRenderingContext2D, pts: Vec[], col: string) {
  fillWith(c, col, () => { c.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) c.lineTo(p.x, p.y); c.closePath(); });
}
function line(c: CanvasRenderingContext2D, pts: Vec[], col: string, w: number) {
  c.strokeStyle = col; c.lineWidth = w;
  c.beginPath(); smoothOpen(c, pts); c.stroke();
}

// ───────────────────────────────────────────── body shapes (local space, facing right)

/** Baggy hakama gathered below the knee, wrapped shin, tabi foot. */
function leg(c: CanvasRenderingContext2D, tone: Tone, cloth: string, skin: string, hip: Vec, kn: Vec, an: Vec, toe: Vec) {
  const shin = norm(vsub(an, kn)), th = norm(vsub(kn, hip));
  const col = tone(skin);
  fillWith(c, col, () => capsule(c, kn, an, 1.9, 1.2));
  const fd = norm(vsub(toe, an));
  fillWith(c, col, () => capsule(c, vsub(an, vmul(fd, 1.2)), toe, 1.35, 0.8));
  // the trouser leg: full at the thigh, blousing over the binding under the knee
  const cl = tone(cloth);
  const cuff = vadd(kn, vmul(shin, 2.6));
  fillWith(c, cl, () => capsule(c, hip, kn, 3.3, 3.0));
  fillWith(c, cl, () => capsule(c, vsub(kn, vmul(th, 1)), cuff, 3.1, 2.1));
}

/** Thin bindings criss-crossing a limb from a to b. */
function wraps(c: CanvasRenderingContext2D, a: Vec, b: Vec, r0: number, r1: number, n: number, from: number) {
  const d = norm(vsub(b, a)), nx = { x: -d.y, y: d.x };
  c.strokeStyle = SEN_PAL.seam; c.lineWidth = 0.5; c.lineCap = 'butt';
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const k = from + (1 - from) * (i / n), r = r0 + (r1 - r0) * k;
    const p = mid(a, b, k), q = vadd(p, vmul(d, 1.3));
    const s = i % 2 ? 1 : -1;
    c.moveTo(p.x + nx.x * r * s, p.y + nx.y * r * s); c.lineTo(q.x - nx.x * r * s, q.y - nx.y * r * s);
  }
  c.stroke();
}

/** A coat panel: hangs from the waist over one leg, pushed along by the thigh, torn at the hem. */
function coatPanel(j: Joints, kn: Vec, side: number, lag: number): Vec[] {
  const { hip, fLow, uLow } = j;
  const thigh = norm(vsub(kn, hip));
  const hang = norm({ x: thigh.x * 0.62 - uLow.x * 0.38 + lag * 0.25, y: thigh.y * 0.62 - uLow.y * 0.38 + 0.12 });
  const a = side > 0 ? P(hip, fLow, 3.3, uLow, 1.6) : P(hip, fLow, 0.4, uLow, 1.4);
  const b = side > 0 ? P(hip, fLow, -2.2, uLow, 1.6) : P(hip, fLow, -3.6, uLow, 1.4);
  const L = side > 0 ? 11.5 : 13;
  const n = { x: -hang.y, y: hang.x }; // toward the back
  const at = (o: Vec, l: number, w: number) => vadd(vadd(o, vmul(hang, l)), vmul(n, w));
  return [a, at(a, L * 0.55, -0.9), at(a, L - 2.2, -1.2), at(a, L - 2.8, 0.6), at(a, L + 0.4, 1.7), at(b, L - 1.5, -1.1), at(b, L + 1.4, 0.6), at(b, L * 0.5, 0.8), b];
}

/** The second sword, slung across the back: end cap behind the hip, long wrapped hilt over the far shoulder. */
function backSword(j: Joints) {
  const base = P(j.hip, j.fLow, -1.6, j.uLow, 1.0);
  const dir = norm({ x: j.uUp.x * 0.8 - j.fUp.x * 0.6, y: j.uUp.y * 0.8 - j.fUp.y * 0.6 });
  const at = (k: number) => vadd(base, vmul(dir, k));
  return { dir, end: at(-8.5), mouth: at(11.5), guard: at(12.2), hilt: at(20) };
}

/** A wide sleeve torn off past the elbow, then the wrapped forearm. */
function sleeve(c: CanvasRenderingContext2D, sh: Vec, el: Vec, ha: Vec, tone: Tone, cloth: string, skin: string, s: number) {
  fillWith(c, tone(skin), () => capsule(c, el, ha, 1.55 * s, 1.15 * s));
  const d = norm(vsub(ha, el)), n = { x: -d.y, y: d.x };
  const col = tone(cloth);
  fillWith(c, col, () => capsule(c, sh, el, 2.5 * s, 2.35 * s));
  const at = (k: number, w: number) => vadd(vadd(el, vmul(d, k)), vmul(n, w * s));
  polyFill(c, [at(-1, 2.3), at(2.0, 2.9), at(1.5, 1.5), at(3.0, 0.4), at(1.7, -0.8), at(2.4, -2.7), at(-1, -2.3)], col);
}

function farLimbs(c: CanvasRenderingContext2D, j: Joints, tone: Tone, lag = 0) {
  const ink = tone(SEN_PAL.far);
  const s = backSword(j);
  fillWith(c, ink, () => capsule(c, s.end, s.mouth, 1.0, 1.2));
  fillWith(c, ink, () => capsule(c, s.guard, s.hilt, 0.95, 1.05));
  leg(c, tone, SEN_PAL.hakamaFar, SEN_PAL.ink, j.hip, j.knB, j.anB, j.toeB);
  polyFill(c, coatPanel(j, j.knB, -1, lag), tone(SEN_PAL.ink));
  sleeve(c, j.shB, j.elB, j.haB, tone, SEN_PAL.far, SEN_PAL.ink, 0.92);
  const hd = norm(vsub(j.haB, j.elB));
  fillWith(c, tone(SEN_PAL.ink), () => capsule(c, j.haB, vadd(j.haB, vmul(hd, 1.9)), 1.15, 0.7)); // open hand
}

/** Broad shoulders under the coat, belted at the waist. */
function torso(c: CanvasRenderingContext2D, j: Joints, col: string) {
  const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
  fillWith(c, col, () => smoothClosed(c, [
    P(hip, fLow, -3.9, uLow, -1.0),   // coat skirt, back
    P(hip, fLow, 0.3, uLow, -2.0),
    P(hip, fLow, 3.6, uLow, -0.5),    // coat skirt, front
    P(spine, fLow, 2.8, uLow, 0.2),   // belted waist
    P(chest, fUp, 4.3, uUp, -1.9),    // chest
    P(chest, fUp, 3.7, uUp, 1.1),
    P(neck, fUp, 1.4, uUp, 0.2),
    P(neck, fUp, -1.7, uUp, 0.4),
    P(chest, fUp, -4.2, uUp, 0.8),    // shoulder blade
    P(chest, fUp, -4.0, uUp, -2.2),
    P(spine, fLow, -3.0, uLow, 0.0),  // small of the back
  ], 1));
}

/** The head is little more than shadow: what shows is the cowl below it and the hat above. */
function head(c: CanvasRenderingContext2D, j: Joints, col: string) {
  c.save();
  c.translate(j.head.x, j.head.y);
  c.rotate(j.headRot);
  fillWith(c, col, () => circle(c, -0.3, -0.3, 3.2));
  fillWith(c, col, () => ellipse(c, 1.5, 0.9, 2.2, 2.5, 0.2));
  c.restore();
}

/** Kasa outline in hat space: origin at the middle of the brim, y up the cone. */
const BRIM_F = 10.2, BRIM_B = -10.6, PEAK = -6.1;
const STRAWS = [8.6, 7.4, 6.1, 4.4, 3.0, 1.2, -0.6, -2.4, -4.1, -5.6, -7.3, -8.9];
function kasaPath(c: CanvasRenderingContext2D) {
  c.moveTo(BRIM_B, 0.9);
  c.quadraticCurveTo(-5.2, -2.9, -0.7, PEAK);
  c.quadraticCurveTo(0, PEAK - 0.75, 0.7, PEAK);
  c.quadraticCurveTo(5.0, -2.9, BRIM_F, 0.7);
  // frayed brim: short uneven straws
  STRAWS.forEach((x, i) => {
    const y = 1.15 + 0.35 * Math.cos(x * 0.16);
    c.lineTo(x + 0.5, y);
    c.lineTo(x, y + (i % 3 === 0 ? 1.0 : i % 3 === 1 ? 0.35 : 0.7));
  });
  c.closePath();
}
/** Put the context in hat space. `tip` is the hat's own lag behind the head. */
function toHat(c: CanvasRenderingContext2D, j: Joints, tip: number) {
  c.translate(j.head.x, j.head.y);
  c.rotate(j.headRot + 0.05 + tip);
  c.translate(0.5, -2.1);
}
function hat(c: CanvasRenderingContext2D, j: Joints, col: string, tip: number) {
  c.save();
  toHat(c, j, tip);
  fillWith(c, col, () => kasaPath(c));
  c.restore();
}

/** A curved armour plate over the upper arm, slid `k` px down it. */
function plate(j: Joints, k: number, w: number): Vec[] {
  const d = norm(vsub(j.elF, j.shF)), n = { x: -d.y, y: d.x };
  const s = vadd(j.shF, vmul(d, k - 1.3));
  const at = (l: number, o: number) => vadd(vadd(s, vmul(d, l)), vmul(n, o));
  return [at(0, -w * 0.55), at(-0.5, 0), at(0, w * 0.55), at(2.3, w), at(4.4, w * 0.8), at(5.0, 0), at(4.4, -w * 0.8), at(2.3, -w)];
}

function swordArm(c: CanvasRenderingContext2D, j: Joints, tone: Tone) {
  const ink = tone(SEN_PAL.ink);
  fillWith(c, ink, () => capsule(c, j.pommel, j.swordBase, 0.95, 1.0)); // grip
  fillWith(c, ink, () => circle(c, j.pommel.x, j.pommel.y, 1.15));
  sleeve(c, j.shF, j.elF, j.haF, tone, SEN_PAL.inkLight, SEN_PAL.ink, 1);
  fillWith(c, ink, () => circle(c, j.haF.x, j.haF.y, 1.6));
  // layered plates down the upper arm, then the round shoulder plate over them
  for (const k of [2, 1]) fillWith(c, tone(k === 2 ? SEN_PAL.ink : SEN_PAL.inkLight), () => smoothClosed(c, plate(j, k * 1.6, 2.75 - k * 0.15), 0.7));
  fillWith(c, tone(SEN_PAL.plate), () => smoothClosed(c, plate(j, 0, 2.95), 0.8));
}

function blade(c: CanvasRenderingContext2D, j: Joints, edgeSide: number) {
  const d = norm(vsub(j.swordTip, j.swordBase));
  const n = { x: -d.y * edgeSide, y: d.x * edgeSide };
  const L = Math.hypot(j.swordTip.x - j.swordBase.x, j.swordTip.y - j.swordBase.y);
  const back: Vec[] = [], edge: Vec[] = [];
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const p = vadd(j.swordBase, vmul(d, L * s));
    const bk = Math.sin(Math.PI * s) * 0.55 - s * s * s * 1.15;
    const sp = vadd(p, vmul(n, bk));
    back.push(sp);
    // a slim katana: even width, then a short clean point
    const belly = s < 0.84 ? 1.9 + 0.5 * s : 2.35 * Math.sqrt(Math.max(0, (1 - s) / 0.16));
    edge.push(vadd(sp, vmul(n, belly)));
  }
  c.fillStyle = SEN_PAL.blade;
  c.beginPath();
  smoothOpen(c, back, true);
  smoothOpen(c, edge.slice().reverse(), false);
  c.closePath();
  c.fill();
  // darker back (the blade's flat catching less light), bright honed edge
  c.fillStyle = SEN_PAL.bladeBack;
  c.beginPath();
  smoothOpen(c, back, true);
  smoothOpen(c, back.map((p, i) => vadd(p, vmul(n, 0.95 * (1 - i / N) + 0.2))).reverse(), false);
  c.closePath();
  c.fill();
  c.strokeStyle = SEN_PAL.bladeEdge;
  c.lineWidth = 0.5;
  c.lineCap = 'round';
  c.beginPath();
  smoothOpen(c, edge.slice(1, N));
  c.stroke();
}

// ───────────────────────────────────────────── the character

interface StripCols { face: string; lining: string; fold: string; hi: string }

export class Sen {
  /** the scarf's loose end */
  cape: ClothStrip;
  /** the coat's two torn tails */
  tails: ClothStrip[];
  private far = new RimLayer();
  private body = new RimLayer();
  private hatL = new RimLayer();
  private front = new RimLayer();
  /** the hat's lag behind the head, and the coat panels' behind the legs */
  private tip = 0;
  private tipV = 0;
  private lag = 0;
  private prevHeadX = 0;
  private prevHeadY = 0;
  private blinkT = 0;
  private nextBlink = 2;
  /** recent eye positions: a streak of red when he moves fast */
  private streak: { x: number; y: number; a: number }[] = [];
  /** the near eye, in head space */
  private static EYE: Vec = { x: 2.5, y: -0.35 };

  constructor(feetX: number, feetY: number) {
    this.cape = new ClothStrip(10, 2.7, [2.2, 2.5, 2.8, 3.0, 3.1, 3.1, 3.0, 2.8, 2.6, 2.3], feetX, feetY - 34, 250, 2.7, 62);
    this.tails = [
      new ClothStrip(8, 2.5, [4.2, 4.8, 5.3, 5.6, 5.7, 5.5, 5.0, 4.2], feetX, feetY - 20, 520, 2.2, 46),
      new ClothStrip(7, 2.4, [3.6, 4.0, 4.4, 4.6, 4.5, 4.1, 3.4], feetX, feetY - 20, 560, 2.0, 40),
    ];
  }

  reset(feetX: number, feetY: number) {
    this.cape.reset(feetX, feetY - 34);
    for (const t of this.tails) t.reset(feetX, feetY - 20);
    this.streak = [];
  }

  /** Keep the scarf behind the back plane, so it drapes over the shoulders and seat instead of tucking under. */
  private drapeOverBack(f: SenFrame, strip: ClothStrip) {
    if (f.pose.rot !== 0) return;
    const j = f.j;
    const hump = vadd(j.chest, vmul(j.fUp, -4.2)), seat = vadd(j.hip, vmul(j.fLow, -3.4));
    const back = (ly: number) => {
      const k = clamp((ly - hump.y) / ((seat.y - hump.y) || 1), 0, 1);
      return ly < hump.y ? hump.x : ly > seat.y + 6 ? Infinity : lerp(hump.x, seat.x, k);
    };
    for (const edge of [strip.top, strip.bot]) {
      for (let i = 2; i < edge.length; i++) {
        const p = edge[i];
        const lx = (p.x - f.feetX) * f.facing / f.sx, ly = (p.y - f.feetY) / f.sy;
        const lim = back(ly) - 0.6;
        if (lx > lim) {
          // soft push: half the penetration per frame, no velocity kick
          const nx = p.x + (f.feetX + lim * f.facing * f.sx - p.x) * 0.5;
          p.px += nx - p.x;
          p.x = nx;
        }
      }
    }
  }

  private toWorld(f: SenFrame, v: Vec): Vec {
    return { x: f.feetX + v.x * f.facing * f.sx, y: f.feetY + v.y * f.sy };
  }

  update(f: SenFrame) {
    const { j, time, dt } = f;
    const air: Air = {
      windX: -senConfig.wind * (senConfig.windFollowsFacing ? f.facing : 1) * (0.75 + 0.25 * Math.sin(time * 0.7)),
      windY: -4,
      time,
      flutter: senConfig.flutter,
      groundY: f.groundY,
    };
    this.cape.update(this.toWorld(f, j.capeTop), this.toWorld(f, j.capeLow), air, dt);
    this.drapeOverBack(f, this.cape);
    // coat tails hang from the back of the belt; the second one starts nearer the side
    this.tails[0].update(this.toWorld(f, P(j.hip, j.fLow, -0.4, j.uLow, 1.2)), this.toWorld(f, P(j.hip, j.fLow, -4.2, j.uLow, 1.6)), air, dt);
    this.tails[1].update(this.toWorld(f, P(j.hip, j.fLow, 1.2, j.uLow, 0.8)), this.toWorld(f, P(j.hip, j.fLow, -2.4, j.uLow, 1.0)), air, dt);

    // hat lag: a damped spring driven by the head's world velocity
    const hw = this.toWorld(f, j.head);
    const hvx = (hw.x - this.prevHeadX) / dt, hvy = (hw.y - this.prevHeadY) / dt;
    this.prevHeadX = hw.x; this.prevHeadY = hw.y;
    const target = clamp(-(hvx * f.facing) * 0.00035 + clamp(hvy, -500, 500) * 0.00025, -0.2, 0.16);
    this.tipV += (target - this.tip) * 0.2;
    this.tipV *= 0.76;
    this.tip += this.tipV;
    this.lag += (clamp(-(f.vx * f.facing) / 220, -1, 1) - this.lag) * 0.18;

    // eye streak
    const eye = this.toWorld(f, vadd(j.head, vrot(Sen.EYE, j.headRot)));
    const last = this.streak[0];
    const moved = last ? Math.abs(eye.x - last.x) : 0;
    if (moved > 60) this.streak = []; // teleported
    this.streak.unshift({ x: eye.x, y: eye.y, a: clamp((moved - 3.6) / 3, 0, 1) });
    if (this.streak.length > 9) this.streak.pop();

    // blinking
    this.blinkT += dt;
    if (this.blinkT > this.nextBlink + 0.13) { this.blinkT = 0; this.nextBlink = 2.2 + Math.random() * 3.5; }
  }

  /** Draw at the interpolated position (ix, iy = render offset from the sim position). */
  draw(ctx: CanvasRenderingContext2D, f: SenFrame, ix: number, iy: number, flash: string | null = null) {
    const { j, pose } = f;
    const fx = f.feetX + ix, fy = f.feetY + iy;
    const local = (c: CanvasRenderingContext2D, fn: () => void) => {
      c.save();
      c.translate(fx, fy);
      c.scale(f.facing * f.sx, f.sy);
      fn();
      c.restore();
    };
    const bx = fx - 70, by = fy - 76, bw = 140, bh = 90;
    const rimW = senConfig.rimWidth;
    const bounce = senConfig.bounce && !flash ? SEN_PAL.bounce : null;

    if (!flash) this.drawStreak(ctx, ix, iy);
    // ── cloth behind the body
    if (senConfig.cape) {
      const pick = (face: string, lining: string, fold: string, hi: string): StripCols => (flash ? { face: flash, lining: flash, fold: flash, hi: flash } : { face, lining, fold, hi });
      this.drawStrip(ctx, this.tails[0], ix, iy, f, 3, 3.4, pick(SEN_PAL.ink, SEN_PAL.inkLight, 'rgba(0,0,0,0.35)', SEN_PAL.seam));
      this.drawStrip(ctx, this.cape, ix, iy, f, 2, 2.2, pick(SEN_PAL.linen, SEN_PAL.linenShade, 'rgba(90,76,56,0.5)', SEN_PAL.linenHi));
    }

    // ── far side
    this.far.draw(ctx, bx, by, bw, bh, (c, tone) => local(c, () => farLimbs(c, j, tone, this.lag)), flash, SEN_PAL.rim, rimW * 0.7, null);
    if (!flash) local(ctx, () => this.drawBackHilt(ctx, j));

    // ── body: near leg, the second tail, torso, the front panel
    this.body.draw(ctx, bx, by, bw, bh, (c, tone) => {
      local(c, () => leg(c, tone, SEN_PAL.hakama, SEN_PAL.ink, j.hip, j.knF, j.anF, j.toeF));
      if (senConfig.cape) this.stripPath(c, this.tails[1], ix, iy, f, 3, 3, tone(SEN_PAL.ink));
      local(c, () => {
        torso(c, j, tone(SEN_PAL.ink));
        polyFill(c, coatPanel(j, j.knF, 1, this.lag), tone(SEN_PAL.ink));
        head(c, j, tone(SEN_PAL.shadow));
      });
    }, flash, SEN_PAL.rim, rimW, bounce);
    if (!flash) local(ctx, () => { this.drawDetails(ctx, j); this.drawCowl(ctx, j); this.drawMask(ctx, j); });

    // ── hat and eyes
    this.hatL.draw(ctx, bx, by, bw, bh, (c, tone) => local(c, () => hat(c, j, tone(SEN_PAL.straw), this.tip)), flash, SEN_PAL.strawHi, rimW * 0.9, null);
    if (!flash) local(ctx, () => { this.drawStraw(ctx, j); this.drawEyes(ctx, j, pose); });

    // ── blade and sword arm
    local(ctx, () => blade(ctx, j, f.edge));
    this.front.draw(ctx, bx, by, bw, bh, (c, tone) => local(c, () => swordArm(c, j, tone)), flash, SEN_PAL.rim, rimW, null);
    if (!flash) {
      local(ctx, () => {
        const d = norm(vsub(j.swordTip, j.swordBase));
        fillWith(ctx, SEN_PAL.fitting, () => ellipse(ctx, j.swordBase.x, j.swordBase.y, 0.8, 2.4, Math.atan2(d.y, d.x)));
        wraps(ctx, j.elF, j.haF, 1.5, 1.1, 4, 0.42);
        // the shoulder plate's bronze rim
        const g = plate(j, 0, 2.95);
        ctx.lineCap = 'round';
        line(ctx, [g[3], g[4], g[5], g[6], g[7]], SEN_PAL.fitting, 0.6);
        this.drawCowl(ctx, j); // the cowl lies over the shoulder plate
      });
    }
    if (senConfig.showBones) local(ctx, () => this.drawBones(ctx, j));
  }

  // ───────────────────────── cloth

  /** Outline of a cloth strip with a torn free end, filled with one colour. */
  private stripPath(c: CanvasRenderingContext2D, s: ClothStrip, ix: number, iy: number, f: SenFrame, teeth: number, len: number, col: string) {
    const A = s.top.map((p) => ({ x: p.x + ix, y: p.y + iy })), B = s.bot.map((p) => ({ x: p.x + ix, y: p.y + iy }));
    const n = A.length, e0 = A[n - 1], e1 = B[n - 1];
    const dir = norm({ x: e0.x - A[n - 2].x + e1.x - B[n - 2].x, y: e0.y - A[n - 2].y + e1.y - B[n - 2].y });
    c.fillStyle = col;
    c.beginPath();
    smoothOpen(c, A, true);
    for (let k = 0; k < teeth; k++) {
      const a = (k + 0.45) / teeth, b = (k + 1) / teeth;
      const l = len * (0.75 + 0.35 * Math.sin(k * 2.4 + 1)) + Math.sin(f.time * 9 + k * 2.1) * 0.5;
      c.lineTo(lerp(e0.x, e1.x, a) + dir.x * l, lerp(e0.y, e1.y, a) + dir.y * l);
      if (k < teeth - 1) c.lineTo(lerp(e0.x, e1.x, b) - dir.x * 1.2, lerp(e0.y, e1.y, b) - dir.y * 1.2);
    }
    smoothOpen(c, B.slice().reverse(), false);
    c.closePath();
    c.fill();
    return { A, B };
  }

  private drawStrip(ctx: CanvasRenderingContext2D, s: ClothStrip, ix: number, iy: number, f: SenFrame, teeth: number, len: number, col: StripCols) {
    this.stripPath(ctx, s, ix + 0.35, iy + 0.5, f, teeth, len, col.lining);
    const { A, B } = this.stripPath(ctx, s, ix, iy, f, teeth, len, col.face);
    const n = A.length;
    // segments twisted over from how the root lies show the lining
    const cross = (i: number) => (A[i + 1].x - A[i].x) * (B[i].y - A[i].y) - (A[i + 1].y - A[i].y) * (B[i].x - A[i].x);
    const rest = Math.sign(cross(0)) || 1;
    for (let i = 1; i < n - 1; i++) {
      const cr = cross(i);
      if (Math.sign(cr) !== rest && Math.abs(cr) > 1.5) polyFill(ctx, [A[i], A[i + 1], B[i + 1], B[i]], col.lining);
    }
    // a fold down the middle, light along the outer edge
    ctx.lineCap = 'round';
    line(ctx, A.map((p, i) => mid(p, B[i], 0.6)).slice(1), col.fold, 0.9);
    ctx.globalAlpha *= 0.8;
    line(ctx, A.slice(0, n - 1), col.hi, 0.45);
    ctx.globalAlpha /= 0.8;
  }

  // ───────────────────────── surface detail (only what still reads at game size)

  /** The second sword's hilt: guard, end cap and the diamond wrap. */
  private drawBackHilt(ctx: CanvasRenderingContext2D, j: Joints) {
    const s = backSword(j), ang = Math.atan2(s.dir.y, s.dir.x), n = { x: -s.dir.y, y: s.dir.x };
    fillWith(ctx, SEN_PAL.fitting, () => { ellipse(ctx, s.guard.x, s.guard.y, 0.7, 2.2, ang); ellipse(ctx, s.hilt.x, s.hilt.y, 0.7, 1.2, ang); });
    ctx.strokeStyle = SEN_PAL.seam; ctx.lineWidth = 0.45;
    ctx.beginPath();
    for (let i = 1; i < 5; i++) {
      const p = vadd(s.guard, vmul(s.dir, i * 1.5)), q = vadd(p, vmul(s.dir, 1.2)), w = i % 2 ? 0.9 : -0.9;
      ctx.moveTo(p.x + n.x * w, p.y + n.y * w); ctx.lineTo(q.x - n.x * w, q.y - n.y * w);
    }
    ctx.stroke();
  }

  /** Coat edge, belt, shin wraps, and the coiled hook rope at the hip. */
  private drawDetails(ctx: CanvasRenderingContext2D, j: Joints) {
    const { hip, spine, chest, fLow, uLow, fUp, uUp } = j;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // the coat's open front edge, running on down the panel, and one long fold
    const pn = coatPanel(j, j.knF, 1, this.lag);
    line(ctx, [P(chest, fUp, 2.6, uUp, -0.8), P(spine, fLow, 1.2, uLow, 1.0), P(hip, fLow, 1.0, uLow, 2.6)], SEN_PAL.seam, 0.55);
    line(ctx, [pn[0], pn[1], pn[2]], SEN_PAL.seam, 0.55);
    ctx.globalAlpha *= 0.6;
    line(ctx, [mid(pn[0], pn[8], 0.55), pn[5]], SEN_PAL.seam, 0.55);
    ctx.globalAlpha /= 0.6;
    wraps(ctx, j.knF, j.anF, 1.9, 1.2, 4, 0.42);
    // belt: two turns of dark cloth
    const band = [P(hip, fLow, -3.7, uLow, 1.4), P(hip, fLow, 3.4, uLow, 1.5), P(hip, fLow, 3.3, uLow, 3.3), P(hip, fLow, -3.5, uLow, 3.4)];
    fillWith(ctx, SEN_PAL.belt, () => smoothClosed(ctx, band, 0.4));
    line(ctx, [mid(band[0], band[3], 0.5), mid(band[1], band[2], 0.5)], SEN_PAL.seam, 0.4);
    // the hook rope, coiled on the near hip: straw loops and a steel claw
    const o = P(hip, fLow, -0.9, uLow, -0.9), a = Math.atan2(fLow.y, fLow.x) + this.lag * 0.12;
    for (const [col, w] of [[SEN_PAL.strawShade, 1.5], [SEN_PAL.straw, 0.8]] as const) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ellipse(ctx, o.x, o.y, 1.35, 2.7, a); ctx.stroke();
    }
    ctx.strokeStyle = SEN_PAL.bladeBack; ctx.lineWidth = 0.55;
    const h = P(o, fLow, 2.0, uLow, -1.4);
    ctx.beginPath();
    ctx.moveTo(h.x, h.y - 2.2); ctx.lineTo(h.x, h.y + 0.6);
    ctx.moveTo(h.x - 1.2, h.y - 0.4); ctx.quadraticCurveTo(h.x - 1, h.y + 1, h.x, h.y + 0.7);
    ctx.quadraticCurveTo(h.x + 1, h.y + 1, h.x + 1.2, h.y - 0.4);
    ctx.stroke();
  }

  /** Pale linen wound thickly round the neck and shoulders. */
  private drawCowl(ctx: CanvasRenderingContext2D, j: Joints) {
    const { neck, chest, fUp, uUp } = j;
    const drape = [
      P(neck, fUp, 2.6, uUp, 1.2),
      P(chest, fUp, 4.7, uUp, 0.4),
      P(chest, fUp, 3.6, uUp, -2.5),    // the point of the drape on the chest
      P(chest, fUp, 0.4, uUp, -1.0),
      P(chest, fUp, -3.7, uUp, 0.1),
      P(neck, fUp, -3.8, uUp, 0.3),
      P(neck, fUp, -2.6, uUp, 2.0),
      P(neck, fUp, 0.2, uUp, 2.6),
    ];
    // a dark under-edge lifts it off the coat
    ctx.save();
    ctx.translate(0.1, 0.7);
    fillWith(ctx, SEN_PAL.linenShade, () => smoothClosed(ctx, drape, 0.9));
    ctx.restore();
    fillWith(ctx, SEN_PAL.linen, () => smoothClosed(ctx, drape, 0.9));
    ctx.lineCap = 'round';
    line(ctx, [P(neck, fUp, 2.9, uUp, 0.2), P(chest, fUp, 1.6, uUp, 0.1), P(neck, fUp, -3.2, uUp, 0.0)], SEN_PAL.linenShade, 0.55);
    line(ctx, [P(chest, fUp, 4.0, uUp, -0.2), P(chest, fUp, 1.8, uUp, -1.0), P(chest, fUp, -1.8, uUp, -0.2)], SEN_PAL.linenShade, 0.55);
  }

  /** The linen over nose and mouth, up to just under the eyes. */
  private drawMask(ctx: CanvasRenderingContext2D, j: Joints) {
    ctx.save();
    ctx.translate(j.head.x, j.head.y);
    ctx.rotate(j.headRot);
    const mask = () => {
      ctx.beginPath();
      ctx.moveTo(-2.6, 0.6);
      ctx.quadraticCurveTo(0.8, 1.0, 3.75, 0.55);
      ctx.quadraticCurveTo(4.15, 1.9, 3.3, 3.2);
      ctx.quadraticCurveTo(1.0, 4.4, -2.6, 3.6);
      ctx.quadraticCurveTo(-3.5, 2.0, -2.6, 0.6);
    };
    ctx.fillStyle = SEN_PAL.linen; mask(); ctx.fill();
    ctx.save();
    mask(); ctx.clip();
    ctx.fillStyle = 'rgba(60,48,34,0.42)'; // the hat's shadow falls across it
    ctx.beginPath(); ctx.ellipse(0, 0.2, 5.5, 1.5, 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-4, -1, 2.4, 6);
    ctx.restore();
    line(ctx, [{ x: -1.6, y: 2.5 }, { x: 1.2, y: 2.6 }, { x: 3.7, y: 1.9 }], SEN_PAL.linenShade, 0.4);
    ctx.restore();
  }

  /** The kasa's weave: straws fanning from the peak, two binding rings, a dark underside and cap. */
  private drawStraw(ctx: CanvasRenderingContext2D, j: Joints) {
    ctx.save();
    toHat(ctx, j, this.tip);
    ctx.save();
    ctx.beginPath(); kasaPath(ctx); ctx.clip();
    const g = ctx.createLinearGradient(-7, -3, 9, 3); // light from the back of the hat to its shaded front
    g.addColorStop(0, 'rgba(255,236,190,0.16)'); g.addColorStop(0.45, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(30,20,10,0.5)');
    ctx.fillStyle = g; ctx.fillRect(-12, -8, 24, 12);
    ctx.lineWidth = 0.32; ctx.lineCap = 'round';
    const a0 = ctx.globalAlpha;
    ctx.globalAlpha = a0 * 0.6;
    for (let i = 0; i < 13; i++) {
      const x = -9.6 + i * 1.6;
      ctx.strokeStyle = i % 3 === 1 ? SEN_PAL.strawHi : SEN_PAL.strawShade;
      ctx.beginPath(); ctx.moveTo(x * 0.06, PEAK + 0.4); ctx.quadraticCurveTo(x * 0.5, -2.8, x, 1.6); ctx.stroke();
    }
    ctx.strokeStyle = SEN_PAL.strawShade; ctx.lineWidth = 0.4;
    for (const [w, y] of [[3.3, -3.9], [6.6, -1.5]]) { ctx.beginPath(); ctx.moveTo(-w, y); ctx.quadraticCurveTo(0, y + 1.3, w, y); ctx.stroke(); }
    ctx.restore();
    // the dark inside of the brim, seen from just below, and the cap at the peak
    fillWith(ctx, SEN_PAL.shadow, () => ellipse(ctx, 0.2, 1.25, 6.6, 0.75));
    fillWith(ctx, SEN_PAL.strawShade, () => ellipse(ctx, 0, PEAK - 0.2, 0.95, 0.7));
    ctx.restore();
  }

  /** Two narrow red slits in the dark: the near one long, the far one a glimpse. */
  private drawEyes(ctx: CanvasRenderingContext2D, j: Joints, pose: Pose) {
    const blinking = this.blinkT > this.nextBlink;
    let open = pose.eye === 2 ? 0.05 : pose.eye === 1 ? 1 : pose.eye === 3 ? 0.45 : 0.8;
    if (blinking && pose.eye !== 1) open = Math.min(open, 0.08);
    const { x, y } = Sen.EYE;
    ctx.save();
    ctx.translate(j.head.x, j.head.y);
    ctx.rotate(j.headRot);
    // the band of shadow the eyes sit in
    fillWith(ctx, SEN_PAL.shadow, () => ellipse(ctx, 1.1, y - 0.1, 3.0, 1.15));
    ctx.globalCompositeOperation = 'lighter';
    const r = pose.eye === 1 ? 3.6 : 2.8;
    const g = ctx.createRadialGradient(x, y, 0.1, x, y, r);
    g.addColorStop(0, `rgba(255,50,24,${0.5 * open})`);
    g.addColorStop(1, 'rgba(255,30,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalCompositeOperation = 'source-over';
    const slit = (cx: number, w: number, h: number) => fillWith(ctx, SEN_PAL.eye, () => {
      ctx.moveTo(cx - w, y + 0.28);
      ctx.quadraticCurveTo(cx, y - h * 0.9, cx + w, y - 0.5);
      ctx.quadraticCurveTo(cx + w * 0.3, y + h * 0.75, cx - w, y + 0.28);
    });
    slit(x, 1.35, 0.95 * open);
    slit(x - 2.75, 0.8, 0.75 * open);
    if (open > 0.4) fillWith(ctx, '#ffd9c8', () => circle(ctx, x + 0.35, y - 0.12, 0.26));
    ctx.restore();
  }

  /** The eyes leave a thin red line in the air when he moves fast. */
  private drawStreak(ctx: CanvasRenderingContext2D, ix: number, iy: number) {
    const s = this.streak;
    if (s.length < 3) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 1; i < s.length; i++) {
      const k = 1 - i / s.length, a = s[i].a * k;
      if (a <= 0.02) continue;
      ctx.strokeStyle = `rgba(255,44,24,${0.8 * a})`;
      ctx.lineWidth = 1.5 * k + 0.2;
      ctx.beginPath(); ctx.moveTo(s[i - 1].x + ix, s[i - 1].y + iy); ctx.lineTo(s[i].x + ix, s[i].y + iy); ctx.stroke();
    }
    ctx.restore();
  }

  private drawBones(ctx: CanvasRenderingContext2D, j: Joints) {
    ctx.strokeStyle = 'rgba(80,220,255,0.9)';
    ctx.lineWidth = 0.35;
    const seg = (a: Vec, b: Vec) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
    seg(j.hip, j.spine); seg(j.spine, j.chest); seg(j.chest, j.neck); seg(j.neck, j.head);
    seg(j.shF, j.elF); seg(j.elF, j.haF); seg(j.shB, j.elB); seg(j.elB, j.haB);
    seg(j.hip, j.knF); seg(j.knF, j.anF); seg(j.anF, j.toeF); seg(j.hip, j.knB); seg(j.knB, j.anB); seg(j.anB, j.toeB);
    ctx.fillStyle = 'rgba(255,240,120,0.95)';
    for (const p of [j.hip, j.spine, j.chest, j.neck, j.head, j.shF, j.elF, j.haF, j.shB, j.elB, j.haB, j.knF, j.anF, j.knB, j.anB]) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 0.6, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/** Flat single-colour silhouette (afterimages). */
export function drawSenSolid(ctx: CanvasRenderingContext2D, j: Joints, x: number, y: number, facing: number, color: string, edge = 1) {
  const tone: Tone = () => color;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  farLimbs(ctx, j, tone);
  leg(ctx, tone, color, color, j.hip, j.knF, j.anF, j.toeF);
  torso(ctx, j, color);
  polyFill(ctx, coatPanel(j, j.knF, 1, 0), color);
  head(ctx, j, color);
  hat(ctx, j, color, 0);
  swordArm(ctx, j, tone);
  ctx.globalAlpha *= 0.7;
  blade(ctx, j, edge);
  ctx.restore();
}

export { offsets };
