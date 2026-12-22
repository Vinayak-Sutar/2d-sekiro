/** Draws one frame of the game the way src/main.ts does, to a canvas of any size. */
import type { World } from '../src/world';
import { DT } from '../src/world';
import { Paper } from '../src/render/paper';
import { drawHud } from '../src/ui/hud';
import { drawTalk } from '../src/ui/talkBox';
import { drawLesson } from '../src/ui/lessonBox';

export const VIEW_H = 360, VIEW_W = 640;
let paper: Paper | null = null;
type C = CanvasRenderingContext2D;
export function drawFrame(c: C, w: World, W: number, H: number, o: { hud?: boolean; paper?: boolean; alpha?: number; dt?: number } = {}) {
  const S = H / VIEW_H;
  w.camera.viewW = VIEW_W; w.camera.viewH = VIEW_H;
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#0e0c0b'; c.fillRect(0, 0, W, H);
  c.setTransform(S, 0, 0, S, 0, 0);
  c.save(); w.camera.close(c, o.alpha ?? 1);
  (w.stage ?? w.back)?.drawBack(c, w.camera, VIEW_W, VIEW_H, o.dt ?? DT);
  w.draw(c, o.alpha ?? 1);
  w.stage?.drawFront?.(c, w.camera, VIEW_W, VIEW_H);
  c.restore();
  if (w.flashA > 0) { c.globalAlpha = w.flashA; c.fillStyle = w.flashColor; c.fillRect(0, 0, VIEW_W, VIEW_H); c.globalAlpha = 1; }
  if (o.paper !== false) { paper ??= new Paper(c); paper.draw(c, W, H); c.setTransform(S, 0, 0, S, 0, 0); }
  if (w.talk) drawTalk(c, w.talk, VIEW_W, VIEW_H); else if (o.hud) { drawHud(c, w, VIEW_W, VIEW_H); if (w.lesson) drawLesson(c, w.lesson, VIEW_W, VIEW_H); }
}
