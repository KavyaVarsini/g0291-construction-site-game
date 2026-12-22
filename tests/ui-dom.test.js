'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createBootedApp } = require('./helpers/dom-env.js');

test('COMMIT 1: Landing page navigation, controls, theme/sound chips, and Play Campaign', () => {
  const { app, el, document, metaTheme } = createBootedApp();

  // Initial screen is Main Menu
  assert.equal(el('screen-menu').classList.contains('screen--active'), true);
  assert.equal(el('screen-game').classList.contains('screen--active'), false);
  assert.equal(el('menu-progress-text').textContent, '0/6 Levels • Ready to Build');

  // Sound chip toggles mute & updates aria-pressed
  assert.equal(el('btn-menu-sound').getAttribute('aria-pressed'), 'false');
  el('btn-menu-sound').click();
  assert.equal(app.store.data.settings.muted, true);
  assert.equal(el('btn-menu-sound').textContent, '🔇 Sound: OFF');
  assert.equal(el('btn-menu-sound').getAttribute('aria-pressed'), 'true');
  el('btn-menu-sound').click();
  assert.equal(app.store.data.settings.muted, false);
  assert.equal(el('btn-menu-sound').getAttribute('aria-pressed'), 'false');

  // Theme chip toggles Blueprint Blue <-> Hazard Dark and updates meta theme-color
  assert.equal(document.body.dataset.theme, 'blueprint');
  assert.equal(metaTheme.getAttribute('content'), '#38BDF8');
  el('btn-menu-theme').click();
  assert.equal(document.body.dataset.theme, 'dark');
  assert.equal(metaTheme.getAttribute('content'), '#F5B700');
  assert.equal(el('btn-menu-theme').getAttribute('aria-pressed'), 'false');
  el('btn-menu-theme').click();
  assert.equal(document.body.dataset.theme, 'blueprint');
  assert.equal(el('btn-menu-theme').getAttribute('aria-pressed'), 'true');

  // Navigation buttons open Level Selection, How to Play, and Settings, and Back returns home
  el('btn-level-select').click();
  assert.equal(el('screen-levels').classList.contains('screen--active'), true);
  el('btn-levels-back').click();
  assert.equal(el('screen-menu').classList.contains('screen--active'), true);

  el('btn-how-to-play').click();
  assert.equal(el('screen-howto').classList.contains('screen--active'), true);
  el('btn-howto-back').click();
  assert.equal(el('screen-menu').classList.contains('screen--active'), true);

  el('btn-settings').click();
  assert.equal(el('screen-settings').classList.contains('screen--active'), true);
  el('btn-settings-back').click();
  assert.equal(el('screen-menu').classList.contains('screen--active'), true);

  // Site Tutorial button launches Level 1 briefing
  el('btn-tutorial').click();
  assert.equal(el('screen-game').classList.contains('screen--active'), true);
  assert.equal(app.ui.isTutorialOpen(), true);
  el('btn-tut-skip').click();
  assert.equal(app.ui.isTutorialOpen(), false);
  assert.equal(app.game.status, 'playing');

  // Play Campaign opens highest unlocked level (clamped safely even if save is corrupted)
  const corruptedApp = createBootedApp({ unlockedLevel: 0, tutorialCompleted: true });
  corruptedApp.el('btn-play').click();
  assert.equal(corruptedApp.app.game.levelId, 1);

  const maxedApp = createBootedApp({ unlockedLevel: 99, tutorialCompleted: true });
  maxedApp.el('btn-play').click();
  assert.equal(maxedApp.app.game.levelId, 6);
});

