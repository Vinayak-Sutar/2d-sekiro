/** Plays the guru's lessons with the buttons, the way a player would, well and badly; pictures them: out/lesson-*.png */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildJungle } from '../src/level/jungle';
import { outfit } from '../src/character/warrior';
import { Student } from '../src/enemies/student';
import { Dhalait } from '../src/enemies/dhalait';
import { COURSES } from '../src/story/lessons';
import { drawFrame } from './film';
import { T } from '../src/tuning';
import { TextPop } from '../src/render/fx';
import { Demo } from '../src/lesson/demo';
import { casts } from '../src/skills/cast';
import { HEROES } from '../src/ui/heroes';

await pictures(); outfit.head = 'wanderer';
const only = process.argv[2];
const ok = (v: unknown, s: string) => { if (!v) { console.error('FAILED:', s); process.exitCode = 1; } };
const W = 1280, H = 720, cv = createCanvas(W, H), c = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
const set = (a: string, on: boolean) => input.setTouch(a as never, on);
class Play {
  w: World; f = 0; log: string[] = [];
  constructor(n: number) { seed(n); input.releaseAllTouch(); this.w = new World(buildJungle()); this.step(40); }
  step(n = 1) { for (let i = 0; i < n; i++) { this.trace(); input.poll(); if (this.w.step()) input.tick(); this.w.time.update(1 / 60); this.f++; } }
  private was = '';
  /** TRACE=1: every change of anyone's state */
  private trace() { if (!process.env.TRACE) return; const l = this.w.lesson, p = this.w.player, e = l?.partner, s = `${l?.step1.id} ${l?.phase} n${l?.n} | ${p.state} | ${e?.state}`; if (s !== this.was) { this.was = s; console.log(this.f, s, 'dx', Math.round((e?.cx ?? 0) - p.cx), 'px', Math.round(p.cx), 'hp', Math.round(p.hp), 'post', Math.round(p.posture)); } }
  tap(a: string, n = 2) { set(a, true); this.step(n); set(a, false); this.step(1); }
  snap(n: string) { input.lastDevice = 'keyboard'; this.w.card = null; drawFrame(c, this.w, W, H, { hud: true }); fs.writeFileSync(`out/lesson-${n}.png`, cv.toBuffer('image/png')); }
  begin(course: string) { this.w.startLesson(course); ok(this.w.lesson, `${course} begins`); ok(!this.w.dev.waves, 'waves wait'); }
  get l() { return this.w.lesson!; }
  /** waits for the next card, reads it, puts it away; then the step he is on is being done */
  ready(shot = '') {
    let g = 0; while (this.w.lesson && !this.l.still && this.l.phase !== 'do' && g++ < 1500) this.step(); ok(g < 1500, 'the card comes');
    if (this.l?.still) {
      const w = this.w, id = this.l.step1.id, x = w.player.x, st = w.enemies.map((e) => `${e.state}${e.t}${e.x}`).join(), f = w.frame;
      if (this.l.t < 20) { this.tap('jump'); this.step(3); ok(this.l.still, `${id}: a press too soon does not put the card away`); }
      this.step(40); set('right', true); this.step(20); set('right', false);
      ok(w.player.x === x && w.frame === f && st === w.enemies.map((e) => `${e.state}${e.t}${e.x}`).join(), `${id}: the fight stands still`);
      if (shot) { let k = 0; while (!Object.values(this.l.demo!.lit).some((v) => v! >= 1) && k++ < 900) this.step(); ok(k < 900, `${id}: a button is pressed in the picture`); this.snap(shot); }
      this.tap('jump'); ok(!this.l.still, `${id}: a press puts it away`); this.step(4); ok(this.w.player.onGround, `${id}: and does nothing else`);
    }
    ok(this.l?.partner, 'a partner is there');
  }
  said = new Set<string>();
  hear() { for (const f of this.w.fx) if (f instanceof TextPop) this.said.add(f.text); }
  toward(d: number) { const e = this.l.partner!, dx = e.cx - this.w.player.cx, a = dx > 0 ? 'right' : 'left'; if (Math.abs(dx) > d || Math.sign(dx) !== this.w.player.facing) { set(a, true); this.step(2); set(a, false); return false; } return true; }
  /** Repeats `act` until this step is passed; false when it is not within `limit` frames. (An act that takes no time is given one, or it would never end.) */
  done(limit: number, act: () => void) { const at = this.l.at, g = this.f + limit; while (this.w.lesson && this.l.at === at && this.l.phase === 'do' && this.f < g) { const f = this.f; act(); if (this.f === f) this.step(); } const k = this.w.lesson && (this.l.phase !== 'do' || this.l.at !== at); return !!k; }
  // ── playing each step
  cut = () => { if (this.toward(44)) this.tap('attack', 3); this.step(6); };
  deflect = (lead = 5) => () => { const s = this.l.partner as Student; if (this.l.far(this.w)) { set('right', true); this.step(16); set('right', false); return; } if (s.state === 'broken') { this.cut(); return; } if (s.toHit === lead) this.tap('parry', 2); else this.step(); };
}
const run: Record<string, () => void> = {
  /** the whole course, done well; and what is around it afterwards */
  well() {
    const p = new Play(3), w = p.w; w.dev.waves = true; p.begin('sword'); let shot = false;
    p.ready('1-card-cut'); p.step(30); p.snap('2-cut'); ok(p.done(900, p.cut), 'three cuts'); p.step(20); p.snap('3-cut-done');
    p.ready('4-card-guard'); ok(p.l.step1.id === 'guard', 'guard next'); set('parry', true); p.step(24); p.snap('4-holding'); ok(p.done(900, () => p.step()), 'two blocks'); set('parry', false); p.snap('4-guard');
    p.ready('5-card-deflect'); ok(p.l.step1.id === 'deflect', 'deflect next');
    ok(p.done(1500, () => { if (!shot && p.l.lit) { shot = true; p.snap('5-now'); } p.deflect()(); }), 'three deflects'); ok(shot, 'the moment is shown'); p.step(20); p.snap('6-deflect');
    p.ready('7-card-finish'); ok(p.l.step1.id === 'finish', 'finish next'); let open = false;
    ok(p.done(1500, () => { if (!open && p.l.partner!.state === 'broken') { open = true; p.step(8); p.snap('7-open'); } p.deflect()(); }), 'the finish'); ok(open, 'he was broken'); p.step(30); p.snap('8-finish');
    ok(!p.l.partner!.dead, 'the student is alive');
    p.ready('9-card-thrust'); ok(p.l.step1.id === 'thrust' && p.l.partner instanceof Dhalait, 'the shield next'); p.step(40); p.snap('9-shield');
    ok(p.done(1500, () => { if (p.toward(48)) { set('attack', true); p.step(T.thrustHoldFrames + 6); set('attack', false); p.step(30); } }), 'the shield splits'); p.step(10); p.snap('10-split');
    let g = 0; while (w.lesson && p.l.phase !== 'end' && g++ < 1500) p.step(); p.step(60); p.snap('11-end'); while (w.lesson && g++ < 3000) p.step();
    ok(!w.lesson, 'the lesson ends'); ok(w.dev.waves, 'waves go on'); ok(!w.enemies.some((e) => e instanceof Student), 'the student is gone');
    w.player.place(w.level.yard!.left + 200, w.level.yard!.floorY); p.step(400); ok(w.enemies.length > 0, 'the yard fills again'); console.log('course in', (p.f / 60).toFixed(0), 's');
  },
  /** doing nothing and doing it wrong: never dead, always told, help comes back, still can be finished */
  badly() {
    const p = new Play(7), w = p.w; p.begin('sword'); p.ready(); p.step(600); ok(p.l.phase === 'do' && p.l.n === 0, 'he waits for a slow player'); p.done(900, p.cut);
    p.ready(); let low = 999; const said = p.said; const watch = () => { low = Math.min(low, w.player.hp); p.hear(); };
    /** guard held, but coming back out when told to */
    const back = () => { if (p.l.far(w)) { set('parry', false); set('right', true); p.step(16); set('right', false); } else { set('parry', true); p.step(); } watch(); };
    for (let i = 0; i < 2400; i++) { p.step(); watch(); } ok(w.player.state !== 'dead' && low >= 40, `never near death (${low.toFixed(0)})`); ok(p.l.phase === 'do', 'hits do not pass the guard step'); ok([...said].some((s) => s === 'Hold it up sooner'), 'told to guard');
    ok(p.l.far(w), 'by the teacher, he is shown the way back'); ok(p.l.partner!.state === 'stance', 'and no one swings at the air'); ok(p.l.task.startsWith('Step up'), 'in words too'); ok(p.done(1800, back), 'two blocks after all'); set('parry', false); p.ready(); said.clear();
    // a guard held, and taps far too early, are not deflects
    for (let i = 0; i < 700; i++) back(); set('parry', false); ok(p.l.n === 0, 'held guard does not count'); ok([...said].some((s) => s === 'Too early'), 'told he is early');
    ok(p.l.now !== undefined && (p.l as unknown as { helping: boolean }).helping, 'help is on');
    ok(p.done(2000, p.deflect(4)) , 'and still learns it');
    p.ready(); w.player.place(p.l.partner!.cx + 60, w.player.y + w.player.h); ok(p.done(2500, p.deflect()), 'finished from the other side'); ok(w.lesson, 'still at it');
    p.ready(); let worn = false; ok(!p.done(2600, () => { p.cut(); watch(); if ([...said].some((s) => s.startsWith('Not cuts'))) worn = true; if (worn && (p.l.partner as Dhalait).shield) p.f += 9999; }), 'chopping does not pass ' + p.l.n); ok(worn, 'told to thrust'); ok((p.l.partner as Dhalait).shield, 'another shield is fetched'); console.log('lowest health', low.toFixed(0));
  },
  /** speaking to him half way: go on, skip, enough; and in through the talk itself */
  talk() {
    const p = new Play(11), w = p.w, g = w.npcs[0]; w.clearFoes();
    const go = () => { let n = 0; w.player.place(g.x + 50, g.y); p.step(20); while (!w.talk && n++ < 60) { p.tap('up'); p.step(8); } ok(w.talk, 'he can be spoken to'); };
    const choose = (text: string) => { let n = 0; while (!w.talk?.asking && n++ < 200) { p.tap('jump'); p.step(6); } p.step(12); const i = w.talk!.answers.findIndex((a) => a.text === text); ok(i >= 0, text); for (let k = 0; k < i; k++) p.tap('down'); if (text === 'Teach me the sword') p.snap('t0'); p.tap('jump'); p.step(40); };
    go(); choose('Teach me the sword'); choose('From the beginning'); ok(w.lesson && !w.talk, 'taught by asking'); p.step(60); p.ready(); ok(p.done(900, p.cut), 'cuts straight after the talk, sword put away'); p.ready();
    go(); p.snap('t1'); choose('Go on with it'); ok(w.lesson && p.l.step1.id === 'guard' && p.l.phase === 'do', 'goes on'); go(); choose('Show me again'); ok(p.l.still && p.l.step1.id === 'guard', 'the card again'); p.ready(); go(); choose('Skip this part'); ok(p.l.step1.id === 'deflect', 'skips'); p.ready();
    go(); choose('Enough for today'); p.step(60); ok(!w.lesson && w.enemies.length === 0, 'stops, and the student goes'); go(); ok(!w.lesson, 'and can be asked again'); choose('Teach me the sword'); choose('Only the finish'); p.ready(); ok(p.done(1500, p.deflect()), 'one lesson alone'); 
    w.respawn(); ok(!w.lesson, 'a fresh start drops it');
  },
  /** the pictures: each really does its move, for both heroes, and leaves nothing behind; and a card can be skipped */
  cards() {
    for (const h of HEROES) for (const id of ['cut', 'guard', 'deflect', 'finish', 'thrust', 'spell']) {
      const before = casts.n, d = new Demo(id, h.look), in1 = d as unknown as { w: World }, seen = new Set<string>(); let rounds = 0, was = 0; const lit = new Set<string>();
      for (let i = 0; i < 900; i++) { d.step(); if (d.t < was) rounds++; was = d.t; const p = in1.w.player; seen.add(p.state); seen.add('foe ' + d.partner.state); if (p.atk) seen.add(p.atk.name); if (d.partner instanceof Dhalait && !d.partner.shield) seen.add('no shield'); if (p.posture > 1) seen.add('posture'); if (in1.w.projectiles.length || (p.state === 'skill')) seen.add('spell'); for (const [a, v] of Object.entries(d.lit)) if (v) lit.add(a); }
      const want: Record<string, string[]> = { cut: ['slash1', 'slash2', 'slash3', 'foe flinch'], guard: ['parry', 'posture'], deflect: ['parry', 'foe flinch'], finish: ['parry', 'foe broken', 'deathblow', 'foe down'], thrust: ['thrust', 'no shield'], spell: ['spell'] };
      for (const s of want[id]) ok(seen.has(s), `${h.look} ${id}: shows ${s} (${[...seen].join()})`);
      ok(!seen.has('hurt'), `${h.look} ${id}: he is never hit in it`); ok(rounds >= 1, `${id}: it goes round`);
      ok(casts.n === before, 'no spell is counted'); const step = (COURSES[id] ?? COURSES.sword).steps.find((q) => q.id === id)!; for (const a of step.card.keys) ok(lit.has(a), `${id}: ${a} lights up`);
    }
    { const t0 = performance.now(), d = new Demo('finish', HEROES[0].look), t1 = performance.now(); let worst = 0; for (let i = 0; i < 600; i++) { const a = performance.now(); d.step(); worst = Math.max(worst, performance.now() - a); } console.log(`picture at cost: ${(t1 - t0).toFixed(1)} ms to make, ${((performance.now() - t1) / 600).toFixed(2)} ms a step, worst ${worst.toFixed(1)}`); }
    ok(!input.held('attack') && !input.held('parry'), "the player's own buttons are untouched");
    const p = new Play(5); p.begin('sword'); p.step(50); p.tap('dash'); ok(p.l.still && p.l.step1.id === 'guard', 'dash skips a card'); p.step(40); p.l.tap(); p.step(2); ok(p.l.phase === 'do', 'a tap on the glass puts it away');
    const t = new Play(6); t.begin('deflect'); t.step(80); t.w.respawn(); ok(!t.w.lesson, 'dropped'); t.step(30); ok(t.w.frame > 30, 'the world goes on');
  },
  /** the attack button mashed at every speed is always cuts; held, from any cut of the three, it is a thrust */
  mash() {
    for (const on of [1, 2, 3, 4, 5, 6]) for (const off of [2, 3, 4, 5, 7, 9]) { const p = new Play(on * 10 + off), names = new Set<string>(); p.w.clearFoes(); p.w.player.place(500, p.w.player.y + p.w.player.h); p.step(30);
      for (let i = 0; i < 240; i++) { const k = i % (on + off); set('attack', k < on); p.step(); if (p.w.player.state === 'attack') names.add(p.w.player.atk!.name); }
      ok(!names.has('thrust'), `mashing ${on} on ${off} off gives a thrust`); ok(names.has('slash3'), `mashing ${on}/${off} reaches the third cut`); }
    for (const cuts of [0, 1, 2]) { const p = new Play(60 + cuts); p.w.clearFoes(); p.step(30); for (let i = 0; i < cuts; i++) { p.tap('attack', 3); p.step(20); } let got = false; set('attack', true); for (let i = 0; i < 60; i++) { p.step(); got ||= p.w.player.atk?.name === 'thrust'; } set('attack', false); ok(got, `held after ${cuts} cuts is a thrust`); }
  },
  spell() {
    const p = new Play(13), w = p.w; p.begin('spell'); p.ready('12-card-spell'); w.player.chakra = 0; let k = 0;
    ok(p.done(2500, () => { const e = p.l.partner!; if (Math.abs(e.cx - w.player.cx) < 90) { set('left', true); p.step(30); set('left', false); set('right', true); p.step(2); set('right', false); } p.tap(k++ % 2 ? 's2' : 's1'); if (k === 1) { p.step(20); p.snap('12-spell'); } p.step(90); }), 'two spells'); ok(!p.l.partner!.dead, 'the student lives through it');
    let g = 0; while (w.lesson && g++ < 2500) p.step(); ok(!w.lesson, 'over'); ok(COURSES.spell.steps.length === 1, 'one step');
  },
};
run[only]();
console.log(only, process.exitCode ? 'PROBLEMS' : 'ALL OK'); process.exit();
