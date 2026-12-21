import { T } from '../tuning';
import type { Perilous } from '../combat/hitbox';
import type { Enemy } from '../enemies/enemy';
import type { World } from '../world';
import { drawPromptLine } from './prompts';

/**
 * How the game says "this one cannot be guarded".
 *
 * **The way it is played (Sekiro's):** one sign for every kind: a red 危 over the attacker for a moment as the
 * windup begins, with a sound. *Which* answer it needs is read from the body, by rules that hold for every foe:
 *  - **a sweep (jump it):** the weapon or the claws go down to the ground in the windup and drag through it,
 *    throwing dust and grit forward along the floor. If it touches the ground, leave the ground.
 *  - **a thrust (Mikiri):** the point drawn back level at the hip or chest, aimed at you.
 *  - **a grab (dodge):** weapon away or hands open, the body pulled back to spring.
 *
 * `perilHints.on` (dev panel: "Danger hints") brings back the old teaching aids: the coloured badges below, the
 * ground they cover, and the answer over Sen's head. Kept for the tutorial that will teach the three rules.
 *
 * The hints, in three places at once:
 *
 *  1. a badge over the attacker: its own colour, shape and word for each kind of attack;
 *  2. the ground it will cover: a spear-lane for a thrust, a flat arc for a sweep;
 *  3. the answer over Sen's head: the real key, with a bar that runs out as the blow lands.
 *
 * Thrust = red, point. Sweep = amber, flat arc. Grab = violet, claw. Never the same sign twice.
 */
export const PERIL: Record<Perilous, { color: string; rgb: string; dark: string; word: string }> = {
  thrust: { color: '#ff3b26', rgb: '255,59,38', dark: '#2a0805', word: 'THRUST' },
  sweep: { color: '#ffb02e', rgb: '255,176,46', dark: '#2a1a02', word: 'SWEEP' },
  grab: { color: '#b98cff', rgb: '185,140,255', dark: '#190a2e', word: 'GRAB' },
};

const SANS = '"Trebuchet MS", "Segoe UI", sans-serif';
const KANJI = '"Yu Mincho", "MS Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP", "Songti SC", serif';

/** The teaching aids (dev panel). Off: the danger sign only, and the body tells the rest. */
export const perilHints = { on: false };

/** Sekiro's sign: a red 危 that flares over the attacker as the windup starts and is gone before the blow. */
export function drawDangerSign(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, hit: number) {
  const life = Math.min(34, Math.max(18, hit * 0.7));
  if (t > life) return;
  const a = t < 3 ? t / 3 : t > life - 10 ? (life - t) / 10 : 1;
  const pop = 1 + Math.max(0, 1 - t / 6) * 0.6;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = a;
  // the flare behind it
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 26 * pop);
  g.addColorStop(0, 'rgba(255,60,30,0.55)'); g.addColorStop(1, 'rgba(255,30,10,0)');
  ctx.fillStyle = g; ctx.fillRect(-28 * pop, -28 * pop, 56 * pop, 56 * pop);
  ctx.globalCompositeOperation = 'source-over';
  if (t < 12) { ctx.strokeStyle = `rgba(255,70,40,${0.8 * (1 - t / 12)})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 10 + t * 2.4, 0, Math.PI * 2); ctx.stroke(); }
  ctx.scale(pop, pop);
  ctx.font = `bold 19px ${KANJI}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 3.2; ctx.strokeStyle = '#1c0503';
  ctx.strokeText('危', 0, 1);
  ctx.fillStyle = '#ff2a17'; ctx.fillText('危', 0, 1);
  ctx.restore();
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
  if (!perilHints.on || !e.perilLive() || e.perilHops > 1) return;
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
  const kick = kind === 'sweep' && p.kickTarget(w) !== null;
  const toE = Math.sign(e.cx - p.cx) || 1;
  const text = kind === 'thrust' ? (toE > 0 ? '{dash}  INTO IT  ▶▶' : '◀◀  INTO IT  {dash}')
    : kind === 'grab' ? (toE > 0 ? '◀◀  GET AWAY  {dash}' : '{dash}  GET AWAY  ▶▶')
    : kick ? '{jump}  KICK!  ▼' : p.onGround ? '▲  {jump}  OVER IT' : '▲  OVER IT';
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
export const perilRgb = (k: Perilous | null) => (k && perilHints.on ? PERIL[k].rgb : '255,60,40');
export const perilCap = (k: Perilous) => (k === 'sweep' ? T.kickUntil : T.mikiriUntil);
