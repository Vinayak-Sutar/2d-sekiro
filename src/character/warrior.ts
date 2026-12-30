import { drawTalwar, drawVeer } from '../art/veer';
import { WFace, drawWanderer, onBone, wandererReady } from '../art/wanderer';
import { drawSign } from './mudra';
import { Vec, clamp, lerp, vadd, vmul, vrot, vsub } from '../core/math';
import { DIM } from './skeleton';
import type { Pose, Joints } from './skeleton';
import { capsule, circle, ellipse, offsets, smoothClosed, smoothOpen, tuft } from './shapes';
import { Air, Ribbon } from './cloth';
import { begin, fillSolid, form, markPts } from '../render/solid';

/**
 * The two young warriors: Veer and Ira.
 *
 * One skeleton and one set of animations (kalaripayattu: low wide stances, leaps, whole-body cuts), one travelling
 * outfit in two dyes: a loose long-sleeved tunic with a dark worked border and a frayed hem, a black cloth wound
 * round the waist, gathered trousers, strapped boots.
 *   Veer: ochre. Ira: madder red, with her long braid.
 * On the head, for either of them (`outfit.head`): a wound turban, the turban with a thief's mask, or a hood.
 * The one unnatural colour is the light of their chakra (a mark on the brow), which wakes when they fight.
 *
 * Layers, back to front:
 *   loose cloth -> far limbs -> near leg, tunic, head -> border, sash, face -> hair, headwear -> blade -> sword arm
 */
export type Look = 'veer' | 'ira';

/** What is worn on the head. One choice, shared by both heroes and by everything that draws them. */
/**
 * 'cartoon' is the prototype cutout Veer (src/art/veer.ts), 'wanderer' Veer in painted cutout parts (src/art/wanderer.ts).
 * Both are Veer's alone: on anyone else (or while the Wanderer's pictures load) they are worn as the turban or the hood.
 */
export type HeadWear = 'turban' | 'mask' | 'hood' | 'cartoon' | 'wanderer';
/** the drawn headwear that stands for one of the cutout looks */
const worn = (): 'turban' | 'mask' | 'hood' => (outfit.head === 'cartoon' ? 'turban' : outfit.head === 'wanderer' ? 'hood' : outfit.head);
export const outfit: { head: HeadWear } = { head: 'turban' };

interface Palette {
  skin: string; skinFar: string; skinShade: string;
  hair: string; hairHi: string;
  tunic: string; tunicFar: string; tunicShade: string; tunicHi: string;
  border: string; stitch: string;                          // the worked band down the front
  trouser: string; trouserFar: string; trouserShade: string;
  sash: string; sashShade: string; sashHi: string;
  turban: string; turbanShade: string; turbanHi: string;
  wrap: string; wrapShade: string; wrapHi: string;         // mask and hood
  boot: string; bootFar: string; strap: string;
  build: number;   // limb thickness
}
export const LOOKS: Record<Look, Palette> = {
  veer: {
    skin: '#9c6542', skinFar: '#6f4530', skinShade: '#74472f',
    hair: '#17110f', hairHi: '#4a3730',
    tunic: '#c69a55', tunicFar: '#8a6838', tunicShade: '#8f6a35', tunicHi: '#e2bd7c',
    border: '#40322a', stitch: '#a98850',
    trouser: '#40342e', trouserFar: '#2a221f', trouserShade: '#241c1a',
    sash: '#1f1b20', sashShade: '#0e0c10', sashHi: '#4d4650',
    turban: '#d2b988', turbanShade: '#957a4e', turbanHi: '#eddcb4',
    wrap: '#463529', wrapShade: '#271b16', wrapHi: '#7a604a',
    boot: '#6a4a33', bootFar: '#432f22', strap: '#2f2019', build: 1,
  },
  ira: {
    skin: '#a87149', skinFar: '#7a4d34', skinShade: '#815239',
    hair: '#160f10', hairHi: '#4d3436',
    tunic: '#a8513a', tunicFar: '#6f3427', tunicShade: '#743224', tunicHi: '#cf7a58',
    border: '#3a2320', stitch: '#c79a4e',
    trouser: '#352f33', trouserFar: '#231f23', trouserShade: '#1d191d',
    sash: '#1f1b20', sashShade: '#0e0c10', sashHi: '#4d4650',
    turban: '#dcc9a2', turbanShade: '#a08a62', turbanHi: '#f3e6c6',
    wrap: '#23494c', wrapShade: '#112b2e', wrapHi: '#4d7f80',
    boot: '#5f4332', bootFar: '#3c2a20', strap: '#2a1c17', build: 0.86,
  },
};
export const GOLD_TRIM = '#cfa04c', GOLD_DARK = '#7d5a22', CHAKRA = '#5fe3e0';
const RIM = '#f0dcb4';

/** The sword. Unchanged from the first hero: one shape in every move. */
export const STEEL = {
  ink: '#17151a', linenShade: '#75684f', fitting: '#8a7550',
  blade: '#e6e4e0', bladeBack: '#8d8c90', bladeEdge: '#ffffff',
};

/** Live-tweakable look settings (the Character Lab edits these). */
export const lookConfig = {
  wind: 20,                // px/s, blowing from the front by default
  windFollowsFacing: true, // anime wind: cloth always streams behind
  flutter: 1,
  rimWidth: 0.48,
  rim: true,
  bounce: true,
  cape: true,
  showBones: false,
};

// world-space light direction (from the upper left); the body copy shifts away from it
const LX = 0.5, LY = 0.866;

export interface BodyFrame {
  feetX: number; feetY: number;    // simulation position (not interpolated)
  facing: number; sx: number; sy: number;
  pose: Pose; j: Joints;
  vx: number; vy: number;
  onGround: boolean; clinging: boolean;
  /** he is swimming: cloth has no weight, and trails in the water behind him */
  under?: boolean;
  /** the head is turned to look behind him */
  lookBack?: boolean;
  time: number; dt: number;
  groundY: number | null;
  /** 0..1: how brightly the chakra mark burns */
  chakra?: number;
}

/** Maps a part's own colour to what this pass paints: the rim, a hit flash, or the colour itself. */
export type Tone = (c: string) => string;

/** Draws a group of shapes twice into an offscreen layer to leave a lit crescent on the light side. */
export class RimLayer {
  cv = document.createElement('canvas');
  c = this.cv.getContext('2d')!;
  /** `solid`: how round everything in it is drawn (0 = flat, as the hero is: his shading is in his picture) */
  constructor(private solid = 0) {}

  draw(main: CanvasRenderingContext2D, bx: number, by: number, bw: number, bh: number,
    paint: (c: CanvasRenderingContext2D, tone: Tone) => void, flash: string | null, rim: string, rimW: number, bounce: string | null) {
    const ink: Tone = flash ? () => flash : (k) => k;
    if (!lookConfig.rim) { paint(main, ink); return; }
    const m = main.getTransform();
    // the box on screen that holds it, even when the whole figure is tilted (a foe hanging in the air)
    const X0 = Math.floor(m.a * bx + m.e + Math.min(0, m.a * bw) + m.c * by + Math.min(0, m.c * bh)), Y0 = Math.floor(m.d * by + m.f + Math.min(0, m.d * bh) + m.b * bx + Math.min(0, m.b * bw));
    const W = Math.ceil(Math.abs(m.a) * bw + Math.abs(m.c) * bh) + 2, H = Math.ceil(Math.abs(m.b) * bw + Math.abs(m.d) * bh) + 2;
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
    form.sil = form.quick; paint(c, () => rim); form.sil = false;
    c.globalCompositeOperation = 'source-atop';
    c.save();
    c.translate(LX * rimW, LY * rimW);
    form.on = !flash && this.solid > 0; form.k = this.solid;
    paint(c, ink);
    form.on = false;
    c.restore();
    if (this.solid > 0 && !flash) this.turn(W, H, Math.hypot(m.a, m.b));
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

  /** The whole of it turns away from the light at its far edge: a soft shadow inside the outline, below and behind. (At half the size: it is soft, and a quarter of the work.) */
  private turn(W: number, H: number, z: number) {
    const s = SHADE, c = this.c, w = Math.ceil(W / 2), h = Math.ceil(H / 2); if (s.cv.width < w || s.cv.height < h) { s.cv.width = Math.max(s.cv.width, w); s.cv.height = Math.max(s.cv.height, h); }
    const q = s.c; q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.globalAlpha = 1; q.clearRect(0, 0, w, h); q.fillStyle = '#1a1440'; q.fillRect(0, 0, w, h);
    q.globalCompositeOperation = 'destination-out'; const d = 1.7 * z * this.solid; // (what the light reaches is cut out of it, three times, further and further in)
    for (const [k, a] of [[1, 0.42], [0.62, 0.5], [0.28, 0.72]]) { q.globalAlpha = a; q.drawImage(this.cv, 0, 0, w * 2, h * 2, -LX * d * k, -LY * d * k, w, h); }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; c.globalAlpha = 0.5; c.drawImage(s.cv, 0, 0, w, h, 0, 0, w * 2, h * 2); c.restore();
  }
}
const SHADE = { cv: document.createElement('canvas'), c: null as unknown as CanvasRenderingContext2D }; SHADE.c = SHADE.cv.getContext('2d')!;

export const P = (o: Vec, f: Vec, fa: number, u: Vec, ua: number): Vec => ({ x: o.x + f.x * fa + u.x * ua, y: o.y + f.y * fa + u.y * ua });
export const norm = (v: Vec): Vec => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
export const mid = (a: Vec, b: Vec, k: number): Vec => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

export function fillWith(c: CanvasRenderingContext2D, col: string, build: () => void) {
  if (form.on) { begin(); c.beginPath(); build(); fillSolid(c, col); return; }
  c.fillStyle = col;
  c.beginPath();
  build();
  c.fill();
}
export function polyFill(c: CanvasRenderingContext2D, pts: Vec[], col: string) {
  fillWith(c, col, () => { markPts(pts); c.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) c.lineTo(p.x, p.y); c.closePath(); });
}
export function line(c: CanvasRenderingContext2D, pts: Vec[], col: string, w: number) {
  if (form.sil && w < 3) return;
  c.strokeStyle = col; c.lineWidth = w;
  c.beginPath(); smoothOpen(c, pts); c.stroke();
}


// ───────────────────────────────────────────── body shapes (local space, facing right)

/**
 * A bare foot: heel, a low arch, the ball, and toes that bend where they join it. `flat` lays the toes along the
 * ground while the heel is up. `b` is the thickness of the ankle.
 */
