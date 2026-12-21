import { Ronin } from '../enemies/ronin';
import { enemyHitsPlayer } from '../combat/damage';
import { hitbox } from '../combat/hitbox';
import '../skills';
import { T } from '../tuning';
import { input } from '../core/input';
import { sfx } from '../core/audio';
import { runLoop } from '../core/loop';
import { World } from '../world';
import { PLACES } from '../render/places';
import type { StageArt } from '../render/stage';
import { HEROES, HEADS, setHead } from '../ui/heroes';
import { Paper } from '../render/paper';
import { lookConfig, outfit } from '../character/warrior';
import { IDLE, Pose } from '../character/skeleton';
import { APEX, CLING, DASH, FALL, GUARD, HURT, JUMP, LAND, SNEAK, STAND } from '../player/poses';
import { attackPose } from '../player/combat';
import { buildLabLevel } from './labLevel';
import { spawnEntity } from '../level/spawner';
import type { SpawnType } from '../level/level01';
import { TILE } from '../physics/tilemap';
import { film, FilmOpts } from './film';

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
const stages = PLACES.map((p) => p.paint({ floorY: 18 * TILE, cx: 32 * TILE, left: 2 * TILE, right: 62 * TILE }));
let stage: StageArt = stages[0];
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
(window as unknown as { lab: object }).lab = { world: () => world, lab, lookConfig, input };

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
  el('h1', { textContent: 'Character Lab' }),
  el('p', { textContent: 'Veer and Ira. Play, or run the demo reel.' }),
  group(HEROES.map((h) => [h.name, () => world.player.setLook(h.look), () => world.player.body.look === h.look] as [string, () => void, () => boolean])),
  group(HEADS.map((h) => [h.name, () => setHead(h.id), () => outfit.head === h.id] as [string, () => void, () => boolean])),
  el('h2', { textContent: 'Demo reel' }),
  group([['Play demo reel', () => { lab.reel ? stopReel() : startReel(); }, () => lab.reel]]),
  el('h2', { textContent: 'Dojo: spawn a foe' }),
  group(([['Dvarapala', 'dvarapala'], ['Padati', 'padati'], ['Dhalait', 'dhalait'], ['Gadadhar', 'gada'], ['Husk', 'husk'], ['Spear', 'spear'], ['Shadow', 'shadow'], ['Ronin', 'ronin'], ['Oni', 'oni'], ['Brute', 'brute']] as [string, SpawnType][])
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
    ...PLACES.map((p, i) => [p.name, () => { lab.bg = 'scene'; stage = stages[i]; }, () => lab.bg === 'scene' && stage === stages[i]] as [string, () => void, () => boolean]),
    ['Paper', () => { lab.bg = 'paper'; }, () => lab.bg === 'paper'],
    ['Dark', () => { lab.bg = 'dark'; }, () => lab.bg === 'dark'],
  ]),
  check('Show bones', () => lookConfig.showBones, (v) => { lookConfig.showBones = v; }),
  el('h2', { textContent: 'Cloth & air' }),
  slider('Wind', 0, 160, 1, () => lookConfig.wind, (v) => { lookConfig.wind = v; }),
  slider('Flutter', 0, 2.5, 0.05, () => lookConfig.flutter, (v) => { lookConfig.flutter = v; }),
  check('Wind follows facing (cape streams behind)', () => lookConfig.windFollowsFacing, (v) => { lookConfig.windFollowsFacing = v; }),
  check('Cape', () => lookConfig.cape, (v) => { lookConfig.cape = v; }),
  el('h2', { textContent: 'Light' }),
  check('Rim light', () => lookConfig.rim, (v) => { lookConfig.rim = v; }),
  check('Cool bounce light', () => lookConfig.bounce, (v) => { lookConfig.bounce = v; }),
  slider('Rim width', 0.2, 1.6, 0.05, () => lookConfig.rimWidth, (v) => { lookConfig.rimWidth = v; }),
  el('h2', { textContent: 'Timing' }),
  group([
    ['Smooth 60', () => { T.locoFps = 60; T.actionFps = 60; }, () => T.locoFps === 60],
    ['Hand-drawn (on 2s/5s)', () => { T.locoFps = 12; T.actionFps = 30; }, () => T.locoFps === 12],
  ]),
  el('h2', { textContent: 'Controls' }),
  el('div', { className: 'keys', innerHTML:
    '<kbd>A</kbd><kbd>D</kbd> move · <kbd>Space</kbd> jump (twice) · <kbd>Shift</kbd> dash<br>' +
    'Left click / <kbd>J</kbd> attack · Right click / <kbd>L</kbd> parry<br>' +
    '<kbd>W</kbd>/<kbd>S</kbd> + attack aims · hold toward the pillar to cling<br>' +
    '<kbd>1</kbd> to <kbd>4</kbd> spells · <kbd>E</kbd> <kbd>R</kbd> skills · <kbd>M</kbd> mute' }),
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
  if ((lab.god && world.player.state !== 'skill' && !shooting) || world.player.hp <= 0) world.player.hp = T.maxHp;
  world.player.chakra = Math.max(world.player.chakra, 40);
  if (world.step()) {
    input.tick();
    // lab camera: keep Sen centred (no look-ahead), feet a little below the middle
    const c = world.camera, p = world.player;
    c.x += (p.cx - c.x) * 0.2;
    c.y += (p.y + p.h - 26 - c.y) * 0.2;
  }
}

