import { Vec, vadd, vmul, vsub } from '../core/math';
import type { Joints } from '../character/skeleton';
import { ART, Palette, Part, partAt, partOnBone } from './cutout';

/**
 * Veer, drawn as a cartoon cutout (prototype): a big head under a wound red turban, a loose ochre tunic with a dark
 * worked border, a black sash knotted at the front, indigo trousers gathered into strapped boots, and the talwar.
 * Chunky shapes, bold ink, two tones. Every part is authored in art units (see cutout.ts) and pinned to a bone.
 */
export const VEER: Palette = {
  ink: '#22161b',
  skin: '#c07a4c', skinSh: '#98572f', hair: '#1d1418',
  tunic: '#dea043', tunicSh: '#ad7424', border: '#5b2717', borderDot: '#e7b85a',
  sash: '#2c2532', sashSh: '#18131c',
  trouser: '#3f4470', trouserSh: '#2b2f52',
  boot: '#71432a', bootSh: '#4c2b19', strap: '#2a1910',
  turban: '#b5342b', turbanSh: '#83211b',
  steel: '#dfe5ec', steelSh: '#9ba5b3', steelHi: '#ffffff', brass: '#cf9d3c', grip: '#3a2418',
  eye: '#fbf6ea', pupil: '#1d1418', chakra: '#5ff0df',
};
/** the far side: the same drawing a step darker */
export const VEER_FAR: Palette = {
  ...VEER,
  skin: '#93552f', skinSh: '#7a4224', tunic: '#ad7424', tunicSh: '#8a5a19', trouser: '#2b2f52', trouserSh: '#20233f',
  boot: '#4c2b19', bootSh: '#3a2012', sash: '#18131c',
};

