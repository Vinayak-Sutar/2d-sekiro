import { T } from '../tuning';
import { clamp } from '../core/math';
import { input } from '../core/input';
import { skillFor } from '../skills/registry';
import type { SkillDef, SkillInput } from '../skills/skill';
import { SLOTS, inSlot } from '../skills/slots';
import { TOOLS, flask, toolAt } from '../tools/pouch';
import { TINT, drawSpellIcon } from '../render/spellIcons';
import { drawPromptLine } from './prompts';
import { portrait } from './heroes';
import type { World } from '../world';

const FONT = '"Palatino Linotype", "Book Antiqua", Georgia, serif';

function brushBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  if (w <= 0) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.15);
  ctx.quadraticCurveTo(x + w * 0.5, y - h * 0.15, x + w, y + h * 0.1);
  ctx.lineTo(x + w - 1.5, y + h * 0.9);
  ctx.quadraticCurveTo(x + w * 0.5, y + h * 1.1, x + 1, y + h);
  ctx.closePath();
  ctx.fill();
}

/**
 * Bottom left: the four spell slots with what they cost, the four tools and the flask with how many are left, and on a
 * keyboard the two sword skills that have a key of their own. Dim when they can't be used.
 */
function drawSkills(ctx: CanvasRenderingContext2D, w: World, y: number) {
  const p = w.player, pad = input.lastDevice === 'gamepad';
  const disc = (def: SkillDef, x: number, r: number, key: string, lit: boolean) => {
    const tool = def.stock !== undefined, n = tool ? p.left(def) : def.cost, ok = tool ? n > 0 : p.chakra >= def.cost, lack = p.lack.t > 0 && p.lack.id === def.id;
    const cx = x + (lack ? Math.sin(p.lack.t * 2) * 1.6 : 0);
    ctx.globalAlpha = ok || lack ? 1 : 0.42;
    ctx.fillStyle = 'rgba(22,18,15,0.78)'; ctx.beginPath(); ctx.arc(cx, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = lack ? '#e0503a' : lit ? '#ffd98c' : ok ? TINT[def.id] ?? '#f1e4c2' : 'rgba(241,228,194,0.5)'; ctx.lineWidth = lit || lack ? 1.8 : 1; ctx.stroke();
    drawSpellIcon(ctx, def.id, cx, y, r * 0.76);
    const num = tool && w.dev.stock ? '∞' : `${n}`;
    ctx.font = `bold ${tool ? 8 : 6.5}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.2; ctx.strokeStyle = '#16120f'; ctx.strokeText(num, cx + r * 0.8, y - r * 0.82);
    ctx.fillStyle = !tool ? '#8ff0ea' : n > 0 ? '#f7e6c6' : '#ff7a5a'; ctx.fillText(num, cx + r * 0.8, y - r * 0.82);
    drawPromptLine(ctx, x, y + r + 6.5, key, 6.5, '#f1e4c2');
    if (lit) { ctx.font = `italic 7px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 2.4; ctx.strokeText(def.hud, x, y - r - 8); ctx.fillStyle = '#ffd98c'; ctx.fillText(def.hud, x, y - r - 8); }
    ctx.globalAlpha = 1;
  };
  let x = 22;
  const trigger = (a: string, gap: number) => { if (pad) { drawPromptLine(ctx, x - 4, y, a, 6.5, '#f1e4c2'); x += gap; } };
  const spells = pad && input.held('magic'), tools = pad && input.held('tools');
  trigger('{magic}', 20);
  SLOTS.forEach((s, i) => { disc(inSlot(i), x, spells ? 12.2 : 11, `{${s}*}`, spells); x += 29; });
  x += 5;
  trigger('{tools}', 18);
  TOOLS.forEach((s, i) => { const def = toolAt(i); if (def) disc(def, x, tools ? 10.8 : 9.5, `{${s}*}`, tools); x += 26; });
  x += 5;
  const drink = flask();
  if (drink) { disc(drink, x, 10.5, '{heal}', false); x += 29; }
  if (!pad) for (const [inp, key] of [['down', '{ripple}'], ['up', '{fang}']] as [SkillInput, string][]) {
    const def = skillFor(inp);
    if (def) { disc(def, x, 8, key, false); x += 22; }
  }
  ctx.textBaseline = 'alphabetic';
}

