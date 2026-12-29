"use strict";

// 用假的 Electron 模块运行真正的 src/main.js，检查托盘菜单选项、保存和广播。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const Module = require("node:module");

async function run() {
  let checks = 0;
  function check(name, fn) {
    fn();
    checks += 1;
    console.log("  ✓ " + name);
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sheep-menu-test-"));
  const settingsFile = path.join(tempDir, "settings.json");
  // 模拟升级前保留下来的旧设置文件：只有 sheepCount 一项
  fs.writeFileSync(settingsFile, JSON.stringify({ sheepCount: 12 }), "utf8");

  const sent = [];
  const loadedFiles = [];
  let currentTray = null;

  class FakeWebContents extends EventEmitter {
    send(channel, payload) {
      sent.push({ channel, payload: { ...payload } });
    }
  }
  class FakeBrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.webContents = new FakeWebContents();
      this.destroyed = false;
      this.visible = false;
      FakeBrowserWindow.instances.push(this);
    }
    setAlwaysOnTop() {}
    setIgnoreMouseEvents() {}
    setVisibleOnAllWorkspaces() {}
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; this.emit("closed"); }
    loadFile(file) {
      loadedFiles.push(file);
      this.webContents.emit("did-finish-load");
    }
  }
  FakeBrowserWindow.instances = [];
  class FakeTray extends EventEmitter {
    constructor(icon) {
      super();
      this.icon = icon;
      this.destroyed = false;
      this.menu = null;
      this.toolTip = "";
      currentTray = this;
    }
    setToolTip(text) { this.toolTip = text; }
    setContextMenu(menu) { this.menu = menu; }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; }
  }

  const screen = new EventEmitter();
  screen.getAllDisplays = () => [{
    workArea: { x: 0, y: 0, width: 1000, height: 600 },
    bounds: { x: 0, y: 0, width: 1000, height: 600 },
  }];

  const app = new EventEmitter();
  app.requestSingleInstanceLock = () => true;
  app.whenReady = () => Promise.resolve();
  app.getPath = (name) => tempDir;
  app.quit = () => { app.emit("before-quit"); };
  app.commandLine = { appendSwitch() {} };
  app.setAppUserModelId = () => {};

  const fakeElectron = {
    app,
    BrowserWindow: FakeBrowserWindow,
    Tray: FakeTray,
    screen,
    Menu: { buildFromTemplate: (template) => template },
    nativeImage: { createFromPath: () => ({ isEmpty: () => false }) },
  };

  const originalLoad = Module._load;
  const mainPath = require.resolve("../src/main.js");
  Module._load = function (request, parent, isMain) {
    if (request === "electron") return fakeElectron;
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    require(mainPath);
    const { overlayRectForDisplay, AUTO_HIDE_TASKBAR_GAP } = require(mainPath);
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));

    assert.ok(currentTray, "应创建托盘");
    assert.equal(loadedFiles.length, 1, "应为唯一的显示器创建一个覆盖层");
    assert.equal(sent.length, 1, "页面加载完成后应发送一次初始状态");
    assert.equal(sent[0].channel, "pet:state");
    assert.deepEqual(sent[0].payload, {
      paused: false,
      sheepCount: 12,
      size: "mixed",
      speed: "normal",
      color: "natural",
      range: "full",
    }, "旧设置文件只有数量时，其余项目应使用默认值");

    check("任务栏自动隐藏时覆盖层底部留出 56px，任务栏可见时不额外留空", () => {
      assert.equal(FakeBrowserWindow.instances.length, 1, "应创建一个覆盖层窗口");
      assert.equal(FakeBrowserWindow.instances[0].options.height, 544, "自动隐藏任务栏时，1000×600 屏幕上覆盖层高度应为 544");
      assert.equal(AUTO_HIDE_TASKBAR_GAP, 56);
      assert.deepEqual(
        overlayRectForDisplay({
          workArea: { x: 0, y: 0, width: 1000, height: 600 },
          bounds: { x: 0, y: 0, width: 1000, height: 600 },
        }),
        { x: 0, y: 0, width: 1000, height: 544 },
        "任务栏自动隐藏：覆盖层底部应留出 56px"
      );
      assert.deepEqual(
        overlayRectForDisplay({
          workArea: { x: 0, y: 0, width: 1000, height: 552 },
          bounds: { x: 0, y: 0, width: 1000, height: 600 },
        }),
        { x: 0, y: 0, width: 1000, height: 552 },
        "任务栏可见：workArea 已避开任务栏，不应重复抬高"
      );
      assert.deepEqual(
        overlayRectForDisplay({
          workArea: { x: 1000, y: 0, width: 1200, height: 900 },
          bounds: { x: 1000, y: 0, width: 1200, height: 900 },
        }),
        { x: 1000, y: 0, width: 1200, height: 844 },
        "第二块屏幕上也要在底部留出任务栏空间"
      );
      assert.deepEqual(
        overlayRectForDisplay({
          workArea: { x: 0, y: 48, width: 1000, height: 816 },
          bounds: { x: 0, y: 0, width: 1000, height: 864 },
        }),
        { x: 0, y: 48, width: 1000, height: 816 },
        "任务栏在顶部可见时不额外留底部空隙"
      );
    });

    const findItem = (menu, label) => menu.find((item) => item.label === label);
    const groupLabels = [
      "羊的数量（每块屏幕）",
      "小羊大小",
      "走路速度",
      "羊毛颜色",
      "活动范围",
    ];
    const checkedLabel = (menu, groupLabel) => {
      const group = findItem(menu, groupLabel);
      const checked = group.submenu.filter((item) => item.checked);
      assert.equal(checked.length, 1, groupLabel + " 应恰好选中一项");
      return checked[0].label;
    };
    const clickChoice = (groupLabel, choiceLabel) => {
      const group = findItem(currentTray.menu, groupLabel);
      assert.ok(group, "缺少菜单分组: " + groupLabel);
      const item = group.submenu.find((choice) => choice.label === choiceLabel);
      assert.ok(item, "缺少菜单选项: " + groupLabel + " / " + choiceLabel);
      item.click();
    };

    check("托盘菜单包含全部五项设置，数量可选自动或 1～20 只", () => {
      const menu = currentTray.menu;
      for (const label of ["显示羊群", "暂停走动", ...groupLabels, "退出"]) {
        assert.ok(findItem(menu, label), "缺少顶层菜单项: " + label);
      }
      const countLabels = findItem(menu, "羊的数量（每块屏幕）").submenu.map((item) => item.label);
      assert.equal(countLabels.length, 21);
      assert.equal(countLabels[0], "自动");
      assert.equal(countLabels[1], "1 只");
      assert.equal(countLabels[20], "20 只");
      assert.ok(findItem(menu, "羊的数量（每块屏幕）").submenu.every((item) => item.type === "radio"));
      assert.deepEqual(findItem(menu, "小羊大小").submenu.map((item) => item.label), ["小（约 0.9 倍）", "中（约 1.2 倍）", "大（约 1.5 倍）", "混合随机"]);
      assert.ok(!findItem(menu, "小羊大小").submenu.some((item) => item.label.includes("超大")), "超大选项应已删除");
      assert.deepEqual(findItem(menu, "走路速度").submenu.map((item) => item.label), ["慢（0.65 倍速）", "正常", "快（1.45 倍速）", "混合随机"]);
      assert.deepEqual(findItem(menu, "羊毛颜色").submenu.map((item) => item.label), ["自然色", "纯白", "深色", "彩色", "全部混合"]);
      assert.deepEqual(findItem(menu, "活动范围").submenu.map((item) => item.label), ["全屏", "上半屏", "下半屏", "左半屏", "右半屏", "中间区域"]);
    });

    check("菜单会勾选旧设置文件和默认值对应的选项", () => {
      assert.equal(checkedLabel(currentTray.menu, "羊的数量（每块屏幕）"), "12 只");
      assert.equal(checkedLabel(currentTray.menu, "小羊大小"), "混合随机");
      assert.equal(checkedLabel(currentTray.menu, "走路速度"), "正常");
      assert.equal(checkedLabel(currentTray.menu, "羊毛颜色"), "自然色");
      assert.equal(checkedLabel(currentTray.menu, "活动范围"), "全屏");
    });

    check("选择大（1.5 倍）会保存设置、广播新状态并让所有覆盖层收到", () => {
      const before = sent.length;
      clickChoice("小羊大小", "大（约 1.5 倍）");
      assert.equal(sent.length, before + 1, "修改设置应广播一次");
      assert.equal(sent[sent.length - 1].payload.size, "large");
      assert.equal(sent[sent.length - 1].payload.sheepCount, 12);
      assert.equal(checkedLabel(currentTray.menu, "小羊大小"), "大（约 1.5 倍）");
      assert.equal(JSON.parse(fs.readFileSync(settingsFile, "utf8")).size, "large");
    });

    check("逐项修改数量、速度、颜色、活动范围都会立即保存并广播", () => {
      clickChoice("羊的数量（每块屏幕）", "7 只");
      clickChoice("走路速度", "快（1.45 倍速）");
      clickChoice("羊毛颜色", "彩色");
      clickChoice("活动范围", "上半屏");
      const expected = {
        paused: false,
        sheepCount: 7,
        size: "large",
        speed: "fast",
        color: "pastel",
        range: "top",
      };
      assert.deepEqual(sent[sent.length - 1].payload, expected);
      assert.deepEqual(JSON.parse(fs.readFileSync(settingsFile, "utf8")), {
        sheepCount: 7,
        size: "large",
        speed: "fast",
        color: "pastel",
        range: "top",
      }, "settings.json 只保存五项设置，不含暂停 / 显示状态");
      assert.equal(checkedLabel(currentTray.menu, "羊的数量（每块屏幕）"), "7 只");
      assert.equal(checkedLabel(currentTray.menu, "走路速度"), "快（1.45 倍速）");
      assert.equal(checkedLabel(currentTray.menu, "羊毛颜色"), "彩色");
      assert.equal(checkedLabel(currentTray.menu, "活动范围"), "上半屏");
    });

    check("重复点击已选中的选项不会重复广播", () => {
      const before = sent.length;
      const menuBefore = currentTray.menu;
      clickChoice("羊的数量（每块屏幕）", "7 只");
      assert.equal(sent.length, before);
      assert.equal(currentTray.menu, menuBefore);
    });

    check("暂停 / 继续会广播状态但不会改动五项设置，隐藏也不会丢设置", () => {
      const before = sent.length;
      findItem(currentTray.menu, "暂停走动").click({ checked: true });
      assert.equal(sent.length, before + 1);
      assert.equal(sent[sent.length - 1].payload.paused, true);
      assert.equal(sent[sent.length - 1].payload.size, "large");
      assert.equal(sent[sent.length - 1].payload.range, "top");
      findItem(currentTray.menu, "暂停走动").click({ checked: false });
      assert.equal(sent[sent.length - 1].payload.paused, false);
      const saved = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
      assert.deepEqual(saved, { sheepCount: 7, size: "large", speed: "fast", color: "pastel", range: "top" });
    });

    console.log("全部通过（" + checks + " 组检查）");
    app.quit();
  } finally {
    Module._load = originalLoad;
    delete require.cache[mainPath];
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

console.log("托盘菜单与设置保存测试");
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
