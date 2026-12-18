/**
 * Compatibility layer: the rig now lives in src/character/ (skeleton + silhouette renderer).
 * Attacks and skills keep importing Pose / track / pose from here.
 */
export * from '../character/skeleton';
import type { Joints, Pose } from '../character/skeleton';
import { drawSenSolid } from '../character/sen';

/** Single-colour silhouette (afterimages). */
export function drawMonkeySolid(ctx: CanvasRenderingContext2D, j: Joints, _p: Pose, x: number, y: number, facing: number, color: string) {
  drawSenSolid(ctx, j, x, y, facing, color);
}
