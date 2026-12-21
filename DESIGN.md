# Ink & Ember — combat prototype

A small 2D sword-fighting slice set in an imagined ancient India. **Veer** or **Ira**, a young warrior of your
choice, walks into a clearing by a lost temple and fights the men who guard it.
Everything is drawn in code (no image assets). The game uses TypeScript, Vite and Canvas 2D.

**The current direction**
- **Chakra** is the energy behind every skill: one bar of 100 under the health bar. A larger chakra skill system comes later.
- **Every attack can be blocked and deflected unless it is marked.** No flash, ring or ping says when: the enemy's movement does (see *Designing a readable enemy*).
- **One enemy at a time.** The Dvarapala came first, then the Padati, a basic foot soldier, then the Gadadhar, a slow mace-bearer, then the Dhalait, a shield-bearer. The next one is started when these feel right.
- **One arena, two backdrops:** the Jungle (the default) and the Temple Court, chosen on the title or pause screen. The earlier level and its enemies are still in the code but not in the game; the enemies can be fought in the Character Lab.

```powershell
npm install
npm run dev        # http://localhost:5173
npm run build      # static build in dist/
npm run typecheck
```

## Controls

| Action | Keyboard | Controller (standard mapping) |
|---|---|---|
| Move / aim | WASD · Arrows | Left stick (the D-pad only in menus) |
| Jump (hold = higher) | Space · K | A / Cross |
| Second jump (the stick steers it) | Space in the air | A in the air |
| Attack (W/S aim; in the air above a lantern or spikes it strikes down automatically) | **Left click** · J | RB / R1 |
| Deflect (tap) · Guard (hold) | **Right click** · L | LB / L1 |
| Grappling hook (where a level has gold rings; the arena has none) | **F** · O | Y / Triangle |
| Ground sweep | S + attack, on the ground | Stick down + RB |
| Stealth: enter · leave | S · W, jump or dash | Stick down · stick up, A or B |
| Sheathe · draw the sword | **T** | R3 (click the right stick) |
| Silent kill (behind or above an unaware foe) | Attack | Attack |
| Dash | Shift · V | B / Circle |
| Spell slots 1 to 4 | **1 · 2 · 3 · 4** (Q also casts 1) | RT + X · Y · B · A / R2 + Square · Triangle · Circle · Cross |
| Tools 1 to 4: knives, sleep dart, smoke bomb, fire pot | **5 · 6 · 7 · 8** (G also throws knives) | LT + X · Y · B · A / L2 + Square · Triangle · Circle · Cross |
| Aim the fire pot | Hold 8, then the mouse or W / S | Hold LT, right stick |
| Spell book | **Tab** | Back / Select |
| Earth Ripple · Rising Fang | **E · R** | Only from a spell slot |
| Change the place (title, pause) | F | Y / Triangle |
| Drink from the flask | **Z** · U · N | D-pad down |
| Rest at a fire | W beside it | Stick up beside it |
| Pause | Esc · P | Start |
| Mute | M | — |
| Debug + live tuning | F1 · \` | — |

On keyboard and mouse, every spell and skill has its own key, so your left hand stays on WASD and your right hand on the mouse. On a controller, holding RT turns the face buttons into the four spell slots, and holding LT turns them into the four tools. A face button keeps the meaning it had when it was pressed, so letting go of a trigger early never turns a spell into a jump. Free for later: X, D-pad up, left and right, and L3. The old keyboard scheme (I plus a direction) still works.

The on-screen prompts switch to the last device you used.

## The combat loop

1. **Read the body.** Nothing lights up. The blade's position says which blow is coming, and the front foot says when: it lifts 20 frames (⅓ s) before contact.
2. **Parry.**
   - Pressing parry opens a **perfect window of 10 frames** (~167 ms), then a block window that lasts until frame 24.
   - **In practice:** press as the front foot stamps and the blade starts down.
   - **Mashing is punished:** pressing again within 36 frames of a parry that caught nothing shrinks the perfect window to 5 frames.
   - A **block** costs posture, not health (see Posture below).
   - A **perfect parry** costs 0 damage. It also:
     - freezes the clash for 4 frames with a clink, sparks and rumble (no slow motion: the exchange keeps its tempo);
     - gives **+20 chakra**;
     - staggers the enemy and sends projectiles back.
   - A parry that catches nothing has 15 frames of recovery.
   - A deflect leads to nothing but the next blow. There is no riposte, so a string of cuts plays as clink, clink, clink: one press per blow, on the enemy's beat, with the bell climbing in pitch. Both fighters stay in reach.
   - the hero's deflects alternate between three shapes: beaten up, turned down past the knee, caught on the upright blade.
3. **Attack in the gaps.** The exchange is won by posture (below), and a full bar opens a Deathblow.
   - **Ground sweep:** down + attack. A low cut along the ground (13 damage). It passes under a raised guard, knocks light foes down and costs heavy ones a little posture, but takes longer to recover from than a slash.
   - **Thrust:** hold attack. The hero lifts the hilt to his cheek in both hands, elbow high, the blade one straight level line at the enemy, then drives the point through a raised guard or past a shield (22 damage, extra posture, the foe staggers). It takes about half a second to come out and is easy to punish, and a duelist who has seen one in the last 4 s turns the next aside.
4. **Spend chakra** on skills. Normal hits build chakra slowly (5 of 100 per hit), parries fast.

Every attack has its frame data (startup, active and recovery frames) in `src/player/combat.ts`. Jump, dash and parry can cancel the recovery after an attack, and attack presses are buffered for 9 frames.

**Weight, souls-style:**
- **Anticipation:** each slash has a readable wind-up of 7–13 frames, in which the hero plants his feet.
- **Strike:** fast, and the hero steps into it. The lunge happens on the strike frame, not when you press the button.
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
- Swinging at an enemy that can guard builds its guard odds with every hit. It **blocks**, then **deflects**: the hero recoils for 9 frames (posture +22) and the answer comes at once, in time to be deflected.
- Getting hit mid-swing is a **counter-hit** (×1.4 damage).
- Mashing parry shrinks the deflect window (10 → 5 frames).

**the hero**
- the hero has a posture bar over his head.
- **Hold** parry to guard. A block costs no health but adds posture (damage × 1.6).
- Full posture means a **guard break**: about 1 s of helpless stagger.
- A timed **deflect** costs little posture and never breaks you.
- A held guard re-raises on its own after any interruption. Tap again while guarding to deflect the next blow.

**Perilous attacks** are the marked exception, and cannot be guarded. The Dvarapala has none; the older enemies in the lab do. Each kind has its own colour, shape, word and sound, so the answer can be read at a glance (`src/ui/perilCue.ts`):

| Kind | Badge over the enemy | On the ground | Answer | Reward |
|---|---|---|---|---|
| Thrust | Red diamond, arrow pointing at you | The lane the point will travel | **Dash into it** (Mikiri) | Posture +30%, a long stagger with the weapon pinned to the ground |
| Sweep | Amber plate, curved arrow | The disc the blade will cover | **Jump**, then **jump again** to kick off its head | Posture +30%, stagger, a bounce up |
| Grab | Violet | none | **Dash away** or through | The Oni Monk slams the hero for 26 |

- **Prompt over the hero:** the key and the action ("Shift INTO IT") with a bar that runs out with the window.
- **One shared windup** (`T.perilWindup`, 44 frames) for every foe's thrust. Sweeps are 4 frames shorter, and Kagerō is faster in phase 2.
- **Window:** an answer pressed almost any time from the badge to the hit counts. In simulated tests that was about 0.7 to 0.9 s against normal foes and 0.5 to 0.8 s against Kagerō. A dash too early to connect is remembered: the hero slides in and stamps when the thrust comes.
- **Answers cancel** an attack, a guard and the dash cooldown, so a swing in progress never locks you out.
- A perfectly timed deflect also beats a thrust.
- The Training Post alternates cuts with a thrust and a sweep, for practice.

## Stealth (`src/enemies/enemy.ts`)
A foe that has not noticed the hero can be killed in one blow. It gives you a reason to look before you walk in, and it makes the hook a way to set up a kill as well as a way to travel.

- **Who:** the Padati, the Dhalait, the Gadadhar and the Dvarapala; in the lab also Husk, Spearman, Ronin, Shadow, Oni Monk and Shield Brute. Kagerō and the Jade Sentinel always know you are there.
- **Awareness:** unaware foes stand or pace a short beat, each on his own rhythm. Seeing the hero in front of them, in line of sight, fills their suspicion ("?"), faster the closer he is. When it is full they are alerted ("!") and fight.
- **Stealth is a mode.** Pressing down enters it at once and he stays in it without the button: all in black, silent, half kneeling even as he walks (hips at 13 against 21 standing), moving at `T.sneakSpeed` (92 against a run of `T.runSpeed`). Left still for a moment he goes down on one knee. Jumping, dashing or pressing up leaves it; so does an open attack, a guard, a skill or being hit. A silent kill keeps him in it.
- **Seen:** in stealth foes see him at 30% of their usual range when he is still (`T.hideSight`), 50% when he moves (`T.sneakSight`), and only half as fast; they hear nothing. He can kill silently from any side.
- **Later:** hiding places and other uses of the surroundings.
- **Noise:** running within `T.hearRange` behind a foe raises suspicion slowly. A quick run-up still works; loitering does not.
- **Silent kill:** a red mark and the attack prompt appear when the hero is behind the foe, or above him in the air.
- **Ambush:** any other hit on an unaware foe deals ×1.6 and cannot be guarded.
- **Escaping:** break line of sight for long enough and a foe gives up and goes back to his beat.

## Designing a readable enemy
Every new enemy follows these rules, because the body is the only tell there is.
1. **The wind-up names the blow.** Each attack has its own drawn-back pose, different in silhouette: high, shoulder, hip, or low behind.
2. **He may hold it as long as he likes.** The pause is where he can lie to you. Nothing before the step is a cue.
3. **One honest signal, always the same distance from the hit.** The front foot lifts `STEP` = 20 frames before contact, and stamps 5 frames before. It is never delayed, sped up or skipped, and it is the same for every foe built on `src/enemies/keyed.ts`, so what you learn on one holds for the next.
4. **The blade is seen travelling.** The hit lands on the frame the blade is drawn arriving, not before.
5. **Sound belongs to the movement:** cloth as the foot lifts, the stamp, the swing. No separate warning noise.

### Padati (`src/enemies/padati.ts`)
The foot soldier and the first foe you meet: brick-red turban, quilted vest, a broad axe carried on his shoulder. He teaches the rules.
- **Two sword hits kill him**, whichever cuts they are (`swordHits`). Any hit interrupts him, and he never guards.
- **One perfect deflect breaks his stance** and opens a Deathblow for 2 s. A block or a late press does not.
- **A ground sweep puts him on his back** for about 1.2 s.
- **Blows:** one at a time, never a string. Axe straight up over the crown = chop (lands on frame 42). Axe at the shoulder = swing across (frame 36).
- In a group only one strikes at a time; the others wait a little further off.

### Every man his own looks (`src/character/looks.ts`)
Foes of one type should not be clones. A Padati or Dhalait rolls his looks once, from a seed, when he is made:
- **Size:** height 0.91 to 1.09 and build 0.88 to 1.15. Most men are near the middle.
- **Skin:** a shade darker or fairer.
- **Dress:** which of his type's cloths and head-cloths he wears, and how faded they are.
- **Face:** beard (full, short, stubble, none) and moustache (full, curled, thin). Maybe a mole, an old scar or a tilak.
- **Trinkets:** up to two of an earring, a nose ring, beads, an armband or a red thread at the wrist.

The type's silhouette, weapon and moves never change, so you always know what you are fighting. Size is only drawn; hitboxes and timings stay the same. To give another foe looks: set `this.looks = rollLooks(seed)`, build his colours from it as `dress()` does in padati.ts, and call `beardShape` and `faceDetails` in his head.

### Dhalait (`src/enemies/dhalait.ts`, `src/enemies/shield.ts`)
The shield-bearer: a lean man behind a hide shield that covers him from chin to shin. He is a lock with several keys, and the thrust is the one he teaches.

| Answer | What happens |
|---|---|
| **Thrust** (hold attack) | Splits the shield in one and leaves him open for 56 frames. |
| **Agneyastra** or the **Fire Pot** | The shield catches. He holds it blazing at arm's length for over a second, unable to fight, then throws it away. |
| **Fire Dart** | Scorches it. Three in fairly quick succession set it alight. |
| **Cuts** | About eight. The third in a row is answered with a shove. |
| **Deflecting him** | Throws the shield wide for 44 frames. Two deflects break his stance. |
| **Over or round him** | He takes 20 frames to turn. A plunge from above, Earth Ripple, roots, frost and levitation all get past the shield. Knives and the sleep dart don't, from the front. |

- **Without it** he is an ordinary man: two sword hits, and any of them stops him.
- **Blows:** sword up over the rim = cut (lands on frame 42, and the shield swings wide from frame 37, so he can be hit then). Shield drawn in to the shoulder = shove (frame 34, hard on a guard).
- **The sums** (`tuning.ts`): strength 60. A thrust takes 22 x 3 = 66. A whole three-cut combination takes 25. A tougher shield is a bigger number: 120 takes two thrusts. `Shield` can be given to any foe, and `fire` on a hitbox says how much it heats wood.

### Gadadhar (`src/enemies/gadadhar.ts`)
The mace-bearer: a huge wrestler in a tiger's pelt with an iron gada. He teaches you not to trade blows.
- **Slow and heavy.** He walks at you and never backs away. His wind-ups are the longest in the game and his blows the hardest, with the same front-foot signal as everyone else.
- **A sword does not interrupt him** once he has begun. Seven cuts kill him, and he never guards. The Fireball is heavy enough to stagger him.
- **Iron is hard to block** (`crush`): any one blow can be held, but the heave and smash together break your guard. **Deflecting** throws the mace back over his shoulder and leaves him open for 52 frames; about three break his stance.
- **After a miss** he has to recover the mace. After the smash it is stuck in the ground for over half a second.

| Blow | Drawn back | Lands on frame | Damage |
|---|---|---|---|
| Smash | heaved over his head in both hands | 72 (+0, 14 or 28 held) | 34 |
| Swing | straight out behind him in one hand | 60 (+12 sometimes) | 28 |
| Heave | dragging in the dirt behind him, then up from under; a smash may follow | 58 (+12 sometimes) | 26 |

### Dvarapala (`src/enemies/dvarapala.ts`)
The temple's gate guardian: brass mask, tall crown, a broad straight khanda held in both hands. 180 vitality (hits do half), 115 posture, 35% guard and deflect. Built on the same skeleton and footwork as the player, at 1.16 scale.

| Blow | Drawn back | Lands on frame | Notes |
|---|---|---|---|
| Side cut | at the shoulder | 38 | opens his strings |
| Rising cut | low behind him, turning the blade over | 30 | follows a side or low cut |
| Cleave | straight up over the crown | 48 (+0, 14 or 26 held) | the delayed one; heaviest |
| Thrust | at the hip, free hand measuring | 44 (+12 sometimes) | long reach; can be deflected like the rest |
| Low cut | crouched, blade far behind | 42 | deflect it or jump it |
| Answer | at the shoulder, quickly | 26 | after he guards or deflects you |

- **Strings:** side–rise–cleave, side–rise, low–rise, or a single cleave or thrust. From far away he prefers the thrust. If you leave, he stops swinging.
- **Deflecting the last blow of a string staggers him** for 40 frames. Breaking his posture opens a Deathblow.
- Each blow is a short list of key drawings: the upper body as a pose, hips and feet as positions, so feet stay planted until a key moves them.

## Older enemies (Character Lab only)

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

The Character Lab (`lab.html`) has a **Dojo** row that spawns any foe next to the hero, plus an Invincible toggle.

## Skills (`src/skills/`)

| Input | Skill | Chakra | Notes |
|---|---|---|---|
| Slot | **Fire Dart** | 15 | A handful of fire thrown with the free hand: 24 damage, out on frame 8, over by frame 23. The sword stays in the other hand. He hovers for a moment if it's thrown in the air. |
| Slot | **Agneyastra (the fireball)** | 40 | Four hand signs, a deep breath, then a great ball of fire: 48 damage and more from the blast, which throws back and sets alight everyone near it. About a second of standing still. |
| Slot | **Root Snare** | 30 | One sign, then both palms to the ground (frame 28). Roots run 235 px ahead and hold every grounded foe they reach for 3.2 s. 8 damage. They stop at walls and drops, and miss anyone in the air. |
| Slot | **Levitate** | 40 | Cupped hands lift (frame 28). Everyone within 85 px of the nearest foe ahead is drawn together and hangs in the air for 2.7 s, then falls: posture damage and a stagger. 4 damage. |
| Slot | **Frost Palm** | 30 | Palms pressed, drawn back, pushed out (frame 27). Freezes everyone within 135 px ahead for 2.7 s. 10 damage. The ice cracks when it is about to give. |
| E · Skill + Down | **Earth Ripple** | 40 | the hero plants the sword. Two stone waves go each way for 6 tiles and stop at walls and ledges. In the air it becomes a dive followed by the ripple. Passes under the Shield Brute's shield. |
| R · Skill + Up | **Rising Fang** | 20 | An upward spinning slash that hits repeatedly. Once per airtime. |

### Spell slots (`src/skills/slots.ts`, `src/ui/spellBook.ts`)
- **Four slots**, any spell in any of them, remembered by the browser. Putting a spell in a slot when it is already in another swaps the two. Earth Ripple and Rising Fang can be slotted too, and keep their own keys on a keyboard.
- **The book** stops the fight while it is open. Move to a spell and press the slot's own button, so choosing a slot teaches the button that casts it.
- **HUD:** the slots sit bottom left with their buttons and costs, then the tools and the flask with how many are left. Holding a trigger enlarges its four and shows their names.

### Holding a foe (`Enemy.snare`, `src/render/holds.ts`)
- **Three holds:** roots, ice and the lift. All of them break off what the foe was doing, even behind a raised guard. A held foe does not act, guard or recover posture, and takes every blow in full. If his posture breaks while he is held, the deathblow is open as usual.
- **Never for ever:** each hold in a row lasts 60% as long as the one before, and under 0.6 s he shrugs it off ("Resisted"). He forgets one hold every 10 s. Bosses are held for 60% of the time.
- **It costs nerve:** the cast can be interrupted by any hit, so it wants a gap or a deflect first.

### Casting with the hands (`src/skills/cast.ts`, `src/skills/fireball.ts`, `src/character/mudra.ts`)
- **Both hands are free.** The sword is put away first at three times the usual speed (`handsFree`), and drawn again afterwards if it had been out. With it already at the belt the cast is 7 frames shorter.
- **Agneyastra's four signs**, 7 frames apart: palms pressed, lotus, thumb upright (heat), flame. The hands open between them and strike together on each. Every sign writes a syllable of the name in fire (आ · ग्ने · या · स्त्र), adds a ring of petals to the seal on the ground, sounds a step higher and turns the light from chakra blue toward fire.
- **The lettering** (`src/render/script.ts`) is drawn stroke by stroke with a broad pen, so it looks the same on every device. It always runs left to right, whichever way he faces. A new word needs its strokes added to `LETTERS`.
- **Breath:** he leans back and draws the syllables and embers in, then steps forward and blows the little fire off his cupped palms.
- **Breaking off:** dash, jump or deflect at any time. Chakra is only spent when the ball leaves his lips. Being hit ends it too.
- **The signs are our own.** They come from Indian mudras and from what the spell does, and every shape is drawn here. Keep it that way: no signs, names or poses taken from another game or show.
- **More signs** for later spells: add a shape to `drawSign` and return it from the skill's `sign`. `cast.ts` has the shared parts: stowing the sword, the stance, leading both hands to a point, the bell, and the seal on the ground in the spell's colour.

### Flask, tools and the resting fire (`src/tools/`, `src/level/checkpoint.ts`)
Chakra comes back in the fight, so spells are for the fight. The flask and the tools only come back at a fire, so they are for the road: a level can be spaced by how many drinks it takes to cross.

| Carried | Uses | Notes |
|---|---|---|
| **Amrit Flask** | 3 | 50 HP on frame 27 of 46. Broken off before that, it costs nothing. |
| **Throwing Knives** | 5 | Three per throw, 8 damage each, out on frame 13. They seek a foe ahead a little. In the air: a somersault, then thrown down. A shield or a guard turns them aside. |
| **Sleep Dart** | 3 | Both hands, from one knee. 5.5 s of sleep (60% of that for bosses and foes of 120 HP or more, and less for each hold in a row, like the spells). Any blow wakes him and lands as an ambush. A small sleeper can be silently killed from any side. |
| **Smoke Bomb** | 2 | A bank 96 px each way for 6.5 s. Foes in it forget the fight and grope about (`Enemy.loseSight`), and nobody sees through it (`World.veiled`). The bank is drawn behind the fighters with only a thin veil in front, so the player can always see everyone. A foe who has just been struck knows where you are for about a second. The creatures that can't be crept up on are only shaken. Usable in the air. |
| **Fire Pot** | 3 | 50 damage at the centre, less at the rim (56 px), and 22 posture. The dots use the pot's own flight code (`flyPot`), so it lands where they say. Fuse 1.2 s from the throw. |

- **Aiming:** right stick, mouse, W / S, or a drag on glass. On a controller the pot stays in his hand while LT is down, because the thumb has to leave A to reach the right stick. Letting go of LT or pressing attack throws. Jump, dash or deflect puts it away unused; with LT held, B does that.
- **Resting** (`rest.ts`, `World.rest`): stick up beside a fire, with nobody after you. He sits, and everything he carries is full, the foes are back at their posts, and he will wake here. In the arena the fire burns near the left end. Waves no longer heal you, and the next one waits while you are near the fire.
- **Adding a tool:** a skill with a `stock`, registered with `registerTool`. Call `p.spend` on the frame it leaves his hand, so that a throw broken off costs nothing.
- **Not decided yet:** foes dropping flasks or tools.

### Adding a skill
1. Create `src/skills/mySkill.ts`. Implement `SkillDef` (see `skill.ts`): `start`, an `update` that returns `true` when the skill is done, and a `pose` for the rig.
2. Call `registerSkill(def)` at the bottom of the file.
3. Add `import './mySkill'` to `src/skills/index.ts`.
4. For a spell, give it an `about` line (that puts it in the spell book) and a picture and colour in `src/render/spellIcons.ts`. For a skill with a button of its own, set `input` instead.

The player state machine, the spell book, the HUD and the chakra cost checks all read from the registry, so nothing else needs changing.

## What we took from the reference games

| Game | What we took |
|---|---|
| **Celeste** | Coyote time (6 frames), jump buffer (7), variable jump height, half gravity at the apex, corner correction, a dash that pops up onto ledge corners, and all feel constants kept in one file. |
| **Nine Sols** | Parry as the main action. The perfect parry is rewarded with energy that powers offence. Red attacks that can't be parried, aggressive enemies with clear tells, and a boss guard meter that breaks after 4 perfect parries. |
| **Hollow Knight** | Down-slash pogo, hits feed a resource used for heals and spells, short enemy moves that are easy to read. |
| **Silksong** | A faster, more acrobatic hero, and an air dive that turns into the ground skill. |
| **Shovel Knight** | Pogo as a movement tool: off spike beds and lanterns over the Bronze Thorns pit. Very clear telegraphs. |
| **Sekiro / Dead Cells** | Strings of deflects on the enemy's beat, posture, Mikiri and the jump kick, a held thrust, heavy hitstop, attacks that can be cancelled. |

**Our own touches:**
- Movement:
  - The hero clings to walls (72-frame grip, then a slide) and can climb-jump up a wall face.
  - A grappling hook for crossing height fast, and for getting above a boss's shockwave.
- Ripple waves that follow the terrain.
- Stealth as a black silhouette: left still, he turns to face you on one knee and only the eyes are left.

## The heroes (`src/character/`)
Two looks over one skeleton and one move set; the numbers are identical. Choose on the title or pause screen. The choice is remembered.

- **The outfit, shared by both:** a loose long-sleeved tunic with a dark worked border down the front and a frayed hem, a black cloth wound and knotted at the waist, gathered dark trousers, strapped leather boots, a cord with an amber drop.
- **Veer:** ochre tunic, the turban's loose end hanging behind him.
- **Ira:** madder-red tunic, a long braid, gold at the ears. She stands a little narrower and sways a little more.
- **On the head, for either** (`outfit.head` in `warrior.ts`; W / S on the title or pause screen, remembered): a wound **turban**; the turban with a **thief's mask** over nose and mouth and a long scarf end; or a **hood** with a mantle and cloak, the face in shadow. Looks only.
- **Both:** a bronze ring at the wrist, and a brow mark that lights cyan with chakra. Cyan is kept for chakra alone, in the HUD too.
- **Two stances:** at ease, upright with the arms down; near a fight, wide and low (`p.ready`).
- **Shapes** (`shapes.ts`): tapered capsules for the limbs, spline outlines for the torso and cloth.
- **Rim light** (`warrior.ts`): each body layer is drawn into an offscreen canvas twice. The second copy is shifted away from the light, which leaves a thin edge on the lit side.
- **Cloth and hair** (`cloth.ts`): simulated. They cannot pass through the back, swing on after a dead stop, and stream up and behind in a fall.
- **In the air** (`Player.updateAir`, `src/player/poses.ts`): the pose is blended from three things.
  - *Place in the arc*, smoothed, so a cut jump or a bumped ceiling never snaps the body into a new shape.
  - *Travel:* a running leap opens into a long split; a jump from a standstill goes straight up with the legs under the body.
  - *Nearness of the floor:* in the last eight frames the feet reach for it, so a landing is met, not suffered.
  - The first frames show the push still running through the leg. Steering in the air leans the body. Each leap blends from the pose before it.
- **Feet in attacks and guards** (`Footwork` in `gait.ts`, `Player.stepThrough`): legs are not posed here. Each foot stands still in the world until it is given a step, and each step has a reason: gather the back foot if it was left behind, drive the front foot in with the blade, close the stance. The hips ride no higher than both legs can reach, and no lower than a standing knee bent about 65 degrees (45 in the ready stance, `READY_HIP`); the knees follow from hips and feet. `DRIVE` in `combat.ts` sets each cut's hip height, weight shift and stride. The last step ends exactly in the ready stance, so nothing shuffles afterwards.
- **The foot itself** (`footShape` in `warrior.ts`): heel, arch, ball and toes. It turns on the ball, never on the toe tips: as the heel rises the toes stay flat on the ground and bend at their root (`tdF`, `tdB`). The ankle has limits both ways, so a foot in the air hangs naturally. A walking step lands heel first; a run lands nearly flat.
- **Posture:** the heroes stand straight, chest open and chin level, at ease and on guard. Only the run, the dash and the sneak lean, and those only a little. Cuts and guards are keyed with a lean that `upright` in `poses.ts` trims, so the drive comes from legs and hips and not from folding over.
- **Sheathe and draw** (`src/player/sheath.ts`, `Player.updateStow`): the scabbard hangs at the far hip. The gestures are arm movements laid over whatever the legs are doing, so they work while walking, running or jumping.
  - **Sheathing** (0.8 s): the blade is flicked clean, turned over, and run home with a click. **Drawing** (0.7 s): the hand closes on the hilt, pulls, and holds the blade level for a moment.
  - **It never costs anything in a fight.** An attack with the sword at the belt draws inside its own wind-up, with the same hit timing. Guarding, deathblows and sword skills put it in the hand at once. The Fire Dart, the flask and the thrown tools leave it where it is. The sleep dart and spells made with both hands put it away first.
  - With the sword away the hero stands at ease even near a foe, and both arms swing in the walk and run.
- **Out of an attack:** besides attack, jump, dash and deflect, walking off also ends the follow-through, from 40% of it (60% for the heavy cut and the thrust).
- **The Dvarapala's back foot** (`Plant`) holds its ground and catches up. His front foot is left exactly as keyed, because it is the parry signal, and he has finished travelling when it stamps.
- **Double jump** (`Player.airJump`): one per airtime, given back by the ground, a wall, a pogo or a hook. The stick redirects it completely, so it can carry on, stop short or turn back over a foe's head. It is drawn as one forward somersault with a ripple of chakra under the foot. A press just before landing becomes a normal jump instead.
- **Skeleton** (`skeleton.ts`): a lower and an upper spine, shoulders and hips that twist against each other, two-bone leg IK, and a whole-body spin for the wall-kick somersault. `yaw` shows the body front-on for a moment in a turn; `fore` points the blade at the viewer, so it can pass from front to back without cutting through the floor. `edge` rolls the wrist, `two` puts the far hand on the hilt, `front` is the kneel facing the viewer.
- **The sword** (unchanged from before): one shape everywhere, with a shallow curve, the edge on the outside, a dark back, a bright temper line, a round guard and a long wrapped hilt. At rest the edge faces down; in a cut it leads. It turns over in the hand, never flips.
- **Ground movement** (`gait.ts`): not a looped animation. A foot that touches down is locked to that spot in the world, the hips travel over it, and the legs are solved to fit, so feet never skate. Starting, stopping and turning fall out of the same system: he pushes off, takes a settling step, or digs a foot in and pivots. Walk, run and sneak are rows of numbers at the top of the file (stride, duty, lift, lean, arm swing).
- **Changing pose** (`Player.animate()`): when the kind of movement changes, the gap between the old and new pose, and its speed, go onto a damped spring that dies away. Momentum carries through every transition. The `SPRING` table sets how fast each move takes over.
- **Weight:** landing speed pushes the legs down, so a short hop barely bends them and a long fall folds him.
- **Attacks** are keyed so each cut is one continuous sweep, with the shoulders turning through it. Frame data is unchanged.
- **Sword smear:** a pale crescent of light that fades along its length.

### Character Lab (`lab.html`)
Open `http://localhost:5173/lab.html` to judge the character on its own stage. It has:
- a demo reel that runs through every move;
- slow motion and frame-stepping;
- a pose gallery, a bone overlay and a **contact sheet** of every pose (also `lab.sheet([...])` from the console);
- scene, paper and dark backgrounds;
- **filmstrips**: `await lab.shoot('run')` (or `'double'` for the double jump) in the console lays a move out frame by frame and reports how far planted feet slide per frame (names are in `SHOTS`, `src/lab/lab.ts`);
- **a checker**: `await lab.check()` plays every shot and reports bent wrists, a blade under the floor, jumps and broken numbers;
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
  - **Enemy guard / the hero deflected:** mid, shorter clashes with a scrape.
