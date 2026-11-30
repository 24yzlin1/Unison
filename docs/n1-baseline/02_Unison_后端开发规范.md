# Unison · 后端开发规范

> 技术栈：Node.js 20 LTS / **Express 5 + TypeScript** / SQLite（`better-sqlite3`）
> 类型检查：**TypeScript `tsc --strict`（运行时代码）+ Pyright `strict`（Python 工具链）**
> 命名：变量必须显式标注类型；禁止 `idx` / `ctx` / `cnt` 一类魔法缩写，一律英文全称
> 文案：代码注释、日志与所有提示语一律英语，风格对齐 Python 标准库自带文案
> 配套：《01_Unison_项目策划书》《03_Unison_前端开发规范》《04_Unison_开发路线图》《05_Unison_前端页面设计》《06_Unison_后端API接口设计》

---

## 零、工具边界（先读这一节）

**Pyright 是 Python 类型检查器，不检查 TypeScript 代码。** 本项目运行时已定为 Express + TypeScript，因此严格类型检查分两侧落地，两侧共用同一套命名与文案基线：

| 范围 | 检查器 | 配置入库 | 合并门槛 |
|---|---|---|---|
| `backend/src/**` 运行时代码 | `tsc --strict` + 附加严格开关 | `tsconfig.json` | 零错误 |
| `scripts/**` Python 工具链（种子、并发压测、模拟流、故障注入、演示编排） | **Pyright `strict`** | `pyrightconfig.json` | 零错误 |

两组配置都必须提交，禁止靠命令行临时参数跑检查。`scripts/**` 的函数参数、返回值与局部变量，含测试脚本，全部显式标注；禁止 `Any`、禁止 `# type: ignore`、禁止多余忽略注释。第三方库缺存根时在 `scripts/stubs/` 补最小声明，不用 `Any` 兜底。

`pyrightconfig.json` 至少包含：`typeCheckingMode: "strict"`，`reportMissingTypeStubs`、`reportUnnecessaryTypeIgnoreComment`、`reportUnknownParameterType`、`reportUnknownArgumentType`、`reportUnknownVariableType`、`reportUnknownMemberType`、`reportMissingParameterType` 全部为 `"error"`，并开启 `reportUnusedFunction` 与 `reportUnusedVariable`。全部写进配置文件，不靠命令行参数传递。

---

## 一、总体架构

四层架构，依赖方向 `main → scope → core → repos → types`。

| 层 | 目录 | 核心职责 | 禁止事项 |
|---|---|---|---|
| 类型定义 | `src/types/` | 数据行类型、帧语义类型、请求 / 响应 DTO、统一响应结构、配置模型 | 放运行时逻辑 |
| 数据访问 | `src/repos/` | SQLite 连接、建表索引、全部 SQL 与行映射、模型流式客户端、SSE 连接池 | 写业务判断；外传裸驱动行 |
| 业务逻辑 | `src/core/` | 版本裁决、生成调度、打断边界、确认落库、任务接管、身份生命周期 | 收原始字典；做 HTTP 适配 |
| 路由控制 | `src/scope/` | 参数校验与归一化、身份解析、响应包装、REST 路由与 SSE 端点 | 写 SQL；返回非 200 状态码 |

**各层只做本职内的事**：参数校验在 `scope`，业务规则在 `core`，SQL 在 `repos`，类型在 `types`。

### 目录结构（初期扁平）

