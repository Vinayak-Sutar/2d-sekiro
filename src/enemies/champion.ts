import type { Enemy } from './enemy';
import type { World } from '../world';

/** What is coming at the hero from a champion: frames until it lands, and what answers it (for scripted fights). */
export interface Threat { in: number; answer: 'deflect' | 'jump' | 'stamp' | 'dodge' }

/** A champion of the enemy's: fought alone, in a ring of fire (src/battle/arena), after an entrance (src/battle/entrance). */
export interface Champion extends Enemy {
  /** For his entrance: does these blows at once, one after another, at whoever `w.player` is. */
  act(blows: string[]): void;
  /** true on the frame a blow of his lands */
  readonly lands: boolean;
  /** at nothing just now */
  readonly ready: boolean;
  /** he does not begin anything for so many frames */
  wait(frames: number): void;
  threat(): Threat | null;
  /** he is beaten: dead, or out of it */
  readonly beaten: boolean;
}
