# Deadeye Drifter

Pixel-art cowboy roguelite for iPhone (landscape), built as an offline PWA. Vanilla JS, no build step.

**Play:** https://kasene08.github.io/deadeye-drifter/

Status: Phase 1 (app shell, auto-update, art direction gallery).

## Dev
- `node tools/serve.mjs . 8080` local server
- `node tests/run.mjs --shots shots` full test pass (Playwright)
- `node tools/bump.mjs 0.1.1 "changelog note"` release: bumps version.json, sw.js cache, js/version.js
- `node tools/make-icons.mjs <styleId>` re-render app icons from code

Fonts: Press Start 2P and Pixelify Sans, SIL Open Font License (see `fonts/`).
