import { Vec, lerp } from '../core/math';
import { drawFlames, glow } from '../render/fire';
import { capsule, circle } from './shapes';
import type { Joints } from './skeleton';
import { fillWith, line } from './warrior';

/**
 * Signs of the hands: mudras, as dancers and temple carvings show them. Both hands are brought together in front of
 * the chest, and the fingers are drawn over them, a little larger than life so that each sign is a shape of its own
 * at the size he is seen.
 *
 *   palms: pressed together, in greeting       lotus: heels together, the fingers opened like petals
 *   heat:  fingers laced, one thumb upright     flame: thumbs and first fingers frame a window, with a fire in it
 *   bowl:  both palms turned up and cupped      knot:  fingers laced, two pointing down into the earth
 *   ward:  both palms held out                  vayu:  the first finger folded under the thumb, the rest straight
 */
export function drawSign(c: CanvasRenderingContext2D, j: Joints, s: NonNullable<Joints['sign']>, near: string, far: string, shade: string, time: number) {
  const m: Vec = { x: (j.haF.x + j.haB.x) / 2 + 0.2, y: (j.haF.y + j.haB.y) / 2 };
  if (s.id === 'pipe') { drawPipe(c, m, s.ang ?? 0, s.slide ?? 0, near, far, shade); return; }
  const rgb = s.rgb ?? [lerp(95, 255, s.hot), lerp(227, 150, s.hot), lerp(224, 48, s.hot)].map(Math.round).join(',');
  glow(c, m.x, m.y - 1, 8 + 9 * s.glow, rgb, 0.25 + 0.6 * s.glow);
  c.save();
  c.translate(m.x, m.y);
  c.lineCap = 'round'; c.lineJoin = 'round';
  const bone = (col: string, x0: number, y0: number, x1: number, y1: number, r0: number, r1 = r0 * 0.85) => fillWith(c, col, () => capsule(c, { x: x0, y: y0 }, { x: x1, y: y1 }, r0, r1));
  const crease = (x0: number, y0: number, x1: number, y1: number) => line(c, [{ x: x0, y: y0 }, { x: x1, y: y1 }], shade, 0.35);
  const fists = () => { // laced: near and far fingers take turns down the front
    bone(far, 1.5, -0.4, 1.2, 1.3, 1.75);
    bone(near, -1.1, 0.0, -0.5, 1.4, 1.85);
    for (let i = 0; i < 4; i++) { bone(i % 2 ? far : near, -0.5, -1.1 + i * 0.95, 1.7, -1.2 + i * 0.95, 0.56); crease(-0.2, -0.62 + i * 0.95, 1.7, -0.72 + i * 0.95); }
  };
  if (s.id === 'palms') {
    bone(far, 0.9, 1.8, 1.0, -1.2, 1.5); bone(far, 1.0, -1.1, 0.75, -6.0, 1.15, 0.55);
    bone(near, -0.5, 1.9, -0.3, -1.2, 1.65); bone(near, -0.3, -1.1, 0.35, -6.2, 1.25, 0.6);
    bone(near, -1.2, 0.3, -1.1, -2.7, 0.62, 0.5);
    crease(0.45, 1.2, 0.5, -5.2); crease(-0.5, -1.6, 0.05, -5.0);
  } else if (s.id === 'lotus') {
    for (const [x, y] of [[4.6, -2.0], [3.7, -4.3], [2.0, -5.7]]) bone(far, 0.9, 0.9, x, y, 0.8, 0.5);
    for (const [x, y] of [[-4.2, -2.1], [-3.2, -4.4], [-1.5, -5.8]]) bone(near, -0.5, 0.9, x, y, 0.84, 0.52);
    bone(far, 1.2, 2.2, 1.0, 0.8, 1.5); bone(near, -0.8, 2.3, -0.6, 0.9, 1.6);
    bone(near, -0.2, 0.8, 0.1, -3.4, 0.66, 0.5);
  } else if (s.id === 'heat') {
    bone(near, -0.2, -1.0, 0.1, -5.1, 0.95, 0.72); crease(-0.2, -3.4, 0.5, -3.5);
    fists();
  } else if (s.id === 'knot') {
    bone(far, 1.5, 1.4, 1.5, 6.3, 0.78, 0.5); bone(near, 0.1, 1.5, 0.3, 6.6, 0.82, 0.52); crease(0.9, 2.6, 0.95, 5.8);
    fists(); bone(near, -0.9, -1.0, 0.5, -2.2, 0.62);
  } else if (s.id === 'ward') {
    for (const y of [-4.6, -4.0, -3.0]) bone(far, 1.4, -0.4, 2.0 + (y + 4.6) * 0.5, y, 0.66, 0.5);
    bone(far, 1.0, 1.6, 1.5, -0.4, 1.35);
    for (const y of [-2.2, -1.6, -0.6]) bone(near, 0.6, 1.8, 1.3 + (y + 2.2) * 0.6, y, 0.7, 0.52);
    bone(near, 0.0, 3.6, 0.6, 1.7, 1.45);
  } else if (s.id === 'vayu') {
    bone(far, 2.4, 2.3, 2.3, 0.4, 1.5);
    for (const [x, y, w] of [[4.6, -4.6, 0.62], [3.7, -5.9, 0.66], [2.5, -6.4, 0.66]]) bone(far, 2.6 + (x - 2.5) * 0.4, -0.2, x, y, w + 0.12, 0.5);
    bone(far, 1.5, -0.6, 0.9, -2.2, 0.62, 0.55); bone(far, 0.9, -2.2, 1.6, -0.9, 0.55); // folded down
    bone(near, -2.2, 2.5, -2.1, 0.5, 1.6);
    for (const [x, y, w] of [[-4.7, -4.5, 0.66], [-3.7, -5.9, 0.7], [-2.4, -6.5, 0.7]]) { bone(near, -2.3 + (x + 2.4) * 0.4, -0.1, x, y, w + 0.12, 0.52); }
    bone(near, -1.1, -0.5, -0.4, -2.3, 0.66, 0.58); bone(near, -0.4, -2.3, -1.2, -0.7, 0.58);
    bone(near, -1.7, 1.3, -0.4, -0.6, 0.74, 0.6); crease(-1.4, 0.7, -0.6, -0.4); // the thumb over it
  } else if (s.id === 'flame') {
    drawFlames(c, 0.2, 0.6, 2.8, 5.2, time, 1, 0.55 + 0.45 * s.glow);
    bone(far, 2.9, 0.7, 2.7, -0.4, 1.35); bone(far, 2.8, -0.4, 0.5, -5.0, 0.8, 0.6); bone(far, 2.7, 1.1, 0.5, 1.4, 0.72, 0.6);
    bone(near, -2.6, 0.9, -2.4, -0.2, 1.4); bone(near, -2.4, -0.2, -0.1, -5.1, 0.82, 0.6); bone(near, -2.4, 1.2, 0.0, 1.5, 0.74, 0.6);
  } else { // bowl: what he is holding burns between the far hand and the near one
    bone(far, -2.0, 0.2, 1.0, 0.9, 1.15); bone(far, 1.0, 0.9, 4.2, -1.1, 0.95, 0.55);
    if (s.hot > 0.5) drawFlames(c, 0.8, 0.5, 3.4, 5.6, time, 2, 0.5 + 0.5 * s.glow);
    bone(near, -2.8, 0.4, -0.4, 1.7, 1.35); bone(near, -0.4, 1.7, 3.4, 0.5, 1.15, 0.58);
    bone(near, -1.6, 0.8, -0.2, -0.5, 0.62, 0.5); crease(0.2, 1.3, 3.0, 0.3);
  }
  fillWith(c, `rgba(${rgb},${0.28 * s.glow})`, () => circle(c, 0.2, -0.6, 4.2)); // lit by what they are doing
  c.restore();
}

