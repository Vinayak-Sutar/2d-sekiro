import type { Vec } from '../core/math';

/**
 * Cutout characters: drawn parts pinned to the skeleton's bones, the way Rive or Spine animate a character.
 *
 * A part is authored once, like a drawing, in its own space ("art units", ten to one skeleton unit): its pivot at
 * the origin, a limb hanging straight down (+y), a torso or head standing up (-y), a foot or a blade pointing
 * forward (+x), the front of the body always toward +x. At draw time the part is moved to its joint, turned to its
 * bone and stretched along it to the bone's real length, so the drawing stays on model in every pose.
 *
 * Paths are written as SVG path data (absolute M L Q C Z, plus `O cx cy rx ry` for an ellipse), so they can be
 * traced from, or later replaced by, an artist's drawing. Each piece is filled and outlined in ink; shade pieces are
 * clipped to the piece they belong to; lines are ink detail on top.
 */
export type Palette = Record<string, string>;
export interface Piece {
  d: string;
  fill: string;           // a palette key, or a literal colour
  /** outline width in art units; 0 for none */
  ink?: number;
  /** shade or pattern pieces clipped to this one */
  inner?: { d: string; fill: string }[];
}
export interface Part {
  pieces: Piece[];
  lines?: { d: string; w: number; col?: string }[];
  /** the authored length along the bone (for stretching); 0 = never stretch */
  len: number;
  /** which way the bone runs in the drawing */
  axis: 'down' | 'up' | 'fwd';
}

const INK_W = 7;
const parsed = new Map<string, (string | number)[]>();
function tokens(d: string) {
  let t = parsed.get(d);
  if (!t) { t = (d.match(/[MLQCZO]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map((s) => (/[A-Z]/.test(s) ? s : +s)); parsed.set(d, t); }
  return t;
}
/** traces SVG-style path data into the context's current path */
export function trace(g: CanvasRenderingContext2D, d: string) {
  const t = tokens(d);
  let i = 0, cmd = 'M';
  const n = () => t[i++] as number;
  while (i < t.length) {
    if (typeof t[i] === 'string') cmd = t[i++] as string;
    switch (cmd) {
      case 'M': g.moveTo(n(), n()); cmd = 'L'; break;
      case 'L': g.lineTo(n(), n()); break;
      case 'Q': { const a = n(), b = n(), c = n(), e = n(); g.quadraticCurveTo(a, b, c, e); break; }
      case 'C': { const a = n(), b = n(), c = n(), e = n(), f = n(), h = n(); g.bezierCurveTo(a, b, c, e, f, h); break; }
      case 'O': { const x = n(), y = n(), rx = n(), ry = n(); g.moveTo(x + rx, y); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); break; }
      case 'Z': g.closePath(); break;
      default: i++;
    }
  }
}

const col = (pal: Palette, k: string) => pal[k] ?? k;

/** Draws a part in its own space (the caller has placed and turned it). */
export function paintPart(g: CanvasRenderingContext2D, part: Part, pal: Palette) {
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (const pc of part.pieces) {
    const ink = pc.ink ?? INK_W;
    if (ink > 0) { g.beginPath(); trace(g, pc.d); g.strokeStyle = col(pal, 'ink'); g.lineWidth = ink * 2; g.stroke(); }
    g.beginPath(); trace(g, pc.d); g.fillStyle = col(pal, pc.fill); g.fill();
    if (pc.inner?.length) {
      g.save(); g.beginPath(); trace(g, pc.d); g.clip();
      for (const s of pc.inner) { g.beginPath(); trace(g, s.d); g.fillStyle = col(pal, s.fill); g.fill(); }
      g.restore();
    }
  }
  for (const l of part.lines ?? []) { g.beginPath(); trace(g, l.d); g.strokeStyle = col(pal, l.col ?? 'ink'); g.lineWidth = l.w; g.stroke(); }
}

/** Art units per skeleton unit. */
export const ART = 10;

/**
 * Places a part on a bone from `a` toward `b` (skeleton units) and draws it. `stretch` 0..1 lets it follow the
 * bone's length; `flipY` mirrors it across the bone (a blade turned edge up); `girth` widens it across the bone.
 */
export function partOnBone(g: CanvasRenderingContext2D, part: Part, pal: Palette, a: Vec, b: Vec, stretch = 1, flipY = false, scale = 1, girth = 1) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-6, ang = Math.atan2(dy, dx);
  const rot = part.axis === 'down' ? ang - Math.PI / 2 : part.axis === 'up' ? ang + Math.PI / 2 : ang;
  const k = part.len > 0 ? 1 + ((L * ART) / part.len - 1) * stretch : 1;
  g.save();
  g.translate(a.x, a.y); g.rotate(rot); g.scale(scale / ART, scale / ART);
  if (part.axis === 'fwd') g.scale(k, (flipY ? -1 : 1) * girth); else g.scale(girth, k);
  paintPart(g, part, pal);
  g.restore();
}

/** Places a part at a point, turned by `rot` (radians), and draws it. */
export function partAt(g: CanvasRenderingContext2D, part: Part, pal: Palette, at: Vec, rot: number, scale = 1, sx = 1, sy = 1) {
  g.save();
  g.translate(at.x, at.y); g.rotate(rot); g.scale((scale * sx) / ART, (scale * sy) / ART);
  paintPart(g, part, pal);
  g.restore();
}
