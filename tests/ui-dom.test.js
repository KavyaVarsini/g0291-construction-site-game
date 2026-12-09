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
