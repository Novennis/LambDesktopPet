"use strict";

// 用最小化的 DOM 桩运行真正的 renderer.js，验证：设置变化会清空旧羊并重新投放。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const rendererDir = path.join(__dirname, "..", "src", "renderer");
const herdSource = fs.readFileSync(path.join(rendererDir, "herd.js"), "utf8");
const rendererSource = fs.readFileSync(path.join(rendererDir, "renderer.js"), "utf8");

// Canvas 2D 上下文桩：drawSheep() 用到的所有方法都是无操作，只需让绘制流程能跑完。
const gradient = { addColorStop() {} };
const ctx = new Proxy({}, {
  get(target, property) {
    if (property === "createLinearGradient") return () => gradient;
    if (property in target) return target[property];
    return () => {};
  },
  set(target, property, value) {
    target[property] = value;
    return true;
  },
});
const canvas = { width: 0, height: 0, getContext: () => ctx };

const context = vm.createContext({});
const windowObj = vm.runInContext("globalThis", context);
windowObj.window = windowObj;
windowObj.innerWidth = 1000;
windowObj.innerHeight = 600;
windowObj.devicePixelRatio = 1;
windowObj.console = console;
windowObj.performance = { now: () => 0 };
windowObj.requestAnimationFrame = () => 0;
windowObj.document = { getElementById: (id) => (id === "meadow" ? canvas : null) };
const listeners = {};
windowObj.addEventListener = (type, callback) => {
  listeners[type] = listeners[type] || [];
  listeners[type].push(callback);
};
let onState = null;
windowObj.petAPI = {
  onState(callback) {
    onState = callback;
    return () => {};
  },
};

// 固定渲染测试里的随机种子（VM 里的 Math 与 Node 主进程的 Math 相互独立）
const vmMath = vm.runInContext("Math", context);
let seed = 20261229;
vmMath.random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

vm.runInContext(herdSource, context, { filename: "herd.js" });

// 包一层 SheepHerd 构造器，记录渲染器每次投放出来的羊群，以及投放时用的设置。
const RealSheepHerd = windowObj.SheepHerd;
const created = [];
function RecordingSheepHerd(width, height, count, options) {
  const herd = new RealSheepHerd(width, height, count, options);
  created.push({ herd, width, height, count: herd.count, options: { ...herd.options }, region: { ...herd.region } });
  return herd;
}
RecordingSheepHerd.prototype = RealSheepHerd.prototype;
windowObj.SheepHerd = RecordingSheepHerd;

vm.runInContext(rendererSource, context, { filename: "renderer.js" });

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log("  ✓ " + name);
}

const DEFAULTS = {
  paused: false,
  sheepCount: "auto",
  size: "mixed",
  speed: "normal",
  color: "natural",
  range: "full",
};
function emit(overrides) {
  assert.equal(typeof onState, "function", "渲染器应已订阅 pet:state");
  onState({ ...DEFAULTS, ...overrides });
}

console.log("渲染器设置与重新投放测试");

check("初始羊群按默认设置生成，自动数量为 5 只（1000×600）", () => {
  assert.equal(created.length, 1);
  assert.equal(created[0].count, 5);
  assert.deepEqual(created[0].options, { size: "mixed", speed: "normal", color: "natural", range: "full" });
});

check("只暂停 / 继续或收到相同设置时，不重新投放羊群", () => {
  const before = created.length;
  const firstHerd = created[created.length - 1].herd;
  emit({});
  emit({ paused: true });
  emit({ paused: false, sheepCount: "auto", size: "mixed", speed: "normal", color: "natural", range: "full" });
  assert.equal(created.length, before, "没有改设置就不应该重新投放");
  assert.equal(created[created.length - 1].herd, firstHerd, "旧羊群应继续使用");
});

check("修改数量：旧羊全部丢弃，按新数量投放 12 只新羊", () => {
  const before = created.length;
  const oldHerd = created[created.length - 1].herd;
  emit({ sheepCount: 12 });
  assert.equal(created.length, before + 1, "修改数量必须重新投放");
  const latest = created[created.length - 1];
  assert.notEqual(latest.herd, oldHerd, "不能沿用旧羊群对象");
  assert.equal(latest.count, 12);
  for (const sheep of oldHerd.sheep) {
    assert.ok(!latest.herd.sheep.includes(sheep), "旧羊不应出现在新羊群里");
  }
});

