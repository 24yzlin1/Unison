# Unison · 前端开发规范

> 技术栈：Svelte 5 + Vite + shadcn-svelte + Tailwind v4（不使用 SvelteKit）
> 类型检查：`svelte-check` + `tsc --strict`；仓库 Python 工具链另由 Pyright `strict` 管辖
> 命名：变量必须显式标注类型；禁止 `idx` / `ctx` / `cnt` 一类魔法缩写，一律英文全称
> 文案：页面展示文案一律中文；代码注释、日志与后端 `message` 一律英语，风格对齐 Python 标准库自带文案
> 配套：《01_Unison_项目策划书》《02_Unison_后端开发规范》《04_Unison_开发路线图》《05_Unison_前端页面设计》《06_Unison_后端API接口设计》

---

## 一、目录结构与别名

```
src/
├── assets/              # 图片、字体、静态资源
├── common/              # 自定义共享组件与逻辑
│   ├── api/             # REST 客户端、REST 接口封装、SSE 帧流客户端
│   ├── components/      # 自定义通用组件（角标、横幅、错误展示、故障按钮）
│   ├── config/          # 实例候选、入口实例解析、环境变量
│   ├── connection/      # 连接管理、版本收件箱、壳层连接宿主
│   └── stores/          # 共享状态（*.svelte.ts）
├── lib/                 # 可复用库（$lib 别名）
│   └── components/
│       └── ui/          # shadcn-svelte 生成 —— 严禁手动修改
├── pages/               # 路由页面，按入口与房间分目录
├── app.svelte           # 应用壳：菜单、角标、路由表
├── main.ts              # 挂载入口
└── app.css              # 全局样式入口
```

**别名**

- `@/* -> src/*`
- `$lib/* -> src/lib/*`

**导入**：所有文件导入必须使用别名，禁止相对路径跨目录引用。`$lib/components/ui` 由组件库生成，严禁手动修改；自定义通用组件一律放 `common/components/`。

### 页面目录（与代码一致）

路由使用 `svelte-spa-router`，路由表集中在 `app.svelte`；页面按入口与房间分目录。

| 目录 | 页面文件 | 负责模块 |
|---|---|---|
| `pages/Home.svelte` | LandingPage | M19 |
| `pages/entry/` | Create、Join、Restore | M11 |
| `pages/rooms/` | Board、History、Ask、Members、Status、Outbox、Faults | M12 M15 M16 M17 M18 |
| `pages/rooms/components/` | 房内专用组件（如 `RoomSectionDescription`） | — |
| `pages/demo/` | DemoScriptPage | M19 |
| `pages/fallback/` | PlaybackPage | M10 M20 |
| `pages/settings/` | SettingsPage | M0 |
| `pages/error/` | ErrorPage | 三态与错误承接 |

跨页面复用的自定义组件一律放 `common/components/`，谁写谁维护，不交叉提交。

---

## 二、样式规范

### 全局入口

必须包含以下导入与配置：

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn-svelte/tailwind.css";

@custom-variant dark (&:is(.dark *));
@plugin '@tailwindcss/typography';
```

### 设计令牌

- 所有颜色、圆角定义在 `:root` / `.dark`，通过 `@theme inline` 映射为 Tailwind 工具类。
- **组件内禁止硬编码任何颜色值**，必须使用对应工具类。
- 修改配色时只改 `app.css` 中的 CSS 变量，组件代码不动。
- 自定义复合类写在 `@layer components` 或 `@layer utilities`。

### 连接状态配色（必须走设计令牌）

| 状态 | 语义 | 说明 |
|---|---|---|
| 已连接 | 中性色 | 正常同步 |
| 已离线 | 危险 / 禁用色 | 操作进入离线队列 |
| 同步滞后 | 警告色 | 本端版本落后 |
| 降级 / 模拟流 | 主色高亮 | 仅状态提示，不改写业务数据 |

故障变色**只由本端连接状态驱动**，不广播「谁红了」，不把其他端的状态染色。

---

## 三、组件规范

### 类名书写

所有元素的 `class` 必须使用**数组形式**，每个类名单独字符串，由框架自动拼接。禁止字符串拼接或滥用 `class:` 指令。

```svelte
<div
  class={[
    "sticky", "top-0", "bg-background/50", "backdrop-blur-xl",
    "flex", "items-center", "justify-between", "border-b", "border-border"
  ]}
