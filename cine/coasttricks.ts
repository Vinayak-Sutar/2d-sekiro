/** What the coast's small foes do besides their one blow, each tried with the real hero: `bash cine/run.sh coasttricks` */
import { pictures, seed } from './env';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildCoast } from '../src/level/coast';
import { outfit } from '../src/character/warrior';
import { Net } from '../src/enemies/khalashi';
import { Nut } from '../src/enemies/shekru';

await pictures(); outfit.head = 'wanderer';
let w: any, p: any, e: any, bad = 0;
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const ok = (v: unknown, s: string, more: unknown = '') => { console.log(v ? '  ok     ' : '  FAILED ', s, v ? '' : JSON.stringify(more)); if (!v) bad++; };
const until = (f: () => unknown, max = 600) => { let k = 0; while (!f() && k++ < max) step(); return !!f(); };
/** a new world with only the foes of one kind left in it */
const only = (name: string, s = 5) => { seed(s); input.releaseAllTouch(); w = new World(buildCoast()); p = w.player; w.enemies = w.enemies.filter((q: any) => q.constructor.name.replace(/^_/, '') === name); e = w.enemies[0]; step(5); };
const beside = (dx: number, dy = 0) => { p.vx = p.vy = 0; p.place(e.cx + dx, e.y + e.h + dy); };

only('Khekda');
{ const side = -1; beside(side * 60); ok(until(() => e.state === 'blow', 900), 'khekda: it strikes'); until(() => e.t > 36, 60); beside(side * 200); step(4); ok(e.state === 'blow' && e.t > 36, 'khekda: misses, and is in the sand', [e.state, e.t]); let n = 0; while (e.state === 'blow' && n++ < 200) step(); ok(n > 30, 'khekda: stuck for a moment', n);
  e.setState('awake'); e.punt(w, 1, 420); let over = false, x0 = e.cx; for (let i = 0; i < 200 && !over; i++) { step(); over = e.state === 'over'; } ok(over || Math.abs(e.cx - x0) > 40, 'khekda: spun away', [e.state, e.cx - x0]); if (over) { ok(until(() => e.state !== 'over', 200), 'khekda: gets up again'); } else console.log('         (no wall in its way here)'); }

only('Shekru');
{ const kinds = new Set<boolean>(); let moved = 0, landed = 0; const x0 = e.cx; beside(-170); for (let i = 0; i < 60 * 40; i++) { p.hp = 100; if (i % 30 === 0 && Math.abs(p.cx - e.cx) > 260) beside(-170); step(); for (const a of w.actors) if (a instanceof Nut) kinds.add((a as any).hard); if (Math.abs(e.cx - x0) > 24) moved++; if (w.actors.some((a: any) => a instanceof Nut && a.slow)) landed++; if (e.y > 60 * 32) break; }
  ok(kinds.size === 2, 'shekru: lobs some and hurls some', [...kinds]); ok(moved > 0, 'shekru: does not stay where it was'); ok(!e.dead && e.y < 56 * 32, 'shekru: and does not fall off the world'); console.log('         frames with a nut lying on the ground:', landed); }

only('Khekda');
{ const flat = (q: any) => { for (let x = -150; x <= 20; x += 10) if (!w.map.solidAt(q.cx + x, q.y + q.h + 6) || w.map.solidAt(q.cx + x, q.y + q.h - 6)) return false; return true; }, foe = w.enemies.find(flat); ok(foe, 'nut: there is flat ground to try it on'); foe.setState('stagger'); const nut = new Nut(foe.cx - 90, foe.y + foe.h - 40, 10, 0, foe); w.actors.push(nut); p.place(foe.cx - 120, foe.y + foe.h); p.facing = 1; ok(until(() => (nut as any).slow > 0, 200), 'nut: rolls to a stop', [(nut as any).n, (nut as any).y]); const hp = foe.hp; p.vx = p.vy = 0; p.place((nut as any).x - 26, (nut as any).y + 6); step(3); p.facing = 1; foe.setState('stagger'); input.setTouch('attack' as never, true); step(2); input.releaseAllTouch(); ok(until(() => { return (nut as any).mine; }, 60), 'nut: his cut sends it off'); until(() => { return foe.hp < hp || !w.actors.includes(nut); }, 120); ok(foe.hp < hp || foe.dead, 'nut: and it hits the one in front of him', [foe.hp, hp]); }

only('Chhatri');
{ let hit = 0; for (const q of w.enemies.slice(1)) q.dead = true; w.enemies = [e]; const hold = () => { p.vx = p.vy = 0; p.place(e.cx - 52, e.y + e.h + 26); }; let tell = 0; for (let i = 0; i < 400 && !hit; i++) { hold(); const hp = p.hp; step(); if (e.gather) tell++; if (e.bolt && p.hp < hp) hit = hp - p.hp; } ok(tell > 40, 'chhatri: a long warning', tell); ok(hit > 5 && hit < 16, 'chhatri: then lightning', hit);
  only('Chhatri', 6); w.enemies = [e]; let above = 0; until(() => { p.vx = p.vy = 0; p.place(e.cx - 60, e.y + e.h + 20); return e.gather > 48; }, 500); p.hp = 100; for (let i = 0; i < 14; i++) { p.vx = p.vy = 0; p.place(e.cx, e.y - 44); step(); if (e.bolt) above++; } ok(above > 0 && p.hp === 100, 'chhatri: nothing reaches him above it', [above, p.hp]);
  only('Chhatri', 7); w.enemies = [e]; let turned = false; for (let i = 0; i < 600 && !turned; i++) { p.vx = p.vy = 0; p.place(e.cx - 52, e.y + e.h + 26); p.facing = 1; p.hp = 100; if (e.toHit === 3) input.setTouch('parry' as never, true); step(); if (e.toHit < 0) input.releaseAllTouch(); turned = e.spent > 140; } ok(turned && p.hp === 100, 'chhatri: and it can be deflected', [e.spent, p.hp, p.state]); }

only('Udan');
{ const all = w.enemies.slice(), near = all.filter((q: any) => Math.abs(q.cx - e.cx) < 500), out: number[] = []; const seen = new Map<any, string>(); p.hp = 100; for (let i = 0; i < 60 * 20; i++) { p.vx = p.vy = 0; p.hp = 100; if (p.state !== 'normal') p.setState('normal'); p.place(near.reduce((s: number, q: any) => s + (q.home?.x ?? q.cx), 0) / near.length, e.y - 60); step(); for (const q of all) { if (q.state === 'blow' && seen.get(q) !== 'blow') out.push(i); seen.set(q, q.state); } } const gaps = out.slice(1).map((v, i) => v - out[i]); console.log('         leaps at', out.join(' ')); ok(out.length > 2, 'udan: they leap', out.length); if (near.length > 1) ok(gaps.some((g) => g > 20 && g < 40), 'udan: one behind another on the beat', gaps); }

only('Khalashi');
{ w.enemies = [e]; beside(-200); const net = new Net(p.cx, p.cy - 4, 0, 0, e); w.actors.push(net); ok(until(() => (net as any).hold > 0, 30), 'khalashi: the net holds him'); const d0 = Math.abs(p.cx - e.cx), ex = e.cx; let hold = 0; while ((net as any).hold > 0 && hold++ < 200) step(); const dragged = d0 - Math.abs(p.cx - ex); ok(dragged > 20 && dragged < 160, 'khalashi: and he is hauled in', dragged); ok(!w.map.solidAt(p.cx, p.cy), 'khalashi: not into a wall'); }
console.log(bad ? `${bad} BAD` : 'ALL OK');
