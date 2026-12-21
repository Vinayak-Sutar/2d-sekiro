import type { SkillDef, SkillInput } from './skill';

const byId = new Map<string, SkillDef>();
const byInput = new Map<SkillInput, SkillDef>();

export function registerSkill(def: SkillDef) {
  byId.set(def.id, def);
  if (def.input) byInput.set(def.input, def);
}

export const skillFor = (input: SkillInput) => byInput.get(input);
export const skillById = (id: string) => byId.get(id);
export const allSkills = () => [...byId.values()];
