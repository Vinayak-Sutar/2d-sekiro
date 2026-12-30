import { T } from '../tuning';
import type { Perilous } from '../combat/hitbox';
import type { Enemy } from '../enemies/enemy';
import type { World } from '../world';
import { drawPromptLine } from './prompts';

/**
 * How the game says "this one cannot be guarded", and what to do about it.
 *
 * **Three signs**, painted in vermilion over the attacker as his windup begins. All of them are read the same way:
 * *the red is his blow, the gold dot (the bindu) is you*, and the dot goes where you should be.
 *  - **the spear, the dot on its shaft:** a thrust. Dash into it and step on it (the stamp counter, Mikiri).
 *  - **the half moon, the dot above it:** a low blow. Jump, and come down on him (the jump counter).
 *  - **the noose, the dot outside it:** a grab, a breath, a weight coming down. Be gone (dash away).
 *
 * They differ in shape, in where the dot goes, in the stroke that shows for a moment along the way the blow will
 * travel, and in sound; never in colour alone. Red still means one thing: a guard will not stop it. The body says the
 * same as the sign, for those who look there instead: point drawn back level, weapon laid on the ground, hands open.
 *
 * Dev panel: `perilHints.tint` gives each sign its own colour as well; `perilHints.on` adds the teaching aids below:
 *
 *  1. a badge over the attacker: its own colour, shape and word for each kind of attack;
 *  2. the ground it will cover: a spear-lane for a thrust, a flat arc for a sweep;
 *  3. the answer over the hero's head: the real key, with a bar that runs out as the blow lands.
 */
export const PERIL: Record<Perilous, { color: string; rgb: string; dark: string; word: string }> = {
  thrust: { color: '#ff3b26', rgb: '255,59,38', dark: '#2a0805', word: 'THRUST' },
  sweep: { color: '#ffb02e', rgb: '255,176,46', dark: '#2a1a02', word: 'SWEEP' },
  grab: { color: '#b98cff', rgb: '185,140,255', dark: '#190a2e', word: 'GRAB' },
};

const SANS = '"Trebuchet MS", "Segoe UI", sans-serif';

/** Dev panel. `on`: the teaching aids as well. `tint`: each sign in a colour of its own. */
export const perilHints = { on: false, tint: false };

const RED = '#f5301c', RED_LIT = '#ff8a5c', INK = '#1c0503', BINDU = '#ffd25e';

/**
 * One of the three signs, `s` px to a side or so, at the origin. `dir` = the way the blow goes; `k` 0..1 = the dot on
 * its way to where the hero should be.
 */
export function perilGlyph(c: CanvasRenderingContext2D, kind: Perilous, s: number, dir: number, k = 1, col = RED, lit = RED_LIT) {
  const e = 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3), u = s / 30;
  c.save(); c.scale(u * dir, u); c.lineCap = 'round'; c.lineJoin = 'round';
  /** the shape three times over: ink round it, the colour, a stroke of light */
  const paint = (shape: () => void) => { shape(); c.strokeStyle = INK; c.lineWidth = 4.6; c.stroke(); c.fillStyle = col; c.fill(); };
  let from: [number, number], to: [number, number];
  if (kind === 'thrust') {
    // a leaf of steel, a tuft of hair where it is bound on, and a long thin shaft
    paint(() => { c.beginPath(); c.moveTo(-22, -1.3); c.lineTo(0, -1.3); c.lineTo(0, 1.3); c.lineTo(-22, 1.3); c.closePath(); });
    paint(() => { c.beginPath(); c.moveTo(1, -2.2); c.lineTo(-4.5, 7.6); c.lineTo(-1.2, 6.6); c.lineTo(-0.6, 9.6); c.lineTo(3.4, 2); c.closePath(); });
    paint(() => { c.beginPath(); c.moveTo(1, 0); c.bezierCurveTo(4, -8.6, 10, -7.2, 24, 0); c.bezierCurveTo(10, 7.2, 4, 8.6, 1, 0); c.closePath(); });
    c.strokeStyle = lit; c.lineWidth = 1.3; c.beginPath(); c.moveTo(4.5, 0); c.lineTo(18.5, 0); c.stroke();
    from = [20, -13]; to = [-10, -6.9];
  } else if (kind === 'sweep') {
    // broad and lying on its back: it goes by under you
    paint(() => { c.beginPath(); c.moveTo(-19, -4.5); c.quadraticCurveTo(0, 25, 19, -4.5); c.quadraticCurveTo(0, 9.5, -19, -4.5); c.closePath(); });
    c.strokeStyle = lit; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-9, 5.4); c.quadraticCurveTo(0, 10, 9, 5.4); c.stroke();
    from = [0, 0]; to = [0, -10.5];
  } else {
    // a rope with its end through its own eye
    const rope = (w: number, k2: string) => { c.strokeStyle = k2; c.lineWidth = w; c.beginPath(); c.ellipse(-4, 0, 10.4, 10.4, 0, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(-10.5, 8.2); c.quadraticCurveTo(-4, 14.6, 5, 13.2); c.stroke(); };
    rope(8.4, INK); rope(4, col); c.strokeStyle = lit; c.lineWidth = 1.3; c.beginPath(); c.arc(-4, 0, 10.8, -2.6, -1.0); c.stroke();
    from = [-4, 0]; to = [16.5, -7.5];
  }
  const x = from[0] + (to[0] - from[0]) * e, y = from[1] + (to[1] - from[1]) * e;
  c.fillStyle = INK; c.beginPath(); c.arc(x, y, 5.4, 0, Math.PI * 2); c.fill();
  c.fillStyle = BINDU; c.beginPath(); c.arc(x, y, 3.7, 0, Math.PI * 2); c.fill(); c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(x - 1, y - 1.1, 1.3, 0, Math.PI * 2); c.fill();
  c.restore();
}

