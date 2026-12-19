import { drawCounterPrompt } from './ui/perilCue';
import { T } from './tuning';
import { Rect, Vec, lerp, overlap, pointInRect, rand } from './core/math';
import { Camera } from './core/camera';
import { sfx } from './core/audio';
import { TileMap } from './physics/tilemap';
import { Hitbox } from './combat/hitbox';
import { TimeCtl } from './combat/hitstop';
import { enemyHitsPlayer, playerHitsEnemy } from './combat/damage';
import { Particles } from './render/particles';
import { Effect, Ring } from './render/fx';
import { setBoil } from './render/inkBrush';
import { LevelRenderer } from './render/levelRenderer';
import { Player } from './player/player';
import { Enemy } from './enemies/enemy';
import { Projectile } from './enemies/projectile';
import { JadeSentinel } from './enemies/jadeSentinel';
import { Kagero } from './enemies/kagero';
import { LevelDef, AreaDef } from './level/level01';
import { Shrine } from './level/checkpoint';
import { Anchor, anchorState } from './player/grapple';
import { spawnEntity } from './level/spawner';

export const DT = 1 / 60;

/** Anything that updates/draws in world space and decides its own lifetime (e.g. ripple waves). */
export interface Actor {
  update(w: World): boolean;
  draw(ctx: CanvasRenderingContext2D): void;
}

export class World {
  map: TileMap;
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
  levelR: LevelRenderer;
  shrines: Shrine[];
  anchors: Anchor[];
  private hookLook = 0;
  checkpoint: Vec;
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

  constructor(public level: LevelDef) {
    this.map = level.map;
    this.player = new Player(level.spawn.x, level.spawn.y);
    this.levelR = new LevelRenderer(this.map);
    this.particles.solid = (x, y) => this.map.solidAt(x, y);
    this.anchors = level.anchors.map((a) => new Anchor(a.x, a.y, this.map));
    this.shrines = level.shrines.map((s) => new Shrine(s.x, s.y));
    this.shrines[0].lit = true;
    this.checkpoint = { ...level.shrines[0] };
    this.spawnEnemies();
    this.pickRoom();
    this.camera.snap(this.player.cx, this.player.cy);
  }

  private spawnEnemies() {
    this.enemies = [];
    this.boss = null;
    this.duel = null;
    for (const s of this.level.entities) {
      if (s.type === 'sentinel' && this.bossDefeated) continue;
      if (s.type === 'kagero' && this.duelDefeated) continue;
      const e = spawnEntity(s, this);
      if (e instanceof JadeSentinel) this.boss = e;
      if (e instanceof Kagero) this.duel = e;
      this.enemies.push(e);
    }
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

    this.player.update(this);
    for (const e of this.enemies) e.update(this);
    for (const p of this.projectiles) p.update(this);
    this.actors = this.actors.filter((a) => a.update(this));
    this.resolveHits();
    this.lastHitboxes = this.hitboxes;

    this.enemies = this.enemies.filter((e) => !e.removed);
    this.projectiles = this.projectiles.filter((p) => !p.dead);
    this.fx = this.fx.filter((f) => f.update(DT));
    this.particles.update(DT);
    for (const s of this.shrines) s.update(this);

    this.ambient();
    this.checkBoss();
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

  private resolveHits() {
    const p = this.player;
    for (const hb of this.hitboxes) {
      if (hb.team === 'player') {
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
        vx: rand(-12, 6), vy: rand(14, 30), life: rand(6, 10), size: rand(0.8, 1.8), color: 'rgba(60,48,40,0.45)',
      });
    }
    if (this.frame % 7 === 0) {
      for (const l of this.levelR.lamps) {
        if (Math.abs(l.x - cam.x) < cam.viewW && Math.random() < 0.3) this.particles.embers(l.x, l.y + l.chain, 1, '#ffb066', 12);
      }
    }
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
  get hudBoss(): (JadeSentinel | Kagero) | null {
    if (this.bossActive && this.boss && !this.boss.dead) return this.boss;
    if (this.duel && this.duel.engaged && !this.duel.dead) return this.duel;
    return null;
  }

  get tint(): number {
    return this.area?.tint ?? 0;
  }

  onBossDefeated() {
    this.bossDefeated = true;
    this.bossActive = false;
    this.map.gateLocked = false;
    this.victoryT = 1;
    sfx.play('gate');
  }

  respawn() {
    const p = this.player;
    p.hp = T.maxHp;
    p.hpGhost = T.maxHp;
    p.qi = Math.max(p.qi, 1);
    p.iframes = 60;
    p.skill = null;
    p.counterWindow = 0;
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

    this.levelR.draw(ctx, v.x, v.y, v.w, v.h, DT);
    this.levelR.drawGates(ctx, this.map.gateLocked, this.frame / 60);
    this.particles.drawDecals(ctx);
    for (const s of this.shrines) s.draw(ctx);
    for (const a of this.anchors) a.draw(ctx, anchorState(this, a), this.frame / 60);
    drawSigns?.(ctx);
    for (const f of this.fx) if (!f.front) f.draw(ctx);
    for (const e of this.enemies) e.draw(ctx, alpha, this);
    for (const a of this.actors) a.draw(ctx);
    for (const pr of this.projectiles) pr.draw(ctx);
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