function render(alpha: number, realDt: number) {
  input.frame();
  const W = canvas.width, H = canvas.height;
  const S = H / VIEW_H;
  const viewW = W / S;
  world.camera.viewW = viewW;
  world.camera.viewH = VIEW_H;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = lab.bg === 'dark' ? '#1c2026' : '#e6d8bb';
  ctx.fillRect(0, 0, W, H);
  ctx.setTransform(S, 0, 0, S, 0, 0);
  if (lab.bg === 'scene') stage.drawBack(ctx, world.camera, viewW, VIEW_H, lab.paused ? 0 : realDt * lab.speed);
  world.draw(ctx, lab.paused ? 1 : alpha);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (lab.bg !== 'dark') paper.draw(ctx, W, H);
}

/** Test hook: advance the sim n frames and draw once (works in a background tab with no animation frames). */
(window as unknown as { lab: Record<string, unknown> }).lab.tick = (n = 1, draw = true) => { for (let i = 0; i < n; i++) step(); if (draw) render(1, 1 / 60); };
(window as unknown as { lab: Record<string, unknown> }).lab.film = (o?: FilmOpts) =>
  film(() => world, canvas, VIEW_H, hookTick, o);
let watching: (() => void) | null = null;
const hookTick = (n: number, draw = true) => { for (let i = 0; i < n; i++) { step(); watching?.(); } if (draw) render(1, 1 / 60); };

