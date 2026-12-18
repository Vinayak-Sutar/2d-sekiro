import { Vec, clamp, lerp, vadd, vmul, vsub } from '../core/math';
import type { Pose, Joints } from './skeleton';
import { capsule, circle, ellipse, offsets, smoothClosed, smoothOpen, tube, tuft } from './shapes';
import { Air, ClothStrip, Ribbon, SpringChain } from './cloth';

/**
 * Sen, the ash monkey — silhouette renderer.
 *
 * The body is one clean ink silhouette built from tapered capsules and spline outlines, lit by a thin
 * warm rim on the light side. All colour lives in a few accents: the crimson cape, headband ties and
 * sash (verlet cloth drawn as spline ribbons), a glowing amber eye, and the pale dao.
 *
 * Layers, back to front:
 *   cape, ties, sash ends → far limbs (slightly lifted value) → tail + torso + head + near leg
 *   → mantle + sash band → eye glow → blade → sword arm + grip → guard, tassel
 */

export const SEN_PAL = {
  ink: '#141113',
  far: '#2d2628',
  rim: '#f7ddb0',
  bounce: 'rgba(84,104,140,0.28)',
  cloth: '#a92218',
  clothLining: '#57110c',
  clothHi: '#f08455',
  tie: '#c32c1f',
  eye: '#ffc35e',
  blade: '#ebe5d6',
  bladeBack: '#b9b3a4',
  bladeEdge: '#ffffff',
  gold: '#d8a443',
};

/** Live-tweakable look settings (the Character Lab edits these). */
export const senConfig = {
  wind: 20,                // px/s, blowing from the front by default
  windFollowsFacing: true, // anime wind: cloth always streams behind Sen
  flutter: 1,
  rimWidth: 0.7,
  rim: true,
  bounce: true,
  cape: true,
  showBones: false,
};

// world-space light direction (from the upper left); the ink copy shifts away from it
const LX = 0.5, LY = 0.866;

export interface SenFrame {
  feetX: number; feetY: number;    // simulation position (not interpolated)
  facing: number; sx: number; sy: number;
  pose: Pose; j: Joints;
  vx: number; vy: number;
  onGround: boolean; clinging: boolean;
  time: number; dt: number;
  groundY: number | null;
  edge: number;                    // blade edge side (+1 / -1)
}

/** Draws a group of shapes twice into an offscreen layer to leave a lit crescent on the light side. */
class RimLayer {
  cv = document.createElement('canvas');
  c = this.cv.getContext('2d')!;

  draw(main: CanvasRenderingContext2D, bx: number, by: number, bw: number, bh: number,
    paint: (c: CanvasRenderingContext2D, col: string) => void, ink: string, rim: string, rimW: number, bounce: string | null) {
    if (!senConfig.rim) { paint(main, ink); return; }
    const m = main.getTransform();
    const s = Math.hypot(m.a, m.b);
    const X0 = Math.floor(m.a * bx + m.e), Y0 = Math.floor(m.d * by + m.f);
    const W = Math.ceil(bw * s) + 2, H = Math.ceil(bh * s) + 2;
    if (W <= 2 || H <= 2 || W > 4096 || H > 4096) { paint(main, ink); return; }
    if (this.cv.width < W || this.cv.height < H) {
      this.cv.width = Math.max(this.cv.width, W);
      this.cv.height = Math.max(this.cv.height, H);
    }
    const c = this.c;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, W, H);
    c.setTransform(m.a, m.b, m.c, m.d, m.e - X0, m.f - Y0);
    paint(c, rim);
    c.globalCompositeOperation = 'source-atop';
    c.save();
    c.translate(LX * rimW, LY * rimW);
    paint(c, ink);
    c.restore();
    if (bounce) {
      const g = c.createLinearGradient(0, by, 0, by + bh);
      g.addColorStop(0.5, 'rgba(0,0,0,0)');
      g.addColorStop(1, bounce);
      c.fillStyle = g;
      c.fillRect(bx, by, bw, bh);
    }
    c.globalCompositeOperation = 'source-over';
    main.save();
    main.setTransform(1, 0, 0, 1, 0, 0);
    main.drawImage(this.cv, 0, 0, W, H, X0, Y0, W, H);
    main.restore();
  }
}