export function footShape(c: CanvasRenderingContext2D, col: string, an: Vec, toe: Vec, flat: number, b: number) {
  const fd = norm(vsub(toe, an)), dn = { x: -fd.y, y: fd.x }, A = DIM.ANKLE;
  const at = (f: number, d: number) => vadd(an, vadd(vmul(fd, f), vmul(dn, d)));
  const heel = at(-1.25, A - 0.8), ball = at(DIM.FOOT - 0.2, A - 0.62);
  const td = norm({ x: lerp(fd.x, 1, flat), y: lerp(fd.y, 0.1, flat) }), tip = vadd(ball, vmul(td, 1.45));
  fillWith(c, col, () => {
    capsule(c, an, heel, 1.0 * b, 0.8);               // back of the heel
    capsule(c, an, at(1.75, A - 0.95), 1.0 * b, 0.72); // instep, sloping down
    capsule(c, heel, ball, 0.72, 0.62);               // sole
    capsule(c, ball, tip, 0.62, 0.42);                // toes
  });
}

/** A dhoti (for the foes): full round the thigh, gathered and tucked below the knee; then bare shin, and a bare foot. */
export function leg(c: CanvasRenderingContext2D, tone: Tone, cloth: string, skin: string, hip: Vec, kn: Vec, an: Vec, toe: Vec, flat: number, b: number) {
  const shin = norm(vsub(an, kn)), th = norm(vsub(kn, hip));
  const sk = tone(skin);
  fillWith(c, sk, () => capsule(c, kn, an, 1.85 * b, 1.0 * b));
  fillWith(c, sk, () => capsule(c, vadd(kn, vadd(vmul(shin, 2.8), vmul({ x: -shin.y, y: shin.x }, 0.5))), vadd(kn, vmul(shin, 6.4)), 1.55 * b, 1.1 * b)); // calf
  footShape(c, sk, an, toe, flat, b);
  const cl = tone(cloth), back = { x: -shin.y, y: shin.x }, cuff = vadd(kn, vmul(shin, 4.2));
  fillWith(c, cl, () => capsule(c, hip, kn, 3.35 * (0.5 + 0.5 * b), 2.9 * (0.5 + 0.5 * b)));
  fillWith(c, cl, () => capsule(c, vadd(vsub(kn, vmul(th, 2.4)), vmul(back, 0.7)), vadd(cuff, vmul(back, 0.5)), 3.05 * (0.5 + 0.5 * b), 1.9 * (0.5 + 0.5 * b)));
}

/** A close-clad torso (for the foes): broad across the shoulders, drawn in at the waist. */
export function torsoVeer(c: CanvasRenderingContext2D, j: Joints, col: string) {
  const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
  fillWith(c, col, () => smoothClosed(c, [
    P(hip, fLow, -3.0, uLow, -0.6), P(hip, fLow, 0.2, uLow, -1.6), P(hip, fLow, 2.8, uLow, -0.3),
    P(spine, fLow, 2.3, uLow, -0.4), P(chest, fUp, 4.2, uUp, -2.2), P(chest, fUp, 3.7, uUp, 0.8),
    P(neck, fUp, 1.5, uUp, 0.1), P(neck, fUp, -1.6, uUp, 0.3), P(chest, fUp, -4.0, uUp, 0.5),
    P(chest, fUp, -3.8, uUp, -2.4), P(spine, fLow, -2.3, uLow, -0.2),
  ], 1));
}

/** A soft leather boot, with room in it. Bends and stands exactly like the bare foot (`footShape`). */
function boot(c: CanvasRenderingContext2D, col: string, kn: Vec, an: Vec, toe: Vec, flat: number, b: number) {
  const fd = norm(vsub(toe, an)), dn = { x: -fd.y, y: fd.x }, A = DIM.ANKLE;
  const at = (f: number, d: number) => vadd(an, vadd(vmul(fd, f), vmul(dn, d)));
  const heel = at(-1.35, A - 0.95), ball = at(DIM.FOOT - 0.2, A - 0.82);
  const td = norm({ x: lerp(fd.x, 1, flat), y: lerp(fd.y, 0.08, flat) }), tip = vadd(ball, vmul(td, 1.5));
  fillWith(c, col, () => capsule(c, mid(kn, an, 0.7), an, 1.75 * b, 1.5 * b)); // shaft
  fillWith(c, col, () => {
    capsule(c, an, heel, 1.4 * b, 0.95);
    capsule(c, an, at(1.9, A - 1.2), 1.45 * b, 1.1);     // instep
    capsule(c, heel, ball, 0.92, 0.82);                  // sole
    capsule(c, ball, tip, 0.82, 0.64);                   // toe
  });
}

/** Loose trousers, full at the thigh, slouching where they are tucked into the boot. */
function trousers(c: CanvasRenderingContext2D, tone: Tone, cloth: string, leather: string, hip: Vec, kn: Vec, an: Vec, toe: Vec, flat: number, b: number) {
  const shin = norm(vsub(an, kn)), th = norm(vsub(kn, hip)), back = { x: -shin.y, y: shin.x }, w = 0.5 + 0.5 * b;
  boot(c, tone(leather), kn, an, toe, flat, b);
  const tuck = vadd(mid(kn, an, 0.7), vmul(back, 0.3));
  fillWith(c, tone(cloth), () => capsule(c, hip, kn, 3.4 * w, 2.85 * w));
  fillWith(c, tone(cloth), () => capsule(c, vadd(vsub(kn, vmul(th, 1.8)), vmul(back, 0.5)), tuck, 2.95 * w, 2.15 * w));
  fillWith(c, tone(cloth), () => ellipse(c, tuck.x, tuck.y, 2.35 * w, 1.5, Math.atan2(back.y, back.x)));
}

/** The tunic down to the waist: it hangs loose from the shoulders and blouses over the sash. */
function tunicTop(c: CanvasRenderingContext2D, j: Joints, col: string, look: Look) {
  const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
  fillWith(c, col, () => smoothClosed(c, look === 'veer' ? [
    P(hip, fLow, -3.3, uLow, 0.8), P(hip, fLow, 3.0, uLow, 0.6), P(spine, fLow, 3.2, uLow, -0.7), P(spine, fLow, 2.9, uLow, 1.6),
    P(chest, fUp, 4.5, uUp, -2.2), P(chest, fUp, 3.8, uUp, 0.7), P(neck, fUp, 1.7, uUp, 0.1), P(neck, fUp, -1.7, uUp, 0.4),
    P(chest, fUp, -4.2, uUp, 0.5), P(chest, fUp, -4.1, uUp, -2.4), P(spine, fLow, -3.0, uLow, 0.6), P(spine, fLow, -3.3, uLow, -0.9),
  ] : [
    P(hip, fLow, -3.3, uLow, 0.8), P(hip, fLow, 2.9, uLow, 0.6), P(spine, fLow, 2.6, uLow, -0.7), P(spine, fLow, 2.2, uLow, 1.8),
    P(chest, fUp, 3.8, uUp, -1.9), P(chest, fUp, 2.8, uUp, 0.6), P(neck, fUp, 1.3, uUp, 0.1), P(neck, fUp, -1.3, uUp, 0.4),
    P(chest, fUp, -3.4, uUp, 0.5), P(chest, fUp, -3.3, uUp, -2.4), P(spine, fLow, -2.3, uLow, 0.6), P(spine, fLow, -2.8, uLow, -0.9),
  ], 1));
}

/**
 * The tunic below the sash, one half for each leg (it opens down the front, so a long stride parts it). It hangs
 * between straight down and along the thigh, and ends in a torn hem well above the knee.
 */
function skirt(j: Joints, side: 1 | -1, lag: number): { pts: Vec[]; front: Vec[]; hem: Vec[] } {
  const { hip, fLow, uLow } = j, near = side > 0;
  const th = near ? norm(vsub(j.knF, j.hpF)) : norm(vsub(j.knB, j.hpB));
  const hang = norm({ x: th.x * 0.62 - uLow.x * 0.38 + lag * 0.22, y: th.y * 0.62 - uLow.y * 0.38 + 0.15 }), n = { x: -hang.y, y: hang.x }; // n: toward the back
  const at = (o: Vec, l: number, w: number) => vadd(vadd(o, vmul(hang, l)), vmul(n, w));
  const a = P(hip, fLow, 3.1, uLow, 2.4), b = P(hip, fLow, -3.3, uLow, 2.4), L = near ? 10.4 : 9.7;
  const f = at(a, L, -1.1), g = at(b, L + 0.5, 1.4), hem = [f], N = 9;
  for (let i = 1; i < N; i++) hem.push(vadd(mid(f, g, i / N), vmul(hang, i % 2 ? 0.75 + 0.3 * Math.sin(i * 2.3) : -0.15)));
  hem.push(g);
  const front = [a, at(a, L * 0.5, -0.8), f];
  return { pts: [a, front[1], ...hem, at(b, L * 0.5, 0.9), b], front, hem };
}

/** A loose sleeve, hanging full under the forearm and gathered at the wrist. */
function sleeve(c: CanvasRenderingContext2D, sh: Vec, el: Vec, ha: Vec, col: string, b: number) {
  const wr = mid(el, ha, 0.82), low = mid(el, wr, 0.62);
  fillWith(c, col, () => circle(c, sh.x, sh.y, 2.65 * b));
  fillWith(c, col, () => capsule(c, sh, el, 2.55 * b, 2.2 * b));
  fillWith(c, col, () => capsule(c, el, wr, 2.2 * b, 1.6 * b));
  fillWith(c, col, () => capsule(c, { x: el.x, y: el.y + 0.7 }, { x: low.x, y: low.y + 0.9 }, 1.95 * b, 1.45 * b));
}

