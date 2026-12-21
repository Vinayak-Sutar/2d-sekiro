import { T } from '../tuning';
import { sfx } from '../core/audio';
import type { World } from '../world';
import { Volley } from '../enemies/volley';
import { perilHints } from './perilCue';
import type { SpawnType } from '../level/level01';

/** Every foe in the game, by the name it is asked for. */
export const FOES: { head: string; list: [string, SpawnType][] }[] = [
  { head: 'New', list: [['Padati', 'padati'], ['Dhalait (shield)', 'dhalait'], ['Gadadhar', 'gada'], ['Dvarapala', 'dvarapala']] },
  { head: 'Older', list: [['Husk', 'husk'], ['Spearman', 'spear'], ['Shadow', 'shadow'], ['Ronin', 'ronin'], ['Oni Monk', 'oni'], ['Shield Brute', 'brute'], ['Lantern Archer', 'archer']] },
  { head: 'Bosses', list: [['Meghanada (spear)', 'meghanada'], ['Vrika (werewolf)', 'vrika'], ['Kagerō', 'kagero'], ['Jade Sentinel', 'sentinel']] },
  { head: 'Practice', list: [['Training Post', 'dummy'], ['Bounce Lantern', 'lantern']] },
];
const CHAKRA: [string, 'maxChakra' | 'chakraPerHit' | 'chakraPerPerfect'][] = [['Bar size', 'maxChakra'], ['Gained per hit', 'chakraPerHit'], ['Gained per deflect', 'chakraPerPerfect']];
const KEY = 'ink-ember-dev';

/** F2: put any foe in the arena, lift the limit on chakra or health. Unlike F1 (numbers and hitboxes) it is for setting up a fight. */
export class DevPanel {
  open = false;
  private root = document.getElementById('dev');
  private tab = document.getElementById('devtab');
  private syncs: (() => void)[] = [];

  constructor(private w: World) {
    if (!this.root) return;
    const root = this.root, d = w.dev;
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); d.chakra = !!s.chakra; d.health = !!s.health; d.stock = !!s.stock; perilHints.on = !!s.hints; } catch { /* nothing saved */ }
    const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ chakra: d.chakra, health: d.health, stock: d.stock, hints: perilHints.on })); } catch { /* private window */ } };

    const add = (tag: string, text: string, to: HTMLElement = root) => { const e = document.createElement(tag); e.textContent = text; to.append(e); return e; };
    const row = () => { const e = add('div', ''); e.className = 'row'; return e; };
    const button = (to: HTMLElement, text: string, act: () => void, on?: () => boolean) => {
      const b = add('button', text, to) as HTMLButtonElement;
      b.type = 'button'; b.tabIndex = -1;
      b.addEventListener('click', () => { act(); this.sync(); });
      if (on) this.syncs.push(() => { const v = on(); b.classList.toggle('on', v); b.setAttribute('aria-pressed', String(v)); });
    };

    const top = add('h4', 'Dev panel (F2)');
    button(top, '✕', () => this.toggle());
    add('h5', 'Chakra');
    const c = row();
    button(c, 'Unlimited', () => { d.chakra = !d.chakra; keep(); }, () => d.chakra);
    button(c, 'Fill', () => { w.player.chakra = T.maxChakra; });
    button(c, 'Empty', () => { d.chakra = false; keep(); w.player.chakra = 0; });
    for (const [text, k] of CHAKRA) {
      const l = add('label', text), i = document.createElement('input');
      i.type = 'number'; i.min = k === 'maxChakra' ? '1' : '0'; i.step = '1';
      l.append(i);
      i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') i.blur(); });
      i.addEventListener('keyup', (e) => e.stopPropagation());
      i.addEventListener('change', () => {
        const v = parseFloat(i.value);
        if (v >= Number(i.min)) T[k] = v;
        w.player.chakra = Math.min(w.player.chakra, T.maxChakra);
        this.sync();
      });
      this.syncs.push(() => { i.value = String(T[k]); });
    }
    add('h5', 'Health');
    const h = row();
    button(h, 'Unlimited', () => { d.health = !d.health; keep(); }, () => d.health);
    button(h, 'Fill', () => { w.player.hp = T.maxHp; });
    button(h, 'Half', () => { d.health = false; keep(); w.player.hp = T.maxHp / 2; });
    add('h5', 'Flask and tools');
    const s = row();
    button(s, 'Unlimited', () => { d.stock = !d.stock; keep(); }, () => d.stock);
    button(s, 'Refill', () => { w.player.used = {}; });

    add('h5', 'Danger attacks');
    const dh = row();
    button(dh, 'Danger hints', () => { perilHints.on = !perilHints.on; keep(); }, () => perilHints.on);
    add('p', 'Off (as in Sekiro): only the red 危; read jump, Mikiri or dodge from the windup. On: coloured badges, the ground they cover and the answer over Sen.');
    add('h5', 'Spawn an enemy');
    for (const g of FOES) {
      add('p', g.head);
      const r = row();
      for (const [name, type] of g.list) button(r, name, () => { w.spawnFoe(type); sfx.play('gate', 0.4); });
    }
    add('h5', 'Arena');
    const a = row();
    button(a, 'Clear all', () => w.clearFoes());
    button(a, 'Normal waves', () => w.setWaves(!w.dev.waves), () => w.dev.waves);
    add('p', 'Spawning or clearing stops the waves.');
    add('h5', 'High guard');
    const v = row();
    button(v, 'Shots from above', () => w.actors.push(new Volley()));
    add('p', 'Eight shots, from the upper left or right. Hold Up (and Left or Right) with Deflect.');

    // a click here must not take the keyboard away from the fight (Space would press the button again)
    root.addEventListener('mousedown', (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); });
    this.tab?.addEventListener('mousedown', (e) => e.preventDefault());
    this.tab?.addEventListener('click', () => this.toggle());
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'F2') return;
      e.preventDefault();
      if (!e.repeat) this.toggle();
    }, true);
    this.sync();
  }

  /** The tab at the edge of the screen: only while paused, for those without an F2 key. */
  showTab(on: boolean) {
    const v = on && !this.open ? 'block' : 'none';
    if (this.tab && this.tab.style.display !== v) this.tab.style.display = v;
  }

  private sync() { for (const f of this.syncs) f(); }

  toggle() {
    if (!this.root) return;
    this.open = !this.open;
    this.root.style.display = this.open ? 'block' : 'none';
    this.sync();
    if (!this.open && document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  }
}