const P = (o: Vec, f: Vec, fa: number, u: Vec, ua: number): Vec => ({ x: o.x + f.x * fa + u.x * ua, y: o.y + f.y * fa + u.y * ua });
const norm = (v: Vec): Vec => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };

function fillWith(c: CanvasRenderingContext2D, col: string, build: () => void) {
  c.fillStyle = col;
  c.beginPath();
  build();
  c.fill();
}

// ───────────────────────────────────────────── body shapes (local space, facing right)

function leg(c: CanvasRenderingContext2D, col: string, hip: Vec, kn: Vec, an: Vec, toe: Vec) {
  fillWith(c, col, () => capsule(c, hip, kn, 3.5, 2.6));
  fillWith(c, col, () => capsule(c, kn, an, 2.6, 1.45));
  const fd = norm(vsub(toe, an));
  const heel = vsub(an, vmul(fd, 1.1));
  fillWith(c, col, () => capsule(c, heel, toe, 1.5, 0.85));
  // grasping big toe — a monkey foot
  const toeBase = vadd(an, vmul(fd, 2.2));
  fillWith(c, col, () => capsule(c, toeBase, vadd(toeBase, { x: fd.x * 1.6 + fd.y * 1.2, y: fd.y * 1.6 - fd.x * 1.2 + 0.8 }), 0.9, 0.55));
}

function farLimbs(c: CanvasRenderingContext2D, j: Joints, col: string) {
  leg(c, col, j.hip, j.knB, j.anB, j.toeB);
  fillWith(c, col, () => capsule(c, j.shB, j.elB, 2.6, 2.0));
  fillWith(c, col, () => capsule(c, j.elB, j.haB, 2.0, 1.45));
  const hd = norm(vsub(j.haB, j.elB));
  fillWith(c, col, () => capsule(c, j.haB, vadd(j.haB, vmul(hd, 2.9)), 1.55, 0.95));
}

function torso(c: CanvasRenderingContext2D, j: Joints, col: string) {
  const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
  fillWith(c, col, () => smoothClosed(c, [
    P(hip, fLow, -3.9, uLow, -1.0),   // seat
    P(hip, fLow, 0.2, uLow, -2.4),    // crotch
    P(hip, fLow, 3.2, uLow, -0.2),    // front of pelvis
    P(spine, fLow, 2.9, uLow, 0.4),   // lean waist
    P(chest, fUp, 4.2, uUp, -1.3),    // chest
    P(neck, fUp, 2.1, uUp, 0.2),      // throat
    P(neck, fUp, -2.0, uUp, 1.1),     // nape
    P(chest, fUp, -4.8, uUp, -0.3),   // shoulder hump
    P(spine, fLow, -3.9, uLow, 0.1),  // back
  ], 1));
}

function head(c: CanvasRenderingContext2D, j: Joints, col: string, crest: number) {
  c.save();
  c.translate(j.head.x, j.head.y);
  c.rotate(j.headRot);
  fillWith(c, col, () => circle(c, -0.4, -0.5, 4.9));                // skull
  fillWith(c, col, () => ellipse(c, 2.9, -1.55, 2.6, 1.7, -0.25));   // heavy brow ridge
  fillWith(c, col, () => ellipse(c, 5.1, 1.5, 3.2, 2.15, 0.24));     // forward muzzle
  fillWith(c, col, () => ellipse(c, 2.9, 3.1, 2.6, 1.55, 0.12));     // jaw
  fillWith(c, col, () => ellipse(c, -4.9, -0.7, 2.0, 2.45, 0.2));    // monkey ear, standing off the skull
  // short fur fringe: a few soft locks swept back by the motion (no spikes)
  const T: [number, number, number, number][] = [
    // [base angle, length, width, bend]
    [-1.7, 3.6, 3.4, -0.9],
    [-2.2, 4.2, 3.6, -0.8],
    [-2.75, 3.6, 3.2, -0.55],
    [2.45, 3.2, 2.6, 0.45],   // cheek ruff, down-back
    [1.95, 2.4, 2.2, 0.5],    // chin tuft
  ];
  for (const [a, len, w, bend] of T) {
    const b = { x: Math.cos(a) * 4.6, y: Math.sin(a) * 4.6 - 0.3 };
    fillWith(c, col, () => tuft(c, b, a, len, w, bend + (a < 0 ? crest : -crest * 0.4)));
  }
  c.restore();
}

