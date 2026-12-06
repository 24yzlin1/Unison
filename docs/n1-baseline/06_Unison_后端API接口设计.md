# Unison · 后端 API 接口设计

> 配套：《01_Unison_项目策划书》《02_Unison_后端开发规范》《04_Unison_开发路线图》《05_Unison_前端页面设计》
> 技术栈：Express 5 + TypeScript；四层 `main → scope → core → repos → types`
> 本文件定义接口语义、字段类型、帧结构与错误分支；不含代码实现
> 字段与变量一律英文全称，显式标注类型；注释与提示语一律英语

---

## 一、全局约定

| 项 | 约定 |
|---|---|
| 前缀 | `/api`，不带版本号；路径段用完整单词，资源名复数，动作性接口用动词子路径 |
| 状态码 | 所有接口 **HTTP 200**；业务状态由响应体顶层 `code` 承载 |
| 响应体 | `code: number`、`message: string`、`payload: T`；`payload` 使用泛型，禁止 `any` |
| 分页 | `items: T[]`、`total: number`、`page: number`、`pageSize: number`，从 1 开始 |
| 字段命名 | 英文全称；禁 `id` / `ts` / `cnt` / `idx` / `ctx` / `req` / `res` / `err` / `msg` 等缩写 |
| 时间 | `issuedAt: string` 为服务端时间戳，**仅用于展示与 RTT，不参与排序**；排序一律按 `version` |
| 版本 | `version: number` 由服务端单写者分配；端时钟与实例本地状态不参与裁决 |

### 1.1 统一响应信封 `ResponseEnvelope<TPayload>`

全部 REST 接口返回同一信封结构，定义在 `types/common.ts`，`scope` 层统一包装，`core` 层只返回业务对象，不自行拼装信封。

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

| 约束 | 说明 |
|---|---|
| 泛型 | `payload: TPayload`，**禁止 `any`、禁止空泛型参数**；每个接口在《十一、统一响应 payload 类型总表》中登记具体类型 |
| 业务状态 | 只在顶层 `code`；**禁止 `payload.code`**，禁止用 HTTP 状态码分支 |
| 包装位置 | 一律经 `scope` 响应工具，禁止直接返回裸对象 |
| `message` | 可直接展示的英语文案；失败时场景细分靠文案，不回显内部异常 |
| 时间 | 信封内不放时间戳；时间字段只在具体 payload 或 SSE 帧里出现 |

### 1.2 三种标准形态

| 形态 | `code` | `payload` | 适用 |
|---|---|---|---|
| 成功对象 | `200` | 具体业务类型，如 `RoomSnapshot` | 绝大多数单资源接口 |
| 成功分页 | `200` | `Page<TItem>` | `GET members`、`GET frames` |
| 失败 | 非 `200` | `null`；仅 409 特定分支允许最小上下文 | 400 / 401 / 404 及普通 409 |

**列表响应统一包一层分页**：分页字段在 `payload` 内，不是信封顶层；`page` 从 1 开始。

### 1.3 失败时 `payload` 规则

默认 `payload: null`，前端不得读取。只有以下 409 分支允许携带**最小上下文**，用于端侧自动恢复，不携带完整错误详情：

| 场景 | `payload` 类型 | 最小上下文字段 |
|---|---|---|
| 重复提问 / 生成冲突 | `QuestionResult` | `accepted: false`、`duplicate: true` |
| 重复打断 | `InterruptResult` | `interrupted: false` |
| 编辑版本过期 | `EditResult` | `accepted: false`、`snapshot: RoomSnapshot`（最新快照，供回滚重放） |
| 模型降级 | `QuestionResult` | `fallback: true`（仍为 `code: 200`，不是失败） |

**401 / 404 / 400 一律 `payload: null`**，且 `404` 与「无权进入房间」使用同一句 `"The room does not exist."`，不通过 payload 泄露枚举判据。

### 1.4 SSE 例外

`GET /api/rooms/:roomIdentifier/stream` 返回 `text/event-stream`，**不走 `ResponseEnvelope`**，不受 HTTP 200 包装约定约束；帧结构见第七节。其余接口无一例外。

### 1.5 前端解析守卫

`common/api/` 内做一次解析与守卫，对外返回 typed 结果：

