import { Enemy } from '../enemies/enemy';
import { Husk } from '../enemies/husk';
import { LanternArcher } from '../enemies/lanternArcher';
import { ShieldBrute } from '../enemies/shieldBrute';
import { JadeSentinel } from '../enemies/jadeSentinel';
import { Dummy } from '../enemies/dummy';
import { PogoLantern } from '../enemies/pogoLantern';
import { Ronin } from '../enemies/ronin';
import { Spearman } from '../enemies/spearman';
import { Shadow } from '../enemies/shadow';
import { OniMonk } from '../enemies/oniMonk';
import { Kagero } from '../enemies/kagero';
import { Vrika } from '../enemies/vrika';
import { Meghanada } from '../enemies/meghanada';
import { Dvarapala } from '../enemies/dvarapala';
import { Padati } from '../enemies/padati';
import { Gadadhar } from '../enemies/gadadhar';
import { Dhalait } from '../enemies/dhalait';
import type { EntitySpawn } from './level01';
import type { World } from '../world';

export function spawnEntity(s: EntitySpawn, w: World): Enemy {
  const e = make(s, w);
  if (s.facing) e.facing = s.facing;
  if (s.posted) e.posted = true;
  return e;
}

function make(s: EntitySpawn, w: World): Enemy {
  switch (s.type) {
    case 'husk': return new Husk(s.x, s.y);
    case 'archer': return new LanternArcher(s.x, s.y);
    case 'brute': return new ShieldBrute(s.x, s.y);
    case 'sentinel': return new JadeSentinel(s.x, s.y);
    case 'dummy': return new Dummy(s.x, s.y);
    case 'lantern': return new PogoLantern(s.x, s.y, w);
    case 'ronin': return new Ronin(s.x, s.y);
    case 'spear': return new Spearman(s.x, s.y);
    case 'shadow': return new Shadow(s.x, s.y);
    case 'oni': return new OniMonk(s.x, s.y);
    case 'kagero': return new Kagero(s.x, s.y);
    case 'vrika': return new Vrika(s.x, s.y);
    case 'meghanada': return new Meghanada(s.x, s.y);
    case 'dvarapala': return new Dvarapala(s.x, s.y);
    case 'padati': return new Padati(s.x, s.y);
    case 'gada': return new Gadadhar(s.x, s.y);
    case 'dhalait': return new Dhalait(s.x, s.y);
  }
}
