/** The boss list: `bash cine/run.sh arenas` goes straight to each of them, falls there and goes again; and draws the list → out/bosslist.png, and each arrival → out/arenas.png. */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { BOSSES } from '../src/level/bosses';
import { BossList } from '../src/ui/bossList';
import { drawHud } from '../src/ui/hud';
import { outfit } from '../src/character/warrior';
import { buildJungle } from '../src/level/jungle';
import { buildField } from '../src/level/field';
import { buildCoast } from '../src/level/coast';
import { buildShore } from '../src/level/shore';
import { buildRampart } from '../src/level/rampart';
import { setPlace } from '../src/render/places';

await pictures(); outfit.head = 'wanderer'; seed(4);
const LEVELS: Record<string, () => any> = { field: buildField, coast: buildCoast, shore: buildShore, rampart: buildRampart };
const w: any = new World(buildJungle()), p = w.player; let bad = 0; w.camera.viewW = 640; w.camera.viewH = 360;
const step = () => { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); };
const all = BOSSES.flatMap((g) => g.list), sheet: any = createCanvas(320 * 4, 180 * 3), sc = sheet.getContext('2d');
/** how long until he is up and fighting */
const meet = (name: string) => {
  let e: any, card = '';
  for (let i = 1; i <= 420; i++) { step(); if (w.areaTitleT > 0 && w.card) card = w.card.title; e = w.enemies.find((q: any) => q.name === name && !q.dead) ?? w.enemies.find((q: any) => q.isBoss && !q.dead); if (e?.engaged && !e.invuln && p.state !== 'dead') return { i, e, card, gap: Math.abs(e.cx - p.cx) }; }
  return { i: -1, e, card, gap: e ? Math.abs(e.cx - p.cx) : -1 };
};
for (const [n, b] of all.entries()) {
  setPlace(b.place); w.goTo(b, LEVELS[b.place]()); const a = meet(b.name), others = w.enemies.filter((q: any) => !q.dead && q !== a.e && (!w.works?.fight ? Math.abs(q.cx - p.cx) < 420 : q.cx > w.works.fight.def.x0 && q.cx < w.works.fight.def.x1 && Math.abs(q.feetY - w.works.fight.def.floor) < 150)).length;
  for (let i = 0; i < 40; i++) step();
  const cv: any = createCanvas(640, 360), c = cv.getContext('2d'); c.save(); w.camera.close(c, 1); (w.stage ?? w.back)?.drawBack(c, w.camera, 640, 360, 1 / 60); w.draw(c, 1); w.stage?.drawFront?.(c, w.camera, 640, 360); c.restore(); drawHud(c, w, 640, 360); sc.drawImage(cv, (n % 4) * 320, Math.floor(n / 4) * 180, 320, 180);
  p.used = { flask: 2 }; p.hp = 0; w.respawn(); const again = meet(b.name), full = p.hp > 0 && Object.keys(p.used).length === 0;
  const ok = a.i > 0 && again.i > 0 && a.gap < 600 && others === 0 && full && a.e.hp === a.e.maxHp;
  if (!ok) bad++;
  console.log(`${ok ? 'ok    ' : 'FAILED'} ${b.name}: fighting after ${(a.i / 60).toFixed(1)}s, ${a.gap | 0}px off, card "${a.card}", others near ${others}; after a fall ${(again.i / 60).toFixed(1)}s, ${again.gap | 0}px, full ${full}`);
}
// once he is beaten, a fall takes the hero to the fire and not back into an empty ring
for (const name of ['Chekavar', 'Rakhandar', 'Pattadhar']) {
  const b = all.find((q) => q.name === name)!; setPlace(b.place); w.goTo(b, LEVELS[b.place]()); const { e } = meet(name);
  for (let i = 0; i < 4 && !e.beaten; i++) { e.addPosture(w, 9999); for (let k = 0; k < 20; k++) step(); e.deathblow(w); for (let k = 0; k < 260; k++) { p.iframes = 9; step(); } }
  for (let k = 0; k < 200; k++) step(); w.respawn(); const at = Math.abs(p.cx - w.checkpoint.x) < 4, ok = e.beaten && at && !w.drill; if (!ok) bad++;
  console.log(`${ok ? 'ok    ' : 'FAILED'} ${name} beaten: he wakes at the fire`, e.beaten, at, !!w.drill);
}
fs.writeFileSync('out/arenas.png', sheet.toBuffer('image/png'));
{ let went = ''; const L: any = new BossList((b) => { went = b.name; }), cv: any = createCanvas(1280, 720), c = cv.getContext('2d'); c.scale(2, 2); L.start(); L.draw(c, 640, 360); (globalThis as any).window.innerWidth = 1280; (globalThis as any).window.innerHeight = 720;
  for (const q of [...L.cards]) { const B = BOSSES[q.col].list[q.row]; L.start(); L.tap((q.b.x + 20) * 2, (q.b.y + 10) * 2); input.poll(); L.step(); if (went !== B.name || L.open) { bad++; console.log('FAILED a click on', B.name, 'went to', went); } }
  L.start(); L.tap(10, 700); input.poll(); L.step(); if (!L.open) { bad++; console.log('FAILED a click beside closed it'); }
  L.draw(c, 640, 360); fs.writeFileSync('out/bosslist.png', cv.toBuffer('image/png')); }
console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
