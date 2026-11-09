# 贡献指南

感谢关注 BOT_list！这是一个"数据可靠性优先"的自托管工具，贡献时请记住一条核心原则：
**任何改动都不能悄悄丢失或改写用户数据**——不确定就只提示、不自动改。

## 开发环境

```bash
git clone https://github.com/LceAn/BOT_list.git
cd BOT_list
pip3 install -r requirements.txt        # 仅 Flask（可选 waitress）

python3 -m unittest discover -s tests -v   # 后端 38 项
node tests/run_ui_tests.js                 # 前端 67 项（Node ≥ 22，自动起隔离服务 + headless Chrome）
```

前端测试会自动创建临时数据目录和 headless Chrome，**不会触碰真实的 `data.json`**。
编排器会自动探测能 `import flask` 的 Python；环境特殊时可用 `BOTLIST_PYTHON=/path/to/python` 与 `BOTLIST_CHROME=/path/to/chrome` 指定。

新增键盘 / 对话框相关功能时，请一并确认：打开与关闭后焦点去向、Tab 是否闭环在 dialog 内、背景是否 `inert`、`aria-labelledby` / `aria-activedescendant` 是否指向真实存在的元素。

## 提交约定

- 提交信息用中文，前缀 `feat:` / `fix:` / `docs:` / `chore:` / `test:` / `ci:`
- 一个提交做一件事；改动行为时同步 [CHANGELOG.md](CHANGELOG.md)（Keep a Changelog 格式）
- 改数据结构时：`SCHEMA_VERSION` +1、`_migrate()` 加迁移分支、更新 [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md)
- UI 改动请同时确认深色 / 浅色主题与移动端（≤560px）表现

## 代码风格

- 后端：标准库 + Flask，注释解释「为什么」而不是「做什么」
- 前端：vanilla JS 多文件（`static/app.js` 入口 + `static/js/01~12` 模块），无构建步骤、无框架、全局命名空间——文件名序号即加载顺序，新模块接着编号，入口必须最后加载
- CSS：设计令牌集中在 `:root` / `html.theme-dark`，新组件优先复用既有变量

## 报告问题

提交 Issue 时请附：启动命令（脱敏）、浏览器与系统、复现步骤、`botlist.log` 相关片段。
涉及数据异常的，优先用「设置 → 数据与存储」的导出功能附上脱敏 JSON。
