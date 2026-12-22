'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Collision = require('../js/collision.js');
const Resources = require('../js/resources.js');
const Workers = require('../js/workers.js');
const Tasks = require('../js/tasks.js');
const Levels = require('../js/levels.js');
const { AudioEngine } = require('../js/audio.js');
const { ConstructionGame } = require('../js/game.js');
const { ProgressStore, GameUI } = require('../js/ui.js');

function createBotPlaythrough(levelId) {
  const game = new ConstructionGame({ headless: true });
  game.loadLevel(levelId);

  const maxSteps = 2600; // up to 260s at 0.1s per step
  const dt = 0.1;

  for (let step = 0; step < maxSteps; step++) {
    if (game.status === 'victory' || game.status === 'gameover') break;

    // 1. Unload any arrived delivery trucks immediately (or let auto-unload handle)
    for (const del of game.resourceManager.deliveries) {
      if (del.status === 'at_depot') {
        game.resourceManager.unloadDeliveryNow(del.id);
      }
    }

    // 2. Engage traffic gates if any moving blocker is near a worker or task
    for (const eq of game.equipment) {
      if (eq.kind === 'mixer' || eq.kind === 'crane_boost') {
        if (!eq.engaged && eq.cooldown <= 0) {
          game.activateEquipment(eq.id);
        }
      }
    }

    // 3. Sort unlocked incomplete tasks by earliest deadline / priority
    const activeTasks = game.taskManager.tasks
      .filter((t) => t.status !== 'completed' && t.status !== 'locked' && t.status !== 'failed')
      .sort((a, b) => (a.deadline || 9999) - (b.deadline || 9999));

    // Allocate materials to active tasks (prioritizing earliest deadline)
    for (const t of activeTasks) {
      if (!t.hasAllMaterials()) {
        game.allocateAllForTask(t.id, false);
      }
    }

    // Assign idle workers to tasks that have materials (or can start soon)
    for (const t of activeTasks) {
      const assigned = game.workerManager.getAssignedToTask(t.id);
      if (assigned.length >= t.requiredWorkers) continue;

      const idleWorkers = game.workerManager.workers.filter((w) => !w.isAssigned());
      for (const w of idleWorkers) {
        if (game.workerManager.getAssignedToTask(t.id).length >= t.requiredWorkers) break;
        game.assignWorkerToTask(w.id, t.id);
      }
    }

    // If a high-urgency task has materials and needs workers while another task lacks materials, reassign!
    for (const t of activeTasks) {
      if (!t.hasAllMaterials()) continue;
      const assigned = game.workerManager.getAssignedToTask(t.id);
      if (assigned.length < t.requiredWorkers) {
        const donor = game.workerManager.workers.find((w) => {
          if (!w.isAssigned() || w.assignedTaskId === t.id) return false;
          const wt = game.taskManager.getById(w.assignedTaskId);
          return wt && !wt.hasAllMaterials();
        });
        if (donor) {
          game.assignWorkerToTask(donor.id, t.id);
        }
      }
    }

    game.step(dt);
  }

  return game;
}

test('Workers cannot be assigned to multiple tasks simultaneously when reassign is disabled and always hold at most one taskId', () => {
  const wm = new Workers.WorkerManager([
    { id: 'w1', name: 'Alex', x: 50, y: 50 },
  ]);
  const t1 = new Tasks.Task({ id: 't1', name: 'Task 1', x: 200, y: 200, requiredWorkers: 1 });
  const t2 = new Tasks.Task({ id: 't2', name: 'Task 2', x: 300, y: 200, requiredWorkers: 1 });

  const r1 = wm.assignWorker('w1', t1, 0, false);
  assert.equal(r1.ok, true);
  assert.equal(wm.getById('w1').assignedTaskId, 't1');

  const r2 = wm.assignWorker('w1', t2, 0, false);
  assert.equal(r2.ok, false);
  assert.equal(wm.getById('w1').assignedTaskId, 't1');

  // Reassignment works cleanly when enabled
  const r3 = wm.assignWorker('w1', t2, 0, true);
  assert.equal(r3.ok, true);
  assert.equal(r3.reassignedFrom, 't1');
  assert.equal(wm.getById('w1').assignedTaskId, 't2');
  assert.equal(wm.getAssignedToTask('t1').length, 0);
  assert.equal(wm.getAssignedToTask('t2').length, 1);
});