- 只判断顶层 `code === 200`，其余原样展示 `message`；
- 成功时把 `payload` 交给对应类型守卫，分页接口解出 `items`；
- **禁止把接口返回直接断言成目标类型**，禁止依赖 HTTP 状态码；
- `code === 401` 清本地端标识并跳进房页；409 按 1.3 的最小上下文分支处理。

### 身份传递

| 通道 | 方式 | 说明 |
|---|---|---|
| REST | 请求头 `X-Endpoint-Identifier: string` | `scope` 层鉴权依赖解析成 typed 身份对象，禁止往请求对象挂无类型属性 |
| SSE | 查询参数 `endpointIdentifier: string` | 浏览器 `EventSource` 不支持自定义请求头；两处由同一个身份解析依赖收口 |

创建房间与加入房间为公开接口，其余均需有效端标识。房间不存在与端标识无权进入该房间统一返回 `404` 与同一句 `"The room does not exist."`，不返回 `401` / `403`：房间标识是短字符串，可区分等于给出枚举探测判据。本项目无角色体系，不使用 `403`。

### 错误码

| code | 含义 | 典型英语文案 |
|---|---|---|
| 200 | 成功 | `"Success."` |
| 400 | 参数或业务规则不允许 | `"Invalid room identifier."` |
| 401 | 身份问题 | `"The endpoint identity is missing or has expired."` |
| 404 | 资源不存在 | `"The room does not exist."` |
| 409 | 版本冲突 | `"The base version is stale. The latest snapshot was returned."` |

后端错误码常量与前端常量表逐字一致，同一次提交内同步。场景细分靠 `message`；未知异常记日志并返回通用英语文案，不回显内部细节。

### 降级不返错

模型超时 / 失败 / 限流返回 `code: 200`，`payload.fallback: true` 与预置回复；该回复照常进入 `confirm` 落库流程。降级不等于再调一次模型。

---

## 二、房间与身份接口

### 2.1 POST /api/rooms · 创建房间

- **请求**：`displayName: string`（非空、去空格后长度受限）
- **响应 `payload`**：`RoomCreationResult`：`roomIdentifier: string`、`endpointIdentifier: string`、`displayName: string`、`instanceIdentifier: string`、`currentVersion: number`、`snapshot: RoomSnapshot`
- **行为**：房间标识由服务端签发，前端不生成；创建者即房间内第一个端，`endpoints` 写入一行并持久化身份；初始 `currentVersion = 0`，`records` 为空。
- **错误**：`400` `"Invalid display name."`
- **幂等**：不由客户端提供幂等键；重复点击由前端禁用按钮，服务端不做去重，每次调用创建新房间。
- **对应页面**：`RoomCreatePage`

### 2.2 POST /api/rooms/join · 加入房间

- **请求**：`roomIdentifier: string`、`displayName: string`
- **响应 `payload`**：`RoomJoinResult`：`endpointIdentifier: string`、`roomIdentifier: string`、`displayName: string`、`instanceIdentifier: string`、`currentVersion: number`、`snapshot: RoomSnapshot`、`onlineEndpointCount: number`
- **行为**：签发端标识并持久化映射；返回完整快照，新端 1 秒内拿到历史与当前状态，不需要刷新。
- **错误**：`400` 参数非法；`404` `"The room does not exist."`（含无权进入）
- **身份**：公开；但返回的 `endpointIdentifier` 必须被用于后续全部请求。
- **对应页面**：`RoomJoinPage`

### 2.3 GET /api/rooms/:roomIdentifier/members · 在线成员

- **响应 `payload`**：`Page<MemberView>`：`items: MemberView[]`、`total: number`、`page: number`、`pageSize: number`
- **`MemberView`**：`endpointIdentifier: string`、`displayName: string`、`instanceIdentifier: string`、`online: boolean`、`lastHeartbeatAt: string`
- **行为**：离线端**保留条目并标 `online: false`**，不立即删除，保证离线队列补发归属不丢；超时或主动离开才移除。心跳判在线以服务端为准。
- **错误**：`404`；`401`
- **对应页面**：`MembersPage`

### 2.4 POST /api/rooms/:roomIdentifier/heartbeat · 心跳

