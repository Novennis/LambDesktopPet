"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  SheepHerd,
  SETTINGS,
  inwardAngleRange,
  SIZE_RANGES,
  SPEED_FACTORS,
  COLOR_TONES,
  DEFAULT_OPTIONS,
  normalizeOptions,
} = require("../src/renderer/herd.js");

// 固定随机种子，保证测试结果稳定可复现；每组行为测试开始前都会回到同一个种子。
let seed = 20261229;
Math.random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
function resetSeed() {
  seed = 20261229;
}

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log("  ✓ " + name);
}

function snapshotSheep(sheep) {
  return JSON.parse(JSON.stringify({
    x: sheep.x, y: sheep.y, vx: sheep.vx, vy: sheep.vy, ax: sheep.ax, ay: sheep.ay,
    speed: sheep.speed, facing: sheep.facing, walkPhase: sheep.walkPhase,
    mode: sheep.mode,
    target: sheep.target ? { ...sheep.target } : null,
    targetTime: sheep.targetTime, idleTimer: sheep.idleTimer,
    grazeTimer: sheep.grazeTimer, grazeCooldown: sheep.grazeCooldown,
    grazeAmount: sheep.grazeAmount, grazeCount: sheep.grazeCount,
    escapes: sheep.escapes, targetsPicked: sheep.targetsPicked,
    cruiseSpeed: sheep.cruiseSpeed,
    escape: sheep.escape ? { ...sheep.escape } : null,
  }));
}
function restoreSheep(sheep, state) {
  Object.assign(sheep, state);
  sheep.escape = state.escape ? { ...state.escape } : null;
  sheep.target = state.target ? { ...state.target } : null;
}

console.log("羊群自主散步测试");

check("边缘随机方向都指向屏幕内部", () => {
  resetSeed();
  const cases = {
    左边: [true, false, false, false],
    右边: [false, true, false, false],
    上边: [false, false, true, false],
    下边: [false, false, false, true],
    左上角: [true, false, true, false],
    右上角: [false, true, true, false],
    右下角: [false, true, false, true],
    左下角: [true, false, false, true],
  };
  for (const [name, [left, right, top, bottom]] of Object.entries(cases)) {
    const range = inwardAngleRange(left, right, top, bottom);
    assert.ok(range, name + " 应有角度区间");
    for (let i = 0; i < 200; i += 1) {
      const angle = range[0] + Math.random() * (range[1] - range[0]);
      const vx = Math.cos(angle);
      const vy = Math.sin(angle);
      if (left) assert.ok(vx > 0, name + " 应朝右");
      if (right) assert.ok(vx < 0, name + " 应朝左");
      if (top) assert.ok(vy > 0, name + " 应朝下");
      if (bottom) assert.ok(vy < 0, name + " 应朝上");
    }
  }
});

check("即将碰到左边缘时随机换向并走回内部", () => {
  resetSeed();
  const herd = new SheepHerd(800, 600, 1);
  const sheep = herd.sheep[0];
  sheep.x = SETTINGS.edgePadding + 2;
  sheep.y = 300;
  sheep.vx = -60;
  sheep.vy = 0;
  sheep.escape = null;
  sheep.mode = "walk";
  sheep.grazeTimer = 0;
  sheep.grazeCooldown = 99;
  sheep.target = { x: 400, y: 300 };
  sheep.targetTime = 50;
  herd.edgeEscapes = 0;
  sheep.escapes = 0;
  herd.update(1 / 60);
  assert.equal(sheep.escapes, 1, "应触发一次随机转向");
  assert.equal(herd.edgeEscapes, 1);
  assert.ok(sheep.escape && sheep.escape.vx > 0, "新方向应朝向屏幕内部");
  for (let i = 0; i < 150; i += 1) herd.update(1 / 60);
  assert.ok(sheep.x > SETTINGS.edgePadding + 20, "应已走回屏幕内部，实际 x=" + sheep.x.toFixed(1));
});

