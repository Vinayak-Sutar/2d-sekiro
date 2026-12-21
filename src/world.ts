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
import { Effect, Ring } from './render/fx';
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

export const DT = 1 / 60;

/** Anything that updates/draws in world space and decides its own lifetime (e.g. ripple waves). */
export interface Actor {
  update(w: World): boolean;
  draw(ctx: CanvasRenderingContext2D): void;
  /** smoke: nothing can be seen through this circle */
  veil?: { x: number; y: number; r: number };
}

/** What is painted behind a level that is not a stage. */
export interface Backdrop { drawBack(ctx: CanvasRenderingContext2D, cam: Camera, viewW: number, viewH: number, dt: number): void }

export class World {
  level!: LevelDef;
  map!: TileMap;
  player: Player;
  enemies: Enemy[] = [];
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
  private quietT = 0;
  /** which of the arena's waves is being fought */
  private wave = 0;
  /** testing switches (ui/dev): chakra, health and tools that never run out, and whether the waves come */
  dev = { chakra: false, health: false, stock: false, waves: true };
  /** foes put here by hand; those still standing when the player dies are put back */
  private bench: { s: EntitySpawn; e: Enemy }[] = [];
  shrines!: RestFire[];
  anchors!: Anchor[];
  private hookLook = 0;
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

  constructor(level: LevelDef) {
    this.player = new Player(level.spawn.x, level.spawn.y);
    this.load(level);
  }

  /** Put him in this level, at its start, with everything in it new. What he carries (the purse) he keeps. */
  load(level: LevelDef) {
    this.level = level;
    this.map = level.map;
    this.levelR = new LevelRenderer(this.map, level.theme ?? 'temple');
    this.stage = null;
    this.back = !level.stage && level.theme === 'jungle' ? new CanopyBack(this.map.pxH) : null;
    this.paintPlace();
    this.particles = new Particles();
    this.particles.solid = (x, y) => this.map.solidAt(x, y);
    this.enemies = []; this.projectiles = []; this.actors = []; this.fx = []; this.hitboxes = []; this.lastHitboxes = [];
    this.bench = []; this.wave = 0; this.hookLook = 0; this.quietT = 0;
    this.boss = null; this.bossActive = false; this.bossDefeated = false; this.duel = null; this.duelDefeated = false; this.victoryT = 0;
    this.area = null; this.card = null; this.areaTitleT = 0; this.visited = new Set();
    this.anchors = level.anchors.map((a) => new Anchor(a.x, a.y, this.map));
    this.shrines = level.shrines.map((s) => new RestFire(s.x, s.y));
    if (this.shrines[0]) this.shrines[0].lit = true;
    this.checkpoint = this.shrines[0]?.seat ?? { ...level.spawn };
    this.loot = new Loot(level.id ?? 'level', level.loot ?? [], this.purse);
    const p = this.player;
    if (p.state !== 'normal') p.setState('normal');
    p.hp = p.hpGhost = T.maxHp;
    p.place(level.spawn.x, level.spawn.y);
    p.lastSafe = { x: p.x, y: p.y };
    this.spawnEnemies();
    this.pickRoom();
    this.camera.snap(p.cx, p.cy);
  }

  /** Put up the chosen backdrop (see render/places). */
  paintPlace() {
    if (!this.level.stage) return;
    this.stage = paintPlace(this.level.stage);
    this.level.areas[0].title = place().title;
  }

  private spawnEnemies() {
    this.enemies = [];
    this.boss = null;
    this.duel = null;
    const waves = this.level.waves;
    if (waves && !this.dev.waves) {
      const again = this.bench.filter((b) => !b.e.dead);
      this.bench = [];
      for (const b of again) this.admit(b.s);
      return;
    }
    for (const s of waves ? [...this.level.entities, ...waves[this.wave % waves.length]] : this.level.entities) {
      if (s.type === 'sentinel' && this.bossDefeated) continue;
      if (s.type === 'kagero' && this.duelDefeated) continue;
      const e = spawnEntity(s, this);
      if (e instanceof JadeSentinel) this.boss = e;
      if (e instanceof Kagero) this.duel = e;
      this.enemies.push(e);
    }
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
    const p = this.player, st = this.level.stage ?? { left: 0, right: this.map.pxW, floorY: p.y + p.h };
    const lo = st.left + 40, hi = st.right - 40;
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
    const y = st.floorY - (type === 'archer' ? 80 : type === 'lantern' ? 60 : 0);
    const e = this.admit({ type, x, y, facing: x < p.cx ? 1 : -1 });
    this.particles.dust(x, e.feetY, 10);
  }

  /** Empty the arena and keep it empty. */
  clearFoes() {
    this.dev.waves = false;
    this.enemies = [];
    this.projectiles = [];
    this.bench = [];
    this.boss = this.duel = null;
    this.bossActive = false;
  }

  setWaves(on: boolean) {
    this.clearFoes();
    this.dev.waves = on;
    if (on) { this.spawnEnemies(); this.walkIn(); }
  }

  addHitbox(hb: Hitbox) { this.hitboxes.push(hb); }

  screenFlash(color: string, a: number) {
    if (a >= this.flashA) { this.flashColor = color; this.flashA = a; }
  }