// ───────────────────────────────── the head (upright, facing +x, pivot at the head joint)
export const HEAD: Part = {
  axis: 'up', len: 0,
  pieces: [
    // hair at the back, under the turban
    { d: 'M -27 -20 L -6 -20 C -8 -6 -10 4 -12 12 C -17 17 -23 15 -27 8 Z', fill: 'hair' },
    // the face: forehead, a small upturned nose, a firm chin, the jaw back to the ear
    {
      d: 'M 22 -18 C 30 -16 35 -11 35 -5 L 34 -1 C 37 2 41 5 41 8 C 40 11 37 12 34 12 C 35 14 36 16 35 18 L 32 20 C 34 23 34 27 32 30 C 28 35 20 37 11 36 C 1 35 -8 30 -14 23 L -22 4 L -24 -18 Z',
      fill: 'skin', inner: [{ d: 'M -30 -20 L 4 -20 C 2 2 4 22 11 40 L -30 40 Z', fill: 'skinSh' }],
    },
    // the ear
    { d: 'M -3 -5 C -11 -9 -15 -1 -13 7 C -11 13 -5 13 -2 8 Z', fill: 'skin', ink: 5 },
    // the eye: big, and the pupil looking ahead
    { d: 'O 21 -3 7.5 9.5', fill: 'eye', ink: 4 },
    { d: 'O 24.5 -2 3.8 5.2', fill: 'pupil', ink: 0 },
    { d: 'O 26 -4.6 1.5 1.8', fill: 'eye', ink: 0 },
    // the turban: wound round, the tucked end standing up at the front
    {
      d: 'M 35 -10 C 37 -27 31 -43 15 -51 C -1 -58 -22 -53 -31 -39 C -36 -29 -34 -18 -29 -8 L -22 -5 C -12 -14 8 -17 24 -15 Z',
      fill: 'turban', inner: [{ d: 'M -40 -62 L -8 -62 C -15 -42 -15 -24 -10 -8 L -40 -8 Z', fill: 'turbanSh' }],
    },
    { d: 'M 14 -45 C 20 -62 34 -66 40 -55 C 35 -52 31 -47 27 -40 Z', fill: 'turban', ink: 5, inner: [{ d: 'M 10 -70 L 30 -70 L 24 -40 L 10 -40 Z', fill: 'turbanSh' }] },
    // the brow, over the turban's edge
    { d: 'M 12 -15 L 31 -12 L 31 -8 L 13 -11 Z', fill: 'hair', ink: 2 },
    // the chakra mark, a diamond where the turban meets the brow
    { d: 'M 25 -25 L 28.5 -20.5 L 25 -16 L 21.5 -20.5 Z', fill: 'chakra', ink: 3 },
  ],
  lines: [
    { d: 'M -29 -16 C -10 -25 14 -23 33 -17', w: 4 },
    { d: 'M -32 -28 C -11 -38 12 -36 31 -29', w: 4 },
    { d: 'M -26 -42 C -9 -48 7 -48 21 -43', w: 4 },
    { d: 'M 28 -56 C 30 -52 31 -48 30 -44', w: 3 },
    { d: 'M 13 -12 Q 21 -16 29 -11', w: 4 },           // the upper lid
    { d: 'M 26 23 Q 30 24 33 22', w: 3.5 },            // the mouth
    { d: 'M 37 9 Q 35 10 33 8', w: 3 },                 // the nostril
    { d: 'M -8 1 C -10 3 -10 6 -7 7', w: 3 },          // inside the ear
  ],
};
/** the same head with the face set for a blow: brows down, teeth gritted */
export const HEAD_FIERCE: Part = {
  ...HEAD,
  pieces: HEAD.pieces.flatMap((p) =>
    p.d.startsWith('M 12 -15') ? [{ ...p, d: 'M 10 -17 L 33 -7 L 32 -2 L 11 -11 Z' }]
      // a lid drawn down over the top of the eye
      : p.d.startsWith('O 26 -4.6') ? [p, { d: 'M 11 -15 L 31 -15 L 30 -4 Q 21 -9 12 -6 Z', fill: 'skin', ink: 0 }] : [p]),
  lines: [...(HEAD.lines ?? []).filter((l) => !l.d.startsWith('M 26 23') && !l.d.startsWith('M 13 -12')), { d: 'M 13 -6 Q 21 -9 30 -4', w: 5 }, { d: 'M 24 21 L 34 21 L 33 25 L 25 25 Z', w: 3 }],
};
/** hit: eyes screwed shut */
export const HEAD_HURT: Part = {
  ...HEAD,
  pieces: HEAD.pieces.filter((p) => !p.d.startsWith('O ')),
  lines: [...(HEAD.lines ?? []).filter((l) => !l.d.startsWith('M 13 -12') && !l.d.startsWith('M 26 23')), { d: 'M 14 -6 L 22 -2 L 14 2', w: 4.5 }, { d: 'M 25 21 Q 29 19 34 22', w: 4 }],
};
/** the smear: one frame while he turns, the head squashed wide and the eye a streak */
export const HEAD_SMEAR: Part = {
  axis: 'up', len: 0,
  pieces: [
    { d: 'M -34 -14 C -30 -30 30 -30 38 -14 C 44 -2 44 16 36 28 C 26 38 -24 38 -34 28 C -42 16 -42 -2 -34 -14 Z', fill: 'skin', inner: [{ d: 'M -50 -40 L -10 -40 L -14 40 L -50 40 Z', fill: 'skinSh' }] },
    { d: 'M -38 -10 C -36 -34 30 -40 40 -12 C 30 -18 -26 -18 -38 -10 Z', fill: 'turban' },
    { d: 'M -22 -4 C -10 -8 24 -8 34 -4 L 34 2 C 22 0 -10 0 -22 2 Z', fill: 'eye', ink: 3 },
  ],
  lines: [{ d: 'M -18 -1 L 30 -1', w: 4 }, { d: 'M -14 -14 L 30 -12', w: 5 }],
};
/** the turban's loose end, hanging from the back of the head */
export const TURBAN_TAIL: Part = {
  axis: 'down', len: 0,
  pieces: [{ d: 'M -6 0 L 7 0 C 9 14 9 30 5 44 L 7 54 L 0 49 L -4 56 L -5 46 C -9 30 -8 14 -6 0 Z', fill: 'turban', inner: [{ d: 'M -20 0 L -1 0 L -1 60 L -20 60 Z', fill: 'turbanSh' }] }],
};
export const NECK: Part = { axis: 'up', len: 0, pieces: [{ d: 'M -9 8 L -9 -30 L 10 -30 L 10 8 Z', fill: 'skin', inner: [{ d: 'M -20 10 L -2 10 L -2 -40 L -20 -40 Z', fill: 'skinSh' }] }] };

