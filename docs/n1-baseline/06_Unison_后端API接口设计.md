# Unison・后端 API 接口设计

> 版本：2.0 (群聊模型)
> 技术栈：Express 5 + TypeScript + SQLite (better-sqlite3)
> 分层：`main → scope → core → repos → types`
> 命名：标识符一律英文全称，禁止魔法缩写；代码注释与接口报错用英文；本文档用中文
> 状态：与当前 `refactor/group-chat` 分支后端实现一致

---

## 一、全局约定

| 项       | 约定                                                          |
| -------- | ------------------------------------------------------------- |
| 基础路径 | `/api`，不带版本号                                            |
| 资源命名 | 路径段用完整英文单词，资源名复数                              |
| 请求体   | `application/json`，最大 1 MB                                 |
| 普通响应 | 全部 **HTTP 200**，业务状态由响应体顶层 `code` 承载           |
| 响应信封 | `{ "code": number, "message": string, "payload": T \| null }` |
| 成功文案 | 固定 `Success.`                                               |
| 失败文案 | 英文完整句子，见第八节                                        |
| 时间格式 | UTC ISO 8601，例如 `2026-12-09T06:07:44.390Z`                 |
| 字段命名 | JSON 使用 camelCase，数据库列使用 snake_case                  |
| 例外     | SSE 为事件流，导出接口直接返回文件内容，二者不使用响应信封    |

### 1.1 响应信封

成功：

```json
{
  "code": 200,
  "message": "Success.",
  "payload": {}
}
```

失败：

```json
{
  "code": 401,
  "message": "The session is missing or has expired.",
  "payload": null
}
```

前端必须依据 `code` 判断结果，不能依据 HTTP 状态码。

### 1.2 身份与会话

- 前端首次启动生成 `deviceSecret` 并保存在 localStorage。
- 调用 `POST /api/identity` 后，服务端根据 `deviceSecret` 的 SHA-256 摘要查找或创建用户，并通过 `Set-Cookie` 下发会话 Cookie。
- Cookie 名称：`unison_session`；属性：`HttpOnly`、`SameSite=Lax`、`Path=/`。
- 默认有效期 24 小时，滑动过期：任何通过鉴权的请求都会把 `last_seen_at` 与 `expires_at` 顺延。
- 除 `POST /api/identity` 与 `GET /api/health` 外，所有接口都要求有效 Cookie。
- `DELETE /api/identity` 立即销毁身份及其名下所有房间、消息与成员关系。

### 1.3 错误码

| code | 含义                 | 当前是否使用         |
| ---- | -------------------- | -------------------- |
| 200  | 成功                 | 是                   |
| 400  | 参数缺失或非法       | 是                   |
| 401  | 会话缺失、无效或过期 | 是                   |
| 403  | 已登录但无权操作     | 是                   |
| 404  | 房间或资源不存在     | 是                   |
| 409  | 冲突                 | 预留，当前版本未触发 |
| 429  | 频率限制             | 预留，当前版本未触发 |
| 500  | 未预期错误           | 是                   |

---

## 二、数据模型

### 2.1 UserView

| 字段          | 类型   | 说明                             |
| ------------- | ------ | -------------------------------- |
| `userId`      | string | 用户唯一标识                     |
| `displayName` | string | 随机中文昵称，形如「安静的海豚」 |
| `createdAt`   | string | 创建时间                         |
| `expiresAt`   | string | 当前会话过期时间                 |

### 2.2 RoomView

| 字段          | 类型    | 说明                 |
| ------------- | ------- | -------------------- |
| `id`          | string  | 房间标识             |
| `name`        | string  | 房间名称             |
| `ownerUserId` | string  | 房主用户标识         |
| `createdAt`   | string  | 创建时间             |
| `memberCount` | number  | 成员数量             |
| `isOwner`     | boolean | 当前请求者是否为房主 |

### 2.3 RoomMemberView

