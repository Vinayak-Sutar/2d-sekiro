import { TextPop } from './render/fx';
import './skills'; // registers every skill module
import { input } from './core/input';
import type { Action } from './core/input';
import { sfx } from './core/audio';
import { runLoop } from './core/loop';
import { World } from './world';
import { buildJungle } from './level/jungle';
import { buildCourt } from './level/court';
import { buildCanopy } from './level/canopy';
import { buildCastle } from './level/castle';
import { buildField } from './level/field';
import { buildCoast } from './level/coast';
import { buildShore } from './level/shore';
import { buildRampart } from './level/rampart';
import type { LevelDef } from './level/level01';
import { nextPlace, place, setPlace, LevelId } from './render/places';
import { HEROES, HeroFigure, saveHero, savedHero, cycleHead, fitHead, headName } from './ui/heroes';
import { Player } from './player/player';
import { Paper } from './render/paper';
import { drawHud } from './ui/hud';
import { drawTalk } from './ui/talkBox';
import { drawLesson } from './ui/lessonBox';
import { drawPromptLine, drawSigns, glyph } from './ui/prompts';
import { PadSetup } from './ui/padSetup';
import { SpellBook } from './ui/spellBook';
import { drawPerilLegend } from './ui/perilCue';
import { BossList } from './ui/bossList';
import { Debug } from './ui/debug';
import { DevPanel } from './ui/dev';
import { TouchControls, onBossLabel, onHeadLabel, onPlaceLabel } from './ui/touch';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const VIEW_H = 360;
const MAX_VIEW_W = 760;
const FONT = '"Palatino Linotype", "Book Antiqua", Georgia, serif';

Player.look = savedHero();
/** the levels: the flat jungle floor where everything is tried out, and the first level made to be played through */
const LEVELS: Record<LevelId, () => LevelDef> = { jungle: buildJungle, court: buildCourt, canopy: buildCanopy, castle: buildCastle, field: buildField, coast: buildCoast, shore: buildShore, rampart: buildRampart };
const world = new World(LEVELS[place().level]());
const paper = new Paper(ctx);
const debug = new Debug();
const dev = new DevPanel(world, () => { if (!book.open && !padSetup.open && !world.talk) bosses.start(); });
type Mode = 'title' | 'play' | 'pause';
let mode: Mode = 'title';
let titleT = 0;
const padSetup = new PadSetup();
const book = new SpellBook();
/** the list of bosses: choosing one begins the game, if it has not begun, in front of him */
const bosses = new BossList((b) => {
  setPlace(b.place);
  world.goTo(b, LEVELS[b.place]());
  if (mode === 'title') { sfx.init(); setHero(); world.bare = false; }
  mode = 'play';
});
/** one of the two sheets that cover the game while they are read */
const sheet = { get open() { return book.open || bosses.open; }, tap(x: number, y: number) { if (book.open) book.tap(x, y); else if (bosses.open) bosses.tap(x, y); } };
/** a line at the top of the screen about the controller, and how long it stays */
const toast = { text: '', t: 0 };
/** the chosen hero, as an index into HEROES */
let pick = Math.max(0, HEROES.findIndex((h) => h.look === Player.look));
const figures = [new HeroFigure('veer', 1), new HeroFigure('ira', -1)];
world.bare = true;
const touch = new TouchControls(() => world, () => mode, sheet);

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

/** page coordinates to the units everything is drawn in */
function toView(x: number, y: number): [number, number] { const s = window.innerHeight / VIEW_H; return [(x - (window.innerWidth - world.camera.viewW * s) / 2) / s, y / s]; }

