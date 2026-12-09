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
