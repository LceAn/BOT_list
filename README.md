<div align="center">

# 📦 BOT_list

**自托管的元器件库存与项目 BOM 管理看板**

单一 `data.json` 数据源 · 多设备实时同步 · 数据完全归自己所有

[![CI](https://github.com/LceAn/BOT_list/actions/workflows/ci.yml/badge.svg)](https://github.com/LceAn/BOT_list/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/python-3.10%2B-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Tests](https://img.shields.io/badge/tests-38%20backend%20%2B%2064%20UI-brightgreen)
![No build](https://img.shields.io/badge/frontend-vanilla%20JS%20·%20no%20build-orange)

**[快速开始](#-快速开始) · [功能总览](#-功能总览) · [截图](#-截图) · [部署](#-长期运行) · [参与贡献](#-参与贡献)**

</div>

---

## 截图

| 库存动态（深色） | 总览（深色） |
| --- | --- |
| ![库存动态](docs/screenshots/01-dashboard-dark.png) | ![总览](docs/screenshots/02-overview-dark.png) |
| **总库存（深色）** | **数据表格（浅色）** |
| ![总库存](docs/screenshots/03-inventory-dark.png) | ![表格](docs/screenshots/04-inventory-table-light.png) |

<div align="center">
  <img src="docs/screenshots/05-mobile-dark.png" width="280" alt="移动端" />
  <p><sub>响应式布局，手机 / 平板 / 电脑访问同一份数据</sub></p>
</div>

## 为什么做这个

电子 DIY 的库存管理痛点：库存散落在表格和脑子里，采购前不知道已有多少、缺多少；BOM 和库存对不上，重复买、买错型号。BOT_list 把 **库存台账、出入库流水、项目 BOM** 放进一个自托管网页——数据就是一个 git 仓库里的 `data.json`，版本历史天然完整，永远不会被服务绑架。

- **零依赖部署**：一个 Python 文件 + 两个静态资源，没有数据库、没有前端构建
- **多设备即开即用**：局域网内任何设备打开浏览器就能用，改完自动落盘
- **数据可审计**：每次数量变化留流水，撤销是追加冲销而非删除；乐观锁防多设备互相覆盖

## ✨ 功能总览

**库存管理**
- 🗃 总库存：货架 / 柜子 / 抽屉级存放位置，类别 / 状态 / 封装 / 位置筛选，卡片与表格双视图，双击就地编辑，一次盘点多个规格
- 🚦 补货决策：每规格独立补货线与目标库存（支持按类别设默认值），触线直接给出建议补货数量，一键复制带存放位置的补货清单
- 📦 出入库流水：领用 / 入库自动记录，撤销为追加冲销（不删历史），可按项目归集消耗去向

**项目与采购**
- 🔌 项目 BOM：按类别分组的位号清单；从库存领用自动保存批次关联，退回时原子恢复库存与 BOM 状态
- 🛒 待购清单：跨项目聚合待购 BOM，先核对现有库存（多批次分配、封装不一致不误配），只买真正缺的
- 📊 概览：库存种类 / 颗粒 / 资产 / 预警 / 项目进度，类别价值分布一屏可查

**数据可靠性**
- 💾 自动保存：改动防抖 0.4s 落盘，原子写入（临时文件 + rename + fsync），断电不损坏数据
- 🕘 两级备份：每次写入前刷新 `data.json.bak`；滚动保留 10 份时间点备份（毫秒级命名）+ 每日快照 30 份，设置页可查看 / 下载 / 一键恢复
- 🔐 乐观锁：多设备同时编辑冲突时返回 409 并展示双方差异，由你决定覆盖或加载
- 🩺 故障可视：主数据损坏自动回退备份并在页顶警示；服务离线 60 秒内被发现；运行日志自动轮转
- 🔑 可选令牌鉴权：共享网络下加 `--token` 保护数据接口

**体验**
- ⌘K 命令面板：视图、项目、高频操作与元器件模糊直达，键盘完整（↑↓ / ⏎ / Esc）
- 🌗 深色 / 浅色主题，跟随系统或手动固定
- 🔍 全局搜索：名称 / 型号 / 封装 / 位置 / 备注，组合关键词（`0603 10k`），`/` 快速聚焦，命中高亮
- 📱 响应式：窄屏自适应布局，保存 / 离线 / 冲突状态始终可见
- 🏷 CSV 导出：库存清单与待购清单（UTF-8 BOM，Excel 直接打开）

## 🚀 快速开始

```bash
# 1. 获取代码
git clone https://github.com/LceAn/BOT_list.git
cd BOT_list

# 2. 安装依赖（仅 Flask，可选 waitress 生产服务器）
pip3 install -r requirements.txt

# 3. 启动（默认 http://127.0.0.1:8000）
python3 app.py

# 4. 局域网访问（手机连同一 Wi-Fi）
python3 app.py --host 0.0.0.0
```

可选参数：

```bash
python3 app.py --port 9000 --data /path/to/data.json --dev   # 自定义端口 / 数据文件 / 强制开发服务器
python3 app.py --host 0.0.0.0 --token 你的口令                # 局域网 + 令牌鉴权
```

环境变量：`BOTLIST_DATA`（数据文件路径）、`BOTLIST_TOKEN`（令牌）、`BOTLIST_MAX_BACKUPS`（时间点备份数，默认 10）、`BOTLIST_MAX_DAILY_BACKUPS`（每日快照数，默认 30）、`BOTLIST_BACKUP_MIN_SECS`（时间点备份最小间隔，默认 60）、`BOTLIST_MAX_ITEMS`（库存条目护栏，默认 50000）。

完全复现已验证的依赖组合：`pip3 install -r requirements.lock`。

### 数据在哪

所有数据保存在仓库根目录的 `data.json`（git 跟踪 → 提交即有完整历史）。仓库自带的示例数据即一个真实项目（DELL 服务器电源取电盒），可用于体验全部功能；清空重来用「设置 → 数据与存储 → 重置」或直接替换文件。

## 🖥 长期运行

`deploy/` 提供守护配置模板（崩溃自动拉起 + 开机自启），按文件内注释启用：

- **macOS（launchd）**：`deploy/com.botlist.server.plist` → 复制到 `~/Library/LaunchAgents/` 后 `launchctl load`
- **Linux（systemd）**：`deploy/botlist.service` → 放到 `~/.config/systemd/user/` 后 `systemctl --user enable --now botlist`

## 🧪 测试

```bash
python3 -m unittest discover -s tests -v   # 后端 38 项：乐观锁 / 备份 / 数据回退 / 令牌 / 容量护栏 / fsync 等
node tests/run_ui_tests.js                 # 前端 67 项（回归 36 + 冒烟 31）：自动起隔离服务 + headless Chrome（需 Node ≥ 22）
```

前端回归覆盖交互缺陷防回退（内联编辑、冲突处理、输入法兼容、口径一致性、键盘可达性与对话框无障碍语义等），CI 在每次推送 / PR 时自动执行全部三层。

前端测试的环境变量：`BOTLIST_PYTHON`（指定装了 flask 的解释器；不设则自动探测）、`BOTLIST_CHROME`（Chrome 路径；不设则按平台探测）、`BOTLIST_CHROME_SANDBOX`（设为任意值即保留 Chrome 沙箱，默认在容器 / 受限环境关闭）、`SUITES=ui_regression.js`（只跑一套）。

## 📁 目录结构

```
├── app.py            # Flask 后端：页面 + REST API + 乐观锁 + 备份 + 令牌鉴权
├── index.html        # 页面骨架
├── static/           # 前端（vanilla JS 多模块，无构建；static/js/01~12 按序加载，app.js 为入口）
├── data.json         # 数据文件（git 跟踪 → 天然版本历史）
├── deploy/           # launchd / systemd 守护模板
├── docs/             # 字段说明（DATA_SCHEMA.md）与截图
├── tests/            # 后端 unittest + 前端回归 / 冒烟（headless Chrome）
└── *.md              # 示例项目的原始 BOM 资料
```

## 📡 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 看板页面 |
| GET | `/api/data` | 读取数据（含数据来源与降级标记） |
| POST | `/api/data` | 保存数据；`base_revision` 乐观锁，冲突返回 409 + 服务器副本 |
| GET | `/api/health` | 状态体检：数据来源 / schema 版本 / 一致性 / 备份 / git 可用性 |
| GET | `/api/export` | 下载 `data.json` |
| GET | `/api/backups` | 备份列表（含备份时刻） |
| GET | `/api/backups/<name>` | 读取某份备份 |
| POST | `/api/git/commit` | 一键提交 `data.json` 到所在 git 仓库（异地容灾） |

## 🗺 路线图

- [x] ⌘K 命令面板（全局直达视图 / 条目 / 操作）
- [ ] 流水按月归档（数据量增长后控制文件体积）
- [ ] 多语言界面（当前中文）
- [ ] SQLite 存储后端（数据量显著增长后）

完整演进记录见 [ROADMAP.md](ROADMAP.md) 与 [CHANGELOG.md](CHANGELOG.md)。

## 🤝 参与贡献

欢迎 Issue 与 PR：

1. Fork 后从 `main` 拉分支
2. 后端改动请附 `unittest` 用例；UI 改动跑一遍 `node tests/run_ui_tests.js`
3. 提交信息用中文，格式参考 `git log`（`feat:` / `fix:` / `docs:` / `chore:`）
4. 改数据结构时同步 [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) 与 `_migrate()` 迁移分支

## 📄 许可证

[MIT](LICENSE) © 2026 LceAn