check("60 秒模拟不越界、速度有限、边缘随机转向有发生", () => {
  resetSeed();
  const width = 960;
  const height = 540;
  const herd = new SheepHerd(width, height, 10);
  const dt = 1 / 60;
  for (let frame = 0; frame < 60 * 60; frame += 1) {
    herd.update(dt);
    for (const sheep of herd.sheep) {
      assert.ok(Number.isFinite(sheep.x) && Number.isFinite(sheep.y), "位置必须是有限数");
      assert.ok(Number.isFinite(sheep.vx) && Number.isFinite(sheep.vy), "速度必须是有限数");
      assert.ok(Number.isFinite(sheep.speed) && sheep.speed >= 0, "速率必须是非负有限数");
      assert.ok(sheep.x >= SETTINGS.edgePadding - 1e-6 && sheep.x <= width - SETTINGS.edgePadding + 1e-6, "x 越界: " + sheep.x);
      assert.ok(sheep.y >= SETTINGS.edgePadding - 1e-6 && sheep.y <= height - SETTINGS.edgePadding + 1e-6, "y 越界: " + sheep.y);
      assert.ok(sheep.speed <= SETTINGS.maxSpeed + 1e-3, "速度越界: " + sheep.speed);
      assert.ok(sheep.grazeAmount >= 0 && sheep.grazeAmount <= 1);
      assert.ok(["walk", "idle", "graze"].includes(sheep.mode), "未知状态: " + sheep.mode);
      if (sheep.target) {
        assert.ok(sheep.target.x >= 56 && sheep.target.x <= width - 56, "目标点 x 越界");
        assert.ok(sheep.target.y >= 50 && sheep.target.y <= height - 50, "目标点 y 越界");
      }
    }
  }
  assert.ok(herd.edgeEscapes > 0, "60 秒内应有羊碰到边缘并随机转向");
  assert.ok(herd.time > 59);
  console.log("    （60 秒共触发边缘随机转向 " + herd.edgeEscapes + " 次）");
});
check("不再有鱼群 / Boids 规则，每只羊只朝自己的目标走", () => {
  resetSeed();
  const boidsKeys = [
    "perceptionRadius", "separationRadius", "separationWeight", "alignmentWeight",
    "cohesionWeight", "crowdRadius", "crowdThreshold", "crowdWeight",
    "pastureWeight", "pastureRadius", "pastureSpeed", "scatterWeight",
    "gatherTimeMin", "gatherTimeMax", "scatterTimeMin", "scatterTimeMax",
    "moodBlend", "grazeRadius",
  ];
  for (const key of boidsKeys) {
    assert.ok(!(key in SETTINGS), "不应再保留鱼群 / 群聚参数: " + key);
  }

  const herd = new SheepHerd(1000, 600, 6);
  for (const key of ["mood", "social", "pasture", "pastureCenter", "pastureTarget", "scatterEvents"]) {
    assert.equal(herd[key], undefined, "不应再有共享的聚散状态: " + key);
  }
  const focus = herd.sheep[0];
  const others = herd.sheep.slice(1);
  focus.mode = "walk";
  focus.x = 400;
  focus.y = 300;
  focus.vx = 10;
  focus.vy = 0;
  focus.facing = 1;
  focus.target = { x: 700, y: 330 };
  focus.targetTime = 50;
  focus.idleTimer = 0;
  focus.grazeTimer = 0;
  focus.grazeCooldown = 99;
  focus.escape = null;
  const before = snapshotSheep(focus);

  const randomBackup = Math.random;
  Math.random = () => 0.999; // 固定成一个不会触发吃草事件的值，只比较运动本身
  try {
    herd.update(1 / 60);
    const alone = { x: focus.x, y: focus.y, vx: focus.vx, vy: focus.vy };

    restoreSheep(focus, before);
    // 把其他羊全都叠到它身上，速度方向还相反；如果还有群聚逻辑，它的移动一定会变。
    for (const other of others) {
      other.mode = "walk";
      other.escape = null;
      other.x = focus.x;
      other.y = focus.y;
      other.vx = -focus.vx;
      other.vy = -focus.vy;
      other.target = { x: 100, y: 100 };
      other.targetTime = 50;
      other.idleTimer = 0;
      other.grazeTimer = 0;
      other.grazeCooldown = 99;
    }
    herd.update(1 / 60);
    const crowded = { x: focus.x, y: focus.y, vx: focus.vx, vy: focus.vy };
    assert.deepEqual(crowded, alone, "附近有没有别的羊、别的羊朝哪走，都不应改变这只羊的移动");
    assert.notEqual(focus.target, others[0].target, "每只羊的目标点应是自己的对象，不共享");
  } finally {
    Math.random = randomBackup;
  }
});