// ───────────────────────────────── the body
/** spine to neck: the tunic's chest, its v-neck bordered dark */
export const CHEST: Part = {
  axis: 'up', len: 84,
  pieces: [
    {
      d: 'M -27 10 C -30 -20 -31 -50 -25 -70 C -21 -81 -13 -87 -6 -87 L 9 -87 C 17 -85 25 -77 28 -62 C 31 -44 31 -20 28 10 Z',
      fill: 'tunic', inner: [{ d: 'M -40 14 L -13 14 C -18 -20 -18 -52 -11 -92 L -40 -92 Z', fill: 'tunicSh' }],
    },
    { d: 'M 3 -87 L 14 -87 L 17 -63 Z', fill: 'skin', ink: 3 },
    { d: 'M 13 -88 L 19 -88 L 21 -60 L 15 -58 Z', fill: 'border', ink: 3 },
  ],
  lines: [
    { d: 'M -9 -87 C -3 -83 3 -83 6 -87', w: 4 },
    { d: 'M -6 -46 Q -2 -24 -7 -2', w: 3 },
    { d: 'M 12 -52 Q 16 -32 13 -12', w: 3 },
  ],
};
/** hip to spine: the tunic's waist under the black sash */
export const WAIST: Part = {
  axis: 'up', len: 52,
  pieces: [
    {
      d: 'M -27 8 C -29 -14 -29 -36 -27 -62 L 28 -62 C 30 -36 30 -14 27 8 Z',
      fill: 'tunic', inner: [{ d: 'M -40 12 L -12 12 L -14 -66 L -40 -66 Z', fill: 'tunicSh' }, { d: 'M -40 -28 L 40 -32 L 40 4 L -40 8 Z', fill: 'sash' }, { d: 'M -40 -28 L -12 -29 L -12 8 L -40 8 Z', fill: 'sashSh' }],
    },
  ],
  lines: [{ d: 'M -26 -14 Q 0 -19 28 -19', w: 3, col: '#000000' }, { d: 'M -26 -2 Q 2 -6 28 -8', w: 3, col: '#000000' }],
};
/** the knot of the sash, and its two ends hanging (each its own part, so they swing) */
export const KNOT: Part = { axis: 'down', len: 0, pieces: [{ d: 'M -7 -8 C 1 -12 9 -6 7 2 C 5 8 -3 8 -6 3 Z', fill: 'sash', ink: 5 }] };
export const SASH_END: Part = {
  axis: 'down', len: 0,
  pieces: [{ d: 'M -5 0 L 6 0 C 8 12 9 24 8 36 L 4 32 L 1 39 L -2 32 C -4 22 -6 12 -5 0 Z', fill: 'sash', ink: 5, inner: [{ d: 'M -20 0 L -1 0 L -1 50 L -20 50 Z', fill: 'sashSh' }] }],
};
/** one half of the tunic below the sash, hanging along a thigh; a torn hem, the dark border above it */
export const SKIRT: Part = {
  axis: 'down', len: 0,
  pieces: [{
    d: 'M -22 -14 L 25 -14 C 27 18 28 42 27 64 L 19 60 L 13 69 L 5 61 L -3 69 L -11 61 L -21 67 C -24 40 -24 14 -22 -14 Z',
    fill: 'tunic', inner: [{ d: 'M -40 -20 L -6 -20 L -4 80 L -40 80 Z', fill: 'tunicSh' }, { d: 'M -40 42 L 40 40 L 40 52 L -40 54 Z', fill: 'border' }],
  }],
  lines: [{ d: 'M -18 47 L 26 45', w: 2.5, col: 'borderDot' }, { d: 'M 4 0 Q 8 20 6 38', w: 3 }],
};