  /** One fixed 60 Hz simulation step. Returns false while frozen by hitstop. */
  step(): boolean {
    if (this.time.hitstop > 0) {
      this.time.hitstop--;
      this.camera.updateShake(DT);
      return false;
    }
    this.frame++;
    setBoil(Math.floor(this.frame / T.boilFrames));
    this.hitboxes = [];

    this.unlimited();
    this.player.update(this);
    for (const e of this.enemies) e.update(this);
    for (const p of this.projectiles) p.update(this);
    const acting = this.actors;
    this.actors = []; // (one may leave another behind it: a ball, its smoke)
    this.actors = [...acting.filter((a) => a.update(this)), ...this.actors];
    this.resolveHits();
    this.loot.update(this, DT);
    this.purse.tick();
    this.unlimited();
    this.lastHitboxes = this.hitboxes;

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
    const ring = p.state === 'grapple' && p.hook ? p.hook.a : p.hookTarget;
    this.hookLook += ((ring ? Math.min(0, ring.y - p.cy) * 0.45 : 0) - this.hookLook) * 0.08;
    this.camera.follow(p.cx, p.cy + this.hookLook, p.facing, p.vx, p.vy, DT);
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

  /** Is there smoke between these two places, or round either of them? */
  veiled(a: Vec, b: Vec): boolean {
    for (const { veil: v } of this.actors) {
      if (!v || v.r <= 0) continue;
      const dx = b.x - a.x, dy = b.y - a.y, k = clamp(((v.x - a.x) * dx + (v.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      if (Math.hypot(a.x + dx * k - v.x, a.y + dy * k - v.y) < v.r * 0.85) return true;
    }
    return false;
  }

  /** Is anyone after him? Then there is no sitting down. */
  get hunted(): boolean {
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
    p.hp = p.hpGhost = T.maxHp;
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
      if (hb.team === 'player') {
        this.loot.strike(this, hb);
        for (const e of this.enemies) {
          if (e.dead || hb.hitSet.has(e)) continue;
          if (overlap(hb, e.hurtbox())) {
            hb.hitSet.add(e);
            playerHitsEnemy(this, hb, e);
          }
        }
      } else if (!hb.hitSet.has(p) && overlap(hb, p.hurtbox())) {
        const r = enemyHitsPlayer(this, hb);
        if (r !== 'ignored') hb.hitSet.add(p);
      }
    }
  }

  private pickRoom() {
    const c = { x: this.player.cx, y: this.player.cy };
    const room = this.level.rooms.find((r) => pointInRect(c.x, c.y, r));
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
    if (this.quietT < wait) return;
    this.quietT = 0;
    this.wave++;
    this.spawnEnemies();
    this.walkIn();
    sfx.play('gate', 0.5);
  }

  /** Never on top of the player: a wave comes in at whichever end is further away. */
  private walkIn() {
    const { left, right } = this.level.stage ?? { left: 0, right: this.map.pxW };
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

  respawn() {
    const p = this.player;
    // his breath stays where he last stood; whatever was waiting from the time before is gone
    const purse = this.purse;
    purse.lost = purse.pran > 0 ? { x: p.lastSafe.x + p.w / 2, y: p.lastSafe.y + p.h, pran: purse.pran, level: this.level.id ?? 'level' } : null;
    if (purse.pran > 0) { purse.pran = 0; purse.pranT = 0; }
    p.hp = T.maxHp;
    p.hpGhost = T.maxHp;
    p.used = {};
    p.chakra = Math.max(p.chakra, 20);
    p.iframes = 60;
    p.skill = null;
    p.flourish = 0;
    p.setState('normal');
    p.place(this.checkpoint.x, this.checkpoint.y);
    p.lastSafe = { x: p.x, y: p.y };
    this.projectiles = [];
    this.actors = [];
    this.bossActive = false;
    this.map.gateLocked = false;
    this.spawnEnemies();
    this.pickRoom();
    this.camera.snap(p.cx, p.cy);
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
      for (const e of this.enemies) if (!e.dead) this.stage.shadow(ctx, lerp(e.px, e.x, alpha) + e.w / 2, e.feetY, e.w * 0.95);
      const q = this.player;
      this.stage.shadow(ctx, lerp(q.px, q.x, alpha) + q.w / 2, lerp(q.py, q.y, alpha) + q.h, 17);
    } else {
      this.levelR.draw(ctx, v.x, v.y, v.w, v.h, DT);
      this.levelR.drawGates(ctx, this.map.gateLocked, this.frame / 60);
      if (this.bare) { ctx.restore(); return; }
    }
    this.particles.drawDecals(ctx);
    this.loot.drawBack(ctx, this);
    for (const s of this.shrines) s.draw(ctx, this);
    for (const a of this.anchors) a.draw(ctx, anchorState(this, a), this.frame / 60);
    drawSigns?.(ctx);
    for (const f of this.fx) if (!f.front) f.draw(ctx);
    const inside = this.player.bladeIn() ? this.player.kill?.e : null;
    for (const e of this.enemies) { if (e === inside) this.player.drawBladeUnder(ctx, alpha); e.draw(ctx, alpha, this); }
    for (const a of this.actors) a.draw(ctx);
    for (const pr of this.projectiles) pr.draw(ctx);
    this.loot.drawFront(ctx, this);
    this.player.draw(ctx, alpha);
    for (const f of this.fx) if (f.front) f.draw(ctx);
    const pl = this.player;
    drawCounterPrompt(ctx, this, lerp(pl.px, pl.x, alpha) + pl.w / 2, lerp(pl.py, pl.y, alpha));
    this.particles.draw(ctx, false);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.particles.draw(ctx, true);
    ctx.restore();
    debugDraw?.(ctx);
    ctx.restore();
  }
}
