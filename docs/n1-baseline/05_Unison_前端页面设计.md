# Unison · 前端页面设计

> 配套：《01_Unison_项目策划书》《03_Unison_前端开发规范》《04_Unison_开发路线图》《06_Unison_后端API接口设计》
> 技术栈：Svelte 5 + Vite + runes + svelte-spa-router（hash 模式）
> 页面清单包含房间创建、房间加入、主协同、流式记录、提问打断、成员、状态、离线队列、故障、演示、兜底等；不局限于进出房间两页
> 命名：字段与变量一律英文全称，显式标注类型
> 文案：页面展示文案一律中文；代码注释、日志与后端 message 一律英语

---

## 一、页面总览

| 路由 | 页面 | 职责 |
|---|---|---|
| `#/` | `LandingPage` | 演示入口，选择创建或加入 |
| `#/rooms/new` | `RoomCreatePage` | 创建房间，展示房间标识与二维码 |
| `#/rooms/join` | `RoomJoinPage` | 输入房间号或扫码加入 |
| `#/session/restore` | `SessionRestorePage` | 重连、换实例、恢复会话 |
| `#/rooms/:roomIdentifier` | `RoomBoardPage` | 主协同页，四端常驻 |
| `#/rooms/:roomIdentifier/history` | `HistoryPage` | 正式记录与并发共改 |
| `#/rooms/:roomIdentifier/ask` | `AskPage` | 移动端全屏提问与打断 |
| `#/rooms/:roomIdentifier/members` | `MembersPage` | 在线成员与发起者标注 |
| `#/rooms/:roomIdentifier/status` | `StatusPage` | 角标五读数展开详情 |
| `#/rooms/:roomIdentifier/outbox` | `OutboxPage` | 离线队列与补发状态 |
| `#/rooms/:roomIdentifier/faults` | `FaultsPage` | 四个故障注入动作 |
| `#/demo` | `DemoScriptPage` | 3 分钟脚本与一键编排 |
| `#/fallback` | `PlaybackPage` | 模拟流状态与录屏兜底 |
| `#/settings` | `SettingsPage` | 实例地址、流模式、本地数据 |
| `#/error` | `ErrorPage` | 通用错误与空状态 |

`RoomBoardPage` 是唯一常驻页；其余页面均可从角标或侧栏进入，进入后不中断 SSE 连接、不重建 store。

页面文件：落地页 `pages/home.svelte`；入口页 `pages/entry/`；房内页 `pages/rooms/`；演示、兜底、设置、错误分别为 `pages/demo/`、`pages/fallback/`、`pages/settings/`、`pages/error/`。路由表集中在 `app.svelte`。

---

## 二、逐页设计

### 2.1 LandingPage · 演示入口

- **职责**：一键启动后落地页，显示当前实例地址与连接可用性；给出「创建房间」「加入房间」两个入口。
- **关键交互**：静态展示介绍与「立即进房」「演示编排」两个入口；不阻塞、不请求接口。实例地址与连通性在设置页与角标呈现，不可用时可直接进入 `PlaybackPage`。
- **依赖接口**：无（当前实现不调用 `GET /api/health`）
- **现状与三态**：落地页为静态介绍页，不区分三态；实例连通性由进房页与角标承担。
- **验收**：场地网络断开时仍能打开本页并进入录屏兜底。

### 2.2 RoomCreatePage · 房间创建

- **职责**：由第一台设备创建房间，并让创建者本人成为房间内第一个端。
- **关键交互**：
  - 填写 `displayName`（如 `A phone`），提交 `POST /api/rooms`。
  - **房间标识由服务端签发**，前端不生成、不猜测、不拼接。
  - 创建成功后进入 `RoomBoardPage`，房间标识由页面顶部明文展示。**二维码待 M17 的 `RoomCodeCanvas` 实现**；二维码内容为房间标识原文纯字符串，不是 URL。
  - 展示创建者 `endpointIdentifier` 与初始 `currentVersion`，随后直接进 `RoomBoardPage`，不要求创建者再扫一次码。
  - 明文房间号可一键复制，供其他三端手动输入。
- **依赖接口**：`POST /api/rooms`
- **三态**：`"正在创建房间…"` / 直接进 `RoomBoardPage` / `"房间创建失败。"`（服务端 message 原样优先）
- **验收**：创建后在线端数为 1；其他三端用明文或二维码均可加入；刷新页面不重复创建房间。