/>
```

条件类用展开运算追加条件数组；变体用**查找表**管理，基础类与变体类分开维护。内容分发使用 `{@render children?.()}`，配合 `{#snippet}` 复用。

### 组件修改红线

| 目录 | 规则 |
|---|---|
| `$lib/components/ui` | 组件库生成，严禁手动修改 |
| `common/components/` | 自定义通用组件一律放此处，封装组件库组件时在此做类型收口 |

---

## 四、命名与类型标注（硬性）

### 文件命名

| 对象 | 规则 | 示例 |
|---|---|---|
| 组件文件 | 连字符小写 | `frame-stream-pane.svelte`、`status-badge.svelte` |
| 模块与工具文件 | 连字符小写 | `room-api.ts`、`error-codes.ts` |
| 组件导入名 | 首字母大写驼峰 | `import FrameStreamPane from "@/common/components/frame-stream-pane.svelte"` |
| 页面目录 | 小写单词 | `pages/entry/`、`pages/rooms/` |
| `$lib/components/ui` | 保持生成名，不改 | `button`、`dialog` |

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

**白名单**（标准协议术语）：`HTTP`、`URL`、`API`、`JSON`、`UUID`、`SSE`、`SQL`、`DTO`；文件名 `.env`、`app.css` 不受此限。字段名同样用全称：`roomIdentifier`、`endpointIdentifier`、`generationIdentifier`、`baseVersion`、`roundTripTimeMilliseconds`。

### 变量必须显式标注类型

即使类型可推断，声明处也写完整标注；函数参数、返回值、组件属性、store 导出值一律标注。

```ts
const currentVersion: number = 0;
const pendingFrames: Frame[] = [];
const roomIdentifier: string = "demo-room";

function applyFrame(frame: Frame, cursor: number): number {
  // Return the next cursor. Do not order frames by a local clock.
  return frame.version > cursor ? frame.version : cursor;
}
```

### 严格开关

| 项 | 要求 |
|---|---|
| 编译器 | `tsc --strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` |
| `any` | 一律禁止，含显式与隐式 |
| 忽略注释 | `@ts-ignore` / `@ts-expect-error` / 裸忽略一律禁止 |
| 非空断言 | 仅限已由连接宿主与类型守卫确认的字段，且需在类型声明处收口，不得散落各处 |
| 组件属性 | 用类型化属性声明 |
| 接口响应 | 客户端内做解析与守卫后对外返回 typed 结果，禁止直接断言成目标类型 |
| 组件库组件 | 生成代码不修改；自定义封装在 `common/components/` 内做类型收口 |
| 帧对象 | 使用 `common/api/room-contract.ts` 导出的帧语义类型，禁止绕过类型系统传参 |

**检查门槛**：`svelte-check` 与 `tsc --noEmit` 零错误；与后端 `tsc`、工具链 `pyright` 一同作为合并门槛。

---

## 五、文案基线

**页面展示文案一律中文**：标题、按钮、表单标签、空状态、状态提示、错误兜底句。风格：简洁陈述句、句末句号、不用感叹号 / emoji / 营销词 / 缩写形式。

**代码注释与日志一律英语**，风格对齐 Python 标准库自带文案。

**后端返回的 `message` 原样展示**，不重写、不翻译、不拼接；错误提示优先显示服务端 message，前端中文句子只作本地兜底。

```
// Render the pending draft. Do not append it to the confirmed history.
```

```
"正在加载房间快照。"
"暂无记录。"
"房间加载失败。"
"检测到版本缺口，已请求缺失帧。"
"连接已断开，操作已在本地排队"
```

页面中文与接口英文的逐条对照见 `docs/n1-baseline/英语文案基线.md`。

---

## 六、状态管理

使用 Svelte 5 **runes**，不引入第三方状态库。

| 场景 | 用法 |
|---|---|
| 组件内局部状态 | `$state` |
| 派生值 | `$derived`，不手动同步 |
| 跨页面共享状态 | `common/stores/*.svelte.ts`，用 runes 导出 |

本项目是状态同步系统，共享状态是核心，限定为以下五类，其余一律就近管理：

| Store | 内容 | 约束 |
|---|---|---|
| `identity` | 端标识、显示名、房间标识、所连实例 | 端标识持久化，重连与换实例后不变 |
| `draft` | 生成中的逐字帧、本地乐观编辑 | **临时层**：只上屏，不进历史、不参与裁决 |
| `history` | 仅 `confirm` 后带 `version` 的正式记录 | 唯一事实来源 |
| `outbox` | 离线操作队列，带发起时 `baseVersion` | 恢复后先补快照再按序补发 |
| `metadata` | 角标五个读数 | 全部来自服务端，不混本地估算 |

**`draft` 与 `history` 严禁混用**。收到 `interrupt` 立刻清 `draft`，按服务端下发的统一边界截断；两端并发编辑由服务端裁决，前端**不做合并算法、不做投票**；跨端接力只从 `history` 取上下文，不带本地私货。

---

## 七、帧渲染组件约定

本项目的「视觉主体」是逐字帧与状态角标，所有渲染约定围绕这两处展开。

| 事项 | 约定 |
|---|---|
| 数据来源 | 只依赖两处：进房快照接口、SSE 帧流；缺失段走补拉接口 |
| 版本计算 | 帧序一律按服务端 `version`，前端不做定序、不用 `Date.now()` 排帧 |
| 收件箱 | 按版本排序、去重、丢弃旧帧；发现跳号即向服务端补拉缺失段 |
| 合批渲染 | 逐字帧按 30—50 毫秒合批上屏，禁止一个字触发一次响应式更新 |
| 渲染节点 | `FrameStreamPane` 单独节点只改末尾文本，禁止用 `{#each}` 全量重渲染历史 |
| 四屏同源 | 起始差靠同一批服务端帧 + 合批渲染，不靠各端本地 timer |
| 开发期 | 已合并的读接口（快照、帧补拉、成员、健康）直接连真实服务；未合并的写接口与逐字帧用开发期注入帧，接口就绪后只替换数据来源 |
| 单房间 | 一套帧语义，一套合批参数，四端复用 |
| 交互 | 提问后锁本地输入；打断后立即清 `draft` 并接新问题 |

**接口契约在 W1 末冻结**，之后只允许新增字段，不允许改字段含义。

---

## 八、状态角标与故障面板

### 五个读数（1 秒刷新）

| 读数 | 来源 |
|---|---|
| 实例标识 | 服务端下发，换实例后更新 |
| 在线端数 | 服务端 `status` 接口 |
| 往返延迟 | 服务端 `echo` 时间戳计算，变量名 `roundTripTimeMilliseconds` |
| 当前版本 | 服务端最新版本 |
| 同步落后 | 服务端最新版本 − 本端已确认版本 |

**不得混进本地估算**：不用端时钟排帧、不用本地时钟算滞后。版本号以明文展示，便于现场口头核验（不投屏也能读）。

### 四个故障动作

`stop-instance` / `endpoint-offline` / `raise-concurrency` / `inject-latency`。四个按钮只发控制指令，不碰业务组件、不重启系统；变色只由本端连接状态驱动。故障面板与业务页面解耦，可单独隐藏。

---

## 九、路由与身份

| 事项 | 约定 |
|---|---|
| 路由方案 | `svelte-spa-router`，hash 模式，全仓统一；路由表集中在 `app.svelte` |
| 路由参数 | 路由组件通过 `params` 属性取 `roomIdentifier`，页面不解析 `window.location` |
| 导航 | 统一用 `push` / `pop` / `replace`，禁止直接改 `location.hash` |
| 路由守卫 | 连接宿主在 `unauthorized` 时用 `replace` 跳 `#/rooms/join`，不保留回退记录 |
| 二次校验 | 前端守卫只是体验，服务端独立校验端标识与房间归属 |
| 角色 | 本项目只有演示级身份，不设角色分入口、不隐藏菜单 |

端标识由服务端签发、端侧持久化；重连、换实例后必须保持不变，否则会被误判成新端加入，历史与离线队列全对不上。

---

## 十、接口调用规范

### 统一响应处理

后端所有 REST 接口 **HTTP 状态码恒为 200**，业务状态在响应体顶层 `code`。

| 规则 | 说明 |
|---|---|
| 成功判定 | 只判断 `code === 200` |
| 失败处理 | 其余一律原样展示英语 `message` |
| 禁止 | 禁止依赖 HTTP 状态码做分支 |
| 身份失效 | `code === 401` 时清除本地端标识并跳进房页 |
| 房间不存在 | `code === 404` 与无权进入同一句文案，不做二次探测提示 |
| 编辑冲突 | `code === 409` 时按返回的最新快照回滚重放 |
| 提问幂等 | `code === 409` 且为重复提问时静默忽略，不弹错误 |
| 打断重复 | `code === 409` 时静默忽略 |

请求客户端在 `common/api/` 内做一次响应解析与守卫，对外返回 typed 结果；**禁止把接口返回直接断言成目标类型**。SSE 客户端单独封装，断线自动换实例重连，连上先拉快照再按版本补齐。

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

| 规则 | 说明 |
|---|---|
| 信封类型 | 所有 REST 接口按 `ResponseEnvelope<TPayload>` 解析，`TPayload` 为 06 号文档登记的具体类型 |
| 顶层判定 | 只判断顶层 `code === 200`；**禁止 `payload.code`**，禁止依赖 HTTP 状态码 |
| 成功解包 | 把 `payload` 交给对应类型守卫；分页接口从 `payload.items` 取数据，不把整个信封当列表 |
| 失败处理 | `payload` 默认 `null`，只读 `message`；仅 409 四类分支读取最小上下文（重复提问、重复打断、编辑冲突快照、降级标记） |
| 禁止 | 禁止 `any`、禁止空泛型参数、禁止裸断言、禁止把原始响应直接当业务对象 |

`GET /api/rooms/:roomIdentifier/stream` 是 SSE 帧流，不走信封，由独立客户端按帧语义解析。

### 错误码常量

前端维护错误码常量表，与后端逐字一致，同一次提交内同步。

| code | 含义 |
|---|---|
| 200 | 成功 |
| 400 | 参数或业务规则不允许 |
| 401 | 身份问题 |
| 404 | 资源不存在 |
| 409 | 版本冲突 |

### 页面状态

每个列表页与详情页必须实现三种状态：加载中、空数据、错误。不允许出现空白无提示的页面。页面文案用中文，服务端错误 `message` 原样英文：

```
"正在加载记录。"
"暂无记录。"
"记录加载失败。"
```

---

## 十一、离线队列与重连

| 阶段 | 行为 |
|---|---|
| 离线 | 角标变红；提问 / 编辑 / 打断入 `outbox`，带发起时 `baseVersion` |
| 恢复 | 先拉快照，再按版本补拉缺失帧，最后按序补发 `outbox` |
| 收敛 | 版本追平后清空队列，不重不漏 |
| 飞行模式 | 5—10 秒可完整演练，不丢操作、不产生重复生成 |

---

## 十二、提交与评审清单

| # | 检查项 |
|---|---|
| 1 | `svelte-check` 与 `tsc --noEmit` 零错误；与后端 `tsc`、工具链 `pyright` 同为合并门槛 |
| 2 | 无 `any`、无忽略注释 |
| 3 | 变量、参数、返回值、组件属性均显式标注类型 |
| 4 | 无 `idx` / `ctx` / `cnt` 一类魔法缩写，全部英文全称 |
| 5 | 页面展示文案为中文；代码注释、日志与后端 `message` 为英语 |
| 6 | 导入全部使用别名，无相对路径跨目录 |
| 7 | `class` 一律数组形式，无字符串拼接 |
| 8 | 变体用查找表管理 |
| 9 | 组件内无硬编码颜色值，一律用工具类与令牌 |
| 10 | 未修改 `$lib/components/ui` 下任何文件 |
| 11 | 页面具备加载中、空数据、错误三种状态 |
| 12 | 接口按 `ResponseEnvelope<TPayload>` 解包，按顶层 `code` 分支，未依赖 HTTP 状态码，未出现 `payload.code` |
| 13 | `draft` 与 `history` 严格分离，逐字内容未写入正式记录 |
| 14 | 前端未实现合并算法、未做投票、未用本地时钟排帧序 |
| 15 | 角标五个读数全部来自服务端，故障变色只由本端连接状态驱动 |