```
backend/
├── src/
│   ├── types/
│   │   ├── common.ts            # 统一响应结构、分页结构
│   │   ├── config.ts            # 配置模型（从 .env 读取并校验）
│   │   └── <domain>.ts          # 数据行类型 + 请求 / 响应 DTO
│   ├── repos/
│   │   ├── database.ts          # 连接、PRAGMA、事务入口、行映射工具
│   │   ├── model_client.ts      # 大模型流式 HTTP 客户端（全仓唯一调用点）
│   │   ├── stream_hub.ts        # SSE 连接池与跨实例帧转发
│   │   └── <domain>.ts          # 纯 SQL
│   ├── core/
│   │   ├── common.ts            # 业务异常、领域规则工具
│   │   └── <domain>.ts          # 业务用例
│   ├── scope/
│   │   ├── common.ts            # 校验工具、响应包装、异常处理
│   │   └── <domain>.ts          # 路由与依赖
│   └── main.ts                  # 应用装配入口
├── tests/
├── scripts/                     # Python 工具链，Pyright strict 管辖
│   ├── seed.py
│   ├── concurrency_test.py
│   ├── mock_stream.py
│   └── fault_injection.py
├── package.json                 # 锁版本，不建多余依赖清单
├── tsconfig.json
├── pyrightconfig.json
└── .env.example
```

各层初期扁平，不按领域建子目录；某层文件超过 6 个或出现明显领域聚集时才拆，且**必须四层对称拆分**。

### 导入与命名

- 一律使用 `@/` 路径别名绝对导入，禁止相对路径跨层引用（含 `../../core/...`）。
- 别名解析配置随构建一起入库，演示机与开发机行为一致。
- 禁止在 `main.ts` 之外装配路由；禁止新建第二个入口文件。

---

## 二、配置基线（`.env` / `.env.example`）

敏感项只放本地 `.env`；仓库只提交 `.env.example`，键名完全一致、值为占位符、注释一律英语。

```
# API key for the model provider. Required unless MOCK_STREAM_ENABLED=true.
MODEL_API_KEY=replace-with-your-key

# Path to the SQLite state file. Never commit this file.
DATABASE_PATH=./data/unison.sqlite

# Enable the prerecorded stream and skip model API key validation.
MOCK_STREAM_ENABLED=false

# Listen address. Use 0.0.0.0 so other devices on the LAN can connect.
HOST=0.0.0.0
PORT=3000

# Allow the fault panel to trigger controlled failures.
FAULT_INJECTION_ENABLED=true
```

| 约定 | 说明 |
|---|---|
| 实例标识 | **不写死在 `.env`**，由启动上下文注入，保证可独立停止、可临时加一个 |
| 缺配置 | 缺 `MODEL_API_KEY` 或 `DATABASE_PATH` 时启动即给出明确英语提示；模拟流开启时跳过 key 校验 |
| 配置模型 | `types/config.ts` 内完成类型转换与校验，业务代码只消费 typed 配置对象 |
| 仓库卫生 | 本地 `.env`、SQLite 文件、录屏原始文件一律不入库 |

---

## 三、统一响应格式

所有 REST 接口 **HTTP 状态码固定为 200**，业务状态通过响应体顶层 `code` 区分。前端只判断 `code === 200`，禁止依赖 HTTP 状态码做分支。

| 字段 | 类型 | 说明 |
|---|---|---|
| `code` | 整数 | `200` 成功，其余为错误码 |
| `message` | 字符串 | 可直接展示的**英语**提示 |
| `payload` | 泛型 | 业务数据；失败时置空或给出最小上下文 |

- 响应结构定义在 `types/common.ts`，使用泛型参数，**禁止把 `payload` 写成 `any`**，禁止空泛型参数。
- 401 / 404 / 409 全部以 HTTP 200 返回，只体现在**顶层** `code`，**禁止 `payload.code`**。
- 列表响应统一包分页：`items` / `total` / `page` / `pageSize`，分页字段在 `payload` 内，不是信封顶层。
- 后端错误码常量与前端常量表两处逐字一致，同一次提交内同步。

```ts
// The single response envelope used by every REST endpoint.
// The business status lives at the top level, never inside payload.
interface ResponseEnvelope<TPayload> {
  code: number;
  message: string;
  payload: TPayload;
}

// List endpoints wrap their result in this page structure.
interface Page<TItem> {
  items: TItem[];
  total: number;
  page: number;
  pageSize: number;
}
```

