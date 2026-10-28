# data.json 字段说明

> 数据文件是服务端的唯一数据源（single source of truth）：前端所有改动都会 `POST /api/data` 全量写回这里。
> 本文按 2026-10-19 的代码（`app.py` + `static/app.js`）整理，修改数据结构时请同步更新本文并在 `_migrate()` 中追加迁移分支。

## 顶层结构

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `revision` | int | 乐观锁计数，从 1 开始，服务端每接受一次保存 +1。**不是数据结构版本**。客户端保存时带 `base_revision`，与服务器不符返回 409 |
| `schema_version` | int | 数据结构版本，当前为 `1`。加载时经 `app.py::_migrate()` 归一；调整结构时递增并追加迁移分支 |
| `inventory` | array | 库存条目（每个规格一条，套装拆件平铺） |
| `projects` | array | 项目及其 BOM |
| `movements` | array | 出入库流水（只追加，撤销用冲销记录，不物理删除） |

字段顺序固定为 `inventory → projects → movements → revision → schema_version`（`app.json.sort_keys = False`），避免每次保存产生全文件 diff。

## inventory 条目

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | ✓ | `i_` + 时间戳36进制 + 随机串，如 `i_lc0abc_x7k2` |
| `name` | string | ✓ | 规格 / 名称，如 `10kΩ`、`ESP32-S3-WROOM-1U-N16R8`；缺名称的条目会被数据体检标记 |
| `model` | string |  | 完整型号；缺省回落为 `name` |
| `category` | string | ✓ | 内置 9 类：芯片/模组、电阻、电容、电感、半导体、连接器、显示屏/模块、结构件、电源；也允许外部导入的自定义类别（渲染时会追加在内置类别之后） |
| `package` | string |  | 封装，如 `0603`、`SOT-23-6`；`-` 或空表示未指定。BOM 与库存匹配时封装不一致不会误配 |
| `location` | string |  | 实际存放位置，如 `A 柜 - 2 层`；参与搜索、筛选、补货清单 |
| `quantity` | int | ✓ | 剩余数量，≥ 0；真实数量变化应走「领用 / 入库」产生流水，直接改数字会记 `adjust` 流水 |
| `unit` | string |  | 单位：个 / 颗 / 对，缺省 `个` |
| `unitPrice` | number |  | 单价（¥），≥ 0；0 表示未知，库存资产按 0 计入（数据体检会提示） |
| `minStock` | int |  | 该条目自己的补货线；未设时按「类别默认 → 内置兜底」取值（见下） |
| `targetStock` | int |  | 该条目自己的补货目标，必须大于补货线 |
| `note` | string |  | 备注 |
| `tags` | string[] |  | 状态标签：`在用` / `闲置` / `停产` / `低库存`；`停产`、`闲置` 不参与补货建议 |

### 套装拆件附加字段（`fromPack` 存在时）

由「电阻包 / 电容包」等套装拆出的规格条目，价格按套装总价分摊，不允许直接改单价：

| 字段 | 说明 |
| --- | --- |
| `fromPack` | 来源套装名，如 `0603 电阻包`；器件视图按它聚合成一张可展开的卡 |
| `packPrice` | 套装总价，单颗均价 = `packPrice / (packSpecCount × origQty)` |
| `packSpecCount` | 套装内规格总数 |
| `origQty` | 每规格原始颗数；`consumed = origQty - quantity` |
| `consumed` | 已消耗颗数（派生值） |

### 补货线取值优先级

`条目自身 minStock` > `类别默认值（存在浏览器 localStorage 的 botlist_ui.categoryDefaults，不在 data.json 里）` > `内置兜底（套装拆件或带「低库存」标签 → 5，普通散件 → 0）`。

## projects 条目与 BOM

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `p_` 前缀 |
| `name` / `description` | string | 项目名 / 简介 |
| `spent` | number | 已花费（¥），手动维护 |
| `estimated` | string | 预估总计，允许区间文本如 `155~185` |
| `bom` | array | BOM 条目，见下 |

### bom 条目

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `b_` 前缀；同一项目内 `refDes` 唯一（保存时校验） |
| `refDes` | string | 位号，如 `R7`、`U4,U5,U6`、`DC1~DC4` |
| `category` / `name` / `model` / `package` / `quantity` / `note` | — | 同库存条目语义；与库存匹配时按 model > name > package 打分，封装必须一致 |
| `status` | string | `已购` / `已有` / `待购` / `排除`；`待购` 参与库存覆盖计算，`排除` 不计进度 |
| `allocation` | object | **从库存领用后**才有：`{id, lines:[{itemId, itemName, quantity, movementId}], createdAt, statusBefore}`。存在时该 BOM 不可直接编辑 / 删除，须先「退回库存」（会追加冲销流水并恢复 `statusBefore`） |

## movements 条目（出入库流水）

每次真实数量变化追加一条；撤销不删除，而是追加 `type: "reversal"` 的冲销记录。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `m_` 前缀 |
| `itemId` / `itemName` / `unit` | — | 指向库存条目；条目删除后靠 `itemName` 保留可读性 |
| `type` | string | `consume` 领用 / `restock` 入库 / `adjust` 调整（表格快改、盘点、编辑数量）/ `reversal` 冲销 |
| `quantity` | int | 绝对变化量 |
| `previousQty` / `newQty` | int | 变化前后数量；方向由此推断 |
| `note` | string | 用途 / 备注，如 `BOM R7`、`批量盘点`、`撤销：xxx` |
| `createdAt` | string | ISO 8601 时间戳 |

可选字段（BOM 领用 / 撤销时写入）：`sourceProjectId`、`sourceProjectName`、`sourceBomId`、`sourceBomRef`、`sourceStatusBefore`、`allocationId`、`reversalOf`（指向被冲销流水的 id）。

| 标记 | 说明 |
| --- | --- |
| `orphaned: true` | 所属库存条目被删除时打上（附 `orphanedAt`）；列表默认折叠、消耗统计与一致性体检排除 |
| 被 `reversalOf` 指向的流水 | 显示「已撤销」，不计入消耗统计 |

## 存储与版本惯例

- **写入是原子的**：临时文件 + `os.replace`；保存前先刷新 `data.json.bak`，再按策略落 `backups/data-时间戳-毫秒.json`（默认保留 10 份）与 `backups/daily-YYYYMMDD.json`（默认保留 30 份）。
- **schema 版本变更流程**：改结构 → `SCHEMA_VERSION` +1 → `_migrate()` 加对应分支（旧数据读入时自动升级，下次保存写回）→ 更新本文 → CHANGELOG 记录。
- **浏览器本地（不在 data.json）**：`botlist_theme`（主题）、`botlist_token`（访问令牌）、`botlist_ui`（默认视图 / 统计天数 / 展开的套装 / 预警开关 / 类别补货默认值）。