check("修改大小 / 速度 / 颜色：每一项变化都整群重新投放并带上新设置", () => {
  let before = created.length;
  emit({ sheepCount: 12, size: "large" });
  assert.equal(created.length, before + 1);
  let latest = created[created.length - 1];
  assert.equal(latest.options.size, "large");
  assert.equal(latest.count, 12);
  assert.ok(latest.herd.sheep.every((sheep) => sheep.scale >= 1.44 && sheep.scale <= 1.56), "大档体型应在 1.5 倍左右");

  before = created.length;
  emit({ sheepCount: 12, size: "large", speed: "fast" });
  assert.equal(created.length, before + 1);
  latest = created[created.length - 1];
  assert.equal(latest.options.speed, "fast");
  assert.ok(latest.herd.sheep.every((sheep) => sheep.speedFactor === 1.45));

  before = created.length;
  emit({ sheepCount: 12, size: "large", speed: "fast", color: "pastel" });
  assert.equal(created.length, before + 1);
  latest = created[created.length - 1];
  assert.equal(latest.options.color, "pastel");
  assert.ok(latest.herd.sheep.every((sheep) => [8, 9, 10, 11].includes(sheep.tone)));
});

check("修改活动范围：旧羊被清掉，新羊和新目标都在新区域内，自动数量按区域面积计算", () => {
  const before = created.length;
  const oldHerd = created[created.length - 1].herd;
  emit({ sheepCount: "auto", size: "large", speed: "fast", color: "pastel", range: "top" });
  assert.equal(created.length, before + 1);
  const latest = created[created.length - 1];
  assert.notEqual(latest.herd, oldHerd);
  assert.equal(latest.options.range, "top");
  assert.deepEqual(latest.region, { x: 0, y: 0, width: 1000, height: 300 });
  assert.equal(latest.count, 4, "半屏的自动数量应按 1000×300 面积计算并取下限 4");
  for (const sheep of latest.herd.sheep) {
    assert.ok(sheep.y >= 32 - 1e-9 && sheep.y <= 300 - 32 + 1e-9, "新羊应投放在上半屏内");
    if (sheep.target) {
      assert.ok(sheep.target.y >= 32 && sheep.target.y <= 300 - 32, "目标点应在上半屏内");
    }
  }
});

check("暂停时修改设置也会重新投放，并立即画出新羊", () => {
  const before = created.length;
  emit({ sheepCount: "auto", size: "large", speed: "fast", color: "pastel", range: "center", paused: true });
  assert.equal(created.length, before + 1, "暂停状态下修改设置仍应重新投放");
  const latest = created[created.length - 1];
  assert.deepEqual(latest.region, { x: 200, y: 120, width: 600, height: 360 });
  assert.equal(latest.count, 4);
});

check("只改变窗口尺寸不清空旧羊，只收拢现有羊和目标点", () => {
  const before = created.length;
  const current = created[created.length - 1].herd;
  windowObj.innerWidth = 800;
  windowObj.innerHeight = 600;
  for (const callback of listeners.resize || []) callback();
  assert.equal(created.length, before, "窗口尺寸变化不应重新投放整群羊");
  assert.equal(created[created.length - 1].herd, current, "仍是同一群羊");
  assert.deepEqual({ ...current.region }, { x: 160, y: 120, width: 480, height: 360 });
  for (const sheep of current.sheep) {
    assert.ok(sheep.x >= 160 + 32 - 1e-9 && sheep.x <= 160 + 480 - 32 + 1e-9, "缩小后羊应在中间区域内");
    assert.ok(sheep.y >= 120 + 32 - 1e-9 && sheep.y <= 120 + 360 - 32 + 1e-9, "缩小后羊应在中间区域内");
    if (sheep.target) {
      assert.ok(sheep.target.x >= 160 + 32 && sheep.target.x <= 160 + 480 - 32, "缩小后目标点应在新区域内");
      assert.ok(sheep.target.y >= 120 + 32 && sheep.target.y <= 120 + 360 - 32, "缩小后目标点应在新区域内");
    }
  }
});

console.log("全部通过（" + checks + " 组检查）");
