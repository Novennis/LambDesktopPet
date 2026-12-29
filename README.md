# 羊群桌宠（Sheep Herd Pet）

一个用 Electron 实现的桌面宠物：在透明、点击穿透、始终置顶的覆盖层上，一群手绘的小绵羊在桌面四处散步。每只羊都按自己的节奏独立行动，数量、大小、速度、颜色和活动范围都可以从托盘菜单随时修改。

## 特性

- **每只羊自己走**：没有鱼群 / Boids 群聚算法，也不看邻居的位置、方向或数量。每只羊都有自己的目标点、自己的步速和自己的计时器；目标点只属于它自己，不会同步、跟随或避开其他羊。
- **自己选路、自己歇脚**：一只羊朝自己的目标点走一段时间（12～20 秒，没走到也会换一个），走到了就停 0.6～1.8 秒歇一歇，再挑下一个目标；每只羊的起点、步速和目标都随机。
- **自己决定吃草**：冷却结束后，走路时每秒有 5% 的概率忽然停下来吃草，走到目标点时也有 45% 的概率直接低头吃草；吃草持续 1.8～3.6 秒，之后抬头继续散步。吃草时四腿停下、头低下去、眼睛眯起，脚边冒出几根小草。
- **边缘随机转向**：羊在距离活动范围边缘约 105px 且仍朝边缘走时，会随机挑选一个指向活动范围内部的方向并保持 0.8～1.4 秒；万一被算出边界，还会被拉回安全区并立刻随机换向，不会走出活动范围。
- **侧视行走**：身体始终保持直立朝左/朝右，以水平行走为主、纵向只是缓慢漂移；四条腿交替迈动、身体轻微起伏、尾巴跟着摆动。
- **手工绘制的小羊**：云朵状羊毛带柔和渐变、绒毛描边与卷曲弧线，深色脸、粉耳朵、浅色口鼻、腮红和小眼睛；12 套羊毛配色、随机体型，约 38% 的羊带一对卷角，无需任何图片素材。
- **托盘菜单自由设置**：数量（自动或 1～20 只）、大小（小 / 中 / 大 / 混合）、速度（慢 / 正常 / 快 / 混合）、颜色（自然 / 纯白 / 深色 / 彩色 / 全部混合）、活动范围（全屏 / 上半屏 / 下半屏 / 左半屏 / 右半屏 / 中间区域）全部在托盘右键菜单里选择。**任意一项设置变化后，都会清掉所有旧羊，按新设置重新投放一批羊**，并自动保存。
- **不挡鼠标、不抢焦点、不占任务栏**：覆盖层开启点击穿透，窗口无边框、不可聚焦、跳过任务栏，并保持始终置顶。
- **多显示器**：每块显示器各有一个覆盖层窗口和一群羊，显示器增删或分辨率变化时自动重建。
- **不挡自动隐藏的任务栏**：检测到 `workArea` 和整块屏幕一样大（Windows 任务栏自动隐藏）时，覆盖层底部自动抬高 56px，把屏幕最下方留给任务栏弹出；任务栏本来可见时按 `workArea` 停在任务栏上方，不重复留空。
- **托盘控制**：显示/隐藏（也可双击托盘图标）、暂停走动、上述五项设置、退出。
- **自动适配**：按设备像素比渲染（最高 2x），高 DPI 下依然清晰；数量选“自动”时按活动范围面积在 4～12 只之间取值。

## 环境要求

- Node.js >= 22.12.0（Electron 46 的要求）
- Electron：项目**不会重复安装** Electron，启动器 `scripts/start.js` 会依次查找：
  1. 环境变量 `ELECTRON_CLI` 指定的 `cli.js`
  2. 项目内 `node_modules\electron\cli.js`
  3. 用户主目录 `node_modules\electron\cli.js`（你电脑上是 **46.0.0-beta.7**，位于 `C:\Users\23524\node_modules\electron`）
  4. `%APPDATA%\npm\node_modules\electron\cli.js`
  5. 都找不到时回退到 `npx electron`