// ───────────────────────────────── the arms (hanging, front toward +x)
export const UPPER_ARM: Part = {
  axis: 'down', len: 79,
  pieces: [{
    d: 'M -16 -6 C -16 -20 16 -20 16 -6 C 18 20 17 50 14 85 L -13 85 C -16 50 -18 20 -16 -6 Z',
    fill: 'tunic', inner: [{ d: 'M -30 -24 L -5 -24 C -5 20 -3 52 -1 90 L -30 90 Z', fill: 'tunicSh' }],
  }],
  lines: [{ d: 'M -3 40 Q 3 56 7 72', w: 3 }],
};
export const FOREARM: Part = {
  axis: 'down', len: 74,
  pieces: [
    { d: 'M -13 -8 C -13 -20 13 -20 13 -8 L 12 52 L -12 52 Z', fill: 'tunic', inner: [{ d: 'M -30 -24 L -3 -24 L -2 60 L -30 60 Z', fill: 'tunicSh' }] },
    { d: 'M -12 42 L 12 42 L 11 79 L -10 79 Z', fill: 'boot', inner: [{ d: 'M -30 40 L -2 40 L -2 90 L -30 90 Z', fill: 'bootSh' }] },
    { d: 'M -15 38 C -6 46 6 46 15 38 L 15 46 C 6 52 -6 52 -15 46 Z', fill: 'tunic', ink: 4 },
  ],
  lines: [{ d: 'M -11 58 L 11 63', w: 3.5, col: 'strap' }, { d: 'M -11 69 L 11 74', w: 3.5, col: 'strap' }],
};
export const FIST: Part = {
  axis: 'down', len: 0,
  pieces: [{ d: 'M -10 -3 L 10 -3 C 14 4 15 14 12 22 C 8 28 -6 28 -10 22 C -13 14 -13 4 -10 -3 Z', fill: 'skin', inner: [{ d: 'M -20 -5 L -3 -5 L -3 30 L -20 30 Z', fill: 'skinSh' }] }],
  lines: [{ d: 'M 7 4 C 13 7 14 13 9 16', w: 3 }, { d: 'M -6 19 L 8 21', w: 2.5 }],
};

// ───────────────────────────────── the legs
export const THIGH: Part = {
  axis: 'down', len: 103,
  pieces: [{
    d: 'M -20 -10 C -20 -26 20 -26 20 -10 C 24 30 23 70 18 108 L -16 108 C -22 70 -23 30 -20 -10 Z',
    fill: 'trouser', inner: [{ d: 'M -40 -30 L -6 -30 C -8 30 -6 70 -2 112 L -40 112 Z', fill: 'trouserSh' }],
  }],
  lines: [{ d: 'M 4 30 Q 10 50 6 70', w: 3 }, { d: 'M -9 62 Q -3 80 -7 96', w: 3 }],
};
export const SHIN: Part = {
  axis: 'down', len: 107,
  pieces: [
    { d: 'M -14 44 L 15 44 C 15 70 14 92 13 113 L -12 113 C -13 92 -14 70 -14 44 Z', fill: 'boot', inner: [{ d: 'M -30 40 L -3 40 L -2 120 L -30 120 Z', fill: 'bootSh' }] },
    { d: 'M -16 -10 C -16 -23 16 -23 16 -10 C 18 14 19 36 18 46 C 15 55 -13 57 -16 49 C -18 37 -18 14 -16 -10 Z', fill: 'trouser', inner: [{ d: 'M -40 -30 L -5 -30 L -3 60 L -40 60 Z', fill: 'trouserSh' }] },
  ],
  lines: [{ d: 'M -13 70 L 14 78', w: 5, col: 'strap' }, { d: 'M -13 90 L 14 98', w: 5, col: 'strap' }, { d: 'M -4 20 Q 2 34 -2 44', w: 3 }],
};
/** the boot's foot, from the ankle to the toe (forward), the sole underneath */
export const FOOT: Part = {
  axis: 'fwd', len: 0,
  pieces: [{
    d: 'M -11 -10 C -3 -13 9 -10 15 -5 C 23 -1 31 1 37 5 C 42 8 42 15 35 17 L -12 17 C -17 12 -17 -2 -11 -10 Z',
    fill: 'boot', inner: [{ d: 'M -20 11 L 45 11 L 45 22 L -20 22 Z', fill: 'strap' }, { d: 'M -20 -20 L 2 -20 L 0 11 L -20 11 Z', fill: 'bootSh' }],
  }],
};