check("羊会自己走路、歇脚、停下来吃草", () => {
  resetSeed();
  const herd = new SheepHerd(1229, 650, 7);
  const modesSeen = new Set();
  let grazeSamples = 0;
  for (let frame = 0; frame < 150 * 60; frame += 1) {
    herd.update(1 / 60);
    for (const sheep of herd.sheep) modesSeen.add(sheep.mode);
    if (frame % 30 === 0 && herd.time > 20) {
      if (herd.sheep.some((sheep) => sheep.mode === "graze")) grazeSamples += 1;
    }
  }
  for (const mode of ["walk", "idle", "graze"]) {
    assert.ok(modesSeen.has(mode), "应该观察到状态: " + mode);
  }
  assert.ok(herd.grazeEvents >= 15, "150 秒内应有多次吃草事件，实际 " + herd.grazeEvents);
  assert.ok(grazeSamples >= 20, "应多次观察到羊低头吃草，实际 " + grazeSamples + " 次画面采样");
  for (const [index, sheep] of herd.sheep.entries()) {
    assert.ok(sheep.grazeCount >= 2, "第 " + (index + 1) + " 只羊也应该吃过草，实际 " + sheep.grazeCount);
    assert.ok(sheep.targetsPicked >= 8, "第 " + (index + 1) + " 只羊应该多次自己换目标，实际 " + sheep.targetsPicked);
  }
  assert.ok(herd.edgeEscapes > 0, "150 秒内应该有羊走到边缘后随机换向");
  console.log("    （150 秒内吃草事件 " + herd.grazeEvents + " 次，观察到吃草的采样 " + grazeSamples
    + " 次；每只羊换目标 " + herd.sheep.map((sheep) => sheep.targetsPicked).join("/")
    + " 次，吃草 " + herd.sheep.map((sheep) => sheep.grazeCount).join("/") + " 次；边缘换向 " + herd.edgeEscapes + " 次）");
});

check("180 秒里每只羊都自己走遍了大半个屏幕", () => {
  resetSeed();
  const width = 1229;
  const height = 650;
  const herd = new SheepHerd(width, height, 7);
  const bounds = herd.sheep.map((sheep) => ({
    minX: sheep.x, maxX: sheep.x, minY: sheep.y, maxY: sheep.y,
  }));
  let nearestSum = 0;
  let spanW = 0;
  let spanH = 0;
  let samples = 0;
  for (let frame = 0; frame < 180 * 60; frame += 1) {
    herd.update(1 / 60);
    for (let i = 0; i < herd.sheep.length; i += 1) {
      const sheep = herd.sheep[i];
      bounds[i].minX = Math.min(bounds[i].minX, sheep.x);
      bounds[i].maxX = Math.max(bounds[i].maxX, sheep.x);
      bounds[i].minY = Math.min(bounds[i].minY, sheep.y);
      bounds[i].maxY = Math.max(bounds[i].maxY, sheep.y);
    }
    if (frame % 30 !== 0 || herd.time <= 20) continue;
    let nearest = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < herd.sheep.length; i += 1) {
      const a = herd.sheep[i];
      let closest = Infinity;
      for (let j = 0; j < herd.sheep.length; j += 1) {
        if (i === j) continue;
        const b = herd.sheep[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < closest) closest = d;
      }
      nearest += closest;
      minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x);
      minY = Math.min(minY, a.y); maxY = Math.max(maxY, a.y);
    }
    nearestSum += nearest / herd.sheep.length;
    spanW += (maxX - minX) / width;
    spanH += (maxY - minY) / height;
    samples += 1;
  }
  assert.ok(samples > 250);
  const coverages = bounds.map((b) => ({
    w: (b.maxX - b.minX) / width,
    h: (b.maxY - b.minY) / height,
  }));
  for (const [index, coverage] of coverages.entries()) {
    assert.ok(coverage.w >= 0.4, "第 " + (index + 1) + " 只羊横向走得太少: " + coverage.w.toFixed(2));
    assert.ok(coverage.h >= 0.3, "第 " + (index + 1) + " 只羊纵向走得太少: " + coverage.h.toFixed(2));
  }
  const avgCoverageW = coverages.reduce((sum, c) => sum + c.w, 0) / coverages.length;
  const avgCoverageH = coverages.reduce((sum, c) => sum + c.h, 0) / coverages.length;
  assert.ok(avgCoverageW >= 0.5, "平均横向活动范围太小: " + avgCoverageW.toFixed(2));
  assert.ok(avgCoverageH >= 0.45, "平均纵向活动范围太小: " + avgCoverageH.toFixed(2));
  assert.ok(spanW / samples > 0.35, "任意时刻羊群整体横向铺得太窄");
  assert.ok(spanH / samples > 0.3, "任意时刻羊群整体纵向铺得太窄");
  const meanNearest = nearestSum / samples;
  assert.ok(meanNearest > 80, "平均最近间距过小，羊都挤在一起了: " + meanNearest.toFixed(1));
  console.log("    （180 秒每只羊横向走过 " + (100 * Math.min(...coverages.map((c) => c.w))).toFixed(0)
    + "%～" + (100 * Math.max(...coverages.map((c) => c.w))).toFixed(0) + "% 屏宽，纵向走过 "
    + (100 * Math.min(...coverages.map((c) => c.h))).toFixed(0) + "%～" + (100 * Math.max(...coverages.map((c) => c.h))).toFixed(0)
    + "% 屏高；平均最近间距 " + meanNearest.toFixed(1) + "px，边缘换向 " + herd.edgeEscapes + " 次）");
});

