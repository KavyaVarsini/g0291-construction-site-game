(function (root) {
  'use strict';

  const ns = (root.G0291 = root.G0291 || {});
  const Resources =
    ns.Resources ||
    (typeof require !== 'undefined' ? require('./resources.js') : null);
  const Levels =
    ns.Levels ||
    (typeof require !== 'undefined' ? require('./levels.js') : null);

  const STORAGE_KEY = 'g0291_construction_site_save_v1';

  class ProgressStore {
    constructor(storage = null) {
      this.storage =
        storage ||
        (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);
      this.data = this.load();
    }

    defaultData() {
      return {
        unlockedLevel: 1,
        tutorialCompleted: false,
        completed: {}, // levelId -> { bestScore, rating, bestTime }
        settings: {
          muted: false,
          volume: 0.65,
          ambientEnabled: true,
          ambientVolume: 0.35,
          theme: 'blueprint',
          showTips: true,
        },
      };
    }

    load() {
      if (!this.storage) return this.defaultData();
      try {
        const raw = this.storage.getItem(STORAGE_KEY);
        if (!raw) return this.defaultData();
        const parsed = JSON.parse(raw);
        return {
          ...this.defaultData(),
          ...parsed,
          settings: { ...this.defaultData().settings, ...(parsed.settings || {}) },
        };
      } catch (err) {
        return this.defaultData();
      }
    }

    save() {
      if (!this.storage) return;
      try {
        this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      } catch (err) {
        // Ignore storage quota issues
      }
    }

    isUnlocked(levelId) {
      return Number(levelId) <= this.data.unlockedLevel;
    }

    recordCompletion(stats) {
      const id = String(stats.levelId);
      const prev = this.data.completed[id];
      const nextBestScore = prev ? Math.max(prev.bestScore, stats.finalScore) : stats.finalScore;
      const nextBestTime = prev ? Math.min(prev.bestTime, stats.timeTaken) : stats.timeTaken;
      const hasEff = typeof stats.efficiency === 'number' && Number.isFinite(stats.efficiency);
      const prevEff = prev && typeof prev.bestEfficiency === 'number' ? prev.bestEfficiency : null;
      const nextBestEff = hasEff
        ? prevEff !== null
          ? Math.max(prevEff, stats.efficiency)
          : stats.efficiency
        : prevEff;
      const ratingOrder = { S: 4, A: 3, B: 2, C: 1 };
      const bestRating =
        prev && (ratingOrder[prev.rating] || 0) > (ratingOrder[stats.rating] || 0)
          ? prev.rating
          : stats.rating;

      this.data.completed[id] = {
        bestScore: nextBestScore,
        rating: bestRating,
        bestTime: nextBestTime,
        bestEfficiency: nextBestEff,
      };

      const maxLevels = Levels ? Levels.LEVELS.length : 4;
      if (stats.levelId >= this.data.unlockedLevel && stats.levelId < maxLevels) {
        this.data.unlockedLevel = stats.levelId + 1;
      }
      this.save();
    }

    reset() {
      this.data = this.defaultData();
      this.save();
    }

    markTutorialCompleted(completed = true) {
      this.data.tutorialCompleted = Boolean(completed);
      this.save();
    }

    shouldAutoShowTutorial(levelId = 1) {
      return (
        Number(levelId) === 1 &&
        !this.data.tutorialCompleted &&
        Object.keys(this.data.completed || {}).length === 0
      );
    }
  }

  const PRE_GAME_TUTORIAL_STEPS = [
    {
      title: 'Welcome, Site Foreman!',
      body: 'Your mission is to coordinate workers, materials, and equipment to finish every construction phase before deadlines run out.',
      spotlight: '#canvas-stage',
      focusSidebar: false,
      visual: [
        { text: '👷 Assign Crew', accent: true },
        { arrow: '+' },
        { text: '🧱 Supply Materials' },
        { arrow: '→' },
        { text: '🏗 Build Phases', accent: true },
      ],
      tips: [
        'Each level has interdependent tasks — complete earlier phases to unlock the next ones.',
        'Watch the top <strong>HUD</strong> for overall progress, countdown timer, and efficiency score.',
      ],
    },
    {
      title: 'Step 1: Assign Your Workers',
      body: 'Click or tap an idle worker on the map (or in the Crew Roster), then click an unlocked task to send them to work.',
      spotlight: '#card-crew',
      focusSidebar: true,
      visual: [
        { text: '1. Tap Worker', accent: true },
        { arrow: '→' },
        { text: '2. Tap Task', accent: true },
        { arrow: '→' },
        { text: '🔨 Building!' },
      ],
      tips: [
        'Workers handle <strong>one task at a time</strong>, and you can reassign them mid-job when priorities shift.',
        '<strong>Right-click</strong> a worker on the map (or tap <strong>✕</strong> in Crew Roster) to unassign them.',
      ],
    },
    {
      title: 'Step 2: Allocate Materials',
      body: 'Construction stalls without supplies! Select a task and allocate Bricks, Cement, Steel, and Planks from your inventory.',
      spotlight: '#card-materials',
      focusSidebar: true,
      visual: [
        { text: '🧱 Bricks' },
        { text: '🪨 Cement' },
        { text: '🔩 Steel' },
        { text: '🪵 Planks' },
      ],
      tips: [
        'Click <strong>Allocate Materials</strong> on a task card to supply all needed materials in one click.',
        'In later levels, click arrived <strong>Delivery Trucks</strong> at the depot to unload early for a <strong>+50 pt</strong> bonus.',
      ],
    },
    {
      title: 'Step 3: Tasks, Hazards & Boosts',
      body: 'Moving dump trucks, forklifts, and trenches block paths. Use interactive site equipment to keep the build moving smoothly.',
      spotlight: '#card-tasks',
      focusSidebar: true,
      visual: [
        { text: '🚧 Traffic Gate', accent: true },
        { text: '⚙ Mixer +35%' },
        { text: '🏗 Crane +35%' },
      ],
      tips: [
        'Click <strong>Traffic Gates</strong> to hold vehicles briefly so workers can cross haul lanes safely.',
        'Activate <strong>Cement Mixers</strong> and <strong>Tower Cranes</strong> for a temporary <strong>+35% speed boost</strong>.',
      ],
    },
    {
      title: 'Controls & Ready to Build!',
      body: 'Play with Mouse, Touch, or Keyboard. Level 1 has no countdown timer so you can practice comfortably before timed challenges.',
      spotlight: '#hud-bar',
      focusSidebar: false,
      visual: [
        { text: '🖱 Click / Tap', accent: true },
        { text: '⌨ WASD + Space + E' },
        { text: '1–4 Materials' },
        { text: 'Esc Pause' },
      ],
      tips: [
        '<strong>Keyboard:</strong> Move cursor with <code>WASD</code>/<code>Arrows</code>, <code>Space</code> to select/assign, <code>E</code> to interact.',
        'You can reopen this briefing anytime from the <strong>🎓</strong> button in the top bar or Pause menu.',
      ],
    },
  ];

  class GameUI {
    constructor(game, audio, store) {
      this.game = game;
      this.audio = audio;
      this.store = store;
      this.toastTimer = null;
      this._lastStructureKey = '';
      this.tipsDismissed = false;
      this.tutorialOpen = false;
      this.tutorialStepIndex = 0;
      this.tutorialMode = 'start'; // 'start' | 'resume'
      this._spotlightEl = null;

      this.screens = {
        menu: document.getElementById('screen-menu'),
        levels: document.getElementById('screen-levels'),
        howto: document.getElementById('screen-howto'),
        settings: document.getElementById('screen-settings'),
        game: document.getElementById('screen-game'),
      };

      this.overlays = {
        pause: document.getElementById('overlay-pause'),
        victory: document.getElementById('overlay-victory'),
        gameover: document.getElementById('overlay-gameover'),
        tutorial: document.getElementById('overlay-tutorial'),
      };

      this.el = {
        levelsGrid: document.getElementById('levels-grid'),
        levelsSummary: document.getElementById('levels-summary'),
        menuProgressText: document.getElementById('menu-progress-text'),
        menuProgressFill: document.getElementById('menu-progress-fill'),
        hudLevel: document.getElementById('hud-level'),
        hudProgress: document.getElementById('hud-progress'),
        hudWorkers: document.getElementById('hud-workers'),
        hudTimerPill: document.getElementById('hud-timer-pill'),
        hudTimer: document.getElementById('hud-timer'),
        hudScore: document.getElementById('hud-score'),
        hudEfficiency: document.getElementById('hud-efficiency'),
        crewSummary: document.getElementById('crew-summary'),
        workerList: document.getElementById('worker-list'),
        deliveryCountdown: document.getElementById('delivery-countdown'),
        materialInventory: document.getElementById('material-inventory'),
        materialHint: document.getElementById('material-hint'),
        tasksSummary: document.getElementById('tasks-summary'),
        taskList: document.getElementById('task-list'),
        tutorialBanner: document.getElementById('tutorial-banner'),
        tutorialTag: document.querySelector('#tutorial-banner .tutorial-tag'),
        tutorialText: document.getElementById('tutorial-text'),
        btnDismissTip: document.getElementById('btn-dismiss-tip'),
        selectionBanner: document.getElementById('selection-banner'),
        selectionText: document.getElementById('selection-text'),
        btnClearSelection: document.getElementById('btn-clear-selection'),
        toastBanner: document.getElementById('toast-banner'),
        btnMenuSound: document.getElementById('btn-menu-sound'),
        btnHudSpeed: document.getElementById('btn-hud-speed'),
        btnHudSound: document.getElementById('btn-hud-sound'),
        btnPauseSound: document.getElementById('btn-pause-sound'),
        btnSettingMute: document.getElementById('btn-setting-mute'),
        inputVolume: document.getElementById('input-volume'),
        labelVolume: document.getElementById('label-volume'),
        btnSettingAmbient: document.getElementById('btn-setting-ambient'),
        inputAmbientVolume: document.getElementById('input-ambient-volume'),
        labelAmbientVolume: document.getElementById('label-ambient-volume'),
        btnSettingTheme: document.getElementById('btn-setting-theme'),
        btnMenuTheme: document.getElementById('btn-menu-theme'),
        btnSettingTips: document.getElementById('btn-setting-tips'),
        tutorialBackdrop: document.getElementById('tutorial-backdrop'),
        tutStepBadge: document.getElementById('tut-step-badge'),
        tutDots: document.getElementById('tut-dots'),
        tutVisual: document.getElementById('tut-visual'),
        tutTitle: document.getElementById('tut-title'),
        tutBody: document.getElementById('tut-body'),
        tutTips: document.getElementById('tut-tips'),
        chkTutDontShow: document.getElementById('chk-tut-dont-show'),
        btnTutPrev: document.getElementById('btn-tut-prev'),
        btnTutNext: document.getElementById('btn-tut-next'),
        btnTutSkip: document.getElementById('btn-tut-skip'),
      };

      this.syncAudioUI();
      this.renderMenuProgress();

      if (this.el.btnTutPrev) {
        this.el.btnTutPrev.addEventListener('click', () => {
          this.audio.playClick();
          this.prevTutorialStep();
        });
      }
      if (this.el.btnTutNext) {
        this.el.btnTutNext.addEventListener('click', () => {
          this.audio.playClick();
          this.nextTutorialStep();
        });
      }
      if (this.el.btnTutSkip) {
        this.el.btnTutSkip.addEventListener('click', () => {
          this.audio.playClick();
          this.closePreGameTutorial();
        });
      }

      if (this.el.btnDismissTip) {
        this.el.btnDismissTip.addEventListener('click', () => {
          this.tipsDismissed = true;
          this.el.tutorialBanner.classList.add('hidden');
        });
      }
      if (this.el.btnClearSelection) {
        this.el.btnClearSelection.addEventListener('click', () => {
          this.audio.playClick();
          this.game.selectedWorkerId = null;
          this.game._emitStateChange();
        });
      }
    }

    showScreen(name) {
      Object.entries(this.screens).forEach(([k, node]) => {
        if (!node) return;
        node.classList.toggle('screen--active', k === name);
      });
      this.hideAllOverlays();
      if (name === 'levels') this.renderLevelGrid();
      if (name === 'menu') this.renderMenuProgress();
    }

    hideAllOverlays() {
      Object.values(this.overlays).forEach((ov) => ov && ov.classList.add('hidden'));
      this._clearTutorialHighlight();
      if (this.el.tutorialBackdrop) this.el.tutorialBackdrop.classList.add('hidden');
      this.tutorialOpen = false;
    }

    showOverlay(name) {
      this.hideAllOverlays();
      if (this.overlays[name]) this.overlays[name].classList.remove('hidden');
    }

    isTutorialOpen() {
      return this.tutorialOpen;
    }

    _clearTutorialHighlight() {
      if (this._spotlightEl) {
        this._spotlightEl.classList.remove('tutorial-spotlight');
        this._spotlightEl = null;
      }
      if (this.overlays.tutorial) {
        this.overlays.tutorial.classList.remove('is-focus-sidebar');
      }
    }

    openPreGameTutorial(options = {}) {
      const mode = options.mode || 'start';
      this.tutorialMode = mode;
      this.tutorialStepIndex = 0;
      this.tipsDismissed = false;

      if (this.game.status === 'playing') {
        this.game.setPaused(true);
      }

      this.hideAllOverlays();
      this.tutorialOpen = true;
      if (this.el.tutorialBackdrop) this.el.tutorialBackdrop.classList.remove('hidden');
      if (this.overlays.tutorial) this.overlays.tutorial.classList.remove('hidden');
      if (this.el.chkTutDontShow) {
        this.el.chkTutDontShow.checked = true;
      }
      this._renderTutorialStep();
    }

    closePreGameTutorial() {
      if (!this.tutorialOpen) return;
      const shouldSuppressAuto = this.el.chkTutDontShow ? this.el.chkTutDontShow.checked : true;
      this.store.markTutorialCompleted(shouldSuppressAuto);
      this.hideAllOverlays();
      if (this.game.status === 'paused') {
        this.game.setPaused(false);
      }
      this.updateHUD(false);
    }

    nextTutorialStep() {
      if (this.tutorialStepIndex < PRE_GAME_TUTORIAL_STEPS.length - 1) {
        this.tutorialStepIndex += 1;
        this._renderTutorialStep();
      } else {
        this.closePreGameTutorial();
      }
    }

    prevTutorialStep() {
      if (this.tutorialStepIndex > 0) {
        this.tutorialStepIndex -= 1;
        this._renderTutorialStep();
      }
    }

    _renderTutorialStep() {
      const total = PRE_GAME_TUTORIAL_STEPS.length;
      const idx = Math.max(0, Math.min(this.tutorialStepIndex, total - 1));
      const step = PRE_GAME_TUTORIAL_STEPS[idx];

      if (this.el.tutStepBadge) {
        this.el.tutStepBadge.textContent = `SITE BRIEFING • STEP ${idx + 1} OF ${total}`;
      }
      if (this.el.tutTitle) {
        this.el.tutTitle.textContent = step.title;
      }
      if (this.el.tutBody) {
        this.el.tutBody.textContent = step.body;
      }
      if (this.el.tutDots) {
        this.el.tutDots.innerHTML = '';
        for (let i = 0; i < total; i++) {
          const dot = document.createElement('span');
          dot.className = `tut-dot ${i < idx ? 'is-done' : i === idx ? 'is-active' : ''}`;
          this.el.tutDots.appendChild(dot);
        }
      }
      if (this.el.tutVisual) {
        this.el.tutVisual.innerHTML = '';
        for (const item of step.visual) {
          if (item.arrow) {
            const arr = document.createElement('span');
            arr.className = 'tut-arrow';
            arr.textContent = item.arrow;
            this.el.tutVisual.appendChild(arr);
          } else {
            const pill = document.createElement('span');
            pill.className = `tut-pill ${item.accent ? 'tut-pill--accent' : ''}`;
            pill.textContent = item.text;
            this.el.tutVisual.appendChild(pill);
          }
        }
      }
      if (this.el.tutTips) {
        this.el.tutTips.innerHTML = '';
        for (const tipHtml of step.tips) {
          const li = document.createElement('li');
          li.innerHTML = tipHtml;
          this.el.tutTips.appendChild(li);
        }
      }
      if (this.el.btnTutPrev) {
        this.el.btnTutPrev.disabled = idx === 0;
      }
      if (this.el.btnTutNext) {
        const isLast = idx === total - 1;
        this.el.btnTutNext.textContent = isLast
          ? this.tutorialMode === 'resume'
            ? '▶ Resume Game'
            : '▶ Start Building!'
          : 'Next →';
      }

      this._clearTutorialHighlight();
      if (step.spotlight) {
        const target = document.querySelector(step.spotlight);
        if (target) {
          target.classList.add('tutorial-spotlight');
          this._spotlightEl = target;
          if (typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        }
      }
      if (this.overlays.tutorial && step.focusSidebar) {
        this.overlays.tutorial.classList.add('is-focus-sidebar');
      }
    }

    syncAudioUI() {
      const { muted, volume, ambientEnabled, ambientVolume, theme, showTips } = this.store.data.settings;
      const activeTheme = theme === 'dark' ? 'dark' : 'blueprint';
      if (typeof document !== 'undefined') {
        if (document.body) {
          document.body.dataset.theme = activeTheme;
        }
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
          metaTheme.setAttribute('content', activeTheme === 'blueprint' ? '#38BDF8' : '#F5B700');
        }
      }

      this.audio.setMuted(muted);
      this.audio.setVolume(volume);
      if (typeof this.audio.setAmbientEnabled === 'function') {
        this.audio.setAmbientEnabled(ambientEnabled);
      }
      if (typeof this.audio.setAmbientVolume === 'function') {
        this.audio.setAmbientVolume(ambientVolume);
      }

      if (this.el.btnMenuSound) {
        this.el.btnMenuSound.textContent = muted ? '🔇 Sound: OFF' : '🔊 Sound: ON';
        this.el.btnMenuSound.setAttribute('aria-pressed', String(muted));
      }
      if (this.el.btnHudSound) {
        this.el.btnHudSound.textContent = muted ? '🔇' : '🔊';
      }
      if (this.el.btnPauseSound) {
        this.el.btnPauseSound.textContent = muted ? '🔇 Sound: OFF' : '🔊 Sound: ON';
      }
      if (this.el.btnSettingMute) {
        this.el.btnSettingMute.textContent = muted ? 'OFF (Muted)' : 'ON';
      }
      if (this.el.inputVolume) {
        this.el.inputVolume.value = Math.round(volume * 100);
        this.el.inputVolume.disabled = muted;
      }
      if (this.el.labelVolume) {
        this.el.labelVolume.textContent = `${Math.round(volume * 100)}%`;
      }
      if (this.el.btnSettingAmbient) {
        this.el.btnSettingAmbient.textContent = ambientEnabled ? 'ON' : 'OFF';
      }
      if (this.el.inputAmbientVolume) {
        this.el.inputAmbientVolume.value = Math.round((ambientVolume ?? 0.35) * 100);
        this.el.inputAmbientVolume.disabled = muted || !ambientEnabled;
      }
      if (this.el.labelAmbientVolume) {
        this.el.labelAmbientVolume.textContent = `${Math.round((ambientVolume ?? 0.35) * 100)}%`;
      }
      if (this.el.btnSettingTheme) {
        this.el.btnSettingTheme.textContent =
          activeTheme === 'blueprint' ? '📐 Blueprint Blue' : '🎨 Hazard Dark';
      }
      if (this.el.btnMenuTheme) {
        this.el.btnMenuTheme.textContent =
          activeTheme === 'blueprint' ? '📐 Theme: Blueprint' : '🎨 Theme: Dark';
        this.el.btnMenuTheme.setAttribute('aria-pressed', String(activeTheme === 'blueprint'));
      }
      if (this.el.btnSettingTips) {
        this.el.btnSettingTips.textContent = showTips ? 'ON' : 'OFF';
      }
    }

    getCampaignStats() {
      const totalLevels = Levels ? Levels.LEVELS.length : 6;
      let completedCount = 0;
      const gradeCounts = { S: 0, A: 0, B: 0, C: 0 };

      for (const lvl of Levels.LEVELS) {
        const rec = this.store.data.completed[String(lvl.id)];
        if (rec) {
          completedCount += 1;
          if (rec.rating in gradeCounts) gradeCounts[rec.rating] += 1;
        }
      }

      return { totalLevels, completedCount, gradeCounts };
    }

    renderMenuProgress() {
      if (!this.el.menuProgressText || !this.el.menuProgressFill) return;
      const { totalLevels, completedCount, gradeCounts } = this.getCampaignStats();
      const pct = totalLevels > 0 ? Math.round((completedCount / totalLevels) * 100) : 0;

      const medalIcons = { S: '🥇', A: '🥈', B: '🥉', C: '🎖' };
      const medalParts = Object.entries(gradeCounts)
        .filter(([, count]) => count > 0)
        .map(([grade, count]) => `${medalIcons[grade]}${grade}×${count}`);

      this.el.menuProgressText.textContent =
        completedCount > 0
          ? `${completedCount}/${totalLevels} Levels • ${medalParts.join(' ')}`
          : `0/${totalLevels} Levels • Ready to Build`;
      this.el.menuProgressFill.style.width = `${pct}%`;
      this.el.menuProgressFill.classList.toggle('is-complete', completedCount >= totalLevels);
    }

    renderLevelGrid() {
      if (!this.el.levelsGrid) return;
      this.el.levelsGrid.innerHTML = '';

      const { totalLevels, completedCount, gradeCounts } = this.getCampaignStats();

      if (this.el.levelsSummary) {
        this.el.levelsSummary.innerHTML = `
          <span class="summary-chip">🏗 Completed: <strong>${completedCount}/${totalLevels}</strong></span>
          <span class="summary-chip summary-chip--s">🥇 S: <strong>${gradeCounts.S}</strong></span>
          <span class="summary-chip summary-chip--a">🥈 A: <strong>${gradeCounts.A}</strong></span>
          <span class="summary-chip summary-chip--b">🥉 B: <strong>${gradeCounts.B}</strong></span>
          <span class="summary-chip summary-chip--c">🎖 C: <strong>${gradeCounts.C}</strong></span>
        `;
      }

      for (const lvl of Levels.LEVELS) {
        const unlocked = this.store.isUnlocked(lvl.id);
        const record = this.store.data.completed[String(lvl.id)];
        const card = document.createElement('article');
        card.className = `level-card ${unlocked ? 'level-card--unlocked' : 'level-card--locked'} ${
          record ? 'level-card--completed' : ''
        }`;
        card.dataset.levelId = String(lvl.id);

        const safeRating = record && record.rating ? String(record.rating).toUpperCase() : 'C';
        const medalHtml = record
          ? `<span class="medal-badge medal-badge--${safeRating.toLowerCase()}" title="Best Grade: ${safeRating}">${safeRating}</span>`
          : '';

        const statsHtml = record
          ? `
            <div class="level-stats-row">
              <div class="level-stat"><span>BEST SCORE</span><strong>${record.bestScore}</strong></div>
              <div class="level-stat"><span>BEST TIME</span><strong>${record.bestTime}s</strong></div>
              <div class="level-stat"><span>EFFICIENCY</span><strong>${
                typeof record.bestEfficiency === 'number' ? `${record.bestEfficiency}%` : '—'
              }</strong></div>
            </div>
          `
          : `
            <div class="level-meta">
              <span>${unlocked ? 'Not yet completed' : '🔒 Complete previous level to unlock'}</span>
            </div>
          `;

        const themeTag =
          lvl.theme === 'night'
            ? ' • 🌙 NIGHT'
            : lvl.theme === 'storm'
            ? ' • ⛈ STORM'
            : '';

        card.innerHTML = `
          <div class="level-card__top">
            <span class="eyebrow">LEVEL ${lvl.id}${themeTag}</span>
            <div class="level-card__badges">
              ${medalHtml}
              <span class="level-diff level-diff--${lvl.diffClass}">${lvl.difficulty}</span>
            </div>
          </div>
          <h3>${lvl.title}</h3>
          <p>${lvl.description}</p>
          <div class="level-meta">
            <span>👷 ${lvl.workers.length} Workers • 📋 ${lvl.tasks.length} Tasks</span>
            <span>${lvl.timeLimit ? `⏱ ${lvl.timeLimit}s` : '♾ No Timer'}</span>
          </div>
          ${statsHtml}
        `;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.levelId = String(lvl.id);
        btn.className = unlocked ? 'btn btn--primary' : 'btn btn--secondary';
        btn.disabled = !unlocked;
        btn.textContent = unlocked ? (record ? 'Replay Level' : 'Start Level') : '🔒 Locked';
        btn.setAttribute(
          'aria-label',
          unlocked
            ? `${record ? 'Replay' : 'Start'} Level ${lvl.id}: ${lvl.title}`
            : `Level ${lvl.id}: ${lvl.title} (Locked)`
        );
        btn.addEventListener('click', () => {
          this.audio.playClick();
          this.startLevel(lvl.id);
        });
        card.appendChild(btn);
        this.el.levelsGrid.appendChild(card);
      }
    }

    startLevel(levelId, options = {}) {
      this._lastStructureKey = '';
      this.tipsDismissed = false;
      this.showScreen('game');
      this.game.loadLevel(levelId);
      this.updateHUD(true);

      const shouldShowTutorial =
        options.forceTutorial ||
        (!options.skipTutorial && this.store.shouldAutoShowTutorial(levelId));

      if (shouldShowTutorial) {
        this.openPreGameTutorial({ mode: 'start' });
      }
    }

    showToast(message, kind = 'info') {
      const el = this.el.toastBanner;
      if (!el) return;
      el.textContent = message;
      el.classList.remove('hidden', 'is-error', 'is-success');
      if (kind === 'error') el.classList.add('is-error');
      else if (kind === 'success') el.classList.add('is-success');

      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        el.classList.add('hidden');
      }, 2800);
    }

    showPauseOverlay() {
      const pauseTitle = document.getElementById('pause-level-name');
      if (pauseTitle && this.game.levelConfig) {
        pauseTitle.textContent = `Level ${this.game.levelId}: ${this.game.levelConfig.title}`;
      }
      this.showOverlay('pause');
    }

    showVictoryOverlay(stats) {
      this.store.recordCompletion(stats);
      const isFinal = stats.levelId >= Levels.LEVELS.length;

      document.getElementById('victory-badge').textContent = isFinal
        ? 'MEGA PROJECT COMPLETE!'
        : `LEVEL ${stats.levelId} COMPLETE`;
      document.getElementById('victory-title').textContent = isFinal
        ? 'All Construction Phases Delivered!'
        : `${stats.levelTitle} Complete!`;
      document.getElementById('victory-rating').textContent = stats.rating;
      document.getElementById('victory-rating-label').textContent = stats.ratingLabel;
      document.getElementById('victory-sub').textContent = stats.ratingSub;

      document.getElementById('stat-tasks').textContent = `${stats.tasksCompleted}/${stats.totalTasks}`;
      document.getElementById('stat-time').textContent = `${stats.timeTaken}s`;
      document.getElementById('stat-workers').textContent = `${stats.workersUtilized}/${stats.totalWorkers}`;
      document.getElementById('stat-materials').textContent = `${stats.materialsConsumed}`;
      document.getElementById('stat-efficiency').textContent = `${stats.efficiency}%`;
      document.getElementById('stat-score').textContent = `${stats.finalScore}`;

      const nextBtn = document.getElementById('btn-next-level');
      if (nextBtn) {
        nextBtn.classList.toggle('hidden', isFinal);
      }

      this.showOverlay('victory');
    }

    showGameOverOverlay(info) {
      document.getElementById('gameover-reason').textContent = info.reason;
      const list = document.getElementById('gameover-missed');
      list.innerHTML = '';
      for (const name of info.missedTasks) {
        const li = document.createElement('li');
        li.textContent = name;
        list.appendChild(li);
      }
      document.getElementById('gameover-shortage').textContent = info.shortageReport;
      this.showOverlay('gameover');
    }

    /**
     * Updates top HUD metrics every frame and rebuilds side-panel cards only when structure changes
     * so interactive buttons never get destroyed mid-click.
     */
    updateHUD(forceRebuild = false) {
      const snap = this.game.getSnapshot();
      if (!snap) return;

      this.el.hudLevel.textContent = `${snap.levelId}: ${snap.levelTitle}`;
      this.el.hudProgress.textContent = `${snap.overallProgress}%`;
      this.el.hudWorkers.textContent = `Avail: ${snap.workersSummary.available} | Busy: ${snap.workersSummary.assigned} | Done: ${snap.workersSummary.completedTasks}/${snap.tasks.length}`;
      this.el.hudScore.textContent = `${snap.score}`;
      this.el.hudEfficiency.textContent = `${snap.efficiency}%`;

      if (this.el.btnHudSpeed) {
        const isFast = snap.speedMultiplier === 2;
        this.el.btnHudSpeed.textContent = isFast ? '⏩ 2×' : '1×';
        this.el.btnHudSpeed.classList.toggle('is-fast', isFast);
        this.el.btnHudSpeed.setAttribute('aria-pressed', String(isFast));
      }

      // Timer display
      this.el.hudTimerPill.classList.remove('is-warning', 'is-critical');
      if (snap.timeRemaining === null) {
        this.el.hudTimer.textContent = 'NO LIMIT';
      } else {
        const secs = Math.ceil(snap.timeRemaining);
        const mins = Math.floor(secs / 60);
        const rem = secs % 60;
        this.el.hudTimer.textContent = `${mins}:${String(rem).padStart(2, '0')}`;
        if (secs <= 15) this.el.hudTimerPill.classList.add('is-critical');
        else if (secs <= 35) this.el.hudTimerPill.classList.add('is-warning');
      }

      // Tutorial banner
      const handsOn = snap.handsOnTutorial;
      if (this.store.data.settings.showTips && !this.tipsDismissed && snap.tutorialMessage) {
        this.el.tutorialBanner.classList.remove('hidden');
        this.el.tutorialBanner.classList.toggle('is-done', Boolean(handsOn && handsOn.done));
        if (this.el.tutorialTag) {
          this.el.tutorialTag.textContent = handsOn ? handsOn.tag : 'GUIDE';
        }
        this.el.tutorialText.textContent = snap.tutorialMessage;
      } else {
        this.el.tutorialBanner.classList.add('hidden');
      }

      // Selection guidance banner (especially helpful on mobile)
      if (this.el.selectionBanner && this.el.selectionText) {
        if (snap.selectedWorkerId) {
          const selW = this.game.workerManager.getById(snap.selectedWorkerId);
          this.el.selectionBanner.classList.remove('hidden');
          this.el.selectionText.textContent = selW
            ? `👷 ${selW.name} selected — tap a task on map or below to assign`
            : 'Worker selected — tap a task to assign';
        } else {
          this.el.selectionBanner.classList.add('hidden');
        }
      }

      // Delivery countdown badge
      if (snap.nextDelivery) {
        this.el.deliveryCountdown.classList.remove('hidden');
        this.el.deliveryCountdown.textContent = `Next Delivery: ${Math.ceil(
          snap.nextDelivery.secondsRemaining
        )}s`;
      } else {
        const activeTruck = this.game.resourceManager.deliveries.find(
          (d) => d.status === 'arriving' || d.status === 'at_depot'
        );
        if (activeTruck) {
          this.el.deliveryCountdown.classList.remove('hidden');
          this.el.deliveryCountdown.textContent = '🚚 Truck at Depot!';
        } else {
          this.el.deliveryCountdown.classList.add('hidden');
        }
      }

      this.el.crewSummary.textContent = `${snap.workersSummary.assigned}/${snap.workersSummary.total} Busy`;
      this.el.tasksSummary.textContent = `${snap.workersSummary.completedTasks}/${snap.tasks.length} Done`;

      // Structure key for side-panel rebuilds (changes only on selection, status, inventory, or assignment changes)
      const structureKey = [
        snap.levelId,
        snap.selectedWorkerId,
        snap.selectedTaskId,
        snap.selectedMaterial,
        handsOn ? `${handsOn.tag}:${handsOn.uiHighlight || ''}` : '',
        Object.values(snap.inventory).join(','),
        snap.workers.map((w) => `${w.id}:${w.assignedTaskId}:${w.state}`).join('|'),
        snap.tasks
          .map(
            (t) =>
              `${t.id}:${t.status}:${Object.values(t.allocatedMaterials).join(',')}`
          )
          .join('|'),
      ].join('::');

      if (forceRebuild || structureKey !== this._lastStructureKey) {
        this._lastStructureKey = structureKey;
        this._renderWorkersPanel(snap);
        this._renderMaterialsPanel(snap);
        this._renderTasksPanel(snap);
      } else {
        // Lightweight in-place progress & deadline updates
        this._updateTaskProgressInPlace(snap);
      }
    }

    _renderWorkersPanel(snap) {
      this.el.workerList.innerHTML = '';
      const highlightWorker =
        snap.handsOnTutorial && snap.handsOnTutorial.uiHighlight === 'worker-chip';
      const targetWorkerId =
        snap.handsOnTutorial &&
        snap.handsOnTutorial.canvasTarget &&
        snap.handsOnTutorial.canvasTarget.kind === 'worker'
          ? snap.handsOnTutorial.canvasTarget.id
          : null;

      for (const w of snap.workers) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isTutTarget = highlightWorker && w.id === targetWorkerId;
        btn.className = `worker-chip ${w.id === snap.selectedWorkerId ? 'is-selected' : ''} ${
          isTutTarget ? 'is-tut-pulse' : ''
        }`;
        const assignedTask = w.assignedTaskId
          ? this.game.taskManager.getById(w.assignedTaskId)
          : null;
        const sub = assignedTask
          ? w.state === 'blocked'
            ? `Blocked (${assignedTask.name})`
            : `→ ${assignedTask.name}`
          : `Idle • ${w.workSpeed}x spd`;
        btn.innerHTML = `
          <div class="worker-chip__top">
            <span>👷 ${w.name}</span>
            ${
              w.isAssigned()
                ? '<span class="worker-unassign" role="button" tabindex="0" title="Unassign worker">✕</span>'
                : '<span>○</span>'
            }
          </div>
          <div class="worker-chip__sub">${sub}</div>
        `;
        const unassignEl = btn.querySelector('.worker-unassign');
        if (unassignEl) {
          unassignEl.addEventListener('click', (e) => {
            e.stopPropagation();
            this.game.unassignWorker(w.id);
          });
          unassignEl.addEventListener('keydown', (e) => {
            if (e.code === 'Enter' || e.code === 'Space') {
              e.preventDefault();
              e.stopPropagation();
              this.game.unassignWorker(w.id);
            }
          });
        }
        btn.addEventListener('click', () => {
          if (snap.selectedWorkerId === w.id) {
            this.game.selectWorker(null);
          } else {
            this.game.selectWorker(w.id);
          }
        });
        this.el.workerList.appendChild(btn);
      }
    }

    _renderMaterialsPanel(snap) {
      this.el.materialInventory.innerHTML = '';
      for (const type of Resources.MATERIAL_TYPES) {
        const meta = Resources.MATERIAL_META[type];
        const qty = snap.inventory[type] || 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mat-btn ${qty <= 0 ? 'is-empty' : ''} ${
          snap.selectedMaterial === type ? 'is-selected' : ''
        }`;
        btn.innerHTML = `<span>${meta.icon} ${meta.name}</span><strong>${qty}</strong>`;
        btn.addEventListener('click', () => {
          this.game.selectMaterial(type);
        });
        this.el.materialInventory.appendChild(btn);
      }
      const selTask = snap.selectedTaskId
        ? this.game.taskManager.getById(snap.selectedTaskId)
        : null;
      this.el.materialHint.textContent = selTask
        ? `Click a material above to allocate to "${selTask.name}".`
        : 'Select a task below, then click materials to allocate.';
    }

    _renderTasksPanel(snap) {
      this.el.taskList.innerHTML = '';
      for (const t of snap.tasks) {
        const card = document.createElement('div');
        const isSel = t.id === snap.selectedTaskId;
        const urgency = this._getTaskUrgency(t, snap.elapsedTime);
        card.className = `task-item ${isSel ? 'is-selected' : ''} ${
          t.status === 'completed'
            ? 'is-done'
            : t.status === 'locked'
            ? 'is-locked'
            : t.status === 'failed'
            ? 'is-failed'
            : ''
        } ${
          urgency === 'critical'
            ? 'is-urgent-critical'
            : urgency === 'warning'
            ? 'is-urgent-warning'
            : ''
        }`;
        card.dataset.taskId = t.id;

        const assigned = this.game.workerManager.getAssignedToTask(t.id).length;
        const matParts = [];
        for (const m of Resources.MATERIAL_TYPES) {
          const req = t.requiredMaterials[m] || 0;
          if (req > 0) {
            const alloc = t.allocatedMaterials[m] || 0;
            matParts.push(`${Resources.MATERIAL_META[m].short} ${alloc}/${req}`);
          }
        }

        const deadlineText =
          t.deadline !== null && t.status !== 'completed'
            ? `⏱ ${Math.ceil(t.getDeadlineRemaining(snap.elapsedTime))}s`
            : t.status === 'completed'
            ? '✓ Done'
            : 'No Limit';

        card.innerHTML = `
          <div class="task-item__head">
            <span class="task-item__title">${t.name}</span>
            <span class="prio-tag prio-tag--${t.priority.toLowerCase()}">${t.priority}</span>
          </div>
          <div class="task-item__meta">
            <span>👷 ${assigned}/${t.requiredWorkers} Workers</span>
            <span class="js-task-deadline">${deadlineText}</span>
          </div>
          <div class="task-item__mats">${matParts.join(' • ')}</div>
          <div class="task-progress-bar">
            <div class="task-progress-fill js-task-fill" style="width:${t.progress.toFixed(1)}%"></div>
          </div>
        `;

        card.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          this.game.selectTask(t.id);
        });

        // Action buttons for active unlocked tasks
        if (t.status !== 'completed' && t.status !== 'locked' && t.status !== 'failed') {
          const actions = document.createElement('div');
          actions.className = 'task-item__actions';
          const tut = snap.handsOnTutorial;
          const isTutTask =
            tut &&
            tut.canvasTarget &&
            tut.canvasTarget.kind === 'task' &&
            tut.canvasTarget.id === t.id;

          if (!t.hasAllMaterials()) {
            const allocBtn = document.createElement('button');
            allocBtn.type = 'button';
            allocBtn.className = `btn btn--sm btn--accent ${
              isTutTask && tut.uiHighlight === 'alloc-btn' ? 'is-tut-pulse' : ''
            }`;
            allocBtn.textContent = 'Allocate Materials';
            allocBtn.addEventListener('click', () => {
              this.game.selectedTaskId = t.id;
              this.game.allocateAllForTask(t.id, false);
            });
            actions.appendChild(allocBtn);
          }

          if (snap.selectedWorkerId && assigned < t.requiredWorkers) {
            const assignBtn = document.createElement('button');
            assignBtn.type = 'button';
            assignBtn.className = `btn btn--sm btn--primary ${
              isTutTask && tut.uiHighlight === 'assign-btn' ? 'is-tut-pulse' : ''
            }`;
            assignBtn.textContent = 'Assign Worker';
            assignBtn.addEventListener('click', () => {
              const res = this.game.assignWorkerToTask(snap.selectedWorkerId, t.id);
              if (res && res.ok) {
                this.game.selectedWorkerId = null;
                this.game._emitStateChange();
              }
            });
            actions.appendChild(assignBtn);
          }

          if (
            t.progress === 0 &&
            Object.values(t.allocatedMaterials).some((v) => v > 0)
          ) {
            const reclaimBtn = document.createElement('button');
            reclaimBtn.type = 'button';
            reclaimBtn.className = 'btn btn--sm btn--ghost';
            reclaimBtn.textContent = 'Reclaim';
            reclaimBtn.title = 'Reclaim unstarted materials (15% handling loss)';
            reclaimBtn.addEventListener('click', () => {
              this.game.reclaimTaskMaterials(t.id);
            });
            actions.appendChild(reclaimBtn);
          }

          if (actions.children.length > 0) {
            card.appendChild(actions);
          }
        }

        this.el.taskList.appendChild(card);
      }
    }

    _getTaskUrgency(task, elapsedTime) {
      if (
        !task ||
        task.deadline === null ||
        task.status === 'completed' ||
        task.status === 'failed'
      ) {
        return '';
      }
      const rem = task.getDeadlineRemaining(elapsedTime);
      if (rem <= 10) return 'critical';
      if (rem <= 20) return 'warning';
      return '';
    }

    _updateTaskProgressInPlace(snap) {
      for (const t of snap.tasks) {
        const card = this.el.taskList.querySelector(`[data-task-id="${t.id}"]`);
        if (!card) continue;
        const fill = card.querySelector('.js-task-fill');
        if (fill) fill.style.width = `${t.progress.toFixed(1)}%`;
        const dl = card.querySelector('.js-task-deadline');
        if (dl && t.deadline !== null && t.status !== 'completed') {
          dl.textContent = `⏱ ${Math.ceil(t.getDeadlineRemaining(snap.elapsedTime))}s`;
        }
        const urgency = this._getTaskUrgency(t, snap.elapsedTime);
        card.classList.toggle('is-urgent-warning', urgency === 'warning');
        card.classList.toggle('is-urgent-critical', urgency === 'critical');
      }
    }
  }

  ns.UI = {
    ProgressStore,
    GameUI,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.UI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
