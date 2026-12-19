import '../skills';
import { T } from '../tuning';
import { input } from '../core/input';
import { sfx } from '../core/audio';
import { runLoop } from '../core/loop';
import { World } from '../world';
import { Parallax } from '../render/parallax';
import { Paper } from '../render/paper';
import { senConfig } from '../character/sen';
import { IDLE, Pose } from '../character/skeleton';
import { APEX, CLING, DASH, FALL, GUARD, HURT, JUMP, LAND, SNEAK, STAND } from '../player/poses';
import { attackPose } from '../player/combat';
import { buildLabLevel } from './labLevel';
import { spawnEntity } from '../level/spawner';
import type { SpawnType } from '../level/level01';
import { TILE } from '../physics/tilemap';

/** Drop a foe a little way ahead of Sen, on the floor. */
function dojoSpawn(type: SpawnType) {
  const p = world.player;
  let x = p.cx + p.facing * 150;
  x = Math.max(4 * TILE, Math.min(40 * TILE, x));
  world.enemies.push(spawnEntity({ type, x, y: 18 * TILE }, world));
}

/**
 * Character Lab — a stage for judging Sen's look and motion.
 * Play with the normal controls, or let the demo reel run through every move.
 */
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const panel = document.getElementById('panel')!;
const VIEW_H = 360;

let world = new World(buildLabLevel());
world.camera.extraZoom = 2.6;
const parallax = new Parallax();
const paper = new Paper(ctx);

const lab = {
  speed: 1,
  paused: false,
  stepOnce: false,
  bg: 'scene' as 'scene' | 'paper' | 'dark',
  reel: false,
  god: true,
};

input.onGesture(() => sfx.init());
(window as unknown as { lab: object }).lab = { world: () => world, lab, senConfig, input };

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
}
window.addEventListener('resize', resize);
resize();
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyH' && !e.repeat) {
    document.body.classList.toggle('bare');
    resize();
  }
});
canvas.focus();

// ───────────────────────────────────────────── panel
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  for (const k of kids) e.append(k);
  return e;
}
function button(label: string, onClick: (b: HTMLButtonElement) => void) {
  const b = el('button', { textContent: label });
  b.addEventListener('click', () => { onClick(b); b.blur(); canvas.focus(); });
  return b;
}
function group(buttons: [string, () => void, () => boolean][]) {
  const row = el('div', { className: 'row' });
  const bs = buttons.map(([label, fn, isOn]) => {
    const b = button(label, () => { fn(); sync(); });
    row.append(b);
    return [b, isOn] as const;
  });
  const sync = () => bs.forEach(([b, isOn]) => b.classList.toggle('on', isOn()));
  syncers.push(sync);
  sync();
  return row;
}
const syncers: (() => void)[] = [];
function slider(label: string, min: number, max: number, stepV: number, get: () => number, set: (v: number) => void) {
  const val = el('span', { textContent: get().toFixed(2) });
  const inp = el('input', { type: 'range', min: String(min), max: String(max), step: String(stepV), value: String(get()) });
  inp.addEventListener('input', () => { set(Number(inp.value)); val.textContent = Number(inp.value).toFixed(2); });
  return el('label', { className: 'slider' }, label, inp, val);
}
function check(label: string, get: () => boolean, set: (v: boolean) => void) {
  const inp = el('input', { type: 'checkbox', checked: get() });
  inp.addEventListener('change', () => { set(inp.checked); inp.blur(); canvas.focus(); });
  return el('label', { className: 'check' }, inp, label);
}

const gallery: [string, Pose | (() => Pose) | null][] = [
  ['Live', null], ['At ease', STAND], ['Stance', IDLE], ['Sneak', SNEAK], ['Jump', JUMP], ['Apex', APEX], ['Fall', FALL], ['Land', LAND],
  ['Cling', CLING], ['Dash', DASH], ['Guard', GUARD], ['Slash', () => attackPose('slash1', 6)],
  ['Heavy', () => attackPose('slash3', 8)], ['Up-cut', () => attackPose('up', 6)], ['Hurt', HURT],
];
let galleryPick = 'Live';