check("羊的数量可动态调整，尺寸变化后位置和目标都会被收拢", () => {
  resetSeed();
  const herd = new SheepHerd(800, 600, 5);
  assert.equal(herd.count, 5);
  herd.setCount(12);
  assert.equal(herd.count, 12);
  for (const sheep of herd.sheep) {
    assert.ok(Number.isFinite(sheep.x) && Number.isFinite(sheep.y));
    assert.ok(sheep.x >= SETTINGS.edgePadding && sheep.x <= 800 - SETTINGS.edgePadding);
    assert.ok(sheep.y >= SETTINGS.edgePadding && sheep.y <= 600 - SETTINGS.edgePadding);
    if (sheep.mode === "walk") {
      assert.ok(sheep.targetsPicked >= 1, "散步的新羊应已有自己的目标");
      assert.ok(sheep.target, "散步的新羊应带着目标点");
    } else {
      assert.equal(sheep.target, null, "先歇着的新羊不应共享别人的目标");
    }
  }
  herd.setCount(3);
  assert.equal(herd.count, 3);

  const first = herd.sheep[0];
  first.mode = "walk";
  first.escape = null;
  first.x = -50;
  first.y = 9999;
  herd.resize(640, 480);
  assert.equal(first.x, SETTINGS.edgePadding);
  assert.equal(first.y, 480 - SETTINGS.edgePadding);
  assert.ok(first.target, "散步中的羊在尺寸变化后应重新挑一个界内目标");
  for (const sheep of herd.sheep) {
    if (sheep.target) {
      assert.ok(sheep.target.x >= 0 && sheep.target.x <= 640, "目标点 x 越界: " + sheep.target.x);
      assert.ok(sheep.target.y >= 0 && sheep.target.y <= 480, "目标点 y 越界: " + sheep.target.y);
    }
    if (sheep.mode === "walk") assert.ok(sheep.target);
  }
  for (let frame = 0; frame < 180; frame += 1) {
    herd.update(1 / 60);
    for (const sheep of herd.sheep) {
      assert.ok(sheep.x >= SETTINGS.edgePadding - 1e-6 && sheep.x <= 640 - SETTINGS.edgePadding + 1e-6, "缩小后 x 越界");
      assert.ok(sheep.y >= SETTINGS.edgePadding - 1e-6 && sheep.y <= 480 - SETTINGS.edgePadding + 1e-6, "缩小后 y 越界");
    }
  }

  herd.resize(50, 50);
  assert.equal(herd.width, 200);
  assert.equal(herd.height, 160);
  for (let frame = 0; frame < 120; frame += 1) {
    herd.update(1 / 60);
    for (const sheep of herd.sheep) {
      assert.ok(sheep.x >= SETTINGS.edgePadding - 1e-6 && sheep.x <= 200 - SETTINGS.edgePadding + 1e-6, "极小窗口 x 越界");
      assert.ok(sheep.y >= SETTINGS.edgePadding - 1e-6 && sheep.y <= 160 - SETTINGS.edgePadding + 1e-6, "极小窗口 y 越界");
      if (sheep.target) {
        assert.ok(sheep.target.x >= 0 && sheep.target.x <= 200, "极小窗口目标点 x 越界");
        assert.ok(sheep.target.y >= 0 && sheep.target.y <= 160, "极小窗口目标点 y 越界");
      }
    }
  }
});

