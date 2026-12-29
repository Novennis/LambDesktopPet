"use strict";

// 依次运行三组测试：羊群模拟、渲染器重新投放、托盘菜单与设置保存。
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const files = ["herd.test.js", "renderer.test.js", "menu.test.js"];
for (const file of files) {
  console.log("\n=== " + file + " ===");
  const result = spawnSync(process.execPath, [path.join(__dirname, file)], { stdio: "inherit" });
  if (result.status !== 0) {
    process.exit(result.status === null ? 1 : result.status);
  }
}
console.log("\n三组测试全部完成");
