/**
 * Compatibility layer: the rig now lives in src/character/ (skeleton + silhouette renderer).
 * Attacks and skills keep importing Pose / track / pose from here.
 */
export * from '../character/skeleton';
import type { Joints, Pose } from '../character/skeleton';
import { drawSolid } from '../character/warrior';
import type { Look } from '../character/warrior';

/** Single-colour silhouette (afterimages). */
export function drawMonkeySolid(ctx: CanvasRenderingContext2D, j: Joints, p: Pose, x: number, y: number, facing: number, color: string, look: Look = 'veer') {
  drawSolid(ctx, j, x, y, facing, color, p.edge, look, p.yaw);
}
