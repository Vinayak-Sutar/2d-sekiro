import { allSkills, skillById } from './registry';
import type { SkillDef } from './skill';

/**
 * The four spell slots. On a controller: hold the left trigger and press a face button. On the keyboard: 1 to 4.
 * Any skill with an `about` line can go in any of them, and the choice is remembered.
 */
export const SLOTS = ['s1', 's2', 's3', 's4'] as const;
export type Slot = (typeof SLOTS)[number];
const DEFAULT = ['fireDart', 'fireball', 'roots', 'frost'];
const KEY = 'ink-ember-spells';

function load(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === 'string') && new Set(v).size === 4) return v;
  } catch { /* nothing saved, or no storage */ }
  return [...DEFAULT];
}
let chosen = load();

/** Everything that can be put in a slot, in the order the book shows it. */
export const spells = (): SkillDef[] => allSkills().filter((s) => s.about);

export function inSlot(i: number): SkillDef {
  if (!skillById(chosen[i])?.about) chosen = [...DEFAULT]; // (a spell that no longer exists)
  return skillById(chosen[i])!;
}
/** Which slot holds it, or -1. */
export const slotOf = (id: string) => chosen.indexOf(id);

/** Put it in slot `i`. If it was in another, the two change places. */
export function assign(i: number, id: string) {
  const was = chosen.indexOf(id);
  if (was >= 0) chosen[was] = chosen[i];
  chosen[i] = id;
  try { localStorage.setItem(KEY, JSON.stringify(chosen)); } catch { /* private window */ }
}
