/*
 * 羊群模拟（与渲染无关，可在 Node 里做单元测试）。
 * 每只羊都是独立的：自己挑目标点、自己掌握步速、自己决定什么时候停下来休息或低头吃草。
 * 这里没有任何鱼群 / Boids 规则（不读邻居的位置、方向或数量，也没有共享的牧场点和聚散节律）。
 * 唯一的「群体」概念只是 SheepHerd 里保存了这张列表。
 * 边缘规则：即将走到屏幕边缘时，随机选一个朝屏幕内部的方向走一小段，再继续自己的散步。
 * 这是侧视视角的羊：走路以水平方向为主，纵向只是缓慢漂移。
 */
(function (global) {
  "use strict";

  const TAU = Math.PI * 2;
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  const random = (lo, hi) => lo + Math.random() * (hi - lo);

  const SETTINGS = {
    minSpeed: 24, // 最慢的巡航速度（像素/秒）
    maxSpeed: 52, // 最快的巡航速度（像素/秒）
    acceleration: 48, // 走路时的转向加速度（像素/秒²）
    steeringGain: 2.6, // 转向响应速度
    verticalSpeedRatio: 0.42, // 走路时纵向速度最多是当前巡航速度的多少倍
    arriveRadius: 8, // 离目标点多近算走到了（像素）
    targetTimeMin: 12, // 一个目标点最少坚持多久（秒），没走到也会换一个
    targetTimeMax: 20, // 一个目标点最多坚持多久（秒）
    idleTimeMin: 0.6, // 走到目标后停下来歇一会儿的最短时间（秒）
    idleTimeMax: 1.8, // 走到目标后停下来歇一会儿的最长时间（秒）
    grazeChancePerSecond: 0.05, // 走路时每秒决定低头吃草的概率
    grazeAtStopChance: 0.45, // 走到目标点后直接停下来吃草的概率（需冷却结束）
    grazeTimeMin: 1.8, // 吃草最短持续多久（秒）
    grazeTimeMax: 3.6, // 吃草最长持续多久（秒）
    grazeCooldownMin: 5, // 两次吃草之间至少隔多久（秒）
    grazeCooldownMax: 10, // 两次吃草之间最多隔多久（秒）
    edgeMargin: 105, // 距离边缘多少像素时触发随机转向
    edgePadding: 32, // 羊身中心离边缘的最小距离
    escapeTimeMin: 0.8, // 随机转向至少保持多久（秒）
    escapeTimeMax: 1.4, // 随机转向最多保持多久（秒）
  };

  const ESCAPE_ACCELERATION = 2.4; // 边缘换向时用更大的加速度，确保及时转身
  const ESCAPE_SPEED_UP = 1.2; // 边缘换向时的起步速度是 minSpeed 的多少倍
  const DECELERATION = 2; // 停下来时减速度是 acceleration 的多少倍

  const MIN_WIDTH = 200;
  const MIN_HEIGHT = 160;

  // ---- 托盘菜单可选的设置（KEY 与 main.js 里菜单的 key 一致） ----
  // 体型倍率范围
  const SIZE_RANGES = {
    small: [0.84, 0.96], // 约 0.9 倍
    medium: [1.14, 1.26], // 约 1.2 倍
    large: [1.44, 1.56], // 约 1.5 倍
    mixed: [0.84, 1.56], // 小～大之间随机
  };
  // 速度倍率：slow / normal / fast 是固定倍率，mixed 是每只羊随机取两数之间的倍率
  const SPEED_FACTORS = { slow: 0.65, normal: 1, fast: 1.45, mixed: [0.65, 1.45] };
  // 羊毛配色编号：数字必须和 renderer.js 的 WOOL_PALETTES 下标一一对应
  const COLOR_TONES = {
    natural: [0, 1, 2, 3, 4], // 奶油白、燕麦、浅灰、奶茶、暖灰
    white: [5], // 纯白
    dark: [6, 7], // 炭灰、可可
    pastel: [8, 9, 10, 11], // 柔粉、薄荷、天蓝、奶黄
    mixed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  };
  // 活动范围占整个覆盖层的比例（像素位置由 regionRect() 换算）
  const REGIONS = {
    full: { x: 0, y: 0, w: 1, h: 1 },
    top: { x: 0, y: 0, w: 1, h: 0.5 },
    bottom: { x: 0, y: 0.5, w: 1, h: 0.5 },
    left: { x: 0, y: 0, w: 0.5, h: 1 },
    right: { x: 0.5, y: 0, w: 0.5, h: 1 },
    center: { x: 0.2, y: 0.2, w: 0.6, h: 0.6 },
  };
  const DEFAULT_OPTIONS = { size: "mixed", speed: "normal", color: "natural", range: "full" };

  function normalizeOptions(options) {
    const source = options && typeof options === "object" ? options : {};
    const pick = (map, key, fallback) =>
      typeof key === "string" && Object.prototype.hasOwnProperty.call(map, key) ? key : fallback;
    return {
      size: pick(SIZE_RANGES, source.size, DEFAULT_OPTIONS.size),
      speed: pick(SPEED_FACTORS, source.speed, DEFAULT_OPTIONS.speed),
      color: pick(COLOR_TONES, source.color, DEFAULT_OPTIONS.color),
      range: pick(REGIONS, source.range, DEFAULT_OPTIONS.range),
    };
  }

  /** 把活动范围设置换算成覆盖层里的像素矩形；宽高会先按最小尺寸限制。 */
  function regionRect(width, height, rangeId) {
    const safeWidth = Math.max(MIN_WIDTH, width);
    const safeHeight = Math.max(MIN_HEIGHT, height);
    const fraction = REGIONS[rangeId] || REGIONS.full;
    const x0 = Math.round(safeWidth * fraction.x);
    const y0 = Math.round(safeHeight * fraction.y);
    const x1 = Math.round(safeWidth * (fraction.x + fraction.w));
    const y1 = Math.round(safeHeight * (fraction.y + fraction.h));
    return { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
  }

  /**
   * 返回一个角度区间 [min, max]：所有角度都指向远离所触碰边缘的方向。
   * 例如碰到左边缘时，方向必须朝右；同时碰到上边缘时，方向必须朝右下。
   */
  function inwardAngleRange(hitLeft, hitRight, hitTop, hitBottom, inset = 0.22) {
    const H = Math.PI / 2;
    if (hitLeft && hitTop) return [inset, H - inset];
    if (hitTop && hitRight) return [H + inset, Math.PI - inset];
    if (hitRight && hitBottom) return [Math.PI + inset, 3 * H - inset];
    if (hitBottom && hitLeft) return [3 * H + inset, TAU - inset];
    if (hitLeft) return [-H + inset, H - inset];
    if (hitRight) return [H + inset, 3 * H - inset];
    if (hitTop) return [inset, Math.PI - inset];
    if (hitBottom) return [Math.PI + inset, TAU - inset];
    return null;
  }

  class Sheep {
    constructor(herd) {
      this.herd = herd;

      // 外观（由渲染器读取）
      this.facing = Math.random() < 0.5 ? -1 : 1; // 侧视朝向：1 朝右，-1 朝左
      this.phase = random(0, TAU); // 眨眼与摆尾相位
      this.walkPhase = random(0, TAU); // 迈腿相位
      const sizeRange = SIZE_RANGES[herd.options.size];
      this.scale = random(sizeRange[0], sizeRange[1]); // 体型大小（由菜单设置决定范围）
      const tones = COLOR_TONES[herd.options.color];
      this.tone = tones[Math.floor(Math.random() * tones.length)]; // 羊毛配色（由菜单设置决定可选色）
      this.hasHorns = Math.random() < 0.38; // 是不是有角的羊

      // 自己的节奏：速度档位决定每只羊的速度倍率，具体巡航速度仍有随机差异
      const speedValue = SPEED_FACTORS[herd.options.speed];
      this.speedFactor = Array.isArray(speedValue) ? random(speedValue[0], speedValue[1]) : speedValue;
      this.cruiseSpeed = random(SETTINGS.minSpeed, SETTINGS.maxSpeed) * this.speedFactor;
      this.grazeCooldown = random(2, 7);
      this.grazeCount = 0;
      this.escapes = 0;
      this.targetsPicked = 0;

      // 状态：walk 散步 / idle 站着歇会儿 / graze 低头吃草
      this.mode = "idle";
      this.target = null; // 这只羊自己的目标点，不与其他羊共享
      this.targetTime = 0; // 当前目标还剩多少秒
      this.idleTimer = 0;
      this.grazeTimer = 0;
      this.grazeAmount = 0; // 0 = 抬头，1 = 完全低头吃草
      this.escape = null; // 走到边缘时的临时换向（自己的）

      this.x = 0;
      this.y = 0;
      this.vx = 0;
      this.vy = 0;
      this.ax = 0;
      this.ay = 0;
      this.speed = 0;

      this.spawn();

      // 开场时大部分羊在走，少数先在原地歇一下，避免所有羊同时起步
      if (Math.random() < 0.25) {
        this.mode = "idle";
        this.idleTimer = random(SETTINGS.idleTimeMin, SETTINGS.idleTimeMax);
      } else {
        this.enterWalk();
      }
    }

    spawn() {
      const region = this.herd.region;
      const pad = SETTINGS.edgePadding;
      const minX = region.x + Math.min(pad, region.width / 2);
      const maxX = region.x + region.width - Math.min(pad, region.width / 2);
      const minY = region.y + Math.min(pad, region.height / 2);
      const maxY = region.y + region.height - Math.min(pad, region.height / 2);
      this.x = random(minX, Math.max(minX + 1, maxX));
      this.y = random(minY, Math.max(minY + 1, maxY));
      this.vx = 0;
      this.vy = 0;
      this.ax = 0;
      this.ay = 0;
      this.speed = 0;
      this.escape = null;
      this.target = null;
      this.grazeTimer = 0;
      this.grazeAmount = 0;
    }

    /** 在屏幕内部随机挑一个自己的目标点；尽量和当前位置拉开一点水平距离，走起来才像散步。 */
    pickTarget() {
      const region = this.herd.region;
      const padX = Math.max(0, Math.min(56, region.width / 2 - 1));
      const padY = Math.max(0, Math.min(50, region.height / 2 - 1));
      // 目标点可以靠近活动范围的边缘：走到边缘附近时会被「随机换向」挡回来，
      // 这样羊会真正走遍整块活动范围，而不是只在中间一小块地方打转。
      const minX = region.x + padX;
      const maxX = Math.max(minX + 1, region.x + region.width - padX);
      const minY = region.y + padY;
      const maxY = Math.max(minY + 1, region.y + region.height - padY);
      const minDx = Math.min(150, (maxX - minX) * 0.42);
      const minDist = Math.min(260, Math.hypot(maxX - minX, maxY - minY) * 0.42);

      let best = null;
      let bestScore = -1;
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const tx = random(minX, maxX);
        const ty = random(minY, maxY);
        const dx = tx - this.x;
        const dy = ty - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= 4 && Math.abs(dx) >= minDx && dist >= minDist) {
          best = { x: tx, y: ty };
          break;
        }
        const score = Math.min(dist, minDist) + Math.min(Math.abs(dx), minDx);
        if (score > bestScore) {
          bestScore = score;
          best = { x: tx, y: ty };
        }
      }

      this.target = best;
      this.targetTime = random(SETTINGS.targetTimeMin, SETTINGS.targetTimeMax);
      this.targetsPicked += 1;
    }

    /** 开始走路：挑一个新目标点。 */
    enterWalk() {
      this.mode = "walk";
      this.idleTimer = 0;
      this.grazeTimer = 0;
      this.target = null;
      this.pickTarget();
    }

    /** 走到目标点：多半歇一会儿，冷却结束时也可能直接低头吃草。 */
    arrive() {
      if (this.grazeCooldown <= 0 && Math.random() < SETTINGS.grazeAtStopChance) {
        this.startGrazing();
      } else {
        this.mode = "idle";
        this.target = null;
        this.idleTimer = random(SETTINGS.idleTimeMin, SETTINGS.idleTimeMax);
      }
    }

    startGrazing() {
      this.mode = "graze";
      this.target = null;
      this.grazeTimer = random(SETTINGS.grazeTimeMin, SETTINGS.grazeTimeMax);
      this.grazeCount += 1;
      this.herd.grazeEvents += 1;
    }

    /** 随机挑一个向内的方向，并在一小段时间内朝它走。 */
    startEscape(hitLeft, hitRight, hitTop, hitBottom) {
      const range = inwardAngleRange(hitLeft, hitRight, hitTop, hitBottom);
      if (!range) return;
      const angle = random(range[0], range[1]);
      const speed = random(SETTINGS.minSpeed * ESCAPE_SPEED_UP, SETTINGS.maxSpeed) * this.speedFactor;
      this.escape = {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        timeLeft: random(SETTINGS.escapeTimeMin, SETTINGS.escapeTimeMax),
      };
      // 换向结束后重新散步，不沿用它原本可能还朝着屏幕外的旧目标
      this.mode = "walk";
      this.target = null;
      this.grazeTimer = 0;
      this.idleTimer = 0;
      this.escapes += 1;
      this.herd.edgeEscapes += 1;
    }

    /** 窗口尺寸变化后，把自己和状态收回新的活动范围。 */
    onResize() {
      const region = this.herd.region;
      const pad = SETTINGS.edgePadding;
      const minX = region.x + Math.min(pad, region.width / 2);
      const maxX = region.x + region.width - Math.min(pad, region.width / 2);
      const minY = region.y + Math.min(pad, region.height / 2);
      const maxY = region.y + region.height - Math.min(pad, region.height / 2);
      this.x = clamp(this.x, minX, Math.max(minX, maxX));
      this.y = clamp(this.y, minY, Math.max(minY, maxY));
      this.escape = null;
      if (this.mode === "walk") {
        this.enterWalk();
      } else {
        this.target = null;
      }
    }

    update(step) {
      const herd = this.herd;
      const region = herd.region;
      const {
        acceleration,
        steeringGain,
        verticalSpeedRatio,
        arriveRadius,
        grazeChancePerSecond,
        grazeTimeMin,
        grazeTimeMax,
        grazeCooldownMin,
        grazeCooldownMax,
        idleTimeMin,
        idleTimeMax,
        edgeMargin,
        edgePadding,
      } = SETTINGS;
      const margin = Math.min(edgeMargin, Math.min(region.width, region.height) * 0.22);
      // 速度档位通过倍率同时作用于巡航速度、加速度和上限，慢羊 / 快羊都很自然
      const accel = acceleration * this.speedFactor;
      const speedLimit = SETTINGS.maxSpeed * this.speedFactor;

      // 吃草冷却只在自己没有低头吃草时计时
      if (this.mode !== "graze" && this.grazeCooldown > 0) {
        this.grazeCooldown = Math.max(0, this.grazeCooldown - step);
      }

      // 1. 到点、超时和临时转向的计时
      if (this.escape) {
        this.escape.timeLeft -= step;
        if (this.escape.timeLeft <= 0 || !herd.isNearEdge(this, margin)) {
          this.escape = null;
          this.enterWalk();
        }
      }

      if (!this.escape) {
        if (this.mode === "graze") {
          this.grazeTimer -= step;
          if (this.grazeTimer <= 0) {
            this.grazeTimer = 0;
            this.grazeCooldown = random(grazeCooldownMin, grazeCooldownMax);
            this.enterWalk();
          }
        } else if (this.mode === "idle") {
          this.idleTimer -= step;
          if (this.idleTimer <= 0) {
            this.idleTimer = 0;
            this.enterWalk();
          }
        } else {
          this.targetTime -= step;

          // 靠近边缘且仍朝外走：随机选一个朝屏幕内部的方向（这里不看任何别的羊）
          const nearLeft = this.x < region.x + margin;
          const nearRight = this.x > region.x + region.width - margin;
          const nearTop = this.y < region.y + margin;
          const nearBottom = this.y > region.y + region.height - margin;
          const approaching =
            (nearLeft && this.vx < 0) ||
            (nearRight && this.vx > 0) ||
            (nearTop && this.vy < 0) ||
            (nearBottom && this.vy > 0);
          if (approaching) {
            this.startEscape(nearLeft, nearRight, nearTop, nearBottom);
          } else if (this.grazeCooldown <= 0 && Math.random() < step * grazeChancePerSecond) {
            // 走着走着忽然想停下来吃两口草
            this.startGrazing();
          }
        }
      }

      // 2. 散步时处理自己的目标点
      if (!this.escape && this.mode === "walk") {
        if (!this.target) this.pickTarget();
        const dx = this.target.x - this.x;
        const dy = this.target.y - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= arriveRadius) {
          this.arrive();
        } else if (this.targetTime <= 0) {
          this.pickTarget();
        }
      }

      // 3. 朝自己的目标走 / 从临时转向里走 / 停下来慢慢减速
      let desiredVx = null;
      let desiredVy = null;
      let maxAccel = accel;
      if (this.escape) {
        desiredVx = this.escape.vx;
        desiredVy = this.escape.vy;
        maxAccel = accel * ESCAPE_ACCELERATION;
      } else if (this.mode === "walk" && this.target) {
        const dx = this.target.x - this.x;
        const dy = this.target.y - this.y;
        const dist = Math.max(1e-6, Math.hypot(dx, dy));
        const pace = this.cruiseSpeed * clamp(dist / 70, 0.55, 1);
        desiredVx = (dx / dist) * pace;
        const maxVy = pace * verticalSpeedRatio;
        desiredVy = clamp((dy / dist) * pace, -maxVy, maxVy);
      }

      let ax = 0;
      let ay = 0;
      if (desiredVx !== null) {
        ax = (desiredVx - this.vx) * steeringGain;
        ay = (desiredVy - this.vy) * steeringGain;
        const aLength = Math.hypot(ax, ay);
        if (aLength > maxAccel) {
          ax = (ax / aLength) * maxAccel;
          ay = (ay / aLength) * maxAccel;
        }
        this.vx += ax * step;
        this.vy += ay * step;
      } else {
        // 歇着或吃草：慢慢停下来
        const currentSpeed = Math.hypot(this.vx, this.vy);
        const nextSpeed = Math.max(0, currentSpeed - accel * DECELERATION * step);
        if (currentSpeed > 0) {
          this.vx = (this.vx / currentSpeed) * nextSpeed;
          this.vy = (this.vy / currentSpeed) * nextSpeed;
        }
      }
      this.ax = ax;
      this.ay = ay;

      // 速度上限（包括临时转向）
      let speed = Math.hypot(this.vx, this.vy);
      if (speed > speedLimit) {
        this.vx = (this.vx / speed) * speedLimit;
        this.vy = (this.vy / speed) * speedLimit;
        speed = speedLimit;
      }

      this.x += this.vx * step;
      this.y += this.vy * step;

      // 兜底：万一碰到或越过边界，拉回安全区并立刻换一个随机朝内的方向
      const minX = region.x + Math.min(edgePadding, region.width / 2);
      const maxX = region.x + region.width - Math.min(edgePadding, region.width / 2);
      const minY = region.y + Math.min(edgePadding, region.height / 2);
      const maxY = region.y + region.height - Math.min(edgePadding, region.height / 2);
      let clampedLeft = false;
      let clampedRight = false;
      let clampedTop = false;
      let clampedBottom = false;
      if (this.x < minX) { this.x = minX; clampedLeft = true; }
      else if (this.x > maxX) { this.x = maxX; clampedRight = true; }
      if (this.y < minY) { this.y = minY; clampedTop = true; }
      else if (this.y > maxY) { this.y = maxY; clampedBottom = true; }
      if (clampedLeft || clampedRight || clampedTop || clampedBottom) {
        this.escape = null;
        this.startEscape(clampedLeft, clampedRight, clampedTop, clampedBottom);
        ax = 0;
        ay = 0;
      }

      if (Math.abs(this.vx) > 2) this.facing = this.vx >= 0 ? 1 : -1;
      if (speed > 1.5) this.walkPhase += step * (0.7 + speed / 12);

      // 低头程度平滑变化，渲染器用它来画低下的头和脚边的小草
      const grazeTarget = this.mode === "graze" ? 1 : 0;
      this.grazeAmount += (grazeTarget - this.grazeAmount) * (1 - Math.exp(-step * 7));

      this.speed = Math.hypot(this.vx, this.vy);
    }
  }

  class SheepHerd {
    constructor(width, height, count, options) {
      this.width = Math.max(MIN_WIDTH, width);
      this.height = Math.max(MIN_HEIGHT, height);
      this.options = normalizeOptions(options);
      this.region = regionRect(this.width, this.height, this.options.range);
      this.time = 0;
      this.edgeEscapes = 0;
      this.grazeEvents = 0;
      this.sheep = [];
      this.setCount(count);
    }

    get count() {
      return this.sheep.length;
    }

    setCount(count) {
      const next = Math.max(1, Math.round(count));
      while (this.sheep.length < next) this.sheep.push(new Sheep(this));
      if (this.sheep.length > next) this.sheep.length = next;
    }

    resize(width, height) {
      this.width = Math.max(MIN_WIDTH, width);
      this.height = Math.max(MIN_HEIGHT, height);
      this.region = regionRect(this.width, this.height, this.options.range);
      for (const sheep of this.sheep) sheep.onResize();
    }

    isNearEdge(sheep, margin) {
      const region = this.region;
      return (
        sheep.x < region.x + margin ||
        sheep.x > region.x + region.width - margin ||
        sheep.y < region.y + margin ||
        sheep.y > region.y + region.height - margin
      );
    }

    update(dt) {
      const step = clamp(dt, 0, 0.05);
      this.time += step;
      // 每只羊只更新自己的状态，互相之间没有任何读取或影响
      for (const sheep of this.sheep) sheep.update(step);
    }
  }

  const api = {
    SheepHerd,
    SETTINGS,
    inwardAngleRange,
    SIZE_RANGES,
    SPEED_FACTORS,
    COLOR_TONES,
    REGIONS,
    DEFAULT_OPTIONS,
    normalizeOptions,
    regionRect,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.SheepHerd = SheepHerd;
  global.SheepHerdAPI = api;
})(typeof window !== "undefined" ? window : globalThis);
