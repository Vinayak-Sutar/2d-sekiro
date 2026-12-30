# Ink & Ember: a 2D sword-fighting prototype

Two young warriors of an imagined ancient India, a lost temple in the jungle, and the men who guard it. Built in TypeScript and Canvas 2D, with every character and background drawn in code. It's about posture duels and deflects, and nothing flashes to tell you when: you read the enemy's body.

**Play:** https://vinayak-sutar.github.io/2d-sekiro/
**Character Lab / Dojo:** https://vinayak-sutar.github.io/2d-sekiro/lab.html

## The Jungle: people and a training ground

The game starts here. On the left live those who have something to say: the sword guru, who teaches, and **Ashtavakra**, the sage bent in eight places, who answers questions. Walk up and press **Up**. On the right, past the stone gate, is the training ground: beat the **war drum** (Up) and choose who comes to fight, from a single soldier to a war elephant. Walk back out through the gate and they go home.

![Ashtavakra, and the gate to the training ground](docs-jungle.png)

At the far end of the yard is a pit of thorns, for the wind spell.

![The wind spell and the thorn pit](docs-wind-spell.png)

## Controls
| Action | Keyboard / mouse | Controller |
|---|---|---|
| Choose Veer or Ira (title or pause screen) | A / D | Left stick |
| Turban, thief's mask or hood (title or pause screen) | W / S, or click the label | Left stick up / down |
| Move | A / D | Left stick |
| Jump · second jump in the air (steer it) | Space, Space | A, A |
| Attack | Left click / J | RB |
| Thrust (through a guard; splits a shield in one) | Hold attack | Hold RB |
| Deflect (tap) · Guard (hold) | Right click / L | LB |
| High deflect · high guard (shots falling from the upper left or right) | W (+ A or D) with deflect | Stick up (and left or right) + LB |
| Dash | Shift | B |
| Look up · look down (standing still) | Hold W · hold S | Hold the stick up · down |
| Swim: dive · strong stroke | Hold S at the surface · Space | Hold the stick down · A |
| Ground sweep (under a guard; knocks light foes down) | S + attack | Stick down + RB |
| Stealth: enter and creep about slowly | S | Stick down |
| Leave stealth | W, jump or dash | Stick up, A or B |
| Silent kill (behind or above a foe who hasn't seen you) | Left click / J | RB |
| Sheathe / draw the sword | T | Click right stick (R3) |
| Your four spells | 1 · 2 · 3 · 4 | Hold RT and press X · Y · B · A |
| Tools: throwing knives · sleep dart · smoke bomb · fire pot | 5 · 6 · 7 · 8 (G also throws knives) | Hold LT and press X · Y · B · A |
| Aim the fire pot (let go to throw) | Hold 8, then the mouse or W / S | Keep LT held and use the right stick |
| Spell book: choose which spells go in the four slots | Tab | Select |
| Sword skills: Earth Ripple · Rising Fang | E · R | Put them in a spell slot |
| Change the place: Jungle, Temple Court, the Canopy Climb, Castle Keep, Battlefield or Samudra Kot levels and the boss grounds (title and pause screen) | F | Y |
| Drink from the flask | Z | D-pad down |
| Rest at a fire | W beside it | Stick up beside it |
| Pause · Mute | Esc · M | Start |
| Dev panel: spawn any enemy, unlimited chakra, health or tools | F2 | pause, then click **Dev** |

## Spells
Any of these can go in any of the four slots. Open the spell book, move to a spell, and press the button of the slot you want it in (or click the spell, then the slot). Your choice is remembered.

| Spell | Chakra | What it does |
|---|---|---|
| Fire Dart | 15 | A quick handful of fire. Works in the air. |
| Agneyastra | 40 | Four hand signs, a deep breath, then a great ball of fire. It burns shields. |
| Root Snare | 30 | Roots run along the ground and hold whoever they reach. |
| Levitate | 40 | Draws foes together and hangs them in the air, then drops them. |
| Frost Palm | 30 | A cold breath that does little harm and freezes whoever it touches. |
| Vayavya | 30 | A great wind. The lighter the foe, the further he flies: into a wall, into his friends, or into a pit of thorns. |
| Earth Ripple | 40 | The sword is driven into the ground and stone waves run out both ways. |
| Rising Fang | 20 | A spinning cut that carries you upward. |

## Canopy Climb: the first level
Choose **Canopy Climb** where you choose the place (F on the title or pause screen). The flat jungle floor stays the testing ground.

A tall jungle clearing climbed from the forest floor to a shrine in the treetops. You climb along branches you can jump up through and stand on (**↓ + Jump** drops back through), over blocks of an older temple, up a wall-kick shaft and to a hook ring. Foes stand on the ledges, some with their backs to you. Three fires to rest at, and the Dvarapala guards the top.

| What you gather | Where from | What happens to it |
|---|---|---|
| **Pran** (life breath) | Every foe who falls. It flies into you as wisps. | Dying drops all of it where you last stood. Get back there to take it back; die again first and it's gone. |
| **Gold** | Pots, the chest at the top, sometimes a foe. Coins spill and bounce; walk near and they come to you. | Kept. |
| **Relics** (five) | Hidden: past the thorns, under the bridge, on a branch only the hook reaches, at the top of the shaft, above the shrine. | Shown as diamonds under your bars. |

## Castle Keep: the second level
Choose **Castle Keep** in the same place. Climb an old hill fort at night through five storeys: gate hall, armoury, a hall of hanging lamps over a pit of spears, upper gallery and throne room. Four fires, five relics, twelve guards, the Dvarapala before the throne, and sixteen smaller foes of five kinds:

- **Chamgadar**, a fruit bat asleep under the beams. Creep past and it stays asleep.
- **Matka Chor**, a thief in a clay pot. Watch for the pot with eyes, then run him down for his gold.
- **Bichhu**, a scorpion whose shell turns a blade. Cut low (down + attack) to turn it over.
- **Kathputli**, a puppet on strings. Cut the strings, or knock it into its friends.
- **Golandaz**, a bombardier. Hit his fire pots back at him.

Pran and gold are kept when you change place. There's nothing to spend them on yet; shops, upgrades and quests come with the real levels.

## The Battlefield: a prototype
Choose **The Battlefield** in the same place. One long, flat stretch of ground at sunset, with a battle going on all the way along it. Two of your own men (sea green and white) and a flag bearer go with you against an army in dark red. Every stretch ends the same way: an enemy champion cuts down the men ahead of you, fire closes the field on both sides, and it is one against one.

1. **The Open Field.** The two lines meet. Then **Maha Gadadhar**, with the mace: jump when he lands from his leap.
2. **The Arrow Ground.** Watch the sky and the shadow on the ground: get under a roof, run clear, or raise your guard. Then **Pattadhar**, with a sword on each arm: learn the beat and deflect along with it.
3. **The Palisade.** Your men push a ram to the gate. Keep the enemy off it. What comes out through the gate is **Gajraj**, a war elephant: turn its charge aside, or jump it.
4. **The Enemy Camp.** Clear it, then face **Senapati**, the commander. He has two lives, and archers.

Each stretch you win stays won if you fall. A champion's entrance plays once (hold Dash to skip it); after that you go straight to the fight.

![The champions](docs-battlefield-champions.png)

![The Battlefield](docs-battlefield.png)

## Samudra Kot: a level by the sea
Choose **Samudra Kot** in the same place. A shore under the Western Ghats, the caves beneath it, a ship in the strait, and a fort standing in the sea. The gate beside you opens only from the other side, so go **left** first.

- **The sea carries you.** The tide lifts you out of the pools; strike a **bell** and the water comes when you call it.
- **You can swim.** Out of your depth you swim on the surface. Hold down to dive, move in any direction, press jump for a strong stroke. Stroke up through the surface to leap out. Some things are only found down there; something large lives in the strait.
- **Palms** bend when you stand on them: jump from the crown and they throw you.
- **Blowholes** bubble, then blow. Ride them. Bounce off **jellyfish** with down + attack.
- **The ferry** goes when you stand on it, and comes back when you wait at the jetty.
- **Pirates** hold the strait: robbers who swing in on ropes, a gunner (send his ball back, or rush him while he loads), and a monkey that wants your purse. Beat Tandel's crew and he'll fight you.
- **Don't live under the great beasts.** When a ring lights up round the cobra or Makara, staying inside fills a gauge over your head: venom, or cold. Step out, keep deflecting, or drink.
- **Three champions:** Chekavar with a whip sword, Karkata the great crab, and Tandel with his ship's anchor.
- **Three bosses behind the mist** (press up to go in): Kalinga the cobra, Rakhandar the watchman, and Makara. Two deathblows each, and a fire to rest at before each one.

![Samudra Kot](docs-coast.png)

## Straight to a boss
Press **B** at any time (or choose **Boss arenas** on the title or pause screen; LB / L1 there on a controller) for a list of all twelve bosses. Choose one and you're in his ring. If you fall, you start again in front of him.

## The three red signs
Red means a guard won't stop it. **The red is his blow, the gold dot is you: go where the dot goes.**
- **A spear, the dot on its shaft:** dash **into** it and step on it.
- **A half moon, the dot above it:** jump, and land on him.
- **A noose, the dot outside it:** dash away.

Each has its own sound, and the pause screen shows all three. In the dev panel (F2), **Coloured signs** also gives each its own colour, and **Danger hints** adds words and the key to press.

## Vrika, the first boss
Choose **Moonlit Shore** where you choose the place (F). A werewolf howls at the moon at the water's edge; walk up to him.

Read his body, and the red sign when a blow can't be guarded (see [The three red signs](#the-three-red-signs)):
- **He sinks low to the ground, growling:** a heavy low attack. **Jump.** Jump over it and come down on his back: the **jump counter**, which staggers him and takes a big piece of his posture.
- **He rears up tall with his arms thrown wide:** dash away from the pounce.
- **Arm cocked back high, arms straight up, or jaws open with the head pulled back:** deflect (L / RB). Deflecting the end of a string staggers him.
- **Moon shards from above:** hold **Up** and toward him and deflect. The high guard sends them back into him. While his moonlight is in the air he stays back, so deal with the shards.
- **Two deathblows.** After the first, the moon turns red and he comes back faster, with a frenzy, falling moonlight, a wave through the sand, a double dive and a second pounce.

The jump counter works on every foe's half-moon attack, but only if you **land on him**: hold towards him as you jump. Veer drops onto him, and the landing is the blow. He leaps off backwards, or over the foe if you hold forward.

## Meghanada, the spear boss
Choose **Storm Rampart** where you choose the place (F), or spawn him from the dev panel's Bosses row. A rakshasa prince stands on the wall of a golden city in a thunderstorm, his spear planted beside him; walk up to him.

Read his body and the spear. A red sign appears when a blow can't be guarded:
- **The spear drawn back level at his hip, his free hand stretched out at you, the body coiled low:** the long thrust. **Dash into it.** Sen stamps the spear into the stone and, standing on it, cuts down at him: a big piece of his posture and his health.
- **He drags the spear back along the floor and sinks wide and low, half turned, the blade lying on the stone behind his heels throwing sparks:** the swipe. **Jump.** Land on him for the jump counter.
- **He drives the spear into the stone and lets go, his claw raised high behind his head:** the grab. **Dash away from him** (a dash into it gets you caught). Caught, he lifts you by the throat and the storm goes through you. Either way he walks back to his spear afterwards, his back to you: hit him.
- **The spear raised straight up and lightning strikes it:** he hurls the lightning along the floor. **Jump it.** While it's on the floor he stays back.
- **Anything else** (spear cocked high over his shoulder, laid back across his shoulders, raised overhead in both hands, or spinning in front of him): **deflect**. Deflecting the end of a string, or his overhead smash, staggers him.
- **Two deathblows.** After the first, lightning strikes him, he rises with his eyes burning white, and he comes back faster. He throws two or three bolts in a row and uses longer strings. New in phase 2:
  - **Spear cocked over his shoulder like a javelin:** three darts of lightning at chest height. **Deflect each one** and it flies back into him.
  - **Spear held to the sky, and a glow appears on the stone under you:** lightning falls there four times. **Move or dash away.**
  - He goes into a thundercloud and comes out behind you, already coiled for the thrust.

## Dodging
The dash slips a blow only when it carries you **away** from the blow. Dash into a swing, a sweep, a grab or a bolt and it lands. Blows are for deflecting; the dash is for leaving. The one exception: dashing into a thrust marked with the spear is the stamp counter.

## Flask, tools and resting
Healing and tools are limited. Resting at a fire gives everything back: health, chakra, flask and tools. The foes come back too, and you can't sit down while anyone is after you. A new wave waits for you to leave the fire.

| Carried | Uses | What it does |
|---|---|---|
| Amrit Flask | 3 | Heals half your health and clears venom and cold. Being hit while you drink spoils it, but the drink isn't lost. |
| Throwing Knives | 5 | Three at once. In the air he somersaults and throws them down at the foe. |
| Sleep Dart | 3 | Kneel, raise the bamboo pipe, blow. The foe sleeps until you hit him or he wakes by himself. A small foe asleep can be silently killed from any side. |
| Smoke Bomb | 2 | Foes lose sight of you and stumble about coughing. Run, or get behind one for a silent kill. |
| Fire Pot | 3 | You aim the throw and the dots show where it will go. It bounces, and bursts on a foe or after about a second. |

## Playing with a controller
1. Connect it by USB or Bluetooth, open the game, and press any button. The browser only shows the game a controller once you have pressed something on it.
2. Xbox, PlayStation and Nintendo controllers work straight away, and the prompts show your controller's own button names. The table above uses Xbox names.
3. If the buttons are wrong, or you want others, press **T** (or click the right stick) on the title or pause screen. It asks for one button at a time and remembers them for that controller.
4. Press a key or click once for sound: browsers don't let a controller button switch it on.

If the controller disconnects during a fight, the game pauses. **B** (Circle) or **Start** resumes from the pause screen.

## Playing on a phone

Open the link on your phone and hold it **sideways**. Touch controls appear by themselves.

- **Left thumb:** touch anywhere on the left half to get a floating stick. Push up or down to aim.
- **Title screen:** tap a warrior to choose, tap the same one again to begin. Tap the labels in the middle to change headwear or the place.
- **Right thumb:** वार Strike · रोध Deflect (hold to guard) · कूद Jump (again in the air) · वेग Dash. Your four spells sit above them, and the four tools above those. Drag from the fire pot's button to aim it and let go to throw. On the left, over the stick: the flask and म्यान Sheathe / Draw. Push the stick up beside a fire to rest.
- **Rolling between buttons:** you can slide your thumb from Strike to Deflect without lifting it.
- **On the buttons:** Strike glows red for a Deathblow or a silent kill, and the ring around Deflect is your posture.
- **Pause (❚❚, top-right):** choose your spells, change hero, headwear or place, set the button size and opacity, or go full screen.
- **iPhone:** Safari can't go full screen in a tab. Use Share → *Add to Home Screen* and open it from there for a full-screen app.

## Run locally
```
npm install
npm run dev
```

See `DESIGN.md` for the combat rules and tuning.

## Credits
Blade clash and swing samples: "20 Sword Sound Effects (Attacks and Clashes)" by StarNinjas on [OpenGameArt](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes), CC0. All other sounds are synthesized in code.