test('Material quantities deduct properly and insufficient materials block task execution', () => {
  const rm = new Resources.ResourceManager({ bricks: 10, cement: 5, steel: 0, planks: 0 });
  const task = new Tasks.Task({
    id: 't-wall',
    name: 'Wall',
    x: 200,
    y: 200,
    requiredWorkers: 1,
    requiredMaterials: { bricks: 20, cement: 5 },
    duration: 10,
  });

  const strictAttempt = rm.allocateAllForTask(task, true);
  assert.equal(strictAttempt.ok, false);
  assert.equal(rm.getAvailable('bricks'), 10);
  assert.equal(task.hasAllMaterials(), false);

  // Partial allocation deducts only available stock
  const partialAttempt = rm.allocateAllForTask(task, false);
  assert.equal(partialAttempt.ok, false);
  assert.equal(rm.getAvailable('bricks'), 0);
  assert.equal(rm.getAvailable('cement'), 0);
  assert.equal(task.allocatedMaterials.bricks, 10);
  assert.equal(task.hasAllMaterials(), false);

  // Task progress must NOT advance when materials are insufficient
  const wm = new Workers.WorkerManager([{ id: 'w1', name: 'A', x: 200, y: 200 }]);
  wm.assignWorker('w1', task);
  const tm = new Tasks.TaskManager([task]);
  tm.tasks[0].allocatedMaterials = { ...task.allocatedMaterials };
  tm.update(2, 2, wm, [], {});
  assert.equal(tm.tasks[0].progress, 0);
});

test('Task dependencies unlock sequentially and deadlines trigger Game Over when missed', () => {
  const game = new ConstructionGame({ headless: true });
  game.loadLevel(2);

  const foundation = game.taskManager.getById('t2-foundation');
  const concrete = game.taskManager.getById('t2-concrete');
  assert.equal(foundation.status, 'pending');
  assert.equal(concrete.status, 'locked');

  // Step past foundation deadline (55s) without completing it
  for (let i = 0; i < 570; i++) {
    game.step(0.1);
    if (game.status === 'gameover') break;
  }

  assert.equal(game.status, 'gameover');
  assert.ok(game.failureInfo.reason.includes('Foundation Prep'));
});

test('Collision detection prevents workers from overlapping static obstacles and moving vehicles', () => {
  const worker = new Workers.Worker({ id: 'w1', name: 'Test', x: 100, y: 100, radius: 15, moveSpeed: 150 });
  const wall = { x: 120, y: 80, width: 40, height: 80 };
  const truck = new Collision.MovingBlocker({
    id: 'trk',
    kind: 'truck',
    label: 'Dump Truck',
    x: 200,
    y: 100,
    width: 44,
    height: 60,
    speed: 0,
  });

  // Move worker directly into static obstacle
  worker.setTarget(250, 100);
  for (let i = 0; i < 30; i++) {
    worker.update(0.05, [wall], [], { minX: 0, maxX: 800, minY: 0, maxY: 600 }, null);
    assert.equal(Collision.circleIntersectsRect(worker.x, worker.y, worker.radius - 0.5, wall), false);
  }

  // Place worker adjacent to moving truck and ensure it reports blocked without penetrating
  worker.x = 165;
  worker.y = 100;
  worker.setTarget(240, 100);
  worker.update(0.05, [], [truck], { minX: 0, maxX: 800, minY: 0, maxY: 600 }, null);
  assert.equal(worker.state, 'blocked');
  assert.equal(Collision.circleIntersectsRect(worker.x, worker.y, worker.radius - 0.5, truck.getRect()), false);
});

test('Material deliveries update inventory and shortage events reduce stock', () => {
  const rm = new Resources.ResourceManager(
    { bricks: 10, cement: 10, steel: 20, planks: 10 },
    [{ id: 'd1', label: 'Truck 1', triggerTime: 5, materials: { bricks: 25, steel: 15 }, unloadDuration: 2 }],
    [{ id: 's1', triggerTime: 3, material: 'steel', amount: 6, message: 'Steel shortage' }]
  );

  let shortageSeen = false;
  let deliveredSeen = false;
  for (let t = 0; t <= 12; t += 0.2) {
    rm.update(0.2, t, {
      onShortage: () => { shortageSeen = true; },
      onDeliveryComplete: () => { deliveredSeen = true; },
    });
  }

  assert.equal(shortageSeen, true);
  assert.equal(deliveredSeen, true);
  assert.equal(rm.getAvailable('bricks'), 35);
  assert.equal(rm.getAvailable('steel'), 29); // 20 - 6 + 15
});

