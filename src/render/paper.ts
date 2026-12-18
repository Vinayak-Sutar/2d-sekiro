/** Paper grain + sepia vignette, drawn over the whole frame in device pixels. */
export class Paper {
  private pattern: CanvasPattern | null = null;

  constructor(ctx: CanvasRenderingContext2D) {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    const img = g.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const n = 128 + (Math.random() - 0.5) * 70;
      img.data[i * 4] = n;
      img.data[i * 4 + 1] = n * 0.97;
      img.data[i * 4 + 2] = n * 0.9;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // paper fibres
    g.globalAlpha = 0.12;
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = Math.random() < 0.5 ? '#000' : '#fff';
      g.lineWidth = Math.random() * 1.2;
      const x = Math.random() * size, y = Math.random() * size, a = Math.random() * Math.PI, l = 4 + Math.random() * 14;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    this.pattern = ctx.createPattern(c, 'repeat');
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.pattern) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = this.pattern;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(120,88,60,0.75)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}