/** The blowpipe: a length of old bamboo between the fingers of both hands, its mouthpiece towards him. `slide` 1 = held out along it. */
function drawPipe(c: CanvasRenderingContext2D, m: Vec, ang: number, slide: number, near: string, far: string, shade: string) {
  c.save();
  c.translate(m.x, m.y); c.rotate(ang); c.lineCap = 'round';
  const A = lerp(-12, -8.4, slide), B = A + 31, o = lerp(1.4, 3.2, slide), bar = (col: string, x0: number, x1: number, w: number) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, 0); c.lineTo(x1, 0); c.stroke(); };
  fillWith(c, far, () => capsule(c, { x: o - 0.9, y: -0.4 }, { x: o + 0.9, y: 0.9 }, 1.5, 1.4));
  c.lineCap = 'butt';
  bar('#16120f', A - 0.7, B + 0.7, 3.3); bar('#b98d3e', A, B, 2.1);
  c.save(); c.translate(0, -0.55); bar('#e8c878', A + 0.4, B - 0.4, 0.6); c.restore();
  for (const x of [0.2, 0.45, 0.7]) { const q = A + 31 * x; bar('#6f4f1c', q - 0.4, q + 0.4, 2.8); bar('#e8c878', q + 0.4, q + 0.9, 2.4); } // the joints of the bamboo
  bar('#a8321f', B - 4.4, B - 2.6, 2.5); bar('#16120f', B - 0.5, B + 0.1, 1.6); // red thread at the muzzle
  c.lineCap = 'round';
  for (const y of [-0.9, 0.5]) { fillWith(c, near, () => capsule(c, { x: -o - 1, y: y + 1.2 }, { x: -o + 1.1, y }, 0.95, 0.8)); line(c, [{ x: -o - 0.8, y: y + 1.9 }, { x: -o + 1.2, y: y + 0.75 }], shade, 0.3); }
  for (const y of [-0.9, 0.4]) fillWith(c, far, () => capsule(c, { x: o - 0.6, y: y + 1 }, { x: o + 1.2, y }, 0.8, 0.7));
  c.restore();
}