- **Blood:** each cut layers the blade with a wet squelch (a falling band-pass), a soft body thud and a few droplet ticks. A kill adds a body drop. The deathblow adds the pressurized hiss of the blood fountain.
- **Hook:** the chain paying out with metal ticks, the claw biting, then rushing air while reeled in.
- **Small foley:** footsteps timed to the run cycle, a skid when you turn hard, a scrape on a wall slide, the scarf flapping on jumps, and a faint ring when the blade settles after a combo.
- **Ambience:** quiet mountain wind and an occasional distant wind chime.
- **M** mutes everything.

## Blood and hit effects (`src/render/particles.ts`)
- **Hits:** blood flung along the cut, away from the hero: a tight cone of fast fine droplets drawn as streaks, heavier drops that arc and fall, and a short mist puff. A red wound line stays a moment under the white slash line.
- **Stains:** heavy drops that hit a floor or wall leave a stain: flattened on floors, stretched on walls. Stains dry darker and fade after about 25 s (at most 140 at once).
- **Kills:** a bigger burst. **Deathblows** get Sekiro's fountain: a jet of blood sprays upward from the foe for 0.75 s.
- **the hero** bleeds too when hit.
- **Constructs** (the training post, lanterns, the bronze Jade Sentinel) never bleed: they spark and ring instead.