> 说明：Electron 46 把运行时二进制改为首次启动时按需下载。本机已下载、通过官方 SHA-256 校验并解压到 `C:\Users\23524\node_modules\electron\dist`。

## 启动

在项目目录打开终端：

```powershell
npm.cmd start
```

或者直接：

```powershell
node scripts/start.js
```

> PowerShell 若禁止运行 `npm.ps1`，请使用 `npm.cmd`。启动后桌面上会出现羊群，托盘区有一个小羊图标。

启动器会自动清除宿主环境可能设置的 `ELECTRON_RUN_AS_NODE`，避免 `electron.exe` 退化成纯 Node 而无法启动图形界面。

如果以后想在别的机器/目录运行，可以在项目目录里安装 Electron：

```powershell
npm.cmd install --save-dev electron@beta
```

## 打包成 Windows exe

项目自带 [electron-builder.yml](electron-builder.yml) 和图标 `build/icon.ico`，用 electron-builder 的 `portable` 目标生成单文件便携 EXE：不需要安装程序，双击即可运行，运行时会把程序解压到临时目录；配置仍保存在 `%APPDATA%\羊群桌宠\settings.json`，不会写进 EXE 所在目录。

本次打包生成的便携 EXE 在 `dist\SheepHerdPet-1.3.3-portable.exe`，并已复制到桌面为 `羊群桌宠.exe`（约 110 MB）。

以后需要重新打包时，在项目目录执行：

```powershell
# 1. 临时安装打包工具（不写入 package.json）
npm.cmd install --no-save --package-lock=false electron-builder@26.18.0

# 2. 可选：网络访问 GitHub 慢时使用镜像
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"

# 3. 打包（如本机已有解压好的 Electron 46 运行时，可以复用，免去重新下载）
node node_modules\electron-builder\cli.js --win portable --x64 --publish never --config.electronDist="C:\Users\23524\node_modules\electron\dist"
```

