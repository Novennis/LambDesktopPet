"use strict";

// 羊群桌宠主进程：为每块显示器创建一个透明、点击穿透、始终置顶的覆盖层窗口，
// 用托盘菜单控制显示/隐藏、暂停、数量、大小、速度、颜色、活动范围以及退出。
const { app, BrowserWindow, Menu, Tray, nativeImage, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const APP_ID = "local.sheep-herd-pet";
// 任务栏自动隐藏时，在屏幕底部为它留出的空间（DIP 像素，约等于任务栏高度）
const AUTO_HIDE_TASKBAR_GAP = 56;
const COUNT_CHOICES = [
  { key: "auto", label: "自动" },
  ...Array.from({ length: 20 }, (_, index) => ({
    key: index + 1,
    label: `${index + 1} 只`,
  })),
];
const SIZE_CHOICES = [
  { key: "small", label: "小（约 0.9 倍）" },
  { key: "medium", label: "中（约 1.2 倍）" },
  { key: "large", label: "大（约 1.5 倍）" },
  { key: "mixed", label: "混合随机" },
];
const SPEED_CHOICES = [
  { key: "slow", label: "慢（0.65 倍速）" },
  { key: "normal", label: "正常" },
  { key: "fast", label: "快（1.45 倍速）" },
  { key: "mixed", label: "混合随机" },
];
const COLOR_CHOICES = [
  { key: "natural", label: "自然色" },
  { key: "white", label: "纯白" },
  { key: "dark", label: "深色" },
  { key: "pastel", label: "彩色" },
  { key: "mixed", label: "全部混合" },
];
const RANGE_CHOICES = [
  { key: "full", label: "全屏" },
  { key: "top", label: "上半屏" },
  { key: "bottom", label: "下半屏" },
  { key: "left", label: "左半屏" },
  { key: "right", label: "右半屏" },
  { key: "center", label: "中间区域" },
];
const SETTING_GROUPS = [
  { stateKey: "sheepCount", menuLabel: "羊的数量（每块屏幕）", choices: COUNT_CHOICES },
  { stateKey: "size", menuLabel: "小羊大小", choices: SIZE_CHOICES },
  { stateKey: "speed", menuLabel: "走路速度", choices: SPEED_CHOICES },
  { stateKey: "color", menuLabel: "羊毛颜色", choices: COLOR_CHOICES },
  { stateKey: "range", menuLabel: "活动范围", choices: RANGE_CHOICES },
];

const state = {
  paused: false,
  visible: true,
  sheepCount: "auto",
  size: "mixed",
  speed: "normal",
  color: "natural",
  range: "full",
  windows: [],
};

let tray = null;
let settingsFile = "";
let rebuildTimer = null;
let quitting = false;

if (process.platform === "linux") {
  app.commandLine.appendSwitch("enable-transparent-visuals");
}
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
app.commandLine.appendSwitch("disable-renderer-backgrounding");

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    // 再次启动时把羊群显示出来
    setVisible(true);
  });
  app.whenReady().then(init);
}

function init() {
  if (process.platform === "win32") app.setAppUserModelId(APP_ID);
  if (process.platform === "darwin" && app.dock) app.dock.hide();

  settingsFile = path.join(app.getPath("userData"), "settings.json");
  loadSettings();
  createTray();
  createOverlayWindows();

  screen.on("display-added", scheduleRebuild);
  screen.on("display-removed", scheduleRebuild);
  screen.on("display-metrics-changed", scheduleRebuild);
}