// ── the head. Outlines are written twice, in profile and facing the viewer, and blended by `yaw`.
const LIFT = 1.5; // the chin clears the collar bones
const FACE: [number, number, number, number][] = [
  [1.6, -3.2, 0.2, -3.3], [3.0, -2.0, 2.2, -2.6], [3.3, -0.95, 3.0, -0.9], [3.1, -0.2, 3.05, 0.1], [4.15, 0.95, 2.95, 0.9],
  [3.45, 1.35, 2.75, 1.6], [3.65, 1.9, 2.4, 2.3], [3.2, 2.55, 1.7, 3.1], [3.0, 3.55, 0.6, 3.95], [1.9, 3.95, -0.6, 3.95],
  [-0.4, 3.0, -1.9, 3.0], [-1.6, 1.4, -2.9, 1.2], [-3.2, -0.6, -3.1, -0.9], [-2.0, -3.2, -1.8, -3.2],
];
const HAIR_VEER: [number, number, number, number][] = [
  [2.75, -2.2, 2.9, -1.6], [2.2, -3.9, 2.2, -3.8], [0.4, -4.75, 0.6, -4.7], [-1.9, -4.6, -1.4, -4.6], [-3.9, -2.9, -3.3, -2.6], [-4.3, -0.4, -3.65, 0.0],
  [-4.1, 1.9, -3.5, 2.0], [-3.3, 3.3, -3.1, 2.9], [-2.4, 2.1, -2.7, 1.2], [-1.2, 1.0, -2.45, -0.4], [-0.5, -0.7, -1.7, -1.8], [0.8, -1.75, 0.2, -2.3], [1.9, -2.1, 1.9, -2.0],
];
const HAIR_IRA: [number, number, number, number][] = [
  [2.65, -2.4, 2.85, -1.2], [2.0, -3.9, 2.0, -3.9], [0.3, -4.45, 0.3, -4.5], [-2.0, -4.3, -1.6, -4.3], [-3.8, -2.7, -3.3, -2.4], [-4.15, -0.2, -3.6, 0.2],
  [-3.9, 1.8, -3.3, 2.1], [-2.8, 2.4, -2.9, 1.8], [-1.7, 1.2, -2.65, 0.4], [-0.6, -0.1, -2.3, -0.9], [0.5, -1.5, -1.0, -2.2], [1.6, -2.2, 0.6, -2.6],
];
const shapeOf = (o: [number, number, number, number][], yaw: number): Vec[] => o.map(([a, b, p, q]) => ({ x: lerp(a, p, yaw), y: lerp(b, q, yaw) }));

// turban: wound high and full at the back, low on the brow. Mask: from the bridge of the nose down. Hood: a rim round the face
const TURBAN: [number, number, number, number][] = [
  [3.6, -2.5, 3.2, -2.3], [4.4, -3.7, 4.3, -3.7], [3.8, -5.8, 3.9, -5.8], [1.6, -7.4, 1.7, -7.3], [-1.8, -7.6, -1.4, -7.4], [-4.6, -6.1, -3.9, -5.9],
  [-5.6, -3.6, -4.6, -3.7], [-4.8, -1.3, -3.7, -1.7], [-2.7, -0.7, -2.5, -2.1], [-0.2, -1.9, -0.2, -2.7], [1.8, -2.7, 1.7, -2.7],
];
const MASK: [number, number, number, number][] = [
  [3.35, 0.2, 3.1, 0.55], [4.6, 0.95, 3.3, 1.1], [4.2, 2.2, 2.9, 2.5], [3.6, 3.9, 1.0, 4.4], [2.0, 4.7, -0.7, 4.4],
  [-0.4, 4.4, -2.2, 3.5], [-2.6, 3.0, -3.2, 2.0], [-2.6, 0.0, -3.2, 0.1], [0.6, 0.6, 0.0, 0.6],
];
const HOOD: [number, number, number, number][] = [
  [3.8, -2.5, 2.7, 3.6], [4.6, -4.0, 4.3, 4.4], [3.3, -6.2, 4.7, -1.5], [0.3, -7.3, 3.4, -5.6], [-3.0, -6.8, -0.2, -7.3], [-5.5, -5.0, -3.6, -5.5],
  [-6.4, -2.8, -4.8, -1.6], [-5.5, 0.6, -4.7, 1.6], [-5.3, 3.6, -4.4, 4.2], [-4.5, 6.0, -3.0, 5.8], [-0.6, 6.0, 0.0, 6.1], [2.6, 5.4, 2.2, 5.1],
  [2.2, 4.4, 0.8, 4.4], [0.7, 3.3, -1.8, 3.5], [-0.1, 1.0, -2.8, 1.0], [0.2, -1.3, -2.2, -2.0], [1.5, -2.5, 0.2, -3.0], [2.8, -2.7, 2.4, -2.0],
];

/** Put the context in head space. */
function toHead(c: CanvasRenderingContext2D, j: Joints) {
  c.translate(j.head.x, j.head.y);
  c.rotate(j.headRot);
  c.translate(0, -LIFT);
}
function headShape(c: CanvasRenderingContext2D, j: Joints, tone: Tone, p: Palette, yaw: number) {
  fillWith(c, tone(p.skinShade), () => capsule(c, vadd(j.neck, vmul(j.uUp, -1.2)), P(j.head, j.fUp, -0.7, j.uUp, 0), 2.0 * p.build, 1.75 * p.build));
  c.save();
  toHead(c, j);
  fillWith(c, tone(p.skin), () => smoothClosed(c, shapeOf(FACE, yaw), 0.75));
  c.restore();
}
function hairShape(c: CanvasRenderingContext2D, j: Joints, tone: Tone, look: Look, yaw: number) {
  const p = LOOKS[look];
  c.save();
  toHead(c, j);
  const k = tone(p.hair);
  fillWith(c, k, () => smoothClosed(c, shapeOf(look === 'veer' ? HAIR_VEER : HAIR_IRA, yaw), 0.85));
  if (outfit.head !== 'hood') fillWith(c, k, () => { // what escapes the turban: locks at the nape, or one long strand
    if (look === 'veer') { tuft(c, { x: lerp(-0.9, -2.4, yaw), y: -0.4 }, 1.5, 3.0, 1.4, 0.15); tuft(c, { x: -3.5, y: 1.4 }, 2.1, 2.8, 1.8, -0.3); }
    else tuft(c, { x: lerp(0.4, -2.2, yaw), y: -2.2 }, 1.35, 4.6, 1.1, 0.25);
  });
  c.restore();
}
/** Turban, turban and mask, or hood with its mantle over the shoulders. */
function headwear(c: CanvasRenderingContext2D, j: Joints, tone: Tone, p: Palette, yaw: number) {
  const { neck, chest, fUp, uUp } = j, w = 0.35 + 0.65 * p.build, wear = outfit.head;
  if (wear === 'mask') fillWith(c, tone(p.wrap), () => capsule(c, P(neck, fUp, -1.5 * w, uUp, 0.9), P(neck, fUp, 1.7 * w, uUp, 0.5), 2.0 * w, 1.75 * w)); // wound round the neck
  if (wear === 'hood') fillWith(c, tone(p.wrap), () => smoothClosed(c, [
    P(neck, fUp, 2.0 * w, uUp, 1.2), P(chest, fUp, 4.5 * w, uUp, 0.2), P(chest, fUp, 4.5 * w, uUp, -2.0), P(chest, fUp, 1.6 * w, uUp, -3.9),
    P(chest, fUp, -2.6 * w, uUp, -3.6), P(chest, fUp, -5.0 * w, uUp, -2.2), P(chest, fUp, -4.6 * w, uUp, 1.0), P(neck, fUp, -2.3 * w, uUp, 1.5),
  ], 0.9));
  c.save();
  toHead(c, j);
  if (wear === 'hood') fillWith(c, tone(p.wrap), () => smoothClosed(c, shapeOf(HOOD, yaw), 0.85));
  else {
    if (wear === 'mask') fillWith(c, tone(p.wrap), () => smoothClosed(c, shapeOf(MASK, yaw), 0.8));
    fillWith(c, tone(p.turban), () => smoothClosed(c, shapeOf(TURBAN, yaw), 0.95));
  }
  c.restore();
}

/** A bare arm, upper and lower, with the shoulder's round. */
export function arm(c: CanvasRenderingContext2D, sh: Vec, el: Vec, ha: Vec, col: string, b: number) {
  fillWith(c, col, () => circle(c, sh.x, sh.y, 2.45 * b));
  fillWith(c, col, () => capsule(c, sh, el, 2.15 * b, 1.6 * b));
  fillWith(c, col, () => capsule(c, el, ha, 1.6 * b, 1.1 * b));
}
/** A ring round a limb at k of the way from a to b. */
export function band(c: CanvasRenderingContext2D, a: Vec, b: Vec, k: number, r: number, col: string, w: number) {
  const d = norm(vsub(b, a)), n = { x: -d.y, y: d.x }, p = mid(a, b, k);
  line(c, [vadd(p, vmul(n, r)), vadd(p, vmul(d, 0.45)), vadd(p, vmul(n, -r))], col, w);
}

function farLimbs(c: CanvasRenderingContext2D, j: Joints, tone: Tone, p: Palette, lag: number) {
  const b = p.build;
  trousers(c, tone, p.trouserFar, p.bootFar, j.hpB, j.knB, j.anB, j.toeB, j.tdB, b);
  polyFill(c, skirt(j, -1, lag).pts, tone(p.tunicFar));
  arm(c, j.shB, j.elB, j.haB, tone(p.skinFar), b * 0.94);
  sleeve(c, j.shB, j.elB, j.haB, tone(p.tunicFar), b * 0.94);
  const hd = norm(vsub(j.haB, j.elB));
  if (!j.sign) fillWith(c, tone(p.skinFar), () => capsule(c, j.haB, vadd(j.haB, vmul(hd, 1.7)), 1.1, 0.75)); // open hand
}

function swordArm(c: CanvasRenderingContext2D, j: Joints, tone: Tone, p: Palette, two = 0) {
  const b = p.build;
  arm(c, j.shF, j.elF, j.haF, tone(p.skin), b);
  sleeve(c, j.shF, j.elF, j.haF, tone(p.tunic), b);
  if (outfit.head === 'hood') fillWith(c, tone(p.wrap), () => capsule(c, j.shF, mid(j.shF, j.elF, 0.34), 3.0 * b, 2.75 * b)); // the mantle over the shoulder
  if (two > 0.5) fillWith(c, tone(p.skinFar), () => circle(c, j.haB.x, j.haB.y, 1.4)); // the second hand, closed over the hilt
  if (j.sign) return; // (the hands are drawn with their fingers: mudra.ts)
  if (j.blade === 'belt') fillWith(c, tone(p.skin), () => capsule(c, j.haF, vadd(j.haF, vmul(norm(vsub(j.haF, j.elF)), 1.8)), 1.2, 0.8)); // empty: the hand hangs open
  else fillWith(c, tone(p.skin), () => circle(c, j.haF.x, j.haF.y, 1.5));
}

/**
 * The sword. `roll` is the wrist: +1 / -1 = flat of the blade to the viewer with the edge on one side or the
 * other, and near 0 the blade is seen along its back, so turning the edge over looks like a turn, not a flip.
 */
