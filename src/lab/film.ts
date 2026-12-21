import type { World } from '../world';

export interface FilmOpts {
  /** number of pictures, and sim frames between them */
  n?: number; every?: number;
  cols?: number;
  /** world height (px) shown in each picture */
  h?: number;
  /** aspect ratio of one picture */
  ar?: number;
  /** called before each picture, with its index (press keys here) */
  at?: (i: number) => void;
  label?: (i: number) => string;
  /** run it without drawing anything (lab.check) */
  dry?: boolean;
}

/**
 * Filmstrip: shoots a move frame by frame and lays the pictures side by side, so motion can be judged
 * the way an animator flips drawings. Reachable from the console as lab.film({...}); tap it to close.
 * The returned numbers report foot slide: how far a planted foot travelled over the ground (px).
 */
export async function film(world: () => World, canvas: HTMLCanvasElement, viewH: number, tick: (n: number, draw?: boolean) => void, o: FilmOpts = {}) {
  const n = o.n ?? 12, every = o.every ?? 2, cols = o.cols ?? 6, h = o.h ?? 64, ar = o.ar ?? 1;
  const ch = Math.floor(1600 / cols / ar), cw = Math.floor(ch * ar);
  const sheet = document.createElement('canvas');
  sheet.width = cw * cols; sheet.height = ch * Math.ceil(n / cols);
  const sc = sheet.getContext('2d')!;
  let slide = 0, planted = 0, worst = 0;
  const feet: { x: number; down: boolean }[] = [];
  const watch = () => {
    const p = world().player;
    [p.joints.anF, p.joints.anB].forEach((a, i) => {
      const x = p.toWorld(a).x, down = p.onGround && a.y > -2.0 && (i ? p.joints.toeB : p.joints.toeF).y > -1.2;
      const was = feet[i];
      if (was && was.down && down) { const d = Math.abs(x - was.x); slide += d; planted++; worst = Math.max(worst, d); }
      feet[i] = { x, down };
    });
  };
  if (o.dry) { for (let i = 0; i < n; i++) { o.at?.(i); tick(every, false); } return null; }
  for (let i = 0; i < n; i++) {
    o.at?.(i);
    for (let k = 0; k < every; k++) { tick(1, k === every - 1); watch(); }
    const c = world().camera, p = world().player;
    const px = (canvas.height / viewH) * c.zoom, s = px * (h / ch);
    const ox = canvas.width / 2 + (p.cx - c.x) * px, oy = canvas.height / 2 + (p.y + p.h - c.y) * px;
    const X = (i % cols) * cw, Y = Math.floor(i / cols) * ch;
    sc.drawImage(canvas, ox - (cw * s) / 2, oy - ch * s * 0.86, cw * s, ch * s, X, Y, cw, ch);
    sc.fillStyle = '#16120f'; sc.font = '15px Georgia';
    sc.fillText(o.label?.(i) ?? `${(i + 1) * every}`, X + 6, Y + 16);
  }
  document.getElementById('sheet')?.remove();
  const img = new Image();
  img.id = 'sheet'; img.alt = 'filmstrip'; img.src = sheet.toDataURL('image/jpeg', 0.92);
  Object.assign(img.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', objectFit: 'contain', zIndex: '99', background: '#0e0c0b' });
  img.onclick = () => img.remove();
  document.body.appendChild(img);
  await new Promise((r) => setTimeout(r, 80));
  return { slidePerFrame: +(slide / Math.max(1, planted)).toFixed(2), worst: +worst.toFixed(2), planted };
}
