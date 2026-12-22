import { Gait } from '../character/gait';
import { IDLE, Joints, Pose, pose, solve } from '../character/skeleton';
import { BodyFrame, HeadWear, Look, Warrior, outfit } from '../character/warrior';
import { wandererReady } from '../art/wanderer';

/** The two who can be played, and the pictures of them used by the title screen and the HUD. */
export const HEROES: { look: Look; name: string; line: string }[] = [
  { look: 'veer', name: 'Veer', line: 'the ferryman’s son' },
  { look: 'ira', name: 'Ira', line: 'the bell-keeper’s daughter' },
];
const STORE = 'ink-ember-hero';
export function savedHero(): Look {
  try { return localStorage.getItem(STORE) === 'ira' ? 'ira' : 'veer'; } catch { return 'veer'; }
}
export function saveHero(l: Look) { try { localStorage.setItem(STORE, l); } catch { /* private mode */ } }

/** What either of them can wear on the head. */
export const HEADS: { id: HeadWear; name: string }[] = [
  { id: 'turban', name: 'Turban' },
  { id: 'mask', name: 'Thief’s mask' },
  { id: 'hood', name: 'Hood' },
  { id: 'cartoon', name: 'Cartoon (test)' }, // Veer only, for now
  { id: 'wanderer', name: 'Wanderer (new art)' }, // Veer only, for now
];
/** looks only Veer has */
const VEER_ONLY: HeadWear[] = ['cartoon', 'wanderer'];
const STORE_HEAD = 'ink-ember-head';
try { outfit.head = HEADS.find((h) => h.id === localStorage.getItem(STORE_HEAD))?.id ?? 'turban'; } catch { /* private mode */ }
export function setHead(h: HeadWear) {
  outfit.head = h;
  try { localStorage.setItem(STORE_HEAD, h); } catch { /* private mode */ }
}
/** The next thing worn; the cartoon is only drawn for Veer, so it is passed over for anyone else. */
export function cycleHead(step: 1 | -1, look: Look = 'veer') {
  let i = HEADS.findIndex((h) => h.id === outfit.head);
  do i = (i + step + HEADS.length) % HEADS.length; while (look !== 'veer' && VEER_ONLY.includes(HEADS[i].id));
  setHead(HEADS[i].id);
}
/** Called when the hero changes: someone with no cartoon drawing goes back to the turban. */
export function fitHead(look: Look) { if (look !== 'veer' && VEER_ONLY.includes(outfit.head)) setHead('turban'); }
export const headName = () => HEADS.find((h) => h.id === outfit.head)!.name;

const DT = 1 / 60;

/** A hero standing at ease in a menu, breathing, cloth and hair moving. One unit = one world pixel, feet at (0, 0). */
export class HeroFigure {
  private body: Warrior;
  private gait = new Gait();
  private p: Pose = IDLE;
  private j: Joints = solve(IDLE);
  private t = Math.random() * 20;
  /** 1 = chosen and lit, 0 = waiting in shadow */
  lit = 0;

  constructor(public look: Look, public facing: 1 | -1) {
    this.body = new Warrior(0, 0, look);
    for (let i = 0; i < 90; i++) this.step(false);
  }

  private frame(): BodyFrame {
    return { feetX: 0, feetY: 0, facing: this.facing, sx: 1, sy: 1, pose: this.p, j: this.j, vx: 0, vy: 0, onGround: true, clinging: false, time: this.t, dt: DT, groundY: 0, chakra: this.lit };
  }

  step(chosen: boolean) {
    this.t += DT;
    this.lit += ((chosen ? 1 : 0) - this.lit) * 0.14;
    this.p = this.gait.update({ cx: 0, vx: 0, facing: this.facing, dt: DT, time: this.t, ready: this.lit * 0.55, sneaking: false, crouching: false, grace: this.look === 'ira' ? 1 : 0 }, this.j);
    this.j = solve(this.p);
    this.body.update(this.frame());
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (this.lit > 0.97) this.body.draw(ctx, this.frame(), 0, 0);
    else this.body.drawHidden(ctx, this.frame(), 0, 0, 0.82 * (1 - this.lit));
  }
}

const faces = new Map<string, HTMLCanvasElement>();
/** A small round portrait's picture (square, drawn once for each thing worn). */
export function portrait(look: Look): HTMLCanvasElement {
  // (the Wanderer's portrait waits for its pictures, so the stand-in is not kept)
  const ready = wandererReady(), key = `${look}:${outfit.head}:${ready}`;
  let cv = faces.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#c9835a'); g.addColorStop(1, '#7c4a44');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  const p = pose({ lean: 0, chest: 0, head: 0, armF: -0.1, elbF: 0.1, armB: 0.1, elbB: 0.1, sword: 1.9, eye: 1, twist: -0.4 }), j = solve(p);
  const w = new Warrior(0, 0, look);
  const f: BodyFrame = { feetX: 0, feetY: 0, facing: 1, sx: 1, sy: 1, pose: p, j, vx: 0, vy: 0, onGround: true, clinging: false, time: 0, dt: DT, groundY: null, chakra: 0.5 };
  for (let i = 0; i < 90; i++) { f.time += DT; w.update(f); }
  // the cartoon's head is bigger and sits higher: frame it a little wider
  const toon = outfit.head === 'cartoon' && look === 'veer', wand = outfit.head === 'wanderer' && look === 'veer' && ready;
  const s = toon ? 5.6 : wand ? 6.4 : 7.4;
  if (toon) c.translate(70 - (j.head.x + 0.6) * s, 68 - (j.head.y - 3.5) * s);
  else if (wand) c.translate(60 - j.head.x * s, 70 - (j.head.y - 0.6) * s);
  else c.translate(62 - j.head.x * s, 68 - (j.head.y - 1.5) * s);
  c.scale(s, s);
  w.draw(c, f, 0, 0);
  faces.set(key, cv);
  return cv;
}