check("活动范围设置把羊和目标点都限制在对应区域", () => {
  const width = 1000;
  const height = 600;
  const cases = {
    full: { x: 0, y: 0, width: 1000, height: 600 },
    top: { x: 0, y: 0, width: 1000, height: 300 },
    bottom: { x: 0, y: 300, width: 1000, height: 300 },
    left: { x: 0, y: 0, width: 500, height: 600 },
    right: { x: 500, y: 0, width: 500, height: 600 },
    center: { x: 200, y: 120, width: 600, height: 360 },
  };
  for (const [range, expected] of Object.entries(cases)) {
    resetSeed();
    const herd = new SheepHerd(width, height, 8, { range });
    assert.deepEqual(herd.region, expected, range + " 的活动区域换算不对");
    const region = herd.region;
    const minX = region.x + SETTINGS.edgePadding;
    const maxX = region.x + region.width - SETTINGS.edgePadding;
    const minY = region.y + SETTINGS.edgePadding;
    const maxY = region.y + region.height - SETTINGS.edgePadding;
    for (let frame = 0; frame < 60 * 60; frame += 1) {
      herd.update(1 / 60);
      for (const sheep of herd.sheep) {
        assert.ok(Number.isFinite(sheep.x) && Number.isFinite(sheep.y));
        assert.ok(sheep.x >= minX - 1e-6 && sheep.x <= maxX + 1e-6, range + " 范围内 x 越界: " + sheep.x);
        assert.ok(sheep.y >= minY - 1e-6 && sheep.y <= maxY + 1e-6, range + " 范围内 y 越界: " + sheep.y);
        if (sheep.target) {
          assert.ok(sheep.target.x >= minX - 1e-6 && sheep.target.x <= maxX + 1e-6, range + " 的目标点 x 出界");
          assert.ok(sheep.target.y >= minY - 1e-6 && sheep.target.y <= maxY + 1e-6, range + " 的目标点 y 出界");
        }
      }
    }
    assert.ok(herd.edgeEscapes > 0, range + " 范围内 60 秒内应有边缘换向");
  }
});

