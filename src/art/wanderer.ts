import type { Joints } from '../character/skeleton';
import type { Vec } from '../core/math';
import { drawFlames, glow } from '../render/fire';
import { Img, Pic, drawPic, loadPictures, tint } from './pictures';

/**
 * Veer as "the Wanderer": painted cutout parts (src/art/wanderer/*.webp, cut from the art sheets) pinned to the
 * skeleton's bones, the way Spine or Rive put a character together.
 *
 * Each part keeps two points of its own picture, in pixels: `p`, the joint it hangs from (placed on the bone's
 * first joint), and `e`, a point along the bone (turned to point down the bone). `ppu` is the picture's pixels per
 * skeleton unit. A limb is stretched along its bone to the bone's real length; across the bone it keeps its
 * drawn width (times `sq`). Pictures are drawn from a halved copy when they would be shrunk a lot, so they stay
 * smooth at game size.
 */
export type PartName =
  | 'neck' | 'chest' | 'cloak' | 'cloakTail' | 'belt' | 'skirtFront' | 'skirtBack' | 'sashLong'
  | 'sleeve' | 'forearm' | 'thigh' | 'shin' | 'foot'
  | 'hNeutral' | 'hFierce' | 'hShout' | 'hHurt' | 'hBlink' | 'hTired' | 'hSmile' | 'hSurprised' | 'hKo' | 'hSmear'
  | 'fistBack' | 'fistPalm' | 'grip' | 'grip2' | 'open' | 'palm' | 'mudra' | 'claw'
  | 'talwar' | 'scabbard' | 'sheathed';

interface Def { p: [number, number]; e: [number, number]; ppu: number; sq?: number; /** rows above this are left out */ top?: number; /** and below this */ bottom?: number; /** a hand: where the wrist is */ w?: [number, number] }
const BODY = 17.5, HEAD = 24, HAND = 37;
const head = (): Def => ({ p: [118, 128], e: [118, 20], ppu: HEAD });
/**
 * A hand hangs from its wrist, fingers down. `p` is what it holds a thing with (the middle of the closed fingers). Its
 * own wrist wrapping is left out: the forearm has one, and is drawn over the cut.
 */
const hand = (px: number, py: number, wx: number, wy = 104): Def => ({ p: [px, py], e: [px, py - 100], ppu: HAND, top: 110, w: [wx, wy] });
export const PARTS: Record<PartName, Def> = {
  neck: { p: [66, 100], e: [70, 20], ppu: BODY },
  chest: { p: [116, 262], e: [128, 32], ppu: BODY, sq: 0.68 },
  cloak: { p: [120, 30], e: [120, 300], ppu: 13.5, sq: 0.68 },
  // the cloak in profile (the sheet's side view): what we see of it on a hero seen from the side
  cloakTail: { p: [46, 8], e: [46, 340], ppu: 12.2, sq: 1.3 },
  belt: { p: [100, 40], e: [100, 0], ppu: BODY, sq: 0.74 },
  skirtFront: { p: [90, 10], e: [90, 165], ppu: BODY, sq: 0.7 },
  skirtBack: { p: [88, 10], e: [88, 165], ppu: BODY, sq: 0.7 },
  sashLong: { p: [31, 12], e: [29, 212], ppu: BODY },
  sleeve: { p: [59, 40], e: [35, 181], ppu: BODY, sq: 0.8 },
  forearm: { p: [52, 38], e: [48, 270], ppu: BODY, sq: 0.88, top: 172, bottom: 277 }, // only its wrist wrapping: the arm itself is drawn (`limb`)
  thigh: { p: [58, 52], e: [44, 226], ppu: BODY, sq: 0.85 },
  // pinned low in the pad of the trousers and cut above it: the knee is the thigh's, and the boot comes up close under it
  shin: { p: [51, 96], e: [45, 262], ppu: BODY, sq: 0.85, top: 66 },
  foot: { p: [36, 27], e: [120, 27], ppu: 28 },
  hNeutral: head(), hFierce: head(), hShout: head(), hHurt: head(), hBlink: head(), hTired: head(),
  hSmile: head(), hSurprised: head(), hKo: { p: [126, 128], e: [126, 20], ppu: HEAD }, hSmear: { p: [130, 128], e: [130, 20], ppu: HEAD },
  // which hand each one is, hanging down: fistBack and open are a left hand's back, the others a right hand's palm
  fistBack: hand(65, 186, 75), fistPalm: hand(65, 186, 75), grip: hand(65, 188, 75), grip2: hand(62, 186, 80, 108),
  open: hand(80, 176, 86), palm: hand(92, 176, 98), mudra: hand(55, 175, 66), claw: hand(78, 170, 104, 110),
  // held close up under the guard
  talwar: { p: [112, 62], e: [712, 22], ppu: 20, sq: 0.75 },
  scabbard: { p: [10, 42], e: [495, 18], ppu: 17, sq: 0.6 },
  sheathed: { p: [172, 60], e: [650, 45], ppu: 17, sq: 0.62 },
};