test('COMMIT 2: Pre-game tutorial auto-show, step navigation, spotlights, replay, and exit', () => {
  const { app, el, dispatchWindowKey } = createBootedApp();

  // First-time player clicking Play Campaign starts Level 1 paused with pre-game briefing open
  el('btn-play').click();
  assert.equal(app.game.levelId, 1);
  assert.equal(app.game.status, 'paused');
  assert.equal(app.ui.isTutorialOpen(), true);
  assert.equal(el('tut-step-badge').textContent, 'SITE BRIEFING • STEP 1 OF 5');
  assert.equal(el('btn-tut-prev').disabled, true);
  assert.equal(el('canvas-stage').classList.contains('tutorial-spotlight'), true);

  // Advance through all 5 steps and verify spotlights move cleanly
  el('btn-tut-next').click();
  assert.equal(el('tut-step-badge').textContent, 'SITE BRIEFING • STEP 2 OF 5');
  assert.equal(el('btn-tut-prev').disabled, false);
  assert.equal(el('canvas-stage').classList.contains('tutorial-spotlight'), false);
  assert.equal(el('card-crew').classList.contains('tutorial-spotlight'), true);

  // Back button returns to step 1
  el('btn-tut-prev').click();
  assert.equal(el('tut-step-badge').textContent, 'SITE BRIEFING • STEP 1 OF 5');

  // ArrowRight advances; Enter on focused BUTTON must NOT double-advance via window handler
  dispatchWindowKey('ArrowRight');
  assert.equal(el('tut-step-badge').textContent, 'SITE BRIEFING • STEP 2 OF 5');
  dispatchWindowKey('Enter', { target: el('btn-tut-prev') });
  assert.equal(el('tut-step-badge').textContent, 'SITE BRIEFING • STEP 2 OF 5');

  // Step through to step 5 and start actual game
  dispatchWindowKey('ArrowRight'); // Step 3 (#card-materials)
  assert.equal(el('card-materials').classList.contains('tutorial-spotlight'), true);
  dispatchWindowKey('ArrowRight'); // Step 4 (#card-tasks)
  assert.equal(el('card-tasks').classList.contains('tutorial-spotlight'), true);
  dispatchWindowKey('ArrowRight'); // Step 5 (#hud-bar)
  assert.equal(el('hud-bar').classList.contains('tutorial-spotlight'), true);
  assert.equal(el('btn-tut-next').textContent, '▶ Start Building!');

  // Uncheck "don't show automatically", finish tutorial -> starts gameplay & keeps auto-show enabled
  el('chk-tut-dont-show').checked = false;
  el('btn-tut-next').click();
  assert.equal(app.ui.isTutorialOpen(), false);
  assert.equal(app.game.status, 'playing');
  assert.equal(el('hud-bar').classList.contains('tutorial-spotlight'), false);
  assert.equal(app.store.data.tutorialCompleted, false);

  // Replay tutorial from HUD button -> opens in resume mode, even if tips were dismissed
  el('btn-dismiss-tip').click();
  el('btn-hud-tutorial').click();
  assert.equal(app.ui.isTutorialOpen(), true);
  assert.equal(app.game.status, 'paused');
  assert.equal(app.ui.tipsDismissed, false);

  // Exit via Escape marks completed when checkbox is checked and resumes play
  el('chk-tut-dont-show').checked = true;
  dispatchWindowKey('Escape');
  assert.equal(app.ui.isTutorialOpen(), false);
  assert.equal(app.game.status, 'playing');
  assert.equal(app.store.data.tutorialCompleted, true);

  // Replay from Pause menu also works cleanly
  el('btn-hud-pause').click();
  assert.equal(app.game.status, 'paused');
  el('btn-pause-tutorial').click();
  assert.equal(app.ui.isTutorialOpen(), true);
  el('btn-tut-skip').click();
  assert.equal(app.ui.isTutorialOpen(), false);
  assert.equal(app.game.status, 'playing');
});