| 字段          | 类型    | 说明       |
| ------------- | ------- | ---------- |
| `userId`      | string  | 用户标识   |
| `displayName` | string  | 用户昵称   |
| `joinedAt`    | string  | 加入时间   |
| `isOwner`     | boolean | 是否为房主 |

### 2.4 MessageView

| 字段                | 类型                     | 说明                                                                 |
| ------------------- | ------------------------ | -------------------------------------------------------------------- |
| `id`                | string                   | 消息标识                                                             |
| `roomId`            | string                   | 所属房间                                                             |
| `sequence`          | number                   | 房间内序号，从 1 开始按落库顺序递增                                  |
| `senderKind`        | `"user" \| "ai"`         | 发送者类型                                                           |
| `senderUserId`      | string \| null           | 人类发送者标识；AI 为 null                                           |
| `senderDisplayName` | string \| null           | 人类昵称为用户当前昵称；AI 固定 `Unison AI`；人类身份已销毁时为 null |
| `content`           | string                   | 消息正文                                                             |
| `status`            | `"complete" \| "failed"` | 人类消息恒为 complete；AI 失败时为 failed                            |
| `createdAt`         | string                   | 落库时间                                                             |

---

## 三、接口总览

| 方法   | 路径                          | 鉴权 | 说明                     |
| ------ | ----------------------------- | ---- | ------------------------ |
| GET    | `/api/health`                 | 否   | 健康检查                 |
| POST   | `/api/identity`               | 否   | 用设备密钥换取会话       |
| POST   | `/api/identity/renew`         | 是   | 续期当前会话             |
| DELETE | `/api/identity`               | 是   | 销毁身份及关联数据       |
| GET    | `/api/rooms`                  | 是   | 我加入的房间列表         |
| POST   | `/api/rooms`                  | 是   | 创建房间                 |
| GET    | `/api/rooms/:roomId`          | 是   | 房间详情、成员、最近消息 |
| POST   | `/api/rooms/:roomId/join`     | 是   | 加入房间                 |
| POST   | `/api/rooms/:roomId/leave`    | 是   | 退出房间                 |
| DELETE | `/api/rooms/:roomId`          | 是   | 房主删除房间             |
| GET    | `/api/rooms/:roomId/export`   | 是   | 导出房间记录             |
| GET    | `/api/rooms/:roomId/messages` | 是   | 增量拉取消息             |
| POST   | `/api/rooms/:roomId/messages` | 是   | 发送人类消息             |
| GET    | `/api/rooms/:roomId/stream`   | 是   | SSE 实时事件流           |

鉴权方式均为 `unison_session` Cookie，不使用请求头里的自定义身份标识。

---

## 四、身份接口

### 4.1 POST `/api/identity`

用设备密钥换取会话。若该密钥已存在且未过期，则复用原用户并轮换会话令牌；若已过期或已销毁，则先清理旧身份再创建新用户。

请求体：

```json
{
  "deviceSecret": "至少 16 位、最多 256 位的随机字符串"
}
```

校验：

- `deviceSecret` 去除首尾空白后长度必须在 16–256 之间。

响应 `payload`：

```json
{
  "user": {
    "userId": "3c069ea0-c482-4234-b19b-d12545aa39a2",
    "displayName": "从容的水獭",
    "createdAt": "2026-12-09T06:07:43.993Z",
    "expiresAt": "2026-12-10T06:07:43.993Z"
  }
}
```

同时 `Set-Cookie: unison_session=...; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`。

### 4.2 POST `/api/identity/renew`

续期当前会话，并重新下发相同令牌的 Cookie。

响应 `payload`：

```json
{
  "user": {
    "userId": "3c069ea0-c482-4234-b19b-d12545aa39a2",
    "displayName": "从容的水獭",
    "createdAt": "2026-12-09T06:07:43.993Z",
    "expiresAt": "2026-12-10T06:07:43.993Z"
  }
}
```

### 4.3 DELETE `/api/identity`

立即销毁身份，并级联删除：

