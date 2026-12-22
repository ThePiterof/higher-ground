# Rooftop parkour implementation plan

**Goal:** a playable first-person rooftop run in the browser.
**Architecture:** simulation (`physics`, `player`, `level`) is pure JS with no Three.js, stepped at 120 Hz, so Node can test it and a bot can prove the route is finishable. Rendering reads simulation state and never writes it.
**Tech:** plain ES modules, Three.js 0.186.1 vendored, WebAudio, node:test, Playwright.

## Constraints
- No build step. Only the web font loads from outside, with a system fallback. Pointer lock and audio start only from a click. localStorage wrapped in try/catch.
- Units: metres, seconds. Level data in (e = east, n = north, y = up); world x = e, z = -n.

## Files
| File | Job |
|---|---|
| js/physics.js | box colliders, sphere push-out, raycast |
| js/player.js | the runner: states, moves, events |
| js/level.js | the route as data: solids, checkpoints, hints, bot path |
| js/game.js | timer, checkpoints, respawn, best time (pure) |
| js/textures.js, js/world.js, js/city.js, js/sky.js | look of the world |
| js/body.js | arms, legs, shadow body |
| js/view.js | camera feel |
| js/post.js, js/audio.js, js/main.js, index.html | effects, sound, wiring, UI |
| test/*.test.js, test/shots.mjs | tests, screenshots |

## Tasks
1. **Physics + runner.** Tests: speed reaches >8 m/s and not instantly; flat jump clears 5 m and not 9 m; vault keeps >80% speed; 2.6 m ledge is climbed; 6 m wall is not; wall-run crosses 9 m where a plain jump falls; wall-jump leaves the wall; slide passes a 1.0 m gap; standing up under it is refused; 4 m drop stumbles, with roll keeps speed; 12 m drop kills.
2. **Route + game rules.** Tests: bot finishes the safe path; bot finishes each shortcut and is faster; every checkpoint is standable; time within 100-200 s; best time is saved and a corrupt save is ignored.
3. **World look.** Check: screenshots at each checkpoint.
4. **Body, camera, effects, sound.** Check: screenshots of each move; no console errors.
5. **UI, playthrough in a real browser with real key events, publish.**

## Review focus
- Tab loses focus mid-run -> keys released, game pauses, timer stops.
- Long frame hitch -> no tunnelling through roofs (fixed step, capped catch-up).
- Pointer lock refused by the frame -> drag to look still works.
- Falling between buildings -> always respawns, never falls forever.
- No storage / corrupt save -> game still runs.
