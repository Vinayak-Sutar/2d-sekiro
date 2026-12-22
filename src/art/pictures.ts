/**
 * Painted pictures for cutout characters and effects: loading, recolouring, and drawing them smoothly when shrunk.
 *
 * A canvas shrinks a picture with a plain bilinear filter, which turns fine ink lines into jagged noise once the
 * picture is drawn at a quarter of its size or less. So each picture keeps halved copies, made once with the best
 * filter, and is drawn from the copy nearest the size it will have on screen.
 */
export type Img = CanvasImageSource & { width: number; height: number };
export interface Pic { base: Img; mips?: Img[] }

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c as HTMLCanvasElement;
}
/** the picture recoloured: `atop` lays a wash over it, `inside` fills its shape with one colour */
export function tint(src: Img, col: string, mode: 'atop' | 'inside'): Img {
  const c = canvas(src.width, src.height), g = c.getContext('2d')!;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = mode === 'atop' ? 'source-atop' : 'source-in';
  g.fillStyle = col; g.fillRect(0, 0, c.width, c.height);
  return c;
}
function mipsOf(p: Pic): Img[] {
  if (p.mips) return p.mips;
  const out: Img[] = [p.base];
  let cur = p.base;
  while (out.length < 4 && cur.width > 24 && cur.height > 24) {
    const c = canvas(cur.width / 2, cur.height / 2), g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, c.width, c.height);
    out.push(c); cur = c;
  }
  return (p.mips = out);
}
/**
 * Draws part of the picture (sx, sy, sw, sh, in its own pixels) at (dx, dy), one picture pixel to one unit of the
 * current transform, from the halved copy that suits the transform's scale.
 */
export function drawPic(g: CanvasRenderingContext2D, p: Pic, sx = 0, sy = 0, sw = p.base.width, sh = p.base.height, dx = sx, dy = sy) {
  const m = g.getTransform(), k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
  const mips = mipsOf(p), L = Math.max(0, Math.min(mips.length - 1, Math.floor(Math.log2(1 / Math.max(k, 1e-6))))), f = 2 ** L;
  const im = mips[L];
  // source edges, clamped to the copy (a halved copy can be a pixel short)
  const x0 = Math.max(0, sx / f), y0 = Math.max(0, sy / f), x1 = Math.min(im.width, (sx + sw) / f), y1 = Math.min(im.height, (sy + sh) / f);
  if (x1 <= x0 || y1 <= y0) return;
  g.drawImage(im, x0, y0, x1 - x0, y1 - y0, dx + (x0 * f - sx), dy + (y0 * f - sy), (x1 - x0) * f, (y1 - y0) * f);
}
/** Loads named pictures in the browser (in tests the pictures are handed over instead); `done` gets each as it arrives. */
export function loadPictures<N extends string>(names: N[], url: (n: N) => string, done: (n: N, im: Img) => void) {
  if (typeof Image === 'undefined' || typeof document === 'undefined') return;
  for (const n of names) {
    const im = new Image();
    im.onload = () => done(n, im);
    im.src = url(n);
  }
}