### 2.3 RoomJoinPage · 房间加入

- **职责**：任意终端通过房间号或扫码进入同一房间，拿到持久端标识与完整快照。
- **关键交互**：
  - **手动输入房间标识**为当前唯一通道；**扫码解析待 M17 实现**，摄像头不可用时仍能进房。
  - 填写 `displayName`，提交 `POST /api/rooms/join`。
  - 成功后持久化 `endpointIdentifier` 与 `roomIdentifier`；重连、刷新、换实例后**保持不变**。
  - 进房先拉快照再订阅 SSE，新端 1 秒内拿到完整历史与当前版本，不刷新、不丢上下文。
  - 房间不存在与无权进入使用同一句 `"The room does not exist."`，不提示「无权」、不做二次探测。
  - 房间号输入框去空格；非法格式在前端只做格式提示，最终由服务端裁决。
- **依赖接口**：`POST /api/rooms/join`、`GET /api/rooms/{roomIdentifier}/snapshot`
- **三态**：`"正在加入房间…"` / `"暂无记录。"`（新房） / 服务端 message 原样（如 `"The room does not exist."`）
- **验收**：4 端先后加入，四块屏角标都显示 4 端在线；任一新端不刷新即见完整历史。

### 2.4 SessionRestorePage · 会话恢复

- **职责**：统一呈现「断线重连 / 换实例 / 追版本中」三种过渡态，避免四端各自弹窗。
- **关键交互**：读本地端标识 → `GET snapshot` → `GET frames` 补缺失段 → 按序补发 `outbox` → 进 `RoomBoardPage`；期间显示当前实例标识与版本差。当前页面为占位，恢复流程由 `common/connection/` 的连接宿主执行。
- **依赖接口**：`GET snapshot`、`GET frames`、`POST heartbeat`
- **三态**：`"正在重新连接服务。"` / `"检测到版本缺口，已请求缺失帧。"` / `"会话恢复失败。"`
- **验收**：停掉某实例后只有受影响那台进入本页并换实例号，其余三端无感；恢复后版本追平、上下文不断。

### 2.5 RoomBoardPage · 主协同页（核心）

- **职责**：四端常驻的「展示面」，不投屏也能读系统状态。
- **分区（现状）**：草稿区（逐字临时层，待 W2 抽成 `FrameStreamPane`）、正式记录摘要、提问与成员入口；`StatusBadge` 由应用壳 header 常驻；`OfflineBanner` / `FallbackBanner` / `VersionGapNotice` 在 M14 / M10 接入后挂载；`MemberChips` 归 MembersPage。
- **关键交互**：
  - 逐字帧只写 `draft`，**绝不写 `history`**；按 30—50 毫秒合批上屏，单独节点只改末尾文本。
  - 收到 `interrupt` 立刻清 `draft` 并按服务端边界截断，不等本地流结束。
  - 提问后锁本地输入；重复提问的 `409` 静默忽略。
  - 角标常驻右下，五读数每秒刷新；故障变色只由本端连接状态驱动。
  - 离线时 `OfflineBanner` 常驻，操作继续进 `outbox`，页面不禁用输入。
  - 降级回复与模拟流用 `FallbackBanner` 标注，不改写业务数据。
- **依赖接口**：`GET stream`（SSE）、`GET snapshot`、`GET status`、`GET members`
- **三态**：`"正在加载房间快照。"` / `"暂无记录。"` / `"房间加载失败。"`
- **验收**：一次提问四屏同步逐字，首字延迟可读；四屏起始差肉眼不可辨。

### 2.6 HistoryPage · 正式记录与共改

- **职责**：只展示 `confirm` 后带 `version` 的正式记录，并提供并发共改区。
- **关键交互**：
  - 记录按服务端 `version` 排序，显示 `authorEndpointIdentifier` 与 `displayName`。
  - 编辑上报 `baseVersion`；收到 `409` 按返回的最新快照回滚重放，前端**不实现合并算法、不做投票**。
  - 冲突时不静默覆盖，展示 `"The base version is stale. The latest snapshot was returned."`
  - 跨端接力时上下文只从这里取，不带本地乐观内容。
  - 每条记录展示版本号明文，便于现场口头核验。
- **依赖接口**：`GET snapshot`、`POST edits`
- **三态**：`"正在加载记录。"` / `"暂无记录。"` / `"记录加载失败。"`
- **验收**：两端在同一位置同时输入，最终四屏收敛到同一结果，版本连续无跳号。

