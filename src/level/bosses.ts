import type { World } from '../world';
import type { LevelId, PlaceId } from '../render/places';

/** A boss, where he is, and how to be put in front of him without walking there. */
export interface BossStop {
  name: string; sub: string;
  /** deathblows he takes */
  lives: 1 | 2;
  place: PlaceId & LevelId;
  /** Stands the hero in his ring, in a level already loaded. False: there is nobody to fight there any more. */
  enter: (w: World) => boolean;
}

const field = (who: string) => (w: World) => w.battle?.enter(who) ?? false;
const coast = (who: string) => (w: World) => w.works?.enter?.(who) ?? false;
/** the two who have a place to themselves: near enough that he has already been seen */
const alone = (w: World) => {
  const e = w.enemies.find((q) => q.isBoss && !q.dead), p = w.player; if (!e) return false;
  p.place(e.cx - 285, e.feetY); p.facing = 1; return true;
};

/** Everyone who is fought one against one, in the order they are met. The list on the B key (ui/bossList). */
export const BOSSES: { head: string; list: BossStop[] }[] = [
  { head: 'The Battlefield', list: [
    { name: 'Maha Gadadhar', sub: 'the champion with the mace', lives: 1, place: 'field', enter: field('mahagada') },
    { name: 'Pattadhar', sub: 'the man with two swords', lives: 1, place: 'field', enter: field('pattadhar') },
    { name: 'Gajraj', sub: 'the war elephant', lives: 1, place: 'field', enter: field('gajraj') },
    { name: 'Senapati', sub: 'the commander', lives: 2, place: 'field', enter: field('senapati') },
  ] },
  { head: 'Samudra Kot', list: [
    { name: 'Chekavar', sub: 'whose sword is a belt', lives: 1, place: 'coast', enter: coast('Chekavar') },
    { name: 'Karkata', sub: 'the tide-pool king', lives: 1, place: 'coast', enter: coast('Karkata') },
    { name: 'Kalinga', sub: 'of the drowned temple', lives: 2, place: 'coast', enter: coast('Kalinga') },
    { name: 'Tandel', sub: 'master of the strait', lives: 1, place: 'coast', enter: coast('Tandel') },
    { name: 'Rakhandar', sub: 'who never leaves his post', lives: 2, place: 'coast', enter: coast('Rakhandar') },
    { name: 'Makara', sub: 'the gate of the sea', lives: 2, place: 'coast', enter: coast('Makara') },
  ] },
  { head: 'On their own ground', list: [
    { name: 'Vrika', sub: 'the wolf of the Moonlit Shore', lives: 2, place: 'shore', enter: alone },
    { name: 'Meghanada', sub: 'the spear of the Storm Rampart', lives: 2, place: 'rampart', enter: alone },
  ] },
];
