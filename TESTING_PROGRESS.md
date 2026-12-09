# Testing & Quality Progress Log — G0291: Construction Site

- **Repository:** `g0291-construction-site` (`main` branch)
- **Previous Commit Count:** `17` (HEAD before task: `6b4c85f`)
- **Target Additional Commits:** `22` (minimum 5-minute interval between consecutive commits)

---

### Commit 1 of 22
- **Additional commit number:** 1
- **Commit hash:** `23e60f9`
- **Commit message:** `test: Verify landing page navigation and buttons`
- **Feature tested:** Landing page (`#screen-menu`), navigation buttons (`Play Campaign`, `Site Tutorial`, `Level Selection`, `How to Play`, `Settings & Audio`), home back-navigation, Sound/Theme chips, and campaign progress bar.
- **Issues identified:**
  1. `#btn-menu-sound` `aria-pressed` attribute stayed `'false'` after toggling mute (`js/ui.js`).
  2. `#btn-menu-theme` lacked `aria-pressed` updates and `<meta name="theme-color">` stayed fixed at `#38BDF8` when switching to Hazard Dark (`js/ui.js`).
  3. `#btn-play` fallback max level was `5` instead of `6` and did not clamp `unlockedLevel < 1` (`js/main.js`).
  4. `getCampaignStats()` fallback total levels was `5` instead of `6` (`js/ui.js`).
- **Fixes applied:**
  - Updated `GameUI.syncAudioUI()` in `js/ui.js` to sync `aria-pressed` on `#btn-menu-sound` and `#btn-menu-theme` and update `meta[name="theme-color"]`.
  - Updated `getCampaignStats()` fallback to `6` and clamped `btn-play` `startLvl` to `[1, maxLvl]` in `js/main.js`.
  - Created reusable DOM test harness (`tests/helpers/dom-env.js`) and Commit 1 landing page test (`tests/ui-dom.test.js`), and updated `package.json` to run `tests/*.test.js`.
- **Testing result:** `npm test` — 15/15 passed (`game-logic.test.js` + `ui-dom.test.js`).
- **Actual commit timestamp:** `2026-12-09T18:34:07+05:30`
- **Next eligible commit time:** `2026-12-09T18:39:07+05:30`

---

### Commit 2 of 22
- **Additional commit number:** 2
- **Commit hash:** _(recorded on next commit after creation)_
- **Commit message:** `test: Verify demo and tutorial interactions`
- **Feature tested:** First-launch auto-show pre-game briefing (`#overlay-tutorial`), step navigation (`Next`/`Back`/`Skip`), spotlight highlights, keyboard controls (`ArrowRight`, `ArrowLeft`, `Enter`, `Space`, `Escape`), `chk-tut-dont-show` persistence, and tutorial replay from HUD and Pause menus.
- **Issues identified:**
  1. Pressing `Enter` or `Space` while focused on a tutorial `<button>` or `<input>` triggered both the `window` `keydown` `nextTutorialStep()` handler and the element's native `click` event (`js/main.js`).
  2. Reopening the pre-game tutorial via `#btn-hud-tutorial` or `#btn-pause-tutorial` did not reset `this.tipsDismissed = false` for Level 1's hands-on practice banner (`js/ui.js`).
- **Fixes applied:**
  - Guarded `Enter`/`Space` tutorial shortcut in `js/main.js` when `e.target` is a `BUTTON` or `INPUT`.
  - Reset `this.tipsDismissed = false` in `GameUI.openPreGameTutorial()` (`js/ui.js`).
  - Added Commit 2 tutorial DOM tests in `tests/ui-dom.test.js`.
- **Testing result:** `npm test` — 16/16 passed.
- **Actual commit timestamp:** `2026-12-09T18:40:00+05:30` _(exact git timestamp verified on next entry)_
- **Next eligible commit time:** +5 minutes after actual Commit 2 timestamp
