#!/usr/bin/env node

/*
 * 前端回归测试编排器（AUDIT P3-2）：一条命令跑完两套 UI 测试。
 *
 *   node tests/run_ui_tests.js
 *
 * 自动完成：临时目录 + 合成夹具 → 起隔离 Flask 服务 → 启动 headless Chrome
 * （CDP）→ 依次运行 ui_regression.js（第五~七轮修复回归）与
 * ui_maintenance_smoke.js（日常维护流程），两套各用全新夹具互不污染，
 * 结束后清理进程与临时目录。任一断言失败退出码非 0。
 *
 * 环境要求：Node ≥ 22（内置 WebSocket / fetch）、装了 flask 的 Python、
 * Chrome/Chromium（可用 BOTLIST_CHROME 指定路径）。
 *
 * 解释器选择：优先 BOTLIST_PYTHON；否则依次探测 PATH 里的 python3 与平台
 * 常见路径，取第一个能 import flask 的。这样 CI（系统 python3）与本机
 * （Homebrew Python，而 PATH 里的 python3 可能是别的环境）都能一条命令跑通。
 */

const { spawn, spawnSync } = require("node:child_process");
const net = require("node:net");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const APP = path.join(ROOT, "app.py");
let PYTHON = "python3";   // main() 里由 findPython() 覆盖

if (typeof WebSocket !== "function") {
  console.error("需要 Node ≥ 22（内置 WebSocket）。当前版本：" + process.version);
  process.exit(2);
}

function findChrome() {
  if (process.env.BOTLIST_CHROME) return process.env.BOTLIST_CHROME;
  const candidates = process.platform === "darwin"
    ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
       "/Applications/Chromium.app/Contents/MacOS/Chromium"]
    : process.platform === "win32"
      ? ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
         "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"]
      : ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
         "/usr/bin/chromium-browser", "/usr/bin/chromium"];
  return candidates.find(p => fs.existsSync(p)) || null;
}

/* 找能 import flask 的解释器。PATH 里的 python3 未必装了项目依赖——
   macOS 上常见的是 Homebrew Python 装了 flask，而 PATH 优先命中编辑器 /
   工具链自带的 Python。探测一次即可，避免起服务后才发现，白等超时。 */
function findPython() {
  const explicit = process.env.BOTLIST_PYTHON;
  const candidates = explicit ? [explicit] : [
    "python3",
    ...(process.platform === "darwin"
      ? ["/opt/homebrew/bin/python3", "/usr/local/bin/python3"]
      : process.platform === "win32" ? ["python"] : ["/usr/bin/python3"]),
  ];
  const probe = p => {
    const r = spawnSync(p, ["-c", "import flask"], { stdio: "ignore" });
    return !r.error && r.status === 0;
  };
  const found = candidates.find(probe);
  if (found) return found;
  const hint = explicit
    ? `BOTLIST_PYTHON=${explicit} 无法 import flask`
    : "未找到能 import flask 的 Python（已尝试 " + candidates.join("、") + "）";
  throw new Error(`${hint}。请先执行 pip3 install -r requirements.txt，`
    + "或用 BOTLIST_PYTHON=/path/to/python 指定解释器");
}