// ───────────────────────────────── the pictures
const near = new Map<PartName, Pic>(), far = new Map<PartName, Pic>(), flashes = new Map<string, Map<PartName, Pic>>();
const NAMES = Object.keys(PARTS) as PartName[];
let loaded = 0;
/** True once every picture has arrived (until then the old drawing stands in). */
export const wandererReady = () => loaded >= NAMES.length;
const FAR = 'rgba(24,18,40,0.34)';
function take(n: PartName, im: Img, farIm?: Img) {
  if (!near.has(n)) loaded++;
  near.set(n, { base: im }); far.set(n, { base: farIm ?? tint(im, FAR, 'atop') });
}
/** Hands the pictures over (the game loads them itself; a test can pass its own, and a ready-made far set). */
export function setWandererImages(nearImgs: Partial<Record<PartName, Img>>, farImgs?: Partial<Record<PartName, Img>>) {
  for (const [k, v] of Object.entries(nearImgs) as [PartName, Img][]) take(k, v, farImgs?.[k]);
}
loadPictures(NAMES, (n) => new URL(`./wanderer/${n}.webp`, import.meta.url).href, (n, im) => take(n, im));
function pictureOf(n: PartName, side: 'near' | 'far', flash: string | null): Pic | undefined {
  if (flash) {
    let m = flashes.get(flash);
    if (!m) flashes.set(flash, (m = new Map()));
    let s = m.get(n);
    const b = near.get(n);
    if (!s && b) m.set(n, (s = { base: tint(b.base, flash, 'inside') }));
    return s;
  }
  return (side === 'far' ? far : near).get(n);
}

// ───────────────────────────────── placing them
interface Look { side?: 'near' | 'far'; flash?: string | null }
/** draws the picture with its point `p` at the origin, already turned and scaled by the caller */
function paint(g: CanvasRenderingContext2D, n: PartName, lk: Look) {
  const s = pictureOf(n, lk.side ?? 'near', lk.flash ?? null);
  if (!s) return;
  const d = PARTS[n];
  g.translate(-d.p[0], -d.p[1]);
  if (d.top || d.bottom) drawPic(g, s, 0, d.top ?? 0, s.base.width, (d.bottom ?? s.base.height) - (d.top ?? 0));
  else drawPic(g, s);
}
/** A part along the bone from `a` to `b`; `stretch` 0..1 how far it follows the bone's length; `flip` mirrors it across the bone. */
export function onBone(g: CanvasRenderingContext2D, n: PartName, a: Vec, b: Vec, lk: Look = {}, stretch = 1, flip = false, size = 1) {
  const d = PARTS[n], ix = d.e[0] - d.p[0], iy = d.e[1] - d.p[1], il = Math.hypot(ix, iy);
  const L = Math.hypot(b.x - a.x, b.y - a.y), base = size / d.ppu;
  const along = base + (L / il - base) * stretch, across = base * (d.sq ?? 1);
  g.save();
  g.translate(a.x, a.y);
  g.rotate(Math.atan2(b.y - a.y, b.x - a.x));
  g.scale(along, flip ? -across : across);
  g.rotate(-Math.atan2(iy, ix));
  paint(g, n, lk);
  g.restore();
}
/**
 * A part bent along a chain of points (skeleton units, starting at the part's joint `p` and running the way its
 * bone runs, down for a cloak, up for a chest): drawn in strips across its length, each laid along the chain where
 * it falls.
 */
