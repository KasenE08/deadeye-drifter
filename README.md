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

**The map** runs from Dusty Gulch (your town) up through 6 areas: Sundown Desert, Red Rock Canyon, Hollow Creek, the Old Mine, Black Water Bayou and the Badlands. Each area has 2 bounties and a boss, so 18 stops in all. Tap a stop to ride there. Enemies and gear get stronger the higher you go, and gear is themed to the area. Beaten stops can be replayed for loot.

**A bounty** is one fight in 5 waves, with no clock. Each wave puts all its enemies on the board at once (5, 6, 8, 10, 12; the second bounty of an area 6 to 14) and the counter shows how many are left. Clear a wave for a 5-second break: pick a free perk, plus any level-ups you earned in the wave (run out of time and one is picked for you). Clear wave 5 to win. The first bounty of an area has normal and quick enemies; the second adds the tough ones. Elites can show up in any wave.

**A boss stop** is the boss on its own (Black Bart, Cannonball Kate, the Undertaker, the Iron Horse, Old Mossback and finally Hollow Jack), with your area build carried in and a few area enemies trickling in for XP.

Enemies drop XP gems. Fill the XP bar to **level up**: in a bounty you pick the perk in the next wave break, at a boss stop right away. There are 24 perks, each Lv 1 to 5, and 6 slots; a pick is a new perk or a level for one you hold, and about 1 card in 10 is GOLD (+2 levels). Hold two partner perks and an **evolution** card shows up in the next break, merging both into one (12 evolutions). Your perks, level and XP carry through the area: bounty 1, bounty 2, then the boss, with a full heal at each stop. Die and you retry that stop with the build you brought; beat the boss and the build ends. Gold only drops from **elites**, the **Golden Bandit** (catch him before he escapes) and bosses, and fades after 12s, so grab it.

Win to bank your gold, loot and the stop's reward, and to unlock the next stop. Die and you keep half the gold you picked up, plus your loot. Each boss drops its own piece of **boss gear** the first time you beat it on a trip: Bart's Black Hat, Kate's Hand Cannon, the Undertaker's Shroud, the Iron Horse Boots, the Mossback Shell and Jack's Lantern. Boss gear has Legendary-level stats plus a power, grows with the furthest stop you've cleared and can't be scrapped. Beat Hollow Jack and you can **Ride Into Legend**: the map, gear (boss gear and + levels too), the mine's upgrades, gold and the mine reset for 10 Legend Stars.

## Between runs (the map and town)
- **Map:** tap a stop to ride there and see its card (enemies, level, reward), then RIDE OUT. REWARDS (daily login calendar and daily quests) sits on the map. Tap the town at the bottom to go to Dusty Gulch.
- **Dusty Gulch:** a street you walk along, with five buildings to walk into. Walk off the right end to get back to the map.
  - **Gold mine:** digs gold all the time, even while you're away. Collect it, and buy the Foreman (digs faster) and Ore Carts (holds more).
  - **Gear shop:** the only place to equip gear. A paper doll with 6 slots (gun, hat, duster, boots, charm, belt), a 60-slot saddlebag, rarities from Common to Mythic, Uniques with special effects, and a Codex. Drag gear onto the trash can to scrap it for gold, or tap the trash can to pick many at once. Favorites and boss gear can't be scrapped.
  - **Blacksmith:** put a piece on the anvil and pay gold for +1 to +10. Each + raises all the piece's stats by 10% and never fails; the price grows with each step and with the piece's level. Scrapping an upgraded piece gives back half the upgrade gold.
  - **Casino:** blackjack for gold. A win pays 2×, a blackjack 2.5×, the dealer stands on 17. The table limit grows with your furthest stop.
  - **Sheriff's office:** Ride Into Legend and the Legend shop (spend Legend Stars on permanent boosts). There are no gold stat upgrades: raw stats come from gear and the Blacksmith.
- **Also:** a login streak (Streak Freezes come from days 3 and 7 of the daily calendar).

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
- `js/run/`: the run (bounty flow, stage sim, AI, rendering)
- `js/data/`: tuning (enemies, perks, loot, economy, LiveOps)
- `js/meta/`: save, gear, economy and LiveOps logic
- `js/ui/`: DOM screens (hub, map, town, casino, results, loading screens, tips)
- `js/engine/`: pixel sprites, font, input, audio and music

Fonts: Press Start 2P and Pixelify Sans, SIL Open Font License (see `fonts/`).