// 常驻托盘：窗口全部关闭也不退出应用。
app.on("window-all-closed", () => {});
app.on("before-quit", () => {
  quitting = true;
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

function loadSettings() {
  try {
    const data = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
    if (!data || typeof data !== "object") return;
    for (const group of SETTING_GROUPS) {
      const value = data[group.stateKey];
      if (group.choices.some((choice) => choice.key === value)) {
        state[group.stateKey] = value;
      }
    }
  } catch {
    // 首次启动或配置文件不存在时使用默认值
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    const data = {};
    for (const group of SETTING_GROUPS) data[group.stateKey] = state[group.stateKey];
    fs.writeFileSync(settingsFile, JSON.stringify(data, null, 2), "utf8");
  } catch (err) {
    console.error("保存设置失败:", err.message);
  }
}

// 修改任意一项设置：保存，并把新状态发给每个覆盖层；渲染器会清空旧羊后重新投放。
function updateSetting(key, value) {
  if (state[key] === value) return;
  state[key] = value;
  saveSettings();
  broadcastState();
  refreshTrayMenu();
}

function createTray() {
  const iconPath = path.join(__dirname, "..", "assets", "tray.png");
  const icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) console.error("托盘图标加载失败:", iconPath);
  tray = new Tray(icon);
  tray.setToolTip("羊群桌宠");
  tray.on("double-click", () => setVisible(!state.visible));
  refreshTrayMenu();
}

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;

  const settingItems = SETTING_GROUPS.map((group) => ({
    label: group.menuLabel,
    submenu: group.choices.map((choice) => ({
      label: choice.label,
      type: "radio",
      checked: state[group.stateKey] === choice.key,
      click: () => updateSetting(group.stateKey, choice.key),
    })),
  }));

  const menu = Menu.buildFromTemplate([
    {
      label: "显示羊群",
      type: "checkbox",
      checked: state.visible,
      click: (item) => setVisible(item.checked),
    },
    {
      label: "暂停走动",
      type: "checkbox",
      checked: state.paused,
      click: (item) => {
        state.paused = item.checked;
        broadcastState();
        refreshTrayMenu();
      },
    },
    { type: "separator" },
    ...settingItems,
    { type: "separator" },
    { label: "退出", click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

function setVisible(visible) {
  state.visible = visible;
  for (const win of state.windows) {
    if (win.isDestroyed()) continue;
    if (visible) {
      win.showInactive();
      win.setAlwaysOnTop(true, "screen-saver");
      win.setIgnoreMouseEvents(true, { forward: true });
    } else {
      win.hide();
    }
  }
  refreshTrayMenu();
}

function publicState() {
  return {
    paused: state.paused,
    sheepCount: state.sheepCount,
    size: state.size,
    speed: state.speed,
    color: state.color,
    range: state.range,
  };
}

function broadcastState() {
  const payload = publicState();
  for (const win of state.windows) {
    if (!win.isDestroyed()) win.webContents.send("pet:state", payload);
  }
}

function scheduleRebuild() {
  if (quitting) return;
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    if (!quitting) createOverlayWindows();
  }, 300);
}

function overlayWindowOptions({ x, y, width, height }) {
  return {
    x,
    y,
    width,
    height,
    transparent: true,
    backgroundColor: "#00000000",
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    thickFrame: false,
    roundedCorners: false,
    show: false,
    acceptFirstMouse: false,
    enableLargerThanScreen: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  };
}

// 任务栏自动隐藏时，Windows 报告的 workArea 会和整块屏幕一样大。
// 如果覆盖层也贴着底边，鼠标移到屏幕最下方时可能唤不出任务栏；
// 这种情况下把覆盖层底部抬高 56px。任务栏本来就可见时，workArea 已经避开了任务栏，不再重复抬高。
function overlayRectForDisplay(display) {
  const { workArea, bounds } = display;
  const coversFullScreen =
    workArea.x <= bounds.x + 1 &&
    workArea.y <= bounds.y + 1 &&
    workArea.width >= bounds.width - 1 &&
    workArea.height >= bounds.height - 1;
  return {
    x: workArea.x,
    y: workArea.y,
    width: workArea.width,
    height: coversFullScreen ? Math.max(120, workArea.height - AUTO_HIDE_TASKBAR_GAP) : workArea.height,
  };
}

function createOverlayWindows() {
  // 显示器变化时重建覆盖层窗口
  const oldWindows = state.windows;
  state.windows = [];
  for (const win of oldWindows) {
    if (!win.isDestroyed()) win.destroy();
  }

  for (const display of screen.getAllDisplays()) {
    const rect = overlayRectForDisplay(display);
    if (rect.width <= 0 || rect.height <= 0) continue;

    const win = new BrowserWindow(overlayWindowOptions(rect));
    win.setAlwaysOnTop(true, "screen-saver");
    win.setIgnoreMouseEvents(true, { forward: true });
    if (process.platform === "darwin") {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }

    win.webContents.on("did-finish-load", () => {
      if (win.isDestroyed()) return;
      win.webContents.send("pet:state", publicState());
      if (state.visible) {
        win.showInactive();
        win.setAlwaysOnTop(true, "screen-saver");
        win.setIgnoreMouseEvents(true, { forward: true });
      }
    });

    win.on("closed", () => {
      state.windows = state.windows.filter((item) => item !== win);
    });

    win.loadFile(path.join(__dirname, "renderer", "index.html"));
    state.windows.push(win);
  }
}

// 导出给测试使用；作为 Electron 入口文件运行时没有影响。
module.exports = { overlayRectForDisplay, AUTO_HIDE_TASKBAR_GAP };
