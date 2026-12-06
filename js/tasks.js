(function (root) {
  'use strict';

  const ns = (root.G0291 = root.G0291 || {});
  const Resources =
    ns.Resources ||
    (typeof require !== 'undefined' ? require('./resources.js') : null);

  const MATERIAL_TYPES = Resources
    ? Resources.MATERIAL_TYPES
    : ['bricks', 'cement', 'steel', 'planks'];

  class Task {
    constructor(config) {
      this.id = config.id;
      this.name = config.name;
      this.type = config.type || 'foundation'; // 'foundation' | 'bricks' | 'concrete' | 'walls' | 'steel' | 'roof'
      this.section = config.section || 'main'; // visual building zone id
      this.x = config.x;
      this.y = config.y;
      this.width = config.width || 130;
      this.height = config.height || 86;

      this.requiredWorkers = config.requiredWorkers || 1;
      this.requiredMaterials = {};
      this.allocatedMaterials = {};
      for (const m of MATERIAL_TYPES) {
        this.requiredMaterials[m] = Math.max(0, Number((config.requiredMaterials || {})[m]) || 0);
        this.allocatedMaterials[m] = 0;
      }

      this.duration = Math.max(2, Number(config.duration) || 12);
      this.priority = config.priority || 'Medium'; // 'Critical' | 'High' | 'Medium' | 'Low'
      this.deadline = config.deadline !== undefined && config.deadline !== null ? Number(config.deadline) : null;
      this.dependencies = Array.isArray(config.dependencies) ? [...config.dependencies] : [];
      this.points = Number(config.points) || 250;

      this.progress = 0; // 0 to 100
      this.status = this.dependencies.length > 0 ? 'locked' : 'pending';
      this.completedAt = null;
      this.warningEmitted = false;
      this.accessBlocked = false;
    }

    hasAllMaterials() {
      for (const m of MATERIAL_TYPES) {
        if ((this.allocatedMaterials[m] || 0) < (this.requiredMaterials[m] || 0)) {
          return false;
        }
      }
      return true;
    }

    getMissingMaterials() {
      const missing = {};
      for (const m of MATERIAL_TYPES) {
        const diff = (this.requiredMaterials[m] || 0) - (this.allocatedMaterials[m] || 0);
        if (diff > 0) missing[m] = diff;
      }
      return missing;
    }

    getRect() {
      return {
        x: this.x - this.width / 2,
        y: this.y - this.height / 2,
        width: this.width,
        height: this.height,
      };
    }

    getDeadlineRemaining(elapsedTime) {
      if (this.deadline === null) return null;
      return Math.max(0, this.deadline - elapsedTime);
    }
  }

  class TaskManager {
    constructor(taskConfigs = []) {
      this.tasks = taskConfigs.map((cfg) => new Task(cfg));
    }

    getById(id) {
      return this.tasks.find((t) => t.id === id) || null;
    }

    areDependenciesMet(task) {
      if (!task.dependencies || task.dependencies.length === 0) return true;
      return task.dependencies.every((depId) => {
        const dep = this.getById(depId);
        return dep && dep.status === 'completed';
      });
    }

    /**
     * Updates task unlock states, progress, deadlines, and completion events.
     */
    update(dt, elapsedTime, workerManager, movingBlockers, equipmentBoosts = {}, callbacks = {}) {
      const Collision =
        ns.Collision ||
        (typeof require !== 'undefined' ? require('./collision.js') : null);

      for (const task of this.tasks) {
        if (task.status === 'completed' || task.status === 'failed') continue;

        // Unlock if dependencies finished
        if (task.status === 'locked') {
          if (this.areDependenciesMet(task)) {
            task.status = 'pending';
            if (callbacks.onTaskUnlocked) callbacks.onTaskUnlocked(task);
          } else {
            continue;
          }
        }

        // Check task deadline
        if (task.deadline !== null) {
          const rem = task.deadline - elapsedTime;
          if (rem <= 0) {
            task.status = 'failed';
            if (callbacks.onTaskFailed) callbacks.onTaskFailed(task, 'deadline');
            continue;
          }
          const warnThreshold = Math.min(20, task.deadline * 0.25);
          if (!task.warningEmitted && rem <= warnThreshold) {
            task.warningEmitted = true;
            if (callbacks.onDeadlineWarning) callbacks.onDeadlineWarning(task, rem);
          }
        }

        // Check if moving vehicle is physically blocking this task's work zone
        task.accessBlocked = false;
        if (Collision && movingBlockers) {
          const zone = task.getRect();
          for (const b of movingBlockers) {
            if (!b.active) continue;
            if (b.blocksTaskId === task.id && Collision.rectIntersects(zone, b.getRect())) {
              task.accessBlocked = true;
              break;
            }
          }
        }

        const hasMaterials = task.hasAllMaterials();
        const assignedWorkers = workerManager.getAssignedToTask(task.id);
        const arrivedWorkers = workerManager.getArrivedAtTask(task.id);

        if (!hasMaterials || assignedWorkers.length < task.requiredWorkers) {
          task.status = hasMaterials ? 'ready' : 'pending';
          continue;
        }

        if (arrivedWorkers.length < task.requiredWorkers || task.accessBlocked) {
          task.status = 'ready';
          continue;
        }

        // All requirements met -> advance construction progress!
        task.status = 'in_progress';
        const avgSpeed =
          arrivedWorkers.reduce((sum, w) => sum + (w.workSpeed || 1), 0) /
          arrivedWorkers.length;

        const boost = equipmentBoosts[task.type] || 1.0;
        const progressRate = (100 / task.duration) * avgSpeed * boost;
        task.progress = Math.min(100, task.progress + progressRate * dt);

        if (callbacks.onConstructionTick) callbacks.onConstructionTick(task);

        if (task.progress >= 100) {
          task.progress = 100;
          task.status = 'completed';
          task.completedAt = elapsedTime;
          workerManager.releaseWorkersForTask(task.id);
          if (callbacks.onTaskCompleted) callbacks.onTaskCompleted(task);
        }
      }
    }

    getOverallProgress() {
      if (this.tasks.length === 0) return 100;
      const sum = this.tasks.reduce((acc, t) => acc + t.progress, 0);
      return Math.round(sum / this.tasks.length);
    }

    areAllCompleted() {
      return this.tasks.length > 0 && this.tasks.every((t) => t.status === 'completed');
    }

    getFailedTasks() {
      return this.tasks.filter((t) => t.status === 'failed');
    }

    getIncompleteTasks() {
      return this.tasks.filter((t) => t.status !== 'completed');
    }
  }

  ns.Tasks = {
    Task,
    TaskManager,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.Tasks;
  }
})(typeof window !== 'undefined' ? window : globalThis);
