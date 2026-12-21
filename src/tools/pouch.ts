import type { SkillDef } from '../skills/skill';

/**
 * What he carries: four tools and the healing flask. Each has a `stock`, a number of uses. Resting at a fire, or dying,
 * gives all of them back, so a level can be laid out round how far one filling should take him.
 *
 * On a controller: hold the left trigger and press a face button. On the keyboard: 5 to 8.
 */
export const TOOLS = ['t1', 't2', 't3', 't4'] as const;

const slots: (SkillDef | undefined)[] = [];
let drink: SkillDef | undefined;

/** Put a tool in its place (0 to 3). Every tool is a skill that costs a use instead of chakra. */
export const registerTool = (at: number, def: SkillDef) => { slots[at] = def; };
export const registerFlask = (def: SkillDef) => { drink = def; };
export const toolAt = (i: number) => slots[i];
export const flask = () => drink;
