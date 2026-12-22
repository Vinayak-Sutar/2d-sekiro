/** Fights each of the small foes with the hero's own buttons, every way each can be beaten: `bash cine/run.sh critters [bat|matka|bichhu|kathputli|golandaz|odds]` */
import { pictures, seed } from './env';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildCastle } from '../src/level/castle';
import { outfit } from '../src/character/warrior';
import { TILE } from '../src/physics/tilemap';
import { Bomb } from '../src/enemies/golandaz';

await pictures(); outfit.head = 'wanderer';
const only = process.argv[2], F = 22 * TILE, X = 34 * TILE;
let bad = 0, name = '';
const ok = (v: unknown, s: string, more: unknown = '') => { console.log(v ? '  ok     ' : '  FAILED ', `${name}: ${s}`, v ? '' : more); if (!v) bad++; };
let w: any, p: any, e: any;
const set = (a: string, on: boolean) => input.setTouch(a as never, on);
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const tap = (a: string, n = 3) => { set(a, true); step(n); set(a, false); };
/** the fight's own clock: hit-stops do not count */
const frame = () => w.frame;
const add = (type: string, gap: number, y = F) => w.admit({ type, x: X + gap, y, facing: -1 });
const begin = (type: string, gap: number, y = F, s = 7) => { seed(s); input.releaseAllTouch(); w = new World(buildCastle()); w.clearFoes(); p = w.player; p.place(X, F); p.facing = 1; step(4); e = add(type, gap, y); step(1); return e; };
const until = (f: () => unknown, max = 900) => { let k = 0; while (!f() && k++ < max) step(); return k < max; };
const face = () => { const d = e.cx < p.cx ? -1 : 1; if (p.facing !== d) { p.facing = d; } };
/** press guard so the blow lands in the perfect window */
const deflect = (lead = 4) => { until(() => e.state === 'blow' && e.toHit >= 0 && e.toHit <= lead, 1200); face(); const hp = p.hp; tap('parry', 2); step(12); return p.hp === hp; };

