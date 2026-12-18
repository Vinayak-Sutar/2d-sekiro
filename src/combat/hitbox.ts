import type { World } from '../world';

export type Team = 'player' | 'enemy';
/** Sekiro-style perilous attacks (red 危): each has one answer. */
export type Perilous = 'thrust' | 'sweep' | 'grab';
export type HitKind = 'slash' | 'heavy' | 'pogo' | 'ripple' | 'proj' | 'counter' | 'spin' | 'thrust' | 'slam' | 'shock' | 'dive';

export interface Hitbox {
  x: number; y: number; w: number; h: number;
  team: Team;
  owner: unknown;
  damage: number;
  kbx: number; kby: number;
  hitstop: number;
  shake: number;
  kind: HitKind;
  /** Each attack instance shares one set so a swing hits each target once. */
  hitSet: Set<unknown>;
  parryable: boolean;
  unblockable: boolean;
  qi: number;
  /** Perilous kind: thrust (deflect or Mikiri), sweep (jump), grab (dodge). Never blockable. */
  perilous?: Perilous;
  /** World x of the attack's source (used for parry/knockback direction). */
  srcX: number;
  onHit?: (target: unknown, w: World) => void;
}

export function hitbox(p: Partial<Hitbox> & Pick<Hitbox, 'x' | 'y' | 'w' | 'h' | 'team' | 'owner' | 'hitSet'>): Hitbox {
  return {
    damage: 10, kbx: 0, kby: 0, hitstop: 4, shake: 0.15, kind: 'slash',
    parryable: true, unblockable: false, qi: -1, srcX: p.x + p.w / 2,
    ...p,
  };
}