test('COMMIT 3: Main menu transitions, Settings controls, Escape back navigation, and global toast', () => {
  const { app, el, document, dispatchWindowKey } = createBootedApp({
    unlockedLevel: 3,
    tutorialCompleted: true,
    completed: {
      '1': { bestScore: 1500, rating: 'A', bestTime: 25, bestEfficiency: 96 },
      '2': { bestScore: 1850, rating: 'S', bestTime: 78, bestEfficiency: 98 },
    },
  });

  // Main Menu displays campaign progress bar & medals accurately
  assert.equal(el('menu-progress-text').textContent.includes('2/6 Levels'), true);
  assert.equal(el('menu-progress-fill').style.width, '33%');

  // Open Settings from Main Menu, test all Settings controls
  el('btn-settings').click();
  assert.equal(el('screen-settings').classList.contains('screen--active'), true);

  el('btn-setting-mute').click();
  assert.equal(app.store.data.settings.muted, true);
  assert.equal(el('input-volume').disabled, true);
  assert.equal(el('input-ambient-volume').disabled, true);
  el('btn-setting-mute').click();
  assert.equal(app.store.data.settings.muted, false);

  el('input-volume').value = '80';
  el('input-volume').dispatchEvent({ type: 'input', target: el('input-volume') });
  assert.equal(app.store.data.settings.volume, 0.8);
  assert.equal(el('label-volume').textContent, '80%');

  el('btn-setting-ambient').click();
  assert.equal(app.store.data.settings.ambientEnabled, false);
  assert.equal(el('input-ambient-volume').disabled, true);
  el('btn-setting-ambient').click();
  assert.equal(app.store.data.settings.ambientEnabled, true);

  el('input-ambient-volume').value = '55';
  el('input-ambient-volume').dispatchEvent({ type: 'input', target: el('input-ambient-volume') });
  assert.equal(app.store.data.settings.ambientVolume, 0.55);
  assert.equal(el('label-ambient-volume').textContent, '55%');

  el('btn-setting-theme').click();
  assert.equal(document.body.dataset.theme, 'dark');
  el('btn-setting-tips').click();
  assert.equal(app.store.data.settings.showTips, false);

  // Reset Save shows global toast outside #screen-game and clears progress
  el('btn-reset-progress').click();
  assert.equal(app.store.data.unlockedLevel, 1);
  assert.equal(el('toast-banner').textContent, 'Campaign progress reset.');
  assert.equal(el('toast-banner').classList.contains('hidden'), false);
  assert.equal(el('menu-progress-text').textContent, '0/6 Levels • Ready to Build');

  // Escape from Settings / HowTo / Levels returns to Main Menu
  dispatchWindowKey('Escape');
  assert.equal(el('screen-menu').classList.contains('screen--active'), true);

  el('btn-how-to-play').click();
  assert.equal(el('screen-howto').classList.contains('screen--active'), true);
  dispatchWindowKey('Escape');
  assert.equal(el('screen-menu').classList.contains('screen--active'), true);

  el('btn-level-select').click();
  assert.equal(el('screen-levels').classList.contains('screen--active'), true);
  dispatchWindowKey('Escape');
  assert.equal(el('screen-menu').classList.contains('screen--active'), true);
});

test('COMMIT 4: Level selection renders all 6 levels, locks/unlocks, replay, and safe next-level bounds', () => {
  const { app, el } = createBootedApp({
    unlockedLevel: 3,
    tutorialCompleted: true,
    completed: {
      '1': { bestScore: 1500, rating: 'A', bestTime: 25, bestEfficiency: 96 },
      '2': { bestScore: 2300, rating: 'S', bestTime: 70 },
    },
  });

  el('btn-level-select').click();
  assert.equal(el('screen-levels').classList.contains('screen--active'), true);

  const cards = el('levels-grid').children;
  assert.equal(cards.length, 6);
  assert.equal(el('levels-summary').innerHTML.includes('2/6'), true);

  // Completed Level 1 & 2 show Replay Level, unlocked Level 3 shows Start Level, Levels 4-6 are locked
  const cardBtn = (card) => card.children.find((c) => c.tagName === 'BUTTON');
  assert.equal(cards[0].classList.contains('level-card--completed'), true);
  assert.equal(cardBtn(cards[0]).textContent, 'Replay Level');
  assert.equal(cardBtn(cards[0]).disabled, false);

  assert.equal(cards[1].classList.contains('level-card--completed'), true);
  assert.equal(cards[1].innerHTML.includes('BEST TIME'), true);
  assert.equal(cards[1].innerHTML.includes('—'), true); // Graceful fallback when bestEfficiency missing

  assert.equal(cards[2].classList.contains('level-card--unlocked'), true);
  assert.equal(cards[2].classList.contains('level-card--completed'), false);
  assert.equal(cardBtn(cards[2]).textContent, 'Start Level');
  assert.equal(cardBtn(cards[2]).disabled, false);

  for (const lockedIdx of [3, 4, 5]) {
    assert.equal(cards[lockedIdx].classList.contains('level-card--locked'), true);
    assert.equal(cardBtn(cards[lockedIdx]).disabled, true);
    assert.equal(cardBtn(cards[lockedIdx]).textContent, '🔒 Locked');
  }

  // Clicking locked button does not start level
  cardBtn(cards[4]).click();
  assert.equal(el('screen-levels').classList.contains('screen--active'), true);

  // Clicking Replay on Level 1 starts Level 1
  cardBtn(cards[0]).click();
  assert.equal(el('screen-game').classList.contains('screen--active'), true);
  assert.equal(app.game.levelId, 1);

  // Navigate back via Pause -> Levels and start Level 3
  el('btn-hud-pause').click();
  el('btn-pause-levels').click();
  assert.equal(el('screen-levels').classList.contains('screen--active'), true);
  const refreshedCards = el('levels-grid').children;
  cardBtn(refreshedCards[2]).click();
  assert.equal(app.game.levelId, 3);
  assert.equal(app.game.status, 'playing');

  // Next-level button safely falls back to Levels screen if already on final level (Level 6)
  app.ui.startLevel(6, { skipTutorial: true });
  el('btn-next-level').click();
  assert.equal(el('screen-levels').classList.contains('screen--active'), true);
  assert.equal(app.game.status, 'idle');
});

