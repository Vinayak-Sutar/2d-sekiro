# Ink & Ember: a 2D Sekiro-style combat prototype

A hand-drawn ink Metroidvania prototype built in TypeScript and Canvas 2D. It's about posture duels, deflects, perilous attacks and silent kills.

**Play:** https://vinayak-sutar.github.io/2d-sekiro/
**Character Lab / Dojo:** https://vinayak-sutar.github.io/2d-sekiro/lab.html

## Controls
| Action | Keyboard / mouse | Controller |
|---|---|---|
| Move | A / D | Left stick |
| Jump | Space | A |
| Attack | Left click / J | X |
| Deflect (tap) · Guard (hold) | Right click / L | RB |
| Dash | Shift | B |
| Counter a **red THRUST** (Mikiri) | Shift, into it | B, into it |
| Counter an **amber SWEEP** | Space over it, Space again to kick | A, then A again |
| Sneak | Hold S | Hold down |
| Silent kill (behind or above a foe who hasn't seen you) | Left click / J | X |
| Grappling hook (at a gold ring) | F | LT |
| Skills | Q / E / R · hold Z to heal | Y (+ direction) · LB |
| Pause · Mute | Esc · M | Start |

## Playing on a phone

Open the link on your phone and hold it **sideways**. Touch controls appear by themselves.

- **Left thumb:** touch anywhere on the left half to get a floating stick. Push up or down to aim.
- **Right thumb:** 斬 Strike · 弾 Deflect (hold to guard) · 跳 Jump · 疾 Dash. The skills 焔 Bolt, 震 Ripple and 牙 Fang sit above them; 息 Heal is on the left. 鉤 Hook appears left of Jump when a hook ring is in reach.
- **Rolling between buttons:** you can slide your thumb from Strike to Deflect without lifting it.
- **Cues on the buttons:**
  - Dash lights up red when a thrust is coming.
  - Jump lights up amber when a sweep is coming, then shows "KICK!" in the air.
  - Strike glows gold for a counter and red for a Deathblow or a silent kill.
  - The ring around Deflect is your posture.
- **Pause (❚❚, top-right):** set the button size and opacity, or go full screen.
- **iPhone:** Safari can't go full screen in a tab. Use Share → *Add to Home Screen* and open it from there for a full-screen app.

## Run locally
```
npm install
npm run dev
```

See `DESIGN.md` for the combat rules and tuning.

## Credits
Blade clash and swing samples: "20 Sword Sound Effects (Attacks and Clashes)" by StarNinjas on [OpenGameArt](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes), CC0. All other sounds are synthesized in code.
