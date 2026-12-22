import type { SpawnType } from './level01';

/** Every foe in the game, by the name it is asked for: the F2 panel lists them all, the war drum in the jungle only today's. */
export const FOES: { head: string; list: [string, SpawnType][] }[] = [
  { head: 'New', list: [['Padati', 'padati'], ['Dhalait (shield)', 'dhalait'], ['Gadadhar', 'gada'], ['Dvarapala', 'dvarapala']] },
  { head: 'Small', list: [['Chamgadar (bat)', 'bat'], ['Matka Chor (pot)', 'matka'], ['Bichhu (scorpion)', 'bichhu'], ['Kathputli (puppet)', 'kathputli'], ['Golandaz (bombs)', 'golandaz']] },
  { head: 'Champions', list: [['Maha Gadadhar', 'mahagada'], ['Pattadhar (two swords)', 'pattadhar'], ['Gajraj (elephant)', 'gajraj'], ['Senapati', 'senapati']] },
  { head: 'Older', list: [['Husk', 'husk'], ['Spearman', 'spear'], ['Shadow', 'shadow'], ['Ronin', 'ronin'], ['Oni Monk', 'oni'], ['Shield Brute', 'brute'], ['Lantern Archer', 'archer']] },
  { head: 'Bosses', list: [['Meghanada (spear)', 'meghanada'], ['Vrika (werewolf)', 'vrika'], ['Kagerō', 'kagero'], ['Jade Sentinel', 'sentinel']] },
  { head: 'Practice', list: [['Training Post', 'dummy'], ['Bounce Lantern', 'lantern']] },
];
