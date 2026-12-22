(function (root) {
  'use strict';

  const ns = (root.G0291 = root.G0291 || {});

  const Collision =
    ns.Collision ||
    (typeof require !== 'undefined' ? require('./collision.js') : null);
  const Resources =
    ns.Resources ||
    (typeof require !== 'undefined' ? require('./resources.js') : null);
  const Workers =
    ns.Workers ||
    (typeof require !== 'undefined' ? require('./workers.js') : null);
  const Tasks =
    ns.Tasks ||
    (typeof require !== 'undefined' ? require('./tasks.js') : null);
  const Levels =
    ns.Levels ||
    (typeof require !== 'undefined' ? require('./levels.js') : null);

  const CANVAS_WIDTH = 1060;
  const CANVAS_HEIGHT = 620;

  const RATING_TIERS = [
    { minScore: 2200, grade: 'S', label: 'Master Site Architect', sub: 'Flawless logistics, speed, and zero wastage.' },
    { minScore: 1500, grade: 'A', label: 'Lead Foreman', sub: 'Strong coordination and efficient resource use.' },
    { minScore: 950, grade: 'B', label: 'Site Supervisor', sub: 'Solid build with room for faster turnaround.' },
    { minScore: 0, grade: 'C', label: 'Apprentice Builder', sub: 'Project completed — keep optimizing deadlines!' },
  ];

  class ConstructionGame {
    constructor(options = {}) {
      this.audio = options.audio || null;
      this.headless = Boolean(options.headless);
      this.callbacks = options.callbacks || {};

      this.width = CANVAS_WIDTH;
      this.height = CANVAS_HEIGHT;
      this.bounds = { minX: 24, maxX: CANVAS_WIDTH - 24, minY: 84, maxY: CANVAS_HEIGHT - 20 };

      this.levelConfig = null;
      this.levelId = 1;
      this.status = 'idle'; // 'idle' | 'playing' | 'paused' | 'victory' | 'gameover'
      this.elapsedTime = 0;
      this.timeLimit = null;
      this.score = 0;

      this.resourceManager = null;
      this.workerManager = null;
      this.taskManager = null;
      this.staticObstacles = [];
      this.movingBlockers = [];
      this.equipment = [];
      this.gatesById = {};
      this.equipmentBoosts = {}; // taskType -> multiplier

      this.selectedWorkerId = null;
      this.selectedTaskId = null;
      this.selectedMaterial = null;

      // Keyboard site cursor
      this.cursor = { x: 160, y: 210, active: false };
      this.keysDown = {};

      // Visual effects
      this.particles = [];
      this.floatingTexts = [];
      this.craneAngles = [];
      this.failureInfo = null;
      this.victoryStats = null;
      this.tutorialIndex = 0;
      this._timerWarningEmitted = false;
      this.speedMultiplier = 1;
      this.showMinimap = true;
    }

    loadLevel(levelId) {
      const cfg = Levels.getLevelConfig(levelId);
      if (!cfg) throw new Error(`Unknown level id: ${levelId}`);

      this.levelConfig = cfg;
      this.levelId = cfg.id;
      this.status = 'playing';
      this.elapsedTime = 0;
      this.timeLimit = cfg.timeLimit;
      this.score = 0;
      this._timerWarningEmitted = false;
      this.speedMultiplier = 1;
      this.failureInfo = null;
      this.victoryStats = null;
      this.tutorialIndex = 0;

      this.resourceManager = new Resources.ResourceManager(
        cfg.initialMaterials,
        cfg.deliveries,
        cfg.shortageEvents
      );
      this.workerManager = new Workers.WorkerManager(cfg.workers);
      this.taskManager = new Tasks.TaskManager(cfg.tasks);

      this.staticObstacles = (cfg.staticObstacles || []).map((o) => ({ ...o }));
      this.movingBlockers = (cfg.movingBlockers || []).map(
        (b) => new Collision.MovingBlocker(b)
      );

      this.equipment = (cfg.equipment || []).map((eq) => ({
        ...eq,
        engaged: false,
        timer: 0,
        cooldown: 0,
        spinAngle: 0,
      }));
      this.gatesById = {};
      for (const eq of this.equipment) {
        if (eq.kind === 'gate') {
          this.gatesById[eq.id] = eq;
        }
      }
      this.equipmentBoosts = {};

      this.selectedWorkerId = null;
      this.selectedTaskId = this.taskManager.tasks[0] ? this.taskManager.tasks[0].id : null;
      this.selectedMaterial = null;
      this.cursor = { x: 140, y: 210, active: false };
      this.particles = [];
      this.floatingTexts = [];
      this.tapRipples = [];
      this.craneAngles = (cfg.cranes || []).map((_, i) => i * 1.4);

      if (this.audio && typeof this.audio.startAmbient === 'function') {
        this.audio.startAmbient();
      }
      this._emitStateChange();
      return this.getSnapshot();
    }

    restart() {
      if (!this.levelConfig) return;
      return this.loadLevel(this.levelId);
    }

    setPaused(paused) {
      if (this.status !== 'playing' && this.status !== 'paused') return;
      this.status = paused ? 'paused' : 'playing';
      if (paused) {
        this.keysDown = {};
      }
      if (this.audio) {
        if (paused && typeof this.audio.stopAmbient === 'function') {
          this.audio.stopAmbient();
        } else if (!paused && typeof this.audio.startAmbient === 'function') {
          this.audio.startAmbient();
        }
      }
      this._emitStateChange();
    }

    togglePause() {
      if (this.status === 'playing') this.setPaused(true);
      else if (this.status === 'paused') this.setPaused(false);
    }

    setSpeedMultiplier(multiplier) {
      this.speedMultiplier = Number(multiplier) >= 2 ? 2 : 1;
      this._emitStateChange();
      return this.speedMultiplier;
    }

    toggleSpeed() {
      return this.setSpeedMultiplier(this.speedMultiplier === 2 ? 1 : 2);
    }

    selectWorker(workerId) {
      if (this.status !== 'playing') return null;
      const w = this.workerManager ? this.workerManager.getById(workerId) : null;
      this.selectedWorkerId = w ? w.id : null;
      if (w && this.audio) this.audio.playClick();
      this._emitStateChange();
      return w;
    }

    selectTask(taskId) {
      if (this.status !== 'playing') return null;
      const t = this.taskManager ? this.taskManager.getById(taskId) : null;
      if (!t) return null;
      this.selectedTaskId = t.id;
      if (this.audio) this.audio.playClick();

      // If a worker is currently selected, attempt assignment directly!
      if (this.selectedWorkerId) {
        const res = this.assignWorkerToTask(this.selectedWorkerId, t.id);
        if (res.ok) {
          this.selectedWorkerId = null;
        }
      }
      this._emitStateChange();
      return t;
    }

    selectMaterial(materialType) {
      if (this.status !== 'playing') return;
      if (!Resources.MATERIAL_TYPES.includes(materialType)) return;
      this.selectedMaterial = materialType;

      // If a task is selected, immediately try allocating 1 batch (up to remaining needed)
      if (this.selectedTaskId) {
        this.allocateMaterialToSelectedTask(materialType);
      } else if (this.audio) {
        this.audio.playClick();
      }
      this._emitStateChange();
    }

    assignWorkerToTask(workerId, taskId) {
      if (this.status !== 'playing') return { ok: false, reason: 'Game not active.' };
      const task = this.taskManager.getById(taskId);
      const res = this.workerManager.assignWorker(workerId, task, 0, true);
      if (res.ok) {
        if (this.audio) this.audio.playWorkerAssign();
        this._spawnFloatingText(task.x, task.y - 44, `${res.worker.name} → ${task.name}`, '#F5B700');
        if (this.levelId === 1 && this.tutorialIndex === 0) {
          this.tutorialIndex = 1;
        }
        this._notify(`${res.worker.name} assigned to ${task.name}`, 'info');
      } else {
        if (this.audio) this.audio.playError();
        this._notify(res.reason, 'error');
      }
      this._emitStateChange();
      return res;
    }

    unassignWorker(workerId) {
      if (this.status !== 'playing' || !this.workerManager) return false;
      const oldTask = this.workerManager.unassignWorker(workerId);
      if (oldTask) {
        if (this.audio) this.audio.playClick();
        this._emitStateChange();
        return true;
      }
      return false;
    }

    allocateMaterialToSelectedTask(type, amount = null) {
      if (this.status !== 'playing' || !this.selectedTaskId) {
        return { ok: false, reason: 'Select a construction task first.' };
      }
      const task = this.taskManager.getById(this.selectedTaskId);
      const res = this.resourceManager.allocateMaterialToTask(task, type, amount);
      if (res.ok) {
        if (this.audio) this.audio.playMaterialAllocate();
        const meta = Resources.MATERIAL_META[type];
        this._spawnFloatingText(task.x, task.y - 26, `+${res.allocated} ${meta.short}`, '#57D9A3');
        if (this.levelId === 1 && this.tutorialIndex === 1 && task.hasAllMaterials()) {
          this.tutorialIndex = 2;
        }
        if (res.partial) this._notify(res.reason, 'info');
      } else {
        if (this.audio) this.audio.playError();
        this._notify(res.reason, 'error');
      }
      this._emitStateChange();
      return res;
    }

    allocateAllForTask(taskId, requireFull = false) {
      if (this.status !== 'playing') return { ok: false, reason: 'Game not active.' };
      const task = this.taskManager.getById(taskId || this.selectedTaskId);
      if (!task) return { ok: false, reason: 'Select a task first.' };
      const res = this.resourceManager.allocateAllForTask(task, requireFull);
      if (res.allocatedAny) {
        if (this.audio) this.audio.playMaterialAllocate();
        this._spawnFloatingText(task.x, task.y - 30, 'Materials Supplied!', '#57D9A3');
        if (this.levelId === 1 && this.tutorialIndex === 1 && task.hasAllMaterials()) {
          this.tutorialIndex = 2;
        }
        if (!res.ok && res.reason) this._notify(res.reason, 'info');
        else this._notify(`Materials allocated to ${task.name}`, 'success');
      } else {
        if (this.audio) this.audio.playError();
        this._notify(res.reason || 'Cannot allocate materials.', 'error');
      }
      this._emitStateChange();
      return res;
    }

    reclaimTaskMaterials(taskId) {
      if (this.status !== 'playing') return { ok: false };
      const task = this.taskManager.getById(taskId);
      const res = this.resourceManager.reclaimFromTask(task);
      if (res.ok) {
        if (this.audio) this.audio.playMaterialAllocate();
        this._notify(`Reclaimed ${res.recovered} materials (${res.wasted} wasted)`, 'info');
      } else {
        if (this.audio) this.audio.playError();
        this._notify('Cannot reclaim materials after construction begins.', 'error');
      }
      this._emitStateChange();
      return res;
    }

    activateEquipment(eqId) {
      if (this.status !== 'playing') return false;
      const eq = this.equipment.find((e) => e.id === eqId);
      if (!eq) return false;
      if (eq.cooldown > 0 && !eq.engaged) {
        if (this.audio) this.audio.playError();
        this._notify(`${eq.label} cooling down (${Math.ceil(eq.cooldown)}s)`, 'info');
        return false;
      }

      if (eq.kind === 'gate') {
        eq.engaged = !eq.engaged;
        eq.timer = eq.engaged ? eq.duration || 7 : 0;
        if (this.audio) this.audio.playClick();
        this._notify(eq.engaged ? `${eq.label}: Traffic HELD` : `${eq.label}: Traffic OPEN`, 'info');
      } else if (eq.kind === 'mixer' || eq.kind === 'crane_boost') {
        if (eq.engaged) return false;
        eq.engaged = true;
        eq.timer = eq.boostDuration || 10;
        if (this.audio) this.audio.playMachineryMove();
        this._spawnFloatingText(eq.x + eq.width / 2, eq.y - 10, 'BOOST ACTIVE!', '#F5B700');
        this._notify(`${eq.label} boosting work speed +35%!`, 'success');
      }
      this._emitStateChange();
      return true;
    }

    /**
     * Handles canvas pointer clicks/taps (workers, tasks, arrived delivery trucks, equipment, depots).
     */
    handleCanvasClick(x, y, isTouch = false) {
      if (this.status !== 'playing') return;
      this.cursor.x = x;
      this.cursor.y = y;

      if (!this.headless) {
        this.tapRipples.push({ x, y, life: 0.35, maxLife: 0.35 });
      }

      // 0. Check sky minimap toggle area
      if (x >= 300 && x <= 420 && y >= 4 && y <= 66) {
        this.showMinimap = !this.showMinimap;
        if (this.audio) this.audio.playClick();
        this._emitStateChange();
        return;
      }

      const pad = isTouch ? 12 : 4;

      // 1. Check arrived delivery trucks first
      for (const del of this.resourceManager.deliveries) {
        if (del.status === 'arriving' || del.status === 'at_depot') {
          if (Math.abs(x - del.x) <= 56 + pad && Math.abs(y - del.y) <= 32 + pad) {
            const res = this.resourceManager.unloadDeliveryNow(del.id);
            if (res.ok) {
              this.score += 50;
              if (this.audio) this.audio.playMaterialAllocate();
              this._spawnFloatingText(del.x, del.y - 28, `+${res.amount} Unloaded! +50`, '#57D9A3');
              this._notify(`${del.label} unloaded (+${res.amount} materials)!`, 'success');
              this._emitStateChange();
              return;
            }
          }
        }
      }

      // 2. Check interactive equipment
      for (const eq of this.equipment) {
        if (
          x >= eq.x - pad &&
          x <= eq.x + eq.width + pad &&
          y >= eq.y - pad &&
          y <= eq.y + eq.height + pad
        ) {
          this.activateEquipment(eq.id);
          return;
        }
      }

      // 3. Check workers (choose closest within touch-friendly radius)
      let closestWorker = null;
      let closestDist = Infinity;
      for (const w of this.workerManager.workers) {
        const d = Math.hypot(x - w.x, y - w.y);
        const hitR = w.radius + (isTouch ? 24 : 12);
        if (d <= hitR && d < closestDist) {
          closestDist = d;
          closestWorker = w;
        }
      }
      if (closestWorker) {
        if (this.selectedWorkerId === closestWorker.id) {
          this.selectedWorkerId = null;
        } else {
          this.selectWorker(closestWorker.id);
        }
        this._emitStateChange();
        return;
      }

      // 4. Check tasks (including 22px header label strip)
      for (const t of this.taskManager.tasks) {
        const rect = t.getRect();
        const taskPad = isTouch ? 6 : 2;
        if (
          x >= rect.x - taskPad &&
          x <= rect.x + rect.width + taskPad &&
          y >= rect.y - 22 - taskPad &&
          y <= rect.y + rect.height + taskPad
        ) {
          const hadWorkerSelected = Boolean(this.selectedWorkerId);
          const prevTask = this.selectedTaskId;
          this.selectTask(t.id);
          // If clicking an already-selected unlocked task with no worker selected, allocate missing materials
          if (!hadWorkerSelected && !this.selectedWorkerId && prevTask === t.id && !t.hasAllMaterials()) {
            this.allocateAllForTask(t.id, false);
          }
          return;
        }
      }

      // 5. Check material depots (allocates selected material or all to selected task)
      for (const dep of this.levelConfig.depots || []) {
        if (
          x >= dep.x - pad &&
          x <= dep.x + dep.width + pad &&
          y >= dep.y - pad &&
          y <= dep.y + dep.height + pad
        ) {
          if (this.selectedTaskId) {
            this.allocateAllForTask(this.selectedTaskId, false);
          } else {
            this._notify('Select a task first to allocate materials from depot.', 'info');
          }
          return;
        }
      }

      // Clicked empty yard -> clear selected worker
      if (this.selectedWorkerId) {
        this.selectedWorkerId = null;
        this._emitStateChange();
      }
    }

    handleRightClick(x, y) {
      if (this.status !== 'playing') return;
      for (const w of this.workerManager.workers) {
        if (Math.hypot(x - w.x, y - w.y) <= w.radius + 20) {
          if (this.unassignWorker(w.id)) {
            this._notify(`${w.name} unassigned`, 'info');
          }
          return;
        }
      }
      this.selectedWorkerId = null;
      this._emitStateChange();
    }

    /**
     * Keyboard Space / E actions at current cursor position.
     */
    triggerKeyboardAction(actionType) {
      if (this.status !== 'playing') return;
      this.cursor.active = true;
      if (actionType === 'select') {
        this.handleCanvasClick(this.cursor.x, this.cursor.y);
      } else if (actionType === 'interact') {
        // Check truck / equipment under cursor first, else allocate materials to selected/hovered task
        for (const del of this.resourceManager.deliveries) {
          if (
            (del.status === 'arriving' || del.status === 'at_depot') &&
            Math.hypot(this.cursor.x - del.x, this.cursor.y - del.y) <= 80
          ) {
            const res = this.resourceManager.unloadDeliveryNow(del.id);
            if (res.ok) {
              this.score += 50;
              if (this.audio) this.audio.playMaterialAllocate();
              this._notify(`${del.label} unloaded!`, 'success');
              this._emitStateChange();
              return;
            }
          }
        }
        for (const eq of this.equipment) {
          if (
            this.cursor.x >= eq.x - 16 &&
            this.cursor.x <= eq.x + eq.width + 16 &&
            this.cursor.y >= eq.y - 16 &&
            this.cursor.y <= eq.y + eq.height + 16
          ) {
            this.activateEquipment(eq.id);
            return;
          }
        }
        // Check task under cursor
        for (const t of this.taskManager.tasks) {
          const r = t.getRect();
          if (
            this.cursor.x >= r.x &&
            this.cursor.x <= r.x + r.width &&
            this.cursor.y >= r.y &&
            this.cursor.y <= r.y + r.height
          ) {
            this.selectedTaskId = t.id;
            this.allocateAllForTask(t.id, false);
            return;
          }
        }
        if (this.selectedTaskId) {
          this.allocateAllForTask(this.selectedTaskId, false);
        }
      }
    }

    /**
     * Main simulation step. Safe to run in headless Node.js tests.
     */
    step(dt) {
      if (this.status !== 'playing') return;
      const safeDt = Math.min(0.1, Math.max(0, dt));

      // Keyboard cursor movement stays at 1x responsiveness
      let kx = 0;
      let ky = 0;
      if (this.keysDown['ArrowLeft'] || this.keysDown['KeyA']) kx -= 1;
      if (this.keysDown['ArrowRight'] || this.keysDown['KeyD']) kx += 1;
      if (this.keysDown['ArrowUp'] || this.keysDown['KeyW']) ky -= 1;
      if (this.keysDown['ArrowDown'] || this.keysDown['KeyS']) ky += 1;
      if (kx !== 0 || ky !== 0) {
        this.cursor.active = true;
        const norm = Math.hypot(kx, ky);
        this.cursor.x = Collision.clamp(this.cursor.x + (kx / norm) * 340 * safeDt, 25, this.width - 25);
        this.cursor.y = Collision.clamp(this.cursor.y + (ky / norm) * 340 * safeDt, 85, this.height - 25);
      }

      const subSteps = this.speedMultiplier === 2 ? 2 : 1;
      for (let s = 0; s < subSteps; s++) {
        if (this.status !== 'playing') break;
        this._stepSimulation(safeDt);
      }
    }

    _stepSimulation(safeDt) {
      this.elapsedTime += safeDt;

      // Equipment timers & active speed boosts (storm slows unboosted work by 10%)
      const isStorm = this.levelConfig && this.levelConfig.theme === 'storm';
      this.equipmentBoosts = isStorm
        ? { foundation: 0.9, concrete: 0.9, steel: 0.9, bricks: 0.9, walls: 0.9, roof: 0.9 }
        : {};
      for (const eq of this.equipment) {
        if (eq.engaged) {
          eq.timer -= safeDt;
          if (eq.kind === 'mixer' || eq.kind === 'crane_boost') {
            eq.spinAngle += safeDt * 6;
            for (const t of eq.boostTypes || []) {
              this.equipmentBoosts[t] = 1.35;
            }
          }
          if (eq.timer <= 0) {
            eq.engaged = false;
            eq.timer = 0;
            eq.cooldown = eq.kind === 'gate' ? 5 : 8;
          }
        } else if (eq.cooldown > 0) {
          eq.cooldown = Math.max(0, eq.cooldown - safeDt);
        }
      }

      // Cranes idle gentle swing
      for (let i = 0; i < this.craneAngles.length; i++) {
        this.craneAngles[i] += safeDt * 0.28 * (i % 2 === 0 ? 1 : -1);
      }

      // Update deliveries and shortage events
      this.resourceManager.update(safeDt, this.elapsedTime, {
        onTruckArrive: (del) => {
          if (this.audio) this.audio.playTruckArrival();
          this._notify(`${del.label} arriving at depot!`, 'info');
          this._spawnFloatingText(140, del.y - 30, `${del.label} Arrived!`, '#8CD3FF');
        },
        onDeliveryComplete: (del, amt) => {
          if (this.audio) this.audio.playMaterialAllocate();
          this._notify(`${del.label} unloaded +${amt} materials`, 'success');
        },
        onShortage: (ev, lost) => {
          if (this.audio) this.audio.playDeadlineWarning();
          this._notify(ev.message, 'error');
          this._spawnFloatingText(160, 440, `-${lost} ${ev.material.toUpperCase()}!`, '#FF8A8C');
        },
      });

      // Update moving vehicles / blockers
      for (const blocker of this.movingBlockers) {
        blocker.update(safeDt, this.elapsedTime, this.gatesById);
      }

      // Update workers (movement + collision resolution)
      for (const worker of this.workerManager.workers) {
        const assignedTask = worker.assignedTaskId
          ? this.taskManager.getById(worker.assignedTaskId)
          : null;
        worker.update(safeDt, this.staticObstacles, this.movingBlockers, this.bounds, assignedTask);

        // Emit sparks/dust while working
        if (worker.state === 'working' && !this.headless && Math.random() < safeDt * 5) {
          this.particles.push({
            x: worker.x + (Math.random() - 0.5) * 18,
            y: worker.y - 6 + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * 32,
            vy: -18 - Math.random() * 24,
            life: 0.45,
            maxLife: 0.45,
            color: assignedTask && assignedTask.type === 'steel' ? '#FFE066' : '#E4E7EB',
            size: 3,
          });
        }
      }

      // Update tasks
      this.taskManager.update(
        safeDt,
        this.elapsedTime,
        this.workerManager,
        this.movingBlockers,
        this.equipmentBoosts,
        {
          onTaskUnlocked: (task) => {
            this._notify(`${task.name} unlocked!`, 'info');
            this._spawnFloatingText(task.x, task.y - 45, 'UNLOCKED!', '#8CD3FF');
          },
          onConstructionTick: () => {
            if (this.audio) this.audio.playConstructionActivity();
          },
          onDeadlineWarning: (task, rem) => {
            if (this.audio) this.audio.playDeadlineWarning();
            this._notify(`Deadline warning: ${task.name} (${Math.ceil(rem)}s left!)`, 'error');
          },
          onTaskCompleted: (task) => {
            let bonus = 0;
            if (task.deadline !== null) {
              const saved = Math.max(0, task.deadline - this.elapsedTime);
              bonus = Math.round(saved * 4);
            }
            const totalGain = task.points + bonus;
            this.score += totalGain;
            if (this.audio) this.audio.playTaskComplete();
            this._spawnFloatingText(task.x, task.y - 36, `+${totalGain} COMPLETE!`, '#57D9A3');
            this._notify(`${task.name} completed! (+${totalGain} pts)`, 'success');

            // Celebration burst
            if (!this.headless) {
              for (let i = 0; i < 16; i++) {
                const ang = (Math.PI * 2 * i) / 16;
                this.particles.push({
                  x: task.x,
                  y: task.y,
                  vx: Math.cos(ang) * (50 + Math.random() * 65),
                  vy: Math.sin(ang) * (45 + Math.random() * 55),
                  life: 0.75,
                  maxLife: 0.75,
                  color: i % 2 === 0 ? '#F5B700' : '#57D9A3',
                  size: 4,
                });
              }
            }
          },
          onTaskFailed: (task) => {
            this._triggerGameOver(`Deadline missed for "${task.name}"!`);
          },
        }
      );

      // Update particles & floating text
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.life -= safeDt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y -= 24 * safeDt;
        ft.life -= safeDt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
      for (let i = this.tapRipples.length - 1; i >= 0; i--) {
        const rp = this.tapRipples[i];
        rp.life -= safeDt;
        if (rp.life <= 0) this.tapRipples.splice(i, 1);
      }

      if (this.status !== 'playing') return;

      // Check master countdown timer
      if (this.timeLimit !== null) {
        const remaining = this.timeLimit - this.elapsedTime;
        if (!this._timerWarningEmitted && remaining <= 20 && remaining > 0) {
          this._timerWarningEmitted = true;
          if (this.audio) this.audio.playDeadlineWarning();
          this._notify('20 seconds remaining on site clock!', 'error');
        }
        if (remaining <= 0) {
          this._triggerGameOver('Master project countdown expired before completion.');
          return;
        }
      }

      // Check level victory
      if (this.taskManager.areAllCompleted()) {
        this._triggerVictory();
      }
    }

    _triggerVictory() {
      this.status = 'victory';
      const wSummary = this.workerManager.getSummary();
      const efficiency = this.resourceManager.getEfficiencyScore(this.taskManager.tasks.length, 0);
      const timeBonus =
        this.timeLimit !== null
          ? Math.max(0, Math.round((this.timeLimit - this.elapsedTime) * 6))
          : Math.max(50, Math.round(400 - this.elapsedTime * 3));
      const efficiencyBonus = Math.round(efficiency * 3);
      this.score += timeBonus + efficiencyBonus;

      const tier = RATING_TIERS.find((r) => this.score >= r.minScore) || RATING_TIERS[RATING_TIERS.length - 1];

      this.victoryStats = {
        levelId: this.levelId,
        levelTitle: this.levelConfig.title,
        tasksCompleted: this.taskManager.tasks.length,
        totalTasks: this.taskManager.tasks.length,
        timeTaken: Math.round(this.elapsedTime),
        workersUtilized: wSummary.utilized,
        totalWorkers: wSummary.total,
        materialsConsumed: this.resourceManager.consumedTotal,
        wastedMaterials: this.resourceManager.wastedTotal,
        efficiency,
        finalScore: this.score,
        rating: tier.grade,
        ratingLabel: tier.label,
        ratingSub: tier.sub,
      };

      if (this.audio) {
        if (typeof this.audio.stopAmbient === 'function') this.audio.stopAmbient();
        this.audio.playLevelVictory();
      }
      if (this.callbacks.onVictory) this.callbacks.onVictory(this.victoryStats);
      this._emitStateChange();
    }

    _triggerGameOver(reason) {
      if (this.status === 'gameover' || this.status === 'victory') return;
      this.status = 'gameover';

      const incomplete = this.taskManager.getIncompleteTasks().map((t) => t.name);
      const inv = this.resourceManager.getAllInventory();
      const missingSummary = [];
      for (const t of this.taskManager.getIncompleteTasks()) {
        const miss = t.getMissingMaterials();
        for (const [mat, qty] of Object.entries(miss)) {
          if ((inv[mat] || 0) < qty) {
            missingSummary.push(`${t.name}: needed ${qty} ${mat} (stock ${inv[mat] || 0})`);
          }
        }
      }

      this.failureInfo = {
        reason,
        missedTasks: incomplete,
        shortageReport:
          missingSummary.length > 0
            ? missingSummary.join('; ')
            : `Remaining stock — Bricks: ${inv.bricks}, Cement: ${inv.cement}, Steel: ${inv.steel}, Planks: ${inv.planks}`,
      };

      if (this.audio) {
        if (typeof this.audio.stopAmbient === 'function') this.audio.stopAmbient();
        this.audio.playGameFailure();
      }
      if (this.callbacks.onGameOver) this.callbacks.onGameOver(this.failureInfo);
      this._emitStateChange();
    }

    _spawnFloatingText(x, y, text, color = '#FFFFFF') {
      if (this.headless) return;
      this.floatingTexts.push({ x, y, text, color, life: 1.3 });
    }

    _notify(message, kind = 'info') {
      if (this.callbacks.onToast) {
        this.callbacks.onToast(message, kind);
      }
    }

    _emitStateChange() {
      if (this.callbacks.onStateChange) {
        this.callbacks.onStateChange(this.getSnapshot());
      }
    }

    getRoutePreviewData() {
      const workerRoutes = [];
      if (this.workerManager) {
        for (const w of this.workerManager.workers) {
          if (w.assignedTaskId || w.state === 'moving' || w.state === 'blocked') {
            if (Math.hypot(w.targetX - w.x, w.targetY - w.y) > 20) {
              workerRoutes.push({
                id: w.id,
                fromX: w.x,
                fromY: w.y,
                toX: w.targetX,
                toY: w.targetY,
                blocked: w.state === 'blocked',
                selected: w.id === this.selectedWorkerId,
              });
            }
          }
        }
      }

      const deliveryRoutes = [];
      if (this.resourceManager) {
        for (const del of this.resourceManager.deliveries) {
          if (del.status === 'arriving') {
            deliveryRoutes.push({
              id: del.id,
              label: del.label,
              status: del.status,
              fromX: Math.max(8, del.x),
              toX: del.targetX,
              y: del.y,
              eta: 0,
            });
          } else if (del.status === 'scheduled') {
            const rem = del.triggerTime - this.elapsedTime;
            if (rem >= 0 && rem <= 12) {
              deliveryRoutes.push({
                id: del.id,
                label: del.label,
                status: del.status,
                fromX: 8,
                toX: del.targetX,
                y: del.y,
                eta: Math.ceil(Math.max(0, Number(rem.toFixed(2)))),
              });
            }
          }
        }
      }

      return { workerRoutes, deliveryRoutes };
    }

    getHandsOnTutorialState() {
      if (!this.levelConfig || this.levelId !== 1) return null;

      const foundation = this.taskManager ? this.taskManager.getById('t1-foundation') : null;
      const bricks = this.taskManager ? this.taskManager.getById('t1-bricks') : null;
      const mixer = this.equipment ? this.equipment.find((e) => e.id === 'eq-mixer-1') : null;
      if (!foundation || !bricks) return null;

      const foundAssigned = this.workerManager.getAssignedToTask(foundation.id);

      // Phase 1: Foundation Preparation
      if (foundation.status !== 'completed') {
        if (foundAssigned.length === 0) {
          if (!this.selectedWorkerId) {
            const idleWorker =
              this.workerManager.workers.find((w) => !w.isAssigned()) ||
              this.workerManager.workers[0];
            return {
              step: 1,
              total: 5,
              tag: 'PRACTICE 1/5',
              message: `Click ${idleWorker ? idleWorker.name : 'a worker'} on the site map (or Crew Roster) to select them.`,
              canvasTarget: idleWorker
                ? { kind: 'worker', id: idleWorker.id, label: 'CLICK WORKER' }
                : null,
              uiHighlight: 'worker-chip',
              done: false,
            };
          }

          const selW = this.workerManager.getById(this.selectedWorkerId);
          return {
            step: 2,
            total: 5,
            tag: 'PRACTICE 2/5',
            message: `Now click Foundation Preparation to assign ${selW ? selW.name : 'the worker'}!`,
            canvasTarget: { kind: 'task', id: foundation.id, label: 'CLICK TO ASSIGN' },
            uiHighlight: 'assign-btn',
            done: false,
          };
        }

        if (!foundation.hasAllMaterials()) {
          return {
            step: 3,
            total: 5,
            tag: 'PRACTICE 3/5',
            message:
              'Click Foundation Preparation again (or "Allocate Materials" / press E) to supply Cement & Planks.',
            canvasTarget: { kind: 'task', id: foundation.id, label: 'SUPPLY MATERIALS' },
            uiHighlight: 'alloc-btn',
            done: false,
          };
        }

        if (mixer && !mixer.engaged && mixer.cooldown <= 0) {
          return {
            step: 4,
            total: 5,
            tag: 'PRACTICE 4/5',
            message:
              'Nice! Click the Cement Mixer below for a +35% speed boost while Foundation finishes.',
            canvasTarget: { kind: 'equipment', id: mixer.id, label: 'CLICK MIXER +35%' },
            uiHighlight: null,
            done: false,
          };
        }

        return {
          step: 4,
          total: 5,
          tag: 'PRACTICE 4/5',
          message: 'Building Foundation! Wait for completion to unlock Brick Laying.',
          canvasTarget: null,
          uiHighlight: null,
          done: false,
        };
      }

      // Phase 2: Brick Laying
      const bricksAssigned = this.workerManager.getAssignedToTask(bricks.id);
      if (!bricks.hasAllMaterials()) {
        return {
          step: 5,
          total: 5,
          tag: 'PRACTICE 5/5',
          message:
            'Brick Laying unlocked! Click Brick Laying (or "Allocate Materials") to supply Bricks & Cement.',
          canvasTarget: { kind: 'task', id: bricks.id, label: 'SUPPLY BRICKS' },
          uiHighlight: 'alloc-btn',
          done: false,
        };
      }

      if (bricksAssigned.length < bricks.requiredWorkers) {
        if (!this.selectedWorkerId) {
          const idle = this.workerManager.workers.find((w) => w.assignedTaskId !== bricks.id);
          return {
            step: 5,
            total: 5,
            tag: 'PRACTICE 5/5',
            message: `Select ${idle ? idle.name : 'an idle worker'} and assign both workers to Brick Laying!`,
            canvasTarget: idle
              ? { kind: 'worker', id: idle.id, label: 'SELECT WORKER' }
              : null,
            uiHighlight: 'worker-chip',
            done: false,
          };
        }

        return {
          step: 5,
          total: 5,
          tag: 'PRACTICE 5/5',
          message: 'Click Brick Laying to assign your selected worker!',
          canvasTarget: { kind: 'task', id: bricks.id, label: 'ASSIGN WORKER' },
          uiHighlight: 'assign-btn',
          done: false,
        };
      }

      return {
        step: 5,
        total: 5,
        tag: 'PRACTICE ✓',
        message: 'Great job! Both workers and materials are set — watch them complete the build!',
        canvasTarget: null,
        uiHighlight: null,
        done: true,
      };
    }

    getTutorialMessage() {
      const handsOn = this.getHandsOnTutorialState();
      if (handsOn) return handsOn.message;
      if (!this.levelConfig || !this.levelConfig.tutorialSteps) return null;
      const steps = this.levelConfig.tutorialSteps;
      if (steps.length === 0) return null;
      return steps[Math.min(this.tutorialIndex, steps.length - 1)];
    }

    getSnapshot() {
      if (!this.levelConfig) return null;
      const wSummary = this.workerManager.getSummary();
      const completedTasks = this.taskManager.tasks.filter((t) => t.status === 'completed').length;
      const nextDel = this.resourceManager.getNextScheduledDelivery(this.elapsedTime);
      const handsOnTutorial = this.getHandsOnTutorialState();

      return {
        levelId: this.levelId,
        levelTitle: this.levelConfig.title,
        status: this.status,
        elapsedTime: this.elapsedTime,
        timeRemaining: this.timeLimit !== null ? Math.max(0, this.timeLimit - this.elapsedTime) : null,
        overallProgress: this.taskManager.getOverallProgress(),
        score: this.score,
        efficiency: this.resourceManager.getEfficiencyScore(
          this.taskManager.tasks.length,
          this.taskManager.getFailedTasks().length
        ),
        workersSummary: { ...wSummary, completedTasks },
        workers: this.workerManager.workers,
        inventory: this.resourceManager.getAllInventory(),
        tasks: this.taskManager.tasks,
        nextDelivery: nextDel,
        selectedWorkerId: this.selectedWorkerId,
        selectedTaskId: this.selectedTaskId,
        selectedMaterial: this.selectedMaterial,
        speedMultiplier: this.speedMultiplier,
        handsOnTutorial,
        tutorialMessage: handsOnTutorial ? handsOnTutorial.message : this.getTutorialMessage(),
      };
    }

    // ==================== 2D CANVAS RENDERING ====================
    render(ctx) {
      if (!ctx || !this.levelConfig) return;

      ctx.clearRect(0, 0, this.width, this.height);

      this._drawEnvironment(ctx);
      this._drawDepots(ctx);
      this._drawRoads(ctx);
      this._drawStaticObstacles(ctx);
      this._drawEquipment(ctx);
      this._drawTasks(ctx);
      this._drawRoutesPreview(ctx);
      this._drawDeliveries(ctx);
      this._drawMovingBlockers(ctx);
      this._drawWorkers(ctx);
      this._drawCranes(ctx);
      this._drawWeatherOverlay(ctx);
      this._drawMinimap(ctx);
      this._drawTutorialBeacon(ctx);
      this._drawParticlesAndText(ctx);
      this._drawCursor(ctx);
    }

    _drawRoutesPreview(ctx) {
      const { workerRoutes, deliveryRoutes } = this.getRoutePreviewData();
      const now = Date.now();
      const dashOffset = -((now * 0.045) % 14);

      // Delivery convoy approach routes
      for (const route of deliveryRoutes) {
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = 5;
        ctx.setLineDash([10, 6]);
        ctx.lineDashOffset = dashOffset;
        ctx.beginPath();
        ctx.moveTo(route.fromX, route.y);
        ctx.lineTo(route.toX, route.y);
        ctx.stroke();

        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(route.fromX, route.y);
        ctx.lineTo(route.toX, route.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Depot stop marker
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.strokeRect(route.toX - 38, route.y - 18, 86, 36);

        // Directional chevron at target
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(route.toX - 4, route.y);
        ctx.lineTo(route.toX - 13, route.y - 6);
        ctx.lineTo(route.toX - 13, route.y + 6);
        ctx.closePath();
        ctx.fill();

        if (route.status === 'scheduled') {
          const text = `🚚 ${route.label} (${route.eta}s)`;
          ctx.font = 'bold 10px Segoe UI, sans-serif';
          const tw = ctx.measureText(text).width + 14;
          ctx.fillStyle = 'rgba(15, 39, 74, 0.92)';
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 1.5;
          ctx.fillRect(10, route.y - 28, tw, 18);
          ctx.strokeRect(10, route.y - 28, tw, 18);
          ctx.fillStyle = '#E0F2FE';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, 17, route.y - 19);
        }
        ctx.restore();
      }

      // Worker transit routes
      for (const route of workerRoutes) {
        ctx.save();
        const color = route.blocked
          ? '#FF6B6B'
          : route.selected
          ? '#FFE066'
          : 'rgba(245, 183, 0, 0.85)';

        ctx.strokeStyle = 'rgba(22, 30, 39, 0.45)';
        ctx.lineWidth = 4;
        ctx.setLineDash([7, 6]);
        ctx.lineDashOffset = dashOffset;
        ctx.beginPath();
        ctx.moveTo(route.fromX, route.fromY);
        ctx.lineTo(route.toX, route.toY);
        ctx.stroke();

        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(route.fromX, route.fromY);
        ctx.lineTo(route.toX, route.toY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Pulsing destination target ring + arrowhead
        const pulseR = 6 + 2 * Math.sin(now * 0.008);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(route.toX, route.toY, pulseR, 0, Math.PI * 2);
        ctx.stroke();

        const ang = Math.atan2(route.toY - route.fromY, route.toX - route.fromX);
        const ax = route.toX - Math.cos(ang) * 9;
        const ay = route.toY - Math.sin(ang) * 9;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(route.toX, route.toY);
        ctx.lineTo(ax - Math.cos(ang - 0.55) * 7, ay - Math.sin(ang - 0.55) * 7);
        ctx.lineTo(ax - Math.cos(ang + 0.55) * 7, ay - Math.sin(ang + 0.55) * 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    _drawMinimap(ctx) {
      const box = { x: 300, y: 5, w: 120, h: 60 };
      ctx.save();

      if (!this.showMinimap) {
        ctx.fillStyle = 'rgba(22, 30, 39, 0.82)';
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.5;
        ctx.fillRect(box.x + 18, box.y + 18, 84, 22);
        ctx.strokeRect(box.x + 18, box.y + 18, 84, 22);
        ctx.fillStyle = '#CBD2D9';
        ctx.font = 'bold 9px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('RADAR [M]', box.x + 60, box.y + 29);
        ctx.restore();
        return;
      }

      const yardTop = 74;
      const sx = box.w / this.width;
      const sy = box.h / (this.height - yardTop);
      const mapX = (wx) => box.x + wx * sx;
      const mapY = (wy) => box.y + Math.max(0, wy - yardTop) * sy;

      ctx.fillStyle = 'rgba(15, 23, 34, 0.86)';
      ctx.strokeStyle = this.levelConfig.theme === 'night' ? '#38BDF8' : '#F5B700';
      ctx.lineWidth = 1.5;
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.strokeRect(box.x, box.y, box.w, box.h);

      // Roads
      ctx.fillStyle = '#475569';
      for (const road of this.levelConfig.roads || []) {
        ctx.fillRect(mapX(road.x), mapY(road.y), Math.max(2, road.width * sx), Math.max(2, road.height * sy));
      }

      // Depots
      ctx.fillStyle = '#64748B';
      for (const dep of this.levelConfig.depots || []) {
        ctx.fillRect(mapX(dep.x), mapY(dep.y), Math.max(3, dep.width * sx), Math.max(3, dep.height * sy));
      }

      // Tasks
      for (const t of this.taskManager.tasks) {
        const r = t.getRect();
        ctx.fillStyle =
          t.status === 'completed'
            ? '#22A06B'
            : t.status === 'in_progress'
            ? '#F26419'
            : t.status === 'failed'
            ? '#D9383A'
            : t.status === 'locked'
            ? '#475569'
            : '#E4E7EB';
        ctx.fillRect(mapX(r.x), mapY(r.y), Math.max(4, r.width * sx), Math.max(4, r.height * sy));
      }

      // Moving blockers
      for (const b of this.movingBlockers) {
        if (!b.active) continue;
        ctx.fillStyle = '#FF6B6B';
        ctx.fillRect(mapX(b.x) - 2, mapY(b.y) - 2, 4, 4);
      }

      // Arriving deliveries
      for (const del of this.resourceManager.deliveries) {
        if (del.status === 'arriving' || del.status === 'at_depot') {
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(mapX(Math.max(0, del.x)) - 2.5, mapY(del.y) - 2, 5, 4);
        }
      }

      // Workers & short route line
      for (const w of this.workerManager.workers) {
        if (w.assignedTaskId) {
          ctx.strokeStyle = 'rgba(255, 224, 102, 0.55)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(mapX(w.x), mapY(w.y));
          ctx.lineTo(mapX(w.targetX), mapY(w.targetY));
          ctx.stroke();
        }
        ctx.fillStyle = w.state === 'blocked' ? '#FF6B6B' : '#FFE066';
        ctx.beginPath();
        ctx.arc(mapX(w.x), mapY(w.y), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.font = 'bold 7px Segoe UI, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('RADAR [M]', box.x + 4, box.y + 9);
      ctx.restore();
    }

    _drawTutorialBeacon(ctx) {
      if (this.status !== 'playing') return;
      const state = this.getHandsOnTutorialState();
      if (!state || !state.canvasTarget) return;

      const target = state.canvasTarget;
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.007);
      const bob = Math.sin(Date.now() * 0.008) * 4;

      let cx = 0;
      let topY = 0;

      ctx.save();
      ctx.strokeStyle = '#FFE066';
      ctx.lineWidth = 3 + pulse * 1.5;
      ctx.setLineDash([7, 5]);

      if (target.kind === 'worker') {
        const w = this.workerManager.getById(target.id);
        if (!w) {
          ctx.restore();
          return;
        }
        cx = w.x;
        topY = w.y - w.radius - 16;
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius + 10 + pulse * 5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (target.kind === 'task') {
        const t = this.taskManager.getById(target.id);
        if (!t) {
          ctx.restore();
          return;
        }
        const r = t.getRect();
        const pad = 5 + pulse * 4;
        cx = t.x;
        topY = r.y - 26;
        ctx.strokeRect(r.x - pad, r.y - 22 - pad, r.width + pad * 2, r.height + 22 + pad * 2);
      } else if (target.kind === 'equipment') {
        const eq = this.equipment.find((e) => e.id === target.id);
        if (!eq) {
          ctx.restore();
          return;
        }
        const pad = 5 + pulse * 4;
        cx = eq.x + eq.width / 2;
        topY = eq.y - 8;
        ctx.strokeRect(eq.x - pad, eq.y - pad, eq.width + pad * 2, eq.height + pad * 2);
      } else {
        ctx.restore();
        return;
      }

      ctx.setLineDash([]);

      // Floating callout pill + downward pointer arrow
      const label = target.label || 'HERE';
      ctx.font = 'bold 11px Segoe UI, sans-serif';
      const pillW = Math.max(96, ctx.measureText(label).width + 20);
      const pillH = 22;
      const py = Math.max(82, topY - 26 + bob);
      const px = Collision.clamp(cx - pillW / 2, 10, this.width - pillW - 10);

      ctx.fillStyle = '#F5B700';
      ctx.strokeStyle = '#161E27';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(px, py, pillW, pillH, 7);
      } else {
        ctx.rect(px, py, pillW, pillH);
      }
      ctx.fill();
      ctx.stroke();

      // Pointer triangle
      const arrowX = Collision.clamp(cx, px + 14, px + pillW - 14);
      ctx.beginPath();
      ctx.moveTo(arrowX - 6, py + pillH);
      ctx.lineTo(arrowX + 6, py + pillH);
      ctx.lineTo(arrowX, py + pillH + 7);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#161E27';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px + pillW / 2, py + pillH / 2 + 0.5);
      ctx.restore();
    }

    _drawWeatherOverlay(ctx) {
      if (!this.levelConfig || this.levelConfig.theme !== 'storm') return;
      ctx.save();
      const t = (Date.now() * 0.45) % 1000;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 68; i++) {
        const rx = ((i * 157 + t * 0.45) % (this.width + 60)) - 30;
        const ry = ((i * 97 + t * 1.15) % (this.height - 60)) + 50;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 7, ry + 18);
      }
      ctx.stroke();

      // Subtle storm indicator pill on top-left of yard
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.2;
      ctx.fillRect(190, 82, 102, 19);
      ctx.strokeRect(190, 82, 102, 19);
      ctx.fillStyle = '#BAE6FD';
      ctx.font = 'bold 9px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⛈ RAIN: -10% SPD', 241, 91.5);
      ctx.restore();
    }

    _drawEnvironment(ctx) {
      const theme = this.levelConfig ? this.levelConfig.theme : 'day';
      const isNight = theme === 'night';
      const isStorm = theme === 'storm';

      // Sky header strip
      const skyGrad = ctx.createLinearGradient(0, 0, 0, 74);
      if (isNight) {
        skyGrad.addColorStop(0, '#0B1320');
        skyGrad.addColorStop(1, '#1E2D42');
      } else if (isStorm) {
        skyGrad.addColorStop(0, '#263646');
        skyGrad.addColorStop(1, '#4C6378');
      } else {
        skyGrad.addColorStop(0, '#4FA3D1');
        skyGrad.addColorStop(1, '#98D4F5');
      }
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, this.width, 74);

      if (isNight) {
        // Stars & glowing moon
        ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
        const stars = [
          [75, 16], [140, 28], [310, 14], [420, 32], [515, 18],
          [690, 22], [785, 15], [895, 26], [1025, 18],
        ];
        for (const [sx, sy] of stars) {
          ctx.fillRect(sx, sy, 2, 2);
        }
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.arc(980, 32, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#142032';
        ctx.beginPath();
        ctx.arc(987, 28, 13, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Sun (hidden during storm) & clouds
        if (!isStorm) {
          ctx.fillStyle = '#FFE066';
          ctx.beginPath();
          ctx.arc(980, 34, 20, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = isStorm ? 'rgba(51, 65, 85, 0.88)' : 'rgba(255,255,255,0.82)';
        const drawCloud = (cx, cy, s) => {
          ctx.beginPath();
          ctx.arc(cx, cy, 13 * s, 0, Math.PI * 2);
          ctx.arc(cx + 14 * s, cy - 4 * s, 16 * s, 0, Math.PI * 2);
          ctx.arc(cx + 30 * s, cy, 12 * s, 0, Math.PI * 2);
          ctx.fill();
        };
        drawCloud(130, 34, 1.0);
        drawCloud(460, 26, 0.85);
        drawCloud(740, 38, 1.1);
        if (isStorm) {
          drawCloud(945, 28, 1.15);
        }
      }

      // Distant city silhouette
      ctx.fillStyle = isNight ? '#16202C' : isStorm ? '#334155' : '#52606D';
      const skyline = [
        [210, 42, 34, 32],
        [250, 30, 28, 44],
        [560, 38, 42, 36],
        [610, 24, 30, 50],
        [830, 34, 38, 40],
      ];
      for (const [sx, sy, sw, sh] of skyline) {
        ctx.fillRect(sx, sy, sw, sh);
        if (isNight) {
          ctx.fillStyle = '#F5B700';
          for (let wy = sy + 6; wy < sy + sh - 6; wy += 9) {
            for (let wx = sx + 6; wx < sx + sw - 6; wx += 10) {
              if ((wx + wy) % 3 !== 0) ctx.fillRect(wx, wy, 4, 4);
            }
          }
          ctx.fillStyle = '#16202C';
        }
      }

      // Main sandy/concrete construction yard ground
      ctx.fillStyle = isNight ? '#5C6670' : isStorm ? '#7F8C96' : '#D9C5A0';
      ctx.fillRect(0, 74, this.width, this.height - 74);

      // Subtle grid / gravel pad texture
      ctx.fillStyle = isNight || isStorm ? 'rgba(20, 28, 38, 0.22)' : 'rgba(130, 108, 74, 0.14)';
      for (let gx = 40; gx < this.width; gx += 65) {
        for (let gy = 98; gy < this.height; gy += 55) {
          ctx.fillRect(gx + ((gy % 110) * 0.15), gy, 6, 3);
        }
      }

      // Concrete work pad under main build area
      ctx.fillStyle = isNight ? '#7B8794' : isStorm ? '#95A2AD' : '#B8C2CC';
      ctx.fillRect(365, 96, 655, 495);
      ctx.strokeStyle = isNight || isStorm ? '#3E4C59' : '#7B8794';
      ctx.lineWidth = 2;
      ctx.strokeRect(365, 96, 655, 495);

      if (isStorm) {
        // Rain puddles on yard
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        const puddles = [
          [420, 240, 28, 11],
          [715, 225, 34, 12],
          [605, 455, 30, 10],
          [890, 345, 24, 9],
        ];
        for (const [px, py, rx, ry] of puddles) {
          ctx.beginPath();
          ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (isNight) {
        // Warm floodlight glow pools over work zones
        const lights = [
          [472, 200],
          [822, 200],
          [660, 495],
        ];
        for (const [lx, ly] of lights) {
          const glow = ctx.createRadialGradient(lx, ly, 16, lx, ly, 170);
          glow.addColorStop(0, 'rgba(255, 232, 153, 0.24)');
          glow.addColorStop(1, 'rgba(255, 232, 153, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(lx - 170, ly - 170, 340, 340);
        }
      }

      // Site Safety Perimeter Fence along top
      ctx.fillStyle = '#F5B700';
      ctx.fillRect(0, 68, this.width, 10);
      ctx.fillStyle = '#1F2933';
      for (let fx = 0; fx < this.width; fx += 36) {
        ctx.fillRect(fx, 68, 18, 10);
      }

      // Worker Staging Area on left
      ctx.fillStyle = isNight ? '#9AA5B1' : '#CBD2D9';
      ctx.strokeStyle = '#3E4C59';
      ctx.lineWidth = 2;
      ctx.fillRect(36, 98, 140, 295);
      ctx.strokeRect(36, 98, 140, 295);

      ctx.fillStyle = '#1F2933';
      ctx.font = 'bold 11px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CREW STAGING', 106, 114);
    }

    _drawDepots(ctx) {
      for (const dep of this.levelConfig.depots || []) {
        ctx.save();
        ctx.fillStyle = '#9AA5B1';
        ctx.strokeStyle = '#323F4B';
        ctx.lineWidth = 2.5;
        ctx.fillRect(dep.x, dep.y, dep.width, dep.height);
        ctx.strokeRect(dep.x, dep.y, dep.width, dep.height);

        // Header label
        ctx.fillStyle = '#1F2933';
        ctx.fillRect(dep.x, dep.y, dep.width, 22);
        ctx.fillStyle = '#F5B700';
        ctx.font = 'bold 11px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(dep.label.toUpperCase(), dep.x + dep.width / 2, dep.y + 15);

        // Visual stacked material piles proportional to inventory
        const inv = this.resourceManager.inventory;
        const baseY = dep.y + 42;
        if (dep.width >= 150) {
          this._drawMaterialPile(ctx, dep.x + 18, baseY, 'bricks', inv.bricks);
          this._drawMaterialPile(ctx, dep.x + 64, baseY, 'cement', inv.cement);
          this._drawMaterialPile(ctx, dep.x + 110, baseY, 'steel', inv.steel);
          this._drawMaterialPile(ctx, dep.x + 156, baseY, 'planks', inv.planks);
        } else {
          this._drawMaterialPile(ctx, dep.x + 16, baseY, 'bricks', inv.bricks);
          this._drawMaterialPile(ctx, dep.x + 56, baseY, 'steel', inv.steel);
        }
        ctx.restore();
      }
    }

    _drawMaterialPile(ctx, x, y, type, count) {
      const layers = Math.min(4, Math.ceil(count / 10));
      const meta = Resources.MATERIAL_META[type];
      if (layers === 0) {
        ctx.strokeStyle = 'rgba(217,56,58,0.7)';
        ctx.strokeRect(x, y + 20, 32, 18);
      } else {
        for (let i = 0; i < layers; i++) {
          ctx.fillStyle = meta.color;
          ctx.strokeStyle = '#1F2933';
          ctx.lineWidth = 1.5;
          ctx.fillRect(x, y + 26 - i * 7, 32, 9);
          ctx.strokeRect(x, y + 26 - i * 7, 32, 9);
        }
      }
      ctx.fillStyle = '#1F2933';
      ctx.font = 'bold 10px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${meta.short}:${count}`, x + 16, y + 52);
    }

    _drawRoads(ctx) {
      for (const road of this.levelConfig.roads || []) {
        ctx.fillStyle = '#3E4C59';
        ctx.fillRect(road.x, road.y, road.width, road.height);
        ctx.strokeStyle = '#F5B700';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        if (road.orientation === 'vertical') {
          ctx.moveTo(road.x + road.width / 2, road.y + 6);
          ctx.lineTo(road.x + road.width / 2, road.y + road.height - 6);
        } else {
          ctx.moveTo(road.x + 6, road.y + road.height / 2);
          ctx.lineTo(road.x + road.width - 6, road.y + road.height / 2);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    _drawStaticObstacles(ctx) {
      for (const obs of this.staticObstacles) {
        ctx.save();
        if (obs.kind === 'pipes') {
          ctx.fillStyle = '#616E7C';
          ctx.strokeStyle = '#1F2933';
          ctx.lineWidth = 2;
          ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
          ctx.strokeRect(obs.x, obs.y, obs.width, obs.height);
          // Pipe rings
          ctx.fillStyle = '#9AA5B1';
          for (let py = obs.y + 12; py < obs.y + obs.height - 8; py += 18) {
            ctx.fillRect(obs.x + 4, py, obs.width - 8, 10);
          }
        } else {
          // Hazard barrier
          ctx.fillStyle = '#F26419';
          ctx.strokeStyle = '#1F2933';
          ctx.lineWidth = 2;
          ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
          ctx.strokeRect(obs.x, obs.y, obs.width, obs.height);
          ctx.fillStyle = '#FFFFFF';
          for (let sy = obs.y + 8; sy < obs.y + obs.height - 10; sy += 22) {
            ctx.fillRect(obs.x + 4, sy, obs.width - 8, 8);
          }
        }
        ctx.restore();
      }
    }

    _drawEquipment(ctx) {
      for (const eq of this.equipment) {
        ctx.save();
        const cx = eq.x + eq.width / 2;
        const cy = eq.y + eq.height / 2;

        if (eq.kind === 'gate') {
          ctx.fillStyle = eq.engaged ? '#D9383A' : '#22A06B';
          ctx.strokeStyle = '#1F2933';
          ctx.lineWidth = 2;
          ctx.fillRect(eq.x, eq.y, eq.width, eq.height);
          ctx.strokeRect(eq.x, eq.y, eq.width, eq.height);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 10px Segoe UI, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(eq.engaged ? 'STOP' : 'GO', cx, cy + 3);
        } else {
          // Mixer or crane boost control station
          ctx.fillStyle = eq.engaged ? '#F5B700' : '#1D6FA5';
          ctx.strokeStyle = '#1F2933';
          ctx.lineWidth = 2;
          ctx.fillRect(eq.x, eq.y, eq.width, eq.height);
          ctx.strokeRect(eq.x, eq.y, eq.width, eq.height);

          // Spinning drum icon
          ctx.translate(cx, cy - 2);
          ctx.rotate(eq.spinAngle || 0);
          ctx.fillStyle = '#F26419';
          ctx.fillRect(-10, -8, 20, 16);
          ctx.strokeRect(-10, -8, 20, 16);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }

        // Caption below equipment
        ctx.fillStyle = '#1F2933';
        ctx.font = 'bold 10px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        const suffix = eq.engaged ? ` (${Math.ceil(eq.timer)}s)` : eq.cooldown > 0 ? ` [${Math.ceil(eq.cooldown)}s]` : '';
        ctx.fillText(`${eq.label}${suffix}`, cx, eq.y + eq.height + 12);
        ctx.restore();
      }
    }

    _drawTasks(ctx) {
      for (const task of this.taskManager.tasks) {
        const rect = task.getRect();
        const isSelected = task.id === this.selectedTaskId;

        ctx.save();

        // Base lot pad
        ctx.fillStyle =
          task.status === 'completed'
            ? '#D1FAE5'
            : task.status === 'locked'
            ? '#9AA5B1'
            : task.status === 'failed'
            ? '#FAD2D2'
            : '#E4E7EB';
        ctx.fillRect(rect.x, rect.y, rect.width, rect.height);

        // Architectural progress drawing inside task zone
        this._drawTaskConstructionVisual(ctx, task, rect);

        // Border highlight
        ctx.lineWidth = isSelected ? 4 : 2;
        ctx.strokeStyle = isSelected
          ? '#F5B700'
          : task.status === 'completed'
          ? '#22A06B'
          : task.status === 'in_progress'
          ? '#F26419'
          : task.status === 'failed'
          ? '#D9383A'
          : '#3E4C59';
        ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

        // Top task header strip
        ctx.fillStyle = isSelected ? '#F5B700' : '#1F2933';
        ctx.fillRect(rect.x, rect.y - 22, rect.width, 22);
        ctx.fillStyle = isSelected ? '#161E27' : '#FFFFFF';
        ctx.font = 'bold 11px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(task.name, task.x, rect.y - 7);

        // Progress bar at bottom of task box
        const barW = rect.width - 14;
        ctx.fillStyle = '#323F4B';
        ctx.fillRect(rect.x + 7, rect.y + rect.height - 14, barW, 8);
        ctx.fillStyle = task.status === 'completed' ? '#22A06B' : '#F26419';
        ctx.fillRect(rect.x + 7, rect.y + rect.height - 14, (barW * task.progress) / 100, 8);

        // Status / Worker / Deadline badge
        const assigned = this.workerManager.getAssignedToTask(task.id).length;
        ctx.fillStyle = '#1F2933';
        ctx.font = 'bold 10px Segoe UI, sans-serif';
        let statusLine = `👷 ${assigned}/${task.requiredWorkers}`;
        if (task.status === 'locked') statusLine = '🔒 LOCKED';
        else if (task.status === 'completed') statusLine = '✓ DONE';
        else if (task.accessBlocked) statusLine = '⚠ VEHICLE BLOCKING';
        else if (!task.hasAllMaterials()) statusLine = `📦 NEED MATS | ${statusLine}`;
        ctx.fillText(statusLine, task.x, rect.y + rect.height - 19);

        if (task.deadline !== null && task.status !== 'completed' && task.status !== 'failed') {
          const rem = Math.ceil(task.getDeadlineRemaining(this.elapsedTime));
          ctx.fillStyle = rem <= 20 ? '#D9383A' : '#1D6FA5';
          ctx.fillRect(rect.x + rect.width - 38, rect.y + 4, 34, 15);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 10px Segoe UI, sans-serif';
          ctx.fillText(`${rem}s`, rect.x + rect.width - 21, rect.y + 15);
        }

        ctx.restore();
      }
    }

    _drawTaskConstructionVisual(ctx, task, rect) {
      const pct = task.progress / 100;
      const innerX = rect.x + 14;
      const innerY = rect.y + 16;
      const innerW = rect.width - 28;
      const innerH = rect.height - 40;

      if (task.type === 'foundation') {
        // Excavated pit & rising concrete slab
        ctx.fillStyle = '#8D7B68';
        ctx.fillRect(innerX, innerY, innerW, innerH);
        if (pct > 0) {
          ctx.fillStyle = '#9AA5B1';
          ctx.fillRect(innerX + 4, innerY + 4, (innerW - 8) * pct, innerH - 8);
        }
      } else if (task.type === 'concrete') {
        // Concrete slab + pouring circular pad
        ctx.fillStyle = '#CBD2D9';
        ctx.fillRect(innerX, innerY, innerW, innerH);
        ctx.fillStyle = '#616E7C';
        ctx.beginPath();
        ctx.arc(task.x, rect.y + rect.height / 2 - 4, 18 * Math.max(0.25, pct), 0, Math.PI * 2);
        ctx.fill();
      } else if (task.type === 'steel') {
        // Steel beam grid
        ctx.strokeStyle = pct > 0 ? '#1D6FA5' : '#9AA5B1';
        ctx.lineWidth = 3;
        const cols = Math.max(1, Math.ceil(4 * pct));
        for (let c = 0; c <= cols; c++) {
          const sx = innerX + (innerW * c) / 4;
          ctx.beginPath();
          ctx.moveTo(sx, innerY);
          ctx.lineTo(sx, innerY + innerH);
          ctx.stroke();
        }
        if (pct > 0.35) {
          ctx.beginPath();
          ctx.moveTo(innerX, innerY + innerH * 0.5);
          ctx.lineTo(innerX + innerW * pct, innerY + innerH * 0.5);
          ctx.stroke();
        }
      } else if (task.type === 'bricks' || task.type === 'walls') {
        // Rising brick wall courses
        const wallH = Math.max(4, innerH * Math.max(0.15, pct));
        ctx.fillStyle = '#C84B31';
        ctx.fillRect(innerX, innerY + innerH - wallH, innerW, wallH);
        ctx.strokeStyle = '#F1F3F5';
        ctx.lineWidth = 1;
        for (let by = innerY + innerH - wallH + 6; by < innerY + innerH; by += 8) {
          ctx.beginPath();
          ctx.moveTo(innerX, by);
          ctx.lineTo(innerX + innerW, by);
          ctx.stroke();
        }
      } else if (task.type === 'roof') {
        // Roof frame & slate tiles
        ctx.fillStyle = '#C58940';
        ctx.fillRect(innerX, innerY + 6, innerW, innerH - 8);
        if (pct > 0) {
          ctx.fillStyle = '#323F4B';
          ctx.beginPath();
          ctx.moveTo(innerX - 4, innerY + innerH);
          ctx.lineTo(task.x, innerY + 4);
          ctx.lineTo(innerX + innerW * pct + 4, innerY + innerH);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    _drawDeliveries(ctx) {
      for (const del of this.resourceManager.deliveries) {
        if (del.status !== 'arriving' && del.status !== 'at_depot') continue;
        ctx.save();
        const tx = del.x;
        const ty = del.y;

        // Truck cargo trailer
        ctx.fillStyle = '#1D6FA5';
        ctx.strokeStyle = '#1F2933';
        ctx.lineWidth = 2;
        ctx.fillRect(tx - 38, ty - 16, 48, 32);
        ctx.strokeRect(tx - 38, ty - 16, 48, 32);

        // Cab
        ctx.fillStyle = '#F5B700';
        ctx.fillRect(tx + 10, ty - 13, 24, 26);
        ctx.strokeRect(tx + 10, ty - 13, 24, 26);

        // Wheels
        ctx.fillStyle = '#161E27';
        ctx.fillRect(tx - 30, ty + 14, 12, 5);
        ctx.fillRect(tx + 14, ty + 14, 12, 5);

        // Prompt badge
        ctx.fillStyle = '#F26419';
        ctx.fillRect(tx - 46, ty - 34, 92, 15);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 10px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CLICK / E: UNLOAD', tx, ty - 23);
        ctx.restore();
      }
    }

    _drawMovingBlockers(ctx) {
      for (const b of this.movingBlockers) {
        if (!b.active) continue;
        const r = b.getRect();
        ctx.save();

        if (b.kind === 'roadblock') {
          ctx.fillStyle = 'rgba(217, 56, 58, 0.25)';
          ctx.fillRect(r.x, r.y, r.width, r.height);
          ctx.strokeStyle = '#D9383A';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([8, 6]);
          ctx.strokeRect(r.x, r.y, r.width, r.height);
          ctx.setLineDash([]);
          ctx.fillStyle = '#D9383A';
          ctx.font = 'bold 10px Segoe UI, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('⚠ TRENCH HAZARD', b.x, b.y + 4);
        } else {
          // Vehicle body
          ctx.fillStyle = b.kind === 'forklift' ? '#F26419' : '#F5B700';
          ctx.strokeStyle = '#1F2933';
          ctx.lineWidth = 2;
          ctx.fillRect(r.x, r.y, r.width, r.height);
          ctx.strokeRect(r.x, r.y, r.width, r.height);

          // Windshield / cab accent
          ctx.fillStyle = '#2E8BC0';
          ctx.fillRect(r.x + 6, r.y + 6, r.width - 12, Math.min(12, r.height - 12));

          // Flashing beacon
          const pulse = Math.sin(this.elapsedTime * 10) > 0;
          ctx.fillStyle = b.haltedByGate ? '#D9383A' : pulse ? '#FFE066' : '#F26419';
          ctx.beginPath();
          ctx.arc(b.x, b.y, 4.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 9px Segoe UI, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(b.haltedByGate ? 'HELD' : b.kind.toUpperCase(), b.x, r.y - 4);
        }
        ctx.restore();
      }
    }

    _drawWorkers(ctx) {
      for (const w of this.workerManager.workers) {
        const isSel = w.id === this.selectedWorkerId;
        ctx.save();

        // Selection ring
        if (isSel) {
          ctx.strokeStyle = '#FFE066';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(w.x, w.y, w.radius + 7, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Drop shadow
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(w.x, w.y + 13, 12, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        const bob = w.state === 'moving' ? Math.abs(Math.sin(w.walkPhase)) * 3 : 0;

        // Legs
        const legSwing = w.state === 'moving' ? Math.sin(w.walkPhase) * 4 : 0;
        ctx.strokeStyle = '#1F2933';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(w.x - 4, w.y + 5);
        ctx.lineTo(w.x - 5 + legSwing, w.y + 14);
        ctx.moveTo(w.x + 4, w.y + 5);
        ctx.lineTo(w.x + 5 - legSwing, w.y + 14);
        ctx.stroke();

        // Torso / high-vis vest
        ctx.fillStyle = w.vestColor;
        ctx.strokeStyle = '#1F2933';
        ctx.lineWidth = 1.5;
        ctx.fillRect(w.x - 9, w.y - 6 - bob, 18, 14);
        ctx.strokeRect(w.x - 9, w.y - 6 - bob, 18, 14);

        // Reflective vest stripe
        ctx.fillStyle = '#FFE066';
        ctx.fillRect(w.x - 8, w.y + 1 - bob, 16, 3);

        // Head
        ctx.fillStyle = '#F3C6A5';
        ctx.beginPath();
        ctx.arc(w.x, w.y - 11 - bob, 7, 0, Math.PI * 2);
        ctx.fill();

        // Safety Helmet
        ctx.fillStyle = w.helmetColor;
        ctx.beginPath();
        ctx.arc(w.x, w.y - 13 - bob, 8.2, Math.PI, 0);
        ctx.fill();
        ctx.fillRect(w.x - 9, w.y - 14 - bob, 18, 3);

        // Hammer / tool animation when working
        if (w.state === 'working') {
          const swing = Math.sin(w.workPhase) * 0.7;
          ctx.save();
          ctx.translate(w.x + 9, w.y - 2);
          ctx.rotate(swing);
          ctx.strokeStyle = '#616E7C';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(10, -10);
          ctx.stroke();
          ctx.fillStyle = '#1F2933';
          ctx.fillRect(7, -14, 7, 5);
          ctx.restore();
        }

        // Nameplate
        ctx.fillStyle = '#161E27';
        ctx.font = 'bold 10px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(w.name, w.x, w.y + 25);

        if (w.state === 'blocked') {
          ctx.fillStyle = '#D9383A';
          ctx.fillRect(w.x - 28, w.y - 34, 56, 13);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 9px Segoe UI, sans-serif';
          ctx.fillText('BLOCKED!', w.x, w.y - 24);
        }

        ctx.restore();
      }
    }

    _drawCranes(ctx) {
      const cranes = this.levelConfig.cranes || [];
      cranes.forEach((c, idx) => {
        const angle = this.craneAngles[idx] || 0;
        ctx.save();
        ctx.translate(c.x, c.y);

        // Crane mast base
        ctx.fillStyle = '#F5B700';
        ctx.strokeStyle = '#1F2933';
        ctx.lineWidth = 2;
        ctx.fillRect(-12, -12, 24, 24);
        ctx.strokeRect(-12, -12, 24, 24);

        // Rotating boom
        ctx.rotate(angle);
        ctx.fillStyle = 'rgba(242, 100, 25, 0.88)';
        ctx.fillRect(-26, -5, c.armLength + 26, 10);
        ctx.strokeRect(-26, -5, c.armLength + 26, 10);

        // Counterweight
        ctx.fillStyle = '#323F4B';
        ctx.fillRect(-28, -8, 16, 16);

        // Trolley hook
        ctx.fillStyle = '#1F2933';
        ctx.beginPath();
        ctx.arc(c.armLength * 0.72, 0, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      });
    }

    _drawParticlesAndText(ctx) {
      for (const p of this.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      for (const rp of this.tapRipples) {
        const progress = 1 - rp.life / rp.maxLife;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - progress);
        ctx.strokeStyle = '#FFE066';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 10 + progress * 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const ft of this.floatingTexts) {
        ctx.globalAlpha = Math.max(0, Math.min(1, ft.life));
        ctx.font = 'bold 13px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#161E27';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;
    }

    _drawCursor(ctx) {
      if (!this.cursor.active) return;
      ctx.save();
      ctx.strokeStyle = '#FFE066';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(this.cursor.x, this.cursor.y, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  ns.Game = {
    ConstructionGame,
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    RATING_TIERS,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.Game;
  }
})(typeof window !== 'undefined' ? window : globalThis);