function swordArm(c: CanvasRenderingContext2D, j: Joints, col: string) {
  fillWith(c, col, () => capsule(c, j.pommel, j.swordBase, 1.0, 1.05)); // grip
  fillWith(c, col, () => circle(c, j.pommel.x, j.pommel.y, 1.25));
  fillWith(c, col, () => capsule(c, j.shF, j.elF, 2.8, 2.1));
  fillWith(c, col, () => capsule(c, j.elF, j.haF, 2.1, 1.6));
  fillWith(c, col, () => circle(c, j.haF.x, j.haF.y, 2.05));
}

function blade(c: CanvasRenderingContext2D, j: Joints, edgeSide: number) {
  const d = norm(vsub(j.swordTip, j.swordBase));
  const n = { x: -d.y * edgeSide, y: d.x * edgeSide };
  const L = Math.hypot(j.swordTip.x - j.swordBase.x, j.swordTip.y - j.swordBase.y);
  const back: Vec[] = [], edge: Vec[] = [];
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const p = vadd(j.swordBase, vmul(d, L * s));
    const bk = Math.sin(Math.PI * s) * 0.55 - s * s * s * 1.15;
    const sp = vadd(p, vmul(n, bk));
    back.push(sp);
    const belly = s < 0.8 ? 1.9 + 1.4 * s : 3.0 * Math.sqrt(Math.max(0, (1 - s) / 0.2));
    edge.push(vadd(sp, vmul(n, belly)));
  }
  c.fillStyle = SEN_PAL.blade;
  c.beginPath();
  smoothOpen(c, back, true);
  smoothOpen(c, edge.slice().reverse(), false);
  c.closePath();
  c.fill();
  // darker back third (the blade's flat catching less light), bright honed edge
  c.fillStyle = SEN_PAL.bladeBack;
  c.beginPath();
  smoothOpen(c, back, true);
  smoothOpen(c, back.map((p, i) => vadd(p, vmul(n, 0.75 * (1 - i / N) + 0.2))).reverse(), false);
  c.closePath();
  c.fill();
  c.strokeStyle = SEN_PAL.bladeEdge;
  c.lineWidth = 0.5;
  c.lineCap = 'round';
  c.beginPath();
  smoothOpen(c, edge.slice(1, N));
  c.stroke();
}

// ───────────────────────────────────────────── the character

export class Sen {
  cape: ClothStrip;
  ties: Ribbon[];
  sash: Ribbon[];
  tassel: Ribbon;
  topknot: Ribbon;
  tail: SpringChain;
  private far = new RimLayer();
  private body = new RimLayer();
  private front = new RimLayer();
  private crest = 0;
  private crestV = 0;
  private prevHeadX = 0;
  private prevHeadY = 0;
  private blinkT = 0;
  private nextBlink = 2;

  constructor(feetX: number, feetY: number) {
    // widths = how far the cape billows off the back: narrow at the shoulder, full at the hem
    this.cape = new ClothStrip(11, 2.8, [2.4, 3.0, 3.6, 4.2, 4.8, 5.3, 5.8, 6.2, 6.4, 6.5, 6.4], feetX, feetY - 28, 520, 1.8, 60);
    this.ties = [
      new Ribbon(7, 2.5, feetX, feetY - 36, 560, 2.2, 55, 0),
      new Ribbon(6, 2.3, feetX, feetY - 36, 560, 2.2, 55, 1.7),
    ];
    this.sash = [
      new Ribbon(5, 2.2, feetX, feetY - 16, 340, 1.8, 70, 0.6),
      new Ribbon(4, 2.1, feetX, feetY - 16, 340, 1.8, 70, 2.4),
    ];
    this.tassel = new Ribbon(3, 1.5, feetX, feetY - 20, 420, 1.4, 50, 1.1);
    this.topknot = new Ribbon(5, 2.3, feetX, feetY - 40, 160, 1.7, 22, 0.4);
    this.tail = new SpringChain(12, 2.75, feetX, feetY - 14);
  }

