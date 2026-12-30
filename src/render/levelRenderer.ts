import { TileMap, TILE, T_SOLID, T_ONEWAY, T_SPIKE, T_GATE } from '../physics/tilemap';
import { hash2, hash3 } from '../core/rng';
import { Vec } from '../core/math';
import { drawFlames, glow } from './fire';

const CHUNK = 16;

interface Chunk {
  x: number; y: number;
  fill: Path2D;       // dark stone mass
  face: Path2D;       // slightly lighter rock face strokes
  rim: Path2D;        // pale top rim
  sideRim: Path2D;
  grass: Path2D;
  lilies: Vec[];
  spikes: Path2D;
  spikeTips: Path2D;
  beams: Path2D;
  beamGrain: Path2D;
  /** jungle: leaves on the branches, lit and in shade */
  leaves: Path2D;
  leavesLit: Path2D;
}

export interface LampDecor { x: number; y: number; chain: number }
/** a creeper hanging from stone or a branch */
interface VineDecor { x: number; y: number; l: number; phase: number; leaves: number }
/** a castle's chain, from a beam's end up to whatever it hangs from */
interface ChainDecor { x: number; y0: number; y1: number }
export type Skin = 'temple' | 'jungle' | 'castle' | 'field' | 'coast';

const SKINS = {
  temple: { fill: '#1a1613', face: 'rgba(78,68,58,0.8)', rim: '#8a7a63', rimW: 1.6, side: 'rgba(90,80,66,0.7)', grass: '#2f4335', beam: '#3b2c22', grain: '#7b6249' },
  jungle: { fill: '#17201a', face: 'rgba(66,92,60,0.85)', rim: '#86a84f', rimW: 2, side: 'rgba(84,116,70,0.7)', grass: '#355f2f', beam: '#2a2016', grain: '#6b5434' },
  castle: { fill: '#1c1519', face: 'rgba(112,84,72,0.42)', rim: '#d2a062', rimW: 1.8, side: 'rgba(160,120,82,0.6)', grass: '#6b4c3a', beam: '#3a2419', grain: '#8a5f3a' },
  field: { fill: '#2a1716', face: 'rgba(150,84,52,0.34)', rim: '#d98a4a', rimW: 2, side: 'rgba(190,110,66,0.6)', grass: '#5e3a22', beam: '#4a2f1e', grain: '#a8744a' },
  coast: { fill: '#4a211b', face: 'rgba(206,110,70,0.42)', rim: '#f0d291', rimW: 2.4, side: 'rgba(222,134,86,0.7)', grass: '#5f8f3e', beam: '#5a3a24', grain: '#d3a062' },
};

/** a leaf as a path: from (x, y), `len` long, `w` wide, pointing at angle a */
function leafPath(p: Path2D, x: number, y: number, len: number, w: number, a: number) {
  const ux = Math.cos(a), uy = Math.sin(a), mx = x + ux * len * 0.42, my = y + uy * len * 0.42;
  p.moveTo(x, y);
  p.quadraticCurveTo(mx - uy * w, my + ux * w, x + ux * len, y + uy * len);
  p.quadraticCurveTo(mx + uy * w, my - ux * w, x, y);
}

/** Builds vector paths for the tile map once, then draws visible chunks each frame. */
export class LevelRenderer {
  chunks: Chunk[] = [];
  lamps: LampDecor[] = [];
  private vines: VineDecor[] = [];
  private chains: ChainDecor[] = [];
  private cups: Vec[] = [];
  private gates: Vec[] = [];
  private time = 0;

  constructor(private map: TileMap, private skin: Skin = 'temple', private hide?: (tx: number, ty: number) => boolean) {
    for (let cy = 0; cy < Math.ceil(map.h / CHUNK); cy++) {
      for (let cx = 0; cx < Math.ceil(map.w / CHUNK); cx++) this.chunks.push(this.build(cx, cy));
    }
  }

  private isSolidT(tx: number, ty: number) {
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return true;
    return this.map.get(tx, ty) === T_SOLID && !this.hide?.(tx, ty);
  }