- **请求**：`endpointIdentifier: string`（同时由请求头携带，二者必须一致）
- **响应 `payload`**：`HeartbeatResult`：`accepted: boolean`、`currentVersion: number`、`instanceIdentifier: string`
- **行为**：刷新 `last_heartbeat_at`；SSE 连接存活也可作为心跳来源，取最近一次。飞行模式恢复后由本接口快速标记在线。
- **错误**：`401`、`404`
- **对应页面**：`SessionRestorePage`

### 2.5 POST /api/rooms/:roomIdentifier/leave · 主动离开

- **响应 `payload`**：`LeaveResult`：`left: boolean`
- **行为**：释放端身份、关闭 SSE 连接、移除成员条目；**不清空房间历史与版本**。离线不等于离开，只有主动调用或心跳超时才移除。
- **错误**：`401`、`404`
- **对应页面**：`SettingsPage`

---

## 三、快照与帧接口

### 3.1 GET /api/rooms/:roomIdentifier/snapshot · 完整快照

- **响应 `payload`**：`RoomSnapshot`
- **`RoomSnapshot`**：`roomIdentifier: string`、`currentVersion: number`、`records: ConfirmedRecord[]`、`onlineMembers: MemberView[]`、`activeGeneration: GenerationView | null`、`streamMode: "live" | "mock"`
- **`ConfirmedRecord`**：`identifier: string`、`version: number`、`kind: "question" | "answer" | "edit"`、`authorEndpointIdentifier: string`、`displayName: string`、`content: string`、`generationIdentifier: string | null`、`boundary: number`
- **行为**：**只返回 `confirm` 后的正式记录**，不返回生成中的逐字帧；进房、重连、换实例、编辑冲突回滚都先拉本接口。
- **错误**：`401`、`404`
- **对应页面**：`RoomJoinPage`、`SessionRestorePage`、`HistoryPage`

### 3.2 GET /api/rooms/:roomIdentifier/frames · 按版本补拉

- **查询**：`fromVersion: number`、`toVersion: number`（均为正整数，`fromVersion <= toVersion`，段长上限由服务端限定）
- **响应 `payload`**：`Page<ConfirmedFrame>`：`items: ConfirmedFrame[]`、`total: number`、`page: number`、`pageSize: number`
- **`ConfirmedFrame`**：`version: number`、`frameKind: "confirm" | "interrupt" | "edit-receipt"`、`record: ConfirmedRecord | null`、`boundary: number | null`、`issuedAt: string`
- **行为**：只补 `version_log` 中的**确认类帧**；`delta` 逐字帧不进 `version_log`，**不补发临时帧**。离线端回来靠最新快照 + 缺失确认帧追平，而不是重放半段打字机输出。
- **错误**：`400` `"The version range is invalid."`；`404`；`401`
- **对应页面**：`SessionRestorePage`、`OutboxPage`

### 3.3 GET /api/rooms/:roomIdentifier/stream · SSE 帧流

- **查询**：`endpointIdentifier: string`
- **响应**：`Content-Type: text/event-stream`；**不走统一响应体**，不受 HTTP 200 包装约定约束
- **公共帧字段**：`version: number`、`roomIdentifier: string`、`frameKind: string`、`issuedAt: string`、`instanceIdentifier: string`
- **帧类别**：`snapshot` / `delta` / `confirm` / `interrupt` / `edit-receipt` / `status` / `echo`
- **行为**：服务端把逐字块按 30—50 毫秒合批写入 `stream_chunks`，各实例短轮询增量拉取后推给自己的 SSE 连接，四屏同源；重连用 `Last-Event-ID` 带上本端已确认版本，服务端从下一段开始推；空闲发 SSE 注释帧保持连接。
- **断线**：端侧自动换实例重连，先拉快照再按版本补齐。
- **对应页面**：`RoomBoardPage`

### 3.4 GET /api/rooms/:roomIdentifier/generation · 生成任务状态（只读）

- **响应 `payload`**：`GenerationView | null`
- **`GenerationView`**：`generationIdentifier: string`、`status: "in_progress" | "completed" | "interrupted" | "taken_over"`、`holderInstanceIdentifier: string`、`baseVersion: number`、`startedAt: string`
- **行为**：用于状态页解释「谁在生成、被哪个实例接管」；持有实例心跳消失后 `status` 变为 `taken_over`，最终仍有一次 `confirm`。
- **错误**：`401`、`404`
- **对应页面**：`StatusPage`

