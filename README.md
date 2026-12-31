# Arctic Curling

[![make.fun bounty](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
![rank](https://make.fun/badge/best-curling-game-20261228-2125/Ange0001/makefun-curling-game/rank.svg)
![reward](https://make.fun/badge/best-curling-game-20261228-2125/Ange0001/makefun-curling-game/reward.svg)

Entry for the [make.fun curling game bounty](https://make.fun/bounty/best-curling-game-20261228-2125).

Double-click **index.html** in a current desktop browser. Keep **style.css** and **game.js** beside it. The game runs directly from `file://` with no server, installation or internet connection.

## First throw

1. Choose **Easy**, **Normal** or **Hard** and select **Start Match**. You play red. The CPU plays yellow.
2. Pick a curl direction. Click the center of the house or drag on the ice to set your target. This also sets the power for a draw.
3. Check the dotted path. It shows where the stone would travel without sweeping, up to the first contact, boundary or stop. For a hit, raise the power and check the path again.
4. Press and release **Throw** or **Space**. You can also drag the red stone from the hack toward a target and release on the ice to deliver it in one gesture.
5. While your stone slides, hold the left mouse button or **Space** to sweep. Sweeping reduces friction and curl. Try short bursts, since continuous sweeping can send a draw past the back line.

## Controls

| Action | Mouse | Keyboard |
| --- | --- | --- |
| Aim | Click or drag on the ice | Left / Right |
| Set power | Click or drag the power meter | Up / Down |
| Fine adjustment | Drag slowly | Shift + arrow key |
| Curl left or right | Out-turn / In-turn | Q / E |
| Deliver | Release Throw or drag from the stone | Release Space |
| Sweep | Hold the left button while sliding | Hold Space after delivery |
| Toggle sound | Speaker button | M |
| Pause or resume | Pause / Resume | Esc |
| Learn the rules | Question mark | Tab to How to play and press Enter |

Use **Fast forward** during a CPU shot to speed it up. **Restart match** and **Main menu** are in the pause menu. The game pauses when the window loses focus. You can use Tab and Enter to select buttons. When the power meter has keyboard focus, Left and Right also adjust power.

## Match rules

- Play four ends. Each side throws eight stones per end, alternating one stone at a time. The side with the highest total wins. A tie adds another full end until there is a winner.
- The center of the rings is the **button**. A stone must touch or lie inside the outer ring to count. Only the team closest to the button scores. It gets one point for each stone closer than the opponent's best. If only one team is in the house, all its stones there count.
- The **hammer** marks the last throw of the end. Yellow has it first. After a score, the other team gets the hammer. An empty house or a tie for closest gives a blank end, so the hammer stays put.
- A delivery must fully cross the far hog line unless it hits a stone in play. A stone touching a side line, going fully beyond the back line or rolling fully back over the hog line is removed.
- During the first five deliveries of an end, opposing guards between the hog line and tee line outside the house are protected. If a shot removes one, the delivered stone is discarded and the prior positions are restored.

## Tactics

**Draw** to stop in the house. A straight-in approach near 60% power reaches the button area. **Guard** by placing a stone in front of the house near 40% to block a direct hit. **Take out** an opposing stone with a harder shot near 90%. The first contact marker turns amber. Try the opposite curl to find a path around a guard.

White outlines highlight counting stones. The scorecard records completed ends, and the small stones show how many deliveries each side has left.

## Technical notes

- Canvas 2D draws the scenery, custom title lettering, granite, ice texture, particles and controls. Static art is generated into memory and reused. Native buttons provide keyboard focus and accessible names. Text uses the browser's local system typeface.
- Animation uses `requestAnimationFrame` and a fixed 120 Hz simulation. The overhead view compresses the approach to keep the hack and house visible. The camera tracks the moving stone and returns to the overview after play settles.
- Spin bends the velocity vector more as speed drops. Normal and tangential collision impulses transfer momentum and spin. The trajectory preview and CPU use the same motion model as the match.
- The CPU simulates candidate draws, guards and hits, then compares scoring position, cover and the value of the final throw. Difficulty changes the options considered, decision noise and delivery accuracy.
- Web Audio generates sliding and sweeping from filtered noise and impacts from short oscillator bursts. Sound starts after user input. No media, web fonts, libraries or network requests are required.