// ───────────────────────────────── the talwar (from the grip, forward)
export const TALWAR: Part = {
  axis: 'fwd', len: 0,
  pieces: [
    { d: 'M 12 -6 C 100 -9 200 -18 284 -36 C 298 -39 304 -30 296 -24 C 220 -4 120 7 12 6 Z', fill: 'steel', ink: 4, inner: [{ d: 'M 0 1 C 100 0 200 -8 300 -27 L 300 14 L 0 14 Z', fill: 'steelSh' }] },
    { d: 'M -18 -4 L 8 -4 L 8 4 L -18 4 Z', fill: 'grip', ink: 4 },
    { d: 'O -21 0 4 10', fill: 'brass', ink: 4 },
    { d: 'M 6 -11 L 13 -11 L 13 11 L 6 11 Z', fill: 'brass', ink: 4 },
    { d: 'M 13 -3 L 22 0 L 13 3 Z', fill: 'brass', ink: 3 },
  ],
  lines: [{ d: 'M 24 -2 C 110 -3 200 -11 284 -26', w: 2, col: 'steelHi' }],
};

export type Face = 'side' | 'fierce' | 'hurt' | 'smear';
/** cartoon proportions on the realistic skeleton: a big head, thick limbs */
export const HEAD_K = 1.6, LIMB = 1.3, BODY = 1.35;

/**
 * Draws Veer on the skeleton's joints (skeleton units, facing +x). `t` (seconds) swings the loose cloth.
 * `edge` = which way the talwar's edge faces (the pose's edge), `face` which head drawing to use.
 */