- 该用户拥有的全部房间；
- 这些房间中的全部消息与成员关系；
- 该用户在其他房间中的成员关系；
- 该用户在其他房间中发送的消息保留，`senderUserId` 置为 null，`senderDisplayName` 返回 null。

同时向相关房间广播 `room-destroyed` 或 `member-left`，最后清除 Cookie。

响应 `payload`：

```json
{
  "destroyed": true
}
```

---

## 五、房间接口

### 5.1 GET `/api/rooms`

返回当前用户加入的全部房间，按创建时间倒序。

响应 `payload`：

```json
{
  "rooms": [
    {
      "room": {
        "id": "9d9159fc-4064-4d46-b287-3f2e0bb0d1e0",
        "name": "从容的水獭的房间#00001",
        "ownerUserId": "3c069ea0-c482-4234-b19b-d12545aa39a2",
        "createdAt": "2026-12-09T06:07:44.268Z",
        "memberCount": 1,
        "isOwner": true
      },
      "lastMessage": null
    }
  ]
}
```

`lastMessage` 为最后一条消息 (可能是 AI 失败消息)，没有消息时为 null。

### 5.2 POST `/api/rooms`

请求体：

```json
{
  "name": "可选，最多 60 个字符"
}
```

- `name` 可省略；省略或全为空白时使用默认名：`{displayName}的房间#{5 位全局序号}`，例如 `从容的水獭的房间#00001`。
- 序号来自 `counters` 表的 `room_sequence`，全局递增。

响应 `payload`：

```json
{
  "room": {
    "id": "9d9159fc-4064-4d46-b287-3f2e0bb0d1e0",
    "name": "从容的水獭的房间#00001",
    "ownerUserId": "3c069ea0-c482-4234-b19b-d12545aa39a2",
    "createdAt": "2026-12-09T06:07:44.268Z",
    "memberCount": 1,
    "isOwner": true
  }
}
```

### 5.3 GET `/api/rooms/:roomId`

要求当前用户是房间成员。

响应 `payload`：

```json
{
  "room": { "...": "RoomView" },
  "members": [
    {
      "userId": "3c069ea0-c482-4234-b19b-d12545aa39a2",
      "displayName": "从容的水獭",
      "joinedAt": "2026-12-09T06:07:44.268Z",
      "isOwner": true
    }
  ],
  "messages": []
}
```

- `members` 按加入时间正序。
- `messages` 为最近 50 条消息，按 `sequence` 正序。
- 更早或更多消息使用 7.1 的增量接口。

### 5.4 POST `/api/rooms/:roomId/join`

加入房间。已是成员时幂等返回当前房间，不重复广播。

响应 `payload`：

```json
{
  "room": { "...": "RoomView" }
}
```

成功后向房间 SSE 广播 `member-joined`。

### 5.5 POST `/api/rooms/:roomId/leave`

退出房间。

- 房主不能退出，必须删除房间。
- 非成员返回 403。

响应 `payload`：

```json
{
  "left": true
}
```

成功后向房间 SSE 广播 `member-left`。

### 5.6 DELETE `/api/rooms/:roomId`

仅房主可删除。删除后房间、成员关系、消息全部移除，并向房间 SSE 广播 `room-destroyed` 后关闭该房间的连接。

响应 `payload`：

```json
{
  "destroyed": true
}
```

### 5.7 GET `/api/rooms/:roomId/export`

要求当前用户是房间成员。

查询参数：

| 参数     | 类型                 | 默认       | 说明     |
| -------- | -------------------- | ---------- | -------- |
| `format` | `markdown` \| `json` | `markdown` | 导出格式 |

响应为文件流，不使用响应信封：

- `Content-Type: text/markdown; charset=utf-8` 或 `application/json; charset=utf-8`
- `Content-Disposition: attachment; filename*=UTF-8''<编码后的文件名>`
- 文件名：`{房间名}-{YYYYMMDD}.md` 或 `.json`
- 房间名中的 `\ / : * ? " < > |` 与空白会被替换为 `_`，前后下划线会去掉。

