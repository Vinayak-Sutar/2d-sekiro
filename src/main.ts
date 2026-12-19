import { TextPop } from './render/fx';
import './skills'; // registers every skill module
import { input } from './core/input';
import { sfx } from './core/audio';
import { runLoop } from './core/loop';
import { World } from './world';
import { buildLevel01 } from './level/level01';
import { Parallax } from './render/parallax';
import { Paper } from './render/paper';
import { drawHud } from './ui/hud';
import { drawPromptLine, drawSigns } from './ui/prompts';
import { Debug } from './ui/debug';
import { TouchControls } from './ui/touch';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const VIEW_H = 360;
const MAX_VIEW_W = 760;
const FONT = '"Palatino Linotype", "Book Antiqua", Georgia, serif';

let world = new World(buildLevel01());
const parallax = new Parallax();
const paper = new Paper(ctx);
const debug = new Debug();
type Mode = 'title' | 'play' | 'pause';
let mode: Mode = 'title';
let titleT = 0;
const touch = new TouchControls(() => world, () => mode);

input.onGesture(() => sfx.init());
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !e.repeat) {
    const m = sfx.toggleMute();
    world?.fx.push(new TextPop(world.player.cx, world.player.y - 10, m ? 'Sound off' : 'Sound on', '#f1e4c2', 8, 0.8));
  }
});

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();
canvas.focus();

// expose for debugging in the console
const perf = { renderMs: 0, stepMs: 0 };
(window as unknown as { game: object }).game = { world: () => world, input, perf, sfx };

function step() {
  input.poll();
  if (input.pressed('debug')) debug.toggle();
  if (mode === 'title') {
    if (input.anyPressed) {
      input.anyPressed = false;
      sfx.init();
      mode = 'play';
      input.clearBuffers();
    }
    return;
  }
  if (input.pressed('pause')) {
    mode = mode === 'pause' ? 'play' : 'pause';
    input.clearBuffers();
    return;
  }
  // phone turned upright mid-fight: stop the clock until it's back in landscape
  if (mode === 'play' && touch.active && window.innerHeight > window.innerWidth) {
    mode = 'pause';
    input.clearBuffers();
  }
  if (mode === 'pause') return;
  if (world.step()) input.tick();
}