## Grappling hook (`src/player/grapple.ts`)
- **Hook rings:** iron rings hung on chains from rock or from lashed beams.
- **Targeting:** the ring the hero would throw at gets a gold reticle and the hook key's glyph. It must be within 280 px and in line of sight, and never below the hero. Rings ahead of the hero are preferred. Other rings nearby show a faint ring so you learn where they are. The camera leans toward a marked ring so it is never off-screen.
- **The throw:**
  - **Wind-up (7 frames):** the claw flies out on a sagging rope and the hero hangs in the air.
  - **Reel-in:** the rope bites and the hero is pulled along it, accelerating to 760 px/s.
  - **Fling:** at the ring the hero is flung up past it (430 px/s) with the air dash restored.
- **Chaining:** rings chain in mid-air. The ring just left is skipped until the hero lands, so the aim moves on to the next one. Jump during the reel-in to let go early and keep the momentum.
- **Touch:** a पाश HOOK button appears left of Jump only while a ring is marked.

## Tuning
- Press **F2** in game for the dev panel (`src/ui/dev.ts`), or pause and click **Dev** at the left edge. It puts any foe in the arena in front of you, as many as you like, and makes chakra, health or tools unlimited (an ∞ shows). It also sets the size of the chakra bar and how fast it fills. Spawning or clearing stops the waves; **Normal waves** brings them back. If you die, the foes still standing return. The unlimited switches are remembered; the rest resets on reload. A new foe needs a line in `FOES` to appear there.
- Press **F1** in game to open the debug panel. It shows hitboxes, the current state, the parry timeline and a gamepad readout, and lets you edit every value in `src/tuning.ts` live.
- Main values:
  - **Running:** 180 px/s, reached in about 7 frames and stopped in about 6. Turning round brakes harder (`groundTurn` 2500). The run cycle uses a 100 px stride.
  - **Jumping:**
    - gravity is 1550 going up and ×1.32 coming down, so falls feel heavier than rises;
    - jump speed 550 gives about 3 tiles of height and about 4.4 tiles across on a full running jump;
    - in the air, turning round takes about 0.25 s (1350) and letting go keeps most of the arc (decel 620);
    - the second jump (500) adds about 2.5 tiles from wherever it is used.
  - **Hard landings:** a drop of more than about 7 tiles costs 7 slowed frames.
  - **Dash:** 470 px/s on average for 12 frames, bursting out at 570 and easing to 370.
  - **Parry:** perfect window 10 frames (5 when mashed), block 24 frames.
  - **Hitstop:** light 5, heavy 9, deflect 4 frames.
  - slow motion 0.3× for 0.25 s.