test('COMMIT 6: Player controls handle mouse, touch drag-cancel, keyboard cursor, shortcuts, repeat & blur', () => {
  const { window, app, el, dispatchWindowKey } = createBootedApp({ tutorialCompleted: true });
  app.ui.startLevel(1, { skipTutorial: true });

  const canvas = el('game-canvas');
  const w1 = app.game.workerManager.getById('w1');
  const foundation = app.game.taskManager.getById('t1-foundation');

  // Pointer click selects worker, second pointer click assigns to task, right-click unassigns
  canvas.dispatchEvent({ type: 'pointerdown', pointerId: 1, button: 0, clientX: w1.x, clientY: w1.y, pointerType: 'mouse' });
  canvas.dispatchEvent({ type: 'pointerup', pointerId: 1, button: 0, clientX: w1.x, clientY: w1.y, pointerType: 'mouse' });
  assert.equal(app.game.selectedWorkerId, 'w1');

  canvas.dispatchEvent({ type: 'pointerdown', pointerId: 2, button: 0, clientX: foundation.x, clientY: foundation.y, pointerType: 'mouse' });
  canvas.dispatchEvent({ type: 'pointerup', pointerId: 2, button: 0, clientX: foundation.x, clientY: foundation.y, pointerType: 'mouse' });
  assert.equal(w1.assignedTaskId, 't1-foundation');

  canvas.dispatchEvent({ type: 'contextmenu', clientX: w1.x, clientY: w1.y, preventDefault: () => {} });
  assert.equal(w1.assignedTaskId, null);

  // Touch drag > 24px cancels tap so scrolling/panning does not mis-select
  canvas.dispatchEvent({ type: 'pointerdown', pointerId: 3, button: 0, clientX: w1.x, clientY: w1.y, pointerType: 'touch' });
  canvas.dispatchEvent({ type: 'pointerup', pointerId: 3, button: 0, clientX: w1.x + 40, clientY: w1.y, pointerType: 'touch' });
  assert.equal(app.game.selectedWorkerId, null);

  // Synthetic click without coordinates safely defaults to canvas center without NaN
  canvas.dispatchEvent({ type: 'click' });
  assert.equal(Number.isFinite(app.game.cursor.x), true);
  assert.equal(Number.isFinite(app.game.cursor.y), true);

  // Keyboard movement updates cursor; blur and pause clear held movement keys
  dispatchWindowKey('ArrowRight');
  assert.equal(app.game.keysDown.ArrowRight, true);
  const startX = app.game.cursor.x;
  app.game.step(0.1);
  assert.ok(app.game.cursor.x > startX);

  window.dispatchEvent({ type: 'blur' });
  assert.equal(Object.keys(app.game.keysDown).length, 0);

  // Held F repeat must NOT flicker speed multiplier back and forth
  assert.equal(app.game.speedMultiplier, 1);
  dispatchWindowKey('KeyF', { repeat: false });
  assert.equal(app.game.speedMultiplier, 2);
  dispatchWindowKey('KeyF', { repeat: true });
  assert.equal(app.game.speedMultiplier, 2);

  // Digit1-4 quick-allocates selected material to selected task
  const prevCement = app.game.resourceManager.getAvailable('cement');
  dispatchWindowKey('Digit2', { repeat: false });
  assert.equal(app.game.selectedMaterial, 'cement');
  assert.ok(app.game.resourceManager.getAvailable('cement') < prevCement);

  // M toggles minimap and ignores key repeat
  assert.equal(app.game.showMinimap, true);
  dispatchWindowKey('KeyM', { repeat: false });
  assert.equal(app.game.showMinimap, false);
  dispatchWindowKey('KeyM', { repeat: true });
  assert.equal(app.game.showMinimap, false);

  // Pause clears held keys
  dispatchWindowKey('KeyW');
  assert.equal(app.game.keysDown.KeyW, true);
  dispatchWindowKey('Escape');
  assert.equal(app.game.status, 'paused');
  assert.equal(Object.keys(app.game.keysDown).length, 0);
});