  private build(cx: number, cy: number): Chunk {
    const m = this.map;
    const c: Chunk = {
      x: cx * CHUNK * TILE, y: cy * CHUNK * TILE,
      fill: new Path2D(), face: new Path2D(), rim: new Path2D(), sideRim: new Path2D(), grass: new Path2D(),
      lilies: [], spikes: new Path2D(), spikeTips: new Path2D(), beams: new Path2D(), beamGrain: new Path2D(), leaves: new Path2D(), leavesLit: new Path2D(),
    };
    for (let ty = cy * CHUNK; ty < Math.min(m.h, (cy + 1) * CHUNK); ty++) {
      for (let tx = cx * CHUNK; tx < Math.min(m.w, (cx + 1) * CHUNK); tx++) {
        const t = m.get(tx, ty);
        const x = tx * TILE, y = ty * TILE;
        if (this.hide?.(tx, ty)) continue;
        if (t === T_SOLID) this.buildSolid(c, tx, ty, x, y);
        else if (t === T_ONEWAY) this.buildBeam(c, tx, ty, x, y);
        else if (t === T_SPIKE) this.buildSpike(c, tx, ty, x, y);
        else if (t === T_GATE) this.gates.push({ x, y });
      }
    }
    return c;
  }

  /** Castle: dressed blocks laid in courses, a lip along the top, a row of small brackets under a ceiling. */
  private buildMasonry(c: Chunk, tx: number, ty: number, x: number, y: number) {
    c.fill.rect(x - 0.5, y - 0.5, TILE + 1, TILE + 1);
    const up = !this.isSolidT(tx, ty - 1), down = !this.isSolidT(tx, ty + 1), left = !this.isSolidT(tx - 1, ty), right = !this.isSolidT(tx + 1, ty);
    let near = up || down || left || right;
    for (let j = -2; j <= 2 && !near; j++) for (let i = -2; i <= 2 && !near; i++) near = !this.isSolidT(tx + i, ty + j);
    if (near) for (const [k, off] of [[0, 0], [1, 16]]) {
      const cy = y + k * 16;
      if (!(k === 0 && up)) { c.face.moveTo(x, cy); c.face.lineTo(x + TILE, cy); }
      if ((tx + k) % 2 === 0) { c.face.moveTo(x + off, cy); c.face.lineTo(x + off, cy + 16); }
      if (hash3(tx, ty, k) < 0.16) { const sx = x + 6 + hash3(tx, ty, k + 4) * 16; c.face.moveTo(sx, cy + 2); c.face.lineTo(sx + 4, cy + 7); c.face.lineTo(sx + 1, cy + 12); } // a crack
    }
    if (up) {
      const a = left ? 2.5 : 0, b = right ? 2.5 : 0; // the lip stands out past a free end
      c.fill.rect(x - a, y - 0.5, TILE + a + b, 5.5);
      c.rim.moveTo(x - a, y + 0.6); c.rim.lineTo(x + TILE + b, y + 0.6);
      c.face.moveTo(x - a, y + 5); c.face.lineTo(x + TILE + b, y + 5);
    }
    if (down) for (let i = 0; i < 4; i++) c.grass.rect(x + 1.5 + i * 8, y + TILE - 0.5, 5, 3.6);
    if (left) { c.sideRim.moveTo(x, y + (up ? 6 : 0)); c.sideRim.lineTo(x, y + TILE); }
    if (right) { c.sideRim.moveTo(x + TILE, y + (up ? 6 : 0)); c.sideRim.lineTo(x + TILE, y + TILE); }
  }

