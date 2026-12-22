(function () {
  'use strict';

  const ns = window.G0291;
  const { AudioEngine } = ns;
  const { ConstructionGame, CANVAS_WIDTH, CANVAS_HEIGHT } = ns.Game;
  const { ProgressStore, GameUI } = ns.UI;
  const { MATERIAL_TYPES } = ns.Resources;

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const audio = new AudioEngine();
  const store = new ProgressStore();

  let ui = null;

  const game = new ConstructionGame({
    audio,
    callbacks: {
      onToast: (msg, kind) => ui && ui.showToast(msg, kind),
      onVictory: (stats) => ui && ui.showVictoryOverlay(stats),
      onGameOver: (info) => ui && ui.showGameOverOverlay(info),
      onStateChange: () => ui && ui.updateHUD(false),
    },
  });

  ui = new GameUI(game, audio, store);

  function toggleMute() {
    store.data.settings.muted = !store.data.settings.muted;
    store.save();
    ui.syncAudioUI();
    if (!store.data.settings.muted) audio.playClick();
  }

  function toggleTheme() {
    store.data.settings.theme =
      store.data.settings.theme === 'dark' ? 'blueprint' : 'dark';
    store.save();
    ui.syncAudioUI();
    audio.playClick();
  }

  // ==================== NAVIGATION & MENU BUTTONS ====================
  document.getElementById('btn-play').addEventListener('click', () => {
    audio.playClick();
    const maxLvl = ns.Levels && ns.Levels.LEVELS ? ns.Levels.LEVELS.length : 6;
    const unlocked = Math.max(1, Number(store.data.unlockedLevel) || 1);
    const startLvl = Math.min(unlocked, maxLvl);
    ui.startLevel(startLvl);
  });

  document.getElementById('btn-tutorial').addEventListener('click', () => {
    audio.playClick();
    ui.startLevel(1, { forceTutorial: true });
  });

  document.getElementById('btn-level-select').addEventListener('click', () => {
    audio.playClick();
    ui.showScreen('levels');
  });

  document.getElementById('btn-how-to-play').addEventListener('click', () => {
    audio.playClick();
    ui.showScreen('howto');
  });

  document.getElementById('btn-settings').addEventListener('click', () => {
    audio.playClick();
    ui.showScreen('settings');
  });

  document.getElementById('btn-levels-back').addEventListener('click', () => {
    audio.playClick();
    ui.showScreen('menu');
  });
  document.getElementById('btn-howto-back').addEventListener('click', () => {
    audio.playClick();
    ui.showScreen('menu');
  });
  document.getElementById('btn-settings-back').addEventListener('click', () => {
    audio.playClick();
    audio.stopAmbient();
    ui.showScreen('menu');
  });

  // Sound & Settings controls
  document.getElementById('btn-menu-sound').addEventListener('click', toggleMute);
  document.getElementById('btn-menu-theme').addEventListener('click', toggleTheme);
  document.getElementById('btn-hud-sound').addEventListener('click', toggleMute);
  document.getElementById('btn-pause-sound').addEventListener('click', toggleMute);
  document.getElementById('btn-setting-mute').addEventListener('click', toggleMute);
  document.getElementById('btn-setting-theme').addEventListener('click', toggleTheme);

  document.getElementById('input-volume').addEventListener('input', (e) => {
    store.data.settings.volume = Number(e.target.value) / 100;
    store.save();
    ui.syncAudioUI();
  });

  document.getElementById('btn-setting-ambient').addEventListener('click', () => {
    store.data.settings.ambientEnabled = !store.data.settings.ambientEnabled;
    store.save();
    ui.syncAudioUI();
    audio.playClick();
    if (store.data.settings.ambientEnabled && !store.data.settings.muted) {
      audio.startAmbient();
    } else {
      audio.stopAmbient();
    }
  });

  document.getElementById('input-ambient-volume').addEventListener('input', (e) => {
    store.data.settings.ambientVolume = Number(e.target.value) / 100;
    store.save();
    ui.syncAudioUI();
    if (store.data.settings.ambientEnabled && !store.data.settings.muted) {
      audio.startAmbient();
    }
  });

  document.getElementById('btn-setting-tips').addEventListener('click', () => {
    store.data.settings.showTips = !store.data.settings.showTips;
    store.save();
    ui.syncAudioUI();
    audio.playClick();
  });

  document.getElementById('btn-reset-progress').addEventListener('click', () => {
    store.reset();
    ui.syncAudioUI();
    audio.playClick();
    ui.renderLevelGrid();
    ui.renderMenuProgress();
    ui.showToast('Campaign progress reset.', 'info');
  });

  // ==================== IN-GAME HUD & OVERLAYS ====================
  document.getElementById('btn-hud-speed').addEventListener('click', () => {
    audio.playClick();
    const mult = game.toggleSpeed();
    ui.updateHUD(false);
    ui.showToast(mult === 2 ? 'Fast-forward enabled (2×)' : 'Normal speed (1×)', 'info');
  });

  document.getElementById('btn-hud-tutorial').addEventListener('click', () => {
    audio.playClick();
    ui.openPreGameTutorial({ mode: 'resume' });
  });

  document.getElementById('btn-hud-restart').addEventListener('click', () => {
    audio.playClick();
    ui.hideAllOverlays();
    game.restart();
    ui.updateHUD(true);
  });

  document.getElementById('btn-hud-pause').addEventListener('click', () => {
    if (game.status === 'playing') {
      game.setPaused(true);
      ui.showPauseOverlay();
    } else if (game.status === 'paused') {
      game.setPaused(false);
      ui.hideAllOverlays();
    }
  });

  document.getElementById('btn-resume').addEventListener('click', () => {
    audio.playClick();
    game.setPaused(false);
    ui.hideAllOverlays();
  });

  document.getElementById('btn-pause-restart').addEventListener('click', () => {
    audio.playClick();
    ui.hideAllOverlays();
    game.restart();
    ui.updateHUD(true);
  });

  document.getElementById('btn-pause-tutorial').addEventListener('click', () => {
    audio.playClick();
    ui.openPreGameTutorial({ mode: 'resume' });
  });

  document.getElementById('btn-pause-levels').addEventListener('click', () => {
    audio.playClick();
    audio.stopAmbient();
    game.status = 'idle';
    ui.showScreen('levels');
  });

  document.getElementById('btn-pause-menu').addEventListener('click', () => {
    audio.playClick();
    audio.stopAmbient();
    game.status = 'idle';
    ui.showScreen('menu');
  });

  document.getElementById('btn-next-level').addEventListener('click', () => {
    audio.playClick();
    const nextId = game.levelId + 1;
    ui.hideAllOverlays();
    if (ns.Levels && ns.Levels.getLevelConfig(nextId)) {
      ui.startLevel(nextId);
    } else {
      game.status = 'idle';
      ui.showScreen('levels');
    }
  });

  document.getElementById('btn-victory-replay').addEventListener('click', () => {
    audio.playClick();
    ui.hideAllOverlays();
    game.restart();
    ui.updateHUD(true);
  });

  document.getElementById('btn-victory-levels').addEventListener('click', () => {
    audio.playClick();
    game.status = 'idle';
    ui.showScreen('levels');
  });

  document.getElementById('btn-retry').addEventListener('click', () => {
    audio.playClick();
    ui.hideAllOverlays();
    game.restart();
    ui.updateHUD(true);
  });

  document.getElementById('btn-gameover-levels').addEventListener('click', () => {
    audio.playClick();
    game.status = 'idle';
    ui.showScreen('levels');
  });

  document.getElementById('btn-gameover-menu').addEventListener('click', () => {
    audio.playClick();
    game.status = 'idle';
    ui.showScreen('menu');
  });

  // ==================== CANVAS POINTER & TOUCH INTERACTION ====================
  function toCanvasCoords(event) {
    const rect = canvas.getBoundingClientRect();
    const targetRatio = CANVAS_WIDTH / CANVAS_HEIGHT;
    const rectRatio = rect.width / Math.max(1, rect.height);

    let drawW = rect.width;
    let drawH = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (rectRatio > targetRatio) {
      drawW = rect.height * targetRatio;
      offsetX = (rect.width - drawW) / 2;
    } else {
      drawH = rect.width / targetRatio;
      offsetY = (rect.height - drawH) / 2;
    }

    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) {
      return { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
    }

    return {
      x: ((event.clientX - rect.left - offsetX) / Math.max(1, drawW)) * CANVAS_WIDTH,
      y: ((event.clientY - rect.top - offsetY) / Math.max(1, drawH)) * CANVAS_HEIGHT,
    };
  }

  let activePointer = null;
  let longPressTimer = null;
  let longPressTriggered = false;
  let lastPointerTapAt = 0;

  function clearLongPress() {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    audio.ensureContext();
    const pt = toCanvasCoords(e);
    activePointer = { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType };
    longPressTriggered = false;
    clearLongPress();

    if (e.pointerType !== 'mouse') {
      longPressTimer = setTimeout(() => {
        longPressTriggered = true;
        game.handleRightClick(pt.x, pt.y);
      }, 480);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!activePointer || e.pointerId !== activePointer.id) return;
    if (Math.hypot(e.clientX - activePointer.x, e.clientY - activePointer.y) > 16) {
      clearLongPress();
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    clearLongPress();
    if (!activePointer || e.pointerId !== activePointer.id) return;
    const moved = Math.hypot(e.clientX - activePointer.x, e.clientY - activePointer.y);
    const pType = activePointer.type;
    activePointer = null;
    if (longPressTriggered || e.button === 2 || moved > 24) return;
    lastPointerTapAt = performance.now();
    const pt = toCanvasCoords(e);
    game.handleCanvasClick(pt.x, pt.y, pType !== 'mouse');
  });

  canvas.addEventListener('pointercancel', () => {
    clearLongPress();
    activePointer = null;
  });

  // Fallback for synthetic .click() calls
  canvas.addEventListener('click', (e) => {
    if (performance.now() - lastPointerTapAt < 120) return;
    const pt = toCanvasCoords(e);
    game.handleCanvasClick(pt.x, pt.y, false);
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const pt = toCanvasCoords(e);
    game.handleRightClick(pt.x, pt.y);
  });

  // ==================== KEYBOARD INTERACTION ====================
  window.addEventListener('keydown', (e) => {
    if (ui.isTutorialOpen()) {
      const targetTag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
      const onInteractive = targetTag === 'BUTTON' || targetTag === 'INPUT';

      if (e.code === 'Escape') {
        e.preventDefault();
        audio.playClick();
        ui.closePreGameTutorial();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        audio.playClick();
        ui.nextTutorialStep();
      } else if ((e.code === 'Enter' || e.code === 'Space') && !onInteractive) {
        e.preventDefault();
        audio.playClick();
        ui.nextTutorialStep();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        audio.playClick();
        ui.prevTutorialStep();
      }
      return;
    }

    if (game.status !== 'playing' && game.status !== 'paused') {
      const menuActive =
        ui.screens.menu && ui.screens.menu.classList.contains('screen--active');
      if (e.code === 'Escape' && !menuActive) {
        audio.playClick();
        audio.stopAmbient();
        ui.showScreen('menu');
      }
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }

    game.keysDown[e.code] = true;

    const isDiscreteAction = [
      'Escape',
      'KeyR',
      'Space',
      'KeyE',
      'KeyF',
      'KeyM',
      'Digit1',
      'Digit2',
      'Digit3',
      'Digit4',
    ].includes(e.code);
    if (e.repeat && isDiscreteAction) return;

    if (e.code === 'Escape') {
      if (game.status === 'playing') {
        game.setPaused(true);
        ui.showPauseOverlay();
      } else if (game.status === 'paused') {
        game.setPaused(false);
        ui.hideAllOverlays();
      }
      return;
    }

    if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) {
      ui.hideAllOverlays();
      game.restart();
      ui.updateHUD(true);
      return;
    }

    if (game.status !== 'playing') return;

    if (e.code === 'Space') {
      game.triggerKeyboardAction('select');
    } else if (e.code === 'KeyE') {
      game.triggerKeyboardAction('interact');
    } else if (e.code === 'KeyF') {
      audio.playClick();
      const mult = game.toggleSpeed();
      ui.updateHUD(false);
      ui.showToast(mult === 2 ? 'Fast-forward enabled (2×)' : 'Normal speed (1×)', 'info');
    } else if (e.code === 'KeyM') {
      audio.playClick();
      game.showMinimap = !game.showMinimap;
      ui.showToast(game.showMinimap ? 'Site Radar shown' : 'Site Radar hidden', 'info');
    } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
      const idx = Number(e.code.replace('Digit', '')) - 1;
      if (MATERIAL_TYPES[idx]) {
        game.selectMaterial(MATERIAL_TYPES[idx]);
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    delete game.keysDown[e.code];
  });

  window.addEventListener('blur', () => {
    game.keysDown = {};
  });

  // ==================== MAIN ANIMATION LOOP ====================
  let lastTime = performance.now();

  function loop(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    if (game.status === 'playing') {
      game.step(dt);
      ui.updateHUD(false);
    }

    if (game.levelConfig && (game.status === 'playing' || game.status === 'paused' || game.status === 'victory' || game.status === 'gameover')) {
      game.render(ctx);
    }

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);

  // Expose debug handle for automated browser verification if needed
  window.__G0291_APP = { game, ui, store, audio };

  // ==================== PWA / OFFLINE SUPPORT ====================
  const btnInstallApp = document.getElementById('btn-install-app');
  const pwaStatusEl = document.getElementById('pwa-status');
  let deferredInstallPrompt = null;

  function updatePwaStatusBadge(offlineReady = false) {
    if (!pwaStatusEl) return;
    if (!navigator.onLine) {
      pwaStatusEl.textContent = '📡 Offline Mode';
      pwaStatusEl.classList.remove('hidden');
      pwaStatusEl.classList.add('is-offline');
    } else if (offlineReady) {
      pwaStatusEl.textContent = '✓ Offline Ready';
      pwaStatusEl.classList.remove('hidden', 'is-offline');
    }
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (btnInstallApp) btnInstallApp.classList.remove('hidden');
  });

  if (btnInstallApp) {
    btnInstallApp.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      audio.playClick();
      deferredInstallPrompt.prompt();
      try {
        await deferredInstallPrompt.userChoice;
      } catch (err) {
        // Ignore dismissed prompt errors
      }
      deferredInstallPrompt = null;
      btnInstallApp.classList.add('hidden');
    });
  }

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (btnInstallApp) btnInstallApp.classList.add('hidden');
    ui.showToast('App installed! You can launch and play offline anytime.', 'success');
  });

  window.addEventListener('online', () => {
    updatePwaStatusBadge(Boolean(navigator.serviceWorker && navigator.serviceWorker.controller));
  });

  window.addEventListener('offline', () => {
    updatePwaStatusBadge(true);
    ui.showToast('Offline mode active — gameplay and local saves continue normally.', 'info');
  });

  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js')
        .then((reg) => {
          updatePwaStatusBadge(Boolean(reg.active || navigator.serviceWorker.controller));
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed') {
                updatePwaStatusBadge(true);
              }
            });
          });
        })
        .catch(() => {
          // Service worker registration optional on restricted origins
        });
    });
  } else if (!navigator.onLine) {
    updatePwaStatusBadge(false);
  }
})();