test('COMMIT 7: Interactive sidebar elements, worker/task/material buttons, reclaim, and banners work', () => {
  const { app, el } = createBootedApp({ tutorialCompleted: true });
  app.ui.startLevel(1, { skipTutorial: true });

  // Worker chips select/deselect and Clear Selection banner hides cleanly
  const workerChips = el('worker-list').children;
  assert.equal(workerChips.length, 2);
  workerChips[0].click();
  assert.equal(app.game.selectedWorkerId, 'w1');
  assert.equal(el('selection-banner').classList.contains('hidden'), false);
  el('btn-clear-selection').click();
  assert.equal(app.game.selectedWorkerId, null);
  assert.equal(el('selection-banner').classList.contains('hidden'), true);

  // Select worker chip then click "Assign Worker" button on Foundation task card -> clears selection banner immediately
  el('worker-list').children[0].click();
  assert.equal(app.game.selectedWorkerId, 'w1');
  const foundationCard = el('task-list').children[0];
  const actionsDiv = foundationCard.children[foundationCard.children.length - 1];
  const assignBtn = actionsDiv.children.find((b) => b.textContent === 'Assign Worker');
  assert.ok(assignBtn);
  assignBtn.click();
  assert.equal(app.game.workerManager.getById('w1').assignedTaskId, 't1-foundation');
  assert.equal(app.game.selectedWorkerId, null);
  assert.equal(el('selection-banner').classList.contains('hidden'), true);

  // Click Material Inventory button allocates materials to selected task
  const matButtons = el('material-inventory').children;
  assert.equal(matButtons.length, 4);
  const startCement = app.game.resourceManager.getAvailable('cement');
  matButtons[1].click(); // Cement
  assert.ok(app.game.resourceManager.getAvailable('cement') < startCement);

  // Reclaim button returns partial materials on unstarted task
  const updatedCard = el('task-list').children[0];
  const updatedActions = updatedCard.children[updatedCard.children.length - 1];
  const reclaimBtn = updatedActions.children.find((b) => b.textContent === 'Reclaim');
  assert.ok(reclaimBtn);
  reclaimBtn.click();
  assert.equal(app.game.taskManager.getById('t1-foundation').allocatedMaterials.cement, 0);

  // Allocate Materials button supplies all missing materials in one click
  const cardAfterReclaim = el('task-list').children[0];
  const allocBtn = cardAfterReclaim.children[cardAfterReclaim.children.length - 1].children.find(
    (b) => b.textContent === 'Allocate Materials'
  );
  assert.ok(allocBtn);
  allocBtn.click();
  assert.equal(app.game.taskManager.getById('t1-foundation').hasAllMaterials(), true);

  // Dismiss tip button hides tutorial banner
  assert.equal(el('tutorial-banner').classList.contains('hidden'), false);
  el('btn-dismiss-tip').click();
  assert.equal(el('tutorial-banner').classList.contains('hidden'), true);

  // HUD Speed & Sound buttons work interactively
  el('btn-hud-speed').click();
  assert.equal(app.game.speedMultiplier, 2);
  assert.equal(el('btn-hud-speed').textContent, '⏩ 2×');
  el('btn-hud-sound').click();
  assert.equal(app.store.data.settings.muted, true);
  assert.equal(el('btn-hud-sound').textContent, '🔇');
});
