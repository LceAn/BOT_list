# BOT_list — 元器件库存看板（Flask 动态版）

电子元器件库存与项目 BOM 管理看板。数据保存在服务器端 `data.json`（git 仓库内），任何设备用浏览器打开即可查看和编辑，改动自动落盘，多设备同时编辑有冲突保护。

当前记录的项目是 **DELL 服务器电源智能取电盒**（含 BOM 采购清单、已花费进度、库存看板与采购登记）。

## 功能

- 📦 **库存动态**：首页直接显示补货建议、7 / 30 / 90 天或全部时间的消耗趋势与排行；快速领用 / 入库支持搜索规格与关联项目
- 🚦 **补货决策**：每个规格独立设置补货线和目标库存，触线后直接给出建议补货数量；可一键复制带存放位置的补货清单
- ✅ **BOM 库存核对**：可合并多个位置 / 批次的同规格库存，精确计算部分覆盖后的净采购数量；封装不一致不会误匹配
- 📊 **概览**：库存种类 / 颗粒数 / 库存价值 / 低库存预警 / 项目进度，类别价值分布；低库存、待购卡片可点击直达
- 🗃 **总库存**：记录货架 / 柜子 / 抽屉等实际存放位置，支持类别 / 状态 / 封装 / 位置筛选、表格与卡片双视图、双击快改和一次盘点多个规格
- 🛒 **待购清单**：跨项目聚合所有待购 BOM，明确显示库存覆盖与实际需买数量，一键复制净采购清单
- 🔌 **项目 BOM**：按类别分组的位号清单，项目资料及 BOM 条目均可维护；从库存领用会保存批次关联，撤销时原子退回库存并恢复 BOM 状态
- 🧾 **可审计流水**：撤销不再删除历史，而是追加冲销记录；已冲销的领用不会继续计入消耗统计
- 🔍 **全局搜索**：支持名称、型号、封装、存放位置及组合关键词（如 `0603 10k`），按 `/` 快速聚焦，Esc 清空
- 🌗 **深色模式**：跟随系统自动切换，也可手动固定浅色 / 深色
- 💾 **自动保存**：改动防抖 0.4s 自动落盘；连续操作串行保存；乐观锁（revision）防止多设备互相覆盖
- 🕘 **历史备份**：每次保存前刷新 `data.json.bak`，另在 `backups/` 双轨滚动保留最近 10 份时间点备份（毫秒级命名，`BOTLIST_MAX_BACKUPS` 可调）+ 每日一份快照（保留 30 天），设置页可查看 / 下载 / 一键恢复
- 🔐 **git 一键容灾**：设置页一键把 `data.json` 提交进 git 仓库（只提交数据文件、无变更幂等）——本机备份都在同一磁盘，git 历史（推送后即异地）是机器级故障时最后的恢复手段
- 🩺 **降级与故障可视**：主数据文件损坏回退备份、或服务不可达时，页面顶部持续显示警示条；运行日志写入 `botlist.log`（自动轮转）
- 📱 **多设备**：局域网内手机 / 平板 / 电脑访问同一份数据；窄屏仍会显示保存、离线或冲突状态

## 快速开始

```bash
# 1. 安装依赖
pip3 install -r requirements.txt

# 2. 启动（默认 http://127.0.0.1:8000，已装 waitress 时自动用生产服务器）
python3 app.py

# 3. 局域网访问（手机连同一 Wi-Fi，访问 http://<本机IP>:8000）
python3 app.py --host 0.0.0.0

# 可选参数
python3 app.py --port 9000 --data /path/to/data.json --dev   # --dev 强制 Flask 开发服务器
python3 app.py --host 0.0.0.0 --token 你的口令               # 局域网 + 令牌鉴权
```

### 访问令牌（可选）

在共享网络（办公室 / 合租）下担心数据被误改时，加 `--token`（或环境变量 `BOTLIST_TOKEN`）启动：

- 数据接口需要鉴权；浏览器首次打开会弹窗要求输入，输入一次后记住在本机
- 页面与静态资源不设防（不含数据）；不改任何启动参数则完全没有鉴权，保持即开即用

### 长期运行（开机自启 + 崩溃自动拉起）

`deploy/` 目录提供守护配置模板，把路径改成实际值后按文件内注释启用：

- **macOS（launchd）**：`deploy/com.botlist.server.plist` → 复制到 `~/Library/LaunchAgents/`，`launchctl load` 加载；`KeepAlive` 保证崩溃后 10 秒自动重启
- **Linux（systemd）**：`deploy/botlist.service` → 放到 `~/.config/systemd/user/`，`systemctl --user enable --now botlist`

运行日志见数据目录下的 `botlist.log`（自动轮转 2MB × 3 份），记录启动、数据回退、写入失败与未授权访问等关键事件。

### 锁定依赖版本

`requirements.txt` 是宽松下限；换机 / 重装想完全复现当前已验证的环境时用 `pip3 install -r requirements.lock`。

## 目录结构

```
├── app.py           # Flask 后端：页面 + REST API + 乐观锁 + 备份 + 可选令牌鉴权
├── index.html       # 页面骨架（由 app.py 在 / 提供）
├── static/
│   ├── app.js       # 前端单页应用全部逻辑（视图渲染 / 状态机 / 防抖落盘）
│   └── style.css    # 样式（CSS 变量驱动，浅色 + 深色双主题）
├── data.json        # 数据文件（服务器读写，git 跟踪 → 天然有版本历史）
├── data.json.bak    # 上一次保存的自动备份（git 忽略）
├── backups/         # 时间点备份（10 份）+ 每日快照（30 份，git 忽略）
├── botlist.log      # 运行日志（轮转，git 忽略）
├── deploy/          # launchd / systemd 守护配置模板（长期运行）
├── docs/            # DATA_SCHEMA.md — data.json 字段说明
├── .github/         # CI：推送自动跑后端测试 + 前端语法检查
├── tests/           # unittest 自动化测试（python3 -m unittest discover -s tests -v）
├── requirements.lock# 已验证的完整依赖版本（pip freeze）
├── CHANGELOG.md     # 更新日志
├── ROADMAP.md       # 未来更新计划
└── *.md             # 原始 BOM 资料存档
```

