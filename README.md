# Deadeye Drifter

A pixel-art cowboy roguelite for iPhone in landscape. It's an installable web app (PWA) that runs 100% offline: no accounts, no server, no real money.

**▶ Play: https://kasene08.github.io/deadeye-drifter/**

## Install on iPhone
1. Open the link above in **Safari**.
2. Tap **Share** → **Add to Home Screen**.
3. Launch it from the new icon and turn the phone sideways.

It works offline after the first launch. New versions download in the background, and a pop-up asks you to update (never during a run).

On desktop it runs in any modern browser with the keyboard.

## How to play
| | iPhone | Keyboard |
|---|---|---|
| Move | Big stick, bottom left | WASD / arrows |
| Shoot | Automatic: your gun aims at the nearest enemy | – |
| Dash (you can't be hit mid-roll) | DASH button, bottom right | Space / Shift |
| Pause | ⏸ top right | Esc / P |

**A bounty** is 5 stages:
1. Fight
2. Fight
3. **The Saloon**: walk up to the bar (heal), the card table (mystery prize), the trader (perks) and your saddlebag (swap gear). Then leave through the doors.
4. Elite fight
5. Boss: Black Bart, the Undertaker or the Iron Horse.

Survive each fight's timer. Enemies drop XP gems and gold. They fade after 12s, so grab them (magnet perks pull from farther away). Fill the XP bar to **level up** and pick 1 of 3 perks. Perks stack for the rest of the bounty. Watch for **elites** (big gold) and the **Golden Bandit** (catch him before he escapes).

Beat the boss to bank your gold and loot and unlock the next bounty. Each bounty takes about 4–5 minutes. Bounty levels never end: every 5th is **Most Wanted** (tougher, double rewards), and the setting rotates between Desert, Red Canyon, Ghost Town and Old Mine.

Die and you can come back once with **Second Wind** (nuggets, the price doubles each use), or bank half your gold and ride home.

## Between runs (the hub)
- **Trail:** pick a bounty and ride out. Each ride costs a horse (5 max, 1 back every 20 min). Also here: the daily quests, the weekly event, and the Saloon till, which earns gold while you're away.
- **Gear:** a paper doll with 5 slots (gun, hat, duster, boots, charm), rarities from Common to Mythic, Uniques with special effects, and a Codex of Uniques found. Equip, compare, scrap and favorite.
- **Upgrades:** permanent stat upgrades bought with gold. **Ride Into Legend** resets you to Bounty 1 for Legend stars and bigger permanent boosts.
- **Crates:** Dusty Crates (gold) and Wanted Crates (nuggets, Epic+ at least every 10 pulls).
- **Pass:** a 30-tier Trail Pass with free and Premium tracks.
- **Shop:** a free gift every few hours, limited offers, and Streak Freezes.
- **Also:** a daily login calendar, a login streak, sheriff rank, achievements and records.

First-time tips explain each part the first time you see it. Settings → **SHOW TIPS AGAIN** brings them back. **SAVE DATA** on the title screen exports and imports your save, and the game keeps the last 3 autosaves as backups.

## Dev
Vanilla JS ES modules and canvas, with no build step and no dependencies. [Playwright](https://playwright.dev) is only used for tests and asset tools.

- `node tools/serve.mjs . 8080`: local server
- `node tests/run.mjs --shots shots`: full test pass (iPhone landscape + desktop: flows, logic, offline, update pop-up, performance)
- `node tools/bump.mjs 1.0.1 "changelog note"`: release (bumps version.json, the service worker cache and js/version.js)
- `node tools/make-icons.mjs snes`: re-render the app icons from `js/data/sprites.js` (APP_ICON)
- `node tools/make-splash.mjs`: re-render the iOS launch screens (`splash/`)
- `gallery.html`: art direction gallery

Code map:
- `js/run/`: the run (bounty flow, stage sim, AI, rendering, Saloon room)
- `js/data/`: tuning (enemies, perks, loot, economy, LiveOps)
- `js/meta/`: save, gear, economy and LiveOps logic
- `js/ui/`: DOM screens (hub, results, loading screens, tips)
- `js/engine/`: pixel sprites, font, input, audio and music

Fonts: Press Start 2P and Pixelify Sans, SIL Open Font License (see `fonts/`).
