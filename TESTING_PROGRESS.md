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
- **Commit hash:** `127c287`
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
- **Actual commit timestamp:** `2026-12-09T18:43:48+05:30`
- **Next eligible commit time:** `2026-12-09T18:48:48+05:30`

---

### Commit 3 of 22
- **Additional commit number:** 3
- **Commit hash:** `1a6f3f6`
- **Commit message:** `test: Validate main menu functionality`
- **Feature tested:** Main Menu screen transitions (`Level Selection`, `How to Play`, `Settings & Audio`), campaign progress bar, all Settings controls (SFX mute/volume, ambient mute/volume, UI theme, tooltips, Reset Save), Escape back-to-menu navigation, and global toast visibility.
- **Issues identified:**
  1. `#toast-banner` was nested inside `#screen-game` (`#canvas-stage`), making toast notifications (such as `"Campaign progress reset."` in Settings and `"App installed!"` on Main Menu) invisible outside gameplay (`index.html`, `style.css`).
  2. `#screen-howto` text still referenced `"Levels 3 & 4!"` instead of `"Levels 3–6!"` (`index.html`).
  3. Pressing `Escape` on sub-screens (`levels`, `howto`, `settings`) did not return to the Main Menu (`js/main.js`).
- **Fixes applied:**
  - Moved `#toast-banner` to `#app` root with `position: fixed; z-index: 70` so toasts display across all screens (`index.html`, `style.css`).
  - Updated `#screen-howto` delivery text to `"Levels 3–6!"` (`index.html`).
  - Added `Escape` key handler in `js/main.js` to return to `'menu'` from sub-screens while stopping any ambient preview.
  - Added Commit 3 DOM tests in `tests/ui-dom.test.js`.
- **Testing result:** `npm test` — 17/17 passed.
- **Actual commit timestamp:** `2026-12-09T19:06:48+05:30`
- **Next eligible commit time:** `2026-12-09T19:11:48+05:30`

---

### Commit 4 of 22
- **Additional commit number:** 4
- **Commit hash:** `41c95d9`
- **Commit message:** `test: Verify game progression and selection controls`
- **Feature tested:** Level Selection grid (`renderLevelGrid`), all 6 level cards, locked/unlocked/completed states, replay vs start buttons, best score/time/efficiency badges, and next-level progression boundaries.
- **Issues identified:**
  1. `renderLevelGrid()` called `record.rating.toLowerCase()` without a fallback if `rating` was missing in legacy/corrupted saves, and lacked `data-level-id` / `aria-label` attributes on level cards and action buttons (`js/ui.js`).
  2. Clicking `#btn-next-level` when already on the final level (`Level 6`) could call `startLevel(7)` and throw an unknown level error (`js/main.js`).
- **Fixes applied:**
  - Guarded `record.rating` fallback (`'C'`) and added `data-level-id` + descriptive `aria-label` attributes in `renderLevelGrid()` (`js/ui.js`).
  - Guarded `#btn-next-level` with `Levels.getLevelConfig(nextId)` check falling back cleanly to `'levels'` screen (`js/main.js`).
  - Added Commit 4 level selection & progression DOM tests in `tests/ui-dom.test.js`.
- **Testing result:** `npm test` — 18/18 passed.
- **Actual commit timestamp:** `2026-12-22T18:24:37+05:30`
- **Next eligible commit time:** `2026-12-22T18:29:37+05:30`

---

### Commit 5 of 22
- **Additional commit number:** 5
- **Commit hash:** `dc7ee69`
- **Commit message:** `test: Validate core gameplay mechanics`
- **Feature tested:** Core gameplay worker assignment, slot positioning after reassignment, material allocation, and paused-state action guards.
- **Issues identified:**
  1. `selectWorker()`, `selectTask()`, `selectMaterial()`, and `unassignWorker()` in `js/game.js` did not guard against `this.status !== 'playing'`, allowing sidebar clicks while paused or ended to mutate selections/assignments.
  2. `WorkerManager.assignWorker()` in `js/workers.js` indexed work-perimeter slots by `currentForTask.length`, which could place a newly assigned worker onto an already-occupied slot after an earlier worker was unassigned.
