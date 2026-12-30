/** The jungle: its people, its drum and its yard.  bash cine/run.sh junglecheck words|walk|drum|gate|look   (all: bash cine/jungle.sh) */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildJungle } from '../src/level/jungle';
import { outfit } from '../src/character/warrior';
import { drawFrame } from './film';
import { PEOPLE } from '../src/npc/people';
import { lay } from '../src/ui/talkBox';
import { FOES } from '../src/level/foes';
import { T } from '../src/tuning';

await pictures(); seed(5); outfit.head = 'wanderer';
let n = 0; const ok = (v: unknown, s: string) => { n++; if (!v) { console.log('FAILED', s); process.exitCode = 1; } };
const w = new World(buildJungle()), p = w.player, yard = w.level.yard!;
const step = (k = 1) => { for (let i = 0; i < k; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const set = (a: string, on: boolean) => input.setTouch(a as never, on), tap = (a: string) => { set(a, true); step(2); set(a, false); step(2); };
const W = 1280, H = 720, cv = createCanvas(W, H), c = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
const snap = (name: string, hud = true) => { input.lastDevice = 'keyboard'; w.card = null; w.areaTitleT = 0; drawFrame(c, w, W, H, { hud }); fs.writeFileSync(`out/jungle-${name}.png`, cv.toBuffer('image/png')); };
const who = (id: string) => w.npcs.find((q) => q.id === id)!;
const meet = (id: string) => { p.place(who(id).x + (id === 'drum' ? 40 : -46), who(id).y); step(30); tap('up'); ok(w.talk?.npc.id === id, `talks with ${id}`); };
const toAsk = () => { let g = 0; while (w.talk && !w.talk.asking && g++ < 120) { tap('jump'); step(8); } step(16); return w.talk?.asking; };
const answer = (text: string) => { const i = w.talk!.answers.findIndex((a) => a.text === text); ok(i >= 0, `answer: ${text}`); let g = 0; while (w.talk!.pick !== i && g++ < 12) tap('down'); tap('jump'); step(4); };

const run: Record<string, () => void> = {
  words() {
    for (const [id, d] of Object.entries(PEOPLE)) {
      const parts = d.script.parts, seen = new Set<string>(), go = (k: string) => { if (seen.has(k)) return; seen.add(k); const q = parts[k]; ok(q, `${id}: part ${k} exists`); if (!q) return; if (q.to) go(q.to); q.ask?.forEach((a) => a.to && go(a.to)); };
      d.script.openings.forEach((o) => go(o.part)); if (id === 'guru') go('stop');
      for (const [k, q] of Object.entries(parts)) {
        ok(seen.has(k), `${id}: ${k} can be reached`); ok(!(q.to && q.ask), `${id}: ${k} goes one way`);
        for (const l of q.lines) { const L = lay(c, l.say, 486 - 116, 13.5); ok(L.lines <= 4, `${id}/${k}: fits (${L.lines} lines): ${l.say}`); ok((l.say.match(/\*/g)?.length ?? 0) % 2 === 0, `${id}/${k}: stars in pairs`); }
        c.font = 'bold 11.5px Georgia'; q.ask?.forEach((a) => ok(c.measureText(a.text).width < 166, `${id}/${k}: answer fits: ${a.text}`)); ok((q.ask?.length ?? 0) <= 8, `${id}/${k}: answers fit the screen`);
      }
    }
  },
  walk() {
    step(200); ok(w.enemies.length === 0, 'no one comes unasked'); ok(!w.hunted, 'nobody hunts him'); ok(w.npcs.length === 3, 'three to talk to');
    const g = who('ashtavakra'); ok(g.state.mood !== 'shocked', 'nothing startles the sage'); snap('start');
    meet('ashtavakra'); step(110); snap('talk'); toAsk(); snap('ask');
    for (const [a, part] of [['Who am I?', 'witness'], ['Let me ask another thing', 'menu'], ['How do I become free?', 'free'], ['It cannot be so simple.', 'menu'], ['I am afraid.', 'rope'], ['And if it is a snake?', 'menu'], ['Ask something else…', 'more'], ['I cannot find peace.', 'menu'], ['Ask something else…', 'more'], ['I have killed many.', 'doer'], ['Then I may do as I like?', 'menu'], ['Ask something else…', 'more'], ['Are the bends a burden?', 'menu']]) { answer(a); toAsk(); ok(w.talk?.part === g.script.parts[part], `${a} → ${part}`); }
    answer('I will go.'); for (let i = 0; i < 20 && w.talk; i++) { tap('jump'); step(12); } ok(!w.talk, 'the talk ends');
    step(30); tap('up'); ok(w.talk?.part === g.script.parts.forget, 'all heard: forget it'); tap('dash'); step(40); tap('up'); ok(w.talk?.part === g.script.parts.again, 'and only once'); tap('dash'); step(40);
    w.tally.deaths++; tap('up'); ok(w.talk?.part === g.script.parts.died, 'he knows of a death'); tap('dash'); step(40);
    meet('guru'); toAsk(); answer('Spar with me'); toAsk(); answer('Send him'); step(40); ok(w.enemies.length === 1 && w.enemies[0].x >= yard.left, 'the friend waits past the gate');
    step(300); ok(p.hp === T.maxHp && w.enemies[0].x >= yard.left, 'and stays there'); tap('up'); ok(w.talk, 'he can still talk on this side'); tap('dash'); step(40);
    p.place(400, p.y + p.h); step(60); set('right', true); for (let i = 0; i < 900 && p.cx < yard.left + 60; i++) step(); set('right', false); ok(p.cx >= yard.left + 60, 'he can walk from one end to the gate and through'); ok(w.hunted || w.enemies.some((e) => e.state !== 'idle') || w.enemies.length, 'someone is there');
  },
  drum() {
    p.place(yard.left + 144, yard.floorY); step(60); snap('drum');
    const shown: [string, string][] = [['Soldiers', 'New'], ['Small creatures', 'Small'], ['Champions', 'Champions'], ['Bosses', 'Bosses'], ['A training post', 'Practice'], ['Its creatures', 'Coast'], ['Its champions', 'Coast champions'], ['Its bosses', 'Coast bosses']];
    for (const [head, group] of shown) for (const [name, type] of FOES.find((f) => f.head === group)!.list) {
      if (type === 'kagero' || type === 'sentinel') continue;
      w.clearFoes(); p.setState('normal'); p.hp = T.maxHp; meet('drum'); toAsk(); if (head.startsWith('Its')) { answer('From the coast'); toAsk(); } answer(head); toAsk(); if (name === 'Maha Gadadhar') snap('choose'); answer(name); step(40);
      ok(!w.talk && w.enemies.length === 1, `${name} comes`); const e = w.enemies[0];
      w.dev.health = true; for (let i = 0; i < 260; i++) { step(); if (e.cx < yard.left || e.cx > yard.right) { ok(false, `${name} stays in the yard`); break; } } w.dev.health = false;
      if (name === 'Gajraj (elephant)') snap('fight');
    }
    ok(!w.enemies.some((e) => ['kagero', 'sentinel'].includes(e.constructor.name.toLowerCase())), 'no one from the old lab');
    w.clearFoes(); p.setState('normal'); meet('drum'); toAsk(); answer('All of them, in waves'); step(60); ok(w.dev.waves && w.enemies.length === 1, 'the waves begin'); ok(w.enemies.every((e) => e.x >= yard.left), 'in the yard');
    for (const e of w.enemies) { e.dead = e.removed = true; } step(320); ok(w.enemies.length === 2, 'and the second follows');
  },
  gate() {
    for (const type of ['padati', 'gajraj', 'meghanada', 'golandaz', 'vrika'] as const) {
      p.setState('normal'); p.place(yard.left + 200, yard.floorY); step(20); w.spawnFoe(type); step(120); p.setState('normal'); p.hp = T.maxHp; p.place(yard.left - 60, yard.floorY); step(1);
      ok(!w.hunted, `${type}: outside he is not hunted`); const hp = p.hp; step(50); ok(w.enemies.length === 1, `${type}: they do not vanish at once`); step(60);
      ok(p.hp >= hp, `${type}: no harm outside`); ok(w.enemies.length === 0, `${type}: they go home`); step(200); ok(w.enemies.length === 0 && p.hp >= hp, `${type}: and it stays quiet`);
    }
    // dying in the yard: he wakes by the fire outside it, and the one he fought is back at his post
    p.place(yard.left + 200, yard.floorY); w.spawnFoe('padati'); step(20); w.respawn(); step(30); ok(p.cx < yard.left, 'he wakes in the hermitage'); step(200); ok(w.enemies.length === 1, 'the foe waits for him'); ok(p.hp === T.maxHp, 'and does not come out');
    p.place(yard.left + 260, yard.floorY); step(5); p.place(yard.left - 100, yard.floorY); step(20); p.place(yard.left + 300, yard.floorY); step(100); ok(w.enemies.length === 1, 'a step outside and back does not send him home');
    // another level and back: its own rules
    w.startLesson('sword'); ok(w.lesson?.npc.id === 'guru', 'lessons are the guru\'s');
  },
  look() {
    const g = who('ashtavakra'); w.dev.waves = false;
    for (const [name, x] of [['west', 330], ['hut', 600], ['sage', 830], ['fire', 1010], ['gate', 1130], ['yard', 1560], ['east', 2300]] as const) { p.place(x, yard.floorY); w.camera.snap(p.cx, p.cy); step(50); w.camera.snap(p.cx, p.cy); step(1); snap(name, false); }
    ok(g.state.mood === 'sleepy', 'left alone, he meditates');
  },
};
run[process.argv[2]]();
console.log(`${process.argv[2]}: ${process.exitCode ? 'PROBLEMS' : 'ALL OK'} (${n} checks)`); process.exit();
