(function (root) {
  'use strict';

  const ns = (root.G0291 = root.G0291 || {});

  const MATERIAL_TYPES = ['bricks', 'cement', 'steel', 'planks'];

  const MATERIAL_META = {
    bricks: { key: 'bricks', name: 'Bricks', short: 'BRK', color: '#C84B31', icon: '🧱' },
    cement: { key: 'cement', name: 'Cement Bags', short: 'CEM', color: '#7B8794', icon: '🪨' },
    steel: { key: 'steel', name: 'Steel Rods', short: 'STL', color: '#3B82F6', icon: '🔩' },
    planks: { key: 'planks', name: 'Wooden Planks', short: 'WD', color: '#C58940', icon: '🪵' },
  };

  /**
   * Manages site material inventory, task allocations, wastage tracking,
   * scheduled material deliveries, and shortage events.
   */
  class ResourceManager {
    constructor(initialInventory = {}, deliveries = [], shortageEvents = []) {
      this.inventory = {};
      MATERIAL_TYPES.forEach((t) => {
        this.inventory[t] = Math.max(0, Number(initialInventory[t]) || 0);
      });

      this.consumedTotal = 0;
      this.wastedTotal = 0;
      this.deliveredTotal = 0;

      this.deliveries = (deliveries || []).map((d, idx) => ({
        id: d.id || `del-${idx + 1}`,
        label: d.label || `Supply Convoy #${idx + 1}`,
        triggerTime: Number(d.triggerTime) || 0,
        materials: { ...d.materials },
        status: 'scheduled', // 'scheduled' | 'arriving' | 'at_depot' | 'delivered'
        x: d.startX !== undefined ? d.startX : -90,
        y: d.y !== undefined ? d.y : 525,
        targetX: d.targetX !== undefined ? d.targetX : 145,
        unloadTimer: 0,
        unloadDuration: d.unloadDuration || 3.0,
      }));

      this.shortageEvents = (shortageEvents || []).map((s, idx) => ({
        id: s.id || `shortage-${idx + 1}`,
        triggerTime: Number(s.triggerTime) || 0,
        material: s.material || 'steel',
        amount: Number(s.amount) || 0,
        message: s.message || 'Supply disruption! Material stock reduced.',
        triggered: false,
      }));
    }

    getAvailable(type) {
      return this.inventory[type] || 0;
    }

    getAllInventory() {
      return { ...this.inventory };
    }

    hasSufficient(type, amount) {
      return this.getAvailable(type) >= amount;
    }

    canAffordRequirements(requirements) {
      for (const type of MATERIAL_TYPES) {
        const needed = requirements[type] || 0;
        if (this.getAvailable(type) < needed) return false;
      }
      return true;
    }

    /**
     * Allocates a specific material quantity from site inventory to a task.
     * Returns { ok, allocated, reason }.
     */
    allocateMaterialToTask(task, type, requestedAmount = null) {
      if (!MATERIAL_TYPES.includes(type)) {
        return { ok: false, allocated: 0, reason: `Unknown material: ${type}` };
      }
      if (!task || task.status === 'completed' || task.status === 'failed') {
        return { ok: false, allocated: 0, reason: 'Task is not active.' };
      }
      if (task.status === 'locked') {
        return { ok: false, allocated: 0, reason: 'Complete prerequisite tasks first.' };
      }

      const req = task.requiredMaterials[type] || 0;
      const cur = task.allocatedMaterials[type] || 0;
      const remainingNeed = Math.max(0, req - cur);

      if (remainingNeed <= 0) {
        return { ok: false, allocated: 0, reason: `${MATERIAL_META[type].name} already fulfilled.` };
      }

      const amount = requestedAmount === null ? remainingNeed : Math.min(remainingNeed, requestedAmount);
      const available = this.getAvailable(type);

      if (available <= 0) {
        return { ok: false, allocated: 0, reason: `Insufficient ${MATERIAL_META[type].name}!` };
      }

      const actual = Math.min(amount, available);
      this.inventory[type] -= actual;
      task.allocatedMaterials[type] = cur + actual;
      this.consumedTotal += actual;

      if (actual < amount) {
        return {
          ok: true,
          partial: true,
          allocated: actual,
          reason: `Partially allocated ${actual} ${MATERIAL_META[type].name} (stock low).`,
        };
      }

      return { ok: true, partial: false, allocated: actual, reason: '' };
    }

    /**
     * Allocates all missing materials for a task if available (or partial if configured).
     * By default, strictly prevents partial start if insufficient when strict=true,
     * or allocates each material type up to available stock.
     */
    allocateAllForTask(task, requireFull = false) {
      if (!task) return { ok: false, allocatedAny: false, missing: [] };
      if (task.status === 'locked') {
        return { ok: false, allocatedAny: false, reason: 'Task is locked by dependencies.', missing: [] };
      }
      if (task.status === 'completed' || task.status === 'failed') {
        return { ok: false, allocatedAny: false, reason: 'Task already finished.', missing: [] };
      }

      const missing = [];
      for (const type of MATERIAL_TYPES) {
        const need = Math.max(0, (task.requiredMaterials[type] || 0) - (task.allocatedMaterials[type] || 0));
        if (need > this.getAvailable(type)) {
          missing.push({ type, need, available: this.getAvailable(type) });
        }
      }

      if (requireFull && missing.length > 0) {
        const names = missing.map((m) => `${MATERIAL_META[m.type].name} (${m.available}/${m.need})`).join(', ');
        return {
          ok: false,
          allocatedAny: false,
          missing,
          reason: `Insufficient materials: ${names}`,
        };
      }

      let allocatedTotal = 0;
      for (const type of MATERIAL_TYPES) {
        const res = this.allocateMaterialToTask(task, type);
        allocatedTotal += res.allocated;
      }

      if (allocatedTotal === 0 && missing.length > 0) {
        const names = missing.map((m) => MATERIAL_META[m.type].name).join(', ');
        return { ok: false, allocatedAny: false, missing, reason: `Insufficient ${names}!` };
      }

      return {
        ok: missing.length === 0,
        allocatedAny: allocatedTotal > 0,
        missing,
        reason: missing.length > 0 ? 'Some materials still missing.' : '',
      };
    }

    /**
     * Reclaim allocated materials from an unstarted task (incurs 15% handling wastage).
     */
    reclaimFromTask(task) {
      if (!task || task.progress > 0 || task.status === 'completed') {
        return { ok: false, recovered: 0, wasted: 0 };
      }
      let recovered = 0;
      let wasted = 0;
      for (const type of MATERIAL_TYPES) {
        const amt = task.allocatedMaterials[type] || 0;
        if (amt > 0) {
          const keep = Math.floor(amt * 0.85);
          const loss = amt - keep;
          this.inventory[type] += keep;
          task.allocatedMaterials[type] = 0;
          this.consumedTotal = Math.max(0, this.consumedTotal - keep);
          this.wastedTotal += loss;
          recovered += keep;
          wasted += loss;
        }
      }
      return { ok: recovered > 0 || wasted > 0, recovered, wasted };
    }

    addMaterials(bundle) {
      let total = 0;
      for (const type of MATERIAL_TYPES) {
        const amt = Math.max(0, Number(bundle[type]) || 0);
        this.inventory[type] += amt;
        total += amt;
      }
      this.deliveredTotal += total;
      return total;
    }

    getNextScheduledDelivery(elapsedTime) {
      const upcoming = this.deliveries
        .filter((d) => d.status === 'scheduled')
        .sort((a, b) => a.triggerTime - b.triggerTime);
      if (upcoming.length === 0) return null;
      return {
        delivery: upcoming[0],
        secondsRemaining: Math.max(0, upcoming[0].triggerTime - elapsedTime),
      };
    }

    /**
     * Manually unload an arrived delivery truck immediately (click / E interaction).
     */
    unloadDeliveryNow(deliveryId) {
      const del = this.deliveries.find((d) => d.id === deliveryId);
      if (!del || (del.status !== 'at_depot' && del.status !== 'arriving')) {
        return { ok: false, amount: 0 };
      }
      del.status = 'delivered';
      const amount = this.addMaterials(del.materials);
      return { ok: true, amount, delivery: del };
    }

    update(dt, elapsedTime, callbacks = {}) {
      // Handle material deliveries
      for (const del of this.deliveries) {
        if (del.status === 'scheduled' && elapsedTime >= del.triggerTime) {
          del.status = 'arriving';
          if (callbacks.onTruckArrive) callbacks.onTruckArrive(del);
        } else if (del.status === 'arriving') {
          del.x += 170 * dt;
          if (del.x >= del.targetX) {
            del.x = del.targetX;
            del.status = 'at_depot';
            del.unloadTimer = 0;
          }
        } else if (del.status === 'at_depot') {
          del.unloadTimer += dt;
          if (del.unloadTimer >= del.unloadDuration) {
            del.status = 'delivered';
            const amount = this.addMaterials(del.materials);
            if (callbacks.onDeliveryComplete) callbacks.onDeliveryComplete(del, amount);
          }
        }
      }

      // Handle shortage events
      for (const ev of this.shortageEvents) {
        if (!ev.triggered && elapsedTime >= ev.triggerTime) {
          ev.triggered = true;
          const prev = this.inventory[ev.material] || 0;
          const lost = Math.min(prev, ev.amount);
          this.inventory[ev.material] = Math.max(0, prev - ev.amount);
          if (callbacks.onShortage) callbacks.onShortage(ev, lost);
        }
      }
    }

    getEfficiencyScore(totalTasks = 1, missedTasks = 0) {
      const totalHandled = this.consumedTotal + this.wastedTotal;
      let matEff = 100;
      if (totalHandled > 0) {
        matEff = Math.round(((this.consumedTotal - this.wastedTotal * 0.5) / totalHandled) * 100);
      }
      const penalty = missedTasks * Math.round(60 / Math.max(1, totalTasks));
      return Math.max(0, Math.min(100, matEff - penalty));
    }
  }

  ns.Resources = {
    MATERIAL_TYPES,
    MATERIAL_META,
    ResourceManager,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.Resources;
  }
})(typeof window !== 'undefined' ? window : globalThis);