### 三种形态与失败规则

| 形态 | `code` | `payload` |
|---|---|---|
| 成功对象 | `200` | 具体业务类型 |
| 成功分页 | `200` | `Page<TItem>` |
| 失败 | 非 `200` | `null` |

失败时 `payload` 默认 `null`，前端不得读取。仅以下 409 分支允许**最小上下文**：重复提问附 `duplicate: true`、重复打断附 `interrupted: false`、编辑版本过期附最新 `RoomSnapshot` 供回滚重放、模型降级以 `code: 200` 附 `fallback: true`。400 / 401 / 404 一律 `payload: null`；`404` 与无权进入房间同一句文案，不通过 payload 泄露枚举判据。

每个接口的 `TPayload` 具体类型登记在《06_Unison_后端API接口设计》第十一节；`GET /api/rooms/:roomIdentifier/stream` 为 SSE 帧流，是唯一不走信封的接口。

### 错误码

| code | 含义 | 触发场景 |
|---|---|---|
| 200 | 成功 | — |
| 400 | 参数或业务规则不允许 | 参数缺失 / 类型错 / 取值非法；房间已关闭提问；帧段范围非法 |
| 401 | 身份问题 | 端标识缺失、过期或无法解析 |
| 404 | 资源不存在 | 房间、版本段、生成任务不存在；**身份无权进入房间也归入本码** |
| 409 | 版本冲突 | 编辑 `baseVersion` 已过期；同房间生成已在进行；重复打断；重复提问（幂等回执） |

**防枚举例外**：房间不存在与「端标识无权进入该房间」统一返回 `404`，与「资源不存在」使用**同一句** `message`。房间号是短字符串，若 404 与 401/403 可区分，等于给出枚举探测的判据。本项目不设角色体系，因此不使用 403。

**降级不返错**：模型超时 / 失败 / 限流时返回 `200` 与预置降级回复，并在 `payload` 标记 `fallback: true`；该回复照常进入确认落库流程。

### 英语文案基线

所有注释、日志、`message`、启动提示、`.env` 注释、提交信息示例一律英语，风格对齐 Python 标准库自带文案：**简洁陈述句、首字母大写、句末句号、现在时或祈使句、不用感叹号 / emoji / 营销词 / 缩写形式**。

```
// Return the snapshot for the room at the given version.
// Do not use a local clock for ordering; the server owns the version.
```

```
"Invalid room identifier."
"The endpoint identity is missing or has expired."
"The room does not exist."
"A generation is already in progress."
"The base version is stale. The latest snapshot was returned."
"The model service is unavailable. A fallback response was issued."
"Version gap detected. The missing frames were requested."
```

禁止中文提示语、禁止 `Oops!`、禁止 `don't`（写 `do not`）、禁止把内部异常文本回显给前端。

---

## 四、命名与类型标注（硬性）

### 禁止魔法缩写

| 禁用 | 全称 | 禁用 | 全称 |
|---|---|---|---|
| `idx` | `index` | `ctx` | `context` |
| `cnt` | `count` | `req` | `request` |
| `res` | `response` | `err` | `error` |
| `msg` | `message` | `db` | `database` |
| `cfg` | `configuration` | `tmp` | `temporary` |
| `buf` | `buffer` | `gen` | `generation` |
| `prev` | `previous` | `cur` | `current` |
| `val` | `value` | `meta` | `metadata` |
| `env` | `environment` | `init` | `initialize` |
| `cb` | `callback` | `param` | `parameter` |
| `id` | `identifier` | `ts` | `timestamp` / `issuedAt` |

**白名单**（标准协议术语，不算魔法缩写）：`HTTP`、`URL`、`API`、`JSON`、`UUID`、`SSE`、`SQL`、`DTO`、`PRAGMA`、`WAL`；文件名 `.env`、`.env.example`、`app.css` 不受此限。字段名同样用全称：`roomIdentifier`、`endpointIdentifier`、`generationIdentifier`、`baseVersion`、`roundTripTimeMilliseconds`。

