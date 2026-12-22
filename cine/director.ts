/**
 * Films the real game. A shot is a level, a seed, a script of button presses, a camera and a speed; the director runs
 * the simulation, draws every frame, and writes down every sound so the sound can be made afterwards.
 *
 * `solve` makes the hero good at it: the shot is run without pictures, and whenever a blow would land, the right
 * answer (deflect, Mikiri, jump, dodge) is put in just before it and the shot is run again. So nothing is faked: it
 * is a perfect player's hands.
 */
import { createCanvas, seed as reseed } from './env';
import { World } from '../src/world';
import { input, type Action } from '../src/core/input';
import '../src/skills';
import { sfx } from '../src/core/audio';
import { setPlace, type PlaceId, type LevelId } from '../src/render/places';
import { buildCourt } from '../src/level/court';
import { buildCanopy } from '../src/level/canopy';
import { buildCastle } from '../src/level/castle';
import { buildField } from '../src/level/field';
import { buildShore } from '../src/level/shore';
import { buildRampart } from '../src/level/rampart';
import { TextPop } from '../src/render/fx';
import type { Enemy } from '../src/enemies/enemy';
import { drawFrame } from './film';

export type C = CanvasRenderingContext2D;
export interface Eye { x: number; y: number; z: number }
/** what a shot can see and do each step; `f` = steps since the start (after the pre-roll it is 0) */
export interface Set { w: World; f: number; foe: Enemy | undefined; press(a: Action, frames?: number): void; mem: Record<string, number> }
export interface Shot {
  id: string;
  /** seconds of film */
  secs: number;
  place: PlaceId; level?: LevelId;
  seed?: number;
  /** the step the film starts at: everything before it is played but not filmed */
  from?: number;
  /** keep the people who can be talked to */
  people?: boolean;
  setup?(s: Set): void;
  play?(s: Set): void;
  /** speed of the game against the film, at film time t (1 = as played) */
  speed?(t: number): number;
  /** where the camera looks; without one it is the game's own */
  cam?(t: number, s: { w: World; px: number; py: number; ex: number; ey: number }): Eye | null;
  /** how quickly the camera follows `cam` (1 = locked) */
  ease?: number;
  /** words and curtains laid over the picture; view units, 640 × 360 */
  over?(c: C, t: number, s: { w: World }): void;
  hud?: boolean;
  /** answer blows (default true) */
  solve?: boolean;
  /** keep the little words that pop up over heads */
  pops?: boolean;
}
export interface Sound { t: number; n: string; k: number }

const LEVELS = { court: buildCourt, canopy: buildCanopy, castle: buildCastle, field: buildField, shore: buildShore, rampart: buildRampart };
const FPS = 60;
interface Fix { at: number; what: 'parry' | 'mikiri' | 'jump' | 'dodge' | 'high'; how: Fix['what']; dir: number; try: number; hit: number }

/** The game's chances and the picture's chances are kept apart, so drawing never changes what happens. */
const dice: Record<'sim' | 'pic', () => number> = { sim: Math.random, pic: Math.random };
function deal(n: number) { reseed(n); dice.sim = Math.random; reseed(n + 999); dice.pic = Math.random; }

class Run {
  w: World; f: number; held = new Map<Action, number>(); mem: Record<string, number> = {}; hurtAt = -1; hurtHow: Fix['what'] = 'parry'; hurtDir = 1; hits = 0;
  constructor(private shot: Shot, private fixes: Fix[]) {
    deal(shot.seed ?? 1); Math.random = dice.sim;
    input.releaseAllTouch(); input.poll(); input.clearBuffers();
    setPlace(shot.place);
    const w = this.w = new World(LEVELS[shot.level ?? 'court']());
    w.camera.viewW = 640; w.camera.viewH = 360;
    w.clean = true; w.player.barHidden = true; w.shrines = []; if (!shot.people) w.npcs = [];
    if (!shot.level) w.clearFoes();
    this.f = 0;
    shot.setup?.(this.set());
    w.camera.snap(w.player.cx, w.player.cy);
    const p = w.player, hurt = p.hurt.bind(p), block = p.onBlock.bind(p);
    const caught = (dir: number) => {
      if (this.f < -1) return; this.hits++;
      if (this.hurtAt >= 0) return;
      this.hurtAt = this.f; this.hurtDir = dir;
      const e = w.enemies.filter((q) => !q.dead).sort((a, b) => Math.abs(a.cx - p.cx) - Math.abs(b.cx - p.cx))[0];
      this.hurtHow = e?.perilous === 'thrust' ? 'mikiri' : e?.perilous === 'sweep' ? 'jump' : e?.perilous === 'grab' ? 'dodge' : 'parry';
    };
    p.hurt = (a, d, dir) => { caught(dir); hurt(a, d, dir); };
    p.onBlock = (a, dir, d) => { caught(dir); block(a, dir, d); };
  }
  set(): Set { const w = this.w; return { w, f: this.f, mem: this.mem, foe: w.enemies.find((e) => !e.dead), press: (a, n = 4) => { this.held.set(a, n); input.setTouch(a, true); } }; }
  step() {
    Math.random = dice.sim;
    for (const [a, n] of this.held) if (n <= 0) { input.setTouch(a, false); this.held.delete(a); } else this.held.set(a, n - 1);
    const s = this.set();
    this.shot.play?.(s);
    for (const x of this.fixes) if (x.at === this.f) {
      if (x.what === 'high') { input.setTouch('attack', false); s.press('up', 9); s.press(x.dir > 0 ? 'left' : 'right', 9); s.press('parry', 6); }
      else if (x.what === 'parry') { for (const a of ['attack', 'left', 'right'] as const) { input.setTouch(a, false); this.held.delete(a); } s.press('parry', 5); }
      else if (x.what === 'jump') s.press('jump', 12);
      else { const toward = x.what === 'mikiri' ? -x.dir : x.dir; s.press(toward > 0 ? 'right' : 'left', 3); s.press('dash', 3); }
    }
    input.lastDevice = 'keyboard'; input.poll();
    if (this.w.step()) { input.tick(); this.f++; }
    this.w.card = null; this.w.areaTitleT = 0;
    if (!this.shot.pops) this.w.fx = this.w.fx.filter((q) => !(q instanceof TextPop));
    Math.random = dice.pic;
  }
}
/** what to try, in what order, and how many steps before the blow */
type Try = [Fix['what'], number];
const T = (w: Fix['what'], ...n: number[]): Try[] => n.map((k) => [w, k]);
const P = T('parry', 4, 6, 3, 8, 10, 13), J = T('jump', 12, 9, 16, 20), D = T('dodge', 9, 6, 13, 17), M = T('mikiri', 7, 5, 10, 13);
const PLAN: Record<Fix['what'], Try[]> = { parry: [...P, ...T('high', 5, 8), ...J, ...D], high: P, mikiri: [...M, ...P, ...D], jump: [...J, ...D], dodge: [...D, ...J] };

