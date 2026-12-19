/**
 * Every feel constant lives here. Units: pixels, seconds, and frames (60 fps).
 * The F1 debug panel edits these live.
 */
export const T = {
  // ── Movement ────────────────────────────────────────────
  // Weighty, souls-like: a short ramp to a moderate top speed, momentum that carries in the air,
  // and a fall that is heavier than the rise (no floaty hang except a brief apex).
  runSpeed: 180,
  groundAccel: 1500,      // ~0.12 s to top speed
  groundDecel: 2100,      // ~0.09 s to stop
  airAccel: 950,          // turning around mid-air takes ~0.35 s
  airDecel: 380,          // let go of the stick and the jump keeps its arc
  gravity: 1550,          // rising
  fallGravityMult: 1.32,  // falling ≈ 2050
  maxFall: 500,
  fastFall: 700,
  jumpVel: 550,           // ≈ 3 tiles high, same reach as before
  /** Dropping further than this (px, from the top of the arc) is a hard landing: a few slowed frames. */
  hardLandDrop: 170,
  hardLandFrames: 7,
  /** Run-cycle stride in px (bigger = slower, longer steps). */
  runStride: 58,
  jumpCutMult: 0.42,
  apexThreshold: 75,
  apexGravityMult: 0.5,
  coyoteFrames: 6,
  jumpBufferFrames: 7,
  cornerCorrectPx: 6,

  // ── Walls (shinobi grip) ─────────────────────────────────
  wallClingFrames: 72,
  wallSlideSpeed: 90,
  wallSlideFastSpeed: 280,
  wallJumpVx: 230,
  wallJumpVy: 530,
  wallClimbVx: 120,
  wallJumpLockFrames: 9,
  wallClimbLockFrames: 5,

  // ── Dash ────────────────────────────────────────────────
  dashSpeed: 470,
  dashFrames: 12,
  dashIFrames: 10,
  dashCooldownFrames: 24,

  // ── Grappling hook ──────────────────────────────────────
  hookRange: 280,         // px from Sen's centre to a hook point
  hookThrowFrames: 7,     // claw in flight before the rope bites
  hookZipSpeed: 760,      // reel-in top speed
  hookFlingVy: 430,       // upward kick when Sen reaches the ring
  hookFlingVx: 190,

  // ── Combat ──────────────────────────────────────────────
  attackBufferFrames: 9,
  comboResetFrames: 28,
  perfectParryFrames: 10,   // 167 ms; shrinks when the button is mashed
  perfectParryMashedFrames: 5,
  /** A parry pressed within this many frames of a whiffed one counts as mashing. */
  parryMashFrames: 36,
  /** Every parryable enemy attack: glint + windup sound exactly this many frames before contact. */
  parryCueLead: 20,
  blockFrames: 24,
  parryWhiffRecovery: 15,
  parryBufferFrames: 4,
  blockDamageMult: 0.25,
  counterWindowFrames: 24,
  pogoVel: 560,
  /** Air attack auto-becomes a down-strike when a lantern/spike is this close below the feet. */
  pogoAssistX: 36,
  pogoAssistY: 96,
  /** A lantern bounce always peaks this far above the lantern top: a steady rhythm across a chain. */
  lanternApex: 120,

  // ── Posture (Sekiro) ────────────────────────────────────
  // No stamina bar, but every exchange is a contest of posture. Deflects win it, blocks lose it,
  // spam gets deflected. A full bar breaks the stance: enemies open to a Deathblow, Sen to a guard break.
  senPostureMax: 100,
  senPostureRecover: 24,      // per second, once the delay has passed
  senPostureGuardMult: 1.6,   // recovers faster while holding guard
  senPostureDelay: 48,        // frames after posture damage before recovery starts
  blockPostureMult: 1.6,     // Sen's posture from a blocked hit = damage × this (no HP lost)
  deflectPostureMult: 0.22,   // Sen's posture from a deflect (a deflect never breaks Sen)
  deflectedPosture: 22,       // Sen's posture when an enemy deflects his swing
  guardBreakFrames: 56,
  enemyDeflectPostureMult: 1.05, // enemy posture from Sen's deflect = their attack damage × this
  hitPostureMult: 0.3,        // enemy posture from Sen's hits that land
  guardedPostureMult: 0.9,    // enemy posture when it blocks Sen's hit
  // Perilous attacks. The rule is "see the sign, give its answer": from the sign until the blow has passed,
  // the right answer works. No frame-perfect input is asked for; picking the right answer is the test.
  perilWindup: 44,            // frames from the sign to the blow (bosses speed this up in phase 2)
  mikiriFrom: 8,              // Mikiri works from this many frames after the sign appears…
  mikiriUntil: 80,            // …until the thrust has passed (this is only a cap)
  mikiriReach: 88,            // a dash toward the thrust counters once Sen is this close to the enemy (px)
  mikiriPosture: 0.3,         // fraction of an enemy's max posture a Mikiri Counter deals
  kickFrom: 6,                // the same for sweeps: jump, then jump (or attack) again = Jump Kick
  kickUntil: 84,
  kickReach: 96,              // how far Sen can spring onto the sweeper's head (px)
  jumpKickPosture: 0.3,
  jumpGraceFrames: 8,         // a sweep still passes under Sen this long after landing

  // ── Stealth ─────────────────────────────────────────────
  sneakSpeed: 78,             // hold down to sneak: silent, and slower to be noticed
  hearRange: 92,              // footsteps, dashes and swings carry this far
  backstabRange: 36,          // reach of the silent kill from behind (px, body to body)
  ambushMult: 1.6,            // damage of an ordinary hit on a foe that has not noticed Sen
  deathblowRange: 52,
  brokenFrames: 120,
  /** Damage multiplier when Sen is struck mid-swing (trading blows loses). */
  counterHitMult: 1.4,
  enemyPostureDelay: 50,

  hitstopLight: 5,
  hitstopHeavy: 9,
  hitstopPerfect: 7,
  hitstopCounter: 9,
  hitstopHurt: 6,
  slowmoScale: 0.3,
  slowmoSeconds: 0.25,

  maxHp: 100,
  maxQi: 5,
  qiPerHit: 0.25,
  qiPerPerfect: 1,
  hurtIFrames: 60,

  // ── Animation ───────────────────────────────────────────
  locoFps: 60,   // 60 = fully smooth (silhouette style); 12 = drawn "on 5s"
  actionFps: 60, // 30 = attacks drawn "on 2s"
  boilFrames: 4,
};

export type Tuning = typeof T;