export function drawVeer(g: CanvasRenderingContext2D, j: Joints, opts: { t?: number; edge?: number; face?: Face; sword?: boolean; flash?: string | null; chakra?: number } = {}) {
  const t = opts.t ?? 0, sw = Math.sin(t * 3.1), face = opts.face ?? 'side';
  // a hit flash paints every part one flat colour
  const VEER = opts.flash ? flatPal(opts.flash) : NEAR_PAL, VEER_FAR = opts.flash ? flatPal(opts.flash) : FAR_PAL;
  const head = face === 'fierce' ? HEAD_FIERCE : face === 'hurt' ? HEAD_HURT : face === 'smear' ? HEAD_SMEAR : HEAD;
  const at = (p: Vec, rot: number, q: Vec) => ({ x: p.x + Math.cos(rot) * q.x - Math.sin(rot) * q.y, y: p.y + Math.sin(rot) * q.x + Math.cos(rot) * q.y });
  const hr = j.headRot;

  // the turban's tail, behind everything
  partAt(g, TURBAN_TAIL, VEER, at(j.head, hr, { x: -2.7 * HEAD_K, y: -2.2 * HEAD_K - 1.2 }), hr + 0.35 + sw * 0.1, HEAD_K * 0.9);
  // the far arm
  partOnBone(g, UPPER_ARM, VEER_FAR, j.shB, j.elB, 1, false, 1, LIMB);
  partOnBone(g, FOREARM, VEER_FAR, j.elB, j.haB, 1, false, 1, LIMB);
  partOnBone(g, FIST, VEER_FAR, j.haB, vadd(j.haB, vsub(j.haB, j.elB)), 0, false, LIMB);
  // the far leg and the far half of the tunic
  partOnBone(g, THIGH, VEER_FAR, j.hpB, j.knB, 1, false, 1, LIMB);
  partOnBone(g, SHIN, VEER_FAR, j.knB, j.anB, 1, false, 1, LIMB);
  partOnBone(g, FOOT, VEER_FAR, j.anB, j.toeB, 0, false, 1.15);
  partAt(g, SKIRT, VEER_FAR, j.hpB, skirtTurn(j.hpB, j.knB, -0.05), 1, BODY, 1);
  // the near leg and its half of the tunic
  partOnBone(g, THIGH, VEER, j.hpF, j.knF, 1, false, 1, LIMB);
  partOnBone(g, SHIN, VEER, j.knF, j.anF, 1, false, 1, LIMB);
  partOnBone(g, FOOT, VEER, j.anF, j.toeF, 0, false, 1.15);
  partAt(g, SKIRT, VEER, j.hpF, skirtTurn(j.hpF, j.knF, 0.05), 1, BODY, 1);
  // the body, the neck, the head
  partOnBone(g, WAIST, VEER, j.hip, j.spine, 1, false, 1, BODY);
  partOnBone(g, CHEST, VEER, j.spine, j.neck, 1, false, 1, BODY);
  partOnBone(g, NECK, VEER, j.neck, j.head, 0, false, 1, 1.3);
  partAt(g, head, VEER, at(j.head, hr, { x: 0, y: -1.2 }), hr, HEAD_K, face === 'smear' ? 1.25 : 1, face === 'smear' ? 0.85 : 1);
  // the sash's knot at the front and its ends swinging
  const knot = vadd(vadd(j.hip, vmul(j.fLow, 2.7 * BODY)), vmul(j.uLow, 1.4));
  partAt(g, SASH_END, VEER, vadd(knot, { x: -0.3, y: 0.2 }), 0.15 + sw * 0.12);
  partAt(g, SASH_END, VEER, knot, -0.12 + sw * 0.08, 0.9);
  partAt(g, KNOT, VEER, knot, 0);
  // the talwar, then the sword arm over it
  if (opts.sword !== false) partOnBone(g, TALWAR, VEER, j.haF, j.swordTip, 0, (opts.edge ?? 1) < 0, 1, 1.4);
  partOnBone(g, UPPER_ARM, VEER, j.shF, j.elF, 1, false, 1, LIMB);
  partOnBone(g, FOREARM, VEER, j.elF, j.haF, 1, false, 1, LIMB);
  partOnBone(g, FIST, VEER, j.haF, vadd(j.haF, vsub(j.haF, j.elF)), 0, false, LIMB);
  // the chakra mark wakes when he fights
  const ch = opts.chakra ?? 0;
  if (ch > 0.02 && !opts.flash && face !== 'smear') {
    const m = at(at(j.head, hr, { x: 0, y: -1.2 }), hr, { x: (25 * HEAD_K) / ART, y: (-20.5 * HEAD_K) / ART });
    g.save(); g.globalCompositeOperation = 'lighter';
    const r = 1.1 + 0.9 * ch, gr = g.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
    gr.addColorStop(0, `rgba(120,255,235,${0.75 * ch})`); gr.addColorStop(1, 'rgba(60,220,200,0)');
    g.fillStyle = gr; g.fillRect(m.x - r, m.y - r, r * 2, r * 2); g.restore();
  }
}
/** the talwar alone (for a blade that has to be drawn apart from the body) */
export function drawTalwar(g: CanvasRenderingContext2D, j: Joints, edge: number) { partOnBone(g, TALWAR, NEAR_PAL, j.haF, j.swordTip, 0, edge < 0, 1, 1.4); }
const NEAR_PAL = VEER, FAR_PAL = VEER_FAR;
const flats = new Map<string, Palette>();
function flatPal(c: string): Palette { let p = flats.get(c); if (!p) { p = Object.fromEntries(Object.keys(VEER).map((k) => [k, c])); flats.set(c, p); } return p; }
/** a skirt half hangs between straight down and along its thigh */
function skirtTurn(hp: Vec, kn: Vec, bias: number) {
  const a = Math.atan2(kn.y - hp.y, kn.x - hp.x) - Math.PI / 2;
  return a * 0.6 + bias;
}
export { ART };
