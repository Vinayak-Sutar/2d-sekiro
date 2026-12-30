import type { Rect } from '../core/math';
import type { Player } from '../player/player';

/** The moving parts of a level: whatever in it has a will of its own (water, boats, gates). See src/coast. */
export interface Works {
  /** everyone is back at his post (the start, a rest, a death) */
  reset(): void;
  /** straight into this one's ring (the boss list); false: he is beaten, or not here */
  enter?(who: string): boolean;
  /** before the hero moves */
  before(): void;
  /** is something other than the ground holding him up? He is put on it, and carried. `feet0`: where his feet were */
  bear(p: Player, feet0: number): boolean;
  /** the water he floats in, if it is water that holds him up */
  readonly afloat?: object | null;
  /** he has come down in water: it splashes, and nothing thuds */
  splash(p: Player, impact: number): boolean;
  /** after everyone has moved */
  step(): void;
  /** the picture keeps to this while it lasts */
  readonly room: Rect | null;
  drawBack(c: CanvasRenderingContext2D, v: Rect): void;
  drawFront(c: CanvasRenderingContext2D, v: Rect): void;
}
