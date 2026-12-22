import { TAU, Vec, clamp, easeInOut, easeOutCubic, overlap, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { blowAway } from '../combat/blown';
import { Key, drawing } from '../enemies/keyed';
import { CustomFx } from '../render/fx';
import { solve } from '../player/monkeyRig';
import type { Pose } from '../player/monkeyRig';
import type { Actor, World } from '../world';
import { CALM, FIRST, SEAL, Seal, before, begin, mix, moveOn, now, pay, reach, seg, settle, stand, strike } from './cast';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';

/**
 * Vayavya: the wind. The hands take its sign, sweep back as if to gather up all the air behind him, and throw it.
 * It hurts very little. It carries men off, each as far as his weight lets it (combat/blown), and what they meet
 * on the way does the rest: a wall, a friend, a drop, a pit of thorns.
 */
const GATHER = 26, THROW = 31, HOLD = 41, END = 55, RANGE = 238, HIGH = 64, STEP = 17;

/** The front of it, running out ahead of him until it comes to a wall. */
class Gust implements Actor {
  private gone = 0;
  private hit = new Set<unknown>();
  constructor(private x: number, private y: number, private dir: number) {}
  update(w: World): boolean {
    const { dir, y } = this, x0 = this.x;
    this.x += dir * STEP; this.gone += STEP;
    if (this.gone > RANGE || w.map.solidAt(this.x, y - 22)) return false;
    const box = { x: Math.min(x0, this.x), y: y - HIGH, w: STEP, h: HIGH + 8 };
    for (const e of [...w.enemies]) {
      if (this.hit.has(e) || !overlap(box, e.hurtbox())) continue;
      this.hit.add(e);
      if (blowAway(w, e, dir, 1 - 0.35 * (this.gone / RANGE))) { w.lesson?.note('hit', w); w.time.stop(2); }
    }
    for (const q of w.projectiles) { // what was thrown at him goes back the way it came (but not what runs along the ground)
      if (q.dead || q.team !== 'enemy' || q.kind === 'shock' || q.kind === 'vajra' || !overlap(box, q.rect())) continue;
      q.team = 'player'; q.reflected = true; q.hitSet = new Set();
      q.vx = dir * Math.max(300, Math.hypot(q.vx, q.vy)); q.vy = q.vy * 0.15 - 30; q.life = Math.max(q.life, 90);
    }
    for (const a of w.acting) a.gust?.(w, box, dir);
    w.loot.strike(w, { ...box, hitSet: this.hit });
    w.particles.dust(this.x, y, 2, dir * 2.2);
    if (w.stage) for (let i = 0; i < 2; i++) w.particles.spawn({ type: 'ash', x: this.x, y: y - rand(2, HIGH), vx: dir * rand(200, 420), vy: rand(-60, 30), life: rand(0.5, 1), size: rand(1, 2.2), color: w.stage.motes[0], drag: 0.96 });
    return true;
  }
  draw() { /* the lines of it are drawn all together, in `rush` */ }
}

/** One stroke of a brush: thin where it is set down, full in the middle, thin where it leaves. */
function brush(c: CanvasRenderingContext2D, pts: Vec[], w: number, col: string) {
  const n = pts.length - 1, a: Vec[] = [], b: Vec[] = [];
  pts.forEach((p, i) => {
    const q = pts[Math.max(0, i - 1)], s = pts[Math.min(n, i + 1)], l = Math.hypot(s.x - q.x, s.y - q.y) || 1, u = i / n, r = w * Math.min(1, 0.12 + u * 2.2) * Math.min(1, 0.25 + (1 - u) * 2.4);
    a.push({ x: p.x - ((s.y - q.y) / l) * r, y: p.y + ((s.x - q.x) / l) * r }); b.unshift({ x: p.x + ((s.y - q.y) / l) * r, y: p.y - ((s.x - q.x) / l) * r });
  });
  c.fillStyle = col; c.beginPath(); [...a, ...b].forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fill();
}

/** How a gust is drawn: long brush lines that run out, curl over at the end, and are gone. */
function rush(w: World, x: number, y: number, dir: number, len: number) {
  const lines = Array.from({ length: 9 }, (_, i) => ({ h: 5 + i * 6.6 + rand(-2, 2), at: rand(0, 0.16), l: rand(0.5, 0.86), to: rand(0.72, 1.02), curl: i % 2 ? 0 : rand(6, 11), up: i % 4 ? 1 : -1, wob: rand(0, 6), w: rand(0.7, 1.7) }));
  w.fx.push(new CustomFx(0.62, (c, k) => {
    c.save(); c.translate(x, y); c.scale(dir, 1); c.lineCap = 'round'; c.lineJoin = 'round';
    // the wall of air at its head
    const f = easeOutCubic(clamp(k * 2.1, 0, 1)), hx = len * f, a = clamp(1 - k * 1.9, 0, 1);
    if (a > 0) {
      const g = c.createLinearGradient(hx - 90, 0, hx + 14, 0);
      g.addColorStop(0, 'rgba(215,245,232,0)'); g.addColorStop(0.8, `rgba(226,250,240,${0.3 * a})`); g.addColorStop(1, 'rgba(240,255,250,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(hx - 90, 0); c.lineTo(hx - 8, 2); c.quadraticCurveTo(hx + 26, -HIGH / 2, hx - 8, -HIGH); c.lineTo(hx - 90, -HIGH * 0.72); c.closePath(); c.fill();
      for (const [o, lw, al] of [[0, 2.4, 0.9], [-9, 1.3, 0.55], [-17, 0.8, 0.35]]) { c.strokeStyle = `rgba(244,255,250,${al * a})`; c.lineWidth = lw; c.beginPath(); c.moveTo(hx + o - 9, 1); c.quadraticCurveTo(hx + o + 22, -HIGH / 2, hx + o - 9, -HIGH + 2); c.stroke(); }
    }
    for (const q of lines) {
      const u = clamp((k - q.at) / 0.6, 0, 1), out = 1 - clamp((k - q.at - 0.42) / 0.36, 0, 1);
      if (u <= 0 || out <= 0) continue;
      const head = len * q.to * easeOutCubic(u), tail = Math.max(4, head - len * q.l * Math.sin(Math.PI * Math.min(0.85, u * 0.9 + 0.08))), Y = (p: number) => -q.h - 4.4 * Math.sin(p * 0.028 + q.wob) - 1.4 * Math.sin(p * 0.07 + q.wob * 2);
      const turn = q.curl * clamp((u - 0.35) / 0.4, 0, 1);
      if (head - tail < 16) continue;
      const pts: Vec[] = [];
      for (let i = 0; i <= 12; i++) { const p = tail + ((head - tail) * i) / 12; pts.push({ x: p, y: Y(p) }); }
      if (turn > 1) { const hy = Y(head); for (let i = 1; i <= 16; i++) { const v = (i / 16) * TAU * 0.86, r = turn * (1 - i / 26); pts.push({ x: head + Math.sin(v) * r, y: hy - q.up * (turn - Math.cos(v) * r) }); } }
      brush(c, pts, q.w + 0.75, `rgba(38,84,74,${0.45 * out})`); brush(c, pts, q.w, `rgba(240,255,248,${0.95 * out})`);
    }
    c.restore();
  }));
}

const PULL: Partial<Pose> = { ...CALM, lean: -0.16, chest: -0.12, head: 0.12, twist: 0.4 };
const HURL: Partial<Pose> = { ...CALM, lean: 0.36, chest: 0.18, head: -0.26, twist: -0.2 };
const keys = (first: Key[]): Key[] => [
  ...first,
  { t: FIRST + 2, p: SEAL, hip: 18.3, f: [9.5, 0], b: [-9, 0] },
  { t: GATHER, p: PULL, hip: 17.4, hx: -3.6, f: [10.5, 2.4], b: [-9, 0], ease: easeInOut },
  { t: THROW, p: HURL, hip: 16, hx: 5, f: [18, 0], b: [-9, 0], ease: easeInOut },
  { t: HOLD, p: { ...HURL, lean: 0.4 }, hip: 15.8, hx: 5.4, f: [18, 0], b: [-9, 0], ease: easeOutCubic },
  { t: END, p: CALM, hip: 18.8, hx: 1.6, f: [13, 0], b: [-9, 0], ease: easeInOut },
];

const def: SkillDef = {
  id: 'wind',
  name: 'Vayavya',
  hud: 'Wind',
  about: 'A great wind. Small foes fly, big ones slide. Mind what is behind them.',
  cost: 30,
  allowAir: false,
  usesSword: false,
  handsFree: true,
  cancelFrom: 4,
  start(p, w) {
    begin(p, this);
    w.fx.push(new Seal(p, this, '150,232,208', 7, THROW + 6));
    sfx.play('cloth', 0.7);
  },
  update(p, w, t) {
    const c = now(p, t);
    if (!stand(p, w)) return true;
    if (c === FIRST) strike(p, w, '#c4f5e4', 1.12);
    if (c === FIRST + 4) sfx.play('inhale', 0.8);
    if (c > FIRST + 3 && c < THROW - 1) for (let i = 0; i < 2; i++) { // the air comes to him first
      w.particles.spawn({ type: 'spark', x: p.cx + p.facing * rand(20, 80), y: p.y + p.h - rand(4, 62), vx: -p.facing * rand(180, 330), vy: rand(-20, 20), life: rand(0.14, 0.24), size: rand(0.6, 1.1), color: '#dffaf0', drag: 0.95 });
    }
    if (c === THROW) {
      pay(p, this);
      const x = p.cx + p.facing * 8, y = p.y + p.h;
      let len = RANGE; for (let d = 0; d < RANGE; d += 8) if (w.map.solidAt(x + p.facing * d, y - 22)) { len = d; break; }
      w.actors.push(new Gust(x, y, p.facing));
      rush(w, x, y, p.facing, len);
      sfx.play('gust');
      w.particles.dust(p.cx - p.facing * 6, y, 8, -p.facing);
      w.camera.addTrauma(0.24);
      input.rumble(220, 0.8, 0.5);
      p.vx = -p.facing * 80;
    }
    return moveOn(c, THROW + 7) || c >= END;
  },
  pose(p, t) {
    const c = now(p, t), out = drawing(keys(settle(p)), c, p.skillData.lead === 1);
    const w = seg(c, 5, 12) * (1 - seg(c, HOLD, HOLD + 12));
    if (w <= 0) return out;
    const j = solve(out), o = c < FIRST && c >= FIRST - 4 ? Math.sin((Math.PI * (FIRST - c)) / 4.6) : 0;
    const back = seg(c, FIRST + 4, GATHER), go = seg(c, GATHER, THROW), low = 7 * Math.sin(Math.PI * back), over = -5 * Math.sin(Math.PI * go), shake = c > THROW && c < HOLD ? Math.sin(c * 2.3) * 0.3 : 0;
    const s = before(j, 0.6), ch = j.chest;
    const lead = (sign: Vec, wide: Vec, far: Vec, bend: number): Vec => { const a = mix(mix(sign, wide, back), far, go); return { x: a.x, y: a.y + bend }; };
    return reach(out, j,
      lead({ x: s.x - 0.7 - 2.6 * o, y: s.y + 0.3 + 1.6 * o }, { x: ch.x - 7, y: ch.y + 9 }, { x: ch.x + 14.6, y: ch.y + 2.2 + shake }, low * 0.5),
      lead({ x: s.x + 0.8 + 1.8 * o, y: s.y - 1.8 * o }, { x: ch.x - 12, y: ch.y - 3 }, { x: ch.x + 13.6, y: ch.y - 6 - shake }, low + over), w);
  },
  sign(p, t) {
    const c = now(p, t);
    return c >= FIRST && c < FIRST + 6 ? { id: 'vayu', glow: 0.35 + 0.65 * Math.exp(-(c - FIRST) / 4), hot: 0, rgb: '165,238,214' } : undefined;
  },
};

registerSkill(def);
