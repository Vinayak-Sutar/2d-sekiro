/**
 * Every man in a troop is someone. A foe rolls his looks once, when he is made, from his own seed: a little
 * taller or shorter, heavier or leaner, darker or fairer, his own beard, maybe a mole or an old scar, a ring in
 * his ear. Never so much that he can't be known for what he is: the type keeps its silhouette, its colours
 * and its weapon. Only the face and the details change.
 *
 * A foe that wants this keeps a `Looks`, sets `Enemy.looks` (the base class then draws him at his own height
 * and build), and takes his colours from `palette()`.
 */
export type Beard = 'full' | 'short' | 'stubble' | 'none';
export type Moustache = 'full' | 'curled' | 'thin';
export type Mark = 'none' | 'mole' | 'scar' | 'tilak';
export type Trinket = 'earring' | 'nosering' | 'beads' | 'armband' | 'thread';

export interface Looks {
  seed: number;
  /** drawn this much taller (1 = as designed); 0.91..1.09 */
  tall: number;
  /** and this much broader; 0.88..1.15 */
  broad: number;
  /** skin a shade darker (< 1) or fairer (> 1) */
  skin: number;
  /** which of the type's cloths he wears, 0 = the first, and how faded it is */
  cloth: number;
  wrap: number;
  fade: number;
  beard: Beard;
  moustache: Moustache;
  mark: Mark;
  /** one or two small things he wears */
  trinkets: Trinket[];
  /** for anything else a foe wants to vary: 0..1 */
  extra: number;
}

/** A small seeded generator, so that a foe always looks the same from the same seed. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollLooks(seed = Math.floor(Math.random() * 2 ** 31)): Looks {
  const r = rng(seed), pick = <T>(xs: readonly T[], w?: number[]): T => {
    if (!w) return xs[Math.floor(r() * xs.length)];
    let x = r() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < xs.length; i++) if ((x -= w[i]) < 0) return xs[i];
    return xs[xs.length - 1];
  };
  // height and build are spread round the middle: most men are near it, a few are big or slight
  const bell = () => (r() + r() + r()) / 3 - 0.5;
  const tall = Math.min(1.09, Math.max(0.91, 1 + bell() * 0.36)), broad = Math.min(1.15, Math.max(0.88, 1 + bell() * 0.42 + (tall - 1) * 0.3));
  const trinkets: Trinket[] = [];
  const n = pick([0, 1, 2], [3, 5, 2]);
  while (trinkets.length < n) { const t = pick(['earring', 'nosering', 'beads', 'armband', 'thread'] as const); if (!trinkets.includes(t)) trinkets.push(t); }
  return {
    seed, tall, broad,
    skin: 0.82 + r() * 0.34,
    cloth: r(), wrap: r(), fade: r(),
    beard: pick(['full', 'short', 'stubble', 'none'] as const, [3, 3, 2, 1]),
    moustache: pick(['full', 'curled', 'thin'] as const, [4, 3, 2]),
    mark: pick(['none', 'mole', 'scar', 'tilak'] as const, [4, 2, 2, 2]),
    trinkets, extra: r(),
  };
}

// ───────────────────────────────────────────── colours
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const out = (v: number[]) => '#' + v.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
/** lighter (> 1) or darker (< 1), keeping the hue */
export const shade = (c: string, k: number) => out(hex(c).map((x) => (k <= 1 ? x * k : x + (255 - x) * (k - 1) * 0.6)));
/** part of the way to another colour */
export const toward = (c: string, d: string, k: number) => { const a = hex(c), b = hex(d); return out(a.map((x, i) => x + (b[i] - x) * k)); };

/** Pick one of a type's cloths by `u` (0..1), faded towards dust by up to `fade`. */
export const cloth = (choices: readonly string[], u: number, fade: number) => toward(choices[Math.min(choices.length - 1, Math.floor(u * choices.length))], '#a09682', fade * 0.22);

// ───────────────────────────────────────────── the face
/*
 * For heads drawn the way the foot soldiers' are: in the head's own space, facing +x, the eye at about (2.5, -0.3),
 * the nose's tip at (4.3, 1.0), the ear at (-0.8, 1.2), the jaw running back from (3.3, 3.0).
 */