export function alongChain(g: CanvasRenderingContext2D, n: PartName, chain: Vec[], lk: Look = {}, width = 1, strips = 14, flare = 0) {
  const s = pictureOf(n, lk.side ?? 'near', lk.flash ?? null);
  if (!s || chain.length < 2) return;
  const d = PARTS[n], H = s.base.height, W = s.base.width, across = ((d.sq ?? 1) * width) / d.ppu, dir = Math.sign(d.e[1] - d.p[1]) || 1;
  // lengths along the chain
  const acc = [0];
  for (let i = 1; i < chain.length; i++) acc.push(acc[i - 1] + Math.hypot(chain[i].x - chain[i - 1].x, chain[i].y - chain[i - 1].y));
  const at = (len: number): Vec => {
    if (len <= 0) { // above the top of the chain: carry on up its first link
      const a = chain[0], b = chain[1], l = acc[1] || 1;
      return { x: a.x + ((b.x - a.x) * len) / l, y: a.y + ((b.y - a.y) * len) / l };
    }
    let i = 1;
    while (i < chain.length - 1 && acc[i] < len) i++;
    const a = chain[i - 1], b = chain[i], l = acc[i] - acc[i - 1] || 1, k = (len - acc[i - 1]) / l;
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  };
  // a net of quads: the two edges are carried round each bend together, so the cloth never splits at the hem
  const step = H / strips, mid = d.p[0], L: Vec[] = [], R: Vec[] = [];
  for (let k = 0; k <= strips; k++) {
    const y = k * step, u = ((y - d.p[1]) * dir) / d.ppu, e = (step * 0.75) / d.ppu, A = at(u - e * dir), B = at(u + e * dir), C = at(u);
    const l = Math.hypot(B.x - A.x, B.y - A.y) || 1e-6, nx = -(B.y - A.y) / l, ny = (B.x - A.x) / l; // (across, towards the picture's left)
    const fy = Math.max(0, (y - d.p[1]) / (H - d.p[1])), w = across * (1 + flare * fy * Math.sqrt(fy)); // (the hem opens out most)
    L.push({ x: C.x + nx * mid * w, y: C.y + ny * mid * w });
    R.push({ x: C.x - nx * (W - mid) * w, y: C.y - ny * (W - mid) * w });
  }
  const tri = (p0: Vec, p1: Vec, p2: Vec, q0: Vec, q1: Vec, q2: Vec, y0: number, clip: Vec[]) => { // picture triangle p on to q
    const D = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y);
    const ma = ((q1.x - q0.x) * (p2.y - p0.y) - (q2.x - q0.x) * (p1.y - p0.y)) / D, mb = ((q1.y - q0.y) * (p2.y - p0.y) - (q2.y - q0.y) * (p1.y - p0.y)) / D;
    const mc = ((q2.x - q0.x) * (p1.x - p0.x) - (q1.x - q0.x) * (p2.x - p0.x)) / D, md = ((q2.y - q0.y) * (p1.x - p0.x) - (q1.y - q0.y) * (p2.x - p0.x)) / D;
    g.save();
    g.beginPath();
    for (const q of clip) g.lineTo(q.x, q.y);
    g.closePath(); g.clip();
    g.transform(ma, mb, mc, md, q0.x - ma * p0.x - mc * p0.y, q0.y - mb * p0.x - md * p0.y);
    const top = Math.max(0, y0 - 6);
    drawPic(g, s, 0, top, W, Math.min(H, y0 + step + 6) - top);
    g.restore();
  };
  for (let k = 0; k < strips; k++) {
    const y0 = k * step, y1 = y0 + step, a = { x: 0, y: y0 }, b = { x: W, y: y0 }, c = { x: W, y: y1 }, e = { x: 0, y: y1 };
    // the first half is laid under the whole quad and a little way on under the next one, so no seam shows
    const on = (u: Vec, v: Vec): Vec => { const l = Math.hypot(v.x - u.x, v.y - u.y) || 1; return { x: v.x + ((v.x - u.x) / l) * 0.4, y: v.y + ((v.y - u.y) / l) * 0.4 }; };
    const l1 = on(L[k], L[k + 1]), r1 = on(R[k], R[k + 1]);
    tri(a, b, c, L[k], R[k], R[k + 1], y0, [L[k], R[k], r1, l1]);
    tri(a, c, e, L[k], R[k + 1], L[k + 1], y0, [L[k], r1, l1]);
  }
}
/** A rigid part at `at`, its bone pointing at angle `ang`. */
export function atAngle(g: CanvasRenderingContext2D, n: PartName, at: Vec, ang: number, lk: Look = {}, size = 1, flip = false) {
  onBone(g, n, at, { x: at.x + Math.cos(ang), y: at.y + Math.sin(ang) }, lk, 0, flip, size);
}