check("大小、速度、色彩设置会按照菜单选项生成小羊", () => {
  // 大小：每个选项只会生成对应范围内的体型，小 / 中 / 大三档互不重叠
  for (const [size, [lo, hi]] of Object.entries(SIZE_RANGES)) {
    resetSeed();
    const herd = new SheepHerd(900, 600, 24, { size });
    for (const sheep of herd.sheep) {
      assert.ok(sheep.scale >= lo - 1e-9 && sheep.scale <= hi + 1e-9, size + " 体型超出范围: " + sheep.scale);
    }
  }
  assert.ok(SIZE_RANGES.small[1] < SIZE_RANGES.medium[0], "小档必须明显小于中档");
  assert.ok(SIZE_RANGES.medium[1] < SIZE_RANGES.large[0], "中档必须明显小于大档");
  // 三档的体型中心分别约为 0.9、1.2、1.5 倍（每只羊在中心值上下 0.06 内随机）
  for (const [size, center] of [["small", 0.9], ["medium", 1.2], ["large", 1.5]]) {
    const [lo, hi] = SIZE_RANGES[size];
    assert.ok(Math.abs((lo + hi) / 2 - center) < 1e-9, size + " 档的体型中心应为 " + center + " 倍");
    assert.ok(Math.abs(center - (lo + hi) / 2) < 1e-9);
  }
  // 不再提供超大选项；混合随机覆盖小～大的整个范围
  assert.equal(Object.prototype.hasOwnProperty.call(SIZE_RANGES, "extraLarge"), false, "超大档应已删除");
  assert.equal(normalizeOptions({ size: "extraLarge" }).size, DEFAULT_OPTIONS.size, "旧的超大设置回退为默认的混合随机");
  assert.ok(SIZE_RANGES.mixed[0] <= SIZE_RANGES.small[0] && SIZE_RANGES.mixed[1] >= SIZE_RANGES.large[1], "混合随机应覆盖小～大的整个范围");

  // 速度：慢 / 正常 / 快使用固定倍率，混合档每只羊各有自己的倍率
  for (const speed of ["slow", "normal", "fast"]) {
    resetSeed();
    const herd = new SheepHerd(900, 600, 16, { speed });
    const factor = SPEED_FACTORS[speed];
    for (const sheep of herd.sheep) {
      assert.equal(sheep.speedFactor, factor, speed + " 速度倍率不对");
      assert.ok(sheep.cruiseSpeed >= SETTINGS.minSpeed * factor - 1e-9, "巡航速度低于该档范围");
      assert.ok(sheep.cruiseSpeed <= SETTINGS.maxSpeed * factor + 1e-9, "巡航速度高于该档范围");
    }
  }
  assert.ok(SPEED_FACTORS.slow < SPEED_FACTORS.normal && SPEED_FACTORS.normal < SPEED_FACTORS.fast);
  {
    resetSeed();
    const herd = new SheepHerd(900, 600, 24, { speed: "mixed" });
    const [lo, hi] = SPEED_FACTORS.mixed;
    const factors = herd.sheep.map((sheep) => sheep.speedFactor);
    for (const factor of factors) {
      assert.ok(factor >= lo - 1e-9 && factor <= hi + 1e-9, "混合速度倍率超出范围: " + factor);
    }
    assert.ok(Math.max(...factors) - Math.min(...factors) > 0.05, "混合速度档应该有人慢有人快");
  }
  // 快档在真实运动中也不会超过对应上限
  {
    resetSeed();
    const herd = new SheepHerd(1000, 600, 12, { speed: "fast" });
    for (let frame = 0; frame < 10 * 60; frame += 1) {
      herd.update(1 / 60);
      for (const sheep of herd.sheep) {
        assert.ok(sheep.speed <= SETTINGS.maxSpeed * SPEED_FACTORS.fast + 1e-3, "快档速度超过上限: " + sheep.speed);
      }
    }
  }

  // 颜色：每只羊的配色编号必须落在菜单选中分组的范围内
  for (const [color, tones] of Object.entries(COLOR_TONES)) {
    resetSeed();
    const herd = new SheepHerd(900, 600, 30, { color });
    const allowed = new Set(tones);
    for (const sheep of herd.sheep) {
      assert.ok(allowed.has(sheep.tone), color + " 出现了不在该组里的配色编号: " + sheep.tone);
    }
  }

  // 配色分组只是编号，真正的颜色画在 renderer.js 里，两边数量必须一致
  const rendererSource = fs.readFileSync(path.join(__dirname, "..", "src", "renderer", "renderer.js"), "utf8");
  const paletteBlock = rendererSource.match(/const WOOL_PALETTES = \[([\s\S]*?)\n  \];/);
  assert.ok(paletteBlock, "找不到 renderer.js 里的羊毛配色表");
  const paletteCount = (paletteBlock[1].match(/\{ top: "/g) || []).length;
  assert.equal(paletteCount, Math.max(...COLOR_TONES.mixed) + 1, "渲染器的羊毛配色数量应与 COLOR_TONES 编号对应");
  assert.equal(paletteCount, 12);

  // 不认识的设置值回退到默认值，避免手改 settings.json 后出错
  assert.deepEqual(normalizeOptions({ size: "huge", speed: "warp", color: "neon", range: "moon" }), DEFAULT_OPTIONS);
  console.log("    （大小 4 档：小 0.9 倍 / 中 1.2 倍 / 大 1.5 倍 / 混合随机，速度 4 档、颜色 5 组 12 套羊毛配色，均按菜单选项生效）");
});

console.log("全部通过（" + checks + " 组检查）");
