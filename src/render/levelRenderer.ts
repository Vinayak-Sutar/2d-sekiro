import { TileMap, TILE, T_SOLID, T_ONEWAY, T_SPIKE, T_GATE } from '../physics/tilemap';
import { hash2, hash3 } from '../core/rng';
import { Vec } from '../core/math';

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
}

export interface LampDecor { x: number; y: number; chain: number }

/** Builds vector paths for the tile map once, then draws visible chunks each frame. */
export class LevelRenderer {
  chunks: Chunk[] = [];
  lamps: LampDecor[] = [];
  private gates: Vec[] = [];
  private time = 0;

  constructor(private map: TileMap) {
    for (let cy = 0; cy < Math.ceil(map.h / CHUNK); cy++) {
      for (let cx = 0; cx < Math.ceil(map.w / CHUNK); cx++) this.chunks.push(this.build(cx, cy));
    }
  }

  private isSolidT(tx: number, ty: number) {
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return true;
    return this.map.get(tx, ty) === T_SOLID;
  }

  private build(cx: number, cy: number): Chunk {
    const m = this.map;
    const c: Chunk = {
      x: cx * CHUNK * TILE, y: cy * CHUNK * TILE,
      fill: new Path2D(), face: new Path2D(), rim: new Path2D(), sideRim: new Path2D(), grass: new Path2D(),
      lilies: [], spikes: new Path2D(), spikeTips: new Path2D(), beams: new Path2D(), beamGrain: new Path2D(),
    };
    for (let ty = cy * CHUNK; ty < Math.min(m.h, (cy + 1) * CHUNK); ty++) {
      for (let tx = cx * CHUNK; tx < Math.min(m.w, (cx + 1) * CHUNK); tx++) {
        const t = m.get(tx, ty);
        const x = tx * TILE, y = ty * TILE;
        if (t === T_SOLID) this.buildSolid(c, tx, ty, x, y);
        else if (t === T_ONEWAY) this.buildBeam(c, tx, ty, x, y);
        else if (t === T_SPIKE) this.buildSpike(c, tx, ty, x, y);
        else if (t === T_GATE) this.gates.push({ x, y });
      }
    }
    return c;
  }

  private buildSolid(c: Chunk, tx: number, ty: number, x: number, y: number) {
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
      if (hash2(tx * 3, ty * 7) < 0.12) c.lilies.push({ x: x + hash2(tx, 77) * TILE, y: y - 6 - hash2(tx, 78) * 4 });
      // decorative hanging lamps are placed under ceilings instead (see below)
    }
    if (down) {
      c.fill.moveTo(x, y + TILE - 4);
      for (let i = 0; i <= TILE / seg; i++) {
        const px = x + i * seg;
        c.fill.lineTo(px, y + TILE + hash2(px, 13) * 3);
      }
      c.fill.lineTo(x + TILE, y + TILE - 4);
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
      if (space >= 4 && hash2(tx * 13, ty * 17) < 0.07) {
        this.lamps.push({ x: x + TILE / 2, y: y + TILE, chain: 16 + Math.floor(hash2(tx, ty) * 3) * 10 });
      }
    }
    if (left) {
      c.fill.moveTo(x + 4, y);
      for (let i = 0; i <= TILE / seg; i++) {
        const py = y + i * seg;
        c.fill.lineTo(x - hash2(py, 17 + tx) * 2.6, py);
      }
      c.fill.lineTo(x + 4, y + TILE);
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

  private buildBeam(c: Chunk, tx: number, _ty: number, x: number, y: number) {
    c.beams.rect(x - 1, y + 1, TILE + 2, 6);
    c.beamGrain.moveTo(x + 2, y + 4);
    c.beamGrain.lineTo(x + TILE - 3, y + 4 + (hash2(tx, 3) - 0.5));
    const l = this.map.get(tx - 1, Math.floor(y / TILE)) !== T_ONEWAY;
    const r = this.map.get(tx + 1, Math.floor(y / TILE)) !== T_ONEWAY;
    if (l) { c.beams.moveTo(x + 2, y + 7); c.beams.lineTo(x + 8, y + 7); c.beams.lineTo(x + 3, y + 16); c.beams.closePath(); }
    if (r) { c.beams.moveTo(x + TILE - 2, y + 7); c.beams.lineTo(x + TILE - 8, y + 7); c.beams.lineTo(x + TILE - 3, y + 16); c.beams.closePath(); }
  }

  private buildSpike(c: Chunk, tx: number, ty: number, x: number, y: number) {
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

    ctx.lineCap = 'round';
    for (const c of visible) {
      ctx.fillStyle = '#1a1613';
      ctx.fill(c.fill);
      ctx.strokeStyle = 'rgba(78,68,58,0.8)';
      ctx.lineWidth = 1.2;
      ctx.stroke(c.face);
      ctx.strokeStyle = '#8a7a63';
      ctx.lineWidth = 1.6;
      ctx.stroke(c.rim);
      ctx.strokeStyle = 'rgba(90,80,66,0.7)';
      ctx.lineWidth = 1;
      ctx.stroke(c.sideRim);
      ctx.fillStyle = '#2f4335';
      ctx.fill(c.grass);
      for (const p of c.lilies) this.drawLily(ctx, p.x, p.y);
      ctx.fillStyle = '#3b2c22';
      ctx.fill(c.beams);
      ctx.strokeStyle = '#7b6249';
      ctx.lineWidth = 1;
      ctx.stroke(c.beamGrain);
      ctx.fillStyle = '#211813';
      ctx.fill(c.spikes);
      ctx.fillStyle = '#e8d6b0';
      ctx.fill(c.spikeTips);
    }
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