function setHero() {
  const l = HEROES[pick].look;
  saveHero(l);
  fitHead(l);
  if (world.player.body.look !== l) world.player.setLook(l);
}
function changeHead(step: 1 | -1) { cycleHead(step, HEROES[pick].look); sfx.play('cloth', 0.8); }
/** The next place; if it is another level, he is taken to its start. */
function changePlace() {
  nextPlace();
  if (place().level !== world.level.id) world.load(LEVELS[place().level]());
  else world.paintPlace();
  sfx.play('chime', 0.8);
}
// title screen: Enter begins; a click on the hero who is not chosen only chooses
let enter = false, swallow = false;
window.addEventListener('keydown', (e) => { if (e.code !== 'Enter' || e.repeat) return; if (bosses.open) bosses.confirm(); else if (mode === 'title' && !padSetup.open && !book.open) enter = true; });
canvas.addEventListener('mousemove', (e) => { if (bosses.open) bosses.hover(e.clientX, e.clientY); });
canvas.addEventListener('mousedown', (e) => {
  if (sheet.open) { if (e.button === 0) sheet.tap(e.clientX, e.clientY); return; }
  if (mode === 'play' && world.talk) { if (e.button === 0) world.talk.tap(...toView(e.clientX, e.clientY)); return; }
  if (mode !== 'title' || e.button !== 0 || padSetup.open) return;
  if (onBossLabel(e.clientX, e.clientY)) { swallow = true; bosses.start(); return; }
  if (onHeadLabel(e.clientX, e.clientY)) { swallow = true; changeHead(1); return; }
  if (onPlaceLabel(e.clientX, e.clientY)) { swallow = true; changePlace(); return; }
  const side = e.clientX < window.innerWidth / 2 ? 0 : 1;
  swallow = side !== pick;
  if (swallow) { pick = side; sfx.play('sheathe', 0.6); fitHead(HEROES[pick].look); }
});

function step() {
  input.pads.menu = mode !== 'play' || sheet.open;
  input.pads.book = book.open;
  input.poll();
  if (padSetup.open) { padSetup.step(); return; }
  if (input.pads.lost) { // unplugged, or its battery died: do not let the fight go on without it
    input.pads.lost = false;
    if (input.lastDevice === 'gamepad') {
      input.lastDevice = 'keyboard';
      if (mode === 'play') { mode = 'pause'; input.clearBuffers(); }
    }
  }
  if (book.open) { book.step(); if (!book.open) swallow = false; return; }
  if (bosses.open) { bosses.step(); if (!bosses.open) swallow = false; return; }
  if ((input.pressed('bosses') || (mode !== 'play' && input.lastDevice === 'gamepad' && input.pressed('parry'))) && !world.talk) { bosses.start(); return; }
  if (input.pressed('book') && !world.talk) { book.start(); return; }
  if (mode !== 'play' && input.pressed('sheathe')) { padSetup.start(); return; }
  if (input.pressed('debug')) debug.toggle();
  if (mode === 'title') {
    figures.forEach((f, i) => f.step(i === pick));
    const was = pick;
    if (input.pressed('left')) pick = 0;
    if (input.pressed('right')) pick = 1;
    if (pick !== was) { sfx.play('sheathe', 0.6); fitHead(HEROES[pick].look); }
    if (input.pressed('up')) changeHead(-1);
    if (input.pressed('down')) changeHead(1);
    if (input.pressed('hook')) changePlace();
    // on glass: a tap on the one already chosen begins
    const tapped = input.lastDevice === 'touch' && was === pick && (input.pressed('left') || input.pressed('right'));
    const go = tapped || enter || input.pressed('jump') || input.pressed('pause') || (input.pressed('attack') && !swallow);
    enter = false;
    if (input.pressed('attack')) swallow = false;
    if (go) {
      sfx.init();
      setHero();
      world.bare = false;
      mode = 'play';
      input.clearBuffers();
    }
    return;
  }
  if (mode === 'play' && world.talk && input.pressed('pause')) { world.talk.close(); if (world.step()) input.tick(); return; } // (Esc leaves the talk, not the game)
  if (input.pressed('pause') || (mode === 'pause' && input.lastDevice === 'gamepad' && input.pressed('dash'))) {
    mode = mode === 'pause' ? 'play' : 'pause';
    input.clearBuffers();
    return;
  }
  // phone turned upright mid-fight: stop the clock until it's back in landscape
  if (mode === 'play' && touch.active && window.innerHeight > window.innerWidth) {
    mode = 'pause';
    input.clearBuffers();
  }
  if (mode === 'pause') {
    if (input.pressed('left') || input.pressed('right')) { pick = 1 - pick; setHero(); sfx.play('sheathe', 0.6); }
    if (input.pressed('up')) changeHead(-1);
    if (input.pressed('down')) changeHead(1);
    if (input.pressed('hook')) changePlace();
    return;
  }
  if (world.step()) input.tick();
}

