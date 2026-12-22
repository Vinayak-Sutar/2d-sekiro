import type { Eye, Set, Shot } from './director';
import type { SpawnType } from '../src/level/level01';
import { TILE } from '../src/physics/tilemap';
import { assign } from '../src/skills/slots';
import { easeInOut, lerp } from '../src/core/math';
import { bars, curtain, ramp, shout, whisper } from './words';
import { title } from './title';

/**
 * The trailer. The music runs at 100 beats a minute, so a beat is 0.6 s and a bar 2.4 s, and every cut falls on one.
 * Seeds were chosen with scan.ts. Change a shot here, then: bash cine/run.sh shoot <id> sheet
 */
const BEAT = 0.6, BAR = 2.4;
const mid = (z: number, dy = 58, z2 = z, over = 2.4): Shot['cam'] => (t, s) => ({ x: (s.px + s.ex) / 2, y: s.py - dy, z: lerp(z, z2, Math.min(1, t / over)) });
/** the same, but held to the foe's ground, so a leap goes up the picture instead of taking the picture with it */
const low = (z: number, dy = 80, z2 = z, over = 2.4): Shot['cam'] => (t, s) => ({ x: (s.px + s.ex) / 2, y: s.ey - dy, z: lerp(z, z2, Math.min(1, t / over)) });
const him = (z: number, dy = 40, z2 = z, over = 2.4, dx = 0): Shot['cam'] => (t, s): Eye => ({ x: s.px + dx, y: s.py - dy, z: lerp(z, z2, easeInOut(Math.min(1, t / over))) });
/** the same fight scan.ts watched: he swings every `n` steps when close, and finishes whoever is broken */
const fight = (foe: SpawnType, n: number) => ({
  setup: ({ w }: Set) => { w.spawnFoe(foe); w.player.keepReady = true; },
  play: ({ f, foe: e, w, press }: Set) => { if (!e) return; if (e.state === 'broken') { if (f % 8 === 0) press('attack'); } else if (n && f % n === 0 && Math.abs(e.cx - w.player.cx) < 70) press('attack'); },
});
const boss = (n: number) => ({ setup: ({ w }: Set) => { w.player.place(w.enemies[0].cx - 200, w.player.y + w.player.h); w.player.keepReady = true; }, play: fight('padati', n).play });
/** foes put where the picture wants them */
const crowd = (s: Set, ...at: [SpawnType, number][]) => { for (const [type, dx] of at) { s.w.spawnFoe(type); const e = s.w.enemies[s.w.enemies.length - 1]; e.x = e.px = s.w.player.cx + dx - e.w / 2; } };
const cast = (a: 's1' | 's2' | 's3' | 's4' | 't1' | 't2' | 't3' | 't4', at: number, ...foes: [SpawnType, number][]) => ({
  solve: false,
  setup: (s: Set) => { s.w.dev.chakra = s.w.dev.stock = s.w.dev.health = true; crowd(s, ...foes); },
  play: ({ f, press }: Set) => { if (f === at) press(a); },
});
/** lightning behind the temple */
const storm = (w: Set['w'], k = 1) => { const s = w.stage as unknown as { flash?: number }; if (s) s.flash = k; };
const strip = (c: Parameters<NonNullable<Shot['over']>>[0]) => bars(c, 38);

