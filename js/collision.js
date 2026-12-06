(function (root) {
  'use strict';

  const ns = (root.G0291 = root.G0291 || {});

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function rectIntersects(a, b) {
    return (
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y
    );
  }

  function circleIntersectsRect(cx, cy, radius, rect) {
    const closestX = clamp(cx, rect.x, rect.x + rect.width);
    const closestY = clamp(cy, rect.y, rect.y + rect.height);
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < radius * radius;
  }

  /**
   * Resolves circle vs AABB penetration, pushing entity (x, y, radius) outside rect.
   * Returns true if a collision occurred.
   */
  function resolveCircleRect(entity, rect) {
    const r = entity.radius || 14;
    const closestX = clamp(entity.x, rect.x, rect.x + rect.width);
    const closestY = clamp(entity.y, rect.y, rect.y + rect.height);
    let dx = entity.x - closestX;
    let dy = entity.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= r * r) return false;

    const dist = Math.sqrt(distSq);
    if (dist > 0.0001) {
      const overlap = r - dist;
      entity.x += (dx / dist) * overlap;
      entity.y += (dy / dist) * overlap;
    } else {
      // Center is inside rect: push out along shortest axis
      const leftPen = entity.x - rect.x;
      const rightPen = rect.x + rect.width - entity.x;
      const topPen = entity.y - rect.y;
      const bottomPen = rect.y + rect.height - entity.y;
      const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
      if (minPen === leftPen) entity.x = rect.x - r;
      else if (minPen === rightPen) entity.x = rect.x + rect.width + r;
      else if (minPen === topPen) entity.y = rect.y - r;
      else entity.y = rect.y + rect.height + r;
    }
    return true;
  }

  /**
   * Moving construction vehicle / obstacle patrolling a lane or route.
   */
  class MovingBlocker {
    constructor(config) {
      this.id = config.id;
      this.kind = config.kind || 'truck'; // 'truck' | 'forklift' | 'excavator' | 'roadblock'
      this.label = config.label || 'Dump Truck';
      this.x = config.x;
      this.y = config.y;
      this.width = config.width || 68;
      this.height = config.height || 36;
      this.speed = config.speed || 90;
      this.waypoints = (config.waypoints || []).map((p) => ({ x: p.x, y: p.y }));
      this.currentWaypoint = 0;
      this.direction = 1; // 1 forward, -1 backward (ping-pong) or loop
      this.loop = Boolean(config.loop);
      this.facing = config.facing || 1;
      this.active = config.active !== undefined ? config.active : true;
      this.haltedByGate = false;
      this.gateId = config.gateId || null;
      this.blocksTaskId = config.blocksTaskId || null;
      this.activateAt = config.activateAt || 0;
      this.deactivateAt = config.deactivateAt || Infinity;
      this.wheelPhase = 0;
    }

    getRect() {
      return {
        x: this.x - this.width / 2,
        y: this.y - this.height / 2,
        width: this.width,
        height: this.height,
      };
    }

    update(dt, elapsedTime, gatesById) {
      if (elapsedTime < this.activateAt || elapsedTime > this.deactivateAt) {
        this.active = false;
        return;
      }
      this.active = true;

      // Check interactive traffic gate
      if (this.gateId && gatesById && gatesById[this.gateId]) {
        const gate = gatesById[this.gateId];
        if (gate.engaged) {
          this.haltedByGate = true;
          return;
        }
      }
      this.haltedByGate = false;

      if (!this.waypoints || this.waypoints.length < 2 || this.speed <= 0) return;

      const target = this.waypoints[this.currentWaypoint];
      const dx = target.x - this.x;
      const dy = target.y - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= 3) {
        if (this.loop) {
          this.currentWaypoint = (this.currentWaypoint + 1) % this.waypoints.length;
        } else {
          if (this.currentWaypoint >= this.waypoints.length - 1) this.direction = -1;
          else if (this.currentWaypoint <= 0) this.direction = 1;
          this.currentWaypoint += this.direction;
        }
        return;
      }

      const step = Math.min(dist, this.speed * dt);
      const vx = (dx / dist) * step;
      this.x += vx;
      this.y += (dy / dist) * step;
      if (Math.abs(vx) > 0.05) {
        this.facing = vx >= 0 ? 1 : -1;
      }
      this.wheelPhase += step * 0.18;
    }
  }

  ns.Collision = {
    clamp,
    rectIntersects,
    circleIntersectsRect,
    resolveCircleRect,
    MovingBlocker,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.Collision;
  }
})(typeof window !== 'undefined' ? window : globalThis);