  /** Castle: a one-way tile is a length of heavy timber, iron at its ends, let into the wall or hung on chains, a brass lamp under it. */
  private buildTimber(c: Chunk, tx: number, ty: number, x: number, y: number) {
    const m = this.map, l = m.get(tx - 1, ty) !== T_ONEWAY, r = m.get(tx + 1, ty) !== T_ONEWAY;
    c.beams.rect(x - 0.5, y - 0.4, TILE + 1, 8.4);
    c.beamGrain.moveTo(x, y + 0.6); c.beamGrain.lineTo(x + TILE, y + 0.6);
    c.beamGrain.moveTo(x + 3 + hash2(tx, 5) * 8, y + 4.6); c.beamGrain.lineTo(x + TILE - 4 - hash2(tx, 6) * 8, y + 4.2 + hash2(tx, 7));
    for (const [end, s] of [[l, -1], [r, 1]] as [boolean, number][]) {
      if (!end) continue;
      const ex = s < 0 ? x : x + TILE;
      if (this.isSolidT(tx + s, ty)) { // a strut down to the wall it is let into
        c.beams.moveTo(ex, y + 24); c.beams.lineTo(ex, y + 17); c.beams.lineTo(ex - s * 17, y + 7); c.beams.lineTo(ex - s * 24, y + 7); c.beams.closePath();
        continue;
      }
      c.spikes.rect(ex - s * 7 - 2, y - 1, 4, 10); c.spikes.rect(ex - 1.6, y - 1, 3.2, 10);
      let k = ty - 1; while (k > 0 && m.get(tx, k) !== T_SOLID && m.get(tx, k) !== T_ONEWAY) k--;
      this.chains.push({ x: ex - s * 7, y0: k * TILE + (m.get(tx, k) === T_SOLID ? TILE : 8), y1: y });
    }
    if (l) { // one lamp under a short beam, one every four tiles under a long one
      let n = 1; while (m.get(tx + n, ty) === T_ONEWAY) n++;
      for (let i = 0, k = Math.max(1, Math.round(n / 4)); i < k; i++) this.cups.push({ x: x + ((i + 0.5) / k) * n * TILE, y: y + 8 });
    }
  }

  private drawChains(ctx: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number) {
    for (const c of this.chains) {
      if (c.x < X - 6 || c.x > X + W + 6 || c.y0 > Y + H || c.y1 < Y) continue;
      const a = Math.max(c.y0, c.y0 + Math.floor((Y - c.y0) / 9) * 9), b = Math.min(c.y1, Y + H + 9);
      ctx.beginPath();
      for (let y = a, i = Math.round((a - c.y0) / 9); y < b; y += 9, i++) { if (i % 2) { ctx.moveTo(c.x, y); ctx.lineTo(c.x, Math.min(y + 9, c.y1)); } else { ctx.moveTo(c.x + 2, y + 4.5); ctx.ellipse(c.x, y + 4.5, 2, 5, 0, 0, Math.PI * 2); } }
      ctx.strokeStyle = '#120d10'; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = '#8b7355'; ctx.lineWidth = 1.2; ctx.stroke();
    }
  }
  private drawCups(ctx: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number) {
    for (const p of this.cups) {
      if (p.x < X - 60 || p.x > X + W + 60 || p.y < Y - 80 || p.y > Y + H + 60) continue;
      const sw = Math.sin(this.time * 1.1 + p.x) * 1.4, x = p.x + sw, y = p.y + 15;
      ctx.strokeStyle = '#120d10'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(x - 7, y); ctx.moveTo(p.x, p.y); ctx.lineTo(x + 7, y); ctx.stroke();
      glow(ctx, x, y - 2, 46 + Math.sin(this.time * 8 + p.x) * 3, '255,176,92', 0.45);
      drawFlames(ctx, x, y, 5, 8, this.time, p.x, 1);
      ctx.beginPath(); ctx.moveTo(x - 8.5, y - 0.5); ctx.lineTo(x + 8.5, y - 0.5); ctx.quadraticCurveTo(x + 6, y + 6.5, x, y + 7); ctx.quadraticCurveTo(x - 6, y + 6.5, x - 8.5, y - 0.5); ctx.closePath();
      ctx.fillStyle = '#c08a35'; ctx.fill(); ctx.strokeStyle = '#1c110a'; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.fillStyle = '#ffdf95'; ctx.fillRect(x - 6.5, y + 0.6, 9, 1.1);
    }
  }

