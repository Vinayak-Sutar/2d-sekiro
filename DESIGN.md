# Ink & Ember — combat prototype

A small 2D sword-fighting slice set in an imagined ancient India. **Veer** or **Ira**, a young warrior of your
choice, walks into a clearing by a lost temple and fights the men who guard it.
Everything is drawn in code (no image assets). The game uses TypeScript, Vite and Canvas 2D.

**The current direction**
- **Chakra** is the energy behind every skill: one bar of 100 under the health bar. A larger chakra skill system comes later.
- **Every attack can be blocked and deflected unless it is marked.** No flash, ring or ping says when: the enemy's movement does (see *Designing a readable enemy*).
- **One enemy at a time.** The Dvarapala came first, then the Padati, a basic foot soldier, then the Gadadhar, a slow mace-bearer, then the Dhalait, a shield-bearer. The next one is started when these feel right.
- **The Jungle is the testing ground** (the default place): people to talk to on the left, the training ground on the right (see "The testing ground"). The Temple Court is the plain arena with its waves. Both are chosen on the title or pause screen. The earlier level and its enemies are still in the code but not in the game; the enemies can be fought in the Character Lab.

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
| High deflect · high guard | **W** (+ A / D) with deflect | Stick up (+ left / right) + LB |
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
5. **Dodge away, not through.** The dash slips a blow for its first 10 frames (`T.dashIFrames`, kept in `Player.dodgeT`) **only if it is moving away from where the blow comes from** (`srcX` of the hitbox, or the projectile's tail). Dashed into, a blow lands as if you had stood still. Being hit ends the dodge.
   - **Why:** this is a parry game. Blows are met with the blade; the dash is for leaving, as with Sekiro's grabs and sweeps, not for passing through a swing untouched. Some designers argue that a dash with invulnerability defeats the point of dodging, since you can dash straight through anything.
   - **The one exception is the marked thrust:** dashing into it is the stamp counter (Mikiri), checked before the dodge.
   - Leaving is still safe: the dash covers about 94 px in 12 frames, so a dodge away from a grab or a lightning strike carries you out of reach.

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
- **The high guard (Up with deflect).** The blade goes flat over the head. Up+Left or Up+Right turns Sen to that side first, and a held guard follows the stick.
  - A shot falling steeply (more than about 35 degrees) is met only by the high guard, turned to the side it comes from. Straight down, either side will do.
  - The high guard leaves level shots to the ordinary one. Blows of the blade meet either guard.
  - So a foe or boss that shoots from above (the Lantern Archer from close under it, a later boss from the upper left or right) asks for the high guard. Try it with **Shots from above** in the dev panel.
- **Deflects** fill it most (`enemyDeflectPostureMult`). Hits that land fill it a little (`hitPostureMult`). A **Mikiri** fills 30% and a **jump counter** 30%.
- Posture recovers after a short pause, and **more slowly at low health**. Wounding a foe makes breaking it easier.
- **Full posture = broken.** It kneels for about 2 s with a red seal, and **Attack** performs a **Deathblow**.
  - The Jade Sentinel has **two Deathblow marks**. The first cracks it into phase 2.
  - **No word and no ring on a Deathblow: its weight is the gore.** The kill opens an artery that jets in beats, the point runs with blood while it is inside, the blade stays red until the shake-off flings it away, and a pool spreads under the body.
  - **Every foe has its own Deathblow scenes, one from the front and one from behind** (`src/combat/kills.ts`). Each scene holds both bodies' keys side by side, so the blade and the wound stay in time. The foe is held in the scene (`slain`), falls on his back or face down, and lies a moment before the ink takes him.
    - **The side is wherever Sen stands.** A broken foe attacked from behind gets the takedown from behind, not the front kill.
    - While the blade is inside a foe it is drawn under his body, so it vanishes into him and the point comes out the far side, dripping.
    - Padati: a rising cut, then a cut straight down that drops him to his knees. From behind (the takedown): a hand clamped over his mouth, a short struggle, the blade driven up through his back and out of his chest, held until he goes still, carried down to the ground, and only then drawn out.
    - Dhalait: his shield is cut out of his hand, then the thrust goes through him. From behind: a hand over his mouth pulls his head back, one cut across his throat, and he is let down to the ground while he claws at it.
    - Gadadhar: on his knees he is still tall, so the hero leaps and drives the point into his collarbone. From behind: a cut behind the knee, then the point into his neck.
    - Dvarapala: a rising cut, a cut down, then a low cut right through and past him; he falls only after the blade is shaken clean. From behind: a leap onto his back and a ride down.
    - Older foes without scenes of their own get the Padati's front kill while held still, and the old blow from behind.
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

**Perilous attacks** are the marked exception, and cannot be guarded. The Dvarapala has none; the older enemies in the lab and the bosses do.

**How they're shown: three signs** (`src/ui/perilCue.ts`). Until 2026-12-23 every kind had one shared sign, a red Japanese 危 as in Sekiro. The user asked for a sign that belongs to this game and tells the three answers apart. **The red is his blow, the gold dot (the bindu) is you, and the dot goes where you should be:**

| Sign | Means | Answer | Its sound | The body says the same |
|---|---|---|---|---|
| **The spear**, the dot dropping onto its shaft | a thrust | **dash into it** and step on it (Mikiri) | two notes of steel, climbing | the point drawn back level, aimed at you |
| **The half moon**, the dot rising above it | a low blow | **jump**, and land on him (the jump counter) | two low drums | the weapon or the body goes down to the ground |
| **The noose**, the dot leaving it | a grab, a breath, a weight coming down | **dash away** | a rope creaking tight | hands thrown open, or all of him lifted up |

- **They differ in shape, in the way the dot moves and in sound, never in colour alone**, so they work for colour-blind players and against any background. All three are red, because red means one thing: a guard won't stop it.
- **A brush stroke shows where the blow will go** for the first 26 frames: level at the chest, along the floor, or a ring on the ground round a great beast. Bosses who leap (`roams`: Vrika, Maha Gadadhar) and men who lunge to grab have none, because it would mark ground they're about to leave.
- The pause screen explains the three in one line.
- **Dev panel:** **Coloured signs** also gives each its own colour (red, amber, violet). **Danger hints** adds the old teaching aids: badges with words, the ground covered, and the key over the hero's head.
- **Other ways, not chosen:** colour only (fails for colour-blind players and against sunset or fire; the user disliked the amber badge); the word or the button on screen (tells the answer, so nobody learns to read); the weapon itself glowing in three ways (beautiful, but lost on a crab or a cobra); sound only (nothing with the sound off); three Devanagari letters (only for those who read them).

**Every boss of the coast asks for all three answers, or two.** The user: "u just kept jump counter for every brut attack". Counted then: Chekavar and Karkata had nothing but jumps, and only Rakhandar had a thrust.

| Boss | Spear: step on it | Half moon: jump | Noose: get away |
|---|---|---|---|
| **Chekavar** | the ribbon wound at his hip like a drill, then let go (new) | the ribbon along the ground | none |
| **Karkata** | the great claw shut and drawn back, then straight out (new) | the rake; the burst out of the sand (the bell) | stands on its toes and sits down (was a jump) |
| **Tandel** | the anchor in both fists, as a ram (new) | the anchor hauled home; the stamp (now rare) | hands that throw |
| **Kalinga** | the head low and drawn back, then along the floor (new) | the tail | the coils |
| **Rakhandar** (unchanged) | the thrust | the low cut | the fire (leave at the sign: it lasts) |
| **Makara** | the trunk stiff as a spear, crouched low (new) | the tail | the breath in |

- What's stepped on is **held to the ground under Veer's foot** (`pinned` poses in `beast.ts`; `under()` for the men), and each has its own words: Ribbon, Claw, Anchor, Head or Trunk Pinned.
- **Right up against him, any dash counts as stepping on it** (`checkMikiri`). Before, a dash "into" him went out through his back and into the blow.
- `cine/signs.ts`: `check` tries every answer from several distances, `strip <who>` draws the thrust and the stamp, `sheet` draws the signs. `cine/tones.ts` measures the sounds.

**The jump counter** (sweeps only): jump over the blow and come down **on** the one who struck it. Pressing jump nearby is only a jump: nothing happens until his feet are on him.
- Hold towards the foe and the jump carries him there (`steerOnto` in `player.ts`); let go or pull away and it's an ordinary jump. A down-strike onto the foe counts too. The foe can be landed on for `kickAfter` frames after the blow.
- Every foe says where he can be stood on (`perches()` in `enemy.ts`) and how he is finished (`mount`).
- **One movement, not four** (the user: "still feels clunky"). The fall is the windup: over a foe Veer drops faster and takes the shape of the blow in the air (`divePose`). **The landing is the blow.** Then his legs give and throw him off, 8 to 13 frames later, keeping the speed he brought. It used to stop him for about 0.75 s: landing, waiting, striking, slow motion.
- **Four finishes** (`src/player/mount.ts`): **heel** (men: Chekavar, Senapati, Meghanada), **cut** along the back, the only one that comes after the landing (Vrika, Rakhandar), **stamp** with both feet (Tandel, Maha Gadadhar, Gajraj's forehead, Karkata's bell, which rings), **plunge**, the blade driven in (Kalinga's head or coils, Makara's nape or back).
- **What you see and hear** (`src/combat/jumpCounter.ts`): a gold lotus struck open under his feet (nothing else in the game looks like it), a flash, dust and a pushed wave along the ground, and one sound of its own (`stomp`). **Then what that foe is made of:** spring steel sings, straw crunches and anklet bells shake, an anchor's chain rattles, plates clash, scales crack, a bell rings on; and his own voice a moment later. Every new foe needs an entry in the `OF` table there.
- He leaps off backwards; hold forward to go over the foe.
- `cine/mount.ts`: `check` tries 20 jumps on every boss, `strip <who> close` pictures one frame by frame.

**The teaching aids** (Danger hints):

| Kind | Badge over the enemy | On the ground | Answer | Reward |
|---|---|---|---|---|
| Thrust | Red diamond, arrow pointing at you | The lane the point will travel | **Dash into it** (Mikiri) | Posture +30%, a long stagger with the weapon pinned to the ground |
| Sweep | Amber plate, curved arrow | The disc the blade will cover | **Jump** over it and land on the attacker (the jump counter) | Posture +30%, stagger, a leap off |
| Grab | Violet | none | **Dash away** (a dash into it is caught) | The Oni Monk slams the hero for 26 |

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

### The small ones (`src/enemies/critter.ts` and five files beside it)
Five foes with a hit or two in them, no posture and no bars. Each has one blow, one shape that tells you about it, and one clever answer beside the plain one. Each also plays on something the others don't: noise, looks, a direction, a weapon to be used, a missile to be returned. They wait for one another as the soldiers do (`Critter.crowded`), so there is one tell to read at a time.

| | hits | damage | tell → lands (frames) | plain answer | clever answer |
|---|---|---|---|---|---|
| **Chamgadar**, fruit bat (`chamgadar.ts`) | 1 | 10 | 30 → 46, wings thrown wide | cut it as it dives (13-frame window) | creep under it and it never wakes; a deflect drops it on the floor for 110 |
| **Matka Chor**, pot thief (`matka.ts`) | pot, then 1 | 11 | 30 → 58, squats and shivers | step aside, hit him while he is dizzy (52) | spot which pot has eyes; run him down for his gold (up to 16) |
| **Bichhu**, scorpion (`bichhu.ts`) | 2 through the shell | 13 | 40, tail drawn back and up | thrust or fire, which go through the shell | turn it over (low cut, stab from above, deflect, blast): 130 frames when one cut kills |
| **Kathputli**, string puppet (`kathputli.ts`) | 4 | 12 | 38 → 49, hauled up and back | hit it, and it swings away | cut the strings (up-cut, any cut in the air): dead at once, double chakra. Or swing it into its friends: 20 |
| **Golandaz**, bombardier (`golandaz.ts`) | 2 | up to 22 | 42 to the throw, then a 118 fuse | close in, he has no other weapon | cut or deflect the pot back to him; its blast hurts everyone. Set him alight and the basket goes up |

- All their blows can be blocked and deflected; the perfect window lands within about 10 frames of contact for each.
- Matka Chor sits among real pots and is drawn by the same function. If he reaches a whole pot he hides in it (twice at most), and that pot's gold is his.
- Chamgadar goes home if the hero leaves, or if it is more than 420 px from its perch.
- `bash cine/critters.sh` fights all of them with the hero's own buttons, in a few seconds; `bash cine/run.sh crittersheet bichhu` draws one in every state.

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
  - **Feint:** he coils as if for the first cut, then hops back into a marked thrust (Mikiri).
  - **Iai flash-step:** he sheathes his sword, a glint shows at the hilt, then one draw cut crosses the room. A deflect takes a big chunk of posture and staggers him.
  - **A marked thrust and a marked sweep.**
- **Phase 2:**
  - every windup is 15% faster;
  - a marked thrust can break off the middle of a string;
  - a rising cut follows the sweep to catch a jump, so deflect it in the air.
- **Mikiri and jump counters** take only 60% of their usual posture share from him (`answerPostureMult`).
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
| Slot | **Vayavya (the wind)** | 30 | The wind's sign, both arms swept back, then thrown forward (frame 31). It runs 238 px ahead, a little weaker at the far end, and stops at walls. 8 damage; the harm is in what they are blown into. See "The wind". |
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

### The wind (`src/skills/wind.ts`, `src/combat/blown.ts`)
How far a foe goes depends on `Enemy.bulk`, which any later pushing move should use too.

| Bulk | Who | Carried, from close by | What happens |
|---|---|---|---|
| 0 | small creatures | 200–265 px | over and over through the air; the pot thief and the bat do not survive the landing |
| 1 | Padati, Dhalait, Golandaz | about 150 px | off his feet, on his back; 14 damage with the landing |
| 2 | Gadadhar, Dvarapala | about 95 px | driven back on his feet and shaken; 10 damage |
| 3 | champions and bosses | about 30 px | gives ground, goes on with what he was doing; 4 damage, 8 posture |
| 4 | the elephant | 8 px | hardly notices |

- **What he meets on the way:** a wall (up to 14 more, and posture), another foe (9 to both, and that one is blown too), a long fall (up to 24 more).
- **Pits of spikes kill** anyone the wind can carry, in every level (the Jungle's thorns, the Castle's spears, the Canopy's thorns), however he gets there. The kill counts and pays as usual. A boss digs in at the edge; if one ever does land on spikes he loses 40 and drags himself out.
- **With the other spells:** a lifted man counts as one bulk lighter, so Levitate and then the wind carries a Gadadhar into a pit from further off. Ice breaks and cuts for 12. Roots hold him to less than half the way.
- **It sends back** shots and bombs, but not what runs along the ground. It clears smoke, breaks pots and swings a puppet on its strings into whoever is behind it.
- **Foes never walk into spikes by themselves** (`Enemy.edgeAhead`); before this they could step into a shallow pit unharmed.
- `bash cine/wind.sh` checks every foe, the pits, walls and the odd cases in a few seconds.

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

## Canopy Climb (`src/level/canopy.ts`): the first level built to be played through
The flat court stays the testing ground. This is the first level about going up: one clearing 64 x 64 tiles (2048 px each way), climbed from the forest floor to a shrine in the crowns. The camera's room is the whole clearing.

- **Measured against the hero** (`jumpsim`): a jump rises 103 px (3.2 tiles) and carries 141 px from a run. With the second jump it rises about 189 px (5.9 tiles) and carries up to 255 px (8 tiles). So:
  - stepping branches rise 3 tiles with a gap of at most 3;
  - the one bigger step, from the Root Bridge to the carved stone, rises 5 (the second jump);
  - the thorn pit is 5 wide (a running second jump);
  - the hook branch is 7 above the terrace, out of any jump, and its ring is 260 px up, inside the hook's 280.
- **Route:** Forest Floor (row 58) → three branches → Fallen Shrine (49, right) → three branches → Root Bridge (40, left, a rest fire on its stone) → carved stone → Banyan Terrace (29, right) → four branches → Canopy Shrine (17, left, the Dvarapala).
- **Side ways, each paid with a relic:**
  - past the thorns;
  - drop through the bridge onto a hidden branch;
  - the hook ring;
  - the wall-kick shaft behind the terrace, entered by a gap under its wall (two of his heights, so the first kick can't carry him back out);
  - two branches above the shrine.
- **Foes** keep to their ledge: a grounded foe already won't walk off a drop deeper than about 100 px. Several are `posted` facing away from the way the player comes, for silent kills.
- **Rest fires:**
  - the start;
  - the Root Bridge's stone;
  - the foot of the shaft, past the terrace's foes rather than among them.

### The look (`src/render/canopyArt.ts`, `LevelRenderer` with `theme: 'jungle'`)
- **Backdrop:** three distances of trunks, each painted once onto a strip that repeats sideways and is only as tall as that distance ever shows. Far strips move least, so theirs are shortest. Mist lies between them. Light shafts from the canopy grow stronger the higher he climbs; fireflies gather near the dim floor. The whole sky goes from crown light to green dusk with the camera's height.
- **Tiles:** stone is darker and greener, with moss on the rim and fern leaves on top. A one-way tile is a length of branch: bark, a stub, a twig and a spray of leaves at each free end, and creepers under it. Nothing on the top line grows tall enough to hide a foot. Creepers hang under stone too, in place of the temple's lamps.

## Castle Keep (`src/level/castle.ts`): the climb taken indoors
Five storeys of one old hill fort at night, 80 x 80 tiles, each crossed from end to end. The stair between two storeys has fallen, so the way up is over what is left of it. Names and signs are plain placeholders; it has no story yet.

- **Route:** Gate Hall (floor row 76, left to right) → Armoury (63, right to left) → Hall of Lamps (50, left to right, on beams over a pit of spears) → Upper Gallery (35, right to left) → Throne Room (22, the Dvarapala before the dais).
- **Measured** as the canopy is: no step of the way up rises more than 3. A full running jump just clears the first pit; the second jump makes it easy.
- **Relics:** along the Gate Hall's rafters; on the hook's beam; over the lamps; up the kick shaft; in the throne room's roof.
- **Rest fires:** one in every storey but the Armoury, the last just inside the Throne Room.
- **The look (`src/render/castleArt.ts`, `LevelRenderer` with `theme: 'castle'`):** each storey has its own wall of two bays, painted once and laid in turn (`Storey` in the level: ceiling, floor, kind). It moves with the level; its windows are cut right through to a night sky that moves slowly behind. Torches, lamps, and dust in the moonlight are live. A one-way tile is a timber hung on chains from whatever is above it, or let into a wall.
- **Who is where:** each storey brings one new small foe (see 'The small ones'): bats over a man with his back turned and a thief by the stair in the Gate Hall, scorpions in the Armoury, a bombardier across the pit in the Hall of Lamps, a puppet hung between two men in the Upper Gallery, puppets and bombs with the soldiers in the Throne Room. 29 foes in all. Foes out of view are not drawn (`World.draw`).
- **Check:** `bash cine/run.sh castlecheck route` jumps every step and every relic with the real hero; `foes` checks footing; `map`, `views` and `cost` draw and time it.

## The Battlefield (`src/level/field.ts`, `src/battle/`): a prototype
Asked for as "horizontal, not vertical, and a battle, with allied troops". 270 columns long, a few small steps, nothing to climb. What changes along the way is what the battle asks: break a line, cross open ground, guard something slow. Every stretch ends in a duel.

**Two sides** (`battle/sides.ts`). Every soldier was written to fight the hero: he looks at `w.player`. In a battle each has a `mark`; if it is another soldier, then for his turn `w.player` *is* that man (a `Mark`) and `w.enemies` are his own comrades. So any foe can fight on either side with all he can do. Nothing of such a fight stops the clock, shakes the picture much, pays chakra or gold, or counts as the hero's.
- What an ally swings is a hitbox of team `melee`: only the enemy feels it. An enemy's blow hits the man he is fighting *and* the hero if he stands in it: a blow that can be seen can always be deflected.
- **The hero decides it.** Soldiers do half damage to each other and turn 45% of blows. With the hero within 170 px, his men do not finish a foe: they break his stance and leave him open for a deathblow.
- **Who fights whom** (`Battle.pair`, six times a second). Two may come for the hero, plus any he has struck, the bombardiers and the commander. The rest pair off with his men. Turns to strike are taken per target, not per field.
- `order`: a column he has been told to go to. Allies use it to keep station round the hero, the ram's crew to push, the wall's men to jump down.

**The course of it** (`battle/battle.ts`): a list of beats, each with a column where it opens and its waves, or a champion. A beat won stays won. Dying or resting sets up the current beat again.

After the first playtest ("very crowded") there are 2 men and a flag instead of 5, waves of 2 or 3 instead of 4 or 5, and other men's fights drift at least 175 px away from the hero (`clearance`). At most 7 fighters are on screen, both sides together. The crowd is in the background now.

| Beat | Opens | What it asks |
|---|---|---|
| Open Field | col 34 | 7 men in 3 waves |
| **Maha Gadadhar** | 71, ring 66-90 | The mace. His leap is the thing to learn: jump the wave when he lands |
| Arrow Ground | 96 | 4 men, and a volley about every 6 s: 84 frames' warning, 236 px wide, one wound of 12 however many arrows hit |
| **Pattadhar** | 139, ring 134-158 | Two gauntlet swords: a rhythm of right, left, both. The wheel: five spins 18 frames apart |
| Palisade | 167 | The ram: only moves with men on it and no foe within 130 px. 4 blows crack the gate |
| **Gajraj** | at once, ring 164-188 | The elephant that breaks the gate from the other side |
| Enemy Camp | 204 | 5 men in 2 waves |
| **Senapati** | 241, ring 236-260 | The commander, two deathblows. In the second life his archers shoot when he drops his sword |

**A champion's stretch** (`battle/entrance.ts`, `battle/arena.ts`, `enemies/champion.ts`).
- *Entrance*, 4 to 6 s, the first time only; holding dash for half a second skips it. Three of his men are ahead; the champion throws all three (`Enemy.hurl`), the rest run. The hero's buttons are off and he cannot be hurt. Each entrance shows the moves that matter in the fight: the leap, the wheel, the charge and the tusks, the three-cut string.
- *Ring*: wreckage burns at both ends, 24 columns apart. Nobody else is inside. The picture keeps to it.
- *After*: the fires go out and his men come running back. A retry goes straight to the fight.
- *Gajraj* needs room to charge: stay within 160 px and it rears up and stomps instead. *It is not killed.* The last blow is for the driver; the elephant gets up and walks home (`spared`).

**Balance sheet.** Allies: Padati or Dhalait at 1.35 x health; a fallen one is replaced after 3.5 s. The champions are in the boss ledger below. A scripted fighter (guards 3 blows in 4 in the open, "good" in the rings) wins the whole field in 4 to 5 minutes with 0 or 1 deaths. Not yet tuned by a real player.

**The look** (`render/fieldArt.ts`). Sunset through smoke; four distances of army, the nearer two a flip-book of three drawings; elephants, tents, a fort. Our side sea green and white, theirs dark red, down to the flags. Soldiers not fighting the hero keep each drawing for three frames (`battle/sketch.ts`): a dozen men cost about what the castle does.

**Checks:** `bash cine/field.sh` (whole battles), `bash cine/duels.sh scene close film` (entrances, rules, pictures), `bash cine/bots.sh 6` (the balance measure); more pictures with `bash cine/run.sh fieldcheck moments` or `views 24,50,84`.

### Pran, gold and relics (`src/level/loot.ts`)
- **Purse** (on `World`, kept across `World.load`):
  - pran and gold;
  - the relics found, as `level:relic`;
  - the pran lost on dying, with where and in which level.
- **Pran:** each fallen foe gives his worth (`WORTH`, by name: Padati 30, Dhalait 45, Gadadhar 60, Dvarapala 160). It leaves the body as 3 to 10 wisps that arc out and home in on him; it is counted as each one arrives. Practice targets give none. Resting brings foes back, so pran can be farmed, as in a souls game.
- **Death:** `respawn()` leaves all his pran at his last safe footing, as a pale flame. Touching it gives it back. Dying again replaces it, with nothing if he had nothing, so the old one is gone.
- **Gold:** whole coins (big ones worth 5). They are thrown out, fall, bounce and settle on stone or branch, and are pulled in once he is within 80 px.
  - Pots: 4–9 gold.
  - The chest: 60 gold, in two strikes.
  - Foes: a 60% chance of a little.
- **Breaking:** any of his hitboxes breaks a pot or strikes the chest, fire included (`Loot.strike` from `resolveHits`).
- **Relics:** walk into one. It shows its name and count and holds the frame for an instant. Each of the five is drawn as itself: conch, rudraksha beads, peacock feather, temple bell, lotus seal.
- **HUD:** under the bars, the pran flame and count, any pran waiting where you fell, the gold coin and count, and one diamond per relic in the level. A number that has just grown burns white for a moment.
- **Levels and places** (`render/places.ts`, `main.ts`): a place now names its level. Choosing one in another level calls `World.load`, which resets the level and its foes, loot and fires but keeps the hero and his purse.

## The coast: Samudra Kot (`src/level/coast.ts`, `src/coast/`, theme `coast`)
A shore under the Western Ghats and a fort standing in the sea off it. 420 × 58 tiles, six fires, six relics, 33 small foes and six rings. All names are placeholders and there is no story in it.

**The shape** (what we took from Stormveil and from metroidvania maps):
- **The way on is seen before it can be used.** He wakes beside a water-gate with the jetty behind it, and the fort on the horizon. The gate only opens from the other side, so the first half is a loop: left along the shore, down, and back underneath, to come up behind it.
- **Then a crossing, then the fort.** The view changes with the ground covered: noon on the shore, dark in the caves, sunset on the sea wall.
- **A fire before every hard ring.** Three hard bosses stand behind mist (`fog`), three champions in the open.

**One idea, taught, tested and turned: the water carries him.** (And since the second version he can go under it.)
| Where | The toy | What it asks |
|---|---|---|
| Tide pools | the tide comes and goes by itself | wait, float, step out |
| Grove | leaning palms: stand on the crown, it bends, jump and it throws him (6 tiles) | time the jump; squirrels throw coconuts he can deflect |
| Blowholes | a vent bubbles, then blows for 1.3 s | ride one to the next over urchins, off jellyfish (down + attack) |
| The throat | a shaft down, and a spout back up | the way back is always there |
| Bell chambers | strike a bell and the water comes, and a slab shuts behind it | raise the floor when *he* wants it |
| Strait | a ferry that goes when he stands on it and comes when he waits for it; flying fish | deflect them on a moving floor. Something large is under the water: it keeps him company, then its eyes light, then it comes through. Swim out of its line |
| Last ring | the **boss** raises the water | the same idea, used against him |

**Code:** `Works` (`src/level/works.ts`) is what a level with moving parts gives the world: `before`, `step`, `bear` (what carries him), `drawBack`, `drawFront`, `room`. `sea.ts` is the water, `rides.ts` the palms, spouts, boat, gate and bells, `trial.ts` the rings and the mist.

**Small foes**
| Foe | Its one rule |
|---|---|
| **Khekda**, fiddler crab | the claw is a shield: cut it from the front and it only slides. Deflect the claw and it opens; or go over it. Make it miss and the claw is stuck in the sand. Knocked into a wall it lies on its back |
| **Shekru**, giant squirrel | throws, then is somewhere else. A lob from its lap; standing up on its hind legs, a flat hard one. Deflect one back; or strike one that has rolled to a stop, and it goes for whoever is in front |
| **Chhatri**, jellyfish | bounce off the top of it. Linger beside or under it and it draws in and lights up (52 frames), then lightning below the brim: leave, be above, deflect it, or **cut it**: any cut hurts it, wherever it lands, puts its light out and pushes it off |
| **Udan**, flying fish | the water boils where it will come out; then one leap. They come as a shoal, one every 30 frames: have the first and you have the beat |
| **Khalashi**, boatman | throws a net on a rope (dodge it, or cut it). Caught, he is hauled in towards the hooked blade; any cut frees him |

**Pirates** (`dakait.ts`, `bandar.ts`; at the fort landing, on the beach, and three of them on Tandel's deck)
| Foe | Its one rule |
|---|---|
| **Dakait**, sea robber | two cuts, down and back up. One deflect does not stop him, two do. Stand on his toes and he kicks. On a ship he hangs in the rigging and swings down heels first: turn that and he loses the rope. One at a time |
| **Bandukchi**, gunner | the match burns, his foot goes down, it fires: the ball can be deflected home to him. Then he has to load (3 s): that is the time to be there. Near a loaded gun, he uses the butt |
| **Bandar**, ship's monkey | jumps for the purse (a fifth of the gold, 20 at most) and runs. Caught, it gives back half as much again. Not caught, it is gone |

Tandel's crew (`crew` in his `TrialDef`) has to be beaten before he fights, and stays beaten when Sen falls to him.

**The three champions** (one deathblow each)
- **Chekavar**, a whip-sword fighter in a hide corselet. Reach is his whole fight: the ribbon lashes and is *pulled back* through you a beat later, so one deflect is never enough. Low sweep marked along the ground: jump. Get inside it and he has only his shield.
- **Karkata**, a great crab with a temple guardian's face for a shell and a ship's bell on it. It faces us and goes sideways, so the claw on Sen's side does the work and turning is a small twist, never a flat flip. Smash, snip (the far claw reaches across), both claws shut in a clap, a rake along the ground (marked). A smash that isn't deflected leaves the claw in the sand: that is his opening. It blows slow bubbles that follow him: cut them. The great claw shut and drawn back is a thrust: step on it. Live under it and it stands up on its toes and sits down: get out from under it. From far off it ploughs across the ring; it digs in, and the sand shows where it goes. At half its life the shell cracks and it hurries. Broken, it lies on its back.
- **Tandel**, the captain, with his ship's anchor. Smash, swing, heave; a dragging run; a leap; from across the deck he throws it, then hauls it back along the planks (marked): jump it. The anchor held level in both fists is a ram: step on it. Come close and he never stands still: the shoulder, a stamp (jump, rare), hands that throw Sen over his back (marked) (get away), or the anchor round him three times.

**The three behind the mist** (two deathblows each)
- **Kalinga**, a cobra as tall as a tree. It has no feet to read, so **the hood shuts exactly 20 frames before it strikes**. Tail along the ground: jump. Head low and drawn back, hood already shut: step on it. It breathes on the floor, and the floor smokes. Live among its coils and they close (marked): dash out. Its breath is venom (see build-up). Second life: the water rises; it dives, and the boiling shows where it comes up.
- **Rakhandar**, the fort's watchman, in palm leaf and a wooden boar's face. A long blade, a thrust (step on it), a low cut (jump), fire breathed at arm's length (get clear). When he stamps, fire runs along the stones: jump. The face breaks for the second life; the one under it burns, and he turns with the blade three times.
- **Makara**, half crocodile, half elephant, half fish, on four legs like gateposts. Jaws, the trunk as a hammer, the tusks up from the ground, the tail sign, and a breath in that drags him to its mouth (marked). It scrapes the ground twice and charges: deflected at the tusks it goes over. Live in its shadow and it comes down on both forefeet. Its breath is cold (see build-up). Second life: it raises the sea, swims under him, and leaps.

**Nobody can be hugged or stabbed to death** (the user on the first version: Chekavar fell to stab after stab, Tandel stood still up close, Makara could be stood under):
- A second thrust inside `thrustMemory` is read and turned by any boss.
- Four cuts in a row without a deflect between them (`pressedHits`) and he has had enough: `fedUp` answers. Rakhandar is left out: he was right as he was.
- A beast crowded for a third of a second uses its `shove` blow (squat, squeeze, stomp), then not again for four seconds, so fighting close is still allowed.
- `cine/coasthug.ts` measures it: a hero who only stands there, only stabs or only cuts, never wins in 40 s: Kalinga, Karkata, Makara and Tandel kill him nearly every time (three cut-spam runs in four for Karkata), and Chekavar holds him off. Not run on Rakhandar.

**Build-up** (`src/combat/ailment.ts`, `aura…` in `tuning.ts`): from Monster Hunter's Teostra, whose fire hurts whoever stays close until it is put out, and Elden Ring's gauges. For 7 s in every 16 the air round Kalinga (venom) or Makara (cold) is alight, after a second of warning; a ring on the ground shows how far it reaches. Inside it a gauge fills over Sen's head in 2.7 s.
- **Full:** 12 health at once, then venom takes one more every 0.4 s for 5 s (it never kills), and cold makes blows hurt a fifth more for 7 s.
- **What helps:** leave the ring; every clean deflect takes a quarter off; the flask clears it; turning the last blow of a string, or breaking the beast, puts its breath out. So staying close is allowed, if it is spent deflecting.
- Spat venom and spouted water add 30 when they hit.

**On top of the water** (`afloat`): out of his depth he swims, on his front, at 150, and treads water when still. Jump leaps out; cuts and deflects work.

**Under the water** (`updateSwim`, `stSwim` in `player.ts`; `swim…` in `tuning.ts`): hold down at the surface to dive, then swim in eight directions with no weight; let go and he drifts to a stop. Jump is a strong stroke, and a stroke up through the surface throws him out of the water. He can cut, dash and deflect down there. There is no breath to count: the danger is what lives there. A drowned gatehouse with a chest, and a pool under the bank, are for whoever looks.

**Looking** (`gaze` in `world.ts`): standing still, or on a wall, hold up or down for a third of a second and the view slides up or down to show what is there. Any movement ends it.

**Bodies, not paper** (the user on the first version: the crab "feels like made up of paper"):
- **Round:** `src/render/solid.ts`. While a foe is drawn, every plain fill becomes a solid: a lit side, its own colour, a turn into cool shadow, a little light back from the ground. The light stays where it is when the figure turns. Then the whole outline gets a soft shadow on its far side. `new RimLayer(k)`: 1 for beasts, 0.6 for people, 0 for the hero, whose shading is in his picture. All enemies have it.
- **Turned, not flipped:** `src/render/body3.ts`. Every joint of the three great beasts has a depth, and `yaw` swings the whole body round by way of facing us. A ball stays a ball all the way, so only places move, never thickness; what is nearer is drawn last. At rest they stand a little askew, so there is always a far side. Fine detail is left out of the outline pass (`form.sil`), and each part has its own small canvas area, which cut the drawing time (offline canvas: Kalinga 69 to 36 ms, Makara 85 to 66, Karkata 56 to 51). They still cost two to three and a half times what Rakhandar does.
- **Heavy:** `beast.ts`. The body sinks on each step and after each blow (`press`, `sag`), leans into starts and stops (`lurch`), its feet land with dust and a thud (`footfall`), it gets going slowly (`mass`), and a shadow lies under it (`ground`).

**Rules kept:** red only for what can't be guarded, never told by colour alone; the foot (or hood) says when; no blade while a wave or a fire is running.

**Checks:** `bash cine/coast.sh` goes every step of the level with the real hero (jumps, tide, palms, spouts, bells, ferry, rings, falls and returns). `coasttricks.ts` tries everything the small foes do besides their one blow, `swimcheck.ts` the swimming and the looking. `coastsheet.ts` draws any of its people in every blow; `coastduel.ts` fights the six rings with the bot, `coasthug.ts` tries to cheat them, and `pirates.ts` tests the pirates, the crew and the build-up.

## Vrika, Wolf of the Low Tide (boss, `src/enemies/vrika.ts`, `src/level/shore.ts`, `src/render/shore.ts`)
A temple guard cursed into the wolf, who comes out of the sea on full-moon nights. His fight is on **the Moonlit Shore**: wet sand under a full moon, the moon's light lying across the water, an old shore temple on the headland, palms and rocks in silhouette. Choose it where you choose the place (F), or spawn him from the dev panel's Bosses row.

**What we took from research:**
- **Silhouette first:** a werewolf should read as a monster filled in solid black, with a mix of human and predator proportions.
- **One visual language, held every time:** each tell always means the same answer (Ben Mazur's GDC talk on Death's Gambit).
- **Every attack has a tell, an active window and a recovery,** and the length of the tell sets the difficulty (Game Maker's Toolkit on Cuphead's bosses).
- **Sekiro:** one danger sign for all unblockable attacks; the type is read from the animation.

**The look** (second version, after the first was "bad"):
- **Drawn the game's way:** shapes in rim-lit layers with fine detail lines, like the Dvarapala.
- **Build:** lean and sinewy. Tapering muscled limbs, arms that hang to his knees, thin legs up on their toes, a deep chest with ribs showing over a narrow waist.
- **Fur:** dark umber. The heavy mane flows back from his shoulders in strands tipped with silver, and lifts with his hackles. A long tail, the same.
- **Head:** a long wolf's head with tall ears that flatten when he attacks, a hinged jaw with fangs, and one glowing almond eye that leaves a streak.
- **What's left of the man:** iron cuffs on both wrists and the rag of a saffron dhoti.
- **Phase 2:** the moon turns to blood, the eye goes red, and red cracks of the curse open in his chest and arm.
- **Size:** 1.4× scale, nearly twice Sen's height when he stands.

**Reading him: the height of his body tells the answer.**

| The body says | Answer |
|---|---|
| **He sinks to the ground**: belly and chin in the sand, arms flat along it, trembling and growling, dust at his jaw (+sign) | **Jump.** Jump over it and come down on him for the **jump counter**: Sen lands on his back and cuts along it, for a fifth of his posture and a long stagger. His hurtbox drops while he's low, so you land on him. |
| **He rears up tall** with his arms thrown wide, front and back (+sign) | **Dash away** from the pounce |
| An arm cocked behind his head, both arms straight up, the head drawn back with the jaws open, or coiled with both arms up | **Deflect** |

**One rule for the fight: while his moonlight is in the air, he does not come in.** While shards are falling or waves are running through the sand, he keeps about 170 px off and circles. In the bot fights he never started a blow while one of his projectiles was out.

| Move | Tell (frames to the blow) | Answer | Damage |
|---|---|---|---|
| Rending string: near arm, far arm (and on) | arm cocked high behind the head (30; later blows of a string on a 20–21 beat) | deflect each | 14 |
| Cleave | up on his toes, both arms straight up (42). It may hang at the top for 12 or 20 frames, trembling: his one timing trick, always on the same move | deflect; at the end of a string it staggers him | 20 |
| Fang lunge, then sometimes a snap | head back, jaws wide (36); the snap follows 16 later | deflect both | 20, 12 |
| Turnabout | Sen gets behind him as he recovers: he spins with a backhand (24) | deflect | 14 |
| Pouncing dive | coiled, arms up (24), then a high leap onto Sen | deflect as he lands; it staggers him | 20 |
| **Tide rake** | sign, **sinks to the ground** (held to frame 42), then one arm sweeps low across the sand (46) | **jump** (counter) | 22 |
| **Earth split** | sign, **sinks to the ground**, rears up for an instant, then smashes the sand (48): waves split both ways | **jump** (counter, or jump the waves) | 22, waves 16 |
| Moon shards | a leap up beside Sen; he hangs against the sky and throws 3 | high guard (Up + toward + deflect) sends them back into him | 11 each |
| Pounce | sign, **rears up tall, arms thrown wide** (40) | dash away | 30, then a maul for 8 |

**Strings (phase 1):**
- rend–rend–cleave;
- rend–rend–fang;
- rend–rake (deflect, then jump);
- rend–rend–split;
- a lone cleave, fang, rake or split;
- fang–snap.

**Phase 2: the blood moon.**
- **Speed:** windups are 12% shorter and his recovery is quicker.
- **New strings:**
  - **the frenzy:** rend–rend–rend–cleave–rake, so deflect four, then jump;
  - rend–rend–rend–fang–snap;
  - a two-blow string that ends in a pounce;
  - fang–split.
- **Moonfall:** he springs to the far side, howls, and six shards fall on Sen from the upper left and right, each warned by a glint. He stays howling until the last is gone.
- **Tide wave:** the rake throws a wave of sand on along the ground. Jump it too.
- **Double dive and second pounce:** the dive comes twice; if the pounce misses he wheels round and goes again, faster (26).

**He reacts:**
- **To a flask:** drinking within 320 px is answered at once, with a fang lunge from far off or a rend up close.
- **To being outflanked:** getting behind him while he recovers draws the turnabout.
- **To his own posture:** with it above 45% after a string, he often hops back to steady himself.

**Two deathblows.** Emptying his vitality opens a deathblow and never kills him. The first puts him on all fours; he rises howling into phase 2 with full vitality and empty posture.

## Meghanada, the Thunder of Lanka (boss, `src/enemies/meghanada.ts`, `src/level/rampart.ts`, `src/render/rampart.ts`)
Ravana's son, the rakshasa prince who beat Indra and was called Indrajit, "conqueror of Indra", for it. His birth name, Meghanada, means "the roar of the clouds": his first cry was thunder. In the Ramayana he fights from the storm clouds, unseen, and his weapons include Indra's spear-like Shakti and the Vajra, the thunderbolt. His fight is on **the Storm Rampart**: the wall of golden Lanka at night in a thunderstorm, the city's towers behind, slanting rain, lightning that lights everything for a moment.

**What we took from research:**
- **The look is a warrior's** (the first version had gold balls at every joint; a second, from the Kathakali stage, read as a dancer and was dropped):
  - **Armour of the Indian courts:** a spiked steel *khud* helmet with a nasal bar, a mail curtain over the neck and a red plume; the *char-aina* ("four mirrors") plates over a red quilted war coat split above the knee; *dastana* forearm guards pointed past the elbow; layered shoulder plates, kite-shaped knee plates, greaves.
  - **The rakshasa:** dusky violet skin, a heavy brow, burning amber eyes (white in phase 2), a black beard, fangs and tusks.
  - **Rules kept in the drawing:** limbs are single tubes with nothing round at the joints; steel is dark with brass edges so the red coat, the plume and the eye read first.
- **Thunder and cloud:** he calls lightning onto his spear and hurls it along the floor, and in his second life he goes into a thundercloud and comes out somewhere else, as Indrajit fought unseen from the clouds.
- **The spear:** a long dark shaft banded in gold, a red tassel, and a broad leaf blade with lightning in it.
- Sources: Wikipedia (Indrajit, Rakshasa, Lavanasura), Mythlok (Indrajit), Wisdom Library (Indrajit), Behind the Name (Meghanada), LACMA collection.

**The stamp counter** (the Mikiri, done with the feet): Sen's Mikiri was already a stamp. Against a foe with `stampCut > 0`, it also cuts down at him from on top of the pinned spear (`T.mikiriCut`, frame 17 of the 36-frame counter). The popup reads `pinName`, here "Spear Pinned". Sen's foot comes down `pinReach` in front of him (42 for the spear, 26 by default), on the shaft just behind the blade. From the stamp until the pin lets go, Meghanada is dragged down to one knee with both hands on the shaft, and the spear is turned down until its blade lies on the stone. It's never called Mikiri in the game.

**His moves** (all keyed by the Dvarapala's rule: he may hold the drawn pose as long as he likes; from the moment his front foot lifts, the blow lands 20 frames later):

| Blow | Tell | Answer | Hits on | Damage |
|---|---|---|---|---|
| Jab | spear cocked high over his shoulder, pointing down at you | deflect | 32 | 14 |
| Swing | laid back across his shoulders | deflect | 40 | 17 |
| Overhead | raised high in both hands, up on his toes; may hang at the top | deflect (deflected: he staggers) | 48 | 24 |
| Twirl | spinning the spear in one hand in front of him | deflect, each turn | 30, then 22 | 12 |
| Swipe (marked) | he drags the spear back along the floor and sinks wide and low, back half turned, the blade lying on the stone behind his heels throwing sparks; then one wide sweep round along the floor | jump (land on him: jump counter) | 48 | 24 |
| Long thrust (marked) | drawn back level at the hip, the point at you, free hand out, body coiled | dash in: stamp counter | 50 | 28 |
| Grab (marked) | he drives the spear into the stone and lets go; empty-handed, his claw raised high behind his head, his other hand reaching | **dash away** | 46 | 8, then held up by the throat: three surges of 5 and a throw for 10 (33 in all) |
| Bolt | spear straight up, struck by lightning | jump the bolt on the floor | thrown at 52 | 18 |
| Darts (phase 2) | spear cocked over his shoulder like a javelin, lightning in the blade; jabbed out three times | deflect each ball: it turns to fire and flies back into him | thrown at 28, 44, 60, at Sen's chest | 14 each |
| Storm (phase 2) | spear held to the sky; a glow on the stone under you tightens and crackles | move or dash away from the glow | each 40 frames after it appears; four, 18 apart | 20 |

**Strings:**
- jab-jab-swing, jab-jab-thrust, swing-overhead, overhead, twirl ×3, thrust (mostly from range: the lunge crosses the floor), swipe, jab-swipe, grab.
- **Phase 2 adds:** jab-jab-swing-thrust, twirl ×3 then swipe, overhead-thrust, swipe-thrust, jab-grab, and the darts, the storm and the cloud.

**Telling the three perils apart** (the user's ask: the stamp and the jump counter must read differently): each answer has its own silhouette.
- **Thrust (stamp):** the spear is level at his hip and points at you. Long, straight, aimed.
- **Swipe (jump):** the spear points *away* behind him with its blade on the floor; he is wide, low and half turned. Everything at ankle height, sparks on the stone.
- **Grab (dash away):** the spear stands in the stone and his hands are empty, one claw high behind his head.

**After a grab** (caught or not) he walks back to his spear with his back to you: a free opening of about a second.

**Rules:**
- **His lightning has its own look** (`src/render/lightning.ts`), not a recoloured fireball: everything angular and redrawn on twos. A ball has a hard white heart, a jagged shell in four blues that never holds its shape, threads of light running out to the shell, sparks leaping off (down to the floor from the ground bolt), and forked bolts trailing behind. It bursts in forked bolts thrown out in every direction with a white flash. A deflected dart turns to Agnigola's fire. (The darts first flew 40 px up, over Sen's 30 px hurtbox, and never touched him; they now fly at 15.)
- No melee while his lightning is out (a bolt, a dart or a storm glow): he keeps about 180 px away until it's gone.
- The bolt is only thrown from range (over 170 px), so it can always be jumped.
- A flask drunk in front of him is answered: the thrust from across the floor, the jab up close.
- He turns a deflect into a jab, and sometimes follows a blocked blow with a swing.

## Boss balance ledger
Every boss and every level gets an entry here when it's built. The fight is won on **posture**, as in Sekiro:
- **Vitality is not the way to kill him.** Chipping it slows his posture recovery (`postureRegen × (0.3 + 0.7 × vitality)`), and only when it's empty does it open a deathblow.
- **Bosses need two deathblows.**
- **The main dial is his posture recovery.** Set it too high and the fight is hopeless; too low and he's a punching bag.
- **The wind is no way to beat a boss:** 4 health and 8 posture for 30 chakra, no stagger, and no boss can be pushed into a pit. It buys room, nothing else.
- **Spells, tools and flasks count too.** A fireball does 40, a fire pot 50, and the flask heals half Sen's health, three of them per rest.
- **Later bosses expect more flasks.** Their numbers go up as the player's flask count does.

**The measure:** a scripted bot plays the real game code against the boss at three skill levels:
- **master:** 95% perfect deflects, always jumps (four in five onto him, for the jump counter) and dodges;
- **good:** 70% perfect, 20% blocks, 85% of jumps (half of them onto him), 75% of dodges;
- **first try:** 40% perfect, 35% blocks, 65% of jumps (one in five onto him), 50% of dodges;
- **careful** (`coastduel.ts` only): answers like good, but strikes for a second and then keeps away for two, as people do. The other three never let go of a boss, so what he wins back shows only here.

It attacks when he's open and backs off to drink at half health. A human master is about 1.5× slower than the bot.

**Straight to a boss:** B (also on the title and pause screens, and in the dev panel) lists all twelve and puts Veer in the ring. Falling there starts the same fight again (`src/level/bosses.ts`, `src/ui/bossList.ts`; `cine/arenas.ts` enters every one).

**Dials (`Enemy`):**
- `postureMax`, `postureRegen`, `vitalityMult` (the share of vitality damage taken);
- `postureDelay` (frames before posture starts coming back);
- `guardPostureMult` (posture taken from a blow into his guard);
- `answerPostureMult` (mikiri and jump counter share);
- the stagger on a deflected finisher.

| Boss | Flasks expected | Vitality | Posture | Recovery /s | Delay | Guard ×| Hits Sen for | Bot: master | Bot: good | Bot: first try |
|---|---|---|---|---|---|---|---|---|---|---|
| **Vrika** (first boss) | 3 | 420 per phase, takes 45% | 330 | 26 (phase 2: 28.6) | 30 f | 0.55 | 11–30, most 14 | wins 10/10, ~50 s, 0 flasks | wins 10/10, ~65–80 s, ~0.6–1.5 flasks, ~60–105 damage taken | wins 4–7 of 10, ~85–95 s, ~2.8 flasks, ~220 damage taken; every loss in phase 2 |
| **Meghanada** (spear boss) | 3 | 420 per phase, takes 45% | 380 | 15 (phase 2: 16.5) | 60 f | 0.55 | 12–28, most 14; a grab 33 | wins 10/10, ~47 s, 0 flasks | wins 9–10 of 10, ~60–77 s, ~0.3–0.9 flasks, ~40–80 damage taken | wins 4–6 of 10, ~80–100 s, ~2.5 flasks, ~190–210 damage taken; nearly every loss in phase 2 |
| **Maha Gadadhar** (field 1) | 1 | 400, takes 36% | 380 | 14 | 50 f | 1 | 24-34 | wins 6/6, 20 s, 0 | 6/6, 21 s, 0 flasks, ~18 damage | 4/6, 22 s, 0 flasks, ~62 damage |
| **Pattadhar** (field 2) | 1 | 400, takes 36% | 430 | 18 | 45 f | 0.8 | 10-24 | wins 6/6, 22 s, 0 | 6/6, 24 s, 0.2 flasks, ~14 damage | 6/6, 30 s, 0.8 flasks, ~70 damage |
| **Gajraj** (field 3) | 1-2 | 500, takes 36% | 480 | 11 | 70 f | never guards | 20-28 | wins 6/6, 24 s, 0 | 6/6, 24 s, 0.5 flasks, ~37 damage | 6/6, 29 s, 1.2 flasks, ~94 damage |
| **Senapati** (field 4, two deathblows) | 2-3 | 400 per life, takes 40% | 330 | 15 (second: 16.5) | 50 f | 0.7 | 14-24 | wins 6/6, 42 s, 0 | 6/6, 45 s, 0.7 flasks, ~49 damage | 6/6, 50 s, 2.2 flasks, ~132 damage |
| **Chekavar** (coast 1) | 1 | 380, takes 38% | 330 | 6 | 105 f | 0.85 | 8-17 | wins 6/6, 20 s, 0 | 6/6, 22 s, 0 flasks, ~11 damage | 6/6, 26 s, 0.2 flasks, ~37 damage |
| **Karkata** (coast 2) | 1 | 460, takes 30% | 720 | 20 | 60 f | never guards | 14-23 | wins 6/6, 41 s, 0 | 6/6, 45 s, 0.3 flasks, ~40 damage | 6/6, 45 s, 1.3 flasks, ~111 damage |
| **Kalinga** (coast 3, mist, two deathblows) | 2 | 440 per life, takes 36% | 430 | 23 | 55 f | never guards | 14-24, and venom | wins 6/6, 51 s, 0 | 6/6, 55 s, 0.3 flasks, ~53 damage | 7/12, 61 s, 1.8 flasks, ~155 damage |
| **Tandel** (coast 4) | 1 | 400, takes 36% | 400 | 14 | 50 f | 1 | 14-34 | wins 6/6, 24 s, 0 | 6/6, 25 s, 0.2 flasks, ~30 damage | 6/6, 33 s, 1.5 flasks, ~110 damage |
| **Rakhandar** (coast 5, mist, two deathblows) | 3 | 440 per life, takes 40% | 380 | 18 | 50 f | 0.7 | 14-24 | wins 6/6, 42 s, 0 | 6/6, 50 s, 1.2 flasks, ~87 damage | 11/12, 55 s, 2.1 flasks, ~141 damage |
| **Makara** (coast 6, mist, two deathblows) | 3 | 480 per life, takes 34% | 480 | 25 | 60 f | never guards | 13-27, and cold | wins 6/6, 66 s, 0.2 | 6/6, 63 s, 0.7 flasks, ~54 damage | 9/12, 68 s, 1.3 flasks, ~113 damage |
| Kagerō (mini-boss) | 3 | 240, takes 40%, keeps resistance in stagger | 230 | 21 | 50 f | 1 | 16–26 | ~30 s flawless | ~60 s, about three health bars | not measured |
| Dvarapala (level guard, one deathblow) | 1–2 | 180, takes half | 115 | 15 | 50 f | 1 | 14–24 | not measured | not measured | not measured |

**Readings for the coast:** Chekavar was "good but a little hard" in the user's playtest, so his pull comes later (36 frames, was 28), he waits longer between strings, holds a lash back less often, guards less, hits about a fifth softer and keeps his posture less well: a first try then cost about 40 damage, was 55. The user still found his posture coming back too fast, so it now waits 105 frames (was 60) and returns at 6 a second (was 12): against the careful bot he wins back 9% of a bar in a fight, was 55%, and the fight takes 44 s, was 61. The field and coast rows were measured again with the landed jump counter; Vrika's and Meghanada's were not. The two great beasts were too soft at first (a first try took 60-85 damage), so they now wait less between strings (`calm`), recover from a deflected finisher sooner (`reel`), and get their posture back faster. The bot reads their reach perfectly and never panics in water, so expect a person to find Kalinga and Makara harder than these numbers say. If they are still too easy in play, raise the recovery first.

**Readings for Vrika:**
- He's meant as the first real boss. A good player should win in one to three tries using one or two flasks. A first try should usually reach phase 2 and die there.
- **History of the numbers:**
  1. **First build:** at 210 posture, 22 recovery and a 50-frame delay, the master bot broke him in 12 s a phase, because his recovery never got a chance to start. Settled on 320 / 26.
  2. **The rework:** windups grew from 17–19 frames to 30–46, and he waits while his projectiles are out. That made the fight a third longer, so posture came down to 280 and the rend's damage from 14 to 12.
  3. **The jump counter:** two low attacks, far more often, and each one landed on gives about a fifth of his posture (`answerPostureMult` 0.7) and a long stagger. The fight got shorter again, so posture went up to 330 and the rend's damage back to 14.
- **The master bot is limited by his pace, not his posture.** It takes about a minute whatever the posture; the waits are the fight's breathing room.
- Most damage taken still comes from the rending string, the deflect lesson. The shards and moonfall are the high-guard lesson; the rake and the leap are the jump lesson.
- **Next to watch:** if human players find the frenzy's rake too hard to read after four deflects, lengthen its windup rather than drop it.

**Readings for Meghanada:**
- **Recovery is slow on purpose** (15/s after a full second), after the user found Vrika's posture bar coming back too fast. Pressure pays here; backing off for long loses some of it.
- **The stamp counter is worth most:** about 75 posture and 23 vitality, a fifth of his posture bar. The thrust is his favourite from range, so keeping your distance gives you more of them.
- **Posture, not vitality, ends this fight.** Raising his vitality from 380 to 420 changed nothing; posture from 300 to 380 lengthened it.
- **With the grab, the darts and the storm** (and no dodging through blows), the first-try bot fell from 8 of 10 wins to 3 of 10 with the grab at 44; the grab came down to 33 and it settled at 4–6 of 10, level with Vrika. Phase 2 is now where first tries die.
- **History:** 300 posture and weaker deflectable blows gave the good bot a 47 s win; raised to 380 and 14–24 damage. The first-try bot still wins 8 of 10, so he's a little easier than Vrika. If human players find him easy, raise the jab and swing damage before the posture.

**The rule for later bosses:** posture and recovery go up with the player's flask count and spell power. Flasks expected rise from 3 toward 5–6 by the late game, the way Sekiro's late bosses assume more gourd charges. Each new boss gets a row here, measured with the same bot before it ships.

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

## People and talking (`src/npc/`, `src/story/`, `src/ui/talkBox.ts`)
Walk up to someone and press **Up** (W, the stick, or the Up button on touch). The hero walks to a polite distance and puts his sword away, the camera comes in, and the fight stands still.
- **In the window:** attack or jump shows the whole line, then goes on. Up/down chooses an answer, attack or jump gives it, dash or pause leaves. A click or a tap on an answer gives it too.
- **You can't talk while hunted.** The hero refuses, so a conversation never starts in the middle of a fight.
- **Reading comes first:** answers appear only once the line is out, and a press that finishes the line never picks an answer.
- **They notice things.** Each opening may have a `when` (he died, he is hurt, he won) or be said `once`. The first that fits is used. What was already said is kept in the browser.
- **To add someone:**
  1. a script in `src/story/` (`Script` in `talk.ts`: openings, parts, answers; `{attack}` becomes the player's button and `*words*` are red);
  2. a look (see `guruLook.ts`) and a line in `people.ts`;
  3. `npcs: [{ id, x, y }]` in the level.
- **The guru's words, name and look are placeholders.** The story is not written here.
- **New people go in the jungle first** (`src/level/jungle.ts`), and from there to their own level.

### Ashtavakra (`src/npc/ashtavakraLook.ts`, `src/story/ashtavakra.ts`)
- **Who:** the sage of the Mahabharata's Vana Parva and of the Ashtavakra Gita. The name means bent in eight places. Tellings differ on which; the drawing uses feet, knees and hands (two each), chest and neck.
- **Look:** thin, sun-brown, matted hair tied up with a string of seeds, ash on the brow, ochre cloth, the sacred thread. He leans on a stick as crooked as he is. No old picture of him survives, so the look is ours. The bends are never the joke, and the face is the calmest in the game.
- **Movement:** he breathes on the stick; while he speaks one hand leaves it for the teaching gesture (thumb to first finger); left alone, he closes his eyes. Nothing startles him (`serene`).
- **What he says:** the Ashtavakra Gita in new, plain words, with the verse noted beside each part: the witness (1.3-7), bound or free as one thinks (1.11), the rope taken for a snake (1.10), the sea and its waves (7.1-3), "I did this" as a snake bite (1.8), poison and nectar (1.2), the sky in a crooked pot (1.20), forget it all (16.1, once the main six are heard). He notices a death, a wound and a win.
- **Open:** why he is in the game. That is the story's to say.

## The testing ground (`src/level/jungle.ts`, `src/render/grove.ts`)
78 columns, flat. **Left, the hermitage:** the guru, a leaf hut, Ashtavakra by the banyan, the fire. **Right, past the gate, the training ground:** red earth, wrestlers' poles, a weapon rack, straw men.
- **The thorn pit** at the far right (`src/render/pit.ts`), four columns wide, marked with red rags: for trying anything that pushes. It costs the hero 15 health and puts him back; a running jump clears it. Foes' ground (`yard`) ends at its edge.
- **The war drum** (Up) asks who should come: soldiers, small creatures, champions, bosses, a post, or all in waves. The list is `src/level/foes.ts`; a new foe added there is on the drum and in the F2 panel. The old lab's foes are only in the panel.
- **Nobody comes unasked,** and foes never pass the gate. Outside it he cannot be hurt, and a little over a second after he walks out they go home (`World.truce`, `keepYard`). If he dies, his foe waits for him in the yard.
- `bash cine/jungle.sh` checks all of it in a few seconds: every line fits its window, every part can be reached, every foe comes and stays inside, the gate rules. `bash cine/run.sh sage` draws Ashtavakra close up.

## Lessons (`src/lesson/`, `src/story/lessons.ts`, `src/ui/lessonBox.ts`)
The guru teaches by making the player do it. Ask him for the sword or for spells, and his student (a Padati in the guru's colours, or a Dhalait) steps into the arena.
- **First a card, then the fight.** Before each move everything stands still and a card comes up in the lower half of the screen: the move being made, over and over, with its button lighting up at the moment it is pressed; what to do; what it is for. Jump, attack or a tap puts it away when it is understood, dash skips the move. A press in its first half second is ignored, since it was meant for the fight.
- **The picture is the game** (`src/lesson/demo.ts`): a small world of its own, where the hero being played does the move with borrowed buttons (`input.lend`). It cannot go out of date, and it slows for the blow that has to be deflected.
- **The course:** land 3 cuts, block 2 blows, deflect 3, break his stance and finish him, split a shield with a thrust. The deflect, the finish, the shield and the spells can each be taken alone.
- **In the fight nobody reads.** One short line under the fighters' feet with a marigold for each time it was done; signs over the hero's head (the button, tap or hold, a bar that fills for the thrust, an arrow when he is too far); and two words when it goes wrong: too early, too late. The teacher speaks only once a move is done.
- **Help with the deflect:** a ring closes on the button, and the first blow slows down just before it lands. After one success the blows come at full speed. Two misses in a row and the slowing is back.
- **Why so:** after the Nioh 3 demo, Team Ninja's feedback report planned the same: tutorials moved out of the fighting, less time on screen for those in it, larger text, and messages put away with a button. https://teamninja-studio.com/nioh3/uk/feedback.html
- **Nobody can lose.** Health never falls below 45 and fills again, the student gets up from his deathblow, and a slow player is waited for. The enemy waves stop, and go on afterwards.
- **Talk to the guru in the middle** (Up) to go on, see the card again, skip the part, or stop.
- **The student does not come to the cot.** If the hero is driven back there, he stops swinging, and the line and an arrow say to step up to him.
- **To add a lesson:** a `Step` in `lessons.ts` (its card, what counts, how often, which partner) and a `Scene` in `demo.ts` for its picture. Things that can count are the `Note`s in `lesson.ts`; tell the lesson about a new one with `w.lesson?.note(...)` where it happens.
- `bash cine/lessons.sh` plays every lesson with the buttons, well and badly, in about 15 seconds.

A press made during a swing now always asks for the next cut. Before, a mashed button could turn the third cut into a thrust, because "held" was only looked at on one frame.

## Filming (`cine/`)
The real game runs without a browser, plays scripted shots, and is drawn frame by frame into a video. It has its own `package.json` (`cd cine && npm install`; ffmpeg must be on the PATH). The game itself needs none of it.
- `npm run trailer` makes everything: about 6 minutes. `node cine/make.mjs film b1 c2` films only those shots again; `node cine/make.mjs join` redoes the sound and the joining. The result is `cine/out/ink-and-ember-trailer.mp4` and a smaller 720p copy.
- `cine/shots.ts` is the shot list: place, foe, seed, first step, what is pressed, speed, camera and words. Music is 100 beats a minute and cuts fall on the beat (0.6 s).
- `bash cine/sheets.sh b1 c2` pictures shots as contact sheets in a few seconds. Always look at these before filming.
- **Real fights, not staged ones.** The director plays the shot, sees which blows land, and plays it again with the right answer just before each. The same seed always gives the same fight; `scan.ts` lists what happens seed by seed, to choose the best take.
- `cine/score.ts` is the music, made in code, so there is nothing to license. It asks where shots begin, so it follows the cut. `cine/sound.ts` plays the game's own sounds where they happened.
- `cine/talkcheck.ts` tests a whole conversation; `cine/strip.ts` pictures an animation frame by frame.

## Known limits
- **Controllers** (`src/core/gamepad.ts`, `src/ui/padSetup.ts`): the Gamepad API. The pad in use is the one last pressed. Pads without the browser's standard mapping start from the common DirectInput order, and any pad can be given its own buttons, saved by its id. They are read on every drawn frame as well as every step, so a quick tap in slow motion is not lost. Not yet tested here with a real controller; F1 shows raw buttons and axes.
- Rumble needs a browser that supports `vibrationActuator` (Chromium).