Markdown 结构：

```markdown
# 房间名

- 导出时间：2026-12-09T06:07:47.109Z
- 成员：从容的水獭、安静的海豚
- 消息数量：2

## 从容的水獭 · 2026-12-09T06:07:44.390Z

Hello, this is a smoke test message.

## Unison AI · 2026-12-09T06:07:44.682Z(生成失败)

The artificial intelligence service is temporarily unavailable.
```

JSON 结构：

```json
{
  "room": {
    "id": "...",
    "name": "...",
    "ownerUserId": "...",
    "createdAt": "...",
    "memberCount": 2
  },
  "members": ["RoomMemberView"],
  "messages": ["MessageView"],
  "exportedAt": "2026-12-09T06:07:47.109Z"
}
```

---

## 六、消息接口

### 6.1 GET `/api/rooms/:roomId/messages`

要求当前用户是房间成员。返回 `sequence` 大于 `afterSequence` 的消息，按 `sequence` 正序。

查询参数：

| 参数            | 类型    | 默认 | 范围                          | 说明                   |
| --------------- | ------- | ---- | ----------------------------- | ---------------------- |
| `afterSequence` | integer | 0    | 0 – `Number.MAX_SAFE_INTEGER` | 只返回该序号之后的消息 |
| `limit`         | integer | 100  | 1 – 200                       | 单次最多返回条数       |

响应 `payload`：

```json
{
  "messages": ["MessageView"]
}
```

### 6.2 POST `/api/rooms/:roomId/messages`

发送一条人类消息。服务端在落库事务内分配房间内 `sequence`，随后立即广播 `message-created`。

请求体：

```json
{
  "content": "消息正文",
  "clientMessageIdentifier": "客户端生成的唯一标识"
}
```

校验：

- `content` 去除首尾空白后长度 1–8000。
- `clientMessageIdentifier` 去除首尾空白后长度 1–128。

幂等：

- 同一房间、同一用户、同一 `clientMessageIdentifier` 重复提交时，返回首次落库的消息，`duplicate` 为 `true`；不会新增消息，也不会触发 AI。

响应 `payload`：

```json
{
  "message": { "...": "MessageView" },
  "duplicate": false
}
```

---

## 七、SSE 实时事件流

### 7.1 GET `/api/rooms/:roomId/stream`

要求当前用户是房间成员。Cookie 鉴权，浏览器可直接使用 `EventSource`。

查询参数：

| 参数            | 类型    | 默认 | 说明                         |
| --------------- | ------- | ---- | ---------------------------- |
| `afterSequence` | integer | 0    | 连接后先补发该序号之后的消息 |

断线重连时浏览器会自动携带 `Last-Event-ID`，服务端取 `Last-Event-ID` 与 `afterSequence` 的较大值作为补发起点。

连接行为：

1. 先补发 `sequence > 起点` 的消息，最多 500 条，事件名 `message-created`，每个事件写 `id: <sequence>`。
2. 补发期间到达的新事件会排队，补发结束后按序号去重后发送。
3. 之后持续推送实时事件。
4. 每 15 秒写入一条 `: keep-alive` 注释帧。

事件列表：

| 事件名            | `id`     | 数据                                             | 触发时机                 |
| ----------------- | -------- | ------------------------------------------------ | ------------------------ |
| `message-created` | 消息序号 | `MessageView`                                    | 人类或 AI 消息落库       |
| `ai-typing`       | 无       | `{ "roomId": string, "active": boolean }`        | AI 生成开始 / 结束       |
| `member-joined`   | 无       | `{ "roomId": string, "member": RoomMemberView }` | 新成员加入               |
| `member-left`     | 无       | `{ "roomId": string, "userId": string }`         | 成员退出或身份销毁       |
| `room-destroyed`  | 无       | `{ "roomId": string }`                           | 房间被删除或房主身份销毁 |