### 变量必须显式标注类型

即使类型可推断，声明处也写完整标注；函数参数、返回值、类成员、测试脚本变量一律标注。

```ts
const currentVersion: number = 0;
const pendingFrames: Frame[] = [];
const roomIdentifier: string = request.body.roomIdentifier;

function applyFrame(frame: Frame, cursor: number): number {
  // Return the next cursor. Do not order frames by a local clock.
  return frame.version > cursor ? frame.version : cursor;
}
```

Svelte 侧对应写法见《03_Unison_前端开发规范》。

### TypeScript 严格开关（`tsconfig.json`）

| 开关 | 要求 |
|---|---|
| `strict` | 必开 |
| `noUncheckedIndexedAccess` | 开，取数组元素必须处理可能为空 |
| `exactOptionalPropertyTypes` | 开 |
| `noImplicitOverride` / `noFallthroughCasesInSwitch` | 开 |
| `noPropertyAccessFromIndexSignature` | 开 |
| `noImplicitAny` / `noImplicitReturns` | 开 |

**禁用清单**：`any`（显式与隐式）、`@ts-ignore`、`@ts-expect-error`、裸忽略注释、`as unknown as T` 绕过、无类型断言把边界值直接变成业务类型、字典下标取值当业务对象。评审逐条查，静态扫描脚本随仓库提交。

### 无类型值只在边界出现一次

| 边界 | 处理方式 | 归属层 |
|---|---|---|
| 请求体与查询参数 | 结构由请求模型自动校验；业务性校验与归一化由 `scope` 完成，产出 typed DTO | `scope` |
| 数据库返回值 | `repos` 内统一做一次「驱动行 → 数据行类型」显式映射，逐字段取值校验，对外只暴露 typed 结果 | `repos` |
| 身份解析 | 依赖注入内校验端标识结构并转成 typed 身份对象，禁止业务代码自行解析 | `scope` |
| 模型流 | `model_client` 内把流式块转成 typed 帧，禁止把原始响应对象外传 | `repos` |
| 配置读取 | `types/config.ts` 内完成校验与转换 | `types` |
| 异常 | 异常处理器用类型守卫区分业务异常与未知异常；未知异常记日志并返回通用英语文案 | `scope` |

---

## 五、接口契约

前缀 `/api`，不带版本号；路径段用完整单词，禁止缩写；资源名用复数；动作性接口用动词子路径。

| 方法 | 路径 | 说明 | 身份 |
|---|---|---|---|
| POST | `/api/rooms` | 创建房间，返回房间标识、创建者端标识与初始快照 | 公开 |
| POST | `/api/rooms/join` | 按房间标识加入，签发端标识，返回快照与当前版本 | 公开 |
| GET | `/api/rooms/{roomIdentifier}/members` | 在线成员、显示名、所连实例、发起者标注 | 端标识 |
| POST | `/api/rooms/{roomIdentifier}/heartbeat` | 心跳上报；离线恢复后快速标记在线 | 端标识 |
| POST | `/api/rooms/{roomIdentifier}/leave` | 主动离开，释放端身份 | 端标识 |
| GET | `/api/rooms/{roomIdentifier}/snapshot` | 完整历史 + 当前版本 + 在线成员 | 端标识 |
| GET | `/api/rooms/{roomIdentifier}/stream` | **SSE 帧流**，唯一实时下行通道 | 端标识 |
| GET | `/api/rooms/{roomIdentifier}/frames` | 按版本段补拉缺失帧（`fromVersion` / `toVersion`） | 端标识 |
| GET | `/api/rooms/{roomIdentifier}/generation` | 当前生成任务状态与持有实例，只读 | 端标识 |
| POST | `/api/rooms/{roomIdentifier}/questions` | 提问；带 `generationIdentifier` 幂等 | 端标识 |
| POST | `/api/rooms/{roomIdentifier}/interrupt` | 打断，返回统一边界 | 端标识 |
| POST | `/api/rooms/{roomIdentifier}/edits` | 编辑，带 `baseVersion`，服务端裁决 | 端标识 |
| POST | `/api/rooms/{roomIdentifier}/echo` | 回显服务端时间戳，用于角标 RTT | 端标识 |
| GET | `/api/rooms/{roomIdentifier}/status` | 角标五个读数 | 端标识 |
| POST | `/api/demo/stream-mode` | 运行时切换 `live` / `mock`，覆盖启动期 `MOCK_STREAM_ENABLED` | 演示开关 |
| POST | `/api/faults/{action}` | 四个故障动作：`stop-instance` / `endpoint-offline` / `raise-concurrency` / `inject-latency` | 演示开关 |
| GET | `/api/health` | 实例存活与实例标识 | 公开 |

