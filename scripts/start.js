"use strict";

// 启动器：优先使用项目内 node_modules 的 Electron，其次使用本机用户目录里已安装的 Electron。
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const appDir = path.resolve(__dirname, "..");

function findElectronCli() {
  const candidates = [
    process.env.ELECTRON_CLI,
    path.join(appDir, "node_modules", "electron", "cli.js"),
    path.join(os.homedir(), "node_modules", "electron", "cli.js"),
    process.env.APPDATA && path.join(process.env.APPDATA, "npm", "node_modules", "electron", "cli.js"),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

const cli = findElectronCli();

// 某些宿主（如 VS Code / IDE 终端）会设置 ELECTRON_RUN_AS_NODE=1，
// 那样 electron.exe 会退化成纯 Node 运行时，无法启动图形应用，这里必须清掉。
const childEnv = { ...process.env };
delete childEnv.ELECTRON_RUN_AS_NODE;
let child;

if (cli) {
  console.log("使用 Electron: " + cli);
  child = spawn(process.execPath, [cli, appDir, ...process.argv.slice(2)], { stdio: "inherit", env: childEnv });
} else {
  console.log("未找到已安装的 Electron，尝试通过 npx 启动 electron...");
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  child = spawn(npx, ["electron", appDir, ...process.argv.slice(2)], { stdio: "inherit", shell: true });
}

child.on("error", (err) => {
  console.error("启动 Electron 失败: " + err.message);
  process.exit(1);
});
child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});