const SORI = 1.75;
function bladeLine(j: Joints, roll: number) {
  const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1;
  const d = { x: v.x / L, y: v.y / L }, e = clamp(roll, -1, 1), n = { x: -d.y * e, y: d.x * e };
  const seen = Math.min(1, L / DIM.BLADE);
  // the spine: a shallow arc, deepest a little below the middle
  const back = (s: number) => vadd(vadd(j.swordBase, vmul(d, L * s)), vmul(n, SORI * j.sori * seen * Math.sin(Math.PI * Math.pow(Math.max(0, s), 0.9))));
  return { d, n, e, L, seen, back };
}
function bladeShape(c: CanvasRenderingContext2D, j: Joints, roll: number, from: number, to: number) {
  const { n, back, e } = bladeLine(j, roll);
  const thin = 0.5 * (1 - Math.abs(e));
  const N = 14, A: Vec[] = [], B: Vec[] = [];
  const d = norm(vsub(j.swordTip, j.swordBase)), perp = { x: -d.y, y: d.x };
  for (let i = 0; i <= N; i++) {
    const s = i / N, p = back(s);
    // even width, narrowing a touch, then the angled point
    const w = s < 0.88 ? 1.95 - 0.45 * s : 1.55 * Math.pow(Math.max(0, (1 - s) / 0.12), 0.62);
    A.push(vadd(p, vadd(vmul(n, w * from), vmul(perp, -thin))));
    B.push(vadd(p, vadd(vmul(n, w * to), vmul(perp, thin * (s > 0.97 ? 0 : 1)))));
  }
  c.beginPath();
  smoothOpen(c, A, true);
  smoothOpen(c, B.reverse(), false);
  c.closePath();
  c.fill();
}
function blade(c: CanvasRenderingContext2D, j: Joints, roll: number) {
  c.fillStyle = STEEL.blade;
  bladeShape(c, j, roll, 0, 1);
  // the back of the blade catches less light; the honed edge, past the temper line, catches the most
  c.fillStyle = STEEL.bladeBack;
  bladeShape(c, j, roll, 0, 0.42);
  c.fillStyle = STEEL.bladeEdge;
  bladeShape(c, j, roll, 0.74, 1);
  const { d, back, n } = bladeLine(j, roll);
  fillWith(c, STEEL.fitting, () => capsule(c, vadd(j.swordBase, vmul(n, 0.9)), vadd(back(0.045), vmul(n, 0.95)), 1.05, 0.95)); // collar
  hilt(c, j, d, n);
}
/** The scabbard hangs from the far hip, mouth to the front, and tips with the hips. Its mouth, and the way it points. */
export function scabbardAt(j: Joints): { mouth: Vec; d: Vec } {
  // The Wanderer's sword hangs from the belt as a worn sword does, low and swinging with the far leg's stride;
  // the others wear it high and level behind, ready to draw.
  const hangs = outfit.head === 'wanderer' && j.rot === 0;
  const mouth = P(j.hip, j.fLow, 3.3, j.uLow, 2.2), A = j.wall ? 1.2 : hangs ? clamp(0.95 - 0.022 * (j.knB.x - j.hip.x), 0.6, 1.2) : 0.5;
  const d = norm(vadd(vmul(j.fLow, -Math.cos(A)), vmul(j.uLow, -Math.sin(A))));
  if (j.rot === 0 && !j.wall) {
    const most = clamp((-1.8 - mouth.y) / (DIM.BLADE + 2), -0.9, 0.9); // low on his knees, its end rides on the ground
    if (d.y > most) { d.y = most; d.x = -Math.sqrt(1 - most * most); }
  }
  return { mouth, d };
}
/** Dark leather over wood, following the curve of the blade, with bronze at the mouth, the two rings and the tip. `worn` = the sword is in it. */
function scabbard(c: CanvasRenderingContext2D, j: Joints, worn: boolean, flash: string | null) {
  const { mouth, d } = scabbardAt(j);
  const s: Joints = { ...j, swordBase: mouth, swordTip: vadd(mouth, vmul(d, DIM.BLADE + 0.6)), pommel: vsub(mouth, vmul(d, 8.1)), sori: 1 };
  const { n, back } = bladeLine(s, -1), at = (k: number, o = 0.9) => vadd(back(k), vmul(n, o));
  const run = (a: number, b: number, col: string, w: number, o = 0.9) => {
    const pts: Vec[] = [], N = Math.max(2, Math.round((b - a) * 14));
    for (let i = 0; i <= N; i++) pts.push(at(lerp(a, b, i / N), o));
    line(c, pts, flash ?? col, w);
  };
  c.lineJoin = 'round'; c.lineCap = 'round';
  run(0.03, 0.985, '#2b1a17', 3.1);
  if (!flash) { c.lineCap = 'butt'; run(0.1, 0.9, '#5a332a', 0.55, 0.1); } // light along the top
  c.lineCap = 'butt';
  for (const [a, b, w] of [[0, 0.065, 3.7], [0.17, 0.2, 3.6], [0.4, 0.43, 3.5]]) run(a, b, GOLD_DARK, w);
  c.lineCap = 'round'; run(0.93, 0.99, GOLD_DARK, 3.0);
  if (!flash) { c.lineCap = 'butt'; run(0.02, 0.04, GOLD_TRIM, 3.7); }
  if (worn) {
    if (flash) fillWith(c, flash, () => capsule(c, s.pommel, mouth, 1.0, 1.2));
    else hilt(c, s, d, n);
  }
}
/** The long wrapped hilt, its end cap, and the guard. */
function hilt(c: CanvasRenderingContext2D, j: Joints, d: Vec, n: Vec) {
  const v = vsub(j.swordBase, j.pommel), L = Math.hypot(v.x, v.y);
  const end = vadd(j.pommel, vmul(n, 0.8 - 1.35 * j.sori)), base = vadd(j.swordBase, vmul(n, 0.75)); // follows the curve
  fillWith(c, STEEL.ink, () => capsule(c, end, base, 1.0, 1.1));
  if (L > 3) {
    c.strokeStyle = STEEL.linenShade; c.lineWidth = 0.5; c.lineCap = 'butt';
    c.beginPath();
    const u = norm(vsub(base, end)), q = { x: -u.y, y: u.x };
    for (let i = 0; i < 5; i++) {
      const p = vadd(end, vmul(u, L * (0.12 + i * 0.17))), r = vadd(p, vmul(u, L * 0.14)), s = i % 2 ? 0.85 : -0.85;
      c.moveTo(p.x + q.x * s, p.y + q.y * s); c.lineTo(r.x - q.x * s, r.y - q.y * s);
    }
    c.stroke();
  }
  const a = Math.atan2(d.y, d.x);
  fillWith(c, STEEL.fitting, () => ellipse(c, end.x, end.y, 0.75, 1.15, a));
  fillWith(c, STEEL.ink, () => ellipse(c, base.x, base.y, 1.0, 2.75, a));
  fillWith(c, STEEL.fitting, () => ellipse(c, base.x + d.x * 0.15, base.y + d.y * 0.15, 0.6, 2.5, a));
}


// ───────────────────────────────────────────── the character

/** One hanging piece of cloth: a simulated centre line, drawn as a ribbon that turns as it flies. */
interface Cloth { rib: Ribbon; width: number[]; teeth: number; tear: number; turn: number }

/** Half-widths down the length of the mask's scarf end, and of the hood's cloak. */
const SCARF = [1.2, 1.5, 1.7, 1.8, 1.9, 1.9, 1.9, 1.8, 1.7, 1.5], CLOAK = [2.4, 3.0, 3.4, 3.7, 3.9, 4.0, 4.0, 3.9, 3.7, 3.4];

export class Warrior {
  /** the mask's long knotted end, or the cloak of the hood */
  cape: Cloth;
  /** the two ends of the waist sash */
  tails: Cloth[];
  /** the turban's loose end (Veer), or the braid (Ira) */
  hair: Ribbon;
  private far = new RimLayer();
  private body = new RimLayer();
  private hairL = new RimLayer();
  private front = new RimLayer();
  private lag = 0;
  private draught = 0;
  private blinkT = 0;
  private nextBlink = 2;

  constructor(feetX: number, feetY: number, public look: Look = 'veer') {
    this.cape = { rib: new Ribbon(10, 2.7, feetX, feetY - 38, 520, 4.4, 105, 0), width: [1.6, 2.1, 2.5, 2.8, 3.0, 3.1, 3.1, 3.0, 2.8, 2.5], teeth: 1, tear: 0.4, turn: 0.55 };
    this.tails = [
      { rib: new Ribbon(7, 2.1, feetX, feetY - 22, 560, 2.2, 60, 1.9), width: [1.0, 1.3, 1.5, 1.6, 1.7, 1.7, 1.6], teeth: 1, tear: 0.3, turn: 0.3 },
      { rib: new Ribbon(6, 2.1, feetX, feetY - 22, 600, 2.0, 55, 0.4), width: [1.0, 1.3, 1.5, 1.6, 1.6, 1.5], teeth: 1, tear: 0.3, turn: 0.3 },
    ];
    this.hair = this.makeHair(feetX, feetY);
  }

  private makeHair(x: number, y: number) {
    return this.look === 'ira' ? new Ribbon(11, 2.15, x, y - 44, 620, 1.5, 34, 0.9) : new Ribbon(7, 1.9, x, y - 46, 480, 2.4, 50, 0.9);
  }

  setLook(l: Look, feetX: number, feetY: number) {
    this.look = l;
    this.hair = this.makeHair(feetX, feetY);
    this.reset(feetX, feetY);
  }

  reset(feetX: number, feetY: number) {
    this.cape.rib.reset(feetX, feetY - 38);
    this.hair.reset(feetX, feetY - 46);
    for (const t of this.tails) t.rib.reset(feetX, feetY - 22);
  }

  /** Keep hanging cloth behind the back and the seat, so it drapes over the body instead of sinking into it. */
  private drapeOverBack(f: BodyFrame, rib: Ribbon, half: number) {
    if (f.pose.rot !== 0) return;
    const j = f.j;
    const hump = vadd(j.chest, vmul(j.fUp, -4.3)), seat = vadd(j.hip, vmul(j.fLow, -2.6));
    for (let i = 2; i < rib.n; i++) {
      const p = rib.pts[i];
      const lx = (p.x - f.feetX) * f.facing / f.sx, ly = (p.y - f.feetY) / f.sy;
      const k = clamp((ly - hump.y) / ((seat.y - hump.y) || 1), 0, 1);
      // below the seat the cloth may follow the thighs a little way forward, but never come round in front
      const lim = (ly < hump.y ? hump.x : ly > seat.y ? seat.x + (ly - seat.y) * 0.22 : lerp(hump.x, seat.x, k)) - half;
      if (lx > lim) {
        // soft push: part of the way each frame, no velocity kick
        const nx = p.x + (f.feetX + lim * f.facing * f.sx - p.x) * 0.4;
        p.px += nx - p.x;
        p.x = nx;
      }
    }
  }