### 2.7 AskPage · 提问与打断

- **职责**：手机竖屏下的全屏输入页，兼顾提问与打断两种动作。
- **关键交互**：
  - 提问携带客户端生成的 `generationIdentifier` 做幂等；发送后锁按钮直到收到 `confirm` 或 `interrupt`。
  - 打断按钮独立于输入框，随时可点；点击后立即返回 `RoomBoardPage` 并清 `draft`。
  - 重复打断的 `409` 静默忽略；生成已在进行时的 `409` 提示 `"A generation is already in progress."`
  - 离线时提问进 `outbox`，页面显示待补发标记。
- **依赖接口**：`POST questions`、`POST interrupt`
- **三态**：`"正在发送提问。"` / 服务端 message 原样（如 `"A generation is already in progress."`） / `"提问发送失败，已在本地排队。"`
- **验收**：两端几乎同时点发送，只有一个任务生效、只调一次模型 API。

### 2.8 MembersPage · 在线成员

- **职责**：回答「谁在线、连着哪个实例、谁发起的、谁离线了」。
- **关键交互**：显示 `displayName`、`endpointIdentifier`、`instanceIdentifier`、在线状态；离线端**保留条目并标灰**，不立即移除，保证补发归属不丢；不展示任何角色或权限信息。
- **依赖接口**：`GET members`、`GET status`
- **三态**：`"正在加载成员。"` / `"暂无其他在线端。"` / `"成员加载失败。"`
- **验收**：一台设备飞行模式，列表只把该端标灰，其余端状态不变。

### 2.9 StatusPage · 状态详情

- **职责**：角标展开页，把五个读数讲清楚。
- **读数**：`instanceIdentifier`、`onlineEndpointCount`、`roundTripTimeMilliseconds`、`currentVersion`、`synchronizationLag`。
- **关键交互**：每秒刷新；附显示 `endpointIdentifier`、当前 `generationIdentifier` 与任务状态、跳号补拉次数、最近一次帧类别；`roundTripTimeMilliseconds` 由 `POST echo` 的服务端时间戳计算，`synchronizationLag` 为服务端最新版本与本端已确认版本之差，**不混本地时钟估算**。
- **依赖接口**：`GET status`、`POST echo`、`GET generation`
- **三态**：`"正在加载状态。"` / `"状态暂不可用。"` / `"状态加载失败。"`
- **验收**：不投屏，低头看任意一台设备即可读出五个数值；故障发生时只有受影响那端变色。

### 2.10 OutboxPage · 离线队列

- **职责**：把「端不是瘦客户端」做成可见证据。
- **关键交互**：逐条列出待补发操作、类型、`baseVersion`、入队顺序、当前状态；支持手动重试与清空（清空仅演示用，需二次确认）；恢复后自动按序补发并清空。
- **依赖接口**：`POST questions`、`POST interrupt`、`POST edits`、`GET snapshot`、`GET frames`
- **三态**：`"暂无待补发操作"` / `"操作已在本地排队。"` / `"待补发操作发送失败。"`
- **验收**：飞行模式 5—10 秒回来，不缺内容、不重复内容、版本追平。

### 2.11 FaultsPage · 故障注入

- **职责**：四个动作的现场入口，不侵入业务组件。
- **四个动作**：`stop-instance` / `endpoint-offline` / `raise-concurrency` / `inject-latency`。
- **关键交互**：只发控制指令；显示当前注入状态与受影响实例标识；动作可单独触发也可由 `DemoScriptPage` 编排；系统不重启。
- **依赖接口**：`POST /api/faults/{action}`、`GET /api/health`
- **三态**：`"当前无故障注入"` / 服务端 message 原样（如 `"The instance was stopped."`） / `"故障注入失败。"`
- **验收**：四个动作都能在演示过程中当场触发；并发拉高后加一个实例，`synchronizationLag` 先升后降。

### 2.12 DemoScriptPage · 演示编排

