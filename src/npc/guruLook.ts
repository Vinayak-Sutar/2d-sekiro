import { TAU, clamp } from '../core/math';
import type { NpcLook, NpcState } from './npc';

/**
 * The comic sword guru (prototype A: bald, round, a palm-leaf fan, an orange dhoti), at home on his string cot, his
 * sword stuck in the ground behind him with a towel drying on it. Drawn like the painted hero: flat colour, one
 * shadow shape, an ink line. A stand-in until the look is chosen; everything else works with any NpcLook.
 */
type C = CanvasRenderingContext2D;
const INK = '#23140d', SKIN = '#b5754a', SKIN_D = '#8d5233', SKIN_L = '#d0915f', HAIR = '#3a3330', HAIR_L = '#6d625b';

/** fill, a shadow kept inside it, then the line round it */
function shape(c: C, path: () => void, fill: string, lw = 0.7, shade?: () => void) {
  c.beginPath(); path(); c.fillStyle = fill; c.fill();
  if (shade) { c.save(); c.beginPath(); path(); c.clip(); shade(); c.restore(); }
  if (lw) { c.beginPath(); path(); c.strokeStyle = INK; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(); }
}
const blob = (c: C, x: number, y: number, rx: number, ry: number, col: string, rot = 0) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU); c.fill(); };
const line = (c: C, col: string, w: number, path: () => void) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); path(); c.stroke(); };
/** a limb: a thick line with an ink edge and a shadow along its underside */
function limb(c: C, p: [number, number][], w: number, col: string, dark: string) {
  const run = () => { c.moveTo(...p[0]); c.quadraticCurveTo(...p[1], ...p[2]); };
  line(c, INK, w + 1.3, run); line(c, col, w, run);
  c.save(); c.translate(0, w * 0.26); line(c, dark, w * 0.42, run); c.restore();
}