  reset(feetX: number, feetY: number) {
    this.cape.reset(feetX, feetY - 28);
    for (const t of this.ties) t.reset(feetX, feetY - 36);
    for (const s of this.sash) s.reset(feetX, feetY - 16);
    this.tassel.reset(feetX, feetY - 20);
    this.topknot.reset(feetX, feetY - 40);
    this.tail.reset(feetX, feetY - 14);
  }

  /** Keep the cape behind the back plane so it drapes over the shoulders and seat instead of tucking under. */
  private drapeOverBack(f: SenFrame) {
    if (f.pose.rot !== 0) return;
    const j = f.j;
    const back = (ly: number) => {
      // local x of the back surface at local height ly (between the shoulder hump and the seat)
      const hump = vadd(j.chest, vmul(j.fUp, -4.6)), seat = vadd(j.hip, vmul(j.fLow, -4.0));
      const k = clamp((ly - hump.y) / ((seat.y - hump.y) || 1), 0, 1);
      return ly < hump.y ? hump.x : ly > seat.y + 6 ? Infinity : lerp(hump.x, seat.x, k);
    };
    for (const edge of [this.cape.top, this.cape.bot]) {
      for (let i = 2; i < edge.length; i++) {
        const p = edge[i];
        const lx = (p.x - f.feetX) * f.facing / f.sx, ly = (p.y - f.feetY) / f.sy;
        const lim = back(ly) - 0.6;
        if (lx > lim) {
          // soft push: half the penetration per frame, no velocity kick
          const nx = p.x + (f.feetX + lim * f.facing * f.sx - p.x) * 0.5;
          p.px += nx - p.x;
          p.x = nx;
        }
      }
    }
  }

  private toWorld(f: SenFrame, v: Vec): Vec {
    return { x: f.feetX + v.x * f.facing * f.sx, y: f.feetY + v.y * f.sy };
  }

  update(f: SenFrame) {
    const { j, pose, time, dt } = f;
    const air: Air = {
      windX: -senConfig.wind * (senConfig.windFollowsFacing ? f.facing : 1) * (0.75 + 0.25 * Math.sin(time * 0.7)),
      windY: -6,
      time,
      flutter: senConfig.flutter,
      groundY: f.groundY,
    };
    this.cape.update(this.toWorld(f, j.capeTop), this.toWorld(f, j.capeLow), air, dt);
    this.drapeOverBack(f);
    const tb = this.toWorld(f, j.tieBase);

    this.ties[0].update(tb, air, dt);
    this.ties[1].update({ x: tb.x, y: tb.y + 0.8 }, air, dt);
    const sb = this.toWorld(f, j.sashBase);
    this.sash[0].update(sb, air, dt);
    this.sash[1].update({ x: sb.x, y: sb.y + 0.6 }, air, dt);
    this.tassel.update(this.toWorld(f, j.pommel), air, dt);
    this.topknot.update(this.toWorld(f, j.knot), air, dt);

    // tail: rest shape from pose + context, mirrored for facing
    const n = this.tail.n - 1;
    const speedK = clamp(Math.abs(f.vx) / 230, 0, 1) * (f.onGround ? 1 : 0.5);
    const rest: number[] = [];
    const DEG = Math.PI / 180;
    for (let i = 0; i < n; i++) {
      const along = i / (n - 1);
      let a: number;
      if (f.clinging) a = -100 - i * 11 + Math.sin(time * 2 + i * 0.6) * 4;
      else {
        const relaxed = 150 + i * (4 + pose.tailUp * 9);
        const stream = 172 + i * 1.6;
        a = lerp(relaxed, stream, speedK) + Math.sin(time * 2.3 - i * 0.55) * (3 + 4 * along) * (1 - speedK * 0.5);
      }
      a *= DEG;
      rest.push(f.facing > 0 ? a : Math.PI - a);
    }
    this.tail.update(this.toWorld(f, j.tailBase), rest, 0.3, 0.09, 260, 0.9, dt);

    // crest lag: a damped spring driven by the head's world velocity
    const hw = this.toWorld(f, j.head);
    const hvx = (hw.x - this.prevHeadX) / dt, hvy = (hw.y - this.prevHeadY) / dt;
    this.prevHeadX = hw.x; this.prevHeadY = hw.y;
    const target = clamp(-(hvx * f.facing) * 0.0016 + hvy * 0.0009, -0.55, 0.45);
    this.crestV += (target - this.crest) * 0.22;
    this.crestV *= 0.78;
    this.crest += this.crestV;

    // blinking
    this.blinkT += dt;
    if (this.blinkT > this.nextBlink + 0.13) { this.blinkT = 0; this.nextBlink = 2.2 + Math.random() * 3.5; }
  }

