import { Jungle } from './jungle';
import { Shore } from './shore';
import { Rampart } from './rampart';
import { Stage, StageArt, StageDef } from './stage';

/**
 * Where a fight happens. The first places are painted over the same floor (same height, same length), so changing
 * between them changes nothing but the picture: that flat floor is the testing ground. A place with a `level` is a
 * whole level of its own instead (see main.ts).
 */
export type PlaceId = 'jungle' | 'court' | 'canopy' | 'castle' | 'field' | 'coast' | 'shore' | 'rampart';
export type LevelId = 'jungle' | 'court' | 'canopy' | 'castle' | 'field' | 'coast' | 'shore' | 'rampart';
export const PLACES: { id: PlaceId; name: string; title: string; level: LevelId; paint: (d: StageDef) => StageArt }[] = [
  { id: 'jungle', name: 'The Jungle  (training ground)', title: 'The Hermitage', level: 'jungle', paint: (d) => new Jungle(d) },
  { id: 'court', name: 'Temple Court', title: 'The Temple Court', level: 'court', paint: (d) => new Stage(d) },
  { id: 'canopy', name: 'Canopy Climb  (a level)', title: 'Canopy Climb', level: 'canopy', paint: (d) => new Jungle(d) },
  { id: 'castle', name: 'Castle Keep  (a level)', title: 'Castle Keep', level: 'castle', paint: (d) => new Jungle(d) },
  { id: 'field', name: 'The Battlefield  (a level)', title: 'The Battlefield', level: 'field', paint: (d) => new Jungle(d) },
  { id: 'coast', name: 'Samudra Kot  (a level by the sea)', title: 'Samudra Kot', level: 'coast', paint: (d) => new Jungle(d) },
  { id: 'shore', name: 'Moonlit Shore  (boss: Vrika)', title: 'The Moonlit Shore', level: 'shore', paint: (d) => new Shore(d) },
  { id: 'rampart', name: 'Storm Rampart  (boss: Meghanada)', title: 'The Storm Rampart', level: 'rampart', paint: (d) => new Rampart(d) },
];
const STORE = 'ink-ember-place';
let now: PlaceId = 'jungle';
try { now = PLACES.find((p) => p.id === localStorage.getItem(STORE))?.id ?? 'jungle'; } catch { /* private mode */ }

/** Painting one takes a moment, so each is kept once it has been painted. */
const made = new Map<string, StageArt>();
export function paintPlace(d: StageDef): StageArt {
  const key = `${now}:${d.cx}:${d.floorY}:${d.left}`;
  if (!made.has(key)) made.set(key, place().paint(d));
  return made.get(key)!;
}

export const place = () => PLACES.find((p) => p.id === now)!;
export function setPlace(id: PlaceId) {
  now = id;
  try { localStorage.setItem(STORE, id); } catch { /* private mode */ }
}
export function nextPlace() { setPlace(PLACES[(PLACES.findIndex((p) => p.id === now) + 1) % PLACES.length].id); }