/**
 * Contact sheet: every gallery pose (or the given ones) side by side, as an overlay. Tap it to close.
 * Also reachable from the console as lab.sheet([...]) for checking new animation keys.
 */
async function contactSheet(list?: [string, Pose][]) {
  const items = list ?? gallery.filter(([, p]) => p !== null).map(([n, p]) => [n, typeof p === 'function' ? p() : p] as [string, Pose]);
  const prevZoom = world.camera.extraZoom;
  world.camera.extraZoom = 2.2;
  const cols = Math.min(6, items.length), rows = Math.ceil(items.length / cols);
  const cw = 300, ch = 310;
  const sheet = document.createElement('canvas');
  sheet.width = cw * cols; sheet.height = ch * rows;
  const sc = sheet.getContext('2d')!;
  sc.fillStyle = '#e9dcc0'; sc.fillRect(0, 0, sheet.width, sheet.height);
  for (let i = 0; i < items.length; i++) {
    world.player.debugPose = items[i][1];
    // settle the pose blend and the cloth, then draw (works in a background tab with no animation frames)
    for (let k = 0; k < 40; k++) step();
    render(1, 1 / 60);
    await new Promise((r) => setTimeout(r, 0));
    // a fixed window of the world (90 px tall) around Sen, whatever the canvas shape
    const c = world.camera, p = world.player, px = (canvas.height / VIEW_H) * c.zoom, s = px * (90 / ch);
    const ox = canvas.width / 2 + (p.cx - c.x) * px, oy = canvas.height / 2 + (p.y + p.h - c.y) * px;
    sc.drawImage(canvas, ox - (cw * s) / 2, oy - ch * s * 0.84, cw * s, ch * s, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
    sc.fillStyle = '#16120f'; sc.font = 'italic 14px Georgia'; sc.fillText(items[i][0], (i % cols) * cw + 8, Math.floor(i / cols) * ch + 18);
  }
  world.player.debugPose = null;
  world.camera.extraZoom = prevZoom;
  document.getElementById('sheet')?.remove();
  const img = new Image();
  img.alt = 'pose contact sheet';
  img.src = sheet.toDataURL('image/jpeg', 0.9);
  img.id = 'sheet';
  Object.assign(img.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', objectFit: 'contain', zIndex: '99', background: '#0e0c0b', cursor: 'pointer' });
  img.onclick = () => img.remove();
  document.body.appendChild(img);
}
(window as unknown as { lab: Record<string, unknown> }).lab.sheet = contactSheet;

panel.append(
  el('h1', { textContent: 'Sen — Character Lab' }),
  el('p', { textContent: 'Sen: a lone shinobi under a straw hat. Play, or run the demo reel.' }),
  el('h2', { textContent: 'Demo reel' }),
  group([['Play demo reel', () => { lab.reel ? stopReel() : startReel(); }, () => lab.reel]]),
  el('h2', { textContent: 'Dojo: spawn a foe' }),
  group(([['Husk', 'husk'], ['Spear', 'spear'], ['Shadow', 'shadow'], ['Ronin', 'ronin'], ['Oni', 'oni'], ['Brute', 'brute']] as [string, SpawnType][])
    .map(([label, type]) => [label, () => dojoSpawn(type), () => false] as [string, () => void, () => boolean])),
  group([
    ['Clear', () => { for (const e of world.enemies) if (e.name !== 'Training Post') e.dead = true; }, () => false],
    ['Invincible', () => { lab.god = !lab.god; }, () => lab.god],
  ]),
  el('h2', { textContent: 'Time' }),
  group([
    ['1×', () => { lab.speed = 1; }, () => lab.speed === 1],
    ['½×', () => { lab.speed = 0.5; }, () => lab.speed === 0.5],
    ['¼×', () => { lab.speed = 0.25; }, () => lab.speed === 0.25],
    ['⅒×', () => { lab.speed = 0.1; }, () => lab.speed === 0.1],
  ]),
  group([
    ['Pause', () => { lab.paused = !lab.paused; }, () => lab.paused],
    ['Step ▸', () => { lab.paused = true; lab.stepOnce = true; }, () => false],
  ]),
  el('h2', { textContent: 'Pose gallery' }),
  group(gallery.map(([name, p]) => [name, () => {
    galleryPick = name;
    world.player.debugPose = p === null ? null : typeof p === 'function' ? p() : p;
  }, () => galleryPick === name] as [string, () => void, () => boolean])),
  group([['Contact sheet', () => { void contactSheet(); }, () => false]]),
  el('h2', { textContent: 'View' }),
  slider('Zoom', 1, 6, 0.1, () => world.camera.extraZoom, (v) => { world.camera.extraZoom = v; }),
  group([
    ['Scene', () => { lab.bg = 'scene'; }, () => lab.bg === 'scene'],
    ['Paper', () => { lab.bg = 'paper'; }, () => lab.bg === 'paper'],
    ['Dark', () => { lab.bg = 'dark'; }, () => lab.bg === 'dark'],
  ]),
  check('Show bones', () => senConfig.showBones, (v) => { senConfig.showBones = v; }),
  el('h2', { textContent: 'Cloth & air' }),
  slider('Wind', 0, 160, 1, () => senConfig.wind, (v) => { senConfig.wind = v; }),
  slider('Flutter', 0, 2.5, 0.05, () => senConfig.flutter, (v) => { senConfig.flutter = v; }),
  check('Wind follows facing (cape streams behind)', () => senConfig.windFollowsFacing, (v) => { senConfig.windFollowsFacing = v; }),
  check('Cape', () => senConfig.cape, (v) => { senConfig.cape = v; }),
  el('h2', { textContent: 'Light' }),
  check('Rim light', () => senConfig.rim, (v) => { senConfig.rim = v; }),
  check('Cool bounce light', () => senConfig.bounce, (v) => { senConfig.bounce = v; }),
  slider('Rim width', 0.2, 1.6, 0.05, () => senConfig.rimWidth, (v) => { senConfig.rimWidth = v; }),
  el('h2', { textContent: 'Timing' }),
  group([
    ['Smooth 60', () => { T.locoFps = 60; T.actionFps = 60; }, () => T.locoFps === 60],
    ['Hand-drawn (on 2s/5s)', () => { T.locoFps = 12; T.actionFps = 30; }, () => T.locoFps === 12],
  ]),
  el('h2', { textContent: 'Controls' }),
  el('div', { className: 'keys', innerHTML:
    '<kbd>A</kbd><kbd>D</kbd> move · <kbd>Space</kbd> jump · <kbd>Shift</kbd> dash<br>' +
    'Left click / <kbd>J</kbd> attack · Right click / <kbd>L</kbd> parry<br>' +
    '<kbd>W</kbd>/<kbd>S</kbd> + attack aims · hold toward the pillar to cling<br>' +
    '<kbd>Q</kbd> <kbd>E</kbd> <kbd>R</kbd> skills · <kbd>M</kbd> mute' }),
);

// ───────────────────────────────────────────── demo reel (scripted key presses)
const KEY = { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', jump: 'Space', attack: 'KeyJ', parry: 'KeyL', dash: 'ShiftLeft' } as const;
type K = keyof typeof KEY;
const down = (k: K) => window.dispatchEvent(new KeyboardEvent('keydown', { code: KEY[k] }));
const up = (k: K) => window.dispatchEvent(new KeyboardEvent('keyup', { code: KEY[k] }));
let reelToken = 0;
const wait = async (ms: number, tok: number) => {
  // waits in game time so slow-motion slows the reel too
  let t = 0;
  while (t < ms) {
    if (tok !== reelToken) throw new Error('reel stopped');
    await new Promise((r) => setTimeout(r, 16));
    if (!lab.paused) t += 16 * lab.speed;
  }
};
const tap = async (k: K, tok: number, ms = 60) => { down(k); await wait(ms, tok); up(k); };

async function reel(tok: number) {
  const p = () => world.player;
  for (;;) {
    p().debugPose = null; galleryPick = 'Live'; syncers.forEach((s) => s());
    p().place(9 * 32, 18 * 32); p().facing = 1;
    await wait(1600, tok);                                   // idle: breathing, cloth settling
    down('right'); await wait(700, tok);                     // run
    await tap('jump', tok, 260); await wait(650, tok);       // running jump
    await wait(300, tok); up('right'); await wait(500, tok); // stop
    await tap('attack', tok); await wait(200, tok);          // three-hit combo
    await tap('attack', tok); await wait(220, tok);
    await tap('attack', tok); await wait(700, tok);
    await tap('parry', tok); await wait(600, tok);           // guard
    down('up'); await tap('attack', tok); up('up'); await wait(600, tok);
    await tap('dash', tok); await wait(450, tok);            // dash
    p().place(38 * 32, 18 * 32); p().facing = 1; await wait(500, tok);
    down('right'); await wait(250, tok);                     // run at the pillar and grab it
    await tap('jump', tok, 220); await wait(700, tok);
    for (let i = 0; i < 3; i++) { await tap('jump', tok, 120); await wait(420, tok); } // climb
    up('right'); down('left'); await tap('jump', tok, 200);  // kick off: somersault
    await wait(250, tok); up('left'); await wait(900, tok);
    await tap('jump', tok, 250); await wait(200, tok); await tap('attack', tok); await wait(900, tok); // air slash
  }
}
function startReel() {
  lab.reel = true;
  const tok = ++reelToken;
  reel(tok).catch(() => { for (const k of Object.keys(KEY) as K[]) up(k); });
}
function stopReel() {
  lab.reel = false;
  reelToken++;
  for (const k of Object.keys(KEY) as K[]) up(k);
}

// ───────────────────────────────────────────── loop
function step() {
  input.poll();
  if (lab.paused && !lab.stepOnce) return;
  lab.stepOnce = false;
  if (lab.god || world.player.hp <= 0) world.player.hp = T.maxHp;
  world.player.qi = Math.max(world.player.qi, 2);
  if (world.step()) {
    input.tick();
    // lab camera: keep Sen centred (no look-ahead), feet a little below the middle
    const c = world.camera, p = world.player;
    c.x += (p.cx - c.x) * 0.2;
    c.y += (p.y + p.h - 26 - c.y) * 0.2;
  }
}

function render(alpha: number, realDt: number) {
  const W = canvas.width, H = canvas.height;
  const S = H / VIEW_H;
  const viewW = W / S;
  world.camera.viewW = viewW;
  world.camera.viewH = VIEW_H;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = lab.bg === 'dark' ? '#1c2026' : '#e6d8bb';
  ctx.fillRect(0, 0, W, H);
  ctx.setTransform(S, 0, 0, S, 0, 0);
  if (lab.bg === 'scene') parallax.draw(ctx, world.camera, viewW, VIEW_H, lab.paused ? 0 : realDt * lab.speed, 0);
  world.draw(ctx, lab.paused ? 1 : alpha);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (lab.bg !== 'dark') paper.draw(ctx, W, H);
}

/** Test hook: advance the sim n frames and draw once (works in a background tab with no animation frames). */
(window as unknown as { lab: Record<string, unknown> }).lab.tick = (n = 1, draw = true) => { for (let i = 0; i < n; i++) step(); if (draw) render(1, 1 / 60); };

runLoop({
  timeScale: (realDt) => (lab.paused ? (lab.stepOnce ? 1 : 0) : world.time.update(realDt) * lab.speed),
  step,
  render,
});