export function solve(shot: Shot): { fixes: Fix[]; left: number } {
  const fixes: Fix[] = [], end = steps(shot);
  if (shot.solve === false) return { fixes, left: 0 };
  let best = { fixes: [] as Fix[], left: 99 };
  for (let n = 0; n < 90; n++) {
    const r = new Run(shot, fixes);
    while (r.f < end) r.step();
    if (r.hits < best.left) best = { fixes: fixes.map((x) => ({ ...x })), left: r.hits };
    if (r.hurtAt < 0) break;
    const old = fixes.find((x) => Math.abs(x.hit - r.hurtAt) <= 3);
    if (old) {
      const plan = PLAN[old.how]; old.try++;
      if (old.try >= plan.length) break;
      [old.what] = plan[old.try]; old.at = r.hurtAt - plan[old.try][1]; old.hit = r.hurtAt; old.dir = r.hurtDir;
      for (let i = fixes.length - 1; i >= 0; i--) if (fixes[i].hit > r.hurtAt + 3) fixes.splice(i, 1);
    }
    else { for (let i = fixes.length - 1; i >= 0; i--) if (fixes[i].hit > r.hurtAt) fixes.splice(i, 1); fixes.push({ what: PLAN[r.hurtHow][0][0], how: r.hurtHow, dir: r.hurtDir, try: 0, hit: r.hurtAt, at: r.hurtAt - PLAN[r.hurtHow][0][1] }); }
  }
  return best;
}
const steps = (shot: Shot) => { let n = 0; for (let i = 0; i < shot.secs * FPS; i++) n += shot.speed?.(i / FPS) ?? 1; return Math.ceil(n) + 2 + (shot.from ?? 0); };

/** Run the shot for real, a picture for every frame of film. */
export async function film(shot: Shot, W: number, H: number, frame: (cv: ReturnType<typeof createCanvas>, i: number) => void | Promise<void>, every = 1): Promise<{ sounds: Sound[]; left: number }> {
  const { fixes, left } = solve(shot), r = new Run(shot, fixes), w = r.w, sounds: Sound[] = [];
  let film = -1;
  (sfx as unknown as { play: (n: string, k?: number) => void }).play = (n, k = 1) => { if (film >= 0) sounds.push({ t: film, n, k }); };
  while (r.f < (shot.from ?? 0)) r.step();
  const cv: ReturnType<typeof createCanvas> = createCanvas(W, H) as any, c = cv.getContext('2d') as unknown as C, S = H / 360;
  let acc = 0, eye: Eye | null = null;
  for (let i = 0; i < Math.round(shot.secs * FPS); i++) {
    film = i / FPS;
    acc += (shot.speed?.(film) ?? 1) * w.time.update(1 / FPS);
    while (acc >= 1 - 1e-6) { r.step(); acc -= 1; }
    const al = Math.max(0, acc), L = (a: number, b: number) => a + (b - a) * al, p = w.player, e = w.enemies.find((q) => !q.dead) ?? w.enemies[0];
    if (shot.cam) {
      const px = L(p.px, p.x) + p.w / 2, py = L(p.py, p.y) + p.h, to = shot.cam(film, { w, px, py, ex: e ? L(e.px, e.x) + e.w / 2 : px, ey: e ? L(e.py, e.y) + e.h : py }), k: number = eye ? shot.ease ?? 0.12 : 1;
      if (to) {
      eye = eye ? { x: eye.x + (to.x - eye.x) * k, y: eye.y + (to.y - eye.y) * k, z: eye.z + (to.z - eye.z) * k } : { ...to };
      w.camera.focus = { x: eye.x, y: eye.y, zoom: eye.z, ease: 1 }; w.camera.updateFocus();
      } else eye = null;
    }
    if (i % every) continue;
    drawFrame(c, w, W, H, { alpha: al, hud: shot.hud });
    c.setTransform(S, 0, 0, S, 0, 0); c.save(); shot.over?.(c, film, { w }); c.restore();
    await frame(cv, i);
  }
  return { sounds, left };
}

/** What happens in a shot, without pictures: every sound of note and the step it came at. */
export function trace(shot: Shot): { left: number; log: [number, string][] } {
  const { fixes, left } = solve(shot), r = new Run(shot, fixes), log: [number, string][] = [], end = steps(shot);
  (sfx as unknown as { play: (n: string) => void }).play = (n) => { if (r.f >= 0) log.push([r.f, n]); };
  while (r.f < end) r.step();
  (sfx as unknown as { play: () => void }).play = () => {};
  return { left, log };
}