export const SHOTS: Shot[] = [
  // ── before anything: one clash
  { id: 'a0', secs: BAR, place: 'jungle', seed: 1, from: 106, ...fight('ronin', 50), speed: (t) => (t < 0.55 ? 0.42 : 0.12), cam: mid(3.1, 34, 3.5), ease: 1,
    over(c, t) { strip(c); curtain(c, 1 - ramp(t, 0, 0.35)); if (t > 1.95) curtain(c, 1); } },
  // ── quiet
  { id: 'a1', secs: BAR * 2, place: 'shore', level: 'shore', from: 24, solve: false, setup: ({ w }) => { w.enemies = []; w.player.place(430, w.player.y + w.player.h); }, play: ({ press }) => press('right', 4), speed: () => 0.42,
    cam: (t, s) => ({ x: s.px + 60, y: s.py - 128, z: 1.0 + 0.012 * t }), over(c, t) { strip(c); curtain(c, 1 - ramp(t, 0, 0.9)); whisper(c, t, 0.7, 2.6, 'one blade', 150); whisper(c, t, 2.7, 4.7, 'one breath', 150); } },
  { id: 'a2', secs: BAR, place: 'rampart', from: 90, solve: false, setup: ({ w }) => { w.player.keepReady = true; }, play: ({ w, f }) => { if (f === 92 || f === 101 || f === 150) storm(w); }, speed: () => 0.7, cam: him(1.3, 84, 1.42, 2.4, 30), ease: 1,
    over(c, t) { strip(c); curtain(c, 0.85 * (1 - ramp(t, 0, 0.3)), '#dfe6ff'); whisper(c, t, 0.4, 2.35, 'one moment to answer', 118); } },
  { id: 'a3', secs: BAR, place: 'rampart', seed: 1, from: 110, ...fight('gada', 60), speed: () => 0.232, cam: mid(1.9, 54, 2.3), ease: 1, over: (c) => strip(c) },
  // ── the sword
  { id: 'b1', secs: BAR, place: 'rampart', seed: 1, from: 143, ...fight('gada', 60), cam: mid(1.95, 56), over(c, t) { curtain(c, 0.9 * (1 - ramp(t, 0, 0.14)), '#fff3d6'); strip(c); shout(c, t, 0.06, 'Deflect'); } },
  { id: 'b2', secs: BAR, place: 'canopy', level: 'canopy', from: 48, solve: false,
    setup: ({ w }) => { w.enemies = []; w.level.signs.length = 0; w.player.place(27 * TILE, 58 * TILE); },
    play({ w, f, press, mem }) {
      const p = w.player; press('right', 4);
      const edges = [32.6, 38.2, 44.2, 61], e = edges.find((q) => q * TILE > p.cx) ?? 99;
      if (p.onGround && e * TILE - p.cx < 14 && f > (mem.at ?? 0) + 8) { press('jump', 16); mem.at = f; mem.two = 0; }
      if (!p.onGround && !mem.two && p.vy > -60 && f > mem.at + 14) { press('jump', 12); mem.two = 1; }
    }, cam: him(1.85, 34, 1.85, 1, 34), over(c, t) { strip(c); shout(c, t, 0.06, 'Climb', 1); } },
  { id: 'b3', secs: BAR, place: 'canopy', level: 'canopy', from: 4, solve: false, setup: ({ w }) => { w.enemies = []; w.level.signs.length = 0; w.player.place(42.4 * TILE, 29 * TILE); },
    play({ w, f, press }) { const p = w.player; if (f < 22) press('right', 3); if (f === 12) press('jump', 14); if (f > 24 && f < 60 && f % 6 === 0 && p.hookTarget && p.state === 'normal') press('hook'); if (f > 50) press('right', 3); },
    speed: () => 0.68, cam: him(1.8, 34, 1.8, 1, 16), over: (c) => strip(c) },
  { id: 'b4', secs: BAR, place: 'jungle', seed: 3, from: 6, setup: ({ w }) => { w.spawnFoe('dhalait'); w.player.keepReady = true; }, play({ w, f, foe, press, mem }) { if (!foe) return; const d = foe.cx - w.player.cx; if (!mem.go && d > 62) press('right', 2); else if (!mem.go) { mem.go = f; press('attack', 46); } else if (f > mem.go + 74 && f % 16 === 0) press('attack'); }, cam: mid(2.3, 46), over(c, t) { strip(c); shout(c, t, 0.06, 'Pierce'); } },
  { id: 'b5', secs: BAR, place: 'court', seed: 3, from: 84, ...fight('spear', 0), speed: (t) => (t < 0.55 ? 1 : t < 1.5 ? 0.5 : 0.8), cam: mid(2.2, 46), over(c, t) { strip(c); shout(c, t, 0.36, 'Counter', 1); } },
  { id: 'b6', secs: BAR, place: 'jungle', seed: 3, from: 232, ...fight('kagero', 60), speed: () => 0.72, cam: low(1.6, 74), over: (c) => strip(c) },
  { id: 'b7', secs: BAR * 2, place: 'court', seed: 3, from: 462, ...fight('dvarapala', 60), speed: (t) => (t < 0.5 ? 0.9 : t < 1.9 ? 0.55 : 0.32), cam: mid(1.9, 50, 2.4, 4), over(c, t) { strip(c); shout(c, t, 0.1, 'Break'); shout(c, t, 1.8, 'Finish', 1, 1.7); curtain(c, ramp(t, 4.35, 4.75)); } },
  // ── the spells
  { id: 'c1', secs: BAR, place: 'court', from: 16, ...cast('s2', 1, ['padati', 230], ['padati', 268], ['spear', 300]), speed: () => 0.34, cam: him(2.15, 58, 1.8, 2.4, 14), ease: 1, over(c, t) { strip(c); curtain(c, 1 - ramp(t, 0, 0.35)); } },
  { id: 'c2', secs: BAR, place: 'court', from: 62, ...cast('s2', 1, ['padati', 230], ['padati', 268], ['spear', 300]), speed: (t) => (t < 0.7 ? 0.9 : t < 1.4 ? 0.45 : 0.9), cam: (t, s) => ({ x: s.px + lerp(40, 190, Math.min(1, t / 0.7)), y: s.py - 66, z: 1.55 }), over(c, t) { strip(c); shout(c, t, 0.3, 'Burn', -1, 1.3); } },
  { id: 'c3', secs: BAR, place: 'shore', from: 10, ...cast('s4', 1, ['padati', 100], ['padati', 150]), play({ f, w, press }) { if (f === 1) press('s4'); if (f > 74 && f < 112 && w.enemies[0] && w.enemies[0].cx - w.player.cx > 34) press('right', 2); if (f > 88 && f % 14 === 0) press('attack'); }, cam: him(1.9, 52, 1.9, 1, 62), over(c, t) { strip(c); shout(c, t, 0.3, 'Freeze', -1, 1.15, '#3f9ec9'); } },
  { id: 'c4', secs: BEAT * 2, place: 'jungle', from: 14, ...cast('s3', 1, ['padati', 110], ['spear', 160]), cam: him(1.9, 52, 1.9, 1, 70), over(c, t) { strip(c); shout(c, t, 0.06, 'Bind', -1, 1.15, '#4f8f3a'); } },
  { id: 'c5', secs: BEAT * 2, place: 'rampart', from: 8, ...cast('s1', 1, ['padati', 120], ['padati', 160]), setup: (s) => { assign(0, 'levitate'); s.w.dev.chakra = s.w.dev.health = true; crowd(s, ['padati', 120], ['padati', 160]); }, cam: him(1.8, 58, 1.8, 1, 70), over(c, t) { strip(c); shout(c, t, 0.06, 'Lift', -1, 1.15, '#7a5cc4'); } },
  { id: 'c6', secs: BEAT * 2, place: 'court', from: 34, solve: false, setup: (s) => { s.w.dev.stock = s.w.dev.health = true; crowd(s, ['padati', 150], ['padati', 190]); }, play({ f, press }) { if (f === 1) press('t4', 3); }, cam: him(1.7, 58, 1.7, 1, 80), over: (c) => strip(c) },
  { id: 'c7', secs: BEAT * 2, place: 'jungle', from: 6, ...cast('t1', 1, ['padati', 130]), cam: him(2.1, 48, 2.1, 1, 60), over: (c) => strip(c) },
  { id: 'c8', secs: BAR, place: 'jungle', from: 40, ...cast('t2', 1, ['gada', 185]), cam: (t, s) => ({ x: lerp(s.px + 24, s.ex - 30, easeInOut(ramp(t, 0.3, 0.9))), y: s.py - 44, z: 2.3 }), over: (c) => strip(c) },
  // ── the teacher
  { id: 'd1', secs: BAR * 4, place: 'jungle', people: true, solve: false, setup: ({ w }) => { const g = w.npcs[0]; w.player.place(g.x + 190, g.y); g.state.mood = 'sleepy'; w.shrines = []; },
    play({ w, f, press, mem }) { const g = w.npcs[0]; if (!w.talk && !mem.met && w.player.cx - g.x > 58 && f > 60) press('left', 2); else if (!mem.met && f > 196) { mem.met = f; press('up', 2); } if (mem.met && (f === mem.met + 150)) press('jump', 3); },
    cam: (t, s) => (s.w.talk ? null : { x: s.w.npcs[0].x + 34, y: s.w.npcs[0].y - 40, z: 2.2 }), over(c, t, s) { if (!s.w.talk) strip(c); curtain(c, ramp(t, 9.3, 9.6)); } },
  // ── what waits
  { id: 'e1', secs: BAR, place: 'shore', level: 'shore', seed: 1, from: 0, ...boss(70), speed: () => 0.62, cam: (t, s) => ({ x: s.ex - 34, y: s.ey - 84, z: lerp(1.35, 1.65, t / 2.4) }), ease: 1, over(c, t) { strip(c); curtain(c, 1 - ramp(t, 0, 0.3)); } },
  { id: 'e2', secs: BAR, place: 'shore', level: 'shore', seed: 1, from: 294, ...boss(70), cam: mid(1.75, 62), over: (c) => strip(c) },
  { id: 'e3', secs: BAR, place: 'rampart', level: 'rampart', seed: 1, from: 0, ...boss(70), speed: () => 0.6, cam: (t, s) => ({ x: s.ex - 26, y: s.ey - 76, z: lerp(1.6, 2.0, t / 2.4) }), ease: 1, over: (c) => strip(c) },
  { id: 'e4', secs: BAR, place: 'rampart', level: 'rampart', seed: 1, from: 372, ...boss(70), speed: (t) => (t < 0.5 ? 1 : 0.62), cam: low(1.5, 82), over: (c) => strip(c) },
  { id: 'e5', secs: BAR, place: 'court', seed: 3, from: 88, ...fight('dvarapala', 60), cam: mid(1.9, 52), over: (c) => strip(c) },
  { id: 'e6', secs: BEAT * 2, place: 'jungle', seed: 4, from: 460, ...fight('kagero', 60), cam: mid(2.3, 44), over: (c) => strip(c) },
  { id: 'e7', secs: BEAT, place: 'court', seed: 1, from: 279, ...fight('gada', 60), cam: mid(2.2, 50), over: (c) => strip(c) },
  { id: 'e8', secs: BEAT, place: 'rampart', seed: 1, from: 186, ...fight('ronin', 50), cam: mid(2.4, 44), over: (c) => strip(c) },
  { id: 'e9', secs: BAR * 2, place: 'rampart', level: 'rampart', seed: 3, from: 112, ...boss(45), setup: (s) => { boss(45).setup(s); s.w.enemies[0].posture = s.w.enemies[0].postureMax * 0.9; }, speed: (t) => (t < 0.45 ? 0.9 : t < 1.5 ? 0.6 : t < 2.4 ? 0.8 : 0.3), cam: low(1.6, 66, 1.95, 4), over(c, t) { strip(c); curtain(c, ramp(t, 4.45, 4.8), '#fff3d6'); } },
  // ── its name
  { id: 'z', secs: BAR * 3.5, place: 'jungle', solve: false, speed: () => 0, over: (c, t) => title(c, t) },
];