// ───────────────────────────────── arms and hands
/** A hand in its place: which picture, mirrored or not, and the way its wrist lies from what it holds. */
interface Held { n: PartName; at: Vec; a: number; flip: boolean; size: number }
/** the most a wrist bends to the side */
const BEND = 0.7;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/**
 * A fist closed round a hilt (or a pipe) that points along `dir`. The fingers go across the hilt, thumb towards the
 * blade; the wrist gives as much as a wrist can, and the arm does the rest. He faces +x, so his near hand is the right
 * one: with the arm over the hilt we see its back, from under it the closed fingers. For the far hand the other way about.
 */
function hold(at: Vec, el: Vec, dir: number, side: 'near' | 'far'): Held {
  const E = ang(at, el);
  let across = dir - Math.PI / 2, dev = wrap(E - across);
  const over = Math.abs(dev) < 1.75;
  if (!over) { across += Math.PI; dev = wrap(E - across); }
  const back = over === (side === 'near');
  return { n: back ? 'fistBack' : side === 'near' ? 'grip' : 'grip2', at, a: E - clampN(dev, -BEND, BEND), flip: (side === 'near') === back, size: 1 };
}
/** A hand with nothing in it, in line with the arm. Thumbs go forward when it hangs. */
function free(at: Vec, el: Vec, side: 'near' | 'far', open: boolean, bend = 0): Held {
  return { n: side === 'near' ? (open ? 'open' : 'fistBack') : open ? 'palm' : 'fistPalm', at, a: ang(at, el) + bend, flip: true, size: 1 };
}
/** Where its wrist comes, for the forearm to end at. */
function wristOf(h: Held): Vec {
  const d = PARTS[h.n], [wx, wy] = d.w!, k = h.size / d.ppu, u = { x: Math.cos(h.a), y: Math.sin(h.a) }, up = (d.p[1] - wy) * k, side = (wx - d.p[0]) * k * (h.flip ? -1 : 1);
  return { x: h.at.x + u.x * up - u.y * side, y: h.at.y + u.y * up + u.x * side };
}
/** ink, skin, and the skin in shade */
const ARM = { near: ['#1c120a', '#d19366', '#b87a54'], far: ['#1a1115', '#92664f', '#7f5646'] };
/**
 * The bare arm, shoulder to wrist: one tapering shape bent round the elbow, so there is no joint to see. (The sheet's
 * arm is two pictures with a ball for an elbow; however they are laid, the ball shows as a lump.)
 */