/** The head, about 20 units across round (0, 0), looking a little past us to +x. */
export function guruHead(c: C, s: NpcState) {
  const m = s.mood, t = s.t, up = m === 'shocked' ? 1 : 0, shut = m === 'sleepy' || m === 'laughing' || m === 'crying';
  c.save();
  // the hair round the back, behind the ear
  shape(c, () => {
    c.moveTo(-7.4, -7.6); c.quadraticCurveTo(-12.6, -7.4, -11.7, -3.8); c.quadraticCurveTo(-14, -1.6, -12.2, 1);
    c.quadraticCurveTo(-13.4, 4, -10.6, 5.4); c.quadraticCurveTo(-9.6, 8.2, -6, 7); c.lineTo(-3, 0); c.closePath();
  }, HAIR, 0.8, () => { line(c, HAIR_L, 0.7, () => { c.moveTo(-10.6, -5); c.quadraticCurveTo(-12, -2, -10.6, 2); c.moveTo(-8.6, -6); c.quadraticCurveTo(-9.8, 0, -8.6, 5); }); });
  // the skull, and more cheek than skull
  const skull = () => {
    c.moveTo(-7.9, -5.5); c.bezierCurveTo(-7.4, -12.4, 6.8, -13.6, 8.9, -5.4); c.quadraticCurveTo(9.4, -3.6, 9.2, -1.8);
    c.bezierCurveTo(12, 1, 11.4, 7.6, 8, 10); c.bezierCurveTo(5.4, 13, -1.8, 13.4, -5.4, 10.4); c.bezierCurveTo(-9.4, 8, -9.6, 0, -7.9, -5.5); c.closePath();
  };
  shape(c, skull, SKIN, 0.85, () => {
    c.fillStyle = SKIN_D; c.beginPath(); c.moveTo(-12, -9); c.bezierCurveTo(-4, -3, -7, 8, 1, 10.2); c.bezierCurveTo(5, 11.6, 9, 9.4, 13, 6); c.lineTo(12, 16); c.lineTo(-14, 16); c.closePath(); c.fill();
    blob(c, 2.6, -9.2, 4.4, 1.9, SKIN_L, -0.12); // the shine on top
    blob(c, 8.2, 4.2, 2.5, 1.8, 'rgba(214,96,62,0.42)'); blob(c, -1.4, 4.8, 2.7, 1.8, 'rgba(214,96,62,0.36)');
  });
  // what is left of his hair, combed over with great care
  for (const [a, b] of [[-0.4, 6.2], [0.9, 6.9], [2.1, 7.0]] as const) line(c, HAIR, 0.55, () => { c.moveTo(-7.6, -6.6 + a); c.bezierCurveTo(-3, -13.6 + a * 1.1 - up * 2.2, 3, -12.8 + a - up * 3.4, b, -9.3 + a * 0.9 - up * 4.4); });
  // the ear
  shape(c, () => { c.moveTo(-7.2, -2.6); c.bezierCurveTo(-11.4, -5.4, -12, 2, -8.8, 4.6); c.quadraticCurveTo(-7, 6, -6.2, 3.4); c.quadraticCurveTo(-5.4, 0, -7.2, -2.6); c.closePath(); }, SKIN, 0.75,
    () => { line(c, SKIN_D, 0.9, () => { c.moveTo(-8, -1.4); c.quadraticCurveTo(-10.2, 0, -8, 2.6); }); });
  // three lines of ash and a red mark
  for (let i = 0; i < 3; i++) line(c, 'rgba(244,236,220,0.92)', 0.75, () => { c.moveTo(-0.4, -7.6 + i * 1.35); c.quadraticCurveTo(3.4, -8.2 + i * 1.35, 7.4, -7.3 + i * 1.3); });
  blob(c, 4.7, -5.6, 0.95, 1.2, '#c5281c');
  // eyes
  const eyes: [number, number, number][] = [[1, -1.3, 2.5], [7, -1.4, 1.95]], big = up ? 1.42 : 1;
  for (const [x, y, r] of eyes) {
    if (shut) {
      const d = m === 'laughing' ? -1.5 : 1.2;
      line(c, INK, 0.95, () => { c.moveTo(x - r * 0.95, y + 0.5); c.quadraticCurveTo(x, y + 0.5 + d, x + r * 0.95, y + 0.4); });
      if (m === 'crying') line(c, INK, 0.5, () => { c.moveTo(x - r * 0.7, y + 1.9); c.quadraticCurveTo(x, y + 2.8, x + r * 0.7, y + 1.8); });
      continue;
    }
    const ry = r * (up ? 1.2 : 0.95) * (up ? 1 : 1), rx = r * (up ? 1.12 : 1), blink = (t % 4.3) < 0.13 ? 1 : 0;
    const lid = up ? 0 : blink ? 1 : m === 'smug' ? 0.56 : 0.44; // (never quite awake)
    shape(c, () => c.ellipse(x, y, rx, ry, 0, 0, TAU), '#f8f0df', 0.6, () => {
      const px = x + (up ? 0.1 : m === 'smug' ? 0.95 : 0.55);
      blob(c, px, y + (up ? 0 : 0.35), up ? 0.6 : 1.08, up ? 0.65 : 1.15, '#20120c'); blob(c, px + 0.3, y - 0.2, 0.3, 0.3, '#fff');
      if (lid) { c.fillStyle = SKIN_D; c.fillRect(x - rx - 1, y - ry - 1, rx * 2 + 2, ry * 2 * lid + 1); line(c, INK, 0.8, () => { c.moveTo(x - rx, y - ry + ry * 2 * lid); c.lineTo(x + rx, y - ry + ry * 2 * lid - 0.1); }); }
    });
    line(c, 'rgba(96,48,28,0.8)', 0.5, () => { c.moveTo(x - r * 0.8, y + r * 1.2 * big); c.quadraticCurveTo(x, y + r * 1.55 * big, x + r * 0.8, y + r * 1.15 * big); });
  }
  // the brows do most of the acting
  const br: Record<string, [number, number, number]> = { calm: [0, 0, 0.1], smug: [-1.9, 0.5, 0.2], shocked: [-3, -3, 1.2], sleepy: [-0.3, -0.3, 0.7], crying: [-0.6, -0.6, -1.4], laughing: [-1.4, -1.4, 0.9] };
  const [b1, b2, arch] = br[m];
  for (const [x, y, w, d, inn] of [[1, -4.4, 2.9, b1, 1], [7.1, -4.5, 2.2, b2, -1]] as const) {
    const q = m === 'crying' ? inn * -1.0 : 0;
    line(c, INK, 1.9, () => { c.moveTo(x - w, y + d + 0.5 + q * -0.9); c.quadraticCurveTo(x, y + d - 0.9 - arch, x + w, y + d + 0.4 + q * 0.9); });
    line(c, HAIR, 1.2, () => { c.moveTo(x - w, y + d + 0.5 + q * -0.9); c.quadraticCurveTo(x, y + d - 0.9 - arch, x + w, y + d + 0.4 + q * 0.9); });
  }
  // the mouth, under the moustache
  const o = s.mouth, wide = m === 'shocked' ? Math.max(0.75, o) : m === 'laughing' ? Math.max(0.65, o) : m === 'crying' ? Math.max(0.4, o) : o;
  if (wide > 0.08) shape(c, () => {
    if (m === 'crying') { c.moveTo(1.6, 9.4); c.quadraticCurveTo(5, 9.2 - 4.4 * wide - 0.4, 8.2, 9.2); c.quadraticCurveTo(5, 9.6 + wide, 1.6, 9.4); }
    else c.ellipse(4.9, 7.6 + wide * 1.0, m === 'laughing' ? 3.3 : 2.1 + 0.5 * wide, 0.5 + 2.2 * wide, 0, 0, TAU);
  }, '#4a130f', 0.6, () => { blob(c, 5, 10.1 + wide * 0.5, 2, 1.1, '#c8564a'); if (m === 'laughing') { c.fillStyle = '#f6ecd8'; c.fillRect(1, 6.4, 8, 1.2); } });
  else line(c, INK, 0.8, () => { if (m === 'smug') { c.moveTo(3, 8.4); c.quadraticCurveTo(6.4, 9, 8.6, 7.2); } else { c.moveTo(3.2, 8.5); c.quadraticCurveTo(5.2, 8.2, 7.2, 8.4); } });
  // the moustache: his one vanity, waxed to points
  const wag = Math.sin(t * 17) * o * 0.7, lift = m === 'smug' ? 0.8 : m === 'shocked' ? 1.8 : m === 'crying' || m === 'sleepy' ? -1.3 : 0.3;
  shape(c, () => {
    c.moveTo(5.1, 4.9); c.bezierCurveTo(2.6, 4.2, 0, 6.2 + wag * 0.4, -2.2, 6.0 - lift + wag); c.quadraticCurveTo(-3.6, 5.4 - lift, -3.2, 3.9 - lift * 1.2 + wag);
    c.quadraticCurveTo(-5, 6.6 - lift, -2.4, 7.8 - lift * 0.8 + wag); c.bezierCurveTo(0.4, 8.8, 3.4, 8, 5.1, 6.9);
    c.bezierCurveTo(6.8, 8, 9, 8.4, 10.6, 7.4 - lift * 0.8 - wag); c.quadraticCurveTo(12.6, 6.2 - lift, 11.2, 3.9 - lift * 1.2 - wag);
    c.quadraticCurveTo(11.2, 5.6 - lift, 9.9, 5.8 - lift - wag); c.bezierCurveTo(8.6, 6, 7.2, 4.2, 5.1, 4.9); c.closePath();
  }, HAIR, 0.6, () => line(c, HAIR_L, 0.45, () => { c.moveTo(4, 5.8); c.quadraticCurveTo(1, 6.4, -2, 6.9 - lift); c.moveTo(6.4, 5.8); c.quadraticCurveTo(8.4, 6.8, 10.4, 6.5 - lift); }));
  // the nose over it all
  shape(c, () => { c.moveTo(4.1, -1.2); c.bezierCurveTo(4.4, 0.8, 2.2, 2.2, 2.5, 3.8); c.bezierCurveTo(2.8, 5.8, 7.8, 6.2, 8.1, 3.6); c.bezierCurveTo(8.2, 1.8, 6.1, 1.6, 5.7, -1); }, SKIN, 0,
    () => { blob(c, 4.2, 5.2, 3.6, 1.7, SKIN_D); blob(c, 5.8, 2.9, 1.1, 0.75, SKIN_L); });
  line(c, INK, 0.7, () => { c.moveTo(3.3, 1.8); c.bezierCurveTo(2.2, 2.6, 2.2, 5.2, 4.4, 5.1); c.moveTo(4.4, 5.1); c.bezierCurveTo(6.4, 5.8, 8.3, 5.2, 8.1, 3.5); c.quadraticCurveTo(7.9, 2, 6.5, 1.3); });
  line(c, SKIN_D, 0.7, () => { c.moveTo(-0.6, 11); c.quadraticCurveTo(3.4, 12.6, 7, 10.8); });
  if (m === 'crying') for (const [x, d] of [[0.2, 0], [8, 0.4]] as const) { const k = (t * 1.1 + d) % 1; c.globalAlpha = 1 - k; shape(c, () => { c.moveTo(x, 0.6 + k * 9); c.quadraticCurveTo(x + 1.6, 3.6 + k * 9, x, 4 + k * 9); c.quadraticCurveTo(x - 1.6, 3.6 + k * 9, x, 0.6 + k * 9); }, '#a9e2f5', 0.45); c.globalAlpha = 1; }
  if (m === 'sleepy') { // the bubble that comes and goes with his breath
    const r = 1.2 + 2.3 * (0.5 + 0.5 * Math.sin(t * 1.9));
    c.globalAlpha = 0.85; shape(c, () => c.arc(9.2 + r * 0.8, 4.6 + r * 0.3, r, 0, TAU), 'rgba(196,232,240,0.62)', 0.45); blob(c, 9 + r * 0.6, 4 - r * 0.1, r * 0.24, r * 0.34, '#fff'); c.globalAlpha = 1;
  }
  c.restore();
}

