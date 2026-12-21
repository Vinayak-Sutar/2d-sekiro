# Ink & Ember: a 2D sword-fighting prototype

Two young warriors of an imagined ancient India, a lost temple in the jungle, and the men who guard it. Built in TypeScript and Canvas 2D, with every character and background drawn in code. It's about posture duels and deflects, and nothing flashes to tell you when: you read the enemy's body.

**Play:** https://vinayak-sutar.github.io/2d-sekiro/
**Character Lab / Dojo:** https://vinayak-sutar.github.io/2d-sekiro/lab.html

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
| Dash | Shift | B |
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
| Change the place: Jungle or Temple Court (title and pause screen) | F | Y |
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
| Earth Ripple | 40 | The sword is driven into the ground and stone waves run out both ways. |
| Rising Fang | 20 | A spinning cut that carries you upward. |

## Flask, tools and resting
Healing and tools are limited. Resting at a fire gives everything back: health, chakra, flask and tools. The foes come back too, and you can't sit down while anyone is after you. A new wave waits for you to leave the fire.

| Carried | Uses | What it does |
|---|---|---|
| Amrit Flask | 3 | Heals half your health. Being hit while you drink spoils it, but the drink isn't lost. |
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