不加 `--config.electronDist` 时，electron-builder 会按 `electron-builder.yml` 里的 `electronVersion: 46.0.0-beta.7` 自动下载对应 Electron 运行时。打包产物在 `dist\` 下，文件名形如 `SheepHerdPet-<版本>-portable.exe`，可直接复制到桌面。

说明：这个 EXE 没有做代码签名，换到别的电脑首次运行时 Windows SmartScreen 可能提示“未知发布者”，需要选择“更多信息 → 仍要运行”；便携版每次启动会先把程序解压到临时目录，第一次启动可能需要多等一会儿。

## 托盘菜单

| 菜单项 | 说明 |
| :--- | :--- |
| **显示羊群** | 勾选项；取消勾选隐藏羊群，重新勾选或双击托盘图标可恢复显示 |
| **暂停走动** | 勾选项；冻结画面（保留当前姿势） |
| **羊的数量（每块屏幕）** | 单选：自动 / 1 只 / 2 只 / … / 20 只 |
| **小羊大小** | 单选：小（约 0.9 倍）/ 中（约 1.2 倍）/ 大（约 1.5 倍）/ 混合随机 |
| **走路速度** | 单选：慢（0.65 倍速）/ 正常 / 快（1.45 倍速）/ 混合随机 |
| **羊毛颜色** | 单选：自然色 / 纯白 / 深色 / 彩色 / 全部混合 |
| **活动范围** | 单选：全屏 / 上半屏 / 下半屏 / 左半屏 / 右半屏 / 中间区域 |
| **退出** | 完全退出桌宠并移除托盘图标 |

> 小、中、大三档的体型中心约为 0.9 / 1.2 / 1.5 倍（每只羊在中心值上下 0.06 内随机）；“混合随机”在 0.84～1.56 倍之间随机。旧版设置文件里如果还留着已删除的 `extraLarge`，会自动回退为默认的 `mixed`。
>
> 选择数量、大小、速度、颜色或活动范围中的任意一项后：设置会写入 `%APPDATA%\羊群桌宠\settings.json`，当前所有旧羊立即清除，然后按新设置重新投放一整群羊（每块屏幕各自一批）。选择当前已经选中的选项不会重新投放；显示 / 隐藏、暂停 / 继续、窗口尺寸变化也不会清掉现有羊群。

## 菜单设置说明

| 设置 | `settings.json` 字段 | 可选值与效果 |
| :--- | :--- | :--- |
| 数量 | `sheepCount` | `"auto"`：按当前活动范围的面积计算，约每 130000 平方像素一只，限制在 4～12 只；或整数 `1`～`20`，固定投放这么多只 |
| 大小 | `size` | `small`：体型 0.84～0.96 倍（约 0.9 倍）；`medium`：1.14～1.26 倍（约 1.2 倍）；`large`：1.44～1.56 倍（约 1.5 倍）；`mixed`：0.84～1.56 倍随机（覆盖小～大的整个范围） |
| 速度 | `speed` | `slow`：0.65 倍；`normal`：1 倍；`fast`：1.45 倍；`mixed`：每只羊在 0.65～1.45 倍之间各自随机。倍率同时作用于巡航速度、加速度和速度上限 |
| 颜色 | `color` | `natural`：自然色（奶油白、燕麦、浅灰、奶茶、暖灰）；`white`：纯白；`dark`：炭灰、可可；`pastel`：柔粉、薄荷、天蓝、奶黄；`mixed`：全部 12 套随机 |
| 活动范围 | `range` | `full`：全屏；`top` / `bottom` / `left` / `right`：对应的半屏；`center`：屏幕中间 60% 宽 × 60% 高。活动范围的边界会被当作“屏幕边缘”，羊靠近时会随机向内转向 |

默认设置：

```json
{
  "sheepCount": "auto",
  "size": "mixed",
  "speed": "normal",
  "color": "natural",
  "range": "full"
}
```

配置文件保存在 Electron 用户数据目录（Windows 下为 `%APPDATA%\羊群桌宠\settings.json`）。也可以退出程序后手动编辑它；无法识别的值会在下次启动时回退到默认值，菜单选项可在重新启动后同步显示。

## 原理与调参

### `src/renderer/herd.js`

每只羊只有三种状态，由它自己维护：

- `walk`：朝自己的 `target` 走。目标点 `pickTarget()` 在活动范围内随机挑选，尽量和当前位置拉开足够的水平距离，并记下自己的 `targetTime`。每只羊的巡航速度由菜单的速度倍率乘以 `minSpeed`～`maxSpeed` 之间的随机值得到。
- `idle`：走到目标后原地歇 0.6～1.8 秒，速度平滑减到 0，随后重新挑目标继续走。
- `graze`：低头吃草 1.8～3.6 秒（冷却结束且随机命中时，走路途中或走到目标点都可能开始），吃完抬头继续散步。

`SheepHerd` 构造时接收 `(width, height, count, options)`，其中 `options` 就是 `{ size, speed, color, range }`。羊的活动、生成、目标点、边缘判定和边界兜底都使用 `herd.region` 这块矩形，而不是整个窗口。`SheepHerd.update()` 只是依次调用每只羊自己的 `update()`；羊的 `update()` 里不会遍历其他羊，也没有任何共享的聚集点、聚散节律或对齐 / 聚合 / 分离力。

| 常量 | 默认值 | 作用 |
| :--- | :--- | :--- |
| `minSpeed` / `maxSpeed` | 24 / 52 | 速度倍率为 1 时每只羊的巡航速度范围（像素/秒） |
| `acceleration` | 48 | 速度倍率为 1 时的转向 / 加速（像素/秒²） |
| `steeringGain` | 2.6 | 速度朝目标速度靠近的响应速度 |
| `verticalSpeedRatio` | 0.42 | 走路时纵向速度最多是当前目标速度的多少倍，保证以横向行走为主 |
| `arriveRadius` | 8 | 离自己的目标点多近算走到了（像素） |
| `targetTimeMin` / `targetTimeMax` | 12 / 20 | 一个目标点最多坚持多久（秒），没走到也会换一个 |
| `idleTimeMin` / `idleTimeMax` | 0.6 / 1.8 | 走到目标后停下来歇多久（秒） |
| `grazeChancePerSecond` | 0.05 | 走路时每秒决定低头吃草的概率 |
| `grazeAtStopChance` | 0.45 | 走到目标点时直接停下来吃草的概率（需冷却结束） |
| `grazeTimeMin` / `grazeTimeMax` | 1.8 / 3.6 | 一次吃草持续多久（秒） |
| `grazeCooldownMin` / `grazeCooldownMax` | 5 / 10 | 两次吃草之间至少 / 最多隔多久（秒） |
| `edgeMargin` | 105 | 距活动范围边缘多少像素开始触发随机转向 |
| `edgePadding` | 32 | 羊身中心离活动范围边缘的最小距离（兜底） |
| `escapeTimeMin` / `escapeTimeMax` | 0.8 / 1.4 | 随机转向方向的最短 / 最长保持时间（秒） |

模块常量：`ESCAPE_ACCELERATION = 2.4`（边缘换向时的加速度倍率）、`ESCAPE_SPEED_UP = 1.2`（换向后的起步速度倍率）、`DECELERATION = 2`（停下来时的减速倍率）。

菜单设置与编号的对应关系定义在 `SIZE_RANGES`、`SPEED_FACTORS`、`COLOR_TONES`、`REGIONS` 四个表里；羊毛配色的实际颜色写在 `renderer.js` 的 `WOOL_PALETTES` 中，数组下标 0～11 与 `COLOR_TONES` 的编号一一对应（测试会检查两边数量一致）。

边缘转向的实现见 `inwardAngleRange()`：碰到左/右边缘时角度被限制在朝右/朝左的半平面内，碰到角时进一步限制在向内的象限内，因此选出的方向必定指向活动范围内部。

主进程的 `overlayRectForDisplay()` 负责决定每块屏幕的覆盖层矩形：当 `display.workArea` 和 `display.bounds` 一样大（任务栏自动隐藏或没有预留任务栏区域）时，高度再减去 `AUTO_HIDE_TASKBAR_GAP = 56`（DIP 像素，约等于任务栏高度）；否则直接沿用 `workArea`。这样覆盖层不会贴住屏幕底边，鼠标移到最下方时自动隐藏的任务栏可以正常弹出；羊群也被限制在抬高后的窗口内，不会走进底部留空区。

### 其他文件

- `src/renderer/renderer.js`：Canvas 动画循环、按设备像素比缩放、暂停状态处理、`applyState()` 配置变化时清空旧羊并重新投放，以及 `drawSheep()` 手工绘制绵羊（羊毛、脸、耳朵、羊角、四条腿、眼睛、腮红、小草）。
- `src/renderer/index.html` / `style.css`：透明背景页面。
- `src/main.js`：主进程。按 `overlayRectForDisplay()` 为每块显示器创建透明覆盖层窗口（任务栏自动隐藏时底部留出 56px），生成托盘菜单（显示 / 暂停 / 五项设置 / 退出），保存并广播设置，处理单实例以及显示器变化重建。
- `src/preload.js`：只暴露 `petAPI.onState()` 供渲染进程订阅主进程状态，开启上下文隔离与沙箱。
- `scripts/start.js`：查找本机已安装的 Electron 并启动应用。
- `assets/tray.png`：托盘小羊头像图标。

## 目录结构

```text
sheep-herd-pet/
├─ package.json
├─ README.md
├─ electron-builder.yml
├─ build/
│  ├─ icon.ico
│  └─ icon.png
├─ assets/
│  └─ tray.png
├─ scripts/
│  └─ start.js
├─ src/
│  ├─ main.js
│  ├─ preload.js
│  └─ renderer/
│     ├─ index.html
│     ├─ style.css
│     ├─ herd.js
│     └─ renderer.js
└─ test/
   ├─ run.js
   ├─ herd.test.js
   ├─ renderer.test.js
   └─ menu.test.js
