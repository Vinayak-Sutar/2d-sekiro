import { Rect, TAU, approach, clamp, easeInOut, easeOutCubic, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Key, drawing } from '../enemies/keyed';
import { Pose, track } from '../player/monkeyRig';
import { moveOn } from '../skills/cast';
import type { SkillDef } from '../skills/skill';
import { CustomFx } from '../render/fx';
import type { Effect } from '../render/fx';
import type { Player } from '../player/player';
import type { Actor, World } from '../world';
import { registerTool } from './pouch';

type C = CanvasRenderingContext2D;
const DT = 1 / 60, SLAM = 13, END = 36, RADIUS = 96, LIFE = 390;

const REST: Partial<Pose> = { lean: 0.14, chest: 0.08, head: -0.06, twist: -0.4, armF: -0.4, elbF: 0.36, armB: 0.3, elbB: 0.5, sword: 2.74, eye: 1 };
const HIGH: Partial<Pose> = { lean: -0.12, chest: -0.18, head: 0.02, twist: 0.2, armF: 0.2, elbF: 0.5, armB: 2.95, elbB: 0.35, sword: 2.5, eye: 1 };
const DOWN: Partial<Pose> = { lean: 0.72, chest: 0.34, head: -0.55, twist: -0.7, armF: -0.9, elbF: 0.45, armB: 0.95, elbB: 0.1, sword: 2.7, eye: 1 };

const keys = (f: number, b: number): Key[] => [
  { t: 0, p: REST, hip: 19, f: [f, 0], b: [b, 0] },
  { t: 8, p: HIGH, hip: 20.4, hx: -1, f: [f, 2.4], b: [b, 0], ease: easeOutCubic },
  { t: 10, p: HIGH, hip: 20.6, hx: -0.8, f: [f + 1, 3], b: [b, 0] },
  { t: SLAM, p: DOWN, hip: 13.9, hx: 2.4, f: [12.5, 0], b: [-10, 1.6], ease: (u) => u * u },
  { t: SLAM + 7, p: { ...DOWN, lean: 0.66, armB: 0.7 }, hip: 13.9, hx: 2.2, f: [12.5, 0], b: [-10, 1.6], ease: easeOutCubic },
  { t: END, p: REST, hip: 18.8, hx: 0.8, f: [10.5, 0], b: [-9.5, 0], ease: easeInOut },
];

/** The ball in his fist, until it is thrown down. */
class Held implements Effect {
  front = true;
  constructor(private p: Player) {}
  private get on() { return this.p.state === 'skill' && this.p.skill === def && this.p.t < SLAM; }
  update() { return this.on; }
  draw(c: C) { if (this.on && this.p.t > 2) { const h = this.p.toWorld(this.p.joints.haB); c.save(); c.translate(h.x, h.y); ball(c); c.restore(); } }
}
function ball(c: C) {
  c.fillStyle = '#16120f'; c.beginPath(); c.arc(0, 0, 3.6, 0, TAU); c.fill();
  c.fillStyle = '#6d6474'; c.beginPath(); c.arc(0, 0, 2.8, 0, TAU); c.fill();
  c.strokeStyle = '#d9c9a0'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-2.6, 0.6); c.lineTo(2.6, -0.6); c.moveTo(-0.4, -2.7); c.lineTo(0.5, 2.7); c.stroke();
}
/** On its way to the ground. */
class Ball implements Actor {
  private t = 0;
  constructor(private x: number, private y: number, private ground: number) {}
  update(w: World): boolean {
    for (let k = 0; k < 4; k++) {
      this.y += (760 * DT) / 4;
      if (w.map.solidAt(this.x, this.y) || this.y >= this.ground) { w.actors.push(new Smoke(w, this.x, Math.min(this.y, this.ground))); return false; }
    }
    return ++this.t < 120;
  }
  draw(c: C) { c.save(); c.translate(this.x, this.y); ball(c); c.restore(); }
}

/** One round of smoke: its place in the bank (-1..1 across, 0..1 up), its size, how fast it stirs, and which side of the fighters it is on. */
interface Puff { a: number; h: number; s: number; w: number; seed: number; near: boolean }
/** A bank of smoke. Nobody can see into it or out of it, and whoever is inside has no idea where anyone is. */
export class Smoke implements Actor {
  private t = 0;
  private over = false;
  private puffs: Puff[];
  readonly veil: { x: number; y: number; r: number };
  constructor(w: World, private x: number, private y: number) {
    this.veil = { x, y: y - 30, r: 0 };
    this.puffs = Array.from({ length: 48 }, (_, i) => { // in three rows, each spread evenly, so that there is never a gap where he stands
      const row = i % 3, a = clamp(((Math.floor(i / 3) + 0.5) / 16) * 2 - 1 + rand(-0.07, 0.07), -1, 1);
      return { a, h: (row + rand(0.1, 0.8)) / 3, s: rand(13, 22) * (1.15 - 0.35 * Math.abs(a)), w: rand(0.6, 1.5), seed: rand(0, 9), near: Math.floor(i / 3) % 2 === row % 2 };
    });
    sfx.play('smoke');
    w.camera.addTrauma(0.3);
    w.screenFlash('#e6e0d2', 0.22);
    input.rumble(160, 0.6, 0.5);
    w.particles.sparks(x, y - 4, 16, '#ffe3a0', -Math.PI / 2, 2.6, 380);
    w.particles.dust(x, y, 14);
    w.fx.push(new CustomFx(0.3, (c, k) => { // the crack of it, low along the ground
      c.globalAlpha = 1 - k; c.fillStyle = '#f6efdc';
      c.beginPath(); c.ellipse(x, y - 3, 14 + 82 * easeOutCubic(k), (9 - 8 * k), 0, 0, TAU); c.fill(); c.globalAlpha = 1;
    }));
    for (const front of [false, true]) w.fx.push({ front, update: () => !this.over && w.actors.includes(this), draw: (c) => this.paint(c, front) });
    for (const e of w.enemies) if (Math.abs(e.cx - x) < RADIUS + 14 && Math.abs(e.feetY - y) < 90) e.loseSight(w, 150);
  }
  /** 0..1: how much of it there is. */
  private get k() { return easeOutCubic(clamp(this.t / 24, 0, 1)) * clamp((LIFE - this.t) / 70, 0, 1); }

