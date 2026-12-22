(function (root) {
  'use strict';

  const ns = (root.G0291 = root.G0291 || {});

  const Collision =
    ns.Collision ||
    (typeof require !== 'undefined' ? require('./collision.js') : null);

  class Worker {
    constructor(config) {
      this.id = config.id;
      this.name = config.name || `Worker ${config.id}`;
      this.role = config.role || 'Builder';
      this.x = config.x;
      this.y = config.y;
      this.homeX = config.x;
      this.homeY = config.y;
      this.targetX = config.x;
      this.targetY = config.y;
      this.radius = config.radius || 15;
      this.moveSpeed = config.moveSpeed || 148;
      this.workSpeed = config.workSpeed || 1.0;
      this.helmetColor = config.helmetColor || '#F5B700';
      this.vestColor = config.vestColor || '#F26419';

      this.assignedTaskId = null;
      this.state = 'idle'; // 'idle' | 'moving' | 'working' | 'blocked'
      this.utilized = false;
      this.facing = 1;
      this.walkPhase = 0;
      this.workPhase = 0;
      this.blockedBy = null;
      this.stuckTimer = 0;
      this._steerDir = 1;
    }

    isAssigned() {
      return this.assignedTaskId !== null;
    }

    setTarget(x, y) {
      this.targetX = x;
      this.targetY = y;
    }

    /**
     * Moves worker toward target while respecting static and moving obstacles.
     */
    update(dt, staticObstacles, movingBlockers, bounds, assignedTask) {
      if (!assignedTask) {
        this.assignedTaskId = null;
        this.targetX = this.homeX;
        this.targetY = this.homeY;
      }

      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);

      // Check if arrived at assigned task station
      if (assignedTask && dist <= 18) {
        this.x = this.targetX;
        this.y = this.targetY;
        this.blockedBy = null;
        if (assignedTask.status === 'in_progress') {
          this.state = 'working';
          this.workPhase += dt * 7.5 * this.workSpeed;
        } else {
          this.state = 'idle';
        }
        return;
      }

      // Check if arrived back home
      if (!assignedTask && dist <= 8) {
        this.x = this.homeX;
        this.y = this.homeY;
        this.state = 'idle';
        this.blockedBy = null;
        return;
      }

      // Check moving blockers in path / overlapping
      const prevX = this.x;
      const prevY = this.y;

      let vx = (dx / Math.max(1, dist)) * this.moveSpeed;
      let vy = (dy / Math.max(1, dist)) * this.moveSpeed;

      // Test if a moving blocker is intersecting or right ahead
      let hitMoving = null;
      for (const blocker of movingBlockers || []) {
        if (!blocker.active) continue;
        const rect = blocker.getRect();
        // Check lookahead and current overlap
        const lookX = this.x + (dx / Math.max(1, dist)) * 18;
        const lookY = this.y + (dy / Math.max(1, dist)) * 18;
        if (
          Collision.circleIntersectsRect(this.x, this.y, this.radius + 2, rect) ||
          Collision.circleIntersectsRect(lookX, lookY, this.radius + 4, rect)
        ) {
          hitMoving = blocker;
          break;
        }
      }

      if (hitMoving) {
        this.state = 'blocked';
        this.blockedBy = hitMoving.label;
        // Push safely outside moving vehicle if overlapping
        Collision.resolveCircleRect(this, hitMoving.getRect());
        return;
      }

      this.blockedBy = null;
      this.state = 'moving';

      // Attempt movement with obstacle steering
      const stepX = vx * dt;
      const stepY = vy * dt;
      this.x += stepX;
      this.y += stepY;

      let hitObs = null;
      for (const obs of staticObstacles || []) {
        if (Collision.resolveCircleRect(this, obs)) {
          hitObs = obs;
        }
      }

      // If blocked by a static obstacle, slide cleanly toward its nearest corner
      const movedDist = Math.hypot(this.x - prevX, this.y - prevY);
      if (hitObs && movedDist < this.moveSpeed * dt * 0.5) {
        this.stuckTimer += dt;
        // Choose side toward nearest clear corner when first encountering obstacle
        if (this.stuckTimer <= dt * 1.5) {
          const obsCenterX = hitObs.x + hitObs.width / 2;
          const obsCenterY = hitObs.y + hitObs.height / 2;
          if (Math.abs(dx) >= Math.abs(dy)) {
            this._steerAxis = 'y';
            this._steerDir = this.y < obsCenterY ? -1 : 1;
          } else {
            this._steerAxis = 'x';
            this._steerDir = this.x < obsCenterX ? -1 : 1;
          }
        } else if (this.stuckTimer > 2.5) {
          this._steerDir *= -1;
          this.stuckTimer = 0.1;
        }

        if (this._steerAxis === 'y') {
          this.y += this._steerDir * this.moveSpeed * dt;
        } else {
          this.x += this._steerDir * this.moveSpeed * dt;
        }
        for (const obs of staticObstacles || []) {
          Collision.resolveCircleRect(this, obs);
        }
      } else {
        this.stuckTimer = 0;
      }

      // Clamp to site playable bounds
      if (bounds) {
        this.x = Collision.clamp(this.x, bounds.minX + this.radius, bounds.maxX - this.radius);
        this.y = Collision.clamp(this.y, bounds.minY + this.radius, bounds.maxY - this.radius);
      }

      if (Math.abs(vx) > 2) {
        this.facing = vx >= 0 ? 1 : -1;
      }
      this.walkPhase += dt * 11;
    }
  }

  class WorkerManager {
    constructor(workerConfigs = []) {
      this.workers = workerConfigs.map((cfg) => new Worker(cfg));
    }

    getById(id) {
      return this.workers.find((w) => w.id === id) || null;
    }

    getAssignedToTask(taskId) {
      return this.workers.filter((w) => w.assignedTaskId === taskId);
    }

    getArrivedAtTask(taskId) {
      return this.workers.filter(
        (w) =>
          w.assignedTaskId === taskId &&
          Math.hypot(w.x - w.targetX, w.y - w.targetY) <= 20
      );
    }

    /**
     * Assigns worker to task. Prevents simultaneous multi-tasking; supports clean reassignment
     * when allowReassign is true.
     */
    assignWorker(workerId, task, slotIndex = 0, allowReassign = true) {
      const worker = this.getById(workerId);
      if (!worker) return { ok: false, reason: 'Worker not found.' };
      if (!task) return { ok: false, reason: 'Task not found.' };

      if (task.status === 'locked') {
        return { ok: false, reason: 'Task prerequisites not completed yet.' };
      }
      if (task.status === 'completed' || task.status === 'failed') {
        return { ok: false, reason: 'Task is already closed.' };
      }

      if (worker.assignedTaskId === task.id) {
        return { ok: false, reason: `${worker.name} is already assigned to ${task.name}.` };
      }

      const currentForTask = this.getAssignedToTask(task.id);
      if (currentForTask.length >= task.requiredWorkers) {
        return { ok: false, reason: `${task.name} already has all ${task.requiredWorkers} required workers.` };
      }

      if (worker.isAssigned() && !allowReassign) {
        return { ok: false, reason: `${worker.name} is already busy on another task.` };
      }

      const previousTaskId = worker.assignedTaskId;
      worker.assignedTaskId = task.id;
      worker.utilized = true;

      // Position worker neatly around the task's work perimeter without overlapping existing slots
      const offsets = [
        { dx: -26, dy: 24 },
        { dx: 26, dy: 24 },
        { dx: 0, dy: -26 },
        { dx: -36, dy: -8 },
      ];
      const freeSlot = offsets.find((o) => {
        const sx = task.x + o.dx;
        const sy = task.y + o.dy;
        return !currentForTask.some(
          (w) => Math.hypot(w.targetX - sx, w.targetY - sy) < 4
        );
      });
      const slot = freeSlot || offsets[(currentForTask.length + slotIndex) % offsets.length];
      worker.setTarget(task.x + slot.dx, task.y + slot.dy);

      return { ok: true, worker, reassignedFrom: previousTaskId };
    }

    unassignWorker(workerId) {
      const worker = this.getById(workerId);
      if (!worker || !worker.isAssigned()) return false;
      const oldTaskId = worker.assignedTaskId;
      worker.assignedTaskId = null;
      worker.setTarget(worker.homeX, worker.homeY);
      return oldTaskId;
    }

    releaseWorkersForTask(taskId) {
      for (const w of this.workers) {
        if (w.assignedTaskId === taskId) {
          w.assignedTaskId = null;
          w.setTarget(w.homeX, w.homeY);
        }
      }
    }

    getSummary() {
      let available = 0;
      let assigned = 0;
      let working = 0;
      let utilized = 0;
      for (const w of this.workers) {
        if (w.isAssigned()) assigned++;
        else available++;
        if (w.state === 'working') working++;
        if (w.utilized) utilized++;
      }
      return {
        total: this.workers.length,
        available,
        assigned,
        working,
        utilized,
      };
    }
  }

  ns.Workers = {
    Worker,
    WorkerManager,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.Workers;
  }
})(typeof window !== 'undefined' ? window : globalThis);