  /** Draw at the interpolated position (ix, iy = render offset from the sim position). */
  draw(ctx: CanvasRenderingContext2D, f: SenFrame, ix: number, iy: number, flash: string | null = null) {
    const { j, pose } = f;
    const fx = f.feetX + ix, fy = f.feetY + iy;
    const off = (p: { x: number; y: number }) => ({ x: p.x + ix, y: p.y + iy });
    const local = (c: CanvasRenderingContext2D, fn: () => void) => {
      c.save();
      c.translate(fx, fy);
      c.scale(f.facing * f.sx, f.sy);
      fn();
      c.restore();
    };
    const bx = fx - 70, by = fy - 72, bw = 140, bh = 86;
    const rimW = senConfig.rimWidth;

    // ── cloth behind the body
    if (senConfig.cape) this.drawCape(ctx, ix, iy, f.facing, f.time);
    for (const t of this.ties) this.drawRibbon(ctx, t.pts.map(off), 0.95, SEN_PAL.tie, f.time, t.phase);
    for (const s of this.sash) this.drawRibbon(ctx, s.pts.map(off), 1.05, SEN_PAL.cloth, f.time, s.phase);

    // ── far limbs, body, sword arm (rim-lit silhouettes)
    const farCol = flash ?? SEN_PAL.far, inkCol = flash ?? SEN_PAL.ink;
    const bounce = senConfig.bounce && !flash ? SEN_PAL.bounce : null;
    this.far.draw(ctx, bx, by, bw, bh, (c, col) => local(c, () => farLimbs(c, j, col)), farCol, SEN_PAL.rim, rimW * 0.8, null);
    const tailPts = this.tail.pts.map(off);
    this.body.draw(ctx, bx, by, bw, bh, (c, col) => {
      fillWith(c, col, () => tube(c, tailPts, (i) => lerp(2.2, 0.7, i / (tailPts.length - 1))));

      local(c, () => {
        torso(c, j, col);
        head(c, j, col, this.crest);
        leg(c, col, j.hip, j.knF, j.anF, j.toeF);
      });
    }, inkCol, SEN_PAL.rim, rimW, bounce);

    if (!flash) {
      local(ctx, () => {
        this.drawMantle(ctx, j);
        this.drawEye(ctx, j, pose);
        blade(ctx, j, f.edge);
      });
    } else {
      local(ctx, () => blade(ctx, j, f.edge));
    }

    this.front.draw(ctx, bx, by, bw, bh, (c, col) => local(c, () => swordArm(c, j, col)), inkCol, SEN_PAL.rim, rimW, null);

    if (!flash) {
      local(ctx, () => {
        const d = norm(vsub(j.swordTip, j.swordBase));
        ctx.fillStyle = SEN_PAL.gold;
        ctx.beginPath();
        ellipse(ctx, j.swordBase.x, j.swordBase.y, 0.85, 2.5, Math.atan2(d.y, d.x));
        ctx.fill();
      });
    }

    if (senConfig.showBones) local(ctx, () => this.drawBones(ctx, j));
  }