type G = CanvasRenderingContext2D;
const blob = (g: G, pts: [number, number][], col: string) => {
  g.fillStyle = col; g.beginPath();
  pts.forEach(([x, y], i) => { const [nx, ny] = pts[(i + 1) % pts.length], mx = (x + nx) / 2, my = (y + ny) / 2; if (i === 0) g.moveTo(mx, my); else g.quadraticCurveTo(x, y, mx, my); });
  const [x, y] = pts[0], [nx, ny] = pts[1]; g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2); g.fill();
};
const stroke = (g: G, pts: [number, number][], col: string, w: number) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };

/** The beard, part of the head's silhouette (drawn with the skin, before the outline is taken). */
export function beardShape(g: G, l: Looks, col: string) {
  if (l.beard === 'full') blob(g, [[3.3, 2.6], [3.3, 3.7], [2.0, 4.7], [-0.1, 3.9], [-1.9, 1.4], [-2.0, -0.8], [-0.9, -0.6], [0.1, 1.9], [1.8, 2.9]], col);
  else if (l.beard === 'short') blob(g, [[3.3, 2.7], [3.0, 3.5], [1.8, 4.0], [0.0, 3.3], [-1.2, 1.6], [-1.3, 0.2], [-0.6, 0.4], [0.3, 2.1], [1.8, 2.8]], col);
}

/** Moustache, stubble, marks and rings: the small things, drawn over the finished head. */
export function faceDetails(g: G, l: Looks, hair: string, skin: string, gold: string) {
  if (l.beard === 'stubble' || l.beard === 'none') {
    g.globalAlpha = l.beard === 'stubble' ? 0.35 : 0.12;
    blob(g, [[3.2, 2.7], [3.0, 3.5], [1.8, 3.9], [0.1, 3.2], [-1.1, 1.4], [-0.4, 0.6], [0.4, 2.0], [1.9, 2.6]], hair);
    g.globalAlpha = 1;
  }
  if (l.moustache === 'full') blob(g, [[4.1, 1.6], [2.6, 1.5], [0.9, 2.2], [0.4, 1.5], [1.2, 3.0], [3.6, 2.4]], hair);
  else if (l.moustache === 'curled') { stroke(g, [[4.0, 1.75], [2.8, 1.8], [1.5, 2.15], [0.6, 1.85], [0.35, 1.05], [0.9, 0.7]], hair, 0.75); }
  else stroke(g, [[3.9, 1.8], [2.7, 1.85], [1.9, 2.15]], hair, 0.5);
  if (l.mark === 'mole') { g.fillStyle = shade(skin, 0.45); g.beginPath(); g.arc(1.6, 1.05, 0.33, 0, Math.PI * 2); g.fill(); }
  else if (l.mark === 'scar') { stroke(g, [[0.9, -1.9], [1.6, -0.3], [2.0, 1.1]], shade(skin, 1.45), 0.42); stroke(g, [[1.05, -1.3], [1.6, -1.55]], shade(skin, 1.45), 0.3); }
  else if (l.mark === 'tilak') { stroke(g, [[3.15, -1.15], [3.2, -2.0]], '#d03a1f', 0.55); }
  for (const t of l.trinkets) {
    g.strokeStyle = gold; g.lineWidth = 0.36;
    if (t === 'earring') { g.beginPath(); g.arc(-0.7, 2.1, 0.75, 0, Math.PI * 2); g.stroke(); }
    else if (t === 'nosering') { g.beginPath(); g.arc(3.95, 1.35, 0.5, -0.6, Math.PI * 1.4); g.stroke(); }
  }
}

/** A string of beads round the neck: drawn on its curve from one shoulder, down the chest, to the other. */
export function beads(g: G, pts: { x: number; y: number }[], cols: string[]) {
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(u)), f = u - k, a = pts[k], b = pts[k + 1];
    g.fillStyle = cols[i % cols.length]; g.beginPath(); g.arc(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, 0.55, 0, Math.PI * 2); g.fill();
  }
}