- **Fixes applied:**
  - Added `this.status !== 'playing'` guards to `selectWorker()`, `selectTask()`, `selectMaterial()`, and `unassignWorker()` (`js/game.js`).
  - Updated `WorkerManager.assignWorker()` to pick the first unoccupied perimeter slot (`js/workers.js`).
  - Added Commit 5 core gameplay unit tests in `tests/game-logic.test.js`.
- **Testing result:** `npm test` — 19/19 passed.
- **Actual commit timestamp:** `2026-12-22T18:30:08+05:30`
- **Next eligible commit time:** `2026-12-22T18:35:08+05:30`

---

### Commit 6 of 22
- **Additional commit number:** 6
- **Commit hash:** `a6d5f22`
- **Commit message:** `feat: add DOM navigation and UI regression tests with robust input handling`
- **Feature tested:** Mouse clicks, right-click unassign, touch drag-cancel, keyboard cursor movement (`WASD`/Arrows), action shortcuts (`Space`, `E`, `F`, `M`, `1`–`4`, `R`, `Esc`), `blur` focus loss, and key repeat debouncing, plus `README.md` controls/test documentation sync.
- **Issues identified:**
  1. Held movement keys in `game.keysDown` remained stuck when the browser window lost focus (`blur`) or when pausing gameplay (`Escape`), causing cursor drift on resume (`js/main.js`, `js/game.js`).
  2. Holding discrete shortcut keys (`F`, `M`, `Space`, `E`, `1`–`4`, `R`, `Esc`) triggered repeated toggles via `e.repeat` (`js/main.js`).
  3. `toCanvasCoords()` could produce `NaN` if a synthetic `click` lacked `clientX`/`clientY` (`js/main.js`).
  4. `README.md` did not yet list `tests/ui-dom.test.js` or mobile touch drag-cancel / long-press controls.
- **Fixes applied:**
  - Cleared `game.keysDown` on `window` `blur` (`js/main.js`) and inside `setPaused(true)` (`js/game.js`).
  - Ignored `e.repeat` for discrete action keys (`js/main.js`).
  - Guarded `toCanvasCoords()` when `clientX`/`clientY` are non-finite (`js/main.js`).
  - Updated `README.md` controls and test structure section, and added Commit 6 control tests in `tests/ui-dom.test.js`.
- **Testing result:** 19/20 passed on `a6d5f22` (cross-realm `{}` prototype mismatch in `tests/ui-dom.test.js`, fixed in Commit 7).
- **Actual commit timestamp:** `2026-12-22T18:38:07+05:30`
- **Next eligible commit time:** `2026-12-22T18:43:07+05:30`

---

### Commit 7 of 22
- **Additional commit number:** 7
- **Commit hash:** _(recorded on next commit after creation)_
- **Commit message:** `test: Verify interactive game elements`
- **Feature tested:** All in-game interactive elements: Crew Roster chips & unassign control, `#btn-clear-selection`, Material Inventory buttons, Task Card action buttons (`Allocate Materials`, `Assign Worker`, `Reclaim`), tutorial dismiss (`#btn-dismiss-tip`), and HUD toggles.
- **Issues identified:**
  1. Clicking the Task Card `Assign Worker` button cleared `this.game.selectedWorkerId = null` *after* `assignWorkerToTask()` emitted its state update, leaving `#selection-banner` visible and the worker chip highlighted (`js/ui.js`).
  2. `.worker-unassign` (`role="button" tabindex="0"`) lacked keyboard `Enter`/`Space` handling (`js/ui.js`).
  3. `#btn-clear-selection` did not play click audio feedback (`js/ui.js`).
  4. Commit 6's `keysDown` assertion in `tests/ui-dom.test.js` used cross-realm `deepEqual({}, {})` in the VM harness.
- **Fixes applied:**
  - Updated `assignBtn` in `js/ui.js` to clear `selectedWorkerId` on `res.ok` and call `_emitStateChange()`.
  - Added `Enter`/`Space` `keydown` support to `.worker-unassign` and click audio to `#btn-clear-selection` (`js/ui.js`).
  - Fixed `keysDown` emptiness check and added Commit 7 interactive-element DOM tests in `tests/ui-dom.test.js`.
- **Testing result:** `npm test` — 21/21 passed.
- **Actual commit timestamp:** `2026-12-22T18:44:00+05:30` _(exact git timestamp verified on next entry)_
- **Next eligible commit time:** +5 minutes after actual Commit 7 timestamp