  private drawCape(ctx: CanvasRenderingContext2D, ix: number, iy: number, facing: number, time: number) {
    const T = this.cape.top.map((p) => ({ x: p.x + ix, y: p.y + iy }));
    const B = this.cape.bot.map((p) => ({ x: p.x + ix, y: p.y + iy }));
    const n = T.length;
    // tattered hem: three teeth across the free end
    const e0 = T[n - 1], e1 = B[n - 1];
    const dir = norm({ x: (T[n - 1].x - T[n - 2].x + B[n - 1].x - B[n - 2].x) / 2, y: (T[n - 1].y - T[n - 2].y + B[n - 1].y - B[n - 2].y) / 2 });
    const hem: Vec[] = [];
    for (let k = 0; k < 3; k++) {
      const a = (k + 0.5) / 3, b = (k + 1) / 3;
      const len = 3.2 + Math.sin(time * 9 + k * 2.1) * 0.8 - k * 0.4;
      hem.push(vadd({ x: lerp(e0.x, e1.x, a), y: lerp(e0.y, e1.y, a) }, vmul(dir, len)));
      if (k < 2) hem.push(vadd({ x: lerp(e0.x, e1.x, b), y: lerp(e0.y, e1.y, b) }, vmul(dir, -0.6)));
    }
    const outline = () => {
      smoothOpen(ctx, T, true);
      for (const h of hem) ctx.lineTo(h.x, h.y);
      smoothOpen(ctx, B.slice().reverse(), false);
      ctx.closePath();
    };
    // lining first (thickness), then the outer face
    ctx.fillStyle = SEN_PAL.clothLining;
    ctx.save();
    ctx.translate(0.35, 0.55);
    ctx.beginPath(); outline(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = SEN_PAL.cloth;
    ctx.beginPath(); outline(); ctx.fill();
    // twisted segments show the lining
    const rest = facing;
    ctx.fillStyle = SEN_PAL.clothLining;
    for (let i = 1; i < n - 1; i++) {
      const ax = T[i + 1].x - T[i].x, ay = T[i + 1].y - T[i].y;
      const bxv = B[i].x - T[i].x, byv = B[i].y - T[i].y;
      const cr = ax * byv - ay * bxv;
      if (Math.sign(cr) !== Math.sign(rest) && Math.abs(cr) > 1.5) {
        ctx.beginPath();
        ctx.moveTo(T[i].x, T[i].y); ctx.lineTo(T[i + 1].x, T[i + 1].y);
        ctx.lineTo(B[i + 1].x, B[i + 1].y); ctx.lineTo(B[i].x, B[i].y);
        ctx.closePath();
        ctx.fill();
      }
    }
    // fold shading along the inner edge, light catching the outer edge
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(70,14,10,0.55)';
    ctx.lineWidth = 1.3;
    ctx.beginPath(); smoothOpen(ctx, B.slice(1)); ctx.stroke();
    ctx.strokeStyle = SEN_PAL.clothHi;
    ctx.globalAlpha *= 0.8;
    ctx.lineWidth = 0.55;
    ctx.beginPath(); smoothOpen(ctx, T.slice(0, n - 1)); ctx.stroke();
    ctx.globalAlpha /= 0.8;
  }

  private drawRibbon(ctx: CanvasRenderingContext2D, pts: Vec[], w: number, col: string, time: number, phase: number) {
    const n = pts.length;
    const half = (i: number) => {
      const along = i / (n - 1);
      const twist = 0.5 + 0.5 * Math.abs(Math.cos(time * 7 + i * 0.9 + phase));
      return w * (1 - along * 0.55) * twist;
    };
    ctx.fillStyle = col;
    ctx.beginPath();
    tube(ctx, pts, half, false);
    ctx.fill();
  }

  private drawMantle(ctx: CanvasRenderingContext2D, j: Joints) {
    const { neck, chest, fUp, uUp, hip, fLow, uLow } = j;
    // neck cowl: a wrap of the cape's cloth around the throat; the long cape hangs from its back
    const pts = [
      P(neck, fUp, 2.0, uUp, 0.5),
      P(chest, fUp, 1.6, uUp, 0.5),
      P(chest, fUp, -1.0, uUp, -0.3),
      P(chest, fUp, -4.0, uUp, 0.2),
      P(neck, fUp, -2.6, uUp, 0.9),
      P(neck, fUp, -0.2, uUp, 1.6),
    ];
    ctx.fillStyle = SEN_PAL.cloth;
    ctx.beginPath(); smoothClosed(ctx, pts, 0.9); ctx.fill();
    ctx.strokeStyle = SEN_PAL.clothLining;
    ctx.lineWidth = 0.7;
    ctx.lineCap = 'round';
    ctx.beginPath(); smoothOpen(ctx, [pts[1], pts[2], pts[3]]); ctx.stroke();
    ctx.strokeStyle = SEN_PAL.clothHi;
    ctx.lineWidth = 0.45;
    ctx.beginPath(); smoothOpen(ctx, [pts[4], pts[5], pts[0]]); ctx.stroke();
    // sash band at the waist
    const band = [P(hip, fLow, -4.1, uLow, 0.9), P(hip, fLow, 3.3, uLow, 1.2), P(hip, fLow, 3.4, uLow, 2.5), P(hip, fLow, -4.4, uLow, 2.4)];
    ctx.fillStyle = SEN_PAL.tie;
    ctx.beginPath(); smoothClosed(ctx, band, 0.5); ctx.fill();
    ctx.strokeStyle = SEN_PAL.clothHi;
    ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.moveTo(band[3].x, band[3].y); ctx.lineTo(band[2].x, band[2].y); ctx.stroke();
    // headband across the brow
    ctx.save();
    ctx.translate(j.head.x, j.head.y);
    ctx.rotate(j.headRot);
    ctx.strokeStyle = SEN_PAL.tie;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-5.4, -1.9);
    ctx.quadraticCurveTo(-1.5, -4.7, 3.4, -3.15);
    ctx.stroke();
    ctx.restore();
  }