- **职责**：3 分钟八拍脚本的控制台，对应 M19。
- **八拍**：进房看角标 → 提问四屏逐字 → 中途插话 → 两端并发共改 → 跨端接力 → 飞行模式 5—10 秒 → 停一个实例 → 断 API 切模拟流再跑一遍。
- **关键交互**：一键按序触发、当前拍高亮、单拍可重演；每拍标注应观察的角标读数变化；不投屏。当前实现为脚本清单 +「开始演示」入口，高亮第一拍，按序触发的控制台待 M19 接线。
- **依赖接口**：`POST /api/demo/stream-mode`、`POST /api/faults/{action}`、`GET status`
- **三态**：`"演示已就绪。"` / `"演示进行中。"` / `"演示被打断。"`
- **验收**：断场地 WiFi、断公网 API 两种情况下各按脚本完整讲完一遍。

### 2.13 PlaybackPage · 录屏兜底

- **职责**：网络或 API 抽风时的最后一道兜底，对应 M20。
- **关键交互**：显示当前流模式 `live` / `mock` 与「切换模拟流」按钮；断 API 提示与录像入口待 M10 / M20 接入。播放录屏时明确标注「录屏回放」，不与实时帧混淆。
- **依赖接口**：`POST /api/demo/stream-mode`、`GET /api/health`
- **三态**：`"当前流模式：实时"` / `"已切换为模拟流，所有演示动作照常可跑"` / `"录像无法播放。"`
- **验收**：删掉真实 key、切模拟流，所有演示动作照常可跑。

### 2.14 SettingsPage · 演示设置

- **职责**：现场改配置，不改代码、不重启整套服务。
- **关键交互**：当前显示本地 `endpointIdentifier`（无则显示「无」）与「清空本地标识」二次确认；实例地址、流模式、故障开关的展示与切换待 M0 / M10 接线，配置项注明来自 `.env` 还是运行时覆盖。
- **依赖接口**：`GET /api/health`、`POST /api/demo/stream-mode`
- **三态**：`"演示设置"` / `"端标识：无"` / `"设置加载失败。"`
- **验收**：干净克隆后能在本页确认实例地址与流模式；清空标识后重新进房不产生历史错乱。

### 2.15 ErrorPage · 通用错误与空态

- **职责**：统一承接路由未命中、快照失败、端标识失效。
- **关键交互**：`code === 401` 清本地端标识并跳 `RoomJoinPage`；`code === 404` 原样展示 `"The room does not exist."`；其余一律原样展示后端英语 `message`，不重写、不翻译、不拼接；提供返回 `LandingPage` 的单一出口。
- **依赖接口**：无新增
- **三态**：`"页面不存在。"` / `"记录加载失败。"` / `"端标识缺失或已失效。"`（后两条对应后端 message，原样英文展示）

---

## 三、全局组件

| 组件 | 职责 | 约束 |
|---|---|---|
| `StatusBadge` | 五读数常驻角标 | 每秒刷新；只本端变色 |
| `OfflineBanner` | 离线态常驻提示 | 不禁用输入 |
| `FallbackBanner` | 降级 / 模拟流标注 | 不改写业务数据 |
| `SnapshotLoader` | 快照加载与三态 | 统一中文文案 |
| `FrameStreamPane` | 逐字临时层渲染 | 只改末尾文本，不全量重渲染 |
| `RecordList` | 正式记录列表 | 只含 `confirm` 记录 |
| `Composer` | 提问、打断、输入锁 | 幂等 `generationIdentifier` |
| `MemberChip` | 成员与发起者标注 | 离线保留标灰 |
| `FaultButton` | 单个故障动作 | 只发控制指令 |
| `VersionGapNotice` | 跳号补拉提示 | 按服务端版本，不用本地时钟 |
| `RoomCodeCanvas` | 房间标识二维码 | 内容为标识原文，非 URL |

自定义组件一律放 `common/components/`；`$lib/components/ui` 不修改。

---

## 四、文案基线（页面侧）

**页面展示文案一律中文**：标题、按钮、表单标签、空状态、状态提示、错误兜底句。简洁陈述句、句末句号、不用感叹号 / emoji / 缩写形式。

**后端返回的 `message` 原样展示**，前端不翻译、不改写；错误提示优先显示服务端 message，中文句子只作本地兜底。

```
"正在创建房间…"
"房间创建失败。"
"正在加入房间…"
"正在重新连接服务。"
"已连接实例 2。"
"连接已断开，操作已在本地排队"
"检测到版本缺口，已请求缺失帧。"
"正在加载记录。"
"暂无记录。"
"记录加载失败。"
"回答流式输出期间输入已锁定，打断后可继续提问。"
"当前无故障注入"
"当前流模式：实时"
"端标识：无"
```

