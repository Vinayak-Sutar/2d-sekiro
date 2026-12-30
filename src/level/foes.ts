import type { SpawnType } from './level01';

/** Every foe in the game, by the name it is asked for: the F2 panel lists them all, the war drum in the jungle only today's. */
export const FOES: { head: string; list: [string, SpawnType][] }[] = [
  { head: 'New', list: [['Padati', 'padati'], ['Dhalait (shield)', 'dhalait'], ['Gadadhar', 'gada'], ['Dvarapala', 'dvarapala']] },
  { head: 'Small', list: [['Chamgadar (bat)', 'bat'], ['Matka Chor (pot)', 'matka'], ['Bichhu (scorpion)', 'bichhu'], ['Kathputli (puppet)', 'kathputli'], ['Golandaz (bombs)', 'golandaz']] },
  { head: 'Champions', list: [['Maha Gadadhar', 'mahagada'], ['Pattadhar (two swords)', 'pattadhar'], ['Gajraj (elephant)', 'gajraj'], ['Senapati', 'senapati']] },
  { head: 'Coast', list: [['Khekda (crab)', 'khekda'], ['Shekru (squirrel)', 'shekru'], ['Chhatri (jellyfish)', 'chhatri'], ['Khalashi (net)', 'khalashi']] },
  { head: 'Pirates', list: [['Dakait (cutlass)', 'dakait'], ['Dakait on a rope', 'boarder'], ['Bandukchi (musket)', 'bandukchi'], ['Bandar (thief monkey)', 'bandar']] },
  { head: 'Coast champions', list: [['Chekavar (whip sword)', 'chekavar'], ['Karkata (great crab)', 'karkata'], ['Tandel (anchor)', 'tandel']] },
  { head: 'Coast bosses', list: [['Kalinga (cobra)', 'kalinga'], ['Rakhandar (watchman)', 'rakhandar'], ['Makara (sea beast)', 'makara']] },
  { head: 'Older', list: [['Husk', 'husk'], ['Spearman', 'spear'], ['Shadow', 'shadow'], ['Ronin', 'ronin'], ['Oni Monk', 'oni'], ['Shield Brute', 'brute'], ['Lantern Archer', 'archer']] },
  { head: 'Bosses', list: [['Meghanada (spear)', 'meghanada'], ['Vrika (werewolf)', 'vrika'], ['Kagerō', 'kagero'], ['Jade Sentinel', 'sentinel']] },
  { head: 'Practice', list: [['Training Post', 'dummy'], ['Bounce Lantern', 'lantern']] },
];
