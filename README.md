# Deadeye Drifter

Pixel-art cowboy roguelite for iPhone (landscape), built as an offline PWA. Vanilla JS, no build step.

**Play:** https://kasene08.github.io/deadeye-drifter/

Status: Phase 3 (v0.3.0). Bounties of 5 stages (fight, fight, saloon, elite fight, boss), 6 enemy types plus elites and the Golden Bandit, 3 bosses, level-up perks, Saloon shop, Second Wind revive, mid-run resume and chiptune music.

## Code map
- `js/run/bounty.js`: the 5-stage flow, trail map, Saloon shop, revive and the resume snapshot
- `js/run/stage.js`: one stage (player, gun, spawns, loot); `ai.js` enemy and boss behaviour; `render.js` drawing and HUD
- `js/data/enemies.js` and `perks.js`: tuning data (enemies, bosses, stages, bounty scaling, perks)
- `js/engine/music.js`: music sequencer and songs

## Dev
- `node tools/serve.mjs . 8080` local server
- `node tests/run.mjs --shots shots` full test pass (Playwright)
- `node tools/bump.mjs 0.1.1 "changelog note"` release: bumps version.json, sw.js cache, js/version.js
- `node tools/make-icons.mjs <styleId>` re-render app icons from code

Fonts: Press Start 2P and Pixelify Sans, SIL Open Font License (see `fonts/`).