---

## 四、生成与编辑接口

### 4.1 POST /api/rooms/:roomIdentifier/questions · 提问

- **请求**：`content: string`、`generationIdentifier: string`（客户端生成的幂等键）、`baseVersion: number`
- **响应 `payload`**：`QuestionResult`：`accepted: boolean`、`generationIdentifier: string`、`baseVersion: number`、`duplicate: boolean`、`fallback: boolean`
- **行为**：同房间同时刻只允许一个生成任务；`generation_tasks` 部分唯一索引兜底。重复发问返回 `409` 与 `duplicate: true`，**不重复调用模型 API**；两端几乎同时点发送只有一个生效。上下文只拼 `records` 中已 `confirm` 的正式记录。模型超时 / 失败 / 限流时 `code` 仍为 `200`，`fallback: true` 标记预置回复，照常进入 `confirm` 落库。
- **错误**：`400`；`401`；`404`；`409` `"A generation is already in progress."`（非重复键冲突）
- **对应页面**：`AskPage`

### 4.2 POST /api/rooms/:roomIdentifier/interrupt · 打断

- **请求**：`generationIdentifier: string`、`baseVersion: number`
- **响应 `payload`**：`InterruptResult`：`interrupted: boolean`、`boundary: number`、`version: number`
- **行为**：打断信号传到所有端与所有实例；按服务端统一 `boundary` 截断，**不产生半条正式记录**；生成中的逐字内容直接丢弃，不进 `records`。重复打断返回 `409` 与 `interrupted: false`。
- **错误**：`400`；`401`；`404`；`409` `"The generation was interrupted."`（重复）
- **对应页面**：`AskPage`、`RoomBoardPage`

### 4.3 POST /api/rooms/:roomIdentifier/edits · 并发共改

- **请求**：`baseVersion: number`、`targetRecordIdentifier: string`、`content: string`、`editIdentifier: string`（幂等键）
- **响应 `payload`**：`EditResult`：`accepted: boolean`、`version: number`、`record: ConfirmedRecord | null`、`snapshot: RoomSnapshot | null`
- **行为**：服务端做版本裁决，条件更新 `current_version + 1`；`baseVersion` 过期返回 `409` 并附**最新快照**，端侧回滚重放。前端不做合并、不做投票，模型不参与判定。同一 `editIdentifier` 重复上报返回首次结果，不产生第二条记录。
- **错误**：`400`；`401`；`404`；`409` `"The base version is stale. The latest snapshot was returned."`
- **对应页面**：`HistoryPage`

---

## 五、状态与诊断接口

### 5.1 POST /api/rooms/:roomIdentifier/echo · 往返延迟

- **请求**：`clientNonce: string`（仅回显，不参与计时判定）
- **响应 `payload`**：`EchoResult`：`clientNonce: string`、`serverReceivedAt: string`、`serverSentAt: string`
- **行为**：端侧用服务端时间差计算 `roundTripTimeMilliseconds`；**不使用端时钟排帧序**。
- **错误**：`401`、`404`
- **对应页面**：`StatusPage`

### 5.2 GET /api/rooms/:roomIdentifier/status · 角标五读数

- **响应 `payload`**：`StatusView`
- **`StatusView`**：`instanceIdentifier: string`、`onlineEndpointCount: number`、`roundTripTimeMilliseconds: number`、`currentVersion: number`、`synchronizationLag: number`、`issuedAt: string`
- **行为**：RTT 与 lag 都由端侧计算。RTT 用端侧 NTP 式：端侧记录发出 echo 的 `t1` 与收到响应的 `t4`，服务端只回 `serverReceivedAt`（`t2`）与 `serverSentAt`（`t3`），`roundTripTimeMilliseconds = max((t4 - t1) - (t3 - t2), 0)`；不拿端时钟排帧序。`synchronizationLag = max(currentVersion - 本端已确认版本, 0)`，由端侧版本收件箱计算。`StatusView` 中的 `roundTripTimeMilliseconds` 与 `synchronizationLag` 保留为兼容读数，不作为判定依据。
- **错误**：`401`、`404`
- **对应页面**：`StatusPage`、`RoomBoardPage`

