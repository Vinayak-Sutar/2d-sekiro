import { sfx } from '../core/audio';
import type { World } from '../world';
import type { Hitbox } from '../combat/hitbox';
import { Padati } from './padati';

/**
 * The guru's student: a Padati in his teacher's colours, who fights to teach. He strikes when the lesson says so,
 * steadily, cannot be killed, and gets up again from a deathblow (see src/lesson).
 */
export class Student extends Padati {
  /** does a deflect break his stance, as it does a real one's? Else he is only knocked back */
  opens = false;
  /** frames between one blow and the next */
  pace = 56;

  constructor(x: number, y: number) {
    super(x, y, 4);
    this.name = 'Student';
    Object.assign(this.dress, { VEST: '#d9a441', VEST_SHADE: '#97691f', TURBAN: '#d9702a', TURBAN_SHADE: '#94451a' });
    this.maxHp = this.hp = 9999;
    this.swordHits = 0;
    this.bleeds = false; // (padding under the vest)
    this.chakraDrop = 0;
    this.setState('stance');
  }

  onParried(w: World, hb?: Hitbox) {
    if (this.opens) { super.onParried(w, hb); return; }
    this.setState('flinch');
  }

  postureBreak(w: World) { super.postureBreak(w); w.lesson?.note('break', w); }

  /** Struck down, for show: he lies there, and then gets up. */
  deathblow(w: World) {
    this.posture = 0; this.hp = this.maxHp;
    this.setState('down');
    sfx.play('land'); w.particles.dust(this.cx, this.feetY, 9);
    w.lesson?.note('kill', w);
  }

  update(w: World) {
    super.update(w);
    if (!this.opens) this.posture = 0;
    if (this.cd > this.pace) this.cd = this.pace;
  }
}