## 仓库内容

| 文件 | 内容 |
| --- | --- |
| `app.py` + `static/` + `index.html` | 网页看板（Flask 动态版，读写 `data.json`） |
| `data.json` | 看板数据源：库存、项目 BOM、出入库流水与 revision |
| `DELL服务器电源智能取电盒 - BOM采购清单-【260614.md` | 元器件 BOM 清单（含规格与采购信息） |
| `DELL服务器电源智能取电盒 - BOM清单-💰 采购进度-已花.md` | 采购进度与花费记录 |
| `📦 元器件库存看板-DELL服务器电源智能取电盒 — 采购登记.md` | 采购登记台账 |
| `🔧 元器件总库存看板.md` | 元器件总库存视图 |
| `Dell 服务器电源取电器.md` | 项目原始资料（开源项目参考） |

## API

| 方法 | 路径                  | 说明                                                          |
| ---- | --------------------- | ------------------------------------------------------------- |
| GET  | `/`                   | 看板页面                                                       |
| GET  | `/api/data`           | 读取数据 `{revision, inventory, projects, movements, source, degraded}`（`source` 非 `main` 表示主文件损坏已回退备份） |
| POST | `/api/data`           | 保存库存、项目和出入库流水；body 含 `base_revision` 做乐观锁校验；`force:true` 强制覆盖；冲突返回 409 + 服务器当前数据；条目数超上限返回 400 |
| GET  | `/api/health`         | 服务器状态：数据来源与降级标记、损坏文件列表、schema 版本、一致性体检（孤儿流水）、revision、条目数、备份数、git 仓库可用性、日志路径 |
| GET  | `/api/export`         | 下载服务器上的 `data.json`                                      |
| POST | `/api/git/commit`     | 一键把 `data.json` 提交进所在 git 仓库（路径限定提交，只动数据文件；无变更返回 `committed:false`；不在仓库内返回 503） |
| GET  | `/api/backups`        | 列出时间点备份（新→旧，含 revision / 条目数）                    |
| GET  | `/api/backups/<name>` | 读取某份备份内容（文件名白名单校验）                             |

## 数据与备份

- 改动防抖 0.4s 自动 POST；库存数量变化同时写入 `movements` 流水；写入是原子的（临时文件 → fsync → `os.replace` → 目录 fsync），断电 / 崩溃不会留下半截文件
- **两级备份**：每次写入前把当前版本存为 `data.json.bak`；距上次超过 60 秒的保存还会在 `backups/` 留一份时间点备份（`data-日期-时间-毫秒.json`，滚动保留 10 份，`BOTLIST_MAX_BACKUPS` 可调），每日另存一份快照 `daily-日期.json`（保留 30 天，可用 `BOTLIST_MAX_DAILY_BACKUPS` 调整）
- **冲突保护**：每个客户端保存时带上自己加载时的 `revision`，服务器发现不一致就返回 409，页面弹出让您选择「用我的覆盖」或「加载服务器版」——两台设备同时改不会再互相悄悄覆盖
- `data.json` 损坏时服务端自动按 `data.json.bak` → `backups/` 顺序回退读取，同时 `/api/health` 标记 `degraded:true`，页面顶部显示警示条
- **运行日志**：关键事件（启动、数据回退、保存失败、容量拒绝）写入数据文件同目录的 `botlist.log`，2MB × 3 自动轮转
- git 提交 `data.json` 即有完整历史：设置页「数据与存储 → 提交到 git」一键提交，或手动 `git add data.json && git commit -m "update"`；回溯用 `git log -p data.json`
- 设置页可导出 / 导入 JSON、下载服务器数据、恢复任意一份时间点备份、重置为内置初始数据

## 测试

```bash
python3 -m unittest discover -s tests -v   # 35 个用例：流水兼容 / 乐观锁与多设备冲突 / 备份隔离 / 路径安全 / 数据回退 / 降级报告 / 迁移 / 容量护栏 / git 一键提交等
```

`tests/ui_maintenance_smoke.js` 还覆盖库存位置、搜索直达操作、项目编辑、BOM 增改删保护、补货复制、持久化与移动端布局；`tests/fixtures/accounting.json` 用于验证多批次 / 部分覆盖、封装隔离、项目领用与冲销恢复。两者都只应连接隔离数据服务，不能直接对正式 `data.json` 执行写入测试。

## 维护约定

- 清单使用 Markdown 表格维护，采购数据同步更新到 `data.json`。
- 每次采购后同时更新「采购进度」与「库存看板」，保持两边一致。
- 代码或结构改动请一并更新 [CHANGELOG.md](CHANGELOG.md)。

## 文件名说明

2026-08-31 已将历史遗留的非法文件名（含 `*`）改为合规名称，内容不变；当前所有文件在 Windows 上均可正常检出。

---

## 文档

- [CHANGELOG.md](CHANGELOG.md) — 更新日志
- [ROADMAP.md](ROADMAP.md) — 未来更新计划
- [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) — `data.json` 字段说明（库存 / 项目 BOM / 流水 / 版本迁移）
- [AUDIT.md](AUDIT.md) — 系统审查报告（长期运行视角）与优化建议