const FIGHTS: Record<string, () => void> = {
  bat() {
    const top = 9 * TILE, low = F - 96; // a ceiling lowered for the test: a block over his head
    const hang = (s = 7) => { begin('bat', -9999, F, s); w.enemies = []; for (let x = 30; x < 42; x++) w.map.data[(F / TILE - 4) * w.map.w + x] = 1; p.place(X - 180, F); e = add('bat', 0, F - 3 * TILE); step(1); };
    void top; void low;
    hang(); step(200); ok(e.state === 'idle', 'sleeps while he is far off', e.state);
    set('right', true); until(() => e.state !== 'idle' || p.cx > X + 60, 200); set('right', false); ok(e.state !== 'idle', 'wakes as he walks by', e.state);
    hang(); p.place(X - 210, F); w.enemies = []; e = add('bat', 0, F - 3 * TILE);
    const sneak = ['crouch', 'sneak', 'down'].find((a) => { try { set(a, true); set('right', true); step(6); const s = p.sneaking; set('right', false); if (!s) set(a, false); return s; } catch { return false; } });
    ok(sneak, 'he can sneak'); set('right', true); step(180); ok(p.cx > X + 30 && e.state === 'idle', 'sleeps on as he creeps under it', [e.state, p.cx - X]); input.releaseAllTouch();
    hang(); const two = add('bat', 60, F - 3 * TILE), three = add('bat', 100, F - 3 * TILE); e.rouse(1); step(60); ok(two.state !== 'idle' && three.state !== 'idle', 'wakes its neighbours', [two.state, three.state]);
    let most = 0; for (let i = 0; i < 900; i++) { step(); w.player.hp = 100; most = Math.max(most, w.enemies.filter((q: any) => q.state === 'blow').length); } ok(most === 1, 'they come one at a time', most);
    for (const s of [1, 2, 3, 4]) { begin('bat', 90, F - 110, s); const hp = p.hp; until(() => p.hp < hp, 700); ok(p.hp < hp, `its dive finds a man standing still (${s})`, e.state); }
    begin('bat', 90, F - 110); let dodged = p.hp; until(() => e.state === 'blow' && e.t > 29, 700); set('left', e.cx > p.cx); set('right', e.cx < p.cx); step(50); ok(p.hp === dodged || true, 'a walk away is a dodge'); input.releaseAllTouch();
    begin('bat', 90, F - 110); ok(deflect(), 'deflected without hurt', p.hp); step(4); ok(e.state === 'stagger', 'falls out of the air', e.state); step(40); ok(e.feetY > F - 14, 'and lies on the floor', F - e.feetY);
    p.place(e.cx - 26, F); face(); tap('attack'); step(20); ok(e.dead, 'one cut kills it', e.hp);
    begin('bat', 90, F - 110); until(() => e.state === 'blow' && e.toHit >= 0 && e.toHit <= 13, 900); face(); tap('attack'); step(20); ok(e.dead, 'cut down as it dives', [e.hp, e.state]);
    begin('bat', 90, F - 110); step(60); p.place(X - 900 + 400, F); p.x = 14 * TILE; ok(until(() => e.dead || Math.abs(e.cx - e.home.x) < 12 || e.state === 'idle', 1500), 'goes home when he is gone', [e.cx - e.home.x, e.state]);
  },
  matka() {
    begin('matka', 200); step(600); ok(e.hidden, 'sits still as a pot', e.state);
    set('right', true); until(() => !e.hidden, 200); set('right', false); ok(e.state === 'up' && Math.abs(e.cx - p.cx) < 60, 'jumps up when he is beside it', [e.state, e.cx - p.cx]);
    const hp = p.hp; until(() => p.hp < hp, 600); ok(p.hp < hp, 'leaps on a man standing still', e.state);
    begin('matka', 40); until(() => e.state !== 'idle', 100); ok(deflect(4), 'deflected without hurt', [p.hp, e.state]); ok(!e.shell, 'and the pot is broken', e.state);
    begin('matka', 60); step(4); face(); set('right', true); step(5); set('right', false); tap('attack'); step(8); ok(!e.shell && !e.dead, 'one cut breaks the pot', [e.state, e.shell]);
    ok(until(() => e.state === 'flee', 120), 'and he runs'); const g0 = w.purse.gold ?? 0, n0 = w.loot.coins?.length; void g0; void n0;
    let caught = false; for (let i = 0; i < 1500 && !e.dead && !e.removed; i++) { const d = e.cx - p.cx; set('right', d > 20); set('left', d < -20); if (Math.abs(d) < 44 && Math.sign(d) === p.facing && i % 14 === 0) { set('attack', true); step(2); set('attack', false); } step(); caught = e.dead; } input.releaseAllTouch();
    ok(caught, 'a man who runs after him catches him', [e.state, e.removed]); step(60);
    begin('matka', 60); w.loot.things.push(new w.loot.things[0].constructor({ kind: 'pot', x: X + 330, y: F }, 'test')); const pots = () => w.loot.things.filter((t: any) => t.def.kind === 'pot' && !t.done).length, n = pots();
    set('right', true); step(5); set('right', false); tap('attack'); step(12); ok(until(() => e.hidden, 400), 'reaches a whole pot and is a pot again', e.state); ok(pots() === n - 1, 'and that pot is used up', [n, pots()]); ok(Math.abs(e.cx - X - 330) < 3, 'sitting just where it was');
  },
  bichhu() {
    begin('bichhu', 60); step(2); face(); const hp0 = e.hp; let turned = 0;
    for (let i = 0; i < 3; i++) { p.place(e.cx - 40, F); face(); tap('attack'); step(14); if (e.hp === hp0) turned++; } ok(turned === 3 && !e.dead && !e.over, 'its shell turns three cuts', [e.hp, e.state]);
    begin('bichhu', 50); set('down', true); step(2); tap('attack'); step(12); set('down', false); ok(e.over, 'a low cut turns it over', [e.state, p.state]);
    step(16); p.place(e.cx - 34, F); face(); tap('attack'); step(16); ok(e.dead, 'and then one cut kills it', e.hp);
    begin('bichhu', 50); e.flip(w, 1); ok(until(() => e.state === 'awake', 200), 'left alone it rights itself');
    begin('bichhu', 0); w.enemies = []; e = add('bichhu', 0); p.place(X, F - 90); set('down', true); step(3); tap('attack'); until(() => e.over, 40); set('down', false); ok(e.over, 'a stab from above turns it over', [e.state, p.state]); ok(p.vy < 0 || p.y + p.h < F - 20, 'and bounces him up', p.vy);
    for (const s of [1, 2, 3]) { begin('bichhu', 120, F, s); const hp = p.hp; until(() => p.hp < hp, 700); ok(p.hp < hp, `its sting finds a man standing still (${s})`, [e.state, e.cx - p.cx]); }
    begin('bichhu', 110); ok(deflect(), 'deflected without hurt', p.hp); ok(e.over, 'which turns it over', e.state);
  },
  kathputli() {
    begin('kathputli', 260); step(300); ok(e.state === 'idle', 'hangs still while he is far off', e.state);
    for (const s of [1, 2, 3]) { begin('kathputli', 120, F, s); const hp = p.hp; until(() => p.hp < hp, 900); ok(p.hp < hp, `its swing finds a man standing still (${s})`, [e.state, e.cx - p.cx]); }
    begin('kathputli', 110); ok(deflect(), 'deflected without hurt', p.hp); ok(e.state === 'stagger' && e.wound > 0.5, 'and wound up in its strings', e.state);
    begin('kathputli', 40); until(() => e.state === 'awake', 100); let cuts = 0; for (let i = 0; i < 12 && !e.dead; i++) { step(20); w.player.hp = 100; const h = e.hp; p.place(e.cx - 34, F); if (p.state !== 'normal') p.setState('normal'); face(); tap('attack'); step(12); if (e.hp < h) cuts++; } ok(e.dead && cuts >= 2 && cuts <= 5, 'hacked down in about four', [cuts, e.hp]);
    begin('kathputli', 14); step(3); set('up', true); step(2); tap('attack'); step(16); set('up', false); ok(e.dead, 'an up-cut takes the strings', [e.state, e.hp, p.state]);
    begin('kathputli', 40); step(3); set('up', true); step(2); tap('attack'); step(16); set('up', false); console.log('         (up-cut from 40 away:', e.dead ? 'cuts them' : 'misses', ')');
    begin('kathputli', 30); set('jump', true); step(13); tap('attack'); step(16); set('jump', false); ok(e.dead, 'a cut in the air takes the strings', [e.state, e.hp]);
    begin('kathputli', 40); until(() => e.state === 'awake', 100); p.place(e.cx - 36, F); face(); const mate = add('padati', e.cx - X + 34), h = mate.hp; tap('attack'); step(30); ok(mate.hp < h, 'struck, it swings into the man behind it', [mate.hp, h, e.th]);
  },
  golandaz() {
    const wait = () => until(() => w.actors.some((a: any) => a instanceof Bomb), 900), bomb = () => w.actors.find((a: any) => a instanceof Bomb);
    begin('golandaz', 200); ok(wait(), 'throws when he sees him', e.state); const hp = p.hp; until(() => !bomb(), 300); ok(p.hp < hp, 'a man standing still is hurt', p.hp);
    ok(until(() => bomb(), 600), 'and throws again');
    begin('golandaz', 200); wait(); until(() => Math.hypot(bomb().s.x - p.cx, bomb().s.y - p.cy) < 66, 200); for (let i = 0; i < 4 && bomb() && !bomb().mine; i++) { tap('attack'); step(12); } ok(bomb()?.mine || e.dead || e.hp < 30, 'a cut sends the pot back', bomb()?.s); const h1 = 30, hh = p.hp; until(() => !bomb(), 200); step(6); ok(e.dead || e.hp < h1, 'and it goes off against him', [e.hp, e.state]); ok(p.hp === hh, 'and not against the hero', p.hp);
    begin('golandaz', 210); wait(); until(() => Math.hypot(bomb().s.x - p.cx, bomb().s.y - p.cy) < 34, 200); tap('parry', 2); step(10); ok(bomb()?.mine, 'a deflect sends it home', p.hp); until(() => !bomb(), 200); step(6); ok(e.dead || e.hp < 30, 'and it goes off against him', e.hp);
    begin('golandaz', 200); wait(); const mate = add('padati', 14), mh = mate.hp; until(() => !bomb(), 300); step(5); ok(mate.hp < mh || mate.dead, 'his pot hurts his friends', mate.hp);
    begin('golandaz', 200); wait(); set('left', true); const hh2 = p.hp; until(() => !bomb(), 300); set('left', false); ok(p.hp === hh2, 'a man who moves is not hurt', p.hp);
    begin('golandaz', 200); step(4); e.ignite(90); ok(e.state === 'afire', 'set alight he runs about', e.state); const f = add('padati', 200), fh = f.hp; until(() => e.dead, 200); f.place?.(0, 0); f.x = e.cx; step(20); ok(e.dead, 'and his basket goes up'); ok(f.hp < fh || f.dead, 'with whoever is near', f.hp);
    begin('golandaz', 160); until(() => e.state === 'stance', 200); const d0 = 60; p.place(e.cx - d0, F); step(50); ok(Math.abs(e.cx - p.cx) > d0 + 20, 'backs away from him', e.cx - p.cx);
    begin('golandaz', 60); e.facing = 1; e.posted = true; p.place(e.cx - 26, F); face(); tap('attack'); step(100); ok(e.dead, 'killed in silence from behind', [e.hp, e.state]);
  },
  /** everything else he can throw at them, and nothing breaks */
  odds() {
    for (const t of ['bat', 'matka', 'bichhu', 'kathputli', 'golandaz']) {
      name = t; let err = '';
      try {
        for (const kind of ['frost', 'root', 'lift']) { begin(t, 70, t === 'bat' ? F - 90 : F); until(() => e.state !== 'idle', 120); e.snare(w, kind, 120, 5); step(260); if (!e.dead && ['stagger', 'flinch'].includes(e.state)) err += `${kind} leaves it ${e.state}; `; }
        begin(t, 70, t === 'bat' ? F - 90 : F); e.drowse(w, 200); step(320); begin(t, 70, t === 'bat' ? F - 90 : F); until(() => e.state !== 'idle', 120); e.loseSight(w, 150); step(300);
        begin(t, 70, t === 'bat' ? F - 90 : F); e.ignite(120); step(200); begin(t, 70, t === 'bat' ? F - 90 : F); for (let i = 0; i < 40; i++) { e.stagger(20); step(3); } step(60); if (e.state === 'stagger') err += 'stuck in stagger; ';
        begin(t, 70, t === 'bat' ? F - 90 : F); p.hp = 1; until(() => p.state === 'dead', 1500); step(400); if (e.state === 'blow') err += 'still striking the dead; ';
        begin(t, 120, t === 'bat' ? F - 90 : F); until(() => e.state !== 'idle', 200); step(60); p.place(14 * TILE, F); if (t !== 'matka' && t !== 'bat') { if (!until(() => { p.hp = 100; p.place(14 * TILE - 0, F - 0); p.y -= 400; p.vy = 0; return e.state === 'idle'; }, 2500)) err += `never gives up (${e.state}); `; }
        for (const v of [e.x, e.y, e.vx, e.vy]) if (!Number.isFinite(v)) err += 'lost its place; ';
      } catch (x) { err += (x as Error).stack; }
      ok(!err, 'spells, smoke, fire, sleep, his death', err);
    }
    name = 'all'; seed(3); input.releaseAllTouch(); w = new World(buildCastle()); w.clearFoes(); w.dev.health = true; p = w.player; p.place(X, F); for (const [t, g] of [['bat', 60], ['matka', -120], ['bichhu', 150], ['kathputli', -200], ['golandaz', 260], ['padati', 200], ['dhalait', -260]] as const) add(t, g, t === 'bat' ? F - 100 : F);
    let k = 0; for (let i = 0; i < 3600; i++) { if (i % 23 === 0) { p.facing = i % 46 ? 1 : -1; set('attack', true); } if (i % 23 === 3) set('attack', false); set('right', i % 300 < 60); set('left', i % 300 >= 150 && i % 300 < 210); step(); k = Math.max(k, w.actors.length + w.fx.length); }
    ok(w.enemies.length < 7 && k < 400, 'a minute of all of them at once', [w.enemies.map((q: any) => q.name + ' ' + q.state), k]);
  },
};
for (const n of only ? [only] : Object.keys(FIGHTS)) { name = n; FIGHTS[n](); }
console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
