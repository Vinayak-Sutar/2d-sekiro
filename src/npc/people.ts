import { GURU } from '../story/guru';
import { ASHTAVAKRA } from '../story/ashtavakra';
import { DRUM } from '../story/drum';
import { GURU_LOOK } from './guruLook';
import { ASHTAVAKRA_LOOK } from './ashtavakraLook';
import { DRUM_LOOK } from './drumLook';
import type { NpcDef } from './npc';

/** Everyone who can be met. To add one: a script in src/story, a look, a line here, and `npcs` in the level (the jungle first: new people are tried out there). */
export const PEOPLE: Record<string, NpcDef> = {
  guru: { id: 'guru', script: GURU, look: GURU_LOOK, voice: 1 },
  ashtavakra: { id: 'ashtavakra', script: ASHTAVAKRA, look: ASHTAVAKRA_LOOK, voice: 0.78, serene: true },
  drum: { id: 'drum', script: DRUM, look: DRUM_LOOK, voice: 0.4, thing: 'beat the drum' },
};