```

## 测试

```powershell
npm.cmd test
```

测试使用纯 Node 运行、固定随机种子，不依赖 Electron（菜单测试用假的 Electron 模块，渲染测试用最小的 DOM 桩），`npm.cmd test` 会依次运行 `test/herd.test.js`、`test/renderer.test.js`、`test/menu.test.js`，共 23 组检查：

**`herd.test.js`（羊群行为与设置，9 组）**

1. 八个方向组合的边缘随机角度范围都指向屏幕内部。
2. 靠近左边缘时随机换向、朝内走回。
3. 60 秒模拟不越界、位置和速度都是有限数、速度不超上限，并且有边缘随机转向发生。
4. 不再保留任何鱼群 / Boids 参数或共享聚散状态；把其他羊全部叠到一只羊身上并反向运动，这只羊的位移和速度完全不受到影响。
5. 150 秒内每只羊都会自己挑多次目标、自己歇脚和吃草（走、歇、吃三种状态都会出现）。
6. 180 秒长时间模拟中，每只羊都自己走遍屏幕的大片区域；平均最近间距保持在 80px 以上，确认没有挤成一团。
7. 动态增删羊只数量、窗口改变尺寸或缩到极小后，位置和目标点都会被收拢在新范围内。
8. 六种活动范围（全屏、上下左右半屏、中间区域）的区域换算正确，60 秒内所有羊和目标点都不越出各自区域，并且边缘随机转向正常发生。
9. 四档大小（小 0.9 / 中 1.2 / 大 1.5 倍，混合随机覆盖全范围，已删除超大）、四档速度、五组颜色按照菜单选项生成对应范围的羊；各档体型互不重叠；混合速度档有人慢有人快；快档不超过对应速度上限；`renderer.js` 的羊毛配色与 `COLOR_TONES` 编号数量一致；未知设置值回退默认值。

**`renderer.test.js`（配置变化与重新投放，7 组）**

- 初始羊群按默认设置生成；只暂停 / 继续、收到相同设置时不重新投放，旧羊群继续使用。
- 修改数量、大小、速度、颜色、活动范围中任意一项，都会创建全新的 `SheepHerd`，旧羊不在新羊群中，新羊带着新的设置；切换到“大（1.5 倍）”同样会整群重投。
- 活动范围改成上半屏后，新羊和新目标点都在上半屏内；“自动”数量按区域面积计算（1000×600 的上半屏为 4 只）。
- 暂停状态下修改设置仍会重新投放并立即画出新羊。
- 只改变窗口尺寸不会清空旧羊，只把当前羊群和目标点收拢到新区域内。

**`menu.test.js`（托盘菜单、任务栏留空与设置保存，7 组）**

- 任务栏自动隐藏（`workArea` 与 `bounds` 一样大）时，覆盖层底部留出 56px；任务栏可见时按 `workArea` 停在其上方，顶部任务栏不额外留空；第二块屏幕同样适用。
- 菜单包含五项设置；数量有自动和 1～20 只共 21 个单选项；大小 / 速度 / 颜色 / 活动范围的标签完整。
- 旧版只保存了 `sheepCount` 的设置文件能正确补上其余默认值，菜单勾选对应选项。
- 点击任意设置选项会写入 `settings.json`、向覆盖层广播新状态、刷新菜单勾选；重复点击已选中的选项不会重复广播。
- 暂停 / 继续只广播状态，不会改动五项设置或重写它们。

## 退出

右键托盘区的小羊图标，选择“退出”。程序不会创建开机启动项、快捷方式或注册表项；设置文件位于 Electron 的用户数据目录（Windows 下为 `%APPDATA%\羊群桌宠\settings.json`）。若需要彻底删除，退出后删除项目目录及该用户数据目录即可。
