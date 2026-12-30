import { drawCounterPrompt } from './ui/perilCue';
import { T } from './tuning';
import { Rect, Vec, clamp, lerp, overlap, pointInRect, rand } from './core/math';
import { Camera } from './core/camera';
import { sfx } from './core/audio';
import { input } from './core/input';
import { TileMap } from './physics/tilemap';
import { Hitbox } from './combat/hitbox';
import { TimeCtl } from './combat/hitstop';
import { enemyHitsPlayer, playerHitsEnemy } from './combat/damage';
import { Particles } from './render/particles';
import { Effect, Ring, TextPop } from './render/fx';
import { setBoil } from './render/inkBrush';
import { LevelRenderer } from './render/levelRenderer';
import type { StageArt } from './render/stage';
import { paintPlace, place } from './render/places';
import { Player } from './player/player';
import { Enemy } from './enemies/enemy';
import { Projectile } from './enemies/projectile';
import { JadeSentinel } from './enemies/jadeSentinel';
import { Kagero } from './enemies/kagero';
import { LevelDef, AreaDef, EntitySpawn, SpawnType } from './level/level01';
import { RestFire } from './level/checkpoint';
import { Anchor, anchorState } from './player/grapple';
import { spawnEntity } from './level/spawner';
import { Loot, Purse } from './level/loot';
import { CanopyBack } from './render/canopyArt';
import { CastleBack } from './render/castleArt';
import { FieldBack } from './render/fieldArt';
import { CoastBack } from './coast/back';
import type { Works } from './level/works';
import type { BossStop } from './level/bosses';
import { Battle } from './battle/battle';
import { drawSoldier } from './battle/sketch';
import { Npc } from './npc/npc';
import { PEOPLE } from './npc/people';
import { Talk } from './npc/talk';
import { drawLessonCue } from './ui/lessonBox';
import { Lesson } from './lesson/lesson';
import { COURSES } from './story/lessons';

export const DT = 1 / 60;

/** Anything that updates/draws in world space and decides its own lifetime (e.g. ripple waves). */
export interface Actor {
  update(w: World): boolean;
  draw(ctx: CanvasRenderingContext2D): void;
  /** smoke: nothing can be seen through this circle */
  veil?: { x: number; y: number; r: number };
  /** the wind passes through this box */
  gust?(w: World, box: Rect, dir: number): void;
}

/** What is painted behind a level that is not a stage. */
export interface Backdrop { drawBack(ctx: CanvasRenderingContext2D, cam: Camera, viewW: number, viewH: number, dt: number): void;
  /** a wall close behind him, moving with the level: drawn in the level's own space, before its tiles */
  drawWall?(ctx: CanvasRenderingContext2D, v: Rect, zoom: number): void;
}

export class World {
  level!: LevelDef;
  map!: TileMap;
  player: Player;
  enemies: Enemy[] = [];
  /** a battle (src/battle): the men on his side, and what runs it */
  allies: Enemy[] = [];
  battle: Battle | null = null;
  /** the level's moving parts (src/coast) */
  works: Works | null = null;
  /** the ally whose turn it is: what he swings is meant for soldiers only */
  swinging: Enemy | null = null;
  projectiles: Projectile[] = [];
  actors: Actor[] = [];
  fx: Effect[] = [];
  particles = new Particles();
  hitboxes: Hitbox[] = [];
  lastHitboxes: Hitbox[] = [];
  camera = new Camera();
  time = new TimeCtl();
  levelR!: LevelRenderer;
  stage: StageArt | null = null;
  /** the sky of a tile level */
  back: Backdrop | null = null;
  /** pran, gold and relics: kept from level to level */
  purse = new Purse();
  loot!: Loot;
  /** title screen: the place without the people */
  bare = false;
  /** filming: no bars or marks over anyone's head */
  clean = false;
  private quietT = 0;
  /** which of the arena's waves is being fought */
  private wave = 0;
  /** testing switches (ui/dev): chakra, health and tools that never run out, and whether the waves come */
  dev = { chakra: false, health: false, stock: false, waves: true };
  /** foes put here by hand; those still standing when the player dies are put back */
  private bench: { s: EntitySpawn; e: Enemy }[] = [];
  shrines!: RestFire[];
  /** people, the conversation being had with one of them, and what they may have heard about him */
  npcs: Npc[] = [];
  talk: Talk | null = null;
  /** being taught something by one of them (src/lesson) */
  lesson: Lesson | null = null;
  readonly tally = { deaths: 0, wins: 0 };
  anchors!: Anchor[];
  private hookLook = 0;
  /** held up or down while he stands (or sits) still: the view goes there, so he can see where he is about to go */
  private gazeT = 0; gaze = 0;
  checkpoint!: Vec;
  frame = 0;