function limb(g: CanvasRenderingContext2D, sh: Vec, el: Vec, w: Vec, lk: Look) {
  const N = 9, up = ang(el, sh), fw = ang(el, w), cut = Math.min(1.9, Math.hypot(w.x - el.x, w.y - el.y) * 0.45);
  const a = { x: el.x + Math.cos(up) * cut, y: el.y + Math.sin(up) * cut }, b = { x: el.x + Math.cos(fw) * cut, y: el.y + Math.sin(fw) * cut };
  const pts: { x: number; y: number; r: number }[] = [{ ...sh, r: 1.55 }];
  for (let i = 0; i <= N; i++) { // round the bend; a touch fuller just below the elbow, as a forearm is
    const k = i / N, m = 1 - k;
    pts.push({ x: m * m * a.x + 2 * m * k * el.x + k * k * b.x, y: m * m * a.y + 2 * m * k * el.y + k * k * b.y, r: 1.4 + 0.1 * Math.abs(2 * k - 1) });
  }
  for (const k of [0.35, 0.7, 1]) pts.push({ x: b.x + (w.x - b.x) * k, y: b.y + (w.y - b.y) * k, r: 1.5 + 0.06 * Math.sin(k * 3) - 0.38 * k * k });
  const run = (col: string, grow: number, dx = 0, dy = 0) => {
    g.strokeStyle = lk.flash ?? col; g.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      g.lineWidth = Math.max(0.2, p.r + q.r + grow * 2); // (the mean of the two, twice)
      g.beginPath(); g.moveTo(p.x + dx, p.y + dy); g.lineTo(q.x + dx, q.y + dy); g.stroke();
    }
  };
  const [ink, skin, shade] = ARM[lk.side === 'far' ? 'far' : 'near'];
  run(ink, 0.2);
  if (lk.flash) return;
  run(shade, 0);
  // the light comes from above and in front: the shade is left along the under side
  const lx = 0.12, ly = -0.29;
  run(skin, -0.3, lx, ly);
}
/** Hand and wrist wrapping, over the end of the arm. */
function wristAndHand(g: CanvasRenderingContext2D, el: Vec, h: Held, lk: Look) {
  atAngle(g, h.n, h.at, h.a, lk, h.size, h.flip);
  onBone(g, 'forearm', el, wristOf(h), lk);
}