### 5.3 GET /api/health · 实例存活

- **响应 `payload`**：`HealthResult`：`instanceIdentifier: string`、`status: "healthy"`、`streamMode: "live" | "mock"`、`faultInjectionEnabled: boolean`
- **身份**：公开
- **对应页面**：`LandingPage`、`FaultsPage`、`SettingsPage`、`PlaybackPage`

---

## 六、演示与故障接口

### 6.1 POST /api/demo/stream-mode · 运行时切换流模式

- **请求**：`streamMode: "live" | "mock"`
- **响应 `payload`**：`StreamModeResult`：`streamMode: "live" | "mock"`、`previousStreamMode: "live" | "mock"`
- **行为**：运行时覆盖启动期 `MOCK_STREAM_ENABLED`，**不重启服务**；`mock` 模式读预置流，零 API 消耗，所有演示动作照常可跑；切换不改写已有正式记录。
- **错误**：`400` `"The stream mode is invalid."`
- **对应页面**：`DemoScriptPage`、`PlaybackPage`、`SettingsPage`

### 6.2 POST /api/faults/:action · 故障注入

- **动作**：`stop-instance` / `endpoint-offline` / `raise-concurrency` / `inject-latency`
- **请求**：`targetInstanceIdentifier: string | null`、`targetEndpointIdentifier: string | null`、`concurrentRoomCount: number | null`、`latencyMilliseconds: number | null`
- **响应 `payload`**：`FaultResult`：`action: string`、`applied: boolean`、`affectedInstanceIdentifier: string | null`、`affectedEndpointIdentifier: string | null`
- **行为**：四个动作均在演示过程中当场触发，系统不重启、业务代码不侵入；`stop-instance` 后其上终端自动连到别的实例，其余端无感；`raise-concurrency` 把并发拉到数十房间观察 `synchronizationLag` 抬升，再加一个实例使其回落。
- **错误**：`400`（动作或参数非法）；`409`（同一动作重复注入）
- **对应页面**：`FaultsPage`、`DemoScriptPage`

---

## 七、SSE 帧结构设计

### 公共字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `version` | `number` | 对 `confirm` 为新分配版本；对 `delta` 为生成任务的 `baseVersion` |
| `roomIdentifier` | `string` | 房间标识 |
| `frameKind` | `string` | 帧语义类别 |
| `issuedAt` | `string` | 服务端时间戳，仅展示与 RTT |
| `instanceIdentifier` | `string` | 发出该帧的实例 |

**关键澄清**：`delta` 帧**不分配新版本**。它携带生成任务的 `baseVersion`，并在基准版本内用 `sequenceNumber: number` 定序；只有 `confirm` 才让 `currentVersion` 递增。因此「每帧携带 `version`」与「逐字内容不算事实」不矛盾：逐字帧挂在基准版本下，永远不进 `records`、不进 `version_log`。

### 各类帧的载荷

| `frameKind` | 载荷 | 说明 |
|---|---|---|
| `snapshot` | `RoomSnapshot` | 进房或重连后首帧 |
| `delta` | `generationIdentifier: string`、`sequenceNumber: number`、`text: string` | 临时逐字帧，合批上屏 |
| `confirm` | `record: ConfirmedRecord` | 唯一产生新版本的帧 |
| `interrupt` | `generationIdentifier: string`、`boundary: number` | 统一边界，四屏同截断 |
| `edit-receipt` | `version: number`、`record: ConfirmedRecord` | 编辑裁决结果 |
| `status` | `StatusView` | 1 秒一次，角标读数 |
| `echo` | `clientNonce: string`、`serverSentAt: string` | RTT 辅助 |

### 传输约定

- 合批窗口 30—50 毫秒；端侧再合批一次，不靠各端本地 timer 对齐。
- 重连带 `Last-Event-ID`，值为本端已确认版本；服务端从下一段开始推。
- 空闲发送 SSE 注释帧保持连接，注释帧不算业务帧、不带版本。
- 帧序一律按 `version`；`delta` 在 `baseVersion` 内按 `sequenceNumber`；乱序与重复帧由端侧收件箱丢弃。