  private drawEye(ctx: CanvasRenderingContext2D, j: Joints, pose: Pose) {
    const blinking = this.blinkT > this.nextBlink;
    let open = pose.eye === 2 ? 0.06 : pose.eye === 1 ? 0.62 : pose.eye === 3 ? 0.3 : 1;
    if (blinking) open = Math.min(open, 0.08);
    ctx.save();
    ctx.translate(j.head.x, j.head.y);
    ctx.rotate(j.headRot);
    // glow
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(3.3, -0.9, 0.2, 3.3, -0.9, 3.4);
    g.addColorStop(0, `rgba(255,175,70,${0.42 * (0.4 + 0.6 * open)})`);
    g.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-0.5, -4.6, 7.6, 7.4);
    ctx.globalCompositeOperation = 'source-over';
    // almond eye, slanted, under the heavy brow
    ctx.fillStyle = SEN_PAL.eye;
    ctx.beginPath();
    ctx.moveTo(1.3, -0.35);
    ctx.quadraticCurveTo(2.9, -0.5 - 2.6 * open, 5.0, -1.45);
    ctx.quadraticCurveTo(3.4, -0.2 + 1.2 * open, 1.3, -0.35);
    ctx.fill();
    if (open > 0.3) {
      ctx.fillStyle = '#2a1206';
      ctx.beginPath();
      ellipse(ctx, 3.75, -1.0, 0.5, 0.85 * open, 0);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBones(ctx: CanvasRenderingContext2D, j: Joints) {
    ctx.strokeStyle = 'rgba(80,220,255,0.9)';
    ctx.lineWidth = 0.35;
    const seg = (a: Vec, b: Vec) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
    seg(j.hip, j.spine); seg(j.spine, j.chest); seg(j.chest, j.neck); seg(j.neck, j.head);
    seg(j.shF, j.elF); seg(j.elF, j.haF); seg(j.shB, j.elB); seg(j.elB, j.haB);
    seg(j.hip, j.knF); seg(j.knF, j.anF); seg(j.anF, j.toeF); seg(j.hip, j.knB); seg(j.knB, j.anB); seg(j.anB, j.toeB);
    ctx.fillStyle = 'rgba(255,240,120,0.95)';
    for (const p of [j.hip, j.spine, j.chest, j.neck, j.head, j.shF, j.elF, j.haF, j.shB, j.elB, j.haB, j.knF, j.anF, j.knB, j.anB]) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 0.6, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/** Flat single-colour silhouette (afterimages, hit flashes). */
export function drawSenSolid(ctx: CanvasRenderingContext2D, j: Joints, x: number, y: number, facing: number, color: string, edge = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  farLimbs(ctx, j, color);
  torso(ctx, j, color);
  head(ctx, j, color, 0);
  leg(ctx, color, j.hip, j.knF, j.anF, j.toeF);
  swordArm(ctx, j, color);
  ctx.globalAlpha *= 0.7;
  blade(ctx, j, edge);
  ctx.restore();
}

export { offsets };