  flashColor = '#fff';
  flashA = 0;

  boss: JadeSentinel | null = null;
  bossActive = false;
  bossDefeated = false;
  /** Kagerō, the dojo mini-boss (stays down once beaten). */
  duel: Kagero | null = null;
  duelDefeated = false;
  victoryT = 0;

  area: AreaDef | null = null;
  card: { title: string; sub: string } | null = null;
  areaTitleT = 0;
  private visited = new Set<string>();
  /** chosen from the boss list: he is put in front of this one, and again each time he falls, until he has won */
  private drill: BossStop | null = null;

  constructor(level: LevelDef) {
    this.player = new Player(level.spawn.x, level.spawn.y);
    this.load(level);
  }

  /** Put him in this level, at its start, with everything in it new. What he carries (the purse) he keeps. */
  load(level: LevelDef) {
    if (level.yard || this.level?.yard) this.dev.waves = !level.yard; // (in a training ground no one comes until the drum is beaten)
    this.level = level; this.drill = null;
    this.map = level.map;
    this.levelR = new LevelRenderer(this.map, level.theme ?? 'temple', level.hide);
    this.stage = null;
    this.back = !level.stage && level.theme === 'jungle' ? new CanopyBack(this.map.pxH) : level.theme === 'castle' ? new CastleBack(level) : level.theme === 'field' ? new FieldBack(level, () => this.battle) : level.theme === 'coast' ? new CoastBack(level) : null;
    this.paintPlace();
    this.particles = new Particles();
    this.particles.solid = (x, y) => this.map.solidAt(x, y);
    this.battle = level.battle ? new Battle(this, level.battle) : null;
    this.works = level.works?.(this) ?? null;
    if (this.battle) this.dev.waves = true; // (a field cleared by hand somewhere else does not empty this one)
    this.enemies = []; this.allies = []; this.projectiles = []; this.actors = []; this.fx = []; this.hitboxes = []; this.lastHitboxes = [];
    this.bench = []; this.wave = 0; this.hookLook = 0; this.gazeT = this.gaze = 0; this.quietT = 0;
    this.boss = null; this.bossActive = false; this.bossDefeated = false; this.duel = null; this.duelDefeated = false; this.victoryT = 0;
    this.area = null; this.card = null; this.areaTitleT = 0; this.visited = new Set();
    this.anchors = level.anchors.map((a) => new Anchor(a.x, a.y, this.map));
    this.shrines = level.shrines.map((s) => new RestFire(s.x, s.y));
    if (this.shrines[0]) this.shrines[0].lit = true;
    this.npcs = (level.npcs ?? []).map((n) => new Npc(PEOPLE[n.id], n));
    this.talk = null; this.dropLesson(); this.camera.focus = null;
    this.checkpoint = this.shrines[0]?.seat ?? { ...level.spawn };
    this.loot = new Loot(level.id ?? 'level', level.loot ?? [], this.purse);
    const p = this.player;
    if (p.state !== 'normal') p.setState('normal');
    p.hp = p.hpGhost = T.maxHp; p.ail.clear();
    p.place(level.spawn.x, level.spawn.y);
    p.lastSafe = { x: p.x, y: p.y };
    this.spawnEnemies();
    this.pickRoom();
    this.camera.snap(p.cx, p.cy);
  }