  private buildSolid(c: Chunk, tx: number, ty: number, x: number, y: number) {
    if (this.skin === 'castle') { this.buildMasonry(c, tx, ty, x, y); return; }
    c.fill.rect(x - 0.5, y - 0.5, TILE + 1, TILE + 1);
    const up = !this.isSolidT(tx, ty - 1) && this.map.get(tx, ty - 1) !== T_SPIKE;
    const down = !this.isSolidT(tx, ty + 1);
    const left = !this.isSolidT(tx - 1, ty);
    const right = !this.isSolidT(tx + 1, ty);
    const seg = 8;

    if (up) {
      // jagged brushy top edge
      c.fill.moveTo(x, y + 4);
      const pts: Vec[] = [];
      for (let i = 0; i <= TILE / seg; i++) {
        const px = x + i * seg;
        const py = y - hash2(px, 11) * 3.2 + 0.6;
        pts.push({ x: px, y: py });
        c.fill.lineTo(px, py);
      }
      c.fill.lineTo(x + TILE, y + 4);
      c.fill.closePath();
      c.rim.moveTo(pts[0].x, pts[0].y + 1);
      for (const p of pts) c.rim.lineTo(p.x, p.y + 1);
      // grass tufts
      const tufts = 2 + Math.floor(hash2(tx, ty) * 4);
      for (let k = 0; k < tufts; k++) {
        const gx = x + hash3(tx, ty, k) * TILE;
        const gh = 3 + hash3(tx, ty, k + 9) * 7;
        const lean = (hash3(tx, ty, k + 20) - 0.5) * 5;
        c.grass.moveTo(gx - 1.6, y + 1);
        c.grass.quadraticCurveTo(gx + lean * 0.4, y - gh * 0.5, gx + lean, y - gh);
        c.grass.quadraticCurveTo(gx + lean * 0.3 + 0.6, y - gh * 0.4, gx + 1.6, y + 1);
        c.grass.closePath();
      }
      if (this.skin === 'jungle' && hash2(tx * 5, ty * 3) < 0.45) this.fernTuft(c, tx, ty, x, y);
      if (this.skin !== 'field' && this.skin !== 'coast' && hash2(tx * 3, ty * 7) < 0.12) c.lilies.push({ x: x + hash2(tx, 77) * TILE, y: y - 6 - hash2(tx, 78) * 4 });
      // decorative hanging lamps are placed under ceilings instead (see below)
    }
    if (down) {
      c.fill.moveTo(x + TILE, y + TILE - 4); // (wound the same way as the block itself, or the two cut each other out)
      for (let i = TILE / seg; i >= 0; i--) {
        const px = x + i * seg;
        c.fill.lineTo(px, y + TILE + hash2(px, 13) * 3);
      }
      c.fill.lineTo(x, y + TILE - 4);
      c.fill.closePath();
      // roots / drips
      if (hash2(tx, ty * 5) < 0.35) {
        const rx = x + hash2(tx, 41) * TILE, rl = 6 + hash2(tx, 42) * 18;
        c.fill.moveTo(rx - 2, y + TILE);
        c.fill.quadraticCurveTo(rx + 2, y + TILE + rl * 0.6, rx + (hash2(tx, 43) - 0.5) * 6, y + TILE + rl);
        c.fill.quadraticCurveTo(rx + 1, y + TILE + rl * 0.5, rx + 2, y + TILE);
        c.fill.closePath();
      }
      // hanging lamp decoration
      let space = 0;
      for (let k = 1; k <= 5; k++) { if (this.map.get(tx, ty + k) === 0) space++; else break; }
      if (this.skin === 'jungle') {
        if (space >= 2 && hash2(tx * 13, ty * 17) < 0.4) this.vines.push({ x: x + hash2(tx, 91) * TILE, y: y + TILE, l: 20 + hash2(tx, ty * 3) * Math.min(space * 22, 110), phase: hash2(tx, ty) * 6, leaves: 4 + Math.floor(hash2(ty, tx) * 7) });
      } else if (this.skin !== 'coast' && space >= 4 && hash2(tx * 13, ty * 17) < 0.07) {
        this.lamps.push({ x: x + TILE / 2, y: y + TILE, chain: 16 + Math.floor(hash2(tx, ty) * 3) * 10 });
      }
    }
    if (left) {
      c.fill.moveTo(x + 4, y + TILE);
      for (let i = TILE / seg; i >= 0; i--) {
        const py = y + i * seg;
        c.fill.lineTo(x - hash2(py, 17 + tx) * 2.6, py);
      }
      c.fill.lineTo(x + 4, y);
      c.fill.closePath();
      c.sideRim.moveTo(x - 0.5, y + 2);
      c.sideRim.lineTo(x - 0.5 - hash2(tx, ty) * 1.5, y + TILE - 2);
    }
    if (right) {
      c.fill.moveTo(x + TILE - 4, y);
      for (let i = 0; i <= TILE / seg; i++) {
        const py = y + i * seg;
        c.fill.lineTo(x + TILE + hash2(py, 19 + tx) * 2.6, py);
      }
      c.fill.lineTo(x + TILE - 4, y + TILE);
      c.fill.closePath();
    }
    // rock face strokes near exposed edges (gives stone some brushed texture)
    if ((up || left || right || down) && hash2(tx * 7, ty * 3) < 0.7) {
      const n = 2;
      for (let k = 0; k < n; k++) {
        const sx = x + 4 + hash3(tx, ty, k + 50) * (TILE - 12);
        const sy = y + 8 + hash3(tx, ty, k + 60) * (TILE - 14);
        const l = 6 + hash3(tx, ty, k + 70) * 10;
        c.face.moveTo(sx, sy);
        c.face.quadraticCurveTo(sx + l * 0.5, sy - 1.5, sx + l, sy + (hash3(tx, ty, k) - 0.5) * 3);
      }
    }
  }