逐接口的请求字段、响应结构与错误分支见《06_Unison_后端API接口设计》。

**帧语义类别**（Day 0 冻结语义，W1 末冻结字段，之后只允许新增字段，不允许改含义）：
`snapshot` / `delta` / `confirm` / `interrupt` / `edit-receipt` / `status` / `echo`。

每帧携带 `version`、`roomIdentifier`、`frameKind`、`issuedAt`（服务端时间戳，仅用于延迟展示与 RTT，**不参与排序**）。排序一律按 `version`。

跨模块只约定三件事：**版本归服务端**、**模型输出不参与一致性判定**、**端时钟不参与定序**。

---

## 六、参数校验与业务逻辑边界

| 关注点 | 归属 | 示例 |
|---|---|---|
| 请求体 / 查询参数的存在性、类型、范围、归一化 | `scope` | 房间标识非空并去空格；版本号为正整数；帧段范围合法 |
| 业务规则与领域不变量 | `core` | 房间是否可提问；`baseVersion` 是否过期；生成是否已在进行；任务是否可接管 |

1. 请求体**结构校验**由请求模型在进入函数前自动完成。
2. **业务性校验与归一化**仍写在 `scope`，产出 typed DTO。
3. `core` 入参是已校验的 typed DTO，禁止接收原始字典、禁止重复类型断言。
4. 归一化属于 `scope`；`core` 只消费归一化后的值。
5. 请求 / 响应 DTO 定义在 `types/`，禁止在 `core` 内声明响应结构。

---

## 七、数据访问层

使用 `better-sqlite3` 同步驱动，不引入 ORM。理由：`repos` 只写 SQL；原生模块锁版本后可离线预装；手写行映射可全链路类型明确，避免 ORM 查询退化为 `any`。

### 连接级约定（落在 `repos/database.ts`）

| 约定 | 作用 |
|---|---|
| WAL 预写日志 | 读不阻塞写，多实例读同一文件时降低卡顿 |
| 外键约束开启 | SQLite 默认不检查外键 |
| `busy_timeout`（建议 15 秒） | 抢不到写锁时等待而非立刻报错 |
| 显式行映射 | 查询结果逐字段转成数据行类型 |

### 纪律

- `repos` 只写 SQL 与行映射，**禁止任何业务判断**。
- **禁止把驱动行对象或原始元组外传给 `core`**。
- 建表与索引集中版本化进仓库；查询一律参数化绑定，禁止字符串拼接 SQL。
- Node 单线程下同步数据库调用会占用事件循环，因此**事务必须极短**：版本分配与确认落库在事务内完成，模型流式调用、SSE 推送、故障注入一律不持有数据库事务。

### 数据表与索引