/** Standard shots: lab.shoot('run'), lab.shoot('turn') ... each sets itself up from a standstill. */
const held = new Set<string>();
const press = (code: string, on: boolean) => {
  if (held.has(code) === on) return;
  if (on) held.add(code); else held.delete(code);
  window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code }));
};
const D = 'KeyD', A = 'KeyA', S_ = 'KeyS', J = 'KeyJ', JUMP_ = 'Space', SHIFT = 'ShiftLeft';
let shooting = false;
let stand: Ronin | null = null;
/** A Ronin for the shots that need an opponent, `d` px ahead of Sen and facing him. */
function foe(d: number) {
  const p = world.player;
  stand = new Ronin(p.cx + d, p.y + p.h);
  stand.facing = -1;
  world.enemies.push(stand);
  return stand;
}
const blow = () => enemyHitsPlayer(world, hitbox({ x: 0, y: 0, w: 1, h: 1, team: 'enemy', owner: null, hitSet: new Set(), damage: 12, srcX: world.player.cx + 30 }));
const SHOTS: Record<string, { pre?: () => void; film: FilmOpts }> = {
  idle: { film: { n: 12, every: 16, h: 58 } },
  stance: { pre: () => { world.player.keepReady = true; hookTick(40, false); }, film: { n: 12, every: 12, h: 58 } },
  run: { pre: () => { press(D, true); hookTick(50, false); }, film: { n: 12, every: 2, h: 58 } },
  start: { film: { n: 12, every: 2, h: 58, at: (i) => { if (i === 1) press(D, true); } } },
  stop: { pre: () => { press(D, true); hookTick(45, false); }, film: { n: 18, every: 2, h: 58, at: (i) => { if (i === 1) press(D, false); } } },
  turn: { pre: () => { press(D, true); hookTick(45, false); }, film: { n: 18, every: 2, h: 58, at: (i) => { if (i === 1) { press(D, false); press(A, true); } } } },
  flip: { film: { n: 12, every: 2, h: 58, at: (i) => { if (i === 1) press(A, true); if (i === 2) press(A, false); } } },
  jump: { film: { n: 18, every: 3, h: 110, at: (i) => { if (i === 1) press(JUMP_, true); if (i === 10) press(JUMP_, false); } } },
  double: { pre: () => { press(D, true); hookTick(30, false); }, film: { n: 18, every: 3, h: 150, at: (i) => { if (i === 1 || i === 7) press(JUMP_, true); if (i === 5 || i === 12) press(JUMP_, false); } } },
  runjump: { pre: () => { press(D, true); hookTick(45, false); }, film: { n: 18, every: 3, h: 110, at: (i) => { if (i === 1) press(JUMP_, true); if (i === 10) press(JUMP_, false); } } },
  dash: { film: { n: 18, every: 2, h: 64, at: (i) => { if (i === 1) press(SHIFT, true); if (i === 3) press(SHIFT, false); } } },
  sneak: { pre: () => { press(S_, true); press(D, true); hookTick(40, false); }, film: { n: 12, every: 4, h: 58 } },
  walk: { pre: () => { input.setTouch?.('right', true); hookTick(1, false); }, film: { n: 12, every: 4, h: 58 } },
  dart: { film: { n: 12, every: 2, h: 72, at: (i) => { if (i === 1) press('KeyQ', true); if (i === 2) press('KeyQ', false); } } },
  ripple: { film: { n: 18, every: 2, h: 72, at: (i) => { if (i === 1) press('KeyE', true); if (i === 2) press('KeyE', false); } } },
  fang: { film: { n: 18, every: 2, h: 120, at: (i) => { if (i === 1) press('KeyR', true); if (i === 2) press('KeyR', false); } } },
  heal: { pre: () => { world.player.used = {}; world.player.hp = 1; }, film: { n: 14, every: 4, h: 58, at: (i) => { if (i === 1) press('KeyZ', true); if (i === 2) press('KeyZ', false); } } },
  hardland: { pre: () => { world.player.y -= 205; world.player.py = world.player.y; hookTick(1, false); }, film: { n: 24, every: 3, h: 90 } },
  up: { film: { n: 18, every: 1, h: 84, at: (i) => { if (i === 0) { press('KeyW', true); press(J, true); hookTick(3, false); press(J, false); } if (i === 2) press('KeyW', false); } } },
  thrust: { film: { n: 24, every: 2, h: 72, cols: 8, at: (i) => { if (i === 1) press(J, true); if (i === 17) press(J, false); } } },
  crouch: { film: { n: 18, every: 3, h: 58, at: (i) => { if (i === 1) press(S_, true); } } },
  // a string of three blows met one after the other
  deflect: { film: { n: 27, every: 2, h: 66, cols: 9, at: (i) => { if (i % 8 === 1) { press('KeyL', true); hookTick(2, false); press('KeyL', false); blow(); } } } },
  recoil: { film: { n: 12, every: 2, h: 66, at: (i) => { if (i === 1) press(J, true); if (i === 2) press(J, false); if (i === 6) world.player.onDeflected(world, -1); } } },
  mikiri: { pre: () => { foe(84).setState('thrustW'); hookTick(34, false); }, film: { n: 24, every: 2, h: 80, cols: 8, ar: 1.15, at: (i) => { if (i === 1) press(SHIFT, true); if (i === 2) press(SHIFT, false); } } },
  kick: { pre: () => { foe(64).setState('sweepW'); hookTick(22, false); }, film: { n: 24, every: 3, h: 110, cols: 8, at: (i) => { if (i === 0 || i === 5) press(JUMP_, true); if (i === 3 || i === 7) press(JUMP_, false); } } },
  silent: { pre: () => { const e = foe(60); e.facing = 1; press(S_, true); hookTick(4, false); }, film: { n: 24, every: 2, h: 72, cols: 8, at: (i) => { if (i === 1) press(D, true); if (i === 8) press(J, true); if (i === 9) { press(J, false); press(D, false); } } } },
  combo: { film: { n: 36, every: 2, h: 72, cols: 9, at: (i) => { if (i === 1 || i === 9 || i === 18) press(J, true); if (i === 3 || i === 11 || i === 20) press(J, false); } } },
};
(window as unknown as { lab: Record<string, unknown> }).lab.shoot = async (name: string, o: FilmOpts = {}) => {
  const shot = SHOTS[name];
  shooting = name === 'heal';
  for (const k of [...held]) press(k, false);
  document.body.classList.add('bare'); resize();
  world.camera.extraZoom = (shot.film.h ?? 64) > 90 ? 1.8 : 4; lab.paused = false;
  const p = world.player;
  p.debugPose = null; p.keepReady = false;
  p.setState('normal'); p.vx = p.vy = 0; p.place(22 * TILE, 18 * TILE); p.facing = 1; p.ready = 0;
  if (stand) { world.enemies = world.enemies.filter((e) => e !== stand); stand = null; }
  for (const e of world.enemies) e.x = 2 * TILE;
  hookTick(60, false);
  shot.pre?.();
  const r = await film(() => world, canvas, VIEW_H, hookTick, { ...shot.film, ...o });
  for (const k of [...held]) press(k, false);
  shooting = false;
  return r;
};