示例：

```text
id: 1
event: message-created
data: {"id":"...","roomId":"...","sequence":1,"senderKind":"user","senderUserId":"...","senderDisplayName":"从容的水獭","content":"Hello","status":"complete","createdAt":"2026-12-09T06:07:44.390Z"}

event: ai-typing
data: {"roomId":"...","active":true}

```

说明：

- `room-destroyed` 发送后服务端立即结束该连接。
- 若补发积压超过 500 条，应先调用 6.1 拉齐历史，再用最新 `sequence` 建立 SSE。
- 鉴权或成员校验失败发生在响应头写出之前，此时仍返回普通 JSON 信封。

---

## 八、AI 行为约定

AI 不是流式输出，也不占用人类发送通道。

| 项         | 约定                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 触发来源   | 仅人类消息触发；AI 消息不会触发新的 AI                                                                                             |
| 触发条件   | 房间人类消息总数达到 `AI_TRIGGER_AFTER_MESSAGES` 的整数倍 (默认每 3 条)                                                            |
| 概率       | 满足条数后按 `AI_TRIGGER_PROBABILITY` 概率尝试，默认 0.6                                                                           |
| 冷却       | 两次生成开始之间至少间隔 `AI_COOLDOWN_SECONDS` 秒，默认 10 秒                                                                      |
| 并发       | 每个房间同一时刻最多 1 个在途生成                                                                                                  |
| 提示上下文 | 最近 20 条 `status = complete` 的消息                                                                                              |
| 生成期间   | 只广播 `ai-typing true`，不写库；人类可继续发消息                                                                                  |
| 成功       | 一次性写入 `senderKind = ai`、`status = complete` 的消息并广播                                                                     |
| 失败       | 写入 `senderKind = ai`、`status = failed` 的消息，正文固定为英文 `The artificial intelligence service is temporarily unavailable.` |
| 取消       | 房间删除或房主身份销毁时通过 `AbortController` 取消在途请求，不写失败消息                                                          |

---

## 九、错误文案

| 场景               | code | message                                                               |
| ------------------ | ---- | --------------------------------------------------------------------- |
| 设备密钥长度非法   | 400  | `The device secret must be between 16 and 256 characters.`            |
| 请求体字段缺失     | 400  | `The {field} field is missing.`                                       |
| 请求体字段类型错误 | 400  | `The {field} field is invalid.`                                       |
| 查询参数非法       | 400  | `The {field} query parameter is invalid.`                             |
| 查询参数越界       | 400  | `The {field} query parameter must be between {min} and {max}.`        |
| 房间名过长         | 400  | `The room name must be at most 60 characters.`                        |
| 消息正文非法       | 400  | `The message content must be between 1 and 8000 characters.`          |
| 客户端消息标识非法 | 400  | `The client message identifier must be between 1 and 128 characters.` |
| 导出格式非法       | 400  | `The export format must be markdown or json.`                         |
| 未登录或会话无效   | 401  | `The session is missing or has expired.`                              |
| 会话已过期         | 401  | `The session has expired.`                                            |
| 非房间成员         | 403  | `You are not a member of this room.`                                  |
| 房主试图退出       | 403  | `The room owner cannot leave the room. Delete the room instead.`      |
| 非房主删除房间     | 403  | `Only the room owner can delete the room.`                            |
| 房间不存在         | 404  | `The room does not exist.`                                            |
| 未知接口           | 404  | `The endpoint does not exist.`                                        |
| 未预期错误         | 500  | `The request could not be processed.`                                 |

---

## 十、配置项

