import { Jungle } from './jungle';
import { Stage, StageArt, StageDef } from './stage';

/**
 * Where a fight happens. Every place is painted over the same floor (same height, same length), so changing it
 * changes nothing but the picture.
 */
export type PlaceId = 'jungle' | 'court';
export const PLACES: { id: PlaceId; name: string; title: string; paint: (d: StageDef) => StageArt }[] = [
  { id: 'jungle', name: 'The Jungle', title: 'The Lost Temple', paint: (d) => new Jungle(d) },
  { id: 'court', name: 'Temple Court', title: 'The Temple Court', paint: (d) => new Stage(d) },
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
