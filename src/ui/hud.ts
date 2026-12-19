import { T } from '../tuning';
import { clamp } from '../core/math';
import { input } from '../core/input';
import { skillFor } from '../skills/registry';
import type { SkillInput } from '../skills/skill';
import { drawPromptLine } from './prompts';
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

export function drawHud(ctx: CanvasRenderingContext2D, w: World, viewW: number, viewH: number) {
  const p = w.player;

  // medallion: the straw hat, the dark under it, two red slits, pale linen
  ctx.fillStyle = '#16120f';
  ctx.beginPath(); ctx.arc(22, 24, 12.5, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(22, 24, 11, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#6f675c'; ctx.fillRect(10, 12, 24, 24);
  ctx.fillStyle = '#17151a';                       // shoulders
  ctx.beginPath(); ctx.ellipse(22, 38, 12, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#bfae8d';                       // linen over the mouth and round the neck
  ctx.beginPath(); ctx.ellipse(22, 33, 8.5, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(17, 25, 10, 7);
  ctx.strokeStyle = '#75684f'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(15, 31.5); ctx.quadraticCurveTo(22, 34.5, 29, 31); ctx.stroke();
  ctx.fillStyle = '#0b090b'; ctx.fillRect(16.4, 21, 11.2, 5.4); // the dark under the hat
  ctx.fillStyle = '#ff2a1c';                       // eyes
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(22 + s * 1.1, 25); ctx.lineTo(22 + s * 4.7, 23.1); ctx.lineTo(22 + s * 4.1, 25.1); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#a88a55';                       // kasa
  ctx.beginPath(); ctx.moveTo(9, 22.6); ctx.quadraticCurveTo(17, 18.5, 22, 12.4); ctx.quadraticCurveTo(27, 18.5, 35, 22.6); ctx.quadraticCurveTo(22, 21, 9, 22.6); ctx.fill();
  ctx.strokeStyle = '#5e4a2c'; ctx.lineWidth = 0.5;
  for (const x of [-7, -3.5, 0, 3.5, 7]) { ctx.beginPath(); ctx.moveTo(22 + x * 0.1, 13.5); ctx.lineTo(22 + x, 21.6); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = '#8a7550'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(22, 24, 11.4, 0, Math.PI * 2); ctx.stroke();

  // health
  const bx = 38, by = 14, bw = 120, bh = 8;
  brushBar(ctx, bx - 2, by - 2, bw + 4, bh + 4, '#16120f');
  brushBar(ctx, bx, by, bw * clamp(p.hpGhost / T.maxHp, 0, 1), bh, '#f1e4c2');
  brushBar(ctx, bx, by, bw * clamp(p.hp / T.maxHp, 0, 1), bh, p.hp / T.maxHp < 0.3 && w.frame % 30 < 15 ? '#e0503a' : '#c2352b');

  // Qi pips
  const shake = p.qiFail > 0 ? Math.sin(p.qiFail * 2) * 2 : 0;
  for (let i = 0; i < T.maxQi; i++) {
    const cx = bx + 6 + i * 15 + shake, cy = 32, r = 5;
    const fillK = clamp(p.qi - i, 0, 1);
    ctx.fillStyle = '#16120f';
    ctx.beginPath(); ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2); ctx.fill();
    if (fillK > 0) {
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = fillK >= 1 ? '#e8b04a' : '#a07a32';
      ctx.fillRect(cx - r, cy + r - 2 * r * fillK, 2 * r, 2 * r * fillK);
      ctx.restore();
      if (fillK >= 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pulse = p.qiFlash > 0 && Math.floor(p.qi) - 1 === i ? 1 : 0.35;
        const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 2.4);
        g.addColorStop(0, `rgba(255,200,100,${0.5 * pulse})`);
        g.addColorStop(1, 'rgba(255,160,60,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - r * 2.4, cy - r * 2.4, r * 4.8, r * 4.8);
        ctx.restore();
      }
    }
    if (p.qiFail > 0) {
      ctx.strokeStyle = '#e0503a'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // skill list (bottom-left)
  const rows: [SkillInput, string][] = [['down', '{ripple}'], ['side', '{bolt}'], ['up', '{fang}'], ['heal', 'hold {heal}']];
  const listLift = w.hudBoss ? 34 : 0; // stay clear of the boss bar
  rows.forEach(([inp, keys], i) => {
    if (input.lastDevice === 'touch') return; // the touch buttons already show skills and costs
    const def = skillFor(inp);
    if (!def) return;
    const ok = p.qi >= def.cost;
    const y = viewH - 50 - listLift + i * 12;
    ctx.globalAlpha = ok ? 0.95 : 0.4;
    ctx.fillStyle = 'rgba(22,18,15,0.55)';
    ctx.fillRect(8, y - 6, 128, 11);
    drawPromptLine(ctx, 72, y, `${keys}  ${def.name} · ${def.cost}`, 6.5, '#f1e4c2');
    ctx.globalAlpha = 1;
  });

  // counter prompt
  if (p.counterWindow > 0) {
    ctx.globalAlpha = Math.min(1, p.counterWindow / 6);
    drawPromptLine(ctx, viewW / 2, 52, '{attack}  Counter!', 10, '#e8b04a');
    ctx.globalAlpha = 1;
  }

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
    for (let i = 0; i < 2; i++) {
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