function freePort() {
  return new Promise(resolve => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const pause = ms => new Promise(r => setTimeout(r, ms));

async function waitUntil(fn, label, timeout = 20000) {
  const start = Date.now();
  let lastErr;
  while (Date.now() - start < timeout) {
    try { if (await fn()) return; } catch (e) { lastErr = e; }
    await pause(250);
  }
  throw new Error(`等待超时：${label}${lastErr ? "（" + lastErr.message + "）" : ""}`);
}

/* 合成夹具：小而确定，断言里的数字都由它推出。
   needsRestock = i_c1(2≤5) + i_c2(0≤0) = 2；停产 / 闲置不参与。 */
function buildFixture() {
  const now = Date.now();
  const iso = h => new Date(now - h * 3600000).toISOString();
  return {
    revision: 1,
    schema_version: 1,
    inventory: [
      { id: "i_r1", name: "10kΩ", model: "RC0603FR-07100KL", category: "电阻", package: "0603",
        location: "A柜-1层", quantity: 25, unit: "颗", unitPrice: 0.01, tags: ["在用"] },
      { id: "i_c1", name: "100nF", model: "0603B104K500NT", category: "电容", package: "0603",
        location: "B柜-2层", quantity: 2, unit: "颗", unitPrice: 0.02, tags: ["在用"], minStock: 5, targetStock: 20 },
      { id: "i_c2", name: "1uF", model: "CC0603KRX5R8BB105", category: "电容", package: "0603",
        location: "B柜-2层", quantity: 0, unit: "颗", unitPrice: 0.03, tags: ["在用"] },
      { id: "i_s1", name: "MT1470", model: "MT1470", category: "芯片/模组", package: "SOT-23-6",
        quantity: 0, unit: "个", unitPrice: 0.3, tags: ["停产"] },
      { id: "i_m1", name: "ESP32-S3 模组", model: "ESP32-S3-WROOM-1-N16", category: "芯片/模组", package: "WROOM-1",
        quantity: 1, unit: "个", unitPrice: 18.8, tags: ["闲置"] },
      { id: "i_p1", name: "0Ω", model: "0Ω", category: "电阻", package: "0603", location: "B柜-1层",
        quantity: 24, unit: "颗", unitPrice: 0, note: "夹具套装拆件", tags: ["在用"],
        fromPack: "0603 电阻包", packPrice: 8.38, packSpecCount: 60, origQty: 25, consumed: 1 },
    ],
    projects: [{
      id: "p_t1", name: "回归测试项目", description: "前端回归夹具", spent: 100, estimated: "150~200",
      bom: [
        { id: "b_1", refDes: "R7", category: "电阻", name: "10kΩ", model: "RC0603FR-07100KL",
          package: "0603", quantity: 1, status: "待购", note: "" },
        { id: "b_2", refDes: "U2", category: "芯片/模组", name: "ESP32-S3", model: "ESP32-S3-WROOM-1-N16R8",
          package: "WROOM-1", quantity: 1, status: "待购", note: "" },
      ],
    }],
    movements: [
      { id: "m_1", itemId: "i_r1", itemName: "10kΩ", unit: "颗", type: "consume", quantity: 1,
        previousQty: 26, newQty: 25, note: "夹具流水", createdAt: iso(2) },
      { id: "m_2", itemId: "i_ghost", itemName: "幽灵条目", unit: "颗", type: "consume", quantity: 3,
        previousQty: 3, newQty: 0, note: "", createdAt: iso(1), orphaned: true },
    ],
  };
}

async function startServer(dataDir) {
  const port = await freePort();
  fs.writeFileSync(path.join(dataDir, "data.json"),
    JSON.stringify(buildFixture(), null, 2));
  // 预置两份备份（不同 revision），供「备份时刻从文件名解析」的断言使用
  const bakDir = path.join(dataDir, "backups");
  fs.mkdirSync(bakDir);
  const mk = (name, rev) => fs.writeFileSync(path.join(bakDir, name),
    JSON.stringify({ ...buildFixture(), revision: rev }, null, 2));
  mk("data-20261028-120000-123.json", 9);
  mk("daily-20261028.json", 8);

  const server = spawn(PYTHON, [APP, "--data", path.join(dataDir, "data.json"),
    "--port", String(port), "--dev"], { stdio: ["ignore", "pipe", "pipe"] });
  server.stderr.on("data", d => process.stderr.write("[server] " + d));
  const base = `http://127.0.0.1:${port}`;
  await waitUntil(async () => {
    const r = await fetch(`${base}/api/health`);
    return r.ok;
  }, "Flask 服务启动");
  return { server, base };
}

async function startChrome(cdpPort, profileDir) {
  const chrome = findChrome();
  if (!chrome) throw new Error("未找到 Chrome/Chromium，可用 BOTLIST_CHROME 指定路径");
  const proc = spawn(chrome, [
    "--headless=new", `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profileDir}`, "--no-first-run", "--no-default-browser-check",
    // 容器 / 受限 macOS 环境里 Chrome 沙箱初始化会失败，进而让 DevTools 的
    // network service 反复崩溃，/json/new 直接连不上。测试浏览器只访问本地
    // 夹具页面，关闭沙箱不影响仓库与数据。可用环境变量关闭此行为。
    ...(process.env.BOTLIST_CHROME_SANDBOX ? []
      : ["--no-sandbox", "--disable-setuid-sandbox"]),
    "--disable-gpu", "--window-size=1440,900", "--hide-scrollbars", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"],
       env: { ...process.env, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" } });
  proc.stderr.on("data", () => {});  // headless 的常规告警不刷屏
  await waitUntil(async () => {
    const r = await fetch(`http://127.0.0.1:${cdpPort}/json/version`);
    return r.ok;
  }, "Chrome CDP 就绪");
  return proc;
}

function runSuite(script, env) {
  const r = spawnSync(process.execPath, [path.join(__dirname, script)], {
    // 用例要直连本地 CDP 端口；带代理的环境（含 Node 24 的 env proxy）需豁免
    env: { ...process.env, NO_PROXY: "127.0.0.1,localhost",
           no_proxy: "127.0.0.1,localhost", ...env },
    encoding: "utf8", timeout: 180000,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  return { script, ok: r.status === 0 };
}

async function main() {
  const results = [];
  PYTHON = findPython();  // 先探测，失败时直接退出，不留孤儿 Chrome 进程
  console.log(`[run_ui_tests] Python: ${PYTHON}`);
  const cdpPort = await freePort();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "botlist_ui_"));
  const chrome = await startChrome(cdpPort, path.join(tmp, "chrome-profile"));
  // SUITES=ui_regression.js 可只跑一套（调试用）
  const wanted = (process.env.SUITES || "ui_regression.js,ui_maintenance_smoke.js")
    .split(",").map(s => s.trim()).filter(Boolean);
  try {
    for (const script of wanted) {
      // 每套用例都用全新夹具起服务，避免相互污染断言
      const dataDir = path.join(tmp, script.replace(/\W/g, "_"));
      fs.mkdirSync(dataDir);
      const { server, base } = await startServer(dataDir);
      try {
        results.push(runSuite(script, { UI_URL: base, CDP_PORT: String(cdpPort) }));
      } finally {
        server.kill("SIGTERM");
        await waitUntil(() => Promise.resolve(server.exitCode !== null || server.signalCode !== null), "服务退出", 5000)
          .catch(() => server.kill("SIGKILL"));
      }
    }
  } finally {
    chrome.kill("SIGTERM");
    await waitUntil(() => Promise.resolve(chrome.exitCode !== null || chrome.signalCode !== null),
      "浏览器退出", 5000).catch(() => chrome.kill("SIGKILL"));
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 120 });
  }

  const failed = results.filter(r => !r.ok);
  console.log(JSON.stringify({
    ok: failed.length === 0,
    suites: results.map(r => `${r.script}:${r.ok ? "PASS" : "FAIL"}`),
  }, null, 2));
  if (failed.length) process.exitCode = 1;
}

main().catch(err => {
  console.error("[run_ui_tests] " + (err && err.stack || err));
  process.exitCode = 1;
});
