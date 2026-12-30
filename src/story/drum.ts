import { FOES } from '../level/foes';
import type { SpawnType } from '../level/level01';
import type { Answer, Part, Script } from '../npc/talk';

/** The war drum of the training ground: not a person, but asked the same way. Whoever is called for comes to fight. */
const OLD: SpawnType[] = ['kagero', 'sentinel']; // (from the old lab: only the F2 panel still has them)
const GROUPS: [id: string, head: string, text: string][] = [['foot', 'New', 'Soldiers'], ['small', 'Small', 'Small creatures'], ['champs', 'Champions', 'Champions'], ['bosses', 'Bosses', 'Bosses'], ['post', 'Practice', 'A training post']];
/** the people of the coast, on a page of their own */
const COAST: [id: string, head: string, text: string][] = [['coast', 'Coast', 'Its creatures'], ['coastc', 'Coast champions', 'Its champions'], ['coastb', 'Coast bosses', 'Its bosses']];
const back: Answer = { text: 'Back', to: 'menu' };
const lists: Record<string, Part> = Object.fromEntries([...GROUPS, ...COAST].map(([id, head, text]) => [id, {
  lines: [{ say: `${text}. *Which one?*` }],
  ask: [...FOES.find((g) => g.head === head)!.list.filter(([, t]) => !OLD.includes(t)).map(([name, type]): Answer => ({ text: name, then: (w) => w.spawnFoe(type) })), back],
}]));

export const DRUM: Script = {
  name: 'War Drum',
  role: 'the training ground',
  openings: [{ part: 'first', once: true }, { part: 'menu' }],
  parts: {
    first: {
      lines: [{ say: 'Beat the drum, and someone comes to fight. They stay on this side of the gate. Walk out through it, and they go home.' }],
      to: 'menu',
    },
    menu: {
      lines: [{ say: 'Who should come?' }],
      ask: [...GROUPS.map(([id, , text]): Answer => ({ text, to: id })), { text: 'From the coast', to: 'shore' }, { text: 'All of them, in waves', then: (w) => w.setWaves(true) }, { text: 'No one: send them home', then: (w) => w.clearFoes() }],
    },
    shore: { lines: [{ say: 'From the coast. *Who?*' }], ask: [...COAST.map(([id, , text]): Answer => ({ text, to: id })), back] },
    ...lists,
  },
};