| 环境变量                    | 默认值                        | 说明                                               |
| --------------------------- | ----------------------------- | -------------------------------------------------- |
| `MODEL_API_KEY`             | 无，必填                      | 模型服务密钥                                       |
| `MODEL_BASE_URL`            | `https://api.deepseek.com/v1` | 必须停在版本段，客户端自行追加 `/chat/completions` |
| `MODEL_NAME`                | `deepseek-chat`               | 模型名称                                           |
| `DATABASE_PATH`             | 无，必填                      | SQLite 文件路径，父目录自动创建                    |
| `IDENTITY_TTL_HOURS`        | `24`                          | 身份有效期，单位小时                               |
| `AI_TRIGGER_AFTER_MESSAGES` | `3`                           | 每多少条人类消息尝试触发一次 AI                    |
| `AI_TRIGGER_PROBABILITY`    | `0.6`                         | 触发概率，0–1                                      |
| `AI_COOLDOWN_SECONDS`       | `10`                          | 两次 AI 生成之间的冷却时间                         |
| `HOST`                      | `0.0.0.0`                     | 监听地址                                           |
| `PORT`                      | `3000`                        | 监听端口；实例标识固定为 `instance-{PORT}`         |

---

## 十一、数据表

| 表             | 关键字段                                                                                                                     | 说明                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `users`        | `id`, `display_name`, `device_secret_hash`, `token_hash`, `created_at`, `last_seen_at`, `expires_at`, `destroyed_at`         | 身份与设备密钥摘要                                                                                |
| `counters`     | `name`, `value`                                                                                                              | 全局递增序号，当前用于房间默认名                                                                  |
| `rooms`        | `id`, `name`, `owner_user_id`, `created_at`, `destroyed_at`                                                                  | 房间；`owner_user_id` 外键级联删除                                                                |
| `room_members` | `room_id`, `user_id`, `joined_at`, `last_seen_at`                                                                            | 成员关系，联合主键                                                                                |
| `messages`     | `id`, `room_id`, `sequence`, `sender_kind`, `sender_user_id`, `content`, `status`, `client_message_identifier`, `created_at` | 消息；`UNIQUE(room_id, sequence)` 与 `UNIQUE(room_id, sender_user_id, client_message_identifier)` |

---

## 十二、调用示例

```bash
# 1. 建立身份，保存 Cookie
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"deviceSecret":"smoke-device-secret-0123456789"}' \
  http://127.0.0.1:3000/api/identity

# 2. 创建房间
curl -b cookies.txt -H "Content-Type: application/json" \
  -d '{"name":""}' \
  http://127.0.0.1:3000/api/rooms

# 3. 发送消息
curl -b cookies.txt -H "Content-Type: application/json" \
  -d '{"content":"Hello","clientMessageIdentifier":"client-1"}' \
  http://127.0.0.1:3000/api/rooms/<roomId>/messages

# 4. 增量拉取
curl -b cookies.txt \
  "http://127.0.0.1:3000/api/rooms/<roomId>/messages?afterSequence=0&limit=100"

# 5. 导出 Markdown
curl -b cookies.txt -OJ \
  "http://127.0.0.1:3000/api/rooms/<roomId>/export?format=markdown"

# 6. SSE
curl -N -b cookies.txt \
  "http://127.0.0.1:3000/api/rooms/<roomId>/stream?afterSequence=0"
```

---

## 十三、与旧接口的差异

旧版四端协同接口已全部移除，包括：

- `POST /api/rooms/join` (旧版以 `displayName` 加入)
- `GET /api/rooms/:roomIdentifier/snapshot`
- `GET /api/rooms/:roomIdentifier/frames`
- `GET /api/rooms/:roomIdentifier/status`
- `POST /api/rooms/:roomIdentifier/heartbeat`
- `POST /api/rooms/:roomIdentifier/echo`
- `POST /api/rooms/:roomIdentifier/questions`
- `POST /api/rooms/:roomIdentifier/interrupt`
- `GET /api/rooms/:roomIdentifier/generation`
- `POST /api/rooms/:roomIdentifier/edits`
- `POST /api/demo/stream-mode`
- `POST /api/faults/:action`

新版不再有版本裁决、打断、确认层、草稿层、共改、在途接管、实例心跳、模拟流与故障注入。前端需要按本文档重新对接。