function render(alpha: number, realDt: number) {
  input.frame();
  debug.tick(realDt);
  dev.showTab(mode === 'pause');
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

  ctx.save();
  world.camera.close(ctx, mode === 'play' && !sheet.open && !world.lesson?.still ? alpha : 1);
  (world.stage ?? world.back)?.drawBack(ctx, world.camera, viewW, VIEW_H, mode === 'pause' || sheet.open ? 0 : realDt);
  world.draw(ctx, mode === 'play' && !sheet.open && !world.lesson?.still ? alpha : 1, (c) => debug.drawWorld(c, world), (c) => drawSigns(c, world));

  world.stage?.drawFront?.(ctx, world.camera, viewW, VIEW_H);
  ctx.restore();
  if (world.flashA > 0) {
    ctx.globalAlpha = world.flashA;
    ctx.fillStyle = world.flashColor;
    ctx.fillRect(0, 0, viewW, VIEW_H);
    ctx.globalAlpha = 1;
  }
  if (mode === 'title') drawFigures(viewW);
  ctx.restore();

  paper.draw(ctx, W, H);

  ctx.setTransform(S, 0, 0, S, offX, 0);
  if (mode !== 'title') { if (world.talk) drawTalk(ctx, world.talk, viewW, VIEW_H); else { drawHud(ctx, world, viewW, VIEW_H); if (world.lesson && mode === 'play') drawLesson(ctx, world.lesson, viewW, VIEW_H); } }
  debug.drawScreen(ctx, world, viewW);

  if (mode === 'title') drawTitle(viewW);
  if (mode === 'pause') drawPause(viewW);
  if (padSetup.open) padSetup.draw(ctx, viewW, VIEW_H);
  if (book.open) book.draw(ctx, viewW, VIEW_H);
  if (bosses.open) bosses.draw(ctx, viewW, VIEW_H);
  drawToast(viewW, realDt);
}

