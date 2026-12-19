# Ink & Ember — combat prototype

A small 2D action-platformer slice about **Sen**, a lone shinobi, climbing the Mist Temple.
Everything is drawn in code (no image assets). The game uses TypeScript, Vite and Canvas 2D.

```powershell
npm install
npm run dev        # http://localhost:5173
npm run build      # static build in dist/
npm run typecheck
```

## Controls

| Action | Keyboard | Controller (standard mapping) |
|---|---|---|
| Move / aim | WASD · Arrows | Left stick · D-pad |
| Jump (hold = higher) | Space · K | A / Cross |
| Attack (W/S aim; in the air above a lantern or spikes it strikes down automatically) | **Left click** · J | X / Square |
| Parry | **Right click** · L | RB / R1 |
| Grappling hook (when a gold ring is marked) | **F** · G · O | LT / L2 |
| Sneak | Hold S · Down | Hold down |
| Silent kill (behind or above an unaware foe) | Attack | Attack |
| Dash | Shift · V | B / Circle · RT |
| Ember Bolt | **Q** | Y / Triangle |
| Earth Ripple | **E** | Y + Down |
| Rising Fang | **R** | Y + Up |
| Heal (hold) | **Z** · U · N | LB / L1 |
| Pause | Esc · P | Start |
| Mute | M | — |
| Debug + live tuning | F1 · \` | Back / Select |

On keyboard and mouse, each skill has its own key, so your left hand stays on WASD and your right hand on the mouse. On a controller, skills stay on Y plus a direction. The old keyboard scheme (I plus a direction) still works.

The on-screen prompts switch to the last device you used.

## The combat loop

1. **Read the tell.**
   - A white **glint**, with the windup sound, means the attack can be parried.
   - A **coloured badge** over the enemy means it can't be guarded. The colour and shape say which answer it needs (see Perilous attacks).
   - **One beat for every enemy:** the glint always comes 20 frames (⅓ s) before contact, and a thin ring closes on the blade at the moment of impact. Enemies step into their swings, so you see the blade come in rather than having it land from point blank. The beat is set by `T.parryCueLead` and implemented by `Enemy.telegraph()` / `drawCue()`.
2. **Parry.**
   - Pressing parry opens a **perfect window of 10 frames** (~167 ms), then a block window that lasts until frame 24.
   - **In practice:** press 11–20 frames after the glint. Pressing as a reflex to the glint lands right in that window.
   - **Mashing is punished:** pressing again within 36 frames of a parry that caught nothing shrinks the perfect window to 5 frames.
   - A **block** costs posture, not health (see Posture below).
   - A **perfect parry** costs 0 damage. It also:
     - causes hitstop, a flash, 0.3× slow motion and rumble;
     - gives **+1 Qi**;
     - staggers the enemy and sends projectiles back.
   - A parry that catches nothing has 15 frames of recovery.
   - A perfect parry pushes both fighters apart a little, which leaves room for the counter.
3. **Punish.** Attacking within 24 frames of a perfect parry triggers **Counter Strike**: a free dash-through slash for 45 damage.
4. **Spend Qi** on skills. Normal hits build Qi slowly (0.25 per hit), parries fast.

Every attack has its frame data (startup, active and recovery frames) in `src/player/combat.ts`. Jump, dash and parry can cancel the recovery after an attack, and attack presses are buffered for 9 frames.

**Weight, souls-style:**
- **Anticipation:** each slash has a readable wind-up of 7–13 frames, in which Sen plants his feet.
- **Strike:** fast, and Sen steps into it. The lunge happens on the strike frame, not when you press the button.
- **Commitment:** a follow-through of 15–24 frames.
- **Poses:** the hand-keyed poses play on a remapped timeline (`keyedTime`). The pull-back is quick, then the coil holds. The strike keeps its exact speed, and the follow-through eases out.
- **Air attacks:** steering drops to 45% while swinging.

## Posture: the Sekiro layer

There is no stamina bar. **Posture** is what stops you spamming, on both sides.

**Enemies**
- Every enemy has a posture bar under its health bar. It grows from the centre and turns red as it fills.
- **Deflects** fill it most (`enemyDeflectPostureMult`). Hits that land fill it a little (`hitPostureMult`). A **Mikiri** fills 30% and a **jump kick** 30%.
- Posture recovers after a short pause, and **more slowly at low health**. Wounding a foe makes breaking it easier.
- **Full posture = broken.** It kneels for about 2 s with a red seal, and **Attack** performs a **Deathblow**.
  - The Jade Sentinel has **two Deathblow marks**. The first cracks it into phase 2.
  - Duelists (Ronin, Oni, Sentinel) shrug off chip damage (`vitalityMult`): you win by posture, not by trading blows.

**Spam is answered**
- Swinging at an enemy that can guard builds its guard odds with every hit. It **blocks**, then **deflects**: Sen recoils (posture +22) and eats a counter.
- Getting hit mid-swing is a **counter-hit** (×1.4 damage).
- Mashing parry shrinks the deflect window (10 → 5 frames).

**Sen**
- Sen has a posture bar over his head.
- **Hold** parry to guard. A block costs no health but adds posture (damage × 1.6).
- Full posture means a **guard break**: about 1 s of helpless stagger.
- A timed **deflect** costs little posture and never breaks you.
- A held guard re-raises on its own after any interruption. Tap again while guarding to deflect the next blow.

**Perilous attacks** cannot be guarded. Each kind has its own colour, shape, word and sound, so the answer can be read at a glance (`src/ui/perilCue.ts`):

| Kind | Badge over the enemy | On the ground | Answer | Reward |
|---|---|---|---|---|
| Thrust | Red diamond, arrow pointing at you | The lane the point will travel | **Dash into it** (Mikiri) | Posture +30%, stagger, counter window |
| Sweep | Amber plate, curved arrow | The disc the blade will cover | **Jump**, then **jump again** to kick off its head | Posture +30%, stagger, a bounce up |
| Grab | Violet | none | **Dash away** or through | The Oni Monk slams Sen for 26 |

- **Prompt over Sen:** the key and the action ("Shift INTO IT") with a bar that runs out with the window.
- **One shared windup** (`T.perilWindup`, 44 frames) for every foe's thrust. Sweeps are 4 frames shorter, and Kagerō is faster in phase 2.
- **Window:** an answer pressed almost any time from the badge to the hit counts. In simulated tests that was about 0.7 to 0.9 s against normal foes and 0.5 to 0.8 s against Kagerō. A dash too early to connect is remembered: Sen slides in and stamps when the thrust comes.
- **Answers cancel** an attack, a guard and the dash cooldown, so a swing in progress never locks you out.
- A perfectly timed deflect also beats a thrust.
- The Training Post alternates cuts with a thrust and a sweep, for practice.

## Stealth (`src/enemies/enemy.ts`)
A foe that has not noticed Sen can be killed in one blow. It gives you a reason to look before you walk in, and it makes the hook a way to set up a kill as well as a way to travel.

- **Who:** Husk, Spearman, Ronin, Shadow, Oni Monk and Shield Brute. Kagerō and the Jade Sentinel always know you are there.
- **Awareness:** unaware foes stand or pace a short beat, each on his own rhythm. Seeing Sen in front of them, in line of sight, fills their suspicion ("?"), faster the closer he is. When it is full they are alerted ("!") and fight.
- **Noise:** running within `T.hearRange` behind a foe raises suspicion slowly. A quick run-up still works; loitering does not.
- **Sneaking:** hold down to crouch and walk silently at `T.sneakSpeed`.
- **Silent kill:** a red mark and the attack prompt appear when Sen is behind the foe, or above him in the air.
- **Ambush:** any other hit on an unaware foe deals ×1.6 and cannot be guarded.
- **Escaping:** break line of sight for long enough and a foe gives up and goes back to his beat.

## Enemy roster

| Enemy | Where | What it tests |
|---|---|---|
| Training Post | Shrine Steps | Deflect the cuts, Mikiri the thrust, jump and kick the sweep. It guards and then deflects spam. It never dies, so you can practise Deathblows |
| Husk | Shrine / Barracks | Basic deflect; a quick counter-cut if it deflects you; perilous thrust (Mikiri) |
| **Spearman** | Barracks | Reach: poke and a fast double poke; perilous lunge (Mikiri) and low reap (jump). Backs off when crowded |
| **Ronin** | Barracks | The pure duel: guard stance, three-cut string with a **delayed third cut**, counter after deflecting you, perilous thrust and sweep. Deflecting the third cut staggers it |
| **Kagerō, the Masterless Blade** | Sunken Dojo | Mini-boss duel: a Ronin who has mastered it (see below) |
| Lantern Archer | Gallery | Deflect orbs back |
| **Shadow** | Gallery | Shuriken fans (deflect them back); smoke-vanish → reappears **behind** you to stab; flees after. Fragile |
| **Oni Monk** | Shield Gate | Super armour; club string → delayed overhead crash (deflect = reel); perilous grab and ground-wave stomp. Win by deflecting |
| Shield Brute | Shield Gate | Shield blocks cost it posture; perilous charge-grab |
| Jade Sentinel | Mist Gate | Boss: guards and deflects spam; posture bar on the HUD; two Deathblow marks |

### Kagerō (mini-boss, `src/enemies/kagero.ts`)
Kagerō is built on the Ronin, so the rhythm you learned in the Barracks is the base of this fight.
- **Stats:** 240 vitality (Ronin 150) and 230 posture (Ronin 100). He keeps his vitality resistance while staggered, so posture is the way to win, and running his vitality to zero opens a Deathblow instead of killing him.
- **Two Deathblow marks.** The first drops him to one knee, and he rises in phase 2 with a burning blade.
- **Moves:**
  - **The three-cut string**, with the delayed third cut.
  - **The long string:** the same three cuts, then a rising fourth and a coiled, heavy fifth that is sometimes delayed. Deflecting the *last* cut of either string staggers him.
  - **Feint:** he coils as if for the first cut, then hops back into a 危 thrust (Mikiri).
  - **Iai flash-step:** he sheathes his sword, a glint shows at the hilt, then one draw cut crosses the room. A deflect takes a big chunk of posture and staggers him.
  - **危 thrust and 危 sweep.**
- **Phase 2:**
  - every windup is 15% faster;
  - a 危 thrust can break off the middle of a string;
  - a rising cut follows the sweep to catch a jump, so deflect it in the air.
- **Mikiri and jump-kicks** take only 60% of their usual posture share from him (`answerPostureMult`).
- **Fight length** in a simulated duel: flawless deflects take about 30 s; 70% deflects take about 60 s and lose roughly three health bars.

The Character Lab (`lab.html`) has a **Dojo** row that spawns any foe next to Sen, plus an Invincible toggle.

## Skills (`src/skills/`)

| Input | Skill | Qi | Notes |
|---|---|---|---|
| E · Skill + Down | **Earth Ripple** | 2 | Sen plants the dao. Two stone waves go each way for 6 tiles and stop at walls and ledges. In the air it becomes a dive followed by the ripple. Passes under the Shield Brute's shield. |
| Q · Skill (neutral/side) | **Ember Bolt** | 1 | A talisman dart that pierces 1 enemy. Sen hovers briefly if it's cast in the air. |
| R · Skill + Up | **Rising Fang** | 1 | An upward spinning slash that hits repeatedly. Once per airtime. |
| Hold Z · Hold Heal | **Qi Breath** | 2 | Heals 30 HP when the channel finishes. A hit interrupts it. Can be chained. |
| Attack after a perfect parry | **Counter Strike** | 0 | Dash-through slash. |

### Adding a skill
1. Create `src/skills/mySkill.ts`. Implement `SkillDef` (see `skill.ts`): `start`, an `update` that returns `true` when the skill is done, and a `pose` for the rig.
2. Call `registerSkill(def)` at the bottom of the file.
3. Add `import './mySkill'` to `src/skills/index.ts`.

The player state machine, the HUD list and the Qi cost checks all read from the registry, so nothing else needs changing.

## What we took from the reference games

| Game | What we took |
|---|---|
| **Celeste** | Coyote time (6 frames), jump buffer (7), variable jump height, half gravity at the apex, corner correction, a dash that pops up onto ledge corners, and all feel constants kept in one file. |
| **Nine Sols** | Parry as the main action. The perfect parry is rewarded with Qi and Qi powers offence. Red attacks that can't be parried, aggressive enemies with clear tells, and a boss guard meter that breaks after 4 perfect parries. |
| **Hollow Knight** | Down-slash pogo, hits feed a resource used for heals and spells, short enemy moves that are easy to read. |
| **Silksong** | A faster, more acrobatic hero, and an air dive that turns into the ground skill. |
| **Shovel Knight** | Pogo as a movement tool: off spike beds and lanterns over the Bronze Thorns pit. Very clear telegraphs. |
| **Sekiro / Dead Cells** | A counter straight after a deflect, heavy hitstop, attacks that can be cancelled. |

**Our own touches:**
- Sen is a shinobi, and that shapes the movement and the look:
  - Sen clings to walls (72-frame grip, then a slide) and can climb-jump up a wall face.
  - A grappling hook (kaginawa) for crossing height fast, and for getting above a boss's shockwave.
  - The scarf end and the split coat tails are physics cloth.
- Ripple waves that follow the terrain.
- A free counter after every perfect parry, so parrying always pays.

## Sen's look (`src/character/`)
Sen is a lone shinobi under a straw hat, in three tones and one accent: charcoal, pale linen, dull straw, and the red of the eyes. The eyes are the only saturated colour on him. Everything is drawn in code from smooth curves; there are no image files.

- **Design:** a wide kasa with a frayed brim, and under it nothing but shadow and two red slits. Linen is wound over the mouth, neck and shoulders. A torn, split charcoal coat over gathered trousers, wrapped shins, one shoulder plate, a rope and hook at the belt, and a second sword over the shoulder.
- **Silhouette first:** the hat's triangle, the crossing sword and the ragged coat make him readable at any size, against pale paper and dark rock.
- **Two stances:** at ease he stands upright with the blade trailing. Near a fight he drops into a low guard (`p.ready`).
- **Shapes** (`shapes.ts`): tapered capsules for the limbs, spline outlines for the torso and cloth. No jitter or line boil.
- **Rim light** (`sen.ts`): each body layer is drawn into an offscreen canvas twice. The second copy is shifted away from the light, which leaves a thin pale edge on the lit side.
- **Eye streak:** in a dash the eyes leave a short red line behind him.
- **Cloth** (`cloth.ts`): the scarf end and coat tails are simulated. Air drag and travelling flutter waves get stronger the faster Sen moves.
- **Key poses** (`src/player/poses.ts`): the two stances, a crouched sneak, a three-point landing, a forward dash lean, a stamping Mikiri, a jump kick, a kite-pulled grapple pose, and a silent kill from behind and from above.
- **Skeleton** (`skeleton.ts`): a lower and an upper spine, feet that plant flat automatically, a body bob for the run's airborne phase, and a whole-body spin for the wall-kick somersault.
- **Motion:** smooth 60 fps. Poses blend for about 9 frames when the kind of movement changes, then cycles like the run play at full amplitude. Attacks snap, so their frame data stays exact.
- **Sword smear:** a pale crescent of light that fades along its length.

### Character Lab (`lab.html`)
Open `http://localhost:5173/lab.html` to judge the character on its own stage. It has:
- a demo reel that runs through every move;
- slow motion and frame-stepping;
- a pose gallery, a bone overlay and a **contact sheet** of every pose (also `lab.sheet([...])` from the console);
- scene, paper and dark backgrounds;
- live sliders for wind, flutter and rim light, and a switch back to the choppy hand-drawn timing.