页面中文与接口英文的逐条对照见 `docs/n1-baseline/英语文案基线.md`。

### 统一响应在页面侧的消费

所有 REST 接口返回 `ResponseEnvelope<TPayload>`，页面不直接读原始响应：

| 页面动作 | 消费规则 |
|---|---|
| 成功判定 | 只判断顶层 `code === 200`；禁止 `payload.code`，禁止依赖 HTTP 状态码 |
| 读取业务数据 | 从 `payload` 取具体类型；列表页从 `payload.items` 取数据并显示 `total` |
| 失败提示 | `payload` 默认 `null`，原样展示 `message`，不自行拼接文案 |
| 编辑冲突 | `HistoryPage` 读 409 的 `payload.snapshot` 回滚重放 |
| 重复提问 / 打断 | `AskPage` 读 `payload.duplicate` / `payload.interrupted` 静默忽略 |
| 降级标记 | `RoomBoardPage` 读 `payload.fallback` 显示 `FallbackBanner` |
| 身份失效 | `code === 401` 清本地端标识并跳 `RoomJoinPage` |

`SSE` 帧流不走信封，由 `FrameStreamPane` 独立按帧语义解析。完整信封定义与逐接口 `TPayload` 见《06_Unison_后端API接口设计》第一、十一节。

---

## 五、页面 × 模块 × 接口

| 页面 | 模块 | 主要接口 |
|---|---|---|
| `RoomCreatePage` | M11 M17 | `POST /api/rooms` |
| `RoomJoinPage` | M11 M12 | `POST join`、`GET snapshot` |
| `SessionRestorePage` | M11 M13 M14 | `GET snapshot`、`GET frames`、`POST heartbeat` |
| `RoomBoardPage` | M12 M15 M17 | `GET stream`、`GET status` |
| `HistoryPage` | M12 M16 | `GET snapshot`、`POST edits` |
| `AskPage` | M16 M14 | `POST questions`、`POST interrupt` |
| `MembersPage` | M17 | `GET members` |
| `StatusPage` | M17 | `GET status`、`POST echo`、`GET generation` |
| `OutboxPage` | M14 | 三个写入接口 + 补拉 |
| `FaultsPage` | M18 | `POST faults`、`GET health` |
| `DemoScriptPage` | M19 | `POST demo/stream-mode`、`POST faults` |
| `PlaybackPage` | M10 M20 | `POST demo/stream-mode` |
| `SettingsPage` | M0 | `GET health`、`POST demo/stream-mode` |

---

## 六、路由守卫与身份

| 事项 | 约定 |
|---|---|
| 守卫 | 连接返回 `unauthorized` 时清除本地端标识，并由连接宿主 `replace` 到 `#/rooms/join` |
| 持久化 | `endpointIdentifier`、`roomIdentifier`、`displayName` 本地保存；重连与换实例后不变 |
| 二次校验 | 前端守卫只是体验，服务端独立校验端标识与房间归属 |
| 角色 | 无角色分入口、不隐藏菜单；身份只是演示级标识 |
| SSE 生命周期 | 页面切换不重建连接，只有换实例或会话恢复时才重连 |

---

## 七、验收清单

- [ ] 15 个页面均可从路由直接打开，且具备加载中 / 空数据 / 错误三态
- [ ] 房间创建后明文房间号与二维码内容一致，其他三端两种通道都能加入
- [ ] 新端 1 秒内拿到完整历史，不刷新、不丢上下文
- [ ] `draft` 与 `history` 严格分离，逐字内容未写入正式记录
- [ ] 前端未实现合并算法、未做投票、未用本地时钟排帧序
- [ ] 角标五读数每秒刷新且全部来自服务端，故障变色只落本端
- [ ] 离线期间仍可操作，恢复后补齐、不重、版本追平
- [ ] 页面展示文案为中文，代码注释为英语，后端 `message` 原样展示
- [ ] 页面只按顶层 `code === 200` 判定成功，从 `payload` 取 typed 数据，未出现 `payload.code`
- [ ] 列表页从 `payload.items` 取数据，失败时只读 `message`，409 最小上下文按规则消费
- [ ] 字段与变量无魔法缩写，全部英文全称并显式标注类型
- [ ] 四个故障动作现场可触发，断 API 切模拟流后 3 分钟脚本照常跑完