/** The fan: a cut palm leaf, stitched red at the rim. Held at (0, 0), the leaf up. */
function fan(c: C) {
  line(c, INK, 1.9, () => { c.moveTo(0, 2.4); c.lineTo(0, -6); }); line(c, '#8a5a2c', 1.1, () => { c.moveTo(0, 2.4); c.lineTo(0, -6); });
  shape(c, () => { c.moveTo(-1, -4.6); c.bezierCurveTo(-8.6, -5, -8.4, -15.6, -0.4, -16); c.bezierCurveTo(8.2, -15.8, 8.6, -5, 1, -4.6); c.closePath(); }, '#d8bd6c', 0.7, () => {
    for (let i = -4; i <= 4; i++) line(c, i % 2 ? '#a98a40' : '#c2a452', 0.5, () => { c.moveTo(0, -4.6); c.lineTo(i * 2.3, -16.5 + Math.abs(i) * 0.9); });
    line(c, '#b23a22', 1.3, () => { c.moveTo(-1, -4.6); c.bezierCurveTo(-8.6, -5, -8.4, -15.6, -0.4, -16); c.bezierCurveTo(8.2, -15.8, 8.6, -5, 1, -4.6); });
  });
}

/** Shoulders, belly and all, sitting; the seat at (0, 0). */
function torso(c: C, s: NpcState, breath: number) {
  // the towel's far end, down his back
  shape(c, () => { c.moveTo(-6, -22); c.bezierCurveTo(-13, -19, -13.5, -9, -12, -2.5); c.lineTo(-7.6, -2.8); c.lineTo(-4, -18); c.closePath(); }, '#eee0bd', 0.7, () => { c.fillStyle = '#cbb583'; c.fillRect(-9, -24, 8, 26); c.fillStyle = '#b23a22'; c.fillRect(-15, -5.4, 12, 1.3); });
  const b = breath * 0.7;
  shape(c, () => {
    c.moveTo(-6.6, -21.6); c.bezierCurveTo(-10.6, -18.4, -11, -7, -9.6, 0); c.lineTo(10, 0); c.bezierCurveTo(15.2 + b, -3.4, 13.6 + b, -11.6, 9.2 + b * 0.5, -14); c.bezierCurveTo(9.4, -18, 7.8, -21, 4.8, -22.2); c.closePath();
  }, SKIN, 0.8, () => {
    c.fillStyle = SKIN_D; c.beginPath(); c.moveTo(-14, -24); c.bezierCurveTo(-5, -14, -8, -5, 2, -2.4); c.bezierCurveTo(8, -1, 13, -3, 17, -7); c.lineTo(17, 3); c.lineTo(-14, 3); c.closePath(); c.fill();
    blob(c, 7.4 + b, -9.6, 3.2, 2.4, SKIN_L, -0.5);
    line(c, SKIN_D, 0.9, () => { c.moveTo(-1.4, -14.2); c.quadraticCurveTo(3.6, -11.6, 9.4, -14); }); // chest over belly
    blob(c, 8.2 + b, -5, 0.8, 1.05, '#5d301c');
  });
  // a string of rudraksha seeds
  for (let i = 0; i <= 11; i++) { const u = i / 11, x = -4.4 + 10 * u, y = -21.4 + Math.sin(u * Math.PI) * 9.4; blob(c, x, y, 0.95, 0.95, INK); blob(c, x, y, 0.66, 0.66, i % 2 ? '#6e3a22' : '#8a4c2c'); }
  // the towel over the near shoulder
  shape(c, () => { c.moveTo(-8.6, -20.4); c.bezierCurveTo(-7, -23.6, -3.4, -23.6, -1.8, -21.4); c.bezierCurveTo(-1, -15, -1.8, -9, -1.4, -4.4); c.lineTo(-7.2, -4); c.bezierCurveTo(-8.6, -9, -9.6, -15, -8.6, -20.4); c.closePath(); }, '#f6ebcd', 0.7, () => {
    c.fillStyle = '#d8c594'; c.fillRect(-11, -24, 4.2, 24); c.fillStyle = '#b23a22'; c.fillRect(-11, -7.3, 12, 1.3); c.fillRect(-11, -9.2, 12, 0.6);
    line(c, '#d8c594', 0.6, () => { c.moveTo(-3.8, -20); c.quadraticCurveTo(-4.6, -13, -3.8, -8); });
  });
}

