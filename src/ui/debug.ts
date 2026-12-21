import { T } from '../tuning';
import { input } from '../core/input';
import type { World } from '../world';

/** F1 / Select: hitboxes, state readout, parry window timeline, gamepad monitor, live tuning panel. */
export class Debug {
  on = false;
  private fps = 60;
  private frames = 0;
  private acc = 0;
  private panel: HTMLElement | null;

  constructor() {
    this.panel = document.getElementById('tuning');
    if (!this.panel) return;
    const groups: Record<string, string[]> = {};
    let group = 'Tuning';
    for (const k of Object.keys(T)) {
      if (k === 'wallClingFrames') group = 'Walls';
      if (k === 'dashSpeed') group = 'Dash';
      if (k === 'attackBufferFrames') group = 'Combat';
      if (k === 'locoFps') group = 'Animation';
      (groups[group] ??= []).push(k);
    }
    const html: string[] = ['<h4>Live tuning (F1 to hide)</h4>'];
    for (const [g, keys] of Object.entries(groups)) {
      html.push(`<div style="margin-top:6px;color:#c9b48e">${g}</div>`);
      for (const k of keys) html.push(`<label>${k}<input data-k="${k}" type="number" step="any" value="${(T as Record<string, number>)[k]}"></label>`);
    }
    this.panel.innerHTML = html.join('');
    this.panel.querySelectorAll('input').forEach((el) => {
      el.addEventListener('keydown', (e) => e.stopPropagation());
      el.addEventListener('keyup', (e) => e.stopPropagation());
      el.addEventListener('change', () => {
        const v = parseFloat(el.value);
        if (!Number.isNaN(v)) (T as Record<string, number>)[el.dataset.k!] = v;
      });
    });
  }

  toggle() {
    this.on = !this.on;
    this.panel?.querySelectorAll('input').forEach((el) => { el.value = String((T as Record<string, number>)[el.dataset.k!]); }); // F2 may have changed some
    if (this.panel) this.panel.style.display = this.on ? 'block' : 'none';
  }

  tick(realDt: number) {
    this.frames++;
    this.acc += realDt;
    if (this.acc >= 0.5) { this.fps = Math.round(this.frames / this.acc); this.frames = 0; this.acc = 0; }
  }

  drawWorld(ctx: CanvasRenderingContext2D, w: World) {
    if (!this.on) return;
    ctx.lineWidth = 1;
    const p = w.player;
    const hb = p.hurtbox();
    ctx.strokeStyle = 'rgba(60,140,255,0.9)';
    ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);
    for (const e of w.enemies) {
      const r = e.hurtbox();
      ctx.strokeStyle = 'rgba(60,140,255,0.6)';
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
    for (const h of w.lastHitboxes) {
      ctx.fillStyle = h.team === 'player' ? 'rgba(60,220,90,0.3)' : h.unblockable ? 'rgba(255,40,20,0.4)' : 'rgba(255,170,40,0.35)';
      ctx.fillRect(h.x, h.y, h.w, h.h);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.strokeRect(p.lastSafe.x, p.lastSafe.y, p.w, p.h);
  }

  drawScreen(ctx: CanvasRenderingContext2D, w: World, viewW: number) {
    if (!this.on) return;
    const p = w.player;
    const lines = [
      `fps ${this.fps}  frame ${w.frame}  hitstop ${w.time.hitstop}  slowmo ${w.time.slowActive ? 'on' : 'off'}`,
      `state ${p.state}${p.skill ? ':' + p.skill.id : ''}${p.atk && p.state === 'attack' ? ':' + p.atk.name : ''}  t ${p.t}`,
      `pos ${p.x.toFixed(0)},${p.y.toFixed(0)}  v ${p.vx.toFixed(0)},${p.vy.toFixed(0)}`,
      `ground ${p.onGround}  coyote ${p.coyote}  cling ${p.clinging}(${p.clingT})  dash ${p.dashAvail}/${p.dashCD}`,
      `hp ${p.hp.toFixed(0)}  chakra ${p.chakra.toFixed(2)}  iframes ${p.iframes}  hide ${p.hide.toFixed(1)}`,
      `enemies ${w.enemies.length}  proj ${w.projectiles.length}  particles ${w.particles.list.length}`,
      `device ${input.lastDevice}  pad ${input.pads.pad ? `${input.pads.pad.mapping || 'unknown layout'} ${input.pads.name}` : 'none'}`,
    ];
    if (input.pads.pad) {
      const pressed = input.pads.buttons.map((b, i) => (b ? i : -1)).filter((i) => i >= 0).join(',');
      lines.push(`pad buttons [${pressed}]  axes [${input.pads.axes.join(', ')}]`);
    }
    const x = 8, y0 = 50;
    ctx.fillStyle = 'rgba(14,12,11,0.75)';
    ctx.fillRect(x - 4, y0 - 9, 300, lines.length * 9 + 30);
    ctx.font = '7px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#e9d9b4';
    lines.forEach((l, i) => ctx.fillText(l, x, y0 + i * 9));

    // parry timeline
    const ty = y0 + lines.length * 9 + 4;
    const total = T.blockFrames + T.parryWhiffRecovery;
    const sw = 280 / total;
    ctx.fillStyle = '#e8b04a';
    ctx.fillRect(x, ty, T.perfectParryFrames * sw, 8);
    ctx.fillStyle = '#7f8a8e';
    ctx.fillRect(x + T.perfectParryFrames * sw, ty, (T.blockFrames - T.perfectParryFrames) * sw, 8);
    ctx.fillStyle = '#5a2a22';
    ctx.fillRect(x + T.blockFrames * sw, ty, T.parryWhiffRecovery * sw, 8);
    ctx.fillStyle = '#e9d9b4';
    ctx.fillText('perfect', x + 2, ty + 15);
    ctx.fillText('block', x + T.perfectParryFrames * sw + 2, ty + 15);
    ctx.fillText('whiff recovery', x + T.blockFrames * sw + 2, ty + 15);
    if (p.state === 'parry') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(x + p.t * sw - 1, ty - 2, 2, 12);
    }
    void viewW;
  }
}