test('Restart resets complete level state and ProgressStore unlocks levels sequentially', () => {
  const game = new ConstructionGame({ headless: true });
  game.loadLevel(1);
  game.allocateAllForTask('t1-foundation', true);
  game.assignWorkerToTask('w1', 't1-foundation');
  for (let i = 0; i < 40; i++) game.step(0.1);
  assert.ok(game.elapsedTime > 3);
  assert.ok(game.taskManager.getById('t1-foundation').progress > 0);

  game.restart();
  assert.equal(game.elapsedTime, 0);
  assert.equal(game.score, 0);
  assert.equal(game.taskManager.getById('t1-foundation').progress, 0);
  assert.equal(game.workerManager.getById('w1').assignedTaskId, null);

  // Mock localStorage for ProgressStore
  const mem = {};
  const mockStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = v; },
  };
  const store = new ProgressStore(mockStorage);
  assert.equal(store.isUnlocked(1), true);
  assert.equal(store.isUnlocked(2), false);

  store.recordCompletion({ levelId: 1, finalScore: 1650, rating: 'A', timeTaken: 25, efficiency: 92 });
  assert.equal(store.isUnlocked(2), true);
  assert.equal(store.isUnlocked(3), false);

  // Replay with faster time and higher efficiency but lower score keeps best of each
  store.recordCompletion({ levelId: 1, finalScore: 1400, rating: 'B', timeTaken: 21, efficiency: 98 });

  const reloaded = new ProgressStore(mockStorage);
  assert.equal(reloaded.isUnlocked(2), true);
  assert.equal(reloaded.data.completed['1'].bestScore, 1650);
  assert.equal(reloaded.data.completed['1'].rating, 'A');
  assert.equal(reloaded.data.completed['1'].bestTime, 21);
  assert.equal(reloaded.data.completed['1'].bestEfficiency, 98);
});

test('ProgressStore tracks pre-game tutorial auto-show state across saves and resets', () => {
  const mem = {};
  const mockStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = v; },
  };
  const store = new ProgressStore(mockStorage);
  assert.equal(store.shouldAutoShowTutorial(1), true);
  assert.equal(store.shouldAutoShowTutorial(2), false);

  store.markTutorialCompleted(true);
  assert.equal(store.shouldAutoShowTutorial(1), false);

  const reloaded = new ProgressStore(mockStorage);
  assert.equal(reloaded.data.tutorialCompleted, true);
  assert.equal(reloaded.shouldAutoShowTutorial(1), false);

  reloaded.reset();
  assert.equal(reloaded.data.tutorialCompleted, false);
  assert.equal(reloaded.shouldAutoShowTutorial(1), true);
});