  /** Straight to a boss (ui/bossList). */
  goTo(b: BossStop, level: LevelDef) {
    this.load(level); this.drill = b;
    for (const a of level.areas) this.visited.add(a.title); // (it is his name that comes up, not the place's)
    this.face();
  }
  private face() {
    if (!this.drill) return; const p = this.player;
    if (!this.drill.enter(this)) { this.drill = null; return; }
    p.hp = p.hpGhost = T.maxHp; p.ail.clear(); p.chakra = T.maxChakra; p.used = {}; p.lastSafe = { x: p.x, y: p.y };
    this.projectiles = []; this.pickRoom(); this.camera.snap(p.cx, p.cy);
  }

  /** Put up the chosen backdrop (see render/places). */
  paintPlace() {
    if (!this.level.stage) return;
    this.stage = paintPlace(this.level.stage);
    if (!this.level.yard) this.level.areas[0].title = place().title;
  }

  private spawnEnemies() {
    this.enemies = [];
    this.boss = null;
    this.duel = null;
    if (this.battle && this.dev.waves) { this.battle.muster(); return; }
    const waves = this.level.waves;
    if (waves && !this.dev.waves) {
      const again = this.bench.filter((b) => !b.e.dead);
      this.bench = [];
      for (const b of again) this.admit(b.s);
      return;
    }
    for (const s of waves ? [...this.level.entities, ...waves[Math.max(0, this.wave) % waves.length]] : this.level.entities) {
      if (s.type === 'sentinel' && this.bossDefeated) continue;
      if (s.type === 'kagero' && this.duelDefeated) continue;
      const e = spawnEntity(s, this);
      if (e instanceof JadeSentinel) this.boss = e;
      if (e instanceof Kagero) this.duel = e;
      this.enemies.push(e);
    }
    this.works?.reset();
  }

  private admit(s: EntitySpawn): Enemy {
    const e = spawnEntity(s, this);
    if (e instanceof Kagero) { this.duel = e; this.duelDefeated = false; }
    if (e instanceof JadeSentinel) { // no gate to wake him here: he wakes as he arrives
      this.boss = e;
      this.bossActive = true; this.bossDefeated = false;
      e.wake();
    }
    this.enemies.push(e);
    this.bench.push({ s, e });
    return e;
  }

  /** Put a foe in the arena by hand, a few steps in front of the player. The waves stop, and their foes leave. */
  spawnFoe(type: SpawnType) {
    if (this.dev.waves) this.clearFoes();
    const p = this.player, st = this.level.yard ?? this.level.stage ?? { left: 0, right: this.map.pxW, floorY: p.y + p.h };
    const lo = st.left + (this.level.yard ? 110 : 40), hi = st.right - 40;
    const room = (d: number) => (d > 0 ? hi - p.cx : p.cx - lo);
    const dir = room(p.facing) >= 110 ? p.facing : -p.facing;
    // clear of whoever is already there: the nearest free spot, further out first
    const free = (x: number) => this.enemies.every((e) => e.dead || Math.abs(e.cx - x) > 34);
    let x = clamp(p.cx + dir * 150, lo, hi);
    for (let i = 0; i < 24 && !free(x); i++) {
      const k = Math.ceil((i + 1) / 2) * 38 * (i % 2 ? -1 : 1), at = p.cx + dir * 150 + dir * k;
      if (at >= lo && at <= hi && Math.abs(at - p.cx) > 70) x = at;
    }
    // the two that hang in the air, the rest on the ground
    const y = st.floorY - (type === 'archer' ? 80 : type === 'bat' ? 120 : type === 'chhatri' ? 74 : type === 'lantern' ? 60 : 0);
    const e = this.admit({ type, x, y, facing: x < p.cx ? 1 : -1 });
    this.particles.dust(x, e.feetY, 10);
  }