/** The sign over an attacker: it flares as the windup starts and is gone before the blow. */
export function drawDangerSign(ctx: CanvasRenderingContext2D, x: number, y: number, kind: Perilous, t: number, hit: number, dir: number) {
  const life = Math.min(42, Math.max(20, hit * 0.8)); if (t > life) return;
  const a = t < 3 ? t / 3 : t > life - 8 ? (life - t) / 8 : 1, pop = 1 + Math.max(0, 1 - t / 6) * 0.6, rgb = perilRgb(kind), tint = perilHints.tint;
  ctx.save(); ctx.translate(x, y); ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 30 * pop); g.addColorStop(0, `rgba(${rgb},0.5)`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.fillRect(-32 * pop, -32 * pop, 64 * pop, 64 * pop);
  ctx.globalCompositeOperation = 'source-over';
  if (t < 12) { ctx.strokeStyle = `rgba(${rgb},${0.8 * (1 - t / 12)})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 13 + t * 2.4, 0, Math.PI * 2); ctx.stroke(); }
  perilGlyph(ctx, kind, 30 * pop, dir, (t - 4) / 9, tint ? PERIL[kind].color : RED, tint ? '#ffffff' : RED_LIT);
  ctx.restore();
}

/** What the three mean, in one line (the pause screen). */
export function drawPerilLegend(c: CanvasRenderingContext2D, cx: number, y: number) {
  c.save(); c.font = 'italic 10px "Palatino Linotype", "Book Antiqua", Georgia, serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
  (['thrust', 'sweep', 'grab'] as const).forEach((k, i) => { const x = cx + (i - 1) * 176 - 62; c.save(); c.translate(x, y); perilGlyph(c, k, 19, 1); c.restore(); c.fillStyle = '#f3e7cc'; c.fillText(['dash into it: step on it', 'jump, and land on him', 'dash away from him'][i], x + 21, y); });
  c.restore();
}

/** Where the blow will go, for a moment as the sign appears: one stroke level at the chest, one along the floor, or a rope drawn round him. */
function drawPerilStroke(c: CanvasRenderingContext2D, e: Enemy, fx: number, fy: number) {
  const t = e.perilousT, L = 26; if (t > L || e.roams || (e.perilous === 'grab' && e.w < 60)) return; // (never a mark on ground he is about to leave)
  const kind = e.perilous!, o = 1 - Math.pow(1 - Math.min(1, t / 9), 3), a = 0.75 * (t < L - 12 ? 1 : (L - t) / 12), rgb = perilRgb(kind), w = e.w / 2;
  c.save(); c.translate(fx, fy); c.scale(e.facing, 1); c.lineCap = 'round';
  /** a brush stroke: thick where it starts, nothing where it ends */
  const brush = (x0: number, x1: number, y: number, h: number) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.beginPath(); c.moveTo(x0, y - h); c.quadraticCurveTo((x0 + x1) / 2, y - h * 0.8, x1, y); c.quadraticCurveTo((x0 + x1) / 2, y + h * 0.8, x0, y + h); c.closePath(); c.fill(); };
  if (kind === 'thrust') brush(w * 0.6, w * 0.6 + 150 * o, -28, 3.4);
  else if (kind === 'sweep') { brush(-w * 0.4, w + 120 * o, -3, 3.2); brush(-w * 0.4, -w - 44 * o, -3, 2.4); }
  else { c.strokeStyle = `rgba(${rgb},${a})`; c.lineWidth = 3; c.beginPath(); c.ellipse(0, -4, w + 78 - 26 * o, 11 - 3 * o, 0, 0, Math.PI * 2); c.stroke(); }
  c.restore();
}

/** The badge over an attacker's head. `dir` = the way the attacker faces. */
export function drawPerilBadge(ctx: CanvasRenderingContext2D, x: number, y: number, kind: Perilous, t: number, hit: number, dir: number) {
  const P = PERIL[kind];
  const fade = t > hit + 8 ? Math.max(0, 1 - (t - hit - 8) / 8) : Math.min(1, t / 4);
  if (fade <= 0) return;
  const pop = 1 + Math.max(0, 1 - t / 7) * 0.9;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = fade;
  // a burst on the first frames so the eye goes to it
  if (t < 14) {
    ctx.strokeStyle = P.color;
    ctx.lineWidth = 2 * (1 - t / 14);
    ctx.beginPath(); ctx.arc(0, 0, 12 + t * 1.8, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.scale(pop, pop);
  // plate: a diamond for the thrust, a wide lozenge for the sweep, a disc for the grab
  const plate = (g: number) => {
    ctx.beginPath();
    if (kind === 'thrust') { ctx.moveTo(0, -13 - g); ctx.lineTo(13 + g, 0); ctx.lineTo(0, 13 + g); ctx.lineTo(-13 - g, 0); ctx.closePath(); }
    else if (kind === 'sweep') ctx.roundRect(-16 - g, -9.5 - g, 32 + g * 2, 19 + g * 2, 4);
    else ctx.arc(0, 0, 11.5 + g, 0, Math.PI * 2);
  };
  ctx.fillStyle = P.dark; plate(2.2); ctx.fill();
  ctx.fillStyle = P.color; plate(0); ctx.fill();
  // pictogram, cut out in dark
  ctx.scale(dir, 1);
  ctx.strokeStyle = ctx.fillStyle = P.dark;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  if (kind === 'thrust') {
    ctx.moveTo(-7, 0); ctx.lineTo(3, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8.5, 0); ctx.lineTo(1.5, -4.2); ctx.lineTo(1.5, 4.2); ctx.closePath(); ctx.fill();
  } else if (kind === 'sweep') {
    ctx.moveTo(-10, 0.5); ctx.quadraticCurveTo(0, 8, 9, 2.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, -1); ctx.lineTo(9.6, 5.4); ctx.lineTo(5.6, 0.2); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-3.5, -2.6); ctx.lineTo(0, -6); ctx.lineTo(3.5, -2.6); ctx.stroke();
  } else {
    for (const a of [-0.7, 0, 0.7]) {
      ctx.beginPath(); ctx.moveTo(-5, a * 4); ctx.quadraticCurveTo(2, a * 11, 6.5, a * 5); ctx.stroke();
    }
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.font = `bold 7px ${SANS}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.6; ctx.strokeStyle = P.dark; ctx.lineJoin = 'round';
  const ty = y - (kind === 'sweep' ? 17 : 20);
  ctx.strokeText(P.word, x, ty);
  ctx.fillStyle = P.color; ctx.fillText(P.word, x, ty);
  ctx.restore();
}

/** The ground the attack will cover, drawn under the fighters. Fills up as the blow nears. */
export function drawPerilGround(ctx: CanvasRenderingContext2D, e: Enemy, fx: number, fy: number) {
  if (!e.perilLive() || e.perilHops > 1) return;
  if (!perilHints.on) { drawPerilStroke(ctx, e, fx, fy); return; }
  const kind = e.perilous!, P = PERIL[kind];
  const k = Math.min(1, e.perilousT / Math.max(1, e.perilHit));
  const a = Math.min(1, e.perilousT / 6);
  ctx.save();
  ctx.translate(fx, fy);
  ctx.scale(e.facing, 1);
  if (kind === 'thrust') {
    // a lane at spear height that fills toward its far end
    const L = 170, y = -e.h * 0.5, h = 8;
    const g = ctx.createLinearGradient(10, 0, L, 0);
    g.addColorStop(0, `rgba(${P.rgb},${0.34 * a})`);
    g.addColorStop(1, `rgba(${P.rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(8, y - h); ctx.lineTo(L, y); ctx.lineTo(8, y + h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = P.color;
    ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 0; i < 4; i++) {
      const u = (i + (e.perilousT * 0.07) % 1) / 4;
      ctx.globalAlpha = a * (1 - u) * 0.9;
      const x = 18 + u * (L - 40), s = 5 * (1 - u * 0.6);
      ctx.beginPath(); ctx.moveTo(x - s * 0.7, y - s); ctx.lineTo(x, y); ctx.lineTo(x - s * 0.7, y + s); ctx.stroke();
    }
  } else if (kind === 'sweep') {
    // a flat disc on the floor: everything standing on it is hit
    const R = 118;
    ctx.scale(1, 0.085);
    ctx.fillStyle = `rgba(${P.rgb},${0.2 * a})`;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${P.rgb},${0.45 * a})`;
    ctx.beginPath(); ctx.arc(0, 0, R * k, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); ctx.save(); ctx.translate(fx, fy); ctx.scale(1, 0.085);
    ctx.strokeStyle = P.color; ctx.globalAlpha = a; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

/** The attack Sen most needs to answer right now. */
export function nearestPeril(w: World): Enemy | null {
  const p = w.player;
  let best: Enemy | null = null, bd = Infinity;
  for (const e of w.enemies) {
    if (!e.perilLive()) continue;
    const d = Math.abs(e.cx - p.cx);
    if (d > 250 || Math.abs(e.feetY - (p.y + p.h)) > 130) continue;
    if (e.perilous === 'thrust' && e.facing !== (Math.sign(p.cx - e.cx) || e.facing)) continue;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

/** The answer, over Sen's head: a key cap, what it does, and the time left. */
export function drawCounterPrompt(ctx: CanvasRenderingContext2D, w: World, x: number, top: number) {
  const p = w.player;
  if (!perilHints.on) return;
  if (p.state === 'dead' || p.state === 'mikiri' || p.state === 'kick' || p.state === 'deathblow') return;
  const e = nearestPeril(w);
  if (!e) return;
  const kind = e.perilous!, P = PERIL[kind];
  const kick = kind === 'sweep' && p.footholdBelow(w) !== null;
  const toE = Math.sign(e.cx - p.cx) || 1;
  const text = kind === 'thrust' ? (toE > 0 ? '{dash}  INTO IT  ▶▶' : '◀◀  INTO IT  {dash}')
    : kind === 'grab' ? (toE > 0 ? '◀◀  GET AWAY  {dash}' : '{dash}  GET AWAY  ▶▶')
    : kick ? '▼  LAND ON HIM  ▼' : p.onGround ? '▲  {jump}  ONTO HIM' : '▲  OVER IT';
  // lit = pressing it now works
  const lit = kick || (kind === 'thrust' ? p.canMikiri(e) : kind === 'sweep' ? p.onGround : true);
  const bw = kind === 'grab' ? 100 : 92, bh = 15, y = top - 24;
  const pulse = 0.5 + 0.5 * Math.sin(w.frame * 0.5);
  const s = 1 + Math.max(0, 1 - e.perilousT / 6) * 0.35 + (kick ? 0.1 + 0.06 * pulse : 0);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.globalAlpha = Math.min(1, e.perilousT / 3);
  if (lit) {
    ctx.fillStyle = `rgba(${P.rgb},${0.25 + 0.25 * pulse})`;
    ctx.beginPath(); ctx.roundRect(-bw / 2 - 4, -bh / 2 - 4, bw + 8, bh + 8, 7); ctx.fill();
  }
  ctx.fillStyle = P.dark;
  ctx.beginPath(); ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 4); ctx.fill();
  ctx.strokeStyle = P.color; ctx.lineWidth = lit ? 1.6 : 0.8; ctx.stroke();
  drawPromptLine(ctx, 0, -0.5, text, 8, lit ? '#fff3e2' : P.color);
  // time left until the blow lands
  const left = Math.max(0, 1 - e.perilousT / Math.max(1, e.perilHit));
  ctx.fillStyle = P.color;
  ctx.fillRect((-bw / 2 + 3) * left, bh / 2 + 1.5, (bw - 6) * left, 2.2);
  ctx.restore();
}

/** Colour of a perilous attacker's aura (red for anything unnamed). */
export const perilRgb = (k: Perilous | null) => (k && (perilHints.on || perilHints.tint) ? PERIL[k].rgb : '255,60,40');
export const perilCap = (k: Perilous) => (k === 'sweep' ? T.kickUntil : T.mikiriUntil);