export const GURU_LOOK: NpcLook = {
  top: 74,
  draw(c, s) {
    const t = s.t, m = s.mood, br = Math.sin(t * (m === 'sleepy' ? 1.9 : 2.6)), hop = m === 'shocked' ? Math.max(0, 1 - s.since * 5) * 3 : 0;
    const shake = m === 'laughing' ? Math.sin(t * 22) * 0.5 : m === 'crying' ? Math.sin(t * 13) * 0.35 : 0;
    // his sword: a clothes-line these days
    line(c, INK, 2.6, () => { c.moveTo(-26, 0); c.quadraticCurveTo(-27.6, -16, -24.6, -33); }); line(c, '#c3ccd6', 1.6, () => { c.moveTo(-26, 0); c.quadraticCurveTo(-27.6, -16, -24.6, -33); });
    line(c, INK, 2.8, () => { c.moveTo(-28, -32.4); c.lineTo(-21.2, -33.8); }); line(c, '#a9864a', 1.6, () => { c.moveTo(-28, -32.4); c.lineTo(-21.2, -33.8); });
    line(c, INK, 3, () => { c.moveTo(-24.5, -34); c.lineTo(-23.3, -40); }); line(c, '#6a3622', 1.9, () => { c.moveTo(-24.5, -34); c.lineTo(-23.3, -40); });
    const sw = Math.sin(t * 1.3) * 0.8;
    shape(c, () => { c.moveTo(-31, -32.6); c.quadraticCurveTo(-25, -35.4, -18.6, -33.8); c.quadraticCurveTo(-18.4 + sw, -26, -19.6 + sw * 1.6, -19.4); c.lineTo(-30 + sw * 1.6, -18.6); c.quadraticCurveTo(-30.4 + sw, -26, -31, -32.6); c.closePath(); }, '#e9d9b0', 0.7, () => { c.fillStyle = '#c9b27e'; c.fillRect(-26, -36, 3, 20); c.fillStyle = '#4b7d73'; c.fillRect(-33, -23.2, 18, 1.4); c.fillRect(-33, -21, 18, 0.6); });
    // the cot: turned legs, a rope bed that sags under him
    for (const x of [-18, 19]) shape(c, () => { c.moveTo(x - 1.9, -14); c.lineTo(x + 1.9, -14); c.quadraticCurveTo(x + 1, -10, x + 2, -7); c.quadraticCurveTo(x + 0.8, -4, x + 1.5, 0); c.lineTo(x - 1.5, 0); c.quadraticCurveTo(x - 0.8, -4, x - 2, -7); c.quadraticCurveTo(x - 1, -10, x - 1.9, -14); c.closePath(); }, '#7a4526', 0.7, () => { c.fillStyle = '#56301a'; c.fillRect(x - 3, -15, 2.4, 16); });
    shape(c, () => { c.moveTo(-19, -11.4); c.quadraticCurveTo(0, -5.4, 20, -11.4); c.lineTo(20, -8.8); c.quadraticCurveTo(0, -2.6, -19, -8.8); c.closePath(); }, '#cdb27a', 0.6, () => { for (let i = 0; i < 15; i++) line(c, '#94763f', 0.5, () => { c.moveTo(-20 + i * 2.8, -12); c.lineTo(-17.4 + i * 2.8, -2); }); });
    shape(c, () => c.roundRect(-21, -13.4, 43, 3, 1.4), '#8d5530', 0.7, () => { c.fillStyle = '#66391f'; c.fillRect(-22, -11.5, 46, 2); });
    // under it: his sandals and the water pot
    shape(c, () => { c.moveTo(-7, 0); c.quadraticCurveTo(-7.4, -4.6, -4.4, -5); c.lineTo(-4.8, -6.6); c.lineTo(-0.8, -6.6); c.lineTo(-1.2, -5); c.quadraticCurveTo(1.8, -4.6, 1.4, 0); c.closePath(); }, '#b98a3e', 0.6, () => { blob(c, -4.6, -3, 1, 1.5, '#ecc979'); c.fillStyle = '#86602a'; c.fillRect(-0.6, -7, 3, 8); });
    for (const x of [6, 11.6]) { shape(c, () => c.roundRect(x, -1.7, 5, 1.7, 0.5), '#8d5530', 0.55); blob(c, x + 3.8, -2.2, 0.6, 0.6, '#5a3019'); }

    c.save(); c.translate(shake, -12.4 - hop);
    // the dhoti: a hill of orange cloth, a foot out of each side
    const toe = m === 'sleepy' ? 0 : Math.sin(t * 5) * 0.18 * (m === 'smug' || m === 'laughing' ? 2 : 1);
    c.save(); c.translate(15.6, -1.6); c.rotate(-0.25 + toe);
    shape(c, () => { c.moveTo(-3, -2); c.quadraticCurveTo(2, -3.6, 4.8, -3.4); c.quadraticCurveTo(6.4, -2.8, 5.4, -1); c.quadraticCurveTo(2, 1.4, -3, 1); c.closePath(); }, SKIN, 0.65, () => { c.fillStyle = SKIN_D; c.fillRect(-4, -0.4, 12, 3); });
    for (let i = 0; i < 3; i++) blob(c, 5 - i * 0.25, -3.1 + i * 0.95, 0.75, 0.55, SKIN_L);
    c.restore();
    shape(c, () => { c.moveTo(-9.6, -4.4); c.bezierCurveTo(-16.6, -4.6, -18.8, -0.4, -16.4, 1.2); c.lineTo(15.4, 1.2); c.bezierCurveTo(18.6, -0.6, 17, -5, 10.8, -5); c.quadraticCurveTo(0, -7.2, -9.6, -4.4); c.closePath(); }, '#e07f24', 0.8, () => {
      c.fillStyle = '#b0571a'; c.beginPath(); c.moveTo(-19, 2); c.lineTo(-19, -3); c.quadraticCurveTo(-6, 0.6, 2, -1.4); c.quadraticCurveTo(10, -3.4, 19, -1); c.lineTo(19, 3); c.closePath(); c.fill();
      for (const x of [-10, -5, 0.5, 6, 11]) line(c, '#b0571a', 0.6, () => { c.moveTo(x * 0.7, -5.4); c.quadraticCurveTo(x, -2.6, x * 1.25, 1); });
      line(c, '#8f2413', 1, () => { c.moveTo(-17.4, 0.4); c.lineTo(17, 0.4); });
    });
    c.translate(0, -3.4); c.scale(1, 1 + br * 0.008);
    // the far arm: propped on his knee, or thrown up
    if (m === 'shocked') { limb(c, [[5, -18.6], [12, -21], [13.6, -29]], 3.7, SKIN_D, '#6f3d25'); blob(c, 14, -31, 2.5, 2.7, INK); blob(c, 14, -31, 1.9, 2.1, SKIN_D); }
    else limb(c, [[6, -18.4], [14.6, -13], [12.4, -3.4]], 3.8, SKIN_D, '#6f3d25');
    torso(c, s, br);
    // the head: it nods off with his breath
    c.save(); c.translate(1.4, -21); c.rotate(m === 'sleepy' ? 0.2 + br * 0.07 : m === 'smug' ? -0.12 : m === 'laughing' ? -0.2 + shake * 0.08 : m === 'crying' ? 0.12 : 0); c.translate(0.8, -9.4); c.scale(0.95, 0.95);
    guruHead(c, s);
    c.restore();
    // the near arm and the fan
    const flap = m === 'sleepy' ? 0 : Math.sin(t * (m === 'shocked' ? 26 : 6.5));
    const hand: [number, number] = m === 'sleepy' ? [4.6, -6.6] : m === 'shocked' ? [-13.4, -27.4] : [10.6 + flap * 0.5, -10.4 + flap * 0.4];
    c.save(); c.translate(...hand); c.rotate(m === 'sleepy' ? 1.9 : m === 'shocked' ? -0.5 + flap * 0.2 : 1.0 + flap * 0.3); fan(c); c.restore();
    limb(c, [[-6, -18], m === 'shocked' ? [-14.4, -18] : [-7.6, -5.4], hand], 4.2, SKIN, SKIN_D);
    blob(c, hand[0], hand[1], 2.75, 2.6, INK); blob(c, hand[0], hand[1], 2.2, 2.05, SKIN);
    for (let i = 0; i < 3; i++) line(c, SKIN_D, 0.45, () => { c.moveTo(hand[0] + 0.5, hand[1] - 0.9 + i * 0.9); c.lineTo(hand[0] + 1.9, hand[1] - 0.8 + i * 0.85); });
    c.restore();
    if (m === 'sleepy') { // Zzz
      c.font = 'italic bold 7px "Palatino Linotype", Georgia, serif'; c.textAlign = 'center';
      for (let i = 0; i < 3; i++) { const k = (t * 0.33 + i / 3) % 1; c.globalAlpha = Math.sin(k * Math.PI) * 0.9; c.save(); c.translate(15 + k * 9 + Math.sin(k * 6) * 2, -50 - k * 18); c.scale(0.6 + k * 0.7, 0.6 + k * 0.7); c.lineWidth = 1.8; c.strokeStyle = INK; c.strokeText('z', 0, 0); c.fillStyle = '#ffe9c0'; c.fillText('z', 0, 0); c.restore(); }
      c.globalAlpha = 1;
    }
  },
  portrait(c, s) {
    const br = Math.sin(s.t * 2.4), m = s.mood;
    c.save();
    c.save(); c.translate(-1.4, 29.5 + clamp(br, -1, 1) * 0.2); c.scale(1.12, 1.12); torso(c, s, br); c.restore();
    c.translate(m === 'laughing' ? Math.sin(s.t * 22) * 0.4 : 0, m === 'shocked' ? -Math.max(0, 1 - s.since * 5) * 3 : 0);
    c.rotate(m === 'sleepy' ? 0.14 + br * 0.04 : m === 'smug' ? -0.1 : m === 'crying' ? 0.08 : 0);
    c.scale(1.2, 1.2); c.translate(0, -1.5);
    guruHead(c, s);
    c.restore();
  },
};