  /** Empty the arena and keep it empty. */
  clearFoes() {
    this.dev.waves = false;
    this.enemies = []; this.allies = [];
    this.projectiles = [];
    this.bench = [];
    this.boss = this.duel = null;
    this.bossActive = false;
  }

  setWaves(on: boolean) {
    this.clearFoes();
    this.dev.waves = on;
    if (on) { this.spawnEnemies(); if (!this.battle) this.walkIn(); }
  }

  addHitbox(hb: Hitbox) { if (this.swinging) hb.team = 'melee'; this.hitboxes.push(hb); }

  screenFlash(color: string, a: number) {
    if (a >= this.flashA) { this.flashColor = color; this.flashA = a; }
  }

  /** One fixed 60 Hz simulation step. Returns false while frozen by hitstop. */
  step(): boolean {
    if (this.lesson?.still && !this.talk) { this.lesson.step(this); this.card = null; return true; } // (a card is being read: nothing moves)
    if (this.time.hitstop > 0) {
      this.time.hitstop--;
      this.camera.updateShake(DT);
      return false;
    }
    this.frame++;
    setBoil(Math.floor(this.frame / T.boilFrames));
    this.hitboxes = [];

    this.unlimited();
    if (this.talk) { if (!this.talk.step(this)) this.endTalk(); } else if (this.lesson && !this.lesson.step(this)) this.lesson = null;
    this.battle?.hands();
    this.works?.before();
    this.player.update(this);
    for (const n of this.npcs) n.update(this);
    if (this.battle && this.dev.waves && !this.talk) this.battle.step();
    else if (!this.talk) for (const e of this.enemies) e.update(this); // (no one interrupts a lesson)
    for (const p of this.projectiles) p.update(this);
    const acting = this.acting = this.actors;
    this.actors = []; // (one may leave another behind it: a ball, its smoke)
    this.actors = [...acting.filter((a) => a.update(this)), ...this.actors];
    this.keepYard();
    this.works?.step();
    this.resolveHits();
    this.loot.update(this, DT);
    this.purse.tick();
    this.unlimited();
    this.lastHitboxes = this.hitboxes;

    for (const e of this.enemies) if (e.removed && e.dead && (e.credit || !this.battle)) this.tally.wins++;
    this.enemies = this.enemies.filter((e) => !e.removed);
    this.projectiles = this.projectiles.filter((p) => !p.dead);
    this.fx = this.fx.filter((f) => f.update(DT));
    this.particles.update(DT);
    for (const s of this.shrines) s.update(this);

    this.ambient();
    this.checkBoss();
    this.checkRematch();
    this.checkArea();
    if (this.victoryT > 0) this.victoryT++;

    this.pickRoom();
    const p = this.player;
    // a hook ring in reach pulls the view toward it, so a target is never off-screen
    const ring = p.state === 'grapple' && p.hook ? p.hook.a : this.works?.room ? null : p.hookTarget; // (not in the middle of a fight: the picture stays on the two of them)
    this.hookLook += ((ring ? Math.min(0, ring.y - p.cy) * 0.45 : 0) - this.hookLook) * 0.08;
    const dir = (input.held('down') ? 1 : 0) - (input.held('up') ? 1 : 0), rests = p.state === 'normal' && p.flourish <= 0 && !input.moveX() && Math.abs(p.vx) < 24 && !this.talk && !this.battle?.scene;
    const looks = dir && rests && ((p.onGround && !p.wet) || (p.clinging && dir < 0));
    this.gazeT = looks ? (Math.sign(this.gazeT) === dir ? this.gazeT + dir : dir) : 0;
    const to = Math.abs(this.gazeT) > T.gazeWait ? (dir < 0 ? -T.gazeUp : T.gazeDown) : 0;
    this.gaze += (to - this.gaze) * (to ? 0.075 : 0.16); if (!to && Math.abs(this.gaze) < 0.4) this.gaze = 0;
    this.camera.follow(this.battle?.scene?.eye ?? p.cx, p.cy + this.hookLook + this.gaze, p.facing, p.vx, p.vy, DT);
    this.camera.updateFocus();
    this.camera.updateShake(DT);
    this.flashA = Math.max(0, this.flashA - DT * 2.4);
    return true;
  }

