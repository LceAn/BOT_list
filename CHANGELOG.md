# 更新日志

本文件记录 BOT_list 的重要变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

## [未发布] - 2026-09-12

### 新增
- **Flask 动态版看板**：新增 `app.py`，提供页面与 REST API（`/api/data`、`/api/health`、`/api/export`、`/api/backups`），数据统一保存在服务器端 `data.json`，任意设备浏览器访问同一份数据。
- **数据安全机制**：写入采用原子替换（临时文件 + `os.replace`）；双级备份（`data.json.bak` + `backups/` 滚动 10 份）；`revision` 乐观锁防止多设备互相覆盖；主文件损坏时自动回退到备份。
- **自动化测试**：`tests/test_app.py` 覆盖乐观锁、备份隔离、数据回退、路径安全等 16 个用例；`tests/ui_maintenance_smoke.js` 为浏览器端冒烟测试。

### 变更
- 前端从单文件 `index.html` 拆分为 `index.html` + `static/app.js` + `static/style.css`，样式改为 CSS 变量驱动的浅色 / 深色双主题。
- 界面优化：统计卡片改为彩色图标 + 大数字布局；「库存关注项」在库存健康时显示距补货线最近的规格而非空白；类别资产分布按价值排序且小值类别可见；项目进度圆环百分比修复显示；多处字号与色彩语义统一。
- README 重写为 Flask 版说明，补充目录结构、API 表、数据与备份机制、维护约定；`.gitignore` 合并补充 Python 与运行时数据规则。

### 说明
- `data.json` 补上 `revision` 字段，库存 207 条与项目 BOM 内容未变更。

## [未发布] - 2026-08-31

### 修复
- 历史遗留的 `**Dell 服务器电源取电器**.md` 重命名为 `Dell 服务器电源取电器.md`（内容不变），全仓库文件名在 Windows 上完全合规，skip-worktree 标记清零。

## [未发布] - 2026-08-30

### 变更
- 重写 README：从模板占位改为真实的内容说明（内容索引、看板用法、维护约定）。
- 新增 `CHANGELOG.md` 与 `ROADMAP.md`。

### 说明
- 本次为文档整理，清单数据与看板页面未改动。

## 历史概要

- 2026-07-28 `docs: standardize README structure` — 上一轮模板化整理（本次在其基础上落地为实际内容）。
- 2026-07-15、2026-07-01：DELL 服务器电源智能取电盒 BOM 清单、看板页面与采购登记陆续入库。
