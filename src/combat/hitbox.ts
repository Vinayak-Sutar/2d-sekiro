import type { World } from '../world';

/** 'melee': swung by one soldier at another in a battle (src/battle/sides); the hero does not feel it */
export type Team = 'player' | 'enemy' | 'melee';
/** Perilous attacks, the marked exceptions to "everything can be deflected": each has one answer. */
export type Perilous = 'thrust' | 'sweep' | 'grab';
export type HitKind = 'slash' | 'heavy' | 'pogo' | 'ripple' | 'proj' | 'spin' | 'thrust' | 'slam' | 'shock' | 'dive' | 'sweep';

export interface Hitbox {
  x: number; y: number; w: number; h: number;
  team: Team;
  owner: unknown;
  damage: number;
  kbx: number; kby: number;
  hitstop: number;
  shake: number;
  /** how hard it is to block: multiplies what it takes from a raised guard (default 1; blunt weapons more) */
  crush?: number;
  /** how much fire is in it: 1 sets a wooden shield alight at once, less only scorches it */
  fire?: number;
  kind: HitKind;
  /** Each attack instance shares one set so a swing hits each target once. */
  hitSet: Set<unknown>;
  parryable: boolean;
  unblockable: boolean;
  chakra: number;
  /** Perilous kind: thrust (deflect or Mikiri), sweep (jump), grab (dodge). Never blockable. */
  perilous?: Perilous;
  /** World x of the attack's source (used for parry/knockback direction). */
  srcX: number;
  /** Which way it travels (a unit vector), for a shot: one falling steeply from above needs the high guard. */
  from?: { x: number; y: number };
  onHit?: (target: unknown, w: World) => void;
}

export function hitbox(p: Partial<Hitbox> & Pick<Hitbox, 'x' | 'y' | 'w' | 'h' | 'team' | 'owner' | 'hitSet'>): Hitbox {
  return {
    damage: 10, kbx: 0, kby: 0, hitstop: 4, shake: 0.15, kind: 'slash',
    parryable: true, unblockable: false, chakra: -1, srcX: p.x + p.w / 2,
    ...p,
  };
}