  private unlimited() {
    const p = this.player;
    if (this.dev.stock) p.used = {};
    if (this.dev.chakra) p.chakra = p.chakraGhost = T.maxChakra;
    if (this.dev.health && p.state !== 'dead') p.hp = T.maxHp;
  }

  /** everything of its own that is having its turn this step (`actors` is being filled again meanwhile) */
  acting: Actor[] = [];

  /** Is there smoke between these two places, or round either of them? */
  veiled(a: Vec, b: Vec): boolean {
    for (const { veil: v } of this.actors) {
      if (!v || v.r <= 0) continue;
      const dx = b.x - a.x, dy = b.y - a.y, k = clamp(((v.x - a.x) * dx + (v.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      if (Math.hypot(a.x + dx * k - v.x, a.y + dy * k - v.y) < v.r * 0.85) return true;
    }
    return false;
  }

  /** He stands outside the training ground: nobody may touch him there. (A lesson brings its own partner to the teacher.) */
  get truce(): boolean { const y = this.level.yard; return !!y && !this.lesson && this.player.cx < y.left; }
  /** steps since he walked out of it while someone was still there to fight; -1 when he has not */
  private leftT = -1;
  /** Foes keep to the training ground, and go home a moment after he has walked out of it. */
  private keepYard() {
    const y = this.level.yard;
    if (!y || this.lesson) { this.leftT = -1; return; }
    for (const e of this.enemies) { const lo = y.left + 12; if (e.x < lo) { e.x = lo; if (e.vx < 0) e.vx = 0; } }
    if (!this.truce) { this.leftT = 0; return; }
    this.projectiles = this.projectiles.filter((p) => p.x >= y.left);
    if (this.leftT < 0 || ++this.leftT < 75) return;
    this.leftT = -1;
    if (!this.enemies.some((e) => !e.dead) && !this.dev.waves) return;
    for (const e of this.enemies) if (!e.dead) this.particles.dust(e.cx, e.feetY, 14);
    this.clearFoes(); this.actors = [];
    sfx.play('puff', 0.6);
    this.fx.push(new TextPop(this.player.cx, this.player.y - 16, 'They go home', '#ffe9c0', 9, 1.2));
  }

  /** Is anyone after him? Then there is no sitting down. */
  get hunted(): boolean {
    if (this.lesson) return true;
    if (this.truce) return false;
    const p = this.player;
    return this.enemies.some((e) => !e.dead && !e.passive && e.state !== 'idle' && !e.asleep && Math.abs(e.cx - p.cx) < 620 && Math.abs(e.cy - p.cy) < 300);
  }

  /** The mouse, as a place in the world. */
  pointer(): Vec {
    const cam = this.camera, s = window.innerHeight / cam.viewH;
    return { x: cam.x + ((input.mouse.x - window.innerWidth / 2) / s) / cam.zoom, y: cam.y + (input.mouse.y / s - cam.viewH / 2) / cam.zoom };
  }

  /** He has rested: everything he carries is full again, this is where he will wake, and the foes are back at their posts. */
  rest(at: RestFire) {
    const p = this.player;
    p.hp = p.hpGhost = T.maxHp; p.ail.clear();
    p.chakra = T.maxChakra;
    p.used = {};
    for (const s of this.shrines) s.lit = s === at;
    this.checkpoint = at.seat;
    at.flare(this);
    this.projectiles = [];
    if (!this.level.waves || this.enemies.some((e) => !e.dead)) this.spawnEnemies(); // (a wave already beaten stays beaten)
  }

  private resolveHits() {
    const p = this.player;
    for (const hb of this.hitboxes) {
      const by = hb.owner as Enemy | null;
      if (this.battle && by && hb.kind !== 'proj' && (hb.team === 'melee' || (hb.team === 'enemy' && by.mark))) { // soldier against soldier
        for (const e of hb.team === 'melee' ? this.enemies : this.allies) if (!e.dead && !e.slain && !e.invuln && !hb.hitSet.has(e) && overlap(hb, e.hurtbox())) { hb.hitSet.add(e); this.battle.meet(hb, by, e); }
      }
      if (hb.team === 'melee') continue;
      if (hb.team === 'player') {
        this.loot.strike(this, hb);
        for (const e of this.enemies) {
          if (e.dead || hb.hitSet.has(e)) continue;
          if (overlap(hb, e.hurtbox())) {
            hb.hitSet.add(e);
            playerHitsEnemy(this, hb, e);
          }
        }
      } else if (!this.truce && !hb.hitSet.has(p) && overlap(hb, p.hurtbox())) {
        const r = enemyHitsPlayer(this, hb);
        if (r !== 'ignored') { hb.hitSet.add(p); this.lesson?.note(r === 'hit' ? 'hurt' : r, this); }
      }
    }
  }

  private pickRoom() {
    const c = { x: this.player.cx, y: this.player.cy };
    const room = this.battle?.room ?? this.works?.room ?? this.level.rooms.find((r) => pointInRect(c.x, c.y, r));
    if (room) this.camera.room = room;
  }

  private ambient() {
    const cam = this.camera;
    if (this.frame % 3 === 0) {
      this.particles.spawn({
        type: 'ash', x: cam.x + rand(-cam.viewW / 2, cam.viewW / 2), y: cam.y - cam.viewH / 2 - 4,
        vx: rand(-12, 6), vy: rand(14, 30), life: rand(6, 10), size: rand(0.8, 1.8),
        color: !this.stage ? 'rgba(60,48,40,0.45)' : this.stage.motes[Math.random() < 0.6 ? 0 : 1],
      });
    }
    if (this.frame % 7 === 0) {
      for (const l of this.levelR.lamps) {
        if (Math.abs(l.x - cam.x) < cam.viewW && Math.random() < 0.3) this.particles.embers(l.x, l.y + l.chain, 1, '#ffb066', 12);
      }
    }
  }

  /** An arena fills itself again: a breath after the last foe falls, the next ones walk in, but not while he is beside the fire. */
  private checkRematch() {
    const wait = this.level.rematch;
    if (!wait || !this.dev.waves || this.player.state === 'dead') { this.quietT = 0; return; }
    this.quietT = this.enemies.some((e) => !e.dead) ? 0 : this.quietT + 1;
    if (this.shrines.some((s) => Math.abs(s.x - this.player.cx) < 130)) this.quietT = Math.min(this.quietT, wait - 70);
    if (this.truce) this.quietT = 0;
    if (this.quietT < wait) return;
    this.quietT = 0;
    this.wave++;
    this.spawnEnemies();
    this.walkIn();
    sfx.play('gate', 0.5);
  }

  /** Never on top of the player: a wave comes in at whichever end is further away. */
  private walkIn() {
    const { left, right } = this.level.yard ?? this.level.stage ?? { left: 0, right: this.map.pxW };
    this.enemies.forEach((e, i) => {
      const x = this.player.cx < (left + right) / 2 ? right - 130 + i * 60 : left + 130 - i * 60;
      e.x = e.px = x - e.w / 2;
      e.spawnX = x;
      e.facePlayer(this);
      this.particles.dust(x, e.feetY, 10);
    });
  }

  private checkBoss() {
    if (!this.boss || this.bossActive || this.bossDefeated) return;
    const a = this.level.arena;
    if (pointInRect(this.player.cx, this.player.y + this.player.h - 2, a) && this.player.onGround) {
      this.bossActive = true;
      this.map.gateLocked = true;
      this.boss.wake();
      sfx.play('gate');
      this.camera.addTrauma(0.4);
      this.card = { title: 'Jade Sentinel', sub: 'Warden of the Mist Gate' };
      this.areaTitleT = 1;
    }
  }

  private checkArea() {
    if (this.areaTitleT > 0) this.areaTitleT++;
    const c = { x: this.player.cx, y: this.player.cy };
    const a = this.level.areas.find((ar) => pointInRect(c.x, c.y, ar.rect));
    if (!a) return;
    this.area = a;
    if (!this.visited.has(a.title)) {
      this.visited.add(a.title);
      if (a.title !== 'Mist Gate' || !this.boss) { this.card = { title: a.title, sub: a.sub }; this.areaTitleT = 1; }
    }
  }

  /** The boss whose bar is shown at the bottom of the screen, if any. */
  get hudBoss(): Enemy | null {
    if (this.bossActive && this.boss && !this.boss.dead) return this.boss;
    if (this.duel && this.duel.engaged && !this.duel.dead) return this.duel;
    return this.enemies.find((e) => e.isBoss && e.engaged && !e.dead) ?? null;
  }

  get tint(): number {
    return this.area?.tint ?? 0;
  }

  onBossDefeated() {
    this.bossDefeated = true;
    this.bossActive = false;
    this.map.gateLocked = false;
    if (this.level.waves) return; // brought here by hand: no gate, no ending
    this.victoryT = 1;
    sfx.play('gate');
  }

  /** Sit down to talk with someone: the picture closes in on the two of them. */
  startTalk(n: Npc) {
    if (this.talk) return;
    this.talk = new Talk(n, this, this.lesson ? 'stop' : undefined);
    const side = Math.sign(this.player.cx - n.x) || 1;
    this.camera.focus = { x: n.x + side * 27 + 42, y: n.y - 6, zoom: 1.6 };
  }
  private endTalk() { this.talk = null; this.camera.focus = null; input.quiet(); }

  /** Learn it by doing it: the arena is cleared for the teacher and his student. */
  startLesson(course: string) {
    const n = this.npcs.find((q) => q.id === 'guru'), waves = this.dev.waves;
    if (!n) return;
    this.clearFoes();
    this.lesson = new Lesson(COURSES[course], n, waves);
  }
  /** A lesson can be stopped when no blow is on its way. */
  get canStop(): boolean { return !!this.lesson && this.enemies.every((e) => e.state !== 'blow'); }
  /** The waves go on from where they were, after a breath. */
  lessonOver(waves: boolean) { this.dev.waves = waves; this.quietT = 0; if (waves) this.wave--; }

  /** It breaks off here and now. */
  private dropLesson() { const l = this.lesson; this.lesson = null; if (l) this.dev.waves = l.waves; }

  respawn() {
    this.dropLesson();
    const p = this.player;
    this.tally.deaths++;
    // his breath stays where he last stood; whatever was waiting from the time before is gone
    const purse = this.purse;
    purse.lost = purse.pran > 0 ? { x: p.lastSafe.x + p.w / 2, y: p.lastSafe.y + p.h, pran: purse.pran, level: this.level.id ?? 'level' } : null;
    if (purse.pran > 0) { purse.pran = 0; purse.pranT = 0; }
    p.hp = T.maxHp;
    p.hpGhost = T.maxHp; p.ail.clear();
    p.used = {};
    p.chakra = Math.max(p.chakra, 20);
    p.iframes = 60;
    p.skill = null;
    p.flourish = 0;
    p.setState('normal');
    p.place(this.checkpoint.x, this.checkpoint.y);
    this.leftT = -1; // (he did not walk out: the one who beat him waits)
    p.lastSafe = { x: p.x, y: p.y };
    this.projectiles = [];
    this.actors = [];
    this.bossActive = false;
    this.map.gateLocked = false;
    this.spawnEnemies();
    this.pickRoom();
    this.camera.snap(p.cx, p.cy);
    this.face();
    this.screenFlash('#16120f', 0.9);
    this.fx.push(new Ring(p.cx, p.cy, 4, 60, 0.6, '#e8b04a', 3));
  }

  /** Camera-space view rectangle in world coordinates. */
  viewRect(alpha: number): Rect {
    const cam = this.camera;
    const cx = lerp(cam.px, cam.x, alpha), cy = lerp(cam.py, cam.y, alpha);
    const w = cam.viewW / cam.zoom, h = cam.viewH / cam.zoom;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  draw(ctx: CanvasRenderingContext2D, alpha: number, debugDraw?: (ctx: CanvasRenderingContext2D) => void, drawSigns?: (ctx: CanvasRenderingContext2D) => void) {
    const cam = this.camera;
    const cx = lerp(cam.px, cam.x, alpha), cy = lerp(cam.py, cam.y, alpha);
    const v = this.viewRect(alpha);
    ctx.save();
    ctx.translate(cam.viewW / 2, cam.viewH / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cx + cam.shakeX, -cy + cam.shakeY);

    if (this.stage) {
      this.stage.drawFloor(ctx, cx, v);
      if (this.bare) { ctx.restore(); return; }
      this.level.decor?.draw(ctx, v, this.frame / 60);
      for (const n of this.npcs) this.stage.shadow(ctx, n.x, n.y, 20);
      for (const e of this.enemies) if (!e.dead) this.stage.shadow(ctx, lerp(e.px, e.x, alpha) + e.w / 2, e.feetY, e.w * 0.95);
      const q = this.player;
      this.stage.shadow(ctx, lerp(q.px, q.x, alpha) + q.w / 2, lerp(q.py, q.y, alpha) + q.h, 17);
    } else {
      this.back?.drawWall?.(ctx, v, cam.zoom);
      this.levelR.draw(ctx, v.x, v.y, v.w, v.h, DT);
      this.levelR.drawGates(ctx, this.map.gateLocked, this.frame / 60);
      if (this.bare) { ctx.restore(); return; }
    }
    this.battle?.drawBack(ctx, v.x - 80, v.x + v.w + 80);
    this.works?.drawBack(ctx, v);
    this.particles.drawDecals(ctx);
    this.loot.drawBack(ctx, this);
    for (const s of this.shrines) s.draw(ctx, this);
    for (const n of this.npcs) n.draw(ctx);
    for (const a of this.anchors) a.draw(ctx, anchorState(this, a), this.frame / 60);
    drawSigns?.(ctx);
    for (const f of this.fx) if (!f.front) f.draw(ctx);
    const inside = this.player.bladeIn() ? this.player.kill?.e : null;
    const M = 170, seen = (e: Enemy) => e === inside || (e.x + e.w > v.x - M && e.x < v.x + v.w + M && e.y + e.h > v.y - M && e.y < v.y + v.h + M); // (weapons and strings reach well past a body)
    for (const e of this.allies) if (seen(e)) drawSoldier(ctx, e, alpha, this);
    for (const e of this.enemies) if (seen(e)) { if (e === inside) this.player.drawBladeUnder(ctx, alpha); drawSoldier(ctx, e, alpha, this); }
    for (const a of this.actors) a.draw(ctx);
    for (const pr of this.projectiles) pr.draw(ctx);
    this.battle?.drawFront(ctx, v.y);
    this.loot.drawFront(ctx, this);
    this.player.draw(ctx, alpha);
    if (!this.clean) { const p = this.player, q = 1 - alpha; p.ail.draw(ctx, p.cx + (p.px - p.x) * q, p.y + (p.py - p.y) * q - 24, this.frame); }
    if (this.stage) this.level.decor?.drawFront?.(ctx, v);
    this.works?.drawFront(ctx, v);
    for (const f of this.fx) if (f.front) f.draw(ctx);
    const pl = this.player;
    drawCounterPrompt(ctx, this, lerp(pl.px, pl.x, alpha) + pl.w / 2, lerp(pl.py, pl.y, alpha));
    if (this.lesson && !this.talk) drawLessonCue(ctx, this, this.lesson, lerp(pl.px, pl.x, alpha) + pl.w / 2, lerp(pl.py, pl.y, alpha));
    this.particles.draw(ctx, false);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.particles.draw(ctx, true);
    ctx.restore();
    debugDraw?.(ctx);
    ctx.restore();
  }
}