## The arena (`src/level/court.ts`)
A fighting-game stage: one flat floor 640 px long, closed at both ends. The picture around it is one of the places in `src/render/places.ts`; they share the floor, so changing it changes nothing about the fight. The choice is remembered.
- **The Jungle** (`src/render/jungle.ts`): morning light through the canopy onto a waterfall and a temple tower the trees have grown over. Four painted distances, pale with mist far off and almost black close by, plus out-of-focus leaves in front. Each distance is painted once onto its own sheet. Light shafts, water, vines, birds and fireflies are drawn live. Old paving goes under moss, and two great trees close the ends.
- **The Temple Court** (`src/render/stage.ts`): dusk sky and a low sun behind a tall temple spire, a hazy far bank, an old banyan and a broken wall, then a colonnade with marigold garlands, bells and oil lamps. It is composed around the middle of the court and does not repeat.
- **Depth:** the layers move at different speeds. Colours pale and warm with distance, and lit haze lies right behind the fighters so their outlines stay clear.
- **Floor:** drawn as a plane in perspective. Fighters have soft contact shadows, which shrink as they jump.
- **Waves** (`waves` in `court.ts`): one Padati on patrol, then two, then the Dhalait, then the Gadadhar, then the Dvarapala, then round again. 5 s after the last foe of a wave falls the next walks in from the far end, unless you are beside the fire. If you die you retry the same wave.
- **Another place:** write a class that fits `StageArt` (`stage.ts`) and add it to `PLACES`.

## Parked: Mist Temple Ascent (`src/level/level01.ts`)
The first level, from before the change of setting. Not reachable in the game.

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
   - **Cue:** when the hero is in range above a lantern, it brightens and shows a ring and the attack key.
6. **Shield Gate:** a Shield Brute. Beat it with a parry stagger, a ripple or a pogo, or bait its red charge into a wall.
7. **Jade Sentinel arena:** a 2-phase boss.
   - Phase 1 is melee strings, a leap slam and orbs.
   - The roar at 50% starts phase 2, which adds red thrusts and shockwaves you jump over.
   - 4 perfect parries break its guard.
   - Two hook rings hang over the arena's platforms. From a platform, or from the top of a jump, hook up to get above a shockwave.

## Known limits
- **Controllers** (`src/core/gamepad.ts`, `src/ui/padSetup.ts`): the Gamepad API. The pad in use is the one last pressed. Pads without the browser's standard mapping start from the common DirectInput order, and any pad can be given its own buttons, saved by its id. They are read on every drawn frame as well as every step, so a quick tap in slow motion is not lost. Not yet tested here with a real controller; F1 shows raw buttons and axes.
- Rumble needs a browser that supports `vibrationActuator` (Chromium).