---

## 八、版本、补拉与一致性流程

| 阶段 | 规则 |
|---|---|
| 生成开始 | 记录 `baseVersion`，`generation_tasks` 置 `in_progress`，不分配新版本 |
| 生成中 | `delta` 写 `stream_chunks` 广播，只上屏，不落库 |
| 生成结束 | `core` 单事务分配 `current_version + 1`，写 `version_log` 与 `records`，下发 `confirm` |
| 打断 | 丢 `draft`，下发 `interrupt` 与统一 `boundary`，**不写 `records`** |
| 编辑 | 带 `baseVersion` 条件更新；冲突返回 `409` + 最新快照 |
| 离线恢复 | 先 `snapshot` → 再 `frames` 补确认帧 → 再按序补发 `outbox` → 版本追平 |
| 在途接管 | 持有实例心跳消失后，其他实例接管或补齐收尾，最终仍有一次 `confirm` |

**单写者**：版本号由服务端一个事务分配，条件更新 + 唯一索引双兜底；任何实例都不持有权威会话状态。模型输出不参与版本裁决、编辑收敛、去重、打断边界、任务接管、在线计数与角标读数。

---

## 九、幂等与冲突矩阵

| 场景 | 结果 |
|---|---|
| 两端几乎同时提问 | 仅一个 `generationIdentifier` 生效，仅一次模型调用；另一个 `409` + `duplicate: true` |
| 同一 `generationIdentifier` 重复上报 | 返回首次结果，不重复调用、不重复落库 |
| 同一 `editIdentifier` 重复上报 | 返回首次裁决结果，不产生第二条记录 |
| 两端同 `baseVersion` 并发编辑 | 版本连续、无跳号，最终只有一条正式记录，四端收敛 |
| 生成中打断 | 不产生半条事实；四屏停在同一 `boundary` |
| 重复打断 | `409` + `interrupted: false`，前端静默忽略 |
| 编辑 `baseVersion` 过期 | `409` + 最新快照，端侧回滚重放 |
| 模型超时 / 失败 / 限流 | `200` + `fallback: true`，照常 `confirm` 落库 |
| `mock` 模式提问 | 走预置流，零 API 消耗，仍产出完整 `confirm` |

---

## 十、接口 × 模块 × 页面

| 接口组 | 模块 | 主要页面 |
|---|---|---|
| 房间创建与加入 | M1 M11 | `RoomCreatePage`、`RoomJoinPage` |
| 成员、心跳、离开 | M2 M11 | `MembersPage`、`SessionRestorePage` |
| 快照与补拉 | M2 M3 M13 | `HistoryPage`、`OutboxPage` |
| SSE 帧流 | M3 M7 M15 | `RoomBoardPage` |
| 提问、打断、编辑 | M6 M8 M9 M16 | `AskPage`、`HistoryPage` |
| 状态、echo、生成状态 | M5 M17 | `StatusPage` |
| 流模式与故障 | M4 M10 M18 M19 | `DemoScriptPage`、`FaultsPage`、`PlaybackPage` |
| 健康检查 | M0 | `LandingPage`、`SettingsPage` |

---

## 十一、统一响应 payload 类型总表

每个 REST 接口的完整返回类型是 `ResponseEnvelope<TPayload>`，`TPayload` 按下表登记；**SSE 帧流是唯一例外**。失败时 `payload` 为 `null`，仅 1.3 列出的 409 分支携带最小上下文。

