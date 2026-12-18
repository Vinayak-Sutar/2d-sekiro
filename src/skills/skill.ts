import type { Player } from '../player/player';
import type { World } from '../world';
import type { Pose } from '../player/monkeyRig';

/**
 * A skill is one self-contained module. Drop a new file in src/skills/, call registerSkill()
 * and import it from src/skills/index.ts — the player picks it up through the registry.
 *
 * Input: Skill button + direction  →  'down' | 'side' | 'up'
 *        Heal button (hold)        →  'heal'
 *        Attack right after a perfect parry → 'counter'
 */
export type SkillInput = 'down' | 'side' | 'up' | 'heal' | 'counter';

export interface SkillDef {
  id: string;
  name: string;
  input: SkillInput;
  /** Qi cost (pips). */
  cost: number;
  allowAir: boolean;
  /** Draw the sword smear trail while active. */
  usesSword: boolean;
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