| 表 | 用途 |
|---|---|
| `rooms` | 房间与当前版本 |
| `endpoints` | 端标识、显示名、在线状态、所连实例、最后心跳 |
| `records` | 正式记录，仅 `confirm` 后写入 |
| `version_log` | 跨实例可见的版本日志，供补拉与去重 |
| `stream_chunks` | 生成中的临时逐字帧缓冲，供跨实例广播，**不进正式记录** |
| `generation_tasks` | 在途任务、持有实例、状态、心跳 |
| `instance_heartbeats` | 实例存活，用于任务接管 |

| 索引 | 作用 |
|---|---|
| `version_log(room_identifier, version)` 唯一 | 版本单调、可补拉、可去重 |
| `records(room_identifier, version)` 唯一 | 一个版本只对应一条正式事实 |
| `generation_tasks(room_identifier)` 部分唯一（仅 `in_progress`） | 同房间同时刻仅一个生成任务 |
| `endpoints(identifier)` 唯一 | 重连身份不漂移 |

**临时层可以跨实例共享用于广播，但永远不进入 `records`、不参与裁决。** 服务端把逐字块按 30—50 毫秒合批写入 `stream_chunks`，各实例短轮询增量拉取后经 SSE 推给自己的连接，因此四屏同源，且不引入消息队列。

---

## 八、版本裁决、事务与在途接管

### 三条铁律

| 铁律 | 说明 |
|---|---|
| 单写者 | 版本号由服务端在一个事务内 `current_version + 1` 分配，端与实例都不持有权威状态 |
| 事务开始即申请写锁 | 关闭自动事务行为，杜绝并发读到旧版本 |
| 条件更新 + 唯一索引兜底 | 把期望版本写进 `UPDATE` 的 `WHERE`，判断受影响行数；唯一索引做最后防线 |

### 确认落库事务（五步，全在 `core` 一个事务内）

1. 校验房间仍可写入、生成任务仍属于当前持有者。
2. 分配新版本（`current_version + 1`，条件更新）。
3. 写 `version_log` 一行，帧类别为 `confirm`。
4. 写 `records` 一行正式记录，含 `generationIdentifier` 与统一边界。
5. 任一步失败整体回滚，返回 `409` 与最新快照。

### 并发验收脚本

`scripts/concurrency_test.py`（Pyright strict）对已启动服务发起 **10 个真并发 HTTP 请求**：

- 10 个同房间提问 → 断言**仅 1 个生成任务生效**、仅 1 次模型调用、其余为 `409` 幂等回执。
- 10 个同位置并发编辑（同一 `baseVersion`）→ 断言版本连续无跳号、最终只有一条正式记录、所有端收敛到同一结果。

用真线程而非协程；协程对文件锁测不出真实竞争。

### 在途接管

`generation_tasks` 记录持有实例与心跳；实例心跳消失后由其他实例接管或补齐收尾，最终仍有一次 `confirm`。生成中途停实例，四端看到的仍是一次完整收尾，不是半条事实。

---

## 九、大模型调用（全仓唯一出口）

| 规定 | 说明 |
|---|---|
| 调用点 | `repos/model_client.ts` 发起流式 HTTP，`core/generation.ts`负责调度与降级决策；其他文件禁止出现模型 API 地址 |
| 输入 | 只拼 `records` 中已 `confirm` 的正式记录，不取 `stream_chunks`、不带端上私货 |
| 配置 | key 只从 `types/config.ts` 的 typed 配置对象读取，绝不进前端构建产物 |
| 并发 | 同房间同时刻仅一个任务；重复发问由幂等挡掉，不重复调 API |
| 降级 | 超时 / 失败 / 限流给预置回复，返回 `200` + `fallback: true`，照常进入确认落库；不等于再调一次模型 |
| 模拟流 | `MOCK_STREAM_ENABLED=true` 时读 `scripts/mock_stream.py` 产出的预置流，零 API 消耗 |
| 绝对不用模型 | 版本裁决、并发编辑收敛、去重与乱序帧丢弃、打断边界、任务接管、在线计数、角标五个读数 |

---