| 接口 | `TPayload` | 形态 |
|---|---|---|
| `POST /api/rooms` | `RoomCreationResult` | 成功对象 |
| `POST /api/rooms/join` | `RoomJoinResult` | 成功对象 |
| `GET /api/rooms/:roomIdentifier/members` | `Page<MemberView>` | 分页 |
| `POST /api/rooms/:roomIdentifier/heartbeat` | `HeartbeatResult` | 成功对象 |
| `POST /api/rooms/:roomIdentifier/leave` | `LeaveResult` | 成功对象 |
| `GET /api/rooms/:roomIdentifier/snapshot` | `RoomSnapshot` | 成功对象 |
| `GET /api/rooms/:roomIdentifier/frames` | `Page<ConfirmedFrame>` | 分页 |
| `GET /api/rooms/:roomIdentifier/generation` | `GenerationView \| null` | 成功对象 / 空 |
| `POST /api/rooms/:roomIdentifier/questions` | `QuestionResult` | 成功对象；降级与 409 最小上下文 |
| `POST /api/rooms/:roomIdentifier/interrupt` | `InterruptResult` | 成功对象；409 最小上下文 |
| `POST /api/rooms/:roomIdentifier/edits` | `EditResult` | 成功对象；409 附最新快照 |
| `POST /api/rooms/:roomIdentifier/echo` | `EchoResult` | 成功对象 |
| `GET /api/rooms/:roomIdentifier/status` | `StatusView` | 成功对象 |
| `GET /api/health` | `HealthResult` | 成功对象 |
| `POST /api/demo/stream-mode` | `StreamModeResult` | 成功对象 |
| `POST /api/faults/:action` | `FaultResult` | 成功对象 |
| `GET /api/rooms/:roomIdentifier/stream` | — | SSE 帧流，不走信封 |

### 完整信封示例

```
// Success with a single object.
{
  "code": 200,
  "message": "Success.",
  "payload": {
    "roomIdentifier": "ROOM-4821",
    "currentVersion": 4,
    "records": [],
    "onlineMembers": [],
    "activeGeneration": null,
    "streamMode": "live"
  }
}

// Success with a paged list.
{
  "code": 200,
  "message": "Success.",
  "payload": {
    "items": [],
    "total": 0,
    "page": 1,
    "pageSize": 50
  }
}

// Failure with no business data.
{
  "code": 404,
  "message": "The room does not exist.",
  "payload": null
}

// Conflict with the smallest context needed for recovery.
{
  "code": 409,
  "message": "The base version is stale. The latest snapshot was returned.",
  "payload": {
    "accepted": false,
    "version": 5,
    "record": null,
    "snapshot": { "roomIdentifier": "ROOM-4821", "currentVersion": 5, "records": [], "onlineMembers": [], "activeGeneration": null, "streamMode": "live" }
  }
}
```

示例中的注释与字符串均为英语；`payload` 内不出现 `code` 字段，业务状态只在信封顶层。

---

## 十二、变更规则与验收

| 项 | 规则 |
|---|---|
| 语义冻结 | Day 0 冻结帧语义类别与错误码 |
| 字段冻结 | W1 末冻结字段名与类型，之后**只允许新增字段，不允许改含义** |
| 常量同步 | 错误码常量前后端逐字一致，同一次提交内同步 |
| 文档同步 | 新接口必须出现在自动生成的接口文档中 |
| 类型门槛 | `tsc --noEmit` 与 `pyright` 两侧零错误；无 `any`、无忽略注释、字段全称 |

**验收清单**

- [ ] 全部 REST 接口 HTTP 恒 200，业务状态由顶层 `code` 承载，无 `payload.code`
- [ ] 每个接口均返回 `ResponseEnvelope<TPayload>` 且 `TPayload` 已登记；无 `any`、无空泛型参数
- [ ] 列表接口的 `payload` 为 `Page<TItem>`，分页字段不在信封顶层
- [ ] 失败响应 `payload: null`；仅 409 四类分支携带最小上下文，且不泄露内部细节
- [ ] SSE 帧流是唯一不走信封的接口
- [ ] 房间不存在与无权进入统一 `404` 同一句文案，无枚举探测判据
- [ ] `POST /api/rooms` 与 `POST /api/rooms/join` 均能返回完整快照，端标识重连后不变
- [ ] SSE 帧含 `delta` 但不分配版本；只有 `confirm` 递增 `currentVersion`
- [ ] 重复提问、重复打断、重复编辑均幂等，不重复调用模型 API
- [ ] 打断不写 `records`，四屏停在同一 `boundary`
- [ ] 补拉只返回确认类帧，不重放临时逐字流
- [ ] 降级回复与 `mock` 模式均产出完整 `confirm`，流程不中断
- [ ] 四个故障动作当场可触发，系统不重启
- [ ] 所有 `message` 与配置注释为英语，风格对齐 Python 标准库文案
