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

  // ==================== NAVIGATION & MENU BUTTONS ====================
  document.getElementById('btn-play').addEventListener('click', () => {
    audio.playClick();
    const startLvl = Math.min(store.data.unlockedLevel, 4);
    ui.startLevel(startLvl);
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
    ui.showScreen('menu');
  });

  // Sound & Settings controls
  document.getElementById('btn-menu-sound').addEventListener('click', toggleMute);
  document.getElementById('btn-hud-sound').addEventListener('click', toggleMute);
  document.getElementById('btn-pause-sound').addEventListener('click', toggleMute);
  document.getElementById('btn-setting-mute').addEventListener('click', toggleMute);

  document.getElementById('input-volume').addEventListener('input', (e) => {
    store.data.settings.volume = Number(e.target.value) / 100;
    store.save();
    ui.syncAudioUI();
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
    ui.showToast('Campaign progress reset.', 'info');
  });

  // ==================== IN-GAME HUD & OVERLAYS ====================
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

  document.getElementById('btn-pause-levels').addEventListener('click', () => {
    audio.playClick();
    game.status = 'idle';
    ui.showScreen('levels');
  });

  document.getElementById('btn-pause-menu').addEventListener('click', () => {
    audio.playClick();
    game.status = 'idle';
    ui.showScreen('menu');
  });

  document.getElementById('btn-next-level').addEventListener('click', () => {
    audio.playClick();
    const nextId = game.levelId + 1;
    ui.hideAllOverlays();
    ui.startLevel(nextId);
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

  // ==================== CANVAS POINTER INTERACTION ====================
  function toCanvasCoords(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / rect.width;
    const scaleY = CANVAS_HEIGHT / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  canvas.addEventListener('click', (e) => {
    const pt = toCanvasCoords(e);
    game.handleCanvasClick(pt.x, pt.y);
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const pt = toCanvasCoords(e);
    game.handleRightClick(pt.x, pt.y);
  });

  // ==================== KEYBOARD INTERACTION ====================
  window.addEventListener('keydown', (e) => {
    if (game.status !== 'playing' && game.status !== 'paused') return;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }

    game.keysDown[e.code] = true;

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
})();