## 十、身份与权限

本项目**不做账号体系**。身份是演示级标识，用于回答「谁问的、谁打断的、谁在改、谁离线了、跨端接力是谁接的」。

| 层 | 规则 |
|---|---|
| 端标识 | 加入房间时由服务端签发，端侧持久化；重连、换实例后必须保持不变 |
| 房间标识 | 只作分组，不作鉴权；房间不存在与无权进入统一 `404` 同一文案 |
| 显示名 | 进房时填写，纯可读性 |

生命周期以服务端为准：签发 → `endpoints` 表维护映射 → 心跳判在线（不用端时钟）→ **离线不立即注销**，留着标识给离线队列补发归属 → 超时或主动离开才移除。实例无状态，这份映射只能放共享数据库。

鉴权用依赖注入返回 typed 身份对象，**禁止往请求对象上挂无类型属性**。不设角色守卫，因为本项目没有角色。

---

## 十一、路由、异常与日志

| 事项 | 约定 |
|---|---|
| 路由分组 | 按模块分组，统一 `/api` 前缀，不带版本号 |
| 响应包装 | 一律经 `scope` 响应工具，禁止直接返回裸对象 |
| 状态码 | 一律 HTTP 200，业务状态由 `code` 承载 |
| SSE 端点 | 只下行帧，不接收业务写入；断线由端侧重连与补拉 |
| 日志 | 一律英语，结构化输出实例标识、房间标识、版本号；不记录 key、不记录完整模型内容 |

| 异常类型 | 处理 |
|---|---|
| 业务异常 | 转成对应 `code` 与英语 `message` |
| 框架参数校验异常 | 覆写为 `400` + 可读英语文案 |
| 唯一约束冲突 | 在业务层映射为 `409`，禁止暴露数据库错误 |
| 未知异常 | 记日志，返回通用英语文案，不回显内部细节 |

---

## 十二、测试约定

| 类型 | 范围 | 工具 |
|---|---|---|
| 单元 | `core` 业务规则、`scope` 校验工具 | Vitest |
| 集成 | 对应用发起真实请求，覆盖提问、打断、编辑、补拉、身份、异常 | Vitest + supertest |
| 并发 | 10 个真并发请求，断言单生成任务与版本连续 | `scripts/concurrency_test.py` |
| 类型 | `tsc --noEmit` + `pyright` | 两侧零错误 |

**必须覆盖**：4 端进房与快照、重复提问幂等、打断同边界、并发编辑收敛、离线补发、生成中途停实例、断 API 降级、切模拟流、房间防枚举。

---

## 十三、提交与评审清单

| # | 检查项 |
|---|---|
| 1 | `tsc --noEmit` 与 `pyright` **两侧均零错误** |
| 2 | 无 `any`、无忽略注释、无裸断言绕过 |
| 3 | 变量、参数、返回值均显式标注类型 |
| 4 | 无 `idx` / `ctx` / `cnt` 一类魔法缩写，全部英文全称 |
| 5 | 代码注释、日志、`message`、配置注释、提交信息示例均为英语，风格对齐 Python 标准库文案 |
| 6 | 分层未越界：`scope` 无 SQL、`core` 无 HTTP、`repos` 无业务判断 |
| 7 | 响应一律经 `ResponseEnvelope<TPayload>` 包装，HTTP 恒 200，按顶层 `code` 分支；无 `payload.code`、无 `any`、无空泛型参数 |
| 8 | 版本分配走事务，条件更新 + 唯一索引兜底 |
| 9 | 数据库返回值已做行映射，无裸行对象外传 |
| 10 | 模型调用只出现在 `model_client` / `generation`；key 未出现在任何提交中 |
| 11 | 本地 `.env`、SQLite 文件未入库；`.env.example` 键名与 `.env` 一致 |
| 12 | 错误码常量与前端常量表一致 |
| 13 | 新接口已在自动生成的接口文档中体现 |