/** Pran, gold, and the relics of this level: under the bars. A number that has just grown burns brighter. */
function drawPurse(ctx: CanvasRenderingContext2D, w: World, x: number, y: number) {
  const pu = w.purse, glow = (t: number) => clamp(1 - t / 40, 0, 1);
  ctx.save();
  ctx.font = `bold 9px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.6; ctx.strokeStyle = '#16120f'; ctx.lineJoin = 'round';
  const label = (text: string, at: number, col: string, k: number) => {
    ctx.strokeText(text, at, y); ctx.fillStyle = k > 0 ? '#ffffff' : col;
    ctx.globalAlpha = 1; ctx.fillText(text, at, y);
    if (k > 0) { ctx.globalAlpha = 1 - k; ctx.fillStyle = col; ctx.fillText(text, at, y); ctx.globalAlpha = 1; }
    return at + ctx.measureText(text).width;
  };
  // pran: a pale flame
  const fk = glow(pu.pranT), fs = 1 + fk * 0.3;
  ctx.fillStyle = '#16120f'; ctx.beginPath(); ctx.ellipse(x + 3, y + 0.5, 4.6 * fs, 5.6 * fs, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#9fe6ff'; ctx.beginPath(); ctx.moveTo(x + 3, y - 5.5 * fs); ctx.quadraticCurveTo(x + 7 * fs, y + 1, x + 3, y + 4.5 * fs); ctx.quadraticCurveTo(x - 1 * fs, y + 1, x + 3, y - 5.5 * fs); ctx.fill();
  ctx.fillStyle = '#f2fdff'; ctx.beginPath(); ctx.arc(x + 3, y + 1.6, 1.5, 0, Math.PI * 2); ctx.fill();
  let at = label(`${pu.pran}`, x + 10, '#bfeaff', fk) + 12;
  if (pu.lost && pu.lost.level === (w.level.id ?? 'level')) at = label(`(+${pu.lost.pran} where you fell)`, at - 8, 'rgba(191,234,255,0.7)', 0) + 12;
  // gold: a coin
  const gk = glow(pu.goldT);
  ctx.fillStyle = '#16120f'; ctx.beginPath(); ctx.arc(at + 3, y, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = gk > 0 ? '#ffe9a0' : '#e8b04a'; ctx.beginPath(); ctx.arc(at + 3, y, 3.7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a5a1a'; ctx.fillRect(at + 2, y - 1, 2, 2);
  at = label(`${pu.gold}`, at + 11, '#f0cc6a', gk) + 14;
  // relics of this level: a diamond for each, filled once found
  const total = w.loot.total;
  if (total) {
    const found = w.loot.found(pu), rk = glow(pu.relicT * 0.5);
    for (let i = 0; i < total; i++) {
      const cx = at + i * 10 + 3, s = i === found - 1 ? 1 + rk * 0.5 : 1;
      ctx.fillStyle = '#16120f'; ctx.beginPath(); ctx.moveTo(cx, y - 5 * s); ctx.lineTo(cx + 4.2 * s, y); ctx.lineTo(cx, y + 5 * s); ctx.lineTo(cx - 4.2 * s, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = i < found ? '#ffd56a' : 'rgba(240,220,170,0.28)';
      ctx.beginPath(); ctx.moveTo(cx, y - 3.4 * s); ctx.lineTo(cx + 2.8 * s, y); ctx.lineTo(cx, y + 3.4 * s); ctx.lineTo(cx - 2.8 * s, y); ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

/** A battle: how far along the field the line stands, and what there is to do. */
function drawFront(ctx: CanvasRenderingContext2D, b: NonNullable<World['battle']>, viewW: number, viewH: number) {
  if (b.scene) { // (a scene: nothing but how to pass it over)
    if (b.scene.t > 20) { drawPromptLine(ctx, viewW - 58, viewH - 16, '{dash} Hold to skip', 8, '#e9dcc0'); if (b.scene.skip > 0) { ctx.fillStyle = '#c9a14a'; ctx.fillRect(viewW - 98, viewH - 9, 80 * b.scene.skip, 1.6); } }
    return;
  }
  if (b.duel) return; // (his bar is at the bottom; there is nothing else to think of)
  const { hero, marks } = b.line, W2 = 190, x0 = viewW / 2 - W2 / 2, y = 15;
  ctx.save();
  brushBar(ctx, x0 - 2, y - 2, W2 + 4, 4.4, 'rgba(22,18,15,0.8)');
  brushBar(ctx, x0, y - 1, W2 * hero, 2.4, '#2f9d94');
  for (const m of marks) {
    const x = x0 + W2 * m.x, col = m.won ? '#2f9d94' : '#b3302a', s = m.now ? 1.25 : 1;
    if (m.boss) { // a champion: a red seal on the line, struck through once he is down
      const q = 4.4 * s;
      ctx.beginPath(); ctx.moveTo(x, y - q - 1); ctx.lineTo(x + q, y); ctx.lineTo(x, y + q + 1); ctx.lineTo(x - q, y); ctx.closePath();
      ctx.strokeStyle = '#16120f'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.fillStyle = m.won ? '#4a4038' : '#d0392c'; ctx.fill();
      ctx.strokeStyle = m.won ? '#2f9d94' : '#f0cf8a'; ctx.lineWidth = 0.9; ctx.stroke();
      continue;
    }
    ctx.strokeStyle = '#16120f'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(x, y + 3); ctx.lineTo(x, y - 8 * s); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y - 9 * s); ctx.lineTo(x + 7 * s, y - 6.4 * s); ctx.lineTo(x, y - 3.6 * s); ctx.closePath(); ctx.lineWidth = 1.6; ctx.stroke(); ctx.fill();
    ctx.strokeStyle = '#efe0bc'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x, y - 9 * s); ctx.stroke();
  }
  ctx.fillStyle = '#f3e7cc'; ctx.strokeStyle = '#16120f'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x0 + W2 * hero, y, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const task = b.task;
  if (task) { ctx.font = `italic 9px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(22,18,15,0.85)'; ctx.fillStyle = '#f0dfb8'; ctx.strokeText(task, viewW / 2, y + 16); ctx.fillText(task, viewW / 2, y + 16); }
  ctx.restore();
}