  private toWorld(f: BodyFrame, v: Vec): Vec {
    return { x: f.feetX + v.x * f.facing * f.sx, y: f.feetY + v.y * f.sy };
  }
  private inHead(j: Joints, x: number, y: number): Vec { return vadd(j.head, vrot({ x, y: y - LIFT }, j.headRot)); }

  update(f: BodyFrame) {
    const { j, time, dt } = f;
    // Falling, the air spills off the back: cloth streams up AND behind at a slant instead of standing on end.
    this.draught += (clamp(f.vy, 0, 520) - this.draught) * (f.vy > 0 ? 0.25 : 0.07);
    const air: Air = {
      windX: -lookConfig.wind * (lookConfig.windFollowsFacing ? f.facing : 1) * (0.7 + 2.6 * Math.max(0, Math.sin(time * 0.55) * Math.sin(time * 0.23 + 1)) ** 1.5) - f.facing * this.draught * 0.5,
      windY: -4 + this.draught * 0.45,
      time,
      flutter: lookConfig.flutter,
      groundY: f.groundY,
    };
    if (f.under) { air.windX = -f.vx * 0.55 + Math.sin(time * 0.9) * 9; air.windY = -f.vy * 0.55 - 10; }
    const yaw = f.pose.yaw;
    const root = P(j.neck, j.fUp, -2.6, j.uUp, 0.2);
    // the Wanderer's cloak is heavy wool, not a scarf: it hangs, swings and trails low instead of flying like a flag
    const wool = outfit.head === 'wanderer' && this.look === 'veer', rib = this.cape.rib;
    rib.gravity = wool ? 2100 : 520; rib.drag = wool ? 6.4 : 4.4; rib.flutterAmp = wool ? 60 : 105; // (heavier than his own fall, or it floats up off him)
    if (f.under) { rib.gravity = 26; rib.drag = 7; rib.flutterAmp = 26; }
    // falling, the weight keeps it from standing on end: most of the draught pushes it back, not up
    const capeAir = wool ? { ...air, windY: air.windY + this.draught * 0.4, windX: air.windX - f.facing * this.draught * 0.25 } : air;
    this.cape.rib.update(this.toWorld(f, root), capeAir, dt);
    this.drapeOverBack(f, this.cape.rib, 1.2);
    this.tails[0].rib.update(this.toWorld(f, P(j.hip, j.fLow, 1.0, j.uLow, 2.0)), air, dt);
    this.tails[1].rib.update(this.toWorld(f, P(j.hip, j.fLow, -2.4, j.uLow, 2.0)), air, dt);
    this.drapeOverBack(f, this.tails[1].rib, 0.5);
    const h = this.look === 'veer' ? this.inHead(j, lerp(-3.9, -2.9, yaw), -1.9) : this.inHead(j, lerp(-3.7, -2.6, yaw), 1.5);
    this.hair.update(this.toWorld(f, h), { ...air, flutter: air.flutter * (this.look === 'veer' ? 0.5 : 0.35) }, dt);
    this.drapeOverBack(f, this.hair, 1.0);
    this.lag += (clamp(-(f.vx * f.facing) / 220, -1, 1) - this.lag) * 0.18;
    this.blinkT += dt;
    if (this.blinkT > this.nextBlink + 0.13) { this.blinkT = 0; this.nextBlink = 2.2 + Math.random() * 3.5; }
  }