  private buildBeam(c: Chunk, tx: number, ty: number, x: number, y: number) {
    if (this.skin === 'jungle') { this.buildBranch(c, tx, ty, x, y); return; }
    if (this.skin === 'castle') { this.buildTimber(c, tx, ty, x, y); return; }
    c.beams.rect(x - 1, y + 1, TILE + 2, 6);
    c.beamGrain.moveTo(x + 2, y + 4);
    c.beamGrain.lineTo(x + TILE - 3, y + 4 + (hash2(tx, 3) - 0.5));
    const l = this.map.get(tx - 1, Math.floor(y / TILE)) !== T_ONEWAY;
    const r = this.map.get(tx + 1, Math.floor(y / TILE)) !== T_ONEWAY;
    if (l) { c.beams.moveTo(x + 2, y + 7); c.beams.lineTo(x + 8, y + 7); c.beams.lineTo(x + 3, y + 16); c.beams.closePath(); }
    if (r) { c.beams.moveTo(x + TILE - 2, y + 7); c.beams.lineTo(x + TILE - 8, y + 7); c.beams.lineTo(x + TILE - 3, y + 16); c.beams.closePath(); }
  }

  /** Jungle stone: a few fern leaves standing up off the edge, and moss creeping over it. */
  private fernTuft(c: Chunk, tx: number, ty: number, x: number, y: number) {
    const gx = x + hash3(tx, ty, 31) * TILE, n = 3 + Math.floor(hash3(tx, ty, 32) * 3), len = 6 + hash3(tx, ty, 33) * 7;
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + (k / (n - 1) - 0.5) * 2.2 + (hash3(tx, ty, 40 + k) - 0.5) * 0.3;
      leafPath(k % 2 ? c.leavesLit : c.leaves, gx, y + 1, len * (0.7 + hash3(tx, ty, 50 + k) * 0.5), 1.8, a);
    }
  }

  /**
   * Jungle: a one-way tile is a length of branch, bark on it, leaves at its ends and creepers under it. Its top is
   * the tile's top, where the feet go; nothing grows over that line tall enough to hide them.
   */
  private buildBranch(c: Chunk, tx: number, ty: number, x: number, y: number) {
    const m = this.map, l = m.get(tx - 1, ty) !== T_ONEWAY, r = m.get(tx + 1, ty) !== T_ONEWAY;
    const k0 = hash2(tx, ty * 5), k1 = hash2(tx + 1, ty * 5); // the thickness at each edge (shared with the neighbour)
    const th0 = l ? 5.5 : 8 + k0 * 3, th1 = r ? 5.5 : 8 + k1 * 3;
    const b = c.beams;
    b.moveTo(x - 0.5, y - 0.6);
    b.quadraticCurveTo(x + TILE / 2, y - 1.4 + hash2(tx, 7) * 0.8, x + TILE + 0.5, y - 0.6);
    b.lineTo(x + TILE + 0.5, y + th1);
    b.quadraticCurveTo(x + TILE / 2, y + (th0 + th1) / 2 + 1.5, x - 0.5, y + th0);
    b.closePath();
    // bark: long lines along it, a knot now and then
    c.beamGrain.moveTo(x + 1, y + 2.5 + k0 * 2);
    c.beamGrain.quadraticCurveTo(x + TILE / 2, y + 3 + hash2(tx, 9) * 2, x + TILE - 1, y + 2.5 + k1 * 2);
    if (hash2(tx * 7, ty) < 0.3) { const kx = x + 6 + hash2(tx, 12) * (TILE - 12); c.beamGrain.moveTo(kx + 2, y + 4.5); c.beamGrain.arc(kx, y + 4.5, 2, 0, Math.PI * 2); }
    // the ends: a rounded stub, a twig, a spray of leaves
    for (const [end, s] of [[l, -1], [r, 1]] as [boolean, number][]) {
      if (!end) continue;
      const ex = s < 0 ? x + 1 : x + TILE - 1;
      b.moveTo(ex, y); b.ellipse(ex, y + 2.8, 3, 3.3, 0, 0, Math.PI * 2);
      const twA = -0.55 * s - (s < 0 ? Math.PI : 0), tl = 9 + hash2(tx, ty + 3) * 6;
      const twx = ex + Math.cos(twA) * tl, twy = y + 1 + Math.sin(twA) * tl;
      c.beamGrain.moveTo(ex, y + 1); c.beamGrain.lineTo(twx, twy);
      for (let i = 0; i < 9; i++) {
        const a = (s < 0 ? Math.PI : 0) + (hash3(tx, ty, i) - 0.5) * 2.6 - 0.25 * s, len = 6 + hash3(tx, ty, i + 9) * 6;
        const ox = ex + s * hash3(tx, ty, i + 18) * 7, oy = y + 2 + (hash3(tx, ty, i + 27) - 0.4) * 6;
        leafPath(i % 3 ? c.leaves : c.leavesLit, ox, oy, len, 2.2, a);
      }
    }
    // leaves lying along the top, flat enough not to hide a foot
    if (hash2(tx * 11, ty * 3) < 0.6) {
      const lx = x + hash2(tx, 14) * TILE;
      leafPath(c.leavesLit, lx, y + 0.5, 6, 1.6, hash2(tx, 15) < 0.5 ? -0.25 : Math.PI + 0.25);
    }
    // under it: a creeper, now and then
    if (hash2(tx * 17, ty * 13) < 0.38) this.vines.push({ x: x + hash2(tx, 16) * TILE, y: y + 6, l: 16 + hash2(tx, 18) * 50, phase: hash2(tx, ty) * 6, leaves: 3 + Math.floor(hash2(tx, 19) * 5) });
  }

  private drawVines(ctx: CanvasRenderingContext2D, viewX: number, viewY: number, viewW: number, viewH: number) {
    ctx.lineCap = 'round';
    for (const v of this.vines) {
      if (v.x < viewX - 40 || v.x > viewX + viewW + 40 || v.y > viewY + viewH + 10 || v.y + v.l < viewY - 10) continue;
      const sw = Math.sin(this.time * 0.8 + v.phase) * 0.06 + Math.sin(this.time * 1.9 + v.phase * 2) * 0.02;
      const at = (k: number): [number, number] => [v.x + Math.sin(sw * k * 1.6) * v.l * k, v.y + v.l * k];
      ctx.strokeStyle = '#1b3324'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(...at(0)); ctx.quadraticCurveTo(...at(0.55), ...at(1)); ctx.stroke();
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass ? '#6f9a45' : '#2f5c38';
        ctx.beginPath();
        for (let i = pass; i < v.leaves; i += 1 + pass) {
          const [x, y] = at(0.15 + (0.85 * (i + 1)) / v.leaves), s = i % 2 ? 1 : -1, a = Math.PI / 2 - s * 0.8 + sw * 3, len = 5.5;
          const ux = Math.cos(a), uy = Math.sin(a), mx = x + ux * len * 0.42, my = y + uy * len * 0.42;
          ctx.moveTo(x, y); ctx.quadraticCurveTo(mx - uy * 1.8, my + ux * 1.8, x + ux * len, y + uy * len); ctx.quadraticCurveTo(mx + uy * 1.8, my - ux * 1.8, x, y);
        }
        ctx.fill();
      }
    }
  }

  private buildSpike(c: Chunk, tx: number, ty: number, x: number, y: number) {
    if (this.skin === 'coast') { // sea urchins, crowded together
      for (let k = 0; k < 2; k++) {
        const ux = x + 8 + k * 16 + (hash3(tx, ty, k) - 0.5) * 5, uy = y + TILE - 5, r = 6.5 + hash3(tx, ty, k + 3) * 2;
        c.spikes.moveTo(ux + r, uy); c.spikes.arc(ux, uy, r, 0, Math.PI * 2);
        for (let i = 0; i < 11; i++) {
          const a = Math.PI + (i / 10) * Math.PI + (hash3(tx, i, k) - 0.5) * 0.16, l = 14 + hash3(tx, i, k + 6) * 8, ca = Math.cos(a), sa = Math.sin(a), at = (d: number, o: number): [number, number] => [ux + ca * d - sa * o, uy + sa * d * 0.95 + ca * o];
          c.spikes.moveTo(...at(r - 2, 1.9)); c.spikes.lineTo(...at(l, 0)); c.spikes.lineTo(...at(r - 2, -1.9)); c.spikes.closePath();
          c.spikeTips.moveTo(...at(l + 0.4, 0)); c.spikeTips.lineTo(...at(l - 5, 0.9)); c.spikeTips.lineTo(...at(l - 5, -0.9)); c.spikeTips.closePath();
        }
      }
      return;
    }
    const n = 3;
    for (let k = 0; k < n; k++) {
      const bx = x + (k + 0.5) * (TILE / n);
      const h = 14 + hash3(tx, ty, k) * 8;
      const lean = (hash3(tx, ty, k + 5) - 0.5) * 4;
      const by = y + TILE;
      c.spikes.moveTo(bx - 5.5, by);
      c.spikes.quadraticCurveTo(bx - 1, by - h * 0.6, bx + lean, by - h);
      c.spikes.quadraticCurveTo(bx + 1, by - h * 0.55, bx + 5.5, by);
      c.spikes.closePath();
      c.spikeTips.moveTo(bx + lean, by - h);
      c.spikeTips.lineTo(bx + lean * 0.7 - 1.2, by - h + 5);
      c.spikeTips.lineTo(bx + lean * 0.7 + 1.2, by - h + 5);
      c.spikeTips.closePath();
    }
  }

  draw(ctx: CanvasRenderingContext2D, viewX: number, viewY: number, viewW: number, viewH: number, dt: number) {
    this.time += dt;
    const pad = 64;
    const visible = this.chunks.filter((c) =>
      c.x < viewX + viewW + pad && c.x + CHUNK * TILE > viewX - pad && c.y < viewY + viewH + pad && c.y + CHUNK * TILE > viewY - pad);

    // lamps behind the stone
    for (const l of this.lamps) {
      if (l.x < viewX - 80 || l.x > viewX + viewW + 80 || l.y > viewY + viewH + 80 || l.y + l.chain < viewY - 80) continue;
      this.drawLamp(ctx, l);
    }

    const k = SKINS[this.skin];
    if (this.skin === 'jungle') this.drawVines(ctx, viewX, viewY, viewW, viewH);
    if (this.skin === 'castle') this.drawChains(ctx, viewX, viewY, viewW, viewH);
    ctx.lineCap = 'round';
    for (const c of visible) {
      ctx.fillStyle = k.fill;
      ctx.fill(c.fill);
      ctx.strokeStyle = k.face;
      ctx.lineWidth = 1.2;
      ctx.stroke(c.face);
      ctx.strokeStyle = k.rim;
      ctx.lineWidth = k.rimW;
      ctx.stroke(c.rim);
      ctx.strokeStyle = k.side;
      ctx.lineWidth = 1;
      ctx.stroke(c.sideRim);
      ctx.fillStyle = k.grass;
      ctx.fill(c.grass);
      for (const p of c.lilies) this.drawLily(ctx, p.x, p.y);
      ctx.fillStyle = k.beam;
      ctx.fill(c.beams);
      ctx.strokeStyle = k.grain;
      ctx.lineWidth = 1;
      ctx.stroke(c.beamGrain);
      ctx.fillStyle = '#2f5c38';
      ctx.fill(c.leaves);
      ctx.fillStyle = '#6f9a45';
      ctx.fill(c.leavesLit);
      ctx.fillStyle = this.skin === 'castle' ? '#3d4450' : this.skin === 'coast' ? '#2a1433' : '#211813';
      ctx.fill(c.spikes);
      ctx.fillStyle = this.skin === 'castle' ? '#dfe6ee' : this.skin === 'coast' ? '#f3a6d0' : '#e8d6b0';
      ctx.fill(c.spikeTips);
    }
    if (this.skin === 'castle') this.drawCups(ctx, viewX, viewY, viewW, viewH);
  }

  drawGates(ctx: CanvasRenderingContext2D, locked: boolean, t: number) {
    for (const g of this.gates) {
      if (!locked) {
        ctx.fillStyle = 'rgba(95,174,149,0.25)';
        ctx.fillRect(g.x + 2, g.y + TILE - 6, TILE - 4, 4);
        continue;
      }
      ctx.fillStyle = '#2b2219';
      ctx.fillRect(g.x, g.y, TILE, TILE);
      ctx.fillStyle = '#9c7a3c';
      for (let i = 0; i < 4; i++) ctx.fillRect(g.x + 3 + i * 8, g.y, 3, TILE);
      ctx.globalAlpha = 0.5 + Math.sin(t * 6) * 0.2;
      ctx.fillStyle = '#5fae95';
      ctx.fillRect(g.x, g.y + TILE - 3, TILE, 3);
      ctx.globalAlpha = 1;
    }
  }

  private drawLily(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.strokeStyle = '#2f4335';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 6);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.strokeStyle = '#c23a2c';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i - 2.5) * 0.45;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3 - 1, x + Math.cos(a) * 5, y + Math.sin(a) * 5 + 1.5);
      ctx.stroke();
    }
  }

  private drawLamp(ctx: CanvasRenderingContext2D, l: LampDecor) {
    const sway = Math.sin(this.time * 1.3 + l.x * 0.01) * 2;
    const lx = l.x + sway, ly = l.y + l.chain;
    ctx.strokeStyle = '#2a221c';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(lx, ly - 6);
    ctx.stroke();
    // glow
    const flick = 0.85 + Math.sin(this.time * 9 + l.x) * 0.05 + Math.sin(this.time * 23 + l.y) * 0.04;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, 46 * flick);
    g.addColorStop(0, 'rgba(255,170,90,0.45)');
    g.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(lx - 50, ly - 50, 100, 100);
    ctx.restore();
    // body
    ctx.fillStyle = '#b8342a';
    ctx.beginPath();
    ctx.ellipse(lx, ly, 5.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2b45a';
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.ellipse(lx, ly, 2.5, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#1e1813';
    ctx.fillRect(lx - 4, ly - 8, 8, 2);
    ctx.fillRect(lx - 4, ly + 6, 8, 2);
    ctx.fillRect(lx - 0.5, ly + 8, 1, 5);
  }
}
