import type { Player } from '../player/player';
import type { World } from '../world';
import type { Joints, Pose } from '../player/monkeyRig';

/**
 * A skill is one self-contained module. Drop a new file in src/skills/, call registerSkill()
 * and import it from src/skills/index.ts — the player picks it up through the registry.
 *
 * A skill may have a button of its own (`input`), and any skill with an `about` line can be put in one of the four
 * spell slots by the player (see slots.ts and ui/spellBook.ts).
 *   down: Ripple's key      up: Fang's key
 * Tools (src/tools) are skills too: they have a `stock` and no chakra cost.
 */
export type SkillInput = 'down' | 'up';

export interface SkillDef {
  id: string;
  name: string;
  input?: SkillInput;
  /** One line for the spell book. Without it the skill cannot be put in a slot. */
  about?: string;
  /** Chakra cost, out of T.maxChakra (100). */
  cost: number;
  /** A tool: how many uses he carries, until he rests at a fire. */
  stock?: number;
  /** Can be done without leaving stealth. */
  quiet?: boolean;
  allowAir: boolean;
  /** Draw the sword smear trail while active. */
  usesSword: boolean;
  /** Both hands are needed: the sword is put away first, in a hurry, and drawn again afterwards. */
  handsFree?: boolean;
  /** The hands are making a sign on this frame (drawn over the arms; see character/mudra). */
  sign?(p: Player, t: number): Joints['sign'];
  /** Frames between which it does (default: all of it). */
  trail?: [number, number];
  /** From this frame on, jump / dash / parry may cancel the skill's recovery. */
  cancelFrom?: number;
  /** Optional extra gate (e.g. Rising Fang once per airtime). */
  canUse?(p: Player, w: World): boolean;
  start(p: Player, w: World): void;
  /** Called every frame; return true when finished. The skill drives p.vx / p.vy and calls p.physics(w). */
  update(p: Player, w: World, t: number): boolean;
  end?(p: Player, w: World): void;
  pose(p: Player, t: number): Pose;
  /** Short HUD label. */
  hud: string;
}
