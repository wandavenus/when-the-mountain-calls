# When the Mountain Calls — an ASCII roguelike

[![make.fun](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/wandavenus/when-the-mountain-calls/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/wandavenus/when-the-mountain-calls/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

Entry for the make.fun bounty
[When the Mountain Calls: The ASCII Roguelike](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?ref=wndavenznchole).

A seeded mountain pass of **nine connected regions** — Trailhead Pines to
The Summit — one `@` adventurer, keyboard turns, and exactly one quest
per seed: **recover a relic, break a curse, or drive out a beast**. The
hermit in Wolfwood always tells a true clue, written from where the quest
actually landed. Gear gates the danger: crampons for ice, a lantern for
the cave, a warm cloak for the high cold, a rope for crevasses, a silver
bell for wraiths. Settle the quest and a storm changes the pass behind
you — drifts seal gates, the tarn cracks, wolves grow bold — for the
walk back down. Death ends the run; the outcome is reported either way.

**Ordinary encounters are the tactical core.** Every dangerous enemy
telegraphs its next move (`!` on the map, spelled out in the INTENTS
panel): a wolf will lunge, a goat will charge, a panther will pounce.
Step aside and let it overshoot into rock, brace `[2]` and take it
standing, shove `[1]` it onto ice, scree or campfire, or throw a stone
`[3]` to break its line. Terrain is a weapon for both sides.

## Play

Serve `game/` with any static server and open it in a desktop browser —
no network requests, no build step:

```
python3 -m http.server -d game 8080
# open http://localhost:8080  (add ?seed=everest for a fixed pass)
```

Move with arrows / WASD / hjkl, wait with `.`, interact with `E`,
new run with `R`, help with `?`.

## Layout

- `game/index.html` — page, panel, credits
- `game/src/rng.js` — seeded RNG; one stream builds the whole pass
- `game/src/world.js` — nine regions, quest, clue, gear, the storm
- `game/src/actors.js` — enemies, telegraphed intents, terrain movement
- `game/src/render.js` — ASCII canvas + side panel + minimap
- `game/src/input.js` — keyboard turns
- `game/src/main.js` — turn loop, player verbs, win/lose, shot scenes
- `main.ts` — hands the entry in (copies `game/` + `screenshots/`,
  writes `dossier.json` via the vendored make.fun library)
- `screenshots/` — real renders of the game (`shots.json` lists the URLs)

ASCII art & code: original work, no external assets.