function render(alpha: number, realDt: number) {
  debug.tick(realDt);
  titleT += realDt;
  const W = canvas.width, H = canvas.height;
  const S = H / VIEW_H;
  const viewW = Math.min(W / S, MAX_VIEW_W);
  const offX = (W - viewW * S) / 2;
  world.camera.viewW = viewW;
  world.camera.viewH = VIEW_H;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0e0c0b';
  ctx.fillRect(0, 0, W, H);
  ctx.setTransform(S, 0, 0, S, offX, 0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, viewW, VIEW_H);
  ctx.clip();

  parallax.draw(ctx, world.camera, viewW, VIEW_H, mode === 'play' ? realDt : 0, world.tint);
  world.draw(ctx, mode === 'play' ? alpha : 1, (c) => debug.drawWorld(c, world), (c) => drawSigns(c, world));

  if (world.flashA > 0) {
    ctx.globalAlpha = world.flashA;
    ctx.fillStyle = world.flashColor;
    ctx.fillRect(0, 0, viewW, VIEW_H);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  paper.draw(ctx, W, H);

  ctx.setTransform(S, 0, 0, S, offX, 0);
  if (mode !== 'title') drawHud(ctx, world, viewW, VIEW_H);
  debug.drawScreen(ctx, world, viewW);

  if (mode === 'title') drawTitle(viewW);
  if (mode === 'pause') drawPause(viewW);
}

function drawTitle(viewW: number) {
  ctx.fillStyle = 'rgba(14,12,11,0.45)';
  ctx.fillRect(0, 0, viewW, VIEW_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `italic 46px ${FONT}`;
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#16120f';
  ctx.strokeText('Ink & Ember', viewW / 2, 140);
  ctx.fillStyle = '#f3e7cc';
  ctx.fillText('Ink & Ember', viewW / 2, 140);
  ctx.fillStyle = '#c2352b';
  ctx.fillRect(viewW / 2 - 90, 152, 180, 3);
  ctx.font = `italic 11px ${FONT}`;
  ctx.fillStyle = '#e9d9b4';
  ctx.fillText('a lone shinobi’s blade — combat prototype', viewW / 2, 172);
  ctx.globalAlpha = 0.6 + Math.sin(titleT * 3) * 0.35;
  ctx.font = `italic 12px ${FONT}`;
  ctx.fillText(touch.active ? 'tap to begin' : 'press any key or button', viewW / 2, 230);
  ctx.globalAlpha = 1;
  ctx.font = `9px ${FONT}`;
  ctx.fillStyle = 'rgba(233,217,180,0.7)';
  ctx.fillText(touch.active
    ? 'left thumb: move anywhere on the left · right thumb: Strike · Deflect (hold = Guard) · Jump · Dash · ❚❚ pauses'
    : 'keyboard + mouse or controller · Esc / Start pauses and shows controls · M mutes · F1 debug & live tuning', viewW / 2, 330);
}

function drawPause(viewW: number) {
  ctx.fillStyle = 'rgba(14,12,11,0.72)';
  ctx.fillRect(0, 0, viewW, VIEW_H);
  ctx.textAlign = 'center';
  ctx.font = `italic 24px ${FONT}`;
  ctx.fillStyle = '#f3e7cc';
  ctx.fillText('Paused', viewW / 2, touch.active ? 60 : 44);
  const onTouch = touch.active;
  const rows: [string, string, string][] = onTouch ? [
    ['Move · aim (stick ▲/▼ + Strike)', 'left half: drag', ''],
    ['Deflect (tap at the glint) · Guard (hold)', 'Deflect 弾', 'ring = your posture'],
    ['Dash · Mikiri (dash INTO a red thrust)', 'Dash 疾', 'glows red'],
    ['Amber sweep: jump, then jump again to kick', 'Jump 跳', 'glows amber'],
    ['Sneak up from behind = silent kill', 'hold ▼, then Strike 斬', 'glows red'],
    ['Counter after a deflect · Deathblow', 'Strike 斬', 'glows gold / red'],
    ['Bolt · Ripple · Fang · hold Heal', '焔 · 震 · 牙 · 息', 'gold dots = Qi cost'],
    ['Wall climb · drop through', 'push into wall + Jump · ▼ + Jump', ''],
    ['Roll your thumb Strike ↔ Deflect', 'no need to lift', ''],
  ] : [
    ['Move', 'A/D or ←/→', 'Left stick / D-pad'],
    ['Jump (hold = higher)', 'Space / K', 'A'],
    ['Attack (W/S to aim; above a lantern = bounce)', 'Left click / J', 'X'],
    ['Deflect (tap at the glint) · Guard (hold)', 'Right click / L', 'RB'],
    ['Dash (i-frames)', 'Shift / V', 'B or RT'],
    ['Ember Bolt · 1 Qi', 'Q', 'Y'],
    ['Earth Ripple · 2 Qi', 'E', 'Y + ↓'],
    ['Rising Fang · 1 Qi', 'R', 'Y + ↑'],
    ['Heal (hold, 2 Qi)', 'Z', 'LB'],
    ['Grappling hook (gold ring)', 'F', 'LT'],
    ['Sneak · then attack from behind = silent kill', 'hold S / ↓', 'hold ↓'],
    ['Counter (after a deflect) · Deathblow (posture broken)', 'Attack', 'X'],
    ['Red thrust: dash INTO it (Mikiri)', 'Shift', 'B'],
    ['Amber sweep: jump, then jump again = jump kick', 'Space, Space', 'A, A'],
    ['Wall cling / climb', 'hold toward wall + Jump', 'same'],
    ['Drop through platform', '↓ + Jump', '↓ + A'],
    ['Pause · Debug · Mute', 'Esc · F1 · M', 'Start · Select'],
  ];
  ctx.font = `bold 9px ${FONT}`;
  ctx.fillStyle = '#e8b04a';
  ctx.textAlign = 'left';
  const x0 = viewW / 2 - 250;
  const head = onTouch ? 76 : 66, gap = onTouch ? 11.5 : 14;
  ctx.fillText('Action', x0, head); ctx.fillText(onTouch ? 'Touch' : 'Keyboard', x0 + 260, head); ctx.fillText(onTouch ? 'Tip' : 'Controller', x0 + 390, head);
  ctx.font = `italic 9px ${FONT}`;
  rows.forEach(([a, k, g], i) => {
    const y = head + 18 + i * gap;
    ctx.fillStyle = '#e9d9b4';
    ctx.fillText(a, x0, y);
    ctx.fillStyle = '#f3e7cc';
    ctx.fillText(k, x0 + 260, y);
    ctx.fillText(g, x0 + 390, y);
  });
  ctx.textAlign = 'center';
  if (!onTouch) drawPromptLine(ctx, viewW / 2, 336, 'press {pause} to resume', 10, '#e9d9b4');
}

/** Test hook: advance n fixed steps and draw once (works in a background tab with no animation frames). */
(window as unknown as { game: Record<string, unknown> }).game.tick = (n = 1, draw = true) => { for (let i = 0; i < n; i++) step(); if (draw) render(1, 1 / 60); };

runLoop({
  timeScale: (realDt) => (mode === 'play' ? world.time.update(realDt) : 1),
  step: () => { const t = performance.now(); step(); perf.stepMs = perf.stepMs * 0.9 + (performance.now() - t) * 0.1; },
  render: (a, dt) => { const t = performance.now(); render(a, dt); perf.renderMs = perf.renderMs * 0.9 + (performance.now() - t) * 0.1; },
});