runLoop({
  timeScale: (realDt) => (lab.paused ? (lab.stepOnce ? 1 : 0) : world.time.update(realDt) * lab.speed),
  step,
  render,
});

/**
 * Plays every shot without drawing and looks for what the eye catches first in a sword: a wrist bent past what a
 * wrist can do, a blade under the floor, a blade that jumps, the edge rolled the wrong way round at rest, hands
 * higher than the head on the move, or numbers that are not numbers. Reachable as lab.check().
 */
(window as unknown as { lab: Record<string, unknown> }).lab.check = async () => {
  const out: Record<string, string[]> = {};
  for (const name of Object.keys(SHOTS)) {
    const bad: string[] = [];
    let last: { tip: { x: number; y: number }; face: number } | null = null, n = 0;
    const look = () => {
      n++;
      const p = world.player, j = p.joints, ps = p.pose;
      const tag = `${n}:${p.state}${p.state === 'attack' ? ':' + p.atk?.name : ''}`;
      if (![j.hip.x, j.hip.y, j.haF.x, j.haF.y, j.swordTip.x, j.anF.y, j.anB.y, p.cx, p.y].every((v) => Number.isFinite(v) && Math.abs(v) < 1e5)) { bad.push(`${tag} BROKEN`); return; }
      const arm = Math.atan2(j.haF.y - j.elF.y, j.haF.x - j.elF.x), sw = Math.atan2(j.swordTip.y - j.swordBase.y, j.swordTip.x - j.swordBase.x);
      const bend = Math.abs(Math.atan2(Math.sin(sw - arm), Math.cos(sw - arm))) * 57.3;
      if (bend > 125 && ps.fore < 0.4) bad.push(`${tag} wrist ${bend.toFixed(0)}`);
      const planted = p.state === 'skill' && (p.skill?.id === 'earthRipple' || p.skill?.id === 'flask');
      if (p.onGround && !planted && j.swordTip.y > 3) bad.push(`${tag} under floor ${j.swordTip.y.toFixed(1)}`);
      if (last && last.face === p.facing && p.state !== 'attack' && p.state !== 'skill') {
        const d = Math.hypot(j.swordTip.x - last.tip.x, j.swordTip.y - last.tip.y);
        if (d > 26) bad.push(`${tag} jump ${d.toFixed(0)}`);
      }
      const air = Math.max(-j.anF.y, -j.anB.y);
      if (p.onGround && /attack|parry|skill|deathblow|hurt/.test(p.state) && air > 5) bad.push(`${tag} foot up ${air.toFixed(0)}`);
      if (p.state === 'normal' && p.onGround && Math.min(j.haF.y, j.haB.y) < j.head.y - 1) bad.push(`${tag} hand high`);
      last = { tip: { ...j.swordTip }, face: p.facing };
    };
    watching = look;
    await (window as unknown as { lab: { shoot: (n: string, o?: FilmOpts) => Promise<unknown> } }).lab.shoot(name, { n: SHOTS[name].film.n, dry: true });
    watching = null;
    out[name] = bad.length ? bad : ['ok'];
  }
  return out;
};
