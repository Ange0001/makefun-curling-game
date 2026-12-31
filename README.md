# House Party Curling

[![make.fun bounty](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
![rank](https://make.fun/badge/best-curling-game-20261228-2125/Ange0001/makefun-curling-game/rank.svg)
![reward](https://make.fun/badge/best-curling-game-20261228-2125/Ange0001/makefun-curling-game/reward.svg)

Entry for the [make.fun curling game bounty](https://make.fun/bounty/best-curling-game-20261228-2125).

A complete curling game that runs **fully offline in a desktop browser** —
no build step, no libraries, no CDNs, no image or audio files. The ice,
stones and sound effects are all generated procedurally at runtime.

You throw the **red** stones against an AI opponent throwing **yellow**.
Draw to the button, hide behind guards, blast takeouts, and sweep like
you mean it.

## How to run

Open `index.html` in any modern desktop browser (double-clicking the file
works — it runs from `file://`). That's it.

Optionally, serve the folder with any static file server, e.g.
`python3 -m http.server`, and visit the page it prints.

## How to play

Each match is 2, 4 or 6 ends (your choice on the title screen). In every
end both sides throw **8 stones**, alternating. The side with the stone
closest to the button scores 1 point for every stone closer than the
opponent's best — only one side scores per end. The side that didn't score
throws last next end (the *hammer*); a blank end keeps the hammer where it
is. Tied after the final end? You play extra ends until someone scores.

### Controls

| Action | Input |
| --- | --- |
| Aim | Move the mouse (or hold `←`/`→`/`↑`/`↓` for fine aim) |
| Set curl | `Q` / `E`, the Curl buttons, or the fine-curl slider |
| Throw | Hold mouse button or `Space` to charge power, release to throw |
| Sweep | While your stone slides, scrub the mouse side to side or hold `Space` / mouse button |
| Help | `H` |
| Pause | `P` or `Esc` |
| Mute | `M` |
| Fast-forward (1×/2×/3×) | `F` |
| New game | `N` |

The dotted line previews your stone's path at draw weight (it updates live
while you charge, and marks the first stone you'd hit). The power meter is
marked with useful weights: **Hog ≈ 25** (just crosses the hog line),
**Draw ≈ 41** (stops on the button), **Takeout ≈ 78**.

**Curl** bends the stone sideways, more strongly as it slows down — aim
off to compensate, or use it to curl around a guard. **Sweeping** reduces
friction and straightens the curl, so a swept stone travels farther and
holds its line: perfect for rescuing a light draw or holding a takeout
straight.

### Simplified house rules

- A stone that stops short of the far hog line, touches a side line, or
  slides past the back line is removed from play.
- **Free guard zone:** for the first five stones of an end, you may not
  remove an opponent guard sitting between the hog line and the house.
  If you do, the guard is replaced and your stone comes off instead.

## The AI opponent

The AI doesn't throw randomly. For every shot it generates candidate
draws, guards, freezes and takeouts, **simulates each one with the real
game physics**, scores the resulting position (counting stones, guards
protecting shot stone, stones in play), refines the best candidate, and
then adds execution error based on difficulty:

- **Easy** — friendly; regularly misses its line and weight.
- **Normal** — a solid club curler.
- **Hard** — near-pro execution. Bring your best draw weight.

It builds ends with draws and guards early, protects a count with guards
while the free guard zone lasts, and goes for takeouts when you're
counting. It even sweeps its own stones when they look light.

## Features

- Canvas-rendered sheet with painted house rings, hog/back/side lines,
  procedural pebble texture and skate scratches, rink boards and crowd.
- Granite stones with speckles, coloured handles that rotate with spin,
  soft shadows, slide trails and sweeping broom strokes.
- Physics: ice friction, speed-dependent curl, near-elastic stone
  collisions with spin transfer, hog/side/back-line removals and the
  free guard zone.
- Full match structure: alternating stones, hammer rule, blank ends,
  extra ends on a tie, scoreboard, stones-remaining pips, live
  "who's counting" readout and rink-side commentary.
- Procedural WebAudio sound: stone rumble that tracks speed, granite
  clacks scaled by impact, sweeping swishes and UI chimes. Mutable.
- Title, help, pause, end-summary and match-result screens; keyboard
  shortcuts; responsive layout; basic touch support.

## Tech notes

Three files, no dependencies:

- `index.html` — page structure, overlays and sidebar.
- `style.css` — arena styling (system fonts only).
- `game.js` — everything else, in clearly marked sections: geometry and
  tuning, a **pure physics core**, scoring, AI shot search, procedural
  audio, canvas rendering, and game flow/input.

The physics core (`simulateShot`, `scoreEnd`, `aiChooseShot`, …) is
deliberately DOM-free and is exported when loaded under Node
(`module.exports`), so the rules and AI can be unit-tested headlessly —
for example, AI-vs-AI ends can be simulated to check scoring and shot
selection without a browser. The same `simulateShot` powers the player's
trajectory preview and the AI's candidate search, so what you see is
exactly what the physics will do.

## Known limitations

- One compressed sheet view (delivery from the left hack to the far
  house) rather than a full-length sheet with both houses in play.
- Rules are simplified as described above: no tick-shot rule, no
  burned-stone handling, and sweeping is modelled as a single intensity
  value rather than broom position.
- Designed for desktop mouse play; touch works but aiming is less precise.