  update(w: World): boolean {
    this.t++;
    const thick = this.t < LIFE - 50;
    this.veil.r = thick ? RADIUS : 0;
    if (thick) for (const e of w.enemies) if (Math.abs(e.cx - this.x) < RADIUS * 0.8 && e.feetY > this.y - 90 && e.y < this.y + 8) e.loseSight(w, 150); // still lost for a while after it thins: time to get round him
    this.over = this.t >= LIFE;
    return !this.over;
  }
  /** The wind takes it apart. */
  gust(_w: World, box: Rect, dir: number) { if (box.x + box.w > this.x - RADIUS && box.x < this.x + RADIUS && Math.abs(box.y + box.h - this.y) < 90) { this.t = Math.max(this.t, LIFE - 60); this.x += dir * 4; } }
  draw() { /* painted as two effects, so that the bank is behind the foes as well as behind him */ }

  /** The bank stands behind everyone. In front of them there is only a thin veil: you can always see who is where; it is they who can't. */
  private paint(c: C, front: boolean) {
    const k = this.k, out = easeOutCubic(clamp(this.t / 24, 0, 1)), t = this.t / 60;
    if (k <= 0.01) return;
    c.save();
    const layers = front ? [['#857e8c', 1, 0, 0], ['#a9a2ac', 0.72, -4, -5]] as const : [['#39343f', 1.14, 0, 2], ['#5d5664', 0.98, 0, 0], ['#7c7583', 0.66, -4, -6]] as const;
    for (const [col, size, ox, oy] of layers) {
      c.globalAlpha = k * (front ? 0.11 : 0.5);
      c.fillStyle = col;
      c.beginPath();
      for (const q of this.puffs) {
        if (q.near !== front) continue;
        const x = this.x + q.a * (RADIUS - 4) * out + Math.sin(t * q.w + q.seed) * 6 + ox;
        const y = this.y - 5 - q.h * 62 * Math.sqrt(1 - 0.8 * q.a * q.a) * out - 2.2 * t * q.h + Math.cos(t * q.w * 0.8 + q.seed) * 3.5 + oy;
        const r = q.s * size * (0.35 + 0.65 * out) * (1 + 0.05 * Math.sin(t * 2 + q.seed * 3)) * (0.6 + 0.4 * k);
        c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU);
      }
      c.fill();
    }
    c.restore();
  }
}

/** The smoke bomb: up over his head, down at his feet, and he is gone. Foes caught in it forget whom they were fighting. */
const def: SkillDef = {
  id: 'smokeBomb',
  name: 'Smoke Bomb',
  hud: 'Smoke',
  cost: 0,
  stock: 2,
  allowAir: true,
  usesSword: false,
  cancelFrom: SLAM + 4,
  start(p, w) {
    const j = p.joints, d = p.skillData;
    d.air = p.onGround ? 0 : 1;
    d.lead = j.anF.x >= j.anB.x ? 1 : 0;
    d.front = clamp(Math.max(j.anF.x, j.anB.x), 4, 13);
    d.back = clamp(Math.min(j.anF.x, j.anB.x), -13, -4);
    w.fx.push(new Held(p));
    sfx.play('cloth', 0.7);
  },
  update(p, w, t) {
    if (p.skillData.air && !p.onGround) { p.vy = approach(p.vy, t < SLAM ? -10 : 60, 2400 * DT); p.vx = approach(p.vx, 0, 900 * DT); }
    else { p.vx = approach(p.vx, 0, 2600 * DT); p.applyGravity(); }
    p.physics(w);
    if (t === 9) sfx.play('swish', 0.8);
    if (t === SLAM) {
      p.spend(w, this);
      const h = p.toWorld(p.joints.haB);
      let ground = p.y + p.h;
      if (!p.onGround) for (ground = p.y + p.h; ground < p.y + 600 && !w.map.solidAt(p.cx, ground); ground += 4) { /* straight down */ }
      w.actors.push(new Ball(clamp(h.x, p.cx - 14, p.cx + 14), Math.min(h.y, ground - 2), ground));
    }
    return t >= END || moveOn(t, SLAM + 7);
  },
  pose(p, t) {
    if (!p.skillData.air || p.onGround) return drawing(keys(p.skillData.front, p.skillData.back), t, p.skillData.lead === 1);
    const tuck = { legF: 1.1, kneeF: 1.5, legB: 0.1, kneeB: 1.2 };
    const ps = track(t, [[0, { ...REST, ...tuck }], [9, { ...HIGH, ...tuck }, easeOutCubic], [SLAM, { ...DOWN, ...tuck, lean: 0.4, armB: 0.55 }, easeInOut], [END, { ...REST, ...tuck }, easeInOut]]);
    ps.ground = false;
    return ps;
  },
};

registerTool(2, def);
