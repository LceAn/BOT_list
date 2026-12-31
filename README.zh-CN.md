# BOT_list

> 自托管的元器件库存与项目 BOM 管理看板。

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/LceAn/BOT_list/actions/workflows/ci.yml/badge.svg)](https://github.com/LceAn/BOT_list/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab.svg)

[English](README.md) · 简体中文

BOT_list 帮你把电子工作台理清楚：库存台账、出入库流水和项目 BOM 都放在一个自托管网页里。它面向元器件散落在抽屉和表格里的硬件爱好者与小团队，采购前先看清手头有什么、还缺什么。所有数据都保存在代码旁边的单一 `data.json` 中，提交到 git 就自带完整历史，也不会被某个专有数据库绑住。

## 搜索与采购核对

输入项目名与封装（如 `LED 0603`）进行组合搜索。库存和 BOM 结果分别翻页，每页 50 行。修改关键词回到第一页，切换页面自动取消尚未完成的搜索。采购勾选按 BOM 行编号定位，同位号的物料可以分别标记。

## 截图

| 库存动态（深色） | 总览（深色） |
| --- | --- |
| ![库存动态](docs/screenshots/01-dashboard-dark.png) | ![总览](docs/screenshots/02-overview-dark.png) |
| **总库存（深色）** | **表格视图（浅色）** |
| ![总库存](docs/screenshots/03-inventory-dark.png) | ![表格视图](docs/screenshots/04-inventory-table-light.png) |

<p><img src="docs/screenshots/05-mobile-dark.png" width="280" alt="移动端布局"></p>

同一份数据与操作会自动适配手机、平板与电脑。

## 功能特性

- **库存台账** — 每个规格一条记录，包含存放位置（货架 / 柜子 / 抽屉）、类别、状态、封装与单价；卡片与表格双视图、双击就地编辑、批量盘点，以及按类别 / 状态 / 封装 / 位置筛选。
- **补货决策** — 每个规格都有独立的补货线与目标库存（支持按类别设置默认值）；触线后直接给出建议补货数量，并可一键复制带存放位置的补货清单。
- **出入库流水** — 领用与入库只追加记录；撤销时写入冲销条目而非删除历史，消耗可以归集到具体项目。
- **项目 BOM** — 按类别分组的位号清单；从库存领用时自动关联批次，退回时原子地恢复库存与 BOM 状态。
- **待购清单** — 跨项目聚合待购 BOM，先核对现有库存（支持多批次分配，封装不一致不会误配），只列出真正缺的部分。
- **概览与报表** — 一屏查看库存种类、颗粒数、库存资产、库存预警、项目进度与类别价值分布；库存清单与待购清单可导出 CSV（UTF-8 BOM，Excel 直接打开）。
- **数据可靠性** — 改动防抖 0.4 秒后原子写入（临时文件、`rename`、`fsync`）；每次写入前先刷新 `data.json.bak`；滚动保留时间点备份（默认 10 份，毫秒级命名）与每日快照（默认 30 份），可在设置页查看、下载和一键恢复。
- **多设备编辑** — 其他设备先保存时，乐观锁返回 HTTP 409 并附带服务器副本，界面展示双方差异由你决定如何合并；共享网络下可用可选令牌（`--token`）保护数据接口。
- **操作体验** — `Ctrl+K` / `Cmd+K` 命令面板（视图、项目、高频操作与元器件模糊直达），`/` 快速聚焦搜索，深浅主题、响应式布局，以及始终可见的保存 / 离线 / 冲突状态。

## 快速开始

需要带 Flask 的 Python 3，`waitress` 作为可选生产服务器会一并安装。

```bash
git clone https://github.com/LceAn/BOT_list.git
cd BOT_list

# 仅 Flask（含可选 waitress）
pip3 install -r requirements.txt

# 启动，默认 http://127.0.0.1:8000
python3 app.py

# 局域网访问（手机连接同一 Wi-Fi）
python3 app.py --host 0.0.0.0
```

Windows 下请把 `python3` / `pip3` 换成 `python` / `pip`。当环境里可以导入 `waitress` 且未传 `--dev` 时，服务以 waitress（8 线程）运行；否则回退到 Flask 开发服务器。仓库自带的 `data.json` 是一个真实示例项目（DELL 服务器电源取电盒），可用于体验全部功能；想清空重来，在设置页重置或直接替换该文件即可。

## 配置

### 命令行参数

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `--host` | `127.0.0.1` | 监听地址；`0.0.0.0` 允许局域网访问 |
| `--port` | `8000` | 监听端口 |
| `--data` | `./data.json` | 数据文件路径 |
| `--token` | 空 | 可选的访问令牌；启用后数据接口需要鉴权（浏览器打开时输入一次即可） |
| `--dev` | 关闭 | 即使已安装 waitress 也强制使用 Flask 开发服务器 |

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `BOTLIST_DATA` | `./data.json` | 数据文件路径（同 `--data`） |
| `BOTLIST_TOKEN` | 空 | 访问令牌（同 `--token`） |
| `BOTLIST_MAX_BACKUPS` | `10` | 时间点备份份数 |
| `BOTLIST_MAX_DAILY_BACKUPS` | `30` | 每日快照份数 |
| `BOTLIST_BACKUP_MIN_SECS` | `60` | 两次时间点备份的最小间隔（秒） |
| `BOTLIST_MAX_ITEMS` | `50000` | 库存条目数上限护栏 |

### 数据存储

`data.json` 包含 `inventory`、`projects`、`movements`、`revision` 与 `schema_version`，字段说明见 [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md)。备份文件写在它旁边：`data.json.bak`，以及 `backups/` 目录下的 `data-YYYYMMDD-HHMMSS-mmm.json` 与 `daily-YYYYMMDD.json`；`botlist.log`（轮转，2 MB x 3 份）记录服务事件。这些运行时产物均已加入 git 忽略。需要完全复现已验证的依赖组合时，执行 `pip3 install -r requirements.lock`。

### 长期运行

`deploy/` 提供守护配置模板（崩溃自动拉起、开机自启），按文件内注释启用：

- macOS launchd：把 `deploy/com.botlist.server.plist` 复制到 `~/Library/LaunchAgents/`，用 `launchctl` 加载。
- Linux systemd（用户级单元）：把 `deploy/botlist.service` 复制到 `~/.config/systemd/user/`，执行 `systemctl --user enable --now botlist`。

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 看板页面 |
| GET | `/api/data` | 读取数据，含数据来源与降级标记 |
| POST | `/api/data` | 保存数据；`base_revision` 为乐观锁，冲突时返回 409 与服务器副本 |
| GET | `/api/health` | 状态体检：数据来源、schema 版本、一致性、备份与 git 可用性 |
| GET | `/api/export` | 下载 `data.json` |
| GET | `/api/backups` | 备份列表（含备份时刻） |
| GET | `/api/backups/<name>` | 读取某份备份 |
| POST | `/api/git/commit` | 把 `data.json` 提交到所在的 git 仓库（异地容灾） |

## 项目结构

```
BOT_list/
├── app.py              # Flask 后端：页面、REST API、乐观锁、备份、令牌鉴权
├── index.html          # 页面骨架
├── static/
│   ├── app.js          # 前端入口（最后加载）
│   ├── js/01-12        # 按序号加载的模块：core、store、calc、shell、视图、弹窗、命令面板
│   └── style.css       # 设计令牌与主题
├── data.json           # 数据文件（git 跟踪，git 即历史）
├── deploy/             # launchd / systemd 守护模板
├── docs/               # DATA_SCHEMA.md 与截图
├── tests/              # 后端 unittest + headless Chrome 前端测试
└── CHANGELOG.md、ROADMAP.md、AUDIT.md、CONTRIBUTING.md
```

## 测试

```bash
# 后端 38 项：乐观锁、备份、数据回退、令牌、容量护栏、fsync 等
python3 -m unittest discover -s tests -v

# 前端 67 项断言（回归 + 冒烟），需要 Node >= 22
# 自动启动隔离的 Flask 服务与 headless Chrome，不会触碰你的 data.json
node tests/run_ui_tests.js
```

UI 测试编排器会自动探测能 `import flask` 的 Python 和 Chrome 可执行文件；也可用 `BOTLIST_PYTHON`、`BOTLIST_CHROME`、`BOTLIST_CHROME_SANDBOX`（保留 Chrome 沙箱）手动指定，或用 `SUITES=ui_regression.js` 只跑一套。CI（`.github/workflows/ci.yml`）在每次推送与 PR 时执行后端测试、对所有前端与测试文件做 `node --check` 语法检查，并运行 headless UI 测试。

## 路线图

- [x] `Ctrl+K` 命令面板
- [ ] 流水按月归档，控制文件体积
- [ ] 中文之外的界面语言
- [ ] 数据量显著增长后迁移到 SQLite

完整演进记录见 [ROADMAP.md](ROADMAP.md) 与 [CHANGELOG.md](CHANGELOG.md)。

## 参与贡献

欢迎 Issue 与 PR。请 Fork 后从 `main` 拉分支，并遵循 [CONTRIBUTING.md](CONTRIBUTING.md)：

1. 后端改动附带 `unittest` 用例；UI 改动请运行 `node tests/run_ui_tests.js`。
2. 提交信息用中文，前缀遵循 `feat:` / `fix:` / `docs:` / `chore:` / `test:` / `ci:`（与现有 `git log` 一致）。
3. 修改数据结构时递增 `SCHEMA_VERSION`，在 `_migrate()` 中追加迁移分支，并同步更新 [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md)。

## 文档

- [CHANGELOG.md](CHANGELOG.md) — 更新日志
- [ROADMAP.md](ROADMAP.md) — 后续计划
- [CONTRIBUTING.md](CONTRIBUTING.md) — 开发流程与约定
- [AUDIT.md](AUDIT.md) — 工程审计与跟进事项
- [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) — `data.json` 字段说明

## 许可证

MIT — 见 [LICENSE](LICENSE)。