  /** Draw at the interpolated position (ix, iy = render offset from the sim position). */
  /** In a deathblow, while the blade is inside a foe: it is drawn on its own, under him, and left out of the body. */
  hideBlade = false;
  private lastFacing = 0;
  /** Veer in the Wanderer's painted parts (once they have loaded) */
  private wanderer() { return outfit.head === 'wanderer' && this.look === 'veer' && wandererReady(); }
  private smearUntil = -1;
  /** The cloak's cloth chain in his own frame, rounded off (two passes of corner cutting) so the cloak bends smoothly. */
  private capeChain(f: BodyFrame): Vec[] {
    let pts = this.cape.rib.pts.map((p) => ({ x: ((p.x - f.feetX) * f.facing) / f.sx, y: (p.y - f.feetY) / f.sy }));
    for (let it = 0; it < 2; it++) {
      const out: Vec[] = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if (i > 0) out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
        out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
      }
      out.push(pts[pts.length - 1]);
      pts = out;
    }
    // a wave running down the cloth, from the shoulders to the hem: barely a stir standing, a ripple running
    const spd = Math.min(1, Math.hypot(f.vx, f.vy) / 220), len: number[] = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = len[len.length - 1] || 1;
    return pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], tl = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const s = len[i] / total, amp = (0.18 + 0.75 * spd) * Math.pow(s, 1.4);
      const w = Math.sin(f.time * (5 + 6 * spd) - len[i] * 0.42) + 0.35 * Math.sin(f.time * 13.1 - len[i] * 0.9);
      return { x: p.x - ((b.y - a.y) / tl) * amp * w, y: p.y + ((b.x - a.x) / tl) * amp * w };
    });
  }
  /** How much blood is on the blade (0..1): a kill wets it, the shake-off throws most of it away. */
  bloody = 0;

  private stainBlade(ctx: CanvasRenderingContext2D, j: Joints, edge: number) {
    if (this.bloody < 0.02) return;
    const g = ctx.createLinearGradient(j.swordBase.x, j.swordBase.y, j.swordTip.x, j.swordTip.y);
    g.addColorStop(0, 'rgba(110,16,12,0)');
    g.addColorStop(0.35, 'rgba(110,16,12,0)');
    g.addColorStop(0.5, 'rgba(120,18,13,0.75)');
    g.addColorStop(1, 'rgba(150,24,16,0.95)');
    ctx.save();
    ctx.globalAlpha *= this.bloody;
    ctx.fillStyle = g;
    bladeShape(ctx, j, edge, 0, 1);
    ctx.restore();
  }

  /** The blade alone, as the body would draw it. */
  drawBlade(ctx: CanvasRenderingContext2D, f: BodyFrame, ix: number, iy: number) {
    ctx.save();
    ctx.translate(f.feetX + ix, f.feetY + iy);
    ctx.scale(f.facing * f.sx, f.sy);
    if (outfit.head === 'cartoon' && this.look === 'veer') drawTalwar(ctx, f.j, f.pose.edge);
    else if (this.wanderer()) onBone(ctx, 'talwar', f.j.haF, f.j.swordTip, {}, 1, f.pose.edge < 0);
    else { blade(ctx, f.j, f.pose.edge); this.stainBlade(ctx, f.j, f.pose.edge); }
    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D, f: BodyFrame, ix: number, iy: number, flash: string | null = null) {
    const { j, pose } = f, look = this.look, p = LOOKS[look], wear = worn();
    const fx = f.feetX + ix, fy = f.feetY + iy;
    const local = (c: CanvasRenderingContext2D, fn: () => void) => {
      c.save();
      c.translate(fx, fy);
      c.scale(f.facing * f.sx, f.sy);
      fn();
      c.restore();
    };
    // a turn gets one smear drawing of the head, held for a few frames (on the first draw after the facing flips)
    if (!flash) { const looks = f.lookBack && this.wanderer() ? -f.facing : f.facing; if (this.lastFacing !== 0 && looks !== this.lastFacing) this.smearUntil = f.time + 0.06; this.lastFacing = looks; }
    // the Wanderer: painted parts on the same bones
    if (this.wanderer()) {
      const smear = f.time < this.smearUntil, blink = (f.time % 3.9) < 0.11;
      const face: WFace = smear ? 'smear' : pose.eye === 1 ? 'fierce' : pose.eye === 2 ? 'ko' : pose.eye === 3 ? 'hurt' : blink ? 'blink' : 'neutral';
      const held = j.blade ?? 'hand', sword = held === 'hand' && this.hideBlade ? 'none' : held;
      local(ctx, () => drawWanderer(ctx, j, {
        face, sword, edge: pose.edge, two: !!pose.two, flash, t: f.time, vx: f.vx * f.facing, vy: f.vy,
        scab: scabbardAt(j), bladeAt: { base: j.swordBase, tip: j.swordTip }, cape: this.capeChain(f), sign: j.sign, air: !f.onGround && !f.clinging, wall: f.clinging, lookBack: f.lookBack,
      }));
      if (lookConfig.showBones) local(ctx, () => this.drawBones(ctx, j));
      return;
    }
    // the prototype cartoon hero: drawn parts on the same bones
    if (outfit.head === 'cartoon' && look === 'veer') {
      const face = f.time < this.smearUntil ? 'smear' : pose.eye === 1 ? 'fierce' : pose.eye >= 2 ? 'hurt' : 'side';
      local(ctx, () => drawVeer(ctx, j, { t: f.time, edge: pose.edge, face, sword: (j.blade ?? 'hand') === 'hand' && !this.hideBlade, flash, chakra: f.chakra ?? 0 }));
      return;
    }
    const bx = fx - 70, by = fy - 80, bw = 140, bh = 94;
    const rimW = lookConfig.rimWidth;
    const bounce = lookConfig.bounce && !flash ? 'rgba(70,86,120,0.22)' : null;
    const pick = (a: string, b: string, c: string): [string, string, string] => (flash ? [flash, flash, flash] : [a, b, c]);

    // ── cloth and hair behind the body
    if (lookConfig.cape) {
      this.drawCloth(ctx, this.tails[1], ix, iy, f, ...pick(p.sash, p.sashShade, p.sashHi));
      if (wear !== 'turban') this.drawCloth(ctx, { ...this.cape, width: wear === 'hood' ? CLOAK : SCARF }, ix, iy, f, ...pick(p.wrap, p.wrapShade, p.wrapHi));
    }
    if (look === 'veer' && wear !== 'hood') this.drawTurbanEnd(ctx, ix, iy, flash);

    // ── the scabbard at the far hip (and the blade, while it runs in or out)
    const drawBlade = () => local(ctx, () => { if (flash) { ctx.fillStyle = flash; bladeShape(ctx, j, pose.edge, 0, 1); } else { blade(ctx, j, pose.edge); this.stainBlade(ctx, j, pose.edge); } });
    const sword = j.blade ?? 'hand';
    if (sword === 'slot') drawBlade();
    local(ctx, () => scabbard(ctx, j, sword === 'belt', flash));

    // ── far side
    this.far.draw(ctx, bx, by, bw, bh, (c, tone) => local(c, () => farLimbs(c, j, tone, p, this.lag)), flash, RIM, rimW * 0.6, null);
    if (!flash) local(ctx, () => { ctx.lineCap = 'round'; band(ctx, j.elB, j.haB, 0.8, 1.6 * p.build, p.border, 0.8); this.straps(ctx, p, j.knB, j.anB, j.toeB); });
    if (look === 'ira' && wear !== 'hood') this.drawBraid(ctx, ix, iy, flash);

    // ── body: near leg, torso, the pleats, the head
    this.body.draw(ctx, bx, by, bw, bh, (c, tone) => {
      local(c, () => {
        trousers(c, tone, p.trouser, p.boot, j.hpF, j.knF, j.anF, j.toeF, j.tdF, p.build);
        polyFill(c, skirt(j, 1, this.lag).pts, tone(p.tunic));
        tunicTop(c, j, tone(p.tunic), look);
        headShape(c, j, tone, p, pose.yaw);
      });
    }, flash, RIM, rimW, bounce);
    if (!flash) local(ctx, () => { this.drawBody(ctx, j, p); this.drawFace(ctx, j, pose, p, f.chakra ?? 0); });
    if (lookConfig.cape) this.drawCloth(ctx, this.tails[0], ix, iy, f, ...pick(p.sash, p.sashShade, p.sashHi));

    // ── hair, and what is worn over it
    this.hairL.draw(ctx, bx, by, bw, bh, (c, tone) => local(c, () => hairShape(c, j, tone, look, pose.yaw)), flash, p.hairHi, rimW * 0.9, null);
    if (!flash) local(ctx, () => this.drawUnderHeadwear(ctx, j, pose.yaw));
    this.hairL.draw(ctx, bx, by, bw, bh, (c, tone) => local(c, () => headwear(c, j, tone, p, pose.yaw)), flash, RIM, rimW, bounce);
    if (!flash) local(ctx, () => this.drawHeadDetail(ctx, j, pose.yaw, f.chakra ?? 0));

    // ── blade and sword arm
    if (sword === 'hand' && !this.hideBlade) drawBlade();
    this.front.draw(ctx, bx, by, bw, bh, (c, tone) => local(c, () => swordArm(c, j, tone, p, pose.two)), flash, RIM, rimW * 0.8, null);
    if (!flash) local(ctx, () => this.drawArmDetail(ctx, j, pose, p));
    if (!flash && j.sign) local(ctx, () => drawSign(ctx, j, j.sign!, p.skin, p.skinFar, p.skinShade, f.time));
    if (lookConfig.showBones) local(ctx, () => this.drawBones(ctx, j));
  }

  /** In stealth, walking or crouched: the whole figure sinks into shadow, and only the eyes are left. */
  drawHidden(ctx: CanvasRenderingContext2D, f: BodyFrame, ix: number, iy: number, k: number) {
    const m = ctx.getTransform(), s = Math.hypot(m.a, m.b), x = f.feetX + ix, y = f.feetY + iy;
    const X0 = Math.floor(m.a * (x - 80) + m.e), Y0 = Math.floor(m.d * (y - 80) + m.f);
    const W = Math.ceil(160 * s) + 2, H = Math.ceil(96 * s) + 2;
    if (W > 4096 || H > 4096) { this.draw(ctx, f, ix, iy); return; }
    veil ??= document.createElement('canvas').getContext('2d')!;
    if (veil.canvas.width < W || veil.canvas.height < H) { veil.canvas.width = Math.max(W, veil.canvas.width); veil.canvas.height = Math.max(H, veil.canvas.height); }
    const c = veil;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    c.setTransform(m.a, m.b, m.c, m.d, m.e - X0, m.f - Y0);
    this.draw(c, f, ix, iy);
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = 0.93 * k;
    c.fillStyle = '#0d0b12';
    c.fillRect(x - 90, y - 90, 180, 120);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(c.canvas, 0, 0, W, H, X0, Y0, W, H);
    ctx.restore();
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(f.facing * f.sx, f.sy);
    toHead(ctx, f.j);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= k;
    for (const e of this.eyes(f.pose.yaw)) {
      if (e.a < 0.05) continue;
      const g = ctx.createRadialGradient(e.x, e.y, 0.1, e.x, e.y, 3);
      g.addColorStop(0, 'rgba(95,227,224,0.6)'); g.addColorStop(1, 'rgba(60,180,200,0)');
      ctx.fillStyle = g; ctx.fillRect(e.x - 3, e.y - 3, 6, 6);
      fillWith(ctx, '#c9fffb', () => ellipse(ctx, e.x, e.y, 0.85, 0.42, 0.1));
    }
    ctx.restore();
  }

  // ───────────────────────── cloth and hair

  private drawCloth(ctx: CanvasRenderingContext2D, s: Cloth, ix: number, iy: number, f: BodyFrame, face: string, under: string, hi: string) {
    const n = s.rib.n;
    const pts = s.rib.pts.map((p) => ({ x: p.x + ix, y: p.y + iy }));
    const speed = Math.min(1, Math.hypot(f.vx, f.vy) / 200);
    const turnAt = (i: number) => Math.sin(f.time * (3.2 + speed * 5) - i * 0.62 + s.rib.phase) * s.turn * (i / (n - 1)) * (0.5 + 0.5 * speed);
    const { l, r } = offsets(pts, (i) => s.width[i] * (1 - Math.abs(turnAt(i))));
    const e0 = l[n - 1], e1 = r[n - 1], dir = norm(vsub(pts[n - 1], pts[n - 2]));
    const shape = (dx: number, dy: number, col: string) => {
      ctx.save(); ctx.translate(dx, dy);
      ctx.fillStyle = col;
      ctx.beginPath();
      smoothOpen(ctx, l, true);
      for (let k = 0; k < s.teeth; k++) {
        const a = (k + 0.4) / s.teeth, b = (k + 1) / s.teeth, len = s.tear * (0.7 + 0.45 * Math.sin(k * 2.4 + s.rib.phase));
        ctx.lineTo(lerp(e0.x, e1.x, a) + dir.x * len, lerp(e0.y, e1.y, a) + dir.y * len);
        if (k < s.teeth - 1) ctx.lineTo(lerp(e0.x, e1.x, b) - dir.x, lerp(e0.y, e1.y, b) - dir.y);
      }
      smoothOpen(ctx, r.slice().reverse(), false);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    };
    shape(0.25, 0.6, under);
    shape(0, 0, face);
    ctx.lineCap = 'round';
    const a0 = ctx.globalAlpha;
    ctx.globalAlpha = a0 * 0.75;
    line(ctx, pts.slice(1, n - 1).map((p, i) => mid(p, r[i + 1], 0.35)), under, 0.7); // one long fold
    // light on whichever edge is uppermost
    const up = l[3].y < r[3].y ? l : r;
    ctx.globalAlpha = a0 * 0.7;
    line(ctx, up.slice(0, n - 1), hi, 0.45);
    ctx.globalAlpha = a0;
  }

  /** The turban's loose end, hanging behind the shoulder. */
  private drawTurbanEnd(ctx: CanvasRenderingContext2D, ix: number, iy: number, flash: string | null) {
    const p = LOOKS.veer, pts = this.hair.pts.map((q) => ({ x: q.x + ix, y: q.y + iy })), n = pts.length;
    const { l, r } = offsets(pts, (i) => 0.9 + 0.85 * Math.sin((Math.PI / 2) * Math.min(1, i / 3)));
    ctx.fillStyle = flash ?? p.turbanShade;
    ctx.beginPath(); smoothOpen(ctx, l, true); smoothOpen(ctx, r.slice().reverse(), false); ctx.closePath(); ctx.fill();
    if (!flash) { ctx.lineCap = 'round'; line(ctx, pts.slice(0, n - 1), p.turban, 1.1); line(ctx, [l[n - 1], r[n - 1]], p.border, 0.7); }
  }

  /** A plait: lobes laid over one another, a gold tie, and the loose end. */
  private drawBraid(ctx: CanvasRenderingContext2D, ix: number, iy: number, flash: string | null) {
    const p = LOOKS.ira, pts = this.hair.pts.map((q) => ({ x: q.x + ix, y: q.y + iy })), n = pts.length;
    const tie = n - 3;
    const last = pts[n - 1], d1 = norm(vsub(last, pts[tie]));
    fillWith(ctx, flash ?? p.hair, () => tuft(ctx, pts[tie], Math.atan2(d1.y, d1.x), 6.8, 2.9, 0.12));
    for (let i = tie - 1; i >= 0; i--) {
      const a = pts[i], b = pts[i + 1], d = norm(vsub(b, a)), nn = { x: -d.y, y: d.x }, w = 1.75 - 0.55 * (i / tie), ang = Math.atan2(d.y, d.x);
      for (const s of [-1, 1]) {
        const q = vadd(mid(a, b, s > 0 ? 0.25 : 0.75), vmul(nn, s * w * 0.42));
        fillWith(ctx, flash ?? p.hair, () => ellipse(ctx, q.x, q.y, 1.75, w * 0.82, ang - s * 0.55));
        if (!flash) { ctx.lineCap = 'round'; line(ctx, [vadd(q, vmul(d, -0.9)), vadd(q, vmul(nn, s * w * 0.45)), vadd(q, vmul(d, 0.7))], p.hairHi, 0.32); }
      }
    }
    if (!flash) { const a = pts[tie], d = norm(vsub(pts[tie + 1], a)); band(ctx, vsub(a, d), vadd(a, d), 0.5, 1.35, GOLD_TRIM, 1.0); }
  }

  // ───────────────────────── surface detail (only what still reads at game size)

  /** Boots bound with leather straps round the shaft and over the instep. */
  private straps(ctx: CanvasRenderingContext2D, p: Palette, kn: Vec, an: Vec, toe: Vec) {
    const fd = norm(vsub(toe, an)), dn = { x: -fd.y, y: fd.x };
    for (const k of [0.8, 0.9, 1]) band(ctx, kn, an, k, 1.5 * p.build, p.strap, 0.55);
    line(ctx, [vadd(an, vadd(vmul(fd, 2.3), vmul(dn, -0.35))), vadd(an, vmul(fd, 1.3)), vadd(an, vadd(vmul(fd, 0.9), vmul(dn, 1.3)))], p.strap, 0.55);
  }

  /** The open neck and its cord, the worked border from neck to hem, folds, the black waist wrap, the boot straps. */
  private drawBody(ctx: CanvasRenderingContext2D, j: Joints, p: Palette) {
    const { hip, spine, chest, neck, fLow, uLow, fUp, uUp } = j, w = this.look === 'veer' ? 1 : 0.84;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const a0 = ctx.globalAlpha;
    const th = norm(vsub(j.knF, j.hpF)), tn = { x: -th.y, y: th.x };
    // trousers: slouched folds at the knee and above the boot
    line(ctx, [vadd(j.hpF, vadd(vmul(th, 7.2), vmul(tn, -0.6))), vadd(j.knF, vmul(tn, 0.4))], p.trouserShade, 0.55);
    band(ctx, j.knF, j.anF, 0.46, 2.0 * p.build, p.trouserShade, 0.45);
    band(ctx, j.knF, j.anF, 0.62, 2.0 * p.build, p.trouserShade, 0.5);
    this.straps(ctx, p, j.knF, j.anF, j.toeF);

    // the skirt of the tunic: long folds, the frayed hem, the border down its opening
    const sk = skirt(j, 1, this.lag), h = sk.hem, top0 = sk.pts[0], top1 = sk.pts[sk.pts.length - 1];
    ctx.globalAlpha = a0 * 0.75;
    for (const [k, e] of [[0.42, 4], [0.64, 6], [0.84, 8]]) line(ctx, [mid(top0, top1, k), mid(mid(top0, top1, k), h[e], 0.85)], p.tunicShade, 0.5);
    line(ctx, h, p.tunicShade, 0.5);
    ctx.globalAlpha = a0;
    const inner = (v: Vec) => vadd(v, vmul(tn, 0.9));
    const bandTo = sk.front.map(inner);
    line(ctx, bandTo, p.border, 1.7);
    this.stitches(ctx, p, bandTo[0], bandTo[2], 5);

    // folds across the chest and at the back, light along the shoulder
    ctx.globalAlpha = a0 * 0.75;
    line(ctx, [P(chest, fUp, -0.6 * w, uUp, -2.6), P(spine, fLow, -0.4, uLow, 1.4), P(spine, fLow, 0.6, uLow, -0.4)], p.tunicShade, 0.5);
    line(ctx, [P(chest, fUp, -2.6 * w, uUp, -1.6), P(spine, fLow, -1.9 * w, uLow, 1.2), P(spine, fLow, -1.4 * w, uLow, -0.4)], p.tunicShade, 0.5);
    line(ctx, [P(neck, fUp, -1.6, uUp, 0.1), P(chest, fUp, -3.2 * w, uUp, 0.3)], p.tunicHi, 0.45);
    ctx.globalAlpha = a0;

    // the open neck: skin, a cord with one amber drop, the border along both sides of the V
    const v0 = P(neck, fUp, -0.5, uUp, 0.5), v1 = P(neck, fUp, 1.6 * w, uUp, 0.2), v2 = P(chest, fUp, 3.5 * w, uUp, -0.3), tip = P(chest, fUp, 2.7 * w, uUp, -2.8);
    polyFill(ctx, [v0, v1, v2, tip], p.skin);
    const drop = P(chest, fUp, 2.5 * w, uUp, -1.2), waist = P(spine, fLow, 2.4 * w, uLow, -0.9);
    line(ctx, [P(neck, fUp, 0.2, uUp, 0.2), P(chest, fUp, 1.7 * w, uUp, 0.1), drop], p.strap, 0.4);
    line(ctx, [v1, v2], p.skinShade, 0.4);
    fillWith(ctx, '#c4622c', () => ellipse(ctx, drop.x, drop.y + 0.3, 0.55, 0.8));
    line(ctx, [v0, mid(v0, tip, 0.55), tip, P(spine, fLow, 2.3 * w, uLow, 0.8), waist], p.border, 1.7);
    this.stitches(ctx, p, v0, tip, 4);
    this.stitches(ctx, p, tip, waist, 4);

    // the waist: a black cloth wound twice and knotted in front
    const sb = [P(hip, fLow, -3.4, uLow, 1.4), P(hip, fLow, 3.1, uLow, 1.1), P(hip, fLow, 2.9, uLow, 3.9), P(hip, fLow, -3.1, uLow, 4.2)];
    fillWith(ctx, p.sash, () => smoothClosed(ctx, sb, 0.35));
    line(ctx, [mid(sb[0], sb[3], 0.45), P(hip, fLow, 0, uLow, 2.2), mid(sb[1], sb[2], 0.55)], p.sashHi, 0.4);
    line(ctx, [mid(sb[0], sb[3], 0.72), P(hip, fLow, 0, uLow, 3.2), mid(sb[1], sb[2], 0.85)], p.sashHi, 0.35);
    const kt = P(hip, fLow, 1.5, uLow, 2.4), ka = Math.atan2(uLow.y, uLow.x);
    fillWith(ctx, p.sashShade, () => ellipse(ctx, kt.x, kt.y, 1.5, 1.05, ka));
    fillWith(ctx, p.sash, () => ellipse(ctx, kt.x + 0.1, kt.y - 0.2, 1.25, 0.8, ka));
    line(ctx, [P(kt, fLow, -0.4, uLow, 0.7), P(kt, fLow, 0.4, uLow, -0.5)], p.sashHi, 0.35);
  }

  /** The pattern worked into the border, as it reads from a distance: small pale marks. */
  private stitches(ctx: CanvasRenderingContext2D, p: Palette, a: Vec, b: Vec, n: number) {
    for (let i = 0; i < n; i++) { const q = mid(a, b, (i + 0.5) / n); fillWith(ctx, p.stitch, () => circle(ctx, q.x, q.y, 0.36)); }
  }

  /** Where the eyes sit: one in profile, two as the face turns to the viewer. */
  private eyes(yaw: number) {
    return [{ x: lerp(2.15, -1.35, yaw), y: lerp(-0.3, -0.25, yaw), a: 1 }, { x: lerp(3.5, 1.45, yaw), y: -0.25, a: clamp((yaw - 0.25) * 2, 0, 1) }];
  }

  private drawFace(ctx: CanvasRenderingContext2D, j: Joints, pose: Pose, p: Palette, chakra: number) {
    const yaw = pose.yaw, ira = this.look === 'ira';
    const blinking = this.blinkT > this.nextBlink && pose.eye !== 1;
    const open = pose.eye === 2 || blinking ? 0.08 : pose.eye === 1 ? 0.8 : pose.eye === 3 ? 0.35 : 1;
    ctx.save();
    toHead(ctx, j);
    ctx.lineCap = 'round';
    const a0 = ctx.globalAlpha;
    // the shaded side of the jaw, nose and mouth
    ctx.globalAlpha = a0 * 0.5;
    ctx.save();
    ctx.beginPath(); smoothClosed(ctx, shapeOf(FACE, yaw), 0.75); ctx.clip();
    fillWith(ctx, p.skinShade, () => ellipse(ctx, lerp(-1.4, 0, yaw), lerp(3.6, 4.6, yaw), 3.4, 1.5, -0.35 * (1 - yaw)));
    ctx.restore();
    ctx.globalAlpha = a0;
    const mx = lerp(2.95, 0.05, yaw);
    line(ctx, [{ x: mx - 0.75, y: 2.2 }, { x: mx, y: 2.28 }, { x: mx + 0.65, y: 2.1 }], ira ? '#7c3030' : '#5f3524', ira ? 0.55 : 0.42);
    if (yaw > 0.3) line(ctx, [{ x: 0.3, y: 0 }, { x: 0.55, y: 1.05 }, { x: -0.1, y: 1.2 }], p.skinShade, 0.4);
    for (const e of this.eyes(yaw)) {
      if (e.a < 0.05) continue;
      ctx.globalAlpha = a0 * e.a;
      const h = 0.62 * open;
      if (open > 0.2) {
        fillWith(ctx, '#f3e9d8', () => ellipse(ctx, e.x, e.y, 0.95, h, 0.06));
        const ix = e.x + lerp(0.3, 0.0, yaw);
        fillWith(ctx, chakra > 0.5 ? '#1c7f86' : '#2a1710', () => ellipse(ctx, ix, e.y, 0.46, Math.min(0.52, h)));
        fillWith(ctx, '#ffffff', () => circle(ctx, ix + 0.16, e.y - 0.18, 0.13));
      }
      line(ctx, [{ x: e.x - 1.1, y: e.y + 0.12 }, { x: e.x - 0.1, y: e.y - h - 0.05 }, { x: e.x + 1.0, y: e.y - 0.12 }], '#120b0a', ira ? 0.55 : 0.42); // kajal
      const s = yaw > 0.5 && e.x < 0 ? -1 : 1, fierce = pose.eye === 1 ? 0.4 : 0;
      line(ctx, [{ x: e.x - 1.15 * s, y: e.y - 1.4 - fierce * 0.4 }, { x: e.x, y: e.y - 1.65 + fierce * 0.3 }, { x: e.x + 1.1 * s, y: e.y - 1.25 + fierce }], p.hair, ira ? 0.45 : 0.62);
    }
    ctx.globalAlpha = a0;
    ctx.restore();
  }

  /** Between the hair and what is worn over it: the ear and its ring, or the shadow a hood throws on the face. */
  private drawUnderHeadwear(ctx: CanvasRenderingContext2D, j: Joints, yaw: number) {
    if (outfit.head === 'mask') return;
    const p = LOOKS[this.look];
    ctx.save();
    toHead(ctx, j);
    if (outfit.head === 'hood') {
      const g = ctx.createLinearGradient(lerp(-1, 0, yaw), -3.2, lerp(3.4, 0, yaw), 3.6);
      g.addColorStop(0, 'rgba(12,8,14,0.72)'); g.addColorStop(0.55, 'rgba(12,8,14,0.36)'); g.addColorStop(1, 'rgba(12,8,14,0.08)');
      ctx.fillStyle = g;
      ctx.beginPath(); smoothClosed(ctx, shapeOf(FACE, yaw), 0.75); ctx.fill();
      ctx.restore();
      return;
    }
    ctx.lineCap = 'round';
    const ex = lerp(-0.95, -2.95, yaw);
    fillWith(ctx, p.skin, () => ellipse(ctx, ex, 0.55, 0.75 * (1 - 0.4 * yaw), 1.15, -0.15));
    line(ctx, [{ x: ex + 0.2, y: 0.0 }, { x: ex - 0.15, y: 0.6 }, { x: ex + 0.1, y: 1.1 }], p.skinShade, 0.32);
    if (this.look === 'ira') fillWith(ctx, GOLD_TRIM, () => { circle(ctx, ex, 2.1, 0.5); ellipse(ctx, ex, 3.0, 0.85, 0.5); });
    else { ctx.strokeStyle = GOLD_TRIM; ctx.lineWidth = 0.42; ctx.beginPath(); ctx.arc(ex, 2.25, 0.65, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }

  /** Windings of the turban, folds of the mask or hood, and the chakra mark. */
  private drawHeadDetail(ctx: CanvasRenderingContext2D, j: Joints, yaw: number, chakra: number) {
    const p = LOOKS[this.look], wear = worn(), { neck, chest, fUp, uUp } = j, w = 0.35 + 0.65 * p.build;
    const fold = (pts: [number, number, number, number][], col: string, wd: number) => line(ctx, shapeOf(pts, yaw), col, wd);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (wear === 'hood') {
      line(ctx, [P(chest, fUp, 3.9 * w, uUp, -1.8), P(chest, fUp, 1.4 * w, uUp, -3.3), P(chest, fUp, -2.4 * w, uUp, -3.0)], p.wrapShade, 0.5); // the mantle's hem
      line(ctx, [P(neck, fUp, 0.6, uUp, 0.2), P(chest, fUp, 1.2 * w, uUp, -2.4)], p.wrapShade, 0.45);
    }
    if (wear === 'mask') line(ctx, [P(neck, fUp, -2.4 * w, uUp, 0.5), P(neck, fUp, 0, uUp, 0.1), P(neck, fUp, 2.6 * w, uUp, 0.4)], p.wrapShade, 0.5);
    ctx.save();
    toHead(ctx, j);
    if (wear === 'hood') {
      fold([[3.9, -2.7, 2.6, 3.2], [1.6, -2.9, 2.6, -2.0], [0.1, -1.4, 0.2, -3.3], [-0.2, 1.0, -2.5, -2.1], [0.6, 3.3, -3.0, 1.0], [2.2, 4.6, -1.9, 3.7]], p.wrapShade, 0.75); // the rim
      fold([[2.6, -4.2, 3.4, -3.6], [-0.4, -4.4, 0.2, -5.0], [-2.6, -2.0, -3.2, -3.4]], p.wrapShade, 0.45);
      fold([[-1.2, -5.8, -1.0, -6.2], [-4.2, -3.4, -3.6, -3.8], [-4.2, 0.6, -3.9, 0.8]], p.wrapShade, 0.45);
      fold([[3.9, -4.6, 3.0, -5.6], [1.6, -6.5, -0.2, -6.8], [-1.6, -6.7, -3.0, -5.4]], p.wrapHi, 0.4);
    } else {
      fold([[4.0, -3.5, 4.0, -3.4], [1.2, -4.3, 0.6, -4.0], [-2.8, -2.7, -2.4, -3.0], [-4.6, -1.6, -3.6, -2.0]], p.turbanShade, 0.55);
      fold([[4.0, -5.0, 4.1, -4.9], [0.8, -5.7, 0.4, -5.4], [-3.0, -5.0, -2.6, -4.8], [-5.3, -3.7, -4.4, -3.8]], p.turbanShade, 0.55);
      fold([[2.8, -6.5, 2.8, -6.5], [-0.6, -6.7, -0.2, -6.6], [-4.0, -6.2, -3.4, -6.0]], p.turbanShade, 0.5);
      fold([[1.5, -2.9, 1.2, -2.9], [2.5, -4.8, 1.6, -4.8], [1.0, -7.1, 0.4, -7.0]], p.turbanShade, 0.5); // where one winding crosses the rest
      fold([[3.3, -4.4, 3.3, -4.3], [0.8, -5.0, 0.6, -4.7], [-2.4, -3.9, -2.2, -3.9]], p.turbanHi, 0.5);
      fold([[2.2, -6.0, 2.4, -5.9], [-0.6, -6.2, -0.4, -6.0], [-3.0, -5.7, -2.8, -5.4]], p.turbanHi, 0.45);
    }
    if (wear === 'mask') {
      fold([[3.4, 0.35, 3.0, 0.75], [0.8, 0.8, 0.0, 0.8], [-2.2, 0.25, -3.0, 0.35]], p.wrapHi, 0.4); // its upper edge
      fold([[3.9, 1.6, 2.6, 1.8], [1.6, 1.7, 0.2, 2.2], [-1.6, 1.0, -2.6, 1.2]], p.wrapShade, 0.45);
      fold([[3.4, 3.0, 1.6, 3.4], [1.4, 3.0, 0.0, 3.5], [-1.6, 2.2, -2.2, 2.6]], p.wrapShade, 0.45);
    }
    // the mark on the brow: gold or red at rest, alight when the chakra is awake
    const bx = lerp(2.75, 0.1, yaw), by = lerp(-1.75, -1.8, yaw);
    fillWith(ctx, chakra > 0.1 ? CHAKRA : this.look === 'ira' ? GOLD_TRIM : '#b2331c', () => ellipse(ctx, bx, by, 0.34, 0.62, -0.15 * (1 - yaw)));
    if (chakra > 0.05) {
      ctx.globalCompositeOperation = 'lighter';
      const r = 4.2, g = ctx.createRadialGradient(bx, by, 0.1, bx, by, r);
      g.addColorStop(0, `rgba(95,227,224,${0.55 * chakra})`); g.addColorStop(1, 'rgba(60,170,200,0)');
      ctx.fillStyle = g; ctx.fillRect(bx - r, by - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  private drawArmDetail(ctx: CanvasRenderingContext2D, j: Joints, pose: Pose, p: Palette) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const b = p.build, a0 = ctx.globalAlpha;
    const cuffs = () => { // folds at the elbow, the bound cuff, one bronze ring at the wrist
      const u = norm(vsub(j.elF, j.shF)), un = { x: -u.y, y: u.x }, d = norm(vsub(j.haF, j.elF)), n = { x: -d.y, y: d.x };
      ctx.globalAlpha = a0 * 0.8;
      line(ctx, [vadd(j.elF, vadd(vmul(u, -2.4), vmul(un, 1.4 * b))), vadd(j.elF, vadd(vmul(u, -0.9), vmul(un, -0.2)))], p.tunicShade, 0.5);
      line(ctx, [vadd(j.elF, vmul(n, 1.4 * b)), vadd(j.elF, vadd(vmul(d, 1.8), vmul(n, -0.3)))], p.tunicShade, 0.5);
      line(ctx, [vadd(j.elF, vadd(vmul(d, 3.0), vmul(n, 1.2 * b))), vadd(j.elF, vadd(vmul(d, 4.6), vmul(n, 0.1)))], p.tunicShade, 0.45);
      if (outfit.head === 'hood') band(ctx, j.shF, j.elF, 0.6, 2.5 * b, p.wrapShade, 0.5);
      ctx.globalAlpha = a0;
      band(ctx, j.elF, j.haF, 0.79, 1.6 * b, p.border, 0.95);
      band(ctx, j.elF, j.haF, 0.94, 1.15 * b, GOLD_TRIM, 0.6);
    };
    cuffs();
    // hilt held up at the cheek: hands and forearm are nearer to us than the face
    if ((j.blade ?? 'hand') === 'hand' && j.haF.y < j.shF.y && Math.hypot(j.haF.x - j.neck.x, j.haF.y - j.neck.y) < 8) {
      const gd = norm(vsub(j.swordBase, j.pommel)), gn = { x: -gd.y, y: gd.x };
      const fist = (h: Vec, col: string) => {
        fillWith(ctx, col, () => capsule(ctx, vadd(h, vmul(gn, -0.75)), vadd(h, vmul(gn, 0.95)), 1.1, 1.25));
        line(ctx, [vadd(h, vadd(vmul(gn, -0.9), vmul(gd, 0.25))), vadd(h, vadd(vmul(gn, 1.1), vmul(gd, 0.25)))], p.skinShade, 0.4);
      };
      blade(ctx, j, pose.edge);
      if (pose.two > 0.5) {
        fillWith(ctx, p.skinFar, () => capsule(ctx, mid(j.elB, j.haB, 0.6), j.haB, 1.2, 0.95));
        fillWith(ctx, p.tunicFar, () => capsule(ctx, mid(j.elB, j.haB, 0.35), mid(j.elB, j.haB, 0.8), 1.9 * b, 1.5 * b));
      }
      swordArm(ctx, j, (c) => c, p);
      cuffs();
      if (pose.two > 0.5) fist(j.haB, p.skinFar);
      fist(j.haF, p.skin);
    }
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

/** Flat single-colour silhouette (afterimages). Painted whole first, so overlapping limbs do not show through. */
let ghost: CanvasRenderingContext2D | null = null;
let veil: CanvasRenderingContext2D | null = null;
export function drawSolid(ctx: CanvasRenderingContext2D, j: Joints, x: number, y: number, facing: number, color: string, edge = 1, look: Look = 'veer', yaw = 0) {
  const tone: Tone = () => color, p = LOOKS[look];
  const m = ctx.getTransform(), s = Math.hypot(m.a, m.b);
  const X0 = Math.floor(m.a * (x - 70) + m.e), Y0 = Math.floor(m.d * (y - 80) + m.f);
  const W = Math.ceil(140 * s) + 2, H = Math.ceil(96 * s) + 2;
  if (W > 4096 || H > 4096) return;
  ghost ??= document.createElement('canvas').getContext('2d')!;
  if (ghost.canvas.width < W || ghost.canvas.height < H) { ghost.canvas.width = Math.max(W, ghost.canvas.width); ghost.canvas.height = Math.max(H, ghost.canvas.height); }
  const c = ghost;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, W, H);
  c.setTransform(m.a, m.b, m.c, m.d, m.e - X0, m.f - Y0);
  c.translate(x, y);
  c.scale(facing, 1);
  scabbard(c, j, j.blade === 'belt', color);
  farLimbs(c, j, tone, p, 0);
  trousers(c, tone, color, color, j.hpF, j.knF, j.anF, j.toeF, j.tdF, p.build);
  polyFill(c, skirt(j, 1, 0).pts, color);
  tunicTop(c, j, color, look);
  headShape(c, j, tone, p, yaw);
  hairShape(c, j, tone, look, yaw);
  headwear(c, j, tone, p, yaw);
  swordArm(c, j, tone, p);
  if (j.blade !== 'belt') { c.fillStyle = color; bladeShape(c, j, edge, 0, 1); }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(c.canvas, 0, 0, W, H, X0, Y0, W, H);
  ctx.restore();
}