export function drawHud(ctx: CanvasRenderingContext2D, w: World, viewW: number, viewH: number) {
  const p = w.player;

  // medallion: whoever is being played
  ctx.fillStyle = '#16120f';
  ctx.beginPath(); ctx.arc(22, 24, 12.5, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(22, 24, 11, 0, Math.PI * 2); ctx.clip();
  ctx.drawImage(portrait(p.body.look), 10.5, 12.5, 23, 23);
  ctx.restore();
  ctx.strokeStyle = '#cfa04c'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(22, 24, 11.4, 0, Math.PI * 2); ctx.stroke();

  // health
  const bx = 38, by = 14, bw = 120, bh = 8;
  brushBar(ctx, bx - 2, by - 2, bw + 4, bh + 4, '#16120f');
  brushBar(ctx, bx, by, bw * clamp(p.hpGhost / T.maxHp, 0, 1), bh, '#f1e4c2');
  brushBar(ctx, bx, by, bw * clamp(p.hp / T.maxHp, 0, 1), bh, p.hp / T.maxHp < 0.3 && w.frame % 30 < 15 ? '#e0503a' : '#c2352b');

  // chakra: one bar under the health bar
  const shake = p.chakraFail > 0 ? Math.sin(p.chakraFail * 2) * 2 : 0;
  const qx = bx + shake, qy = 27, qw = 104, qh = 6, qk = clamp(p.chakra / T.maxChakra, 0, 1);
  brushBar(ctx, qx - 2, qy - 2, qw + 4, qh + 4, p.chakraFail > 0 ? '#e0503a' : '#16120f');
  if (p.chakraFail > 0) brushBar(ctx, qx - 0.8, qy - 0.8, qw + 1.6, qh + 1.6, '#16120f');
  brushBar(ctx, qx, qy, qw * clamp(p.chakraGhost / T.maxChakra, 0, 1), qh, '#d8fbf6');
  brushBar(ctx, qx, qy, qw * qk, qh, '#2fb3bb');
  if (qk > 0.03) brushBar(ctx, qx + 1, qy + 0.9, qw * qk - 2.5, 1.5, '#8ff0ea'); // light along the top
  const glow = Math.max(p.chakraFlash / 20, qk >= 1 ? 0.35 + 0.2 * Math.sin(w.frame * 0.08) : 0);
  if (glow > 0 && qk > 0) { // brightens when it fills, and stays alight while full
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.45 * glow;
    brushBar(ctx, qx, qy, qw * qk, qh, '#5fe3e0');
    ctx.restore();
  }

  if (w.dev.chakra || w.dev.health) { // lifted limits are said out loud, or they get forgotten
    ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#16120f';
    if (w.dev.health) { ctx.strokeText('∞', bx + bw + 6, by + 4); ctx.fillStyle = '#ff9a86'; ctx.fillText('∞', bx + bw + 6, by + 4); }
    if (w.dev.chakra) { ctx.strokeText('∞', qx + qw + 6, qy + 3); ctx.fillStyle = '#8ff0ea'; ctx.fillText('∞', qx + qw + 6, qy + 3); }
    ctx.textBaseline = 'alphabetic';
  }

  drawPurse(ctx, w, bx, 46);

  if (input.lastDevice !== 'touch' && (!w.lesson || w.lesson.step1.count === 'spell')) drawSkills(ctx, w, viewH - 30 - (w.hudBoss ? 34 : 0)); // (the touch buttons show their own)

  // boss bar
  const b = w.hudBoss;
  if (b) {
    const W2 = Math.min(320, viewW - 80), x = (viewW - W2) / 2, y = viewH - 26;
    ctx.font = `italic 9px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f1e4c2';
    ctx.strokeStyle = '#16120f'; ctx.lineWidth = 3;
    ctx.strokeText(b.name, viewW / 2, y - 8);
    ctx.fillText(b.name, viewW / 2, y - 8);
    brushBar(ctx, x - 2, y - 2, W2 + 4, 9, '#16120f');
    brushBar(ctx, x, y, W2 * clamp(b.hp / b.maxHp, 0, 1), 5, b.phase === 2 ? '#d0482f' : b === w.boss ? '#5fae95' : '#c9a14a');
    // deathblow marks (lives) left of the name
    for (let i = 0; i < b.lives; i++) {
      const mx = x + 6 + i * 10, my = y - 11;
      ctx.fillStyle = '#16120f';
      ctx.beginPath(); ctx.arc(mx, my, 3.6, 0, Math.PI * 2); ctx.fill();
      if (i < b.marks) { ctx.fillStyle = '#e8261a'; ctx.beginPath(); ctx.arc(mx, my, 2.4, 0, Math.PI * 2); ctx.fill(); }
    }
    // posture: grows from the centre, yellow → red; flashes when broken
    const pk = clamp(b.posture / b.postureMax, 0, 1);
    const py = y + 10, half = (W2 * 0.42) * pk;
    brushBar(ctx, viewW / 2 - W2 * 0.42 - 2, py - 1.5, W2 * 0.84 + 4, 6, 'rgba(22,18,15,0.85)');
    if (pk > 0.005) {
      const col = b.state === 'broken' ? (w.frame % 8 < 4 ? '#ff3b26' : '#ffd36a') : pk > 0.75 ? '#ff6a2a' : pk > 0.45 ? '#f0a23a' : '#e8c35a';
      brushBar(ctx, viewW / 2 - half, py, half * 2, 3, col);
    }
  }

  if (w.battle && w.dev.waves) drawFront(ctx, w.battle, viewW, viewH);

  // area title card
  if (w.card && w.areaTitleT > 0 && w.areaTitleT < 220) {
    const t = w.areaTitleT;
    const a = t < 30 ? t / 30 : t > 170 ? (220 - t) / 50 : 1;
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.font = `italic 22px ${FONT}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(22,18,15,0.85)';
    ctx.strokeText(w.card.title, viewW / 2, 92);
    ctx.fillStyle = '#f3e7cc';
    ctx.fillText(w.card.title, viewW / 2, 92);
    const lw = Math.min(1, t / 40) * 140;
    brushBar(ctx, viewW / 2 - lw / 2, 102, lw, 3, '#c2352b');
    if (w.card.sub) {
      ctx.font = `italic 9px ${FONT}`;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = '#e9d9b4';
      ctx.strokeText(w.card.sub, viewW / 2, 116);
      ctx.fillText(w.card.sub, viewW / 2, 116);
    }
    ctx.globalAlpha = 1;
  }

  // victory
  if (w.victoryT > 90) {
    const a = Math.min(1, (w.victoryT - 90) / 60);
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.font = `italic 26px ${FONT}`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#16120f';
    ctx.strokeText('Warden Silenced', viewW / 2, viewH / 2 - 30);
    ctx.fillStyle = '#e8b04a';
    ctx.fillText('Warden Silenced', viewW / 2, viewH / 2 - 30);
    ctx.font = `italic 10px ${FONT}`;
    ctx.fillStyle = '#f3e7cc';
    ctx.strokeText('Prototype complete. Keep sparring with the post, or rest at a shrine.', viewW / 2, viewH / 2 - 10);
    ctx.fillText('Prototype complete. Keep sparring with the post, or rest at a shrine.', viewW / 2, viewH / 2 - 10);
    ctx.globalAlpha = 1;
  }
  void input;
}
