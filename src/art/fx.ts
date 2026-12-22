import type { Vec } from '../core/math';
import { CustomFx } from '../render/fx';
import { Img, Pic, drawPic, loadPictures } from './pictures';

/**
 * Painted effects (src/art/fx/*.webp, cut from the effects sheet): sword smears, the thrust streak, landing dust.
 *
 * A smear is a crescent painted around some centre of its own (measured from the sheet: ARC). Laid on a swing, that
 * centre goes on the shoulder and the painted head at the sword.
 */
export type FxName = 'smear1' | 'smear2' | 'smear3' | 'thrust' | 'dust1' | 'dust2' | 'dust3';
export type SmearKind = 'smear1' | 'smear2' | 'smear3';
/** each smear's arc in its own picture: centre, angles of its tail and head, outer and inner radius (pixels) */
const ARC: Record<SmearKind, { cx: number; cy: number; tail: number; head: number; out: number; inn: number }> = {
  smear1: { cx: 224.4, cy: 21.1, tail: 2.8022, head: -0.3682, out: 211, inn: 67.6 },
  smear2: { cx: 154.3, cy: 45.9, tail: 2.5003, head: -0.2879, out: 201.8, inn: 82.3 },
  smear3: { cx: 143.7, cy: 137.8, tail: -2.5345, head: 0.7769, out: 158.3, inn: 47.8 },
};
const NAMES: FxName[] = ['smear1', 'smear2', 'smear3', 'thrust', 'dust1', 'dust2', 'dust3'];
const pics = new Map<FxName, Pic>();
/** True once every effect picture has arrived (until then the drawn-in-code effects stand in). */
export const fxReady = () => pics.size >= NAMES.length;
/** Hands the pictures over (the game loads them itself; tests pass their own). */
export function setFxImages(m: Partial<Record<FxName, Img>>) { for (const [k, v] of Object.entries(m) as [FxName, Img][]) pics.set(k, { base: v }); }
loadPictures(NAMES, (n) => new URL(`./fx/${n}.webp`, import.meta.url).href, (n, im) => pics.set(n, { base: im }));

export interface SwingSample { a: number; ro: number; ri: number; life: number }
/**
 * A painted smear along a swing: `pol` = the sword's samples around `piv` (oldest first): angle, the tip's and the
 * inner blade's distance. Its arc's centre goes on the shoulder and its head at the sword (mirrored for a swing the
 * other way), angle for angle as painted; only the radius is remapped, in thin wedges, so the painted outer edge
 * rides on the tip's path and the smear is as thick as `cover` of the blade. Only the part of the arc the sword has
 * swept shows.
 */
export function drawSmear(g: CanvasRenderingContext2D, kind: SmearKind, piv: Vec, pol: SwingSample[], cover = 0.45) {
  const P = pics.get(kind), S = ARC[kind], n = pol.length;
  if (!P || n < 2) return;
  const head = pol[n - 1], sweep = head.a - pol[0].a;
  if (Math.abs(sweep) < 0.05 || head.ro < 4) return;
  const dirG = Math.sign(sweep), flip = dirG !== Math.sign(S.head - S.tail), m = flip ? -1 : 1;
  const rot = head.a - m * S.head;
  // radius: painted outer edge -> the tip's distance; painted thickness -> `cover` of the blade (tip to 40% is ro - ri)
  const k = (cover * Math.max(3, head.ro - head.ri)) / 0.6 / (S.out - S.inn), b = head.ro - k * S.out;
  const rhoMid = (S.out + S.inn) / 2, c = (k * rhoMid + b) / rhoMid;
  g.save();
  // the swept wedge: from a little behind where this stretch of the swing began to a little past the sword
  const a0 = pol[0].a - dirG * 0.12, a1 = head.a + dirG * 0.4, R = head.ro * 1.6;
  g.beginPath();
  g.moveTo(piv.x, piv.y);
  for (let i = 0; i <= 10; i++) { const t = a0 + ((a1 - a0) * i) / 10; g.lineTo(piv.x + Math.cos(t) * R, piv.y + Math.sin(t) * R); }
  g.closePath();
  g.clip();
  const N = 34, lo = Math.min(a0, a1), hi = Math.max(a0, a1), half = Math.abs(S.head - S.tail) / (N - 3) / 2 + 0.004;
  for (let w = 0; w < N; w++) {
    // this wedge of the painting (extended past both painted ends, for the flecks), and where it lands
    const f0 = S.tail + ((S.head - S.tail) * (w - 1.5)) / (N - 3), f1 = S.tail + ((S.head - S.tail) * (w - 0.5)) / (N - 3), fm = (f0 + f1) / 2;
    const tm = rot + m * fm;
    if (tm < lo - 0.3 || tm > hi + 0.3) continue;
    g.save();
    g.translate(piv.x, piv.y);
    // this wedge's slice of the swing, bounded by rays from the shoulder (so neighbours meet without teeth)
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(tm - half) * R, Math.sin(tm - half) * R);
    g.lineTo(Math.cos(tm + half) * R, Math.sin(tm + half) * R);
    g.closePath();
    g.clip();
    g.rotate(tm);
    g.translate(b, 0);
    g.scale(k, c);
    g.rotate(-m * fm);
    g.scale(1, m);
    g.translate(-S.cx, -S.cy);
    drawPic(g, P);
    g.restore();
  }
  g.restore();
}

/** The painted thrust streak from `from` (its tail) to `to` (its point), `thick` world pixels across. */
export function drawThrust(g: CanvasRenderingContext2D, from: Vec, to: Vec, thick: number) {
  const P = pics.get('thrust');
  if (!P) return;
  const L = Math.hypot(to.x - from.x, to.y - from.y);
  if (L < 4) return;
  const W = P.base.width, H = P.base.height;
  g.save();
  g.translate(from.x, from.y);
  g.rotate(Math.atan2(to.y - from.y, to.x - from.x));
  g.scale(L / W, thick / H);
  g.translate(0, -H / 2);
  drawPic(g, P);
  g.restore();
}

/**
 * A puff of landing dust at (x, ground): the three painted frames in turn, spreading and thinning. `size` = the
 * first frame's width in world pixels; `dir` leans it one way (a dash or a skid), 0 = both ways.
 */
export function dust(list: { push(e: CustomFx): unknown }, x: number, ground: number, size: number, dir = 0) {
  if (!fxReady()) return false;
  const frames: FxName[] = ['dust1', 'dust2', 'dust3'], s = size / pics.get('dust1')!.base.width, life = 0.42;
  list.push(new CustomFx(life, (g, k) => {
    const i = k < 0.22 ? 0 : k < 0.52 ? 1 : 2, P = pics.get(frames[i])!, W = P.base.width, H = P.base.height;
    const grow = 1 + 0.25 * k, sx = s * grow * (dir < 0 ? -1 : 1), sy = s * (1 + 0.1 * k);
    g.save();
    g.globalAlpha *= k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    g.translate(x + dir * size * 0.25 * k, ground + 1);
    g.scale(sx, sy);
    g.translate(-W / 2, -H);
    drawPic(g, P);
    g.restore();
  }, false)); // (behind him: it is kicked up round his feet, not over them)
  return true;
}
