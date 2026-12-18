export const TILE = 32;

export const T_EMPTY = 0;
export const T_SOLID = 1;
export const T_ONEWAY = 2;
export const T_SPIKE = 3;
export const T_GATE = 4;

const CHAR_TO_TILE: Record<string, number> = {
  '#': T_SOLID,
  '=': T_ONEWAY,
  '^': T_SPIKE,
  'G': T_GATE,
};

export class TileMap {
  gateLocked = false;
  constructor(public w: number, public h: number, public data: Uint8Array) {}

  static fromRows(rows: string[]): TileMap {
    const h = rows.length;
    const w = Math.max(...rows.map((r) => r.length));
    const data = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) data[y * w + x] = CHAR_TO_TILE[rows[y][x]] ?? T_EMPTY;
    }
    return new TileMap(w, h, data);
  }

  get(tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return T_SOLID;
    return this.data[ty * this.w + tx];
  }

  solid(tx: number, ty: number): boolean {
    const t = this.get(tx, ty);
    return t === T_SOLID || (t === T_GATE && this.gateLocked);
  }

  solidAt(px: number, py: number): boolean {
    return this.solid(Math.floor(px / TILE), Math.floor(py / TILE));
  }

  /** Solid or one-way (something you can stand on). */
  standableAt(px: number, py: number): boolean {
    const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
    return this.solid(tx, ty) || this.get(tx, ty) === T_ONEWAY;
  }

  get pxW() { return this.w * TILE; }
  get pxH() { return this.h * TILE; }
}