// ───────────────────────────────── the whole figure
export type WFace = 'neutral' | 'fierce' | 'shout' | 'hurt' | 'blink' | 'tired' | 'smile' | 'surprised' | 'ko' | 'smear';
const FACE: Record<WFace, PartName> = {
  neutral: 'hNeutral', fierce: 'hFierce', shout: 'hShout', hurt: 'hHurt', blink: 'hBlink', tired: 'hTired',
  smile: 'hSmile', surprised: 'hSurprised', ko: 'hKo', smear: 'hSmear',
};
export interface WOpts {
  face?: WFace;
  /** where the sword is: in the hand, running in or out of the scabbard, or sheathed */
  sword?: 'hand' | 'slot' | 'belt' | 'none';
  edge?: number;
  /** both hands on the hilt */
  two?: boolean;
  flash?: string | null;
  /** velocity in his own frame (+x = the way he faces), px/s, for the cloak */
  vx?: number; vy?: number;
  t?: number;
  /** the scabbard: mouth and the way it points */
  scab?: { mouth: Vec; d: Vec };
  /** the cloak's cloth chain (his own frame, from the back of the neck down), when it is simulated */
  cape?: Vec[];
  /** in the air: the free hand is spread for balance */
  air?: boolean;
  /** hanging on a wall in front of him: the far hand is hooked into it */
  wall?: boolean;
  /** the head is turned to look behind him */
  lookBack?: boolean;
  /** both hands together in a sign, or on the blowpipe */
  sign?: Joints['sign'];
  /** when the sword is not in the hand, where it is drawn (base to tip) */
  bladeAt?: { base: Vec; tip: Vec };
}
const ang = (a: Vec, b: Vec) => Math.atan2(b.y - a.y, b.x - a.x);
const add = (a: Vec, b: Vec, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Draws the Wanderer on the skeleton's joints (skeleton units, facing +x). */
export function drawWanderer(g: CanvasRenderingContext2D, j: Joints, o: WOpts = {}) {
  const flash = o.flash ?? null, nearL: Look = { flash }, farL: Look = { side: 'far', flash };
  const t = o.t ?? 0, vx = o.vx ?? 0, vy = o.vy ?? 0;
  const down = Math.atan2(-j.uUp.y, -j.uUp.x); // down the back
  const sword = o.sword ?? 'hand';
  const pushing = sword === 'belt' && o.face === 'fierce'; // a spell going out: the palms are open

  // the cloak, behind everything: it trails when he runs and lifts when he falls
  const trail = clampN(vx * 0.0045, -0.3, 0.95) + clampN(vy * 0.0022, -0.35, 0.7) + Math.sin(t * 3.3) * 0.05;
  // the cloak opens out as it catches the air: running, and most of all falling
  const flare = Math.min(0.55, Math.abs(vx) / 330) + Math.min(0.35, Math.abs(vy) / 1100);
  if (o.cape && o.cape.length > 2) alongChain(g, 'cloakTail', o.cape, nearL, 1, 18, flare);
  else atAngle(g, 'cloak', add(add(j.neck, j.fUp, -2.2), j.uUp, 0.9), down + 0.14 + trail, nearL);
  // the scabbard at the far hip
  if (o.scab) {
    const { mouth, d } = o.scab;
    if (sword === 'belt') onBone(g, 'sheathed', mouth, add(mouth, d), nearL, 0, false);
    else onBone(g, 'scabbard', mouth, add(mouth, d), nearL, 0, false);
  }
  // a blade on its way in or out of the scabbard
  if (sword === 'slot' && o.bladeAt) onBone(g, 'talwar', o.bladeAt.base, o.bladeAt.tip, nearL, 1, (o.edge ?? 1) < 0);
  // far arm
  const pipeAt = o.sign?.id === 'pipe', along = pipeAt ? o.sign!.ang ?? 0 : sword === 'slot' && o.bladeAt ? ang(o.bladeAt.base, o.bladeAt.tip) : ang(j.haF, j.swordTip);
  // (two hands on so short a hilt: the second closes up against the first)
  const second = add(j.haF, { x: Math.cos(along), y: Math.sin(along) }, -2.5);
  // (while it is still on its way to the hilt, or already off it, it is a free hand)
  const two = !!o.two && Math.hypot(second.x - j.haB.x, second.y - j.haB.y) < 3.4;
  const farHand: Held = pipeAt ? hold(j.haB, j.elB, along, 'far') : o.sign ? signHand(j, o.sign, 'far') : two ? hold(second, j.elB, along, 'far') : o.wall ? { n: 'claw', at: j.haB, a: ang(j.haB, j.elB) + 0.25, flip: true, size: 1 } : free(j.haB, j.elB, 'far', !!o.air || pushing);
  const nearHand: Held = pipeAt ? hold(j.haF, j.elF, along, 'near') : o.sign ? signHand(j, o.sign, 'near') : sword === 'belt' ? free(j.haF, j.elF, 'near', pushing) : hold(j.haF, j.elF, along, 'near');
  // the far arm is behind him; only a hand that holds something in front of him comes back out over it
  limb(g, j.shB, j.elB, wristOf(farHand), farL);
  onBone(g, 'sleeve', j.shB, j.elB, farL);
  wristAndHand(g, j.elB, farHand, farL);
  // far leg
  // shin and boot first, the thigh over them: the knee is the thigh's rounded end, the pad of the shin tucked under it
  onBone(g, 'foot', j.anB, j.toeB, farL, 0);
  onBone(g, 'shin', j.knB, j.anB, farL);
  onBone(g, 'thigh', j.hpB, j.knB, farL);
  // the back of the tunic's skirt, the near leg, its front
  const hang = (kn: Vec, hp: Vec) => Math.PI / 2 + (ang(hp, kn) - Math.PI / 2) * 0.55;
  atAngle(g, 'skirtBack', add(j.hip, j.uLow, 0.6), hang(j.knB, j.hpB) + 0.05, farL);
  // shin and boot first, the thigh over them: the knee is the thigh's rounded end, the pad of the shin tucked under it
  onBone(g, 'foot', j.anF, j.toeF, nearL, 0);
  onBone(g, 'shin', j.knF, j.anF, nearL);
  onBone(g, 'thigh', j.hpF, j.knF, nearL);
  atAngle(g, 'skirtFront', add(add(j.hip, j.uLow, 0.6), j.fLow, 0.4), hang(j.knF, j.hpF), nearL);
  // the body, the belt over it, the neck and the head
  onBone(g, 'neck', j.neck, j.head, nearL, 0, o.lookBack);
  // the chest follows the spine's bend (hip, spine, chest, neck)
  alongChain(g, 'chest', [add(j.hip, j.uLow, -0.4), j.spine, j.chest, j.neck], nearL);
  onBone(g, 'belt', add(j.hip, j.uLow, 2.2), add(add(j.hip, j.uLow, 3.2), j.uLow, 1), nearL, 0);
  atAngle(g, FACE[o.face ?? 'neutral'], j.head, j.headRot - Math.PI / 2, nearL, 1, o.lookBack);
  // the sword in the hand, then the sword arm over it
  if (sword === 'hand') onBone(g, 'talwar', j.haF, j.swordTip, nearL, 1, (o.edge ?? 1) < 0);
  if (o.sign && !pipeAt) signLight(g, j, o.sign, 'far', flash, t);
  if (two || o.sign) wristAndHand(g, j.elB, farHand, farL);
  if (pipeAt) pipe(g, j, o.sign!, flash); // the far fist, the pipe over its palm, the near arm and fist over them
  limb(g, j.shF, j.elF, wristOf(nearHand), nearL);
  onBone(g, 'sleeve', j.shF, j.elF, nearL);
  wristAndHand(g, j.elF, nearHand, nearL);
  if (o.sign && !pipeAt) signLight(g, j, o.sign, 'near', flash, t);
}

/** The blowpipe: a length of old bamboo held in both fists, its mouthpiece towards him. `slide` 1 = up at his lips. */
function pipe(g: CanvasRenderingContext2D, j: Joints, s: NonNullable<Joints['sign']>, flash: string | null) {
  const m = { x: (j.haF.x + j.haB.x) / 2 + 0.2, y: (j.haF.y + j.haB.y) / 2 }, slide = s.slide ?? 0;
  const A = -12 + 3.6 * slide, B = A + 31;
  const bar = (col: string, x0: number, x1: number, r: number, y = 0) => { g.fillStyle = flash ?? col; g.beginPath(); g.roundRect(x0, y - r, x1 - x0, r * 2, Math.min(r, 0.7)); g.fill(); };
  g.save();
  g.translate(m.x, m.y - 0.2); g.rotate(s.ang ?? 0);
  bar('#1b120c', A - 0.45, B + 0.45, 1.36); // the ink line round it
  bar('#c79a48', A, B, 0.96);
  if (!flash) {
    bar('#8a6227', A, B, 0.34, 0.6); bar('#efd187', A + 0.6, B - 0.6, 0.18, -0.5);
    for (const x of [0.17, 0.43, 0.69]) { const q = A + 31 * x; bar('#1b120c', q - 0.6, q + 0.75, 1.5); bar('#d9b05c', q - 0.3, q + 0.45, 1.16); bar('#f3dc9c', q - 0.3, q + 0.45, 0.17, -0.66); }
    bar('#1b120c', B - 5.2, B - 2.2, 1.36); bar('#a8321f', B - 4.9, B - 2.5, 1.06); bar('#d85a3c', B - 4.9, B - 2.5, 0.2, -0.58); // red thread at the muzzle
    bar('#1b120c', B - 0.5, B + 0.4, 0.8);
  }
  g.restore();
}

/**
 * Signs of the hands (see character/mudra.ts for what each one means), in the painted hands: which hand picture,
 * which way its fingers point (0 = up, + = forward), and where it sits from the place between the two hands.
 */
interface Hand { n: PartName; a: number; x: number; y: number; flip?: boolean }
const SIGNS: Record<string, { near: Hand; far: Hand }> = {
  palms: { near: { n: 'open', a: 0.05, x: -0.4, y: 1.2, flip: true }, far: { n: 'palm', a: -0.05, x: 0.9, y: 1.2, flip: true } },
  lotus: { near: { n: 'open', a: -0.5, x: -1.0, y: 1.3, flip: true }, far: { n: 'palm', a: 0.55, x: 1.3, y: 1.3, flip: true } },
  heat: { near: { n: 'mudra', a: 0.05, x: -0.5, y: 1.0 }, far: { n: 'fistPalm', a: -0.1, x: 1.2, y: 0.8, flip: true } },
  flame: { near: { n: 'mudra', a: 0.35, x: -1.9, y: 1.4 }, far: { n: 'mudra', a: -0.35, x: 2.4, y: 1.4, flip: true } },
  knot: { near: { n: 'mudra', a: 0.3, x: -1.2, y: 1.2 }, far: { n: 'claw', a: -0.25, x: 1.4, y: 1.2, flip: true } },
  ward: { near: { n: 'open', a: 0.18, x: 0.2, y: 1.8, flip: true }, far: { n: 'palm', a: 0.12, x: 1.8, y: -0.4, flip: true } },
  bowl: { near: { n: 'claw', a: 1.05, x: -1.2, y: 1.6 }, far: { n: 'claw', a: 0.5, x: 0.6, y: 1.0 } },
};
const between = (j: Joints): Vec => ({ x: (j.haF.x + j.haB.x) / 2 + 0.2, y: (j.haF.y + j.haB.y) / 2 });
// the hand pictures hang fingers down from the wrist, so the wrist is the way the bone points
function signHand(j: Joints, s: NonNullable<Joints['sign']>, side: 'near' | 'far'): Held {
  const h = (SIGNS[s.id] ?? SIGNS.palms)[side];
  return { n: h.n, at: add(between(j), h), a: Math.PI / 2 + h.a, flip: !!h.flip, size: 1.1 };
}
/** the light of the sign: behind the hands, and on them */
function signLight(g: CanvasRenderingContext2D, j: Joints, s: NonNullable<Joints['sign']>, side: 'near' | 'far', flash: string | null, t: number) {
  if (flash) return;
  const m = between(j);
  const rgb = s.rgb ?? [95 + 160 * s.hot, 227 - 77 * s.hot, 224 - 176 * s.hot].map(Math.round).join(',');
  if (side === 'far') {
    glow(g, m.x, m.y - 1, 10 + 11 * s.glow, rgb, 0.3 + 0.6 * s.glow);
    if (s.id === 'flame') drawFlames(g, m.x + 0.2, m.y + 0.6, 2.8, 5.6, t, 1, 0.55 + 0.45 * s.glow);
  }
  if (side === 'near') {
    if (s.id === 'bowl' && s.hot > 0.5) drawFlames(g, m.x + 0.8, m.y - 0.6, 3.4, 5.8, t, 2, 0.5 + 0.5 * s.glow);
    g.save(); g.globalCompositeOperation = 'lighter'; glow(g, m.x, m.y - 1.2, 6, rgb, 0.35 * s.glow); g.restore(); // lit by what they are doing
  }
}