**H** hides the panel.

## Sound (`src/core/audio.ts`)
Most sound is synthesized with WebAudio. The metal of blade on blade uses recorded CC0 samples (`public/sfx/`, see its `LICENSE.txt`).

- **How a combat sound is built.** Action-game hit sounds are layers that land on the same frame:
  - a **transient** for the instant of contact (a sample's crack or a high noise tick);
  - a **body**: a metal ring for blade on blade, a wet squelch for blade on flesh;
  - **weight**: a low sine thump under anything heavy.

  Like the "dry / wet" split many action games use, the blade (dry) and the blood (wet) are separate layers.
- **Variations, so repeats never fatigue:**
  - each sound picks a different recorded take (round-robin, never the same take twice in a row);
  - every take plays at a slightly different pitch;
  - deflects in a chain step up in pitch (0, 2, 4, 5, 7, 9 semitones within 1.4 s), so a full string of deflects rises like a phrase.
- **The deflect family:**
  - **Perfect deflect:** the bright, clean "kin". The brightest, longest-ringing clash take, pitched up, with inharmonic bell partials (1 : 1.5 : 2.76) and a low thump. It is the loudest sound in the game.
  - **Block (imperfect):** the same metal pitched lower, low-passed and damped short, over a heavier thump. It sounds like it cost you.
  - **Enemy guard / Sen deflected:** mid, shorter clashes with a scrape.
- **Blood:** each cut layers the blade with a wet squelch (a falling band-pass), a soft body thud and a few droplet ticks. A kill adds a body drop. The deathblow adds the pressurized hiss of the blood fountain.
- **Hook:** the chain paying out with metal ticks, the claw biting, then rushing air while reeled in.
- **Small foley:** footsteps timed to the run cycle, a skid when you turn hard, a scrape on a wall slide, the scarf flapping on jumps, and a faint ring when the blade settles after a combo.
- **Ambience:** quiet mountain wind and an occasional distant wind chime.
- **M** mutes everything.

## Blood and hit effects (`src/render/particles.ts`)
- **Hits:** blood flung along the cut, away from Sen: a tight cone of fast fine droplets drawn as streaks, heavier drops that arc and fall, and a short mist puff. A red wound line stays a moment under the white slash line.
- **Stains:** heavy drops that hit a floor or wall leave a stain: flattened on floors, stretched on walls. Stains dry darker and fade after about 25 s (at most 140 at once).
- **Kills:** a bigger burst. **Deathblows** get Sekiro's fountain: a jet of blood sprays upward from the foe for 0.75 s.
- **Sen** bleeds too when hit.
- **Constructs** (the training post, lanterns, the bronze Jade Sentinel) never bleed: they spark and ring instead.

## Grappling hook (`src/player/grapple.ts`)
- **Hook rings:** iron rings hung on chains from rock or from lashed beams.
- **Targeting:** the ring Sen would throw at gets a gold reticle and the hook key's glyph. It must be within 280 px and in line of sight, and never below Sen. Rings ahead of Sen are preferred. Other rings nearby show a faint ring so you learn where they are. The camera leans toward a marked ring so it is never off-screen.
- **The throw:**
  - **Wind-up (7 frames):** the claw flies out on a sagging rope and Sen hangs in the air.
  - **Reel-in:** the rope bites and Sen is pulled along it, accelerating to 760 px/s.
  - **Fling:** at the ring Sen is flung up past it (430 px/s) with the air dash restored.
- **Chaining:** rings chain in mid-air. The ring just left is skipped until Sen lands, so the aim moves on to the next one. Jump during the reel-in to let go early and keep the momentum.
- **Touch:** a 鉤 HOOK button appears left of Jump only while a ring is marked.

## Tuning
- Press **F1** in game to open the debug panel. It shows hitboxes, the current state, the parry timeline and a gamepad readout, and lets you edit every value in `src/tuning.ts` live.
- Main values:
  - **Running:** 180 px/s, reached in about 8 frames and stopped in about 6. The run cycle uses a 58 px stride.
  - **Jumping:**
    - gravity is 1550 going up and ×1.32 coming down, so falls feel heavier than rises;
    - jump speed 550 gives about 3 tiles of height and about 4.4 tiles across on a full running jump;
    - in the air, steering is gentle (950) and letting go keeps the arc (decel 380).
  - **Hard landings:** a drop of more than about 5 tiles costs 7 slowed frames.
  - **Dash:** 470 px/s for 12 frames.
  - **Parry:** perfect window 10 frames (5 when mashed), block 24 frames, cue 20 frames before contact.
  - **Hitstop:** light 5, heavy 9, perfect 7, counter 9 frames.
  - slow motion 0.3× for 0.25 s.

## The level — Mist Temple Ascent (`src/level/level01.ts`)
1. **Shrine Steps:** a checkpoint and a training post to practise parries.
2. **Hollow Chimney:** a wall-climb shaft.
   - **Crow's Roost (optional):** a tall shaft above the top of the corridor's stairs. Four hook rings zig-zag up it, each in reach from the top of the previous ring's fling. A ledge at the top leads through a gap in the rock to the chimney lid, so it's the shinobi's road to the Barracks (about 3 s from the stairs).
3. **Husk Barracks:** Husk soldiers with glint slashes and red thrusts.
   - **Sunken Dojo:** at the end of the Barracks a 3-wide shaft drops into Kagerō's duelling floor. Walking on drops you in, though a running jump can clear the hole. You leave by wall-kicking back up the same shaft, which takes 3 kicks. He stays down once beaten, and beating him fully heals you.
4. **Lantern Gallery:** archers whose orbs you send back with a perfect parry.
5. **Bronze Thorns:** a spike pit you cross by bouncing off hanging lanterns.
   - **Learn it safely:** the first lantern hangs over solid floor. The four over the pit hang at the same height, 3.75 tiles apart, which matches the length of one bounce at run speed.
   - **No special input:** attack in the air near a lantern and you bounce. Above it, the attack aims down by itself, and a sideways air slash that touches it bounces too. Holding down still forces a down-strike anywhere.
   - **Steady rhythm:** a lantern bounce always peaks the same height above the lantern (`T.lanternApex`), wherever the strike landed. It also gives your dash back.
   - **Cue:** when Sen is in range above a lantern, it brightens and shows a ring and the attack key.
6. **Shield Gate:** a Shield Brute. Beat it with a parry stagger, a ripple or a pogo, or bait its red charge into a wall.
7. **Jade Sentinel arena:** a 2-phase boss.
   - Phase 1 is melee strings, a leap slam and orbs.
   - The roar at 50% starts phase 2, which adds red thrusts and shockwaves you jump over.
   - 4 perfect parries break its guard.
   - Two hook rings hang over the arena's platforms. From a platform, or from the top of a jump, hook up to get above a shockwave.

## Known limits
- Gamepad support uses the browser Gamepad API with the standard mapping. It has only been tested by simulation: plug in a controller and check the F1 readout.
- Rumble needs a browser that supports `vibrationActuator` (Chromium).