function drawToast(viewW: number, realDt: number) {
  const pads = input.pads;
  if (pads.notice) {
    toast.text = pads.known ? pads.notice : `${pads.notice}  ·  if its buttons are wrong, press T on the title or pause screen`;
    toast.t = pads.known ? 3 : 7;
    pads.notice = null;
  }
  const quiet = input.lastDevice === 'gamepad' && sfx.locked && !sfx.muted && mode !== 'title';
  const text = toast.t > 0 ? toast.text : quiet ? 'sound is off: the browser needs one key press or click to allow it' : '';
  if (!text) return;
  ctx.globalAlpha = toast.t > 0 ? Math.min(1, toast.t / 0.4) : 0.85;
  toast.t = Math.max(0, toast.t - realDt);
  ctx.font = `italic 9px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 20;
  ctx.fillStyle = 'rgba(14,12,11,0.82)';
  ctx.beginPath(); ctx.roundRect(viewW / 2 - w / 2, 6, w, 16, 4); ctx.fill();
  ctx.fillStyle = '#f1e4c2';
  ctx.fillText(text, viewW / 2, 14.5);
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 1;
}

const figureX = (viewW: number, i: number) => viewW * (i === 0 ? 0.25 : 0.75);
function drawFigures(viewW: number) {
  ctx.fillStyle = 'rgba(30,14,20,0.34)';
  ctx.fillRect(0, 0, viewW, VIEW_H);
  figures.forEach((f, i) => {
    const x = figureX(viewW, i);
    if (f.lit > 0.02) { // the light of the one who is chosen
      const g = ctx.createRadialGradient(x, 225, 10, x, 225, 135);
      g.addColorStop(0, `rgba(255,214,150,${0.42 * f.lit})`); g.addColorStop(1, 'rgba(255,190,120,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 135, 90, 270, 260);
    }
    ctx.fillStyle = 'rgba(30,12,16,0.5)';
    ctx.beginPath(); ctx.ellipse(x, 303, 58, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(x, 302); ctx.scale(3.3, 3.3);
    f.draw(ctx);
    ctx.restore();
  });
}

function drawTitle(viewW: number) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.font = `italic 44px ${FONT}`;
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#1c1014';
  ctx.strokeText('Ink & Ember', viewW / 2, 58);
  ctx.fillStyle = '#f7e6c6';
  ctx.fillText('Ink & Ember', viewW / 2, 58);
  ctx.fillStyle = '#d0702f';
  ctx.fillRect(viewW / 2 - 90, 69, 180, 2.5);
  const label = (s: string, x: number, y: number, size: number, col: string) => {
    ctx.font = `italic ${size}px ${FONT}`; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(28,16,20,0.85)';
    ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y);
  };
  label('who walks in?', viewW / 2, 88, 11, '#f0d9ae');
  HEROES.forEach((h, i) => {
    const x = figureX(viewW, i), on = i === pick;
    label(h.name, x, 326, on ? 19 : 15, on ? '#ffd98c' : 'rgba(240,217,174,0.6)');
    label(h.line, x, 340, 9, on ? '#f0d9ae' : 'rgba(240,217,174,0.45)');
  });
  ctx.globalAlpha = 0.65 + Math.sin(titleT * 3) * 0.35;
  if (touch.active) label(`tap ${HEROES[pick].name} again to begin`, viewW / 2, 190, 12, '#f7e6c6');
  else {
    drawPromptLine(ctx, viewW / 2, 180, '{left} {right} choose', 10, '#f7e6c6');
    drawPromptLine(ctx, viewW / 2, 200, '{jump} begin', 10, '#f7e6c6');
  }
  ctx.globalAlpha = 1;
  // straight to a boss
  if (touch.active) { ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center'; label('Boss arenas  ›', viewW / 2, 220, 13, '#ffab86'); }
  else drawPromptLine(ctx, viewW / 2, 216, `{${input.lastDevice === 'gamepad' ? 'parry' : 'bosses'}}  boss arenas`, 11, '#ffab86');
  // what they wear on the head: click or tap it, or up / down
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
  label('worn on the head', viewW / 2, 240, 9, 'rgba(240,217,174,0.75)');
  label(`‹  ${headName()}  ›`, viewW / 2, 258, 16, '#ffd98c');
  if (touch.active) label('tap to change', viewW / 2, 273, 8, 'rgba(240,217,174,0.75)');
  else drawPromptLine(ctx, viewW / 2, 276, '{up} {down} change', 9, '#f0d9ae');
  // where they fight
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
  label(`‹  ${place().name}  ›`, viewW / 2, 304, 14, '#bfe08a');
  if (touch.active) label('tap to change the place', viewW / 2, 317, 8, 'rgba(240,217,174,0.75)');
  else drawPromptLine(ctx, viewW / 2, 319, '{hook} change the place', 9, '#f0d9ae');
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
  label(touch.active ? 'left thumb moves · right thumb fights · ❚❚ pauses and shows controls' : input.lastDevice === 'gamepad' ? `${glyph('pause')} shows the controls · ${glyph('sheathe')} sets the buttons` : 'Esc shows the controls · M mutes · T sets up a controller', viewW / 2, 354, 8, 'rgba(240,217,174,0.7)');
}

function drawPause(viewW: number) {
  ctx.fillStyle = 'rgba(14,12,11,0.72)';
  ctx.fillRect(0, 0, viewW, VIEW_H);
  ctx.textAlign = 'center';
  ctx.font = `italic 24px ${FONT}`;
  ctx.fillStyle = '#f3e7cc';
  ctx.fillText('Paused', viewW / 2, touch.active ? 60 : 48);
  drawPerilLegend(ctx, viewW / 2, touch.active ? 26 : 16); ctx.textAlign = 'center';
  const onTouch = touch.active;
  const G = (a: Action) => input.pads.labels(a).join(' or ') || '—';
  const rows: [string, string, string][] = onTouch ? [
    ['Move · aim (stick ▲/▼ + Strike)', 'left half: drag', ''],
    ['Deflect as his blade lands · hold = guard', 'Deflect', 'ring = your posture'],
    ['Jump · jump again in the air', 'Jump, Jump', 'steer the second one'],
    ['Dash (passes through a blow)', 'Dash', ''],
    ['Thrust (through a guard, splits a shield)', 'hold Strike', ''],
    ['Deathblow (his posture broken)', 'Strike', 'glows red'],
    ['Stealth on · off (Strike = silent kill)', 'stick ▼ · stick ▲', 'or Jump / Dash to leave'],
    ['Ground sweep', '▼ + Strike', ''],
    ['Four spells, and above them four tools', 'small buttons', 'cost · how many left'],
    ['Fire Pot', 'drag from it, let go', 'the dots show the way'],
    ['Rest: refills health, flask and tools', 'stick ▲ by a fire', ''],
    ['Choose the four spells', 'Spells, below', ''],
    ['Sheathe · draw (attacks draw by themselves)', 'small left button', ''],
  ] : [
    ['Move', 'A/D or ←/→', 'Left stick'],
    ['Jump (hold = higher)', 'Space / K', G('jump')],
    ['Second jump (steer it: turn back, go further)', 'Space in the air', `${G('jump')} in the air`],
    ['Attack · with W: up-cut · with S: ground sweep', 'Left click / J', `${G('attack')} (+ ↑ / ↓)`],
    ['Thrust (through a guard, splits a shield)', 'hold Attack', `hold ${G('attack')}`],
    ['Deflect as the blade lands · hold = guard', 'Right click / L', G('parry')],
    ['Dash (passes through a blow)', 'Shift / V', G('dash')],
    ['Deathblow (his posture broken)', 'Attack', G('attack')],
    ['Spells, slots 1 to 4', '1 · 2 · 3 · 4', `${G('magic')} + ${(['s1', 's2', 's3', 's4'] as Action[]).map(G).join(' ')}`],
    ['Spell book: choose what goes in each slot', 'Tab', G('book')],
    ['Boss list: straight into any boss\'s arena', 'B', `${G('parry')} here`],
    ['Earth Ripple · Rising Fang', 'E · R', 'put them in a slot'],
    ['Knives · sleep dart · smoke bomb · fire pot', '5 · 6 · 7 · 8  (G knives)', `${G('tools')} + ${(['t1', 't2', 't3', 't4'] as Action[]).map(G).join(' ')}`],
    ['Aim the fire pot (let go to throw)', 'hold 8, then mouse or W/S', `keep ${G('tools')} held, right stick`],
    ['Drink from the flask (half your health)', 'Z', G('heal')],
    ['Rest at a fire: refills it all', 'W beside it', 'stick ↑ beside it'],
    ['Stealth on · off (jump and dash also leave it)', 'S · W', 'stick ↓ · stick ↑'],
    ['Sheathe · draw the sword (attacks draw by themselves)', 'T', G('sheathe')],
    ['Wall cling / climb', 'hold toward wall + Jump', 'same'],
    ['Pause · Dev panel · Debug · Mute', 'Esc · F2 · F1 · M', G('pause')],
  ];
  ctx.font = `bold 9px ${FONT}`;
  ctx.fillStyle = '#e8b04a';
  ctx.textAlign = 'left';
  const x0 = viewW / 2 - 250;
  const head = onTouch ? 76 : 66, gap = onTouch ? 10.2 : 11.3;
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
  if (!onTouch) {
    drawPromptLine(ctx, viewW / 2, 312, `{left} {right} hero: ${HEROES[pick].name}   ·   {up} {down} worn: ${headName()}   ·   {hook} place: ${place().name}`, 10, '#ffd98c');
    drawPromptLine(ctx, viewW / 2, 334, input.pads.pad ? '{pause} resume   ·   {book} spell book   ·   {sheathe} controller buttons' : '{pause} resume   ·   {book} spell book', 10, '#e9d9b4');
  }
}

/** Test hook: advance n fixed steps and draw once (works in a background tab with no animation frames). */
(window as unknown as { game: Record<string, unknown> }).game.tick = (n = 1, draw = true) => { for (let i = 0; i < n; i++) step(); if (draw) render(1, 1 / 60); };

runLoop({
  timeScale: (realDt) => (mode === 'play' && !sheet.open ? world.time.update(realDt) : 1),
  step: () => { const t = performance.now(); step(); perf.stepMs = perf.stepMs * 0.9 + (performance.now() - t) * 0.1; },
  render: (a, dt) => { const t = performance.now(); render(a, dt); perf.renderMs = perf.renderMs * 0.9 + (performance.now() - t) * 0.1; },
});