test('PWA manifest and Service Worker precache assets are valid and exist on disk', () => {
  const rootDir = path.resolve(__dirname, '..');
  const manifestPath = path.join(rootDir, 'manifest.json');
  const swPath = path.join(rootDir, 'sw.js');

  assert.equal(fs.existsSync(manifestPath), true);
  assert.equal(fs.existsSync(swPath), true);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.ok(manifest.name);
  assert.ok(manifest.short_name);
  assert.equal(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

  const sizes = manifest.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192'));
  assert.ok(sizes.includes('512x512'));

  for (const icon of manifest.icons) {
    const iconFile = path.join(rootDir, icon.src);
    assert.equal(fs.existsSync(iconFile), true, `Missing manifest icon: ${icon.src}`);
  }

  const swSource = fs.readFileSync(swPath, 'utf8');
  const match = swSource.match(/PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(match, 'PRECACHE_ASSETS array missing in sw.js');
  const assets = [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

  assert.ok(assets.includes('./index.html'));
  assert.ok(assets.includes('./style.css'));
  assert.ok(assets.includes('./manifest.json'));
  assert.ok(assets.includes('./js/main.js'));

  for (const rel of assets) {
    if (rel === './') continue;
    const full = path.join(rootDir, rel.replace(/^\.\//, ''));
    assert.equal(fs.existsSync(full), true, `Missing precached asset: ${rel}`);
  }
});

test('AudioEngine and ProgressStore manage ambient site sound independently from SFX settings', () => {
  const audio = new AudioEngine();
  assert.equal(audio.ambientEnabled, true);
  assert.equal(audio.ambientVolume, 0.35);

  audio.setAmbientEnabled(false);
  audio.setAmbientVolume(1.5);
  assert.equal(audio.ambientEnabled, false);
  assert.equal(audio.ambientVolume, 1);

  audio.setAmbientVolume(-0.4);
  assert.equal(audio.ambientVolume, 0);

  // Verify game lifecycle toggles ambient safely in headless mode
  const game = new ConstructionGame({ audio, headless: true });
  game.loadLevel(1);
  assert.equal(audio._ambientActive, true);
  game.setPaused(true);
  assert.equal(audio._ambientActive, false);
  game.setPaused(false);
  assert.equal(audio._ambientActive, true);

  const mem = {};
  const mockStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = v; },
  };
  const store = new ProgressStore(mockStorage);
  assert.equal(store.data.settings.ambientEnabled, true);
  assert.equal(store.data.settings.ambientVolume, 0.35);
  assert.equal(store.data.settings.theme, 'blueprint');

  store.data.settings.ambientEnabled = false;
  store.data.settings.ambientVolume = 0.8;
  store.data.settings.theme = 'dark';
  store.save();

  const reloaded = new ProgressStore(mockStorage);
  assert.equal(reloaded.data.settings.ambientEnabled, false);
  assert.equal(reloaded.data.settings.ambientVolume, 0.8);
  assert.equal(reloaded.data.settings.theme, 'dark');
  assert.equal(reloaded.data.settings.volume, 0.65);

  reloaded.reset();
  assert.equal(reloaded.data.settings.theme, 'blueprint');
});

test('Level 1 hands-on practice tutorial advances step-by-step with actual canvas clicks', () => {
  const game = new ConstructionGame({ headless: true });
  game.loadLevel(1);

  const w1 = game.workerManager.getById('w1');
  const w2 = game.workerManager.getById('w2');
  const foundation = game.taskManager.getById('t1-foundation');
  const bricks = game.taskManager.getById('t1-bricks');
  const mixer = game.equipment.find((e) => e.id === 'eq-mixer-1');

  // Step 1: Prompts to click worker
  let tut = game.getHandsOnTutorialState();
  assert.equal(tut.step, 1);
  assert.equal(tut.canvasTarget.kind, 'worker');

  // Click worker on canvas -> Step 2 (assign to foundation)
  game.handleCanvasClick(w1.x, w1.y);
  tut = game.getHandsOnTutorialState();
  assert.equal(tut.step, 2);
  assert.equal(tut.canvasTarget.id, foundation.id);

  // Click foundation on canvas -> Step 3 (supply materials)
  game.handleCanvasClick(foundation.x, foundation.y);
  tut = game.getHandsOnTutorialState();
  assert.equal(tut.step, 3);
  assert.equal(tut.uiHighlight, 'alloc-btn');

  // Click foundation again to supply materials -> Step 4 (click mixer boost)
  game.handleCanvasClick(foundation.x, foundation.y);
  tut = game.getHandsOnTutorialState();
  assert.equal(tut.step, 4);
  assert.equal(tut.canvasTarget.id, mixer.id);

  // Click mixer -> still Step 4 (waiting for foundation completion)
  game.handleCanvasClick(mixer.x + 10, mixer.y + 10);
  assert.equal(mixer.engaged, true);

  // Advance simulation until Foundation finishes -> Step 5 (Brick Laying)
  for (let i = 0; i < 300; i++) {
    game.step(0.1);
    if (foundation.status === 'completed') break;
  }
  assert.equal(foundation.status, 'completed');
  tut = game.getHandsOnTutorialState();
  assert.equal(tut.step, 5);
  assert.equal(tut.canvasTarget.id, bricks.id);

  // Allocate bricks & assign both workers -> done!
  game.allocateAllForTask(bricks.id, true);
  game.assignWorkerToTask(w1.id, bricks.id);
  game.assignWorkerToTask(w2.id, bricks.id);
  tut = game.getHandsOnTutorialState();
  assert.equal(tut.done, true);
  assert.equal(tut.tag, 'PRACTICE ✓');
});

test('Game speed toggle (1x / 2x) doubles simulation progression and delivery countdown speed', () => {
  const g1 = new ConstructionGame({ headless: true });
  g1.loadLevel(3);
  assert.equal(g1.speedMultiplier, 1);

  const g2 = new ConstructionGame({ headless: true });
  g2.loadLevel(3);
  assert.equal(g2.toggleSpeed(), 2);
  assert.equal(g2.speedMultiplier, 2);

  g1.allocateAllForTask('t3-west-found', true);
  g1.assignWorkerToTask('w1', 't3-west-found');
  g1.assignWorkerToTask('w2', 't3-west-found');

  g2.allocateAllForTask('t3-west-found', true);
  g2.assignWorkerToTask('w1', 't3-west-found');
  g2.assignWorkerToTask('w2', 't3-west-found');

  for (let i = 0; i < 70; i++) {
    g1.step(0.1);
    g2.step(0.1);
  }

  assert.ok(Math.abs(g1.elapsedTime - 7) < 0.001);
  assert.ok(Math.abs(g2.elapsedTime - 14) < 0.001);
  assert.ok(
    g2.taskManager.getById('t3-west-found').progress >
      g1.taskManager.getById('t3-west-found').progress
  );
  assert.ok(
    g2.getSnapshot().nextDelivery.secondsRemaining <
      g1.getSnapshot().nextDelivery.secondsRemaining
  );

  // Toggling back returns to 1x and invalid values clamp to 1
  assert.equal(g2.toggleSpeed(), 1);
  assert.equal(g2.setSpeedMultiplier(99), 2);
  assert.equal(g2.setSpeedMultiplier(-5), 1);
});

test('Task urgency helper highlights tasks under 20s (warning) and 10s (critical)', () => {
  const getUrgency = GameUI.prototype._getTaskUrgency;
  const timed = new Tasks.Task({ id: 't1', name: 'Timed', deadline: 50 });
  const untimed = new Tasks.Task({ id: 't2', name: 'Untimed', deadline: null });

  assert.equal(getUrgency(untimed, 45), '');
  assert.equal(getUrgency(timed, 20), ''); // 30s left
  assert.equal(getUrgency(timed, 30), 'warning'); // 20s left
  assert.equal(getUrgency(timed, 40), 'critical'); // 10s left

  timed.status = 'completed';
  assert.equal(getUrgency(timed, 45), '');
});

test('Route preview data tracks moving workers and inbound delivery convoys', () => {
  const game = new ConstructionGame({ headless: true });
  game.loadLevel(3);

  // Assign worker w1 to West Foundation -> creates active worker route
  game.assignWorkerToTask('w1', 't3-west-found');
  let preview = game.getRoutePreviewData();
  assert.equal(preview.workerRoutes.length, 1);
  assert.equal(preview.workerRoutes[0].id, 'w1');
  assert.equal(preview.deliveryRoutes.length, 0); // Convoy Alpha triggers at 16s

  // Advance to t=6s -> Convoy Alpha is 10s away (within 12s preview window)
  for (let i = 0; i < 60; i++) game.step(0.1);
  preview = game.getRoutePreviewData();
  assert.equal(preview.deliveryRoutes.length, 1);
  assert.equal(preview.deliveryRoutes[0].id, 'del-3a');
  assert.equal(preview.deliveryRoutes[0].status, 'scheduled');
  assert.equal(preview.deliveryRoutes[0].eta, 10);

  // Clicking sky radar region toggles showMinimap
  assert.equal(game.showMinimap, true);
  game.handleCanvasClick(350, 30);
  assert.equal(game.showMinimap, false);
});

test('COMMIT 5: Core gameplay enforces playing state for selections and assigns distinct worker slots', () => {
  const game = new ConstructionGame({ headless: true });
  game.loadLevel(1);

  // Assign both workers to Brick Laying (after unlocking), or test slot spacing on Foundation/Bricks
  const bricks = game.taskManager.getById('t1-bricks');
  bricks.status = 'pending';
  game.assignWorkerToTask('w1', bricks.id);
  game.assignWorkerToTask('w2', bricks.id);
  const w1 = game.workerManager.getById('w1');
  const w2 = game.workerManager.getById('w2');
  assert.notEqual(`${w1.targetX},${w1.targetY}`, `${w2.targetX},${w2.targetY}`);

  // Unassign w1 (slot 0) and re-assign: w1 must not overlap w2's slot
  assert.equal(game.unassignWorker('w1'), true);
  game.assignWorkerToTask('w1', bricks.id);
  assert.notEqual(`${w1.targetX},${w1.targetY}`, `${w2.targetX},${w2.targetY}`);

  // Selections and unassignment are ignored while paused
  game.setPaused(true);
  assert.equal(game.selectWorker('w1'), null);
  assert.equal(game.selectTask('t1-foundation'), null);
  assert.equal(game.unassignWorker('w2'), false);
});

test('All campaign levels (1 through 6) are fully playable and winnable within deadlines', () => {
  const levelIds = Levels.LEVELS.map((l) => l.id);
  assert.ok(levelIds.includes(5), 'Expected Level 5 to be registered in Levels.LEVELS');
  assert.ok(levelIds.includes(6), 'Expected Level 6 to be registered in Levels.LEVELS');
  for (const levelId of levelIds) {
    const game = createBotPlaythrough(levelId);
    assert.equal(
      game.status,
      'victory',
      `Expected Level ${levelId} to reach victory, got ${game.status} (${game.failureInfo ? game.failureInfo.reason : 'incomplete'}) at t=${game.elapsedTime.toFixed(1)}s`
    );
    assert.ok(game.victoryStats.finalScore > 500);
    assert.equal(game.victoryStats.tasksCompleted, Levels.getLevelConfig(levelId).tasks.length);
  }
});
