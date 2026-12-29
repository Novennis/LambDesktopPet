(function () {
  "use strict";

  const canvas = document.getElementById("meadow");
  const ctx = canvas.getContext("2d");
  const TAU = Math.PI * 2;
  const view = { width: window.innerWidth, height: window.innerHeight, dpr: 1 };

  let herd = null;
  let paused = false;
  let lastFrame = performance.now();
  // 托盘菜单里的设置，主进程通过 pet:state 发送最新值
  const config = {
    sheepCount: "auto",
    size: "mixed",
    speed: "normal",
    color: "natural",
    range: "full",
  };
  const CONFIG_KEYS = ["sheepCount", "size", "speed", "color", "range"];

  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

  function herdOptions() {
    return { size: config.size, speed: config.speed, color: config.color, range: config.range };
  }

  function autoCount() {
    // 「自动」按活动范围的面积估算数量；活动范围只有半屏时不会还按整屏数量投放
    const rect = window.SheepHerdAPI.regionRect(view.width, view.height, config.range);
    return Math.round(clamp((rect.width * rect.height) / 130000, 4, 12));
  }

  function resolveCount() {
    return config.sheepCount === "auto" ? autoCount() : Number(config.sheepCount);
  }

  // 按当前设置重新投放一整群羊（旧羊全部丢弃）
  function spawnHerd() {
    herd = new window.SheepHerd(view.width, view.height, resolveCount(), herdOptions());
  }

  function resizeCanvas() {
    view.width = Math.max(1, window.innerWidth);
    view.height = Math.max(1, window.innerHeight);
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(view.width * view.dpr));
    canvas.height = Math.max(1, Math.round(view.height * view.dpr));

    const wanted = resolveCount();
    if (!herd) {
      spawnHerd();
    } else {
      herd.resize(view.width, view.height);
      herd.setCount(wanted);
    }
  }

  function draw() {
    if (!herd) return;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.width, view.height);
    // 靠下的羊后画，形成前后遮挡关系
    const ordered = herd.sheep.slice().sort((a, b) => a.y - b.y);
    for (const sheep of ordered) drawSheep(sheep, herd.time);
  }

  // ---------- 羊的配色 ----------
  const WOOL_PALETTES = [
    { top: "#fffdf8", mid: "#f5eee1", bottom: "#e2d5c0", shade: "#d3c3aa" }, // 奶油白
    { top: "#faf4ea", mid: "#eee3d1", bottom: "#d6c6ad", shade: "#c6b49b" }, // 燕麦色
    { top: "#f3f1ec", mid: "#e2ddd4", bottom: "#c7c0b3", shade: "#b5ad9f" }, // 浅灰
    { top: "#f7e9db", mid: "#e8d3bd", bottom: "#cfb59c", shade: "#bfa38a" }, // 奶茶色
    { top: "#f1ebe6", mid: "#dfd4cb", bottom: "#c6b6a8", shade: "#b4a395" }, // 暖灰
    { top: "#ffffff", mid: "#f9f5ee", bottom: "#e8dfd2", shade: "#d8ccbc" }, // 5 纯白
    { top: "#6f6964", mid: "#5c5651", bottom: "#49443f", shade: "#393531" }, // 6 炭灰（深色）
    { top: "#8b705b", mid: "#745b48", bottom: "#5f4939", shade: "#4d3a2d" }, // 7 可可（深色）
    { top: "#ffe9ec", mid: "#f8d5db", bottom: "#e9b8c2", shade: "#d9a4b0" }, // 8 柔粉
    { top: "#e7f6ec", mid: "#cfe9d8", bottom: "#b3d6c0", shade: "#9dc4ad" }, // 9 薄荷
    { top: "#e8f2fb", mid: "#cfe2f4", bottom: "#b3cde6", shade: "#9ab8d6" }, // 10 天蓝
    { top: "#fdf4dc", mid: "#f6e5bd", bottom: "#e6d09f", shade: "#d4bd8b" }, // 11 奶黄
  ];
  const OUTLINE = "rgba(74, 62, 52, 0.92)";
  const FACE_TOP = "#5b4c41";
  const FACE_BOTTOM = "#352c26";
  const FACE_OUTLINE = "rgba(38, 30, 25, 0.9)";
  const LEG_FAR = "#2f2722";
  const LEG_NEAR = "#44382f";
  const HOOF = "#1f1916";
  const EAR_DARK = "#3c312a";
  const EAR_INNER = "#c98980";

  function roundRectPath(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawLeg(hipX, angle, far) {
    ctx.save();
    ctx.translate(hipX, 8);
    ctx.rotate(angle);
    roundRectPath(-2.6, 0, 5.2, 18, 2.4);
    ctx.fillStyle = far ? LEG_FAR : LEG_NEAR;
    ctx.fill();
    roundRectPath(-2.9, 13.4, 5.8, 5.6, 2.2);
    ctx.fillStyle = HOOF;
    ctx.fill();
    ctx.restore();
  }

  function drawEar(x, y, angle, behind) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(-5.2, 0, 6.6, 3.5, 0, 0, TAU);
    ctx.fillStyle = behind ? "#332a24" : EAR_DARK;
    ctx.fill();
    ctx.strokeStyle = "rgba(30, 24, 20, 0.8)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-5.4, 0.2, 4, 1.8, 0, 0, TAU);
    ctx.fillStyle = EAR_INNER;
    ctx.globalAlpha = behind ? 0.45 : 0.8;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawHorn() {
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "#7e6147";
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.arc(0, -9.5, 5.2, Math.PI * 0.35, Math.PI * 1.95);
    ctx.stroke();
    ctx.strokeStyle = "#c29a6c";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(0, -9.5, 5.2, Math.PI * 0.35, Math.PI * 1.95);
    ctx.stroke();
    ctx.strokeStyle = "#a47c55";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(2, -8.8, 2.1, Math.PI * 0.2, Math.PI * 1.8);
    ctx.stroke();
    ctx.restore();
  }

  function drawGrass(amount) {
    const a = clamp(amount, 0, 1);
    if (a < 0.15) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.lineCap = "round";
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = "#7fa85f";
    const baseX = 30;
    const baseY = 26;
    for (const [dx, h, bend] of [[-4, 8, -2.5], [0, 11, 1.2], [4, 8, 3]]) {
      ctx.beginPath();
      ctx.moveTo(baseX + dx, baseY);
      ctx.quadraticCurveTo(baseX + dx + bend * 0.3, baseY - h * 0.6, baseX + dx + bend, baseY - h);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSheep(sheep, time) {
    const palette = WOOL_PALETTES[sheep.tone % WOOL_PALETTES.length];
    const facing = sheep.facing >= 0 ? 1 : -1;
    const speed = sheep.speed || 0;
    const walk = speed > 2.5 ? 1 : 0;
    const phase = sheep.walkPhase;
    const bob = Math.sin(phase * 2) * 1.2 * walk;
    const graze = clamp(sheep.grazeAmount || 0, 0, 1);
    const blink = (time + sheep.phase) % 4.7 < 0.13;

    ctx.save();
    ctx.translate(sheep.x, sheep.y);
    ctx.scale(facing * sheep.scale, sheep.scale);

    // 地面影子
    ctx.beginPath();
    ctx.ellipse(0, 27.5, 24, 4.6, 0, 0, TAU);
    ctx.fillStyle = "rgba(0, 0, 0, 0.17)";
    ctx.fill();

    // 吃草时脚边的小草
    drawGrass(graze);

    // 四条腿：远侧两条颜色深一些，行走时前后交替摆动
    const swing = 0.34 * walk;
    drawLeg(-12, Math.sin(phase + Math.PI) * swing, true);
    drawLeg(4, Math.sin(phase) * swing, true);
    drawLeg(-7, Math.sin(phase) * swing, false);
    drawLeg(10, Math.sin(phase + Math.PI) * swing, false);

    // 尾巴
    ctx.save();
    ctx.translate(-26.5, -2 + Math.sin(phase * 2 + 0.6) * walk);
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, TAU);
    ctx.fillStyle = palette.bottom;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // 羊毛身体：一圈圆形绒毛拼成云朵状，先画深色描边再画填充
    const puffs = [
      [-2, -5, 18.5],
      [-15, -10, 8.5],
      [-4, -15, 9],
      [8, -14, 9],
      [17, -7, 8.5],
      [-22, -3, 8],
      [-18, 5, 8.5],
      [-8, 8, 8.5],
      [3, 9, 8.5],
      [13, 5, 8.5],
    ];
    ctx.save();
    ctx.translate(0, bob);
    ctx.fillStyle = OUTLINE;
    for (const [x, y, r] of puffs) {
      ctx.beginPath();
      ctx.arc(x, y, r + 1.8, 0, TAU);
      ctx.fill();
    }
    const woolGradient = ctx.createLinearGradient(0, -25, 0, 18);
    woolGradient.addColorStop(0, palette.top);
    woolGradient.addColorStop(0.55, palette.mid);
    woolGradient.addColorStop(1, palette.bottom);
    ctx.fillStyle = woolGradient;
    for (const [x, y, r] of puffs) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    // 绒毛卷曲的暗部弧线
    ctx.strokeStyle = palette.shade;
    ctx.lineWidth = 1.15;
    ctx.globalAlpha = 0.6;
    ctx.lineCap = "round";
    const curls = [
      [-13, -7, 6, 0.3, 1.5],
      [0, -11, 6, 0.2, 1.4],
      [11, -8, 5.5, 0.2, 1.3],
      [-6, 3, 6, 0.2, 1.4],
      [8, 2, 5.5, 0.15, 1.3],
      [-17, 2, 4.5, 0.2, 1.3],
    ];
    for (const [cx, cy, r, a0, a1] of curls) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a1);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 头部：吃草时绕脖子低头
    ctx.save();
    ctx.translate(22, -3 + bob * 0.6 + graze * 6);
    ctx.rotate(graze * 1.25 + Math.sin(phase * 2) * 0.03 * walk);

    // 后侧的耳朵
    drawEar(-0.5, -6.5, -0.55, true);

    // 羊角（部分羊有）
    if (sheep.hasHorns) drawHorn();

    // 脸
    const faceGradient = ctx.createLinearGradient(0, -13, 5, 7);
    faceGradient.addColorStop(0, FACE_TOP);
    faceGradient.addColorStop(1, FACE_BOTTOM);
    ctx.beginPath();
    ctx.ellipse(7, -4, 9.6, 9.2, -0.14, 0, TAU);
    ctx.fillStyle = faceGradient;
    ctx.fill();
    ctx.strokeStyle = FACE_OUTLINE;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 口鼻部
    ctx.beginPath();
    ctx.ellipse(12.6, 1.4, 4.6, 3.6, -0.08, 0, TAU);
    ctx.fillStyle = "#c7b09d";
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.globalAlpha = 1;
    // 鼻孔
    ctx.fillStyle = "#4b3b33";
    ctx.beginPath();
    ctx.arc(14.2, 0.7, 0.55, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12.6, 0.7, 0.55, 0, TAU);
    ctx.fill();
    // 小嘴
    ctx.strokeStyle = "rgba(60, 46, 38, 0.65)";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(13.5, 2.4);
    ctx.quadraticCurveTo(13, 3.4, 11.8, 3.1);
    ctx.stroke();

    // 眼睛（会眨；吃草时眯起来）
    if (blink || graze > 0.55) {
      ctx.strokeStyle = "#f7ecd9";
      ctx.lineWidth = 1.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(8.7, -4.9, 2.4, 0.25, Math.PI - 0.25);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(8.8, -5.1, 2.6, 3.2, 0, 0, TAU);
      ctx.fillStyle = "#fff7ee";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(9.7, -4.9, 1.55, 0, TAU);
      ctx.fillStyle = "#211a16";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(10.2, -5.55, 0.5, 0, TAU);
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.fill();
    }

    // 腮红
    ctx.beginPath();
    ctx.arc(6.2, 1.7, 2.2, 0, TAU);
    ctx.fillStyle = "rgba(216, 143, 132, 0.35)";
    ctx.fill();

    // 近侧的耳朵
    drawEar(2.5, -2.6, 0.4 + Math.sin(phase * 2) * 0.06 * walk, false);

    // 额前羊毛（盖住头顶，看起来毛茸茸的）
    const tufts = [[1.6, -10.2, 4.8], [7, -11.8, 5.1], [11.8, -9.2, 4.3]];
    ctx.fillStyle = OUTLINE;
    for (const [x, y, r] of tufts) {
      ctx.beginPath();
      ctx.arc(x, y, r + 1.5, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = palette.top;
    for (const [x, y, r] of tufts) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    ctx.restore(); // 头部

    ctx.restore(); // 整只羊
  }

  function applyState(next) {
    if (!next) return;
    let changed = false;
    for (const key of CONFIG_KEYS) {
      if (next[key] !== undefined && next[key] !== config[key]) {
        config[key] = next[key];
        changed = true;
      }
    }
    if (typeof next.paused === "boolean") paused = next.paused;
    if (changed) {
      // 数量、大小、速度、颜色、活动范围任意一项变化：清空旧羊，按新设置重新投放
      spawnHerd();
      draw();
    }
  }

  function frame(now) {
    const dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (!paused && herd) {
      herd.update(dt);
      draw();
    }
    requestAnimationFrame(frame);
  }

  function init() {
    resizeCanvas();
    if (window.petAPI && typeof window.petAPI.onState === "function") {
      window.petAPI.onState(applyState);
    }
    window.addEventListener("resize", () => {
      resizeCanvas();
      draw();
    });
    draw(); // 先画一帧，暂停状态下重建窗口也能看到羊群
    requestAnimationFrame(frame);
  }

  init();
})();
