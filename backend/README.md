# Unison 后端

Unison 是一个群聊产品：用户用设备密钥自动建立身份，创建或加入房间，与房间成员和 Unison AI 一起聊天。后端是唯一的状态写入方，SQLite 单文件保存全部用户、房间、成员与消息。

## 环境要求

- Node.js 20 或更新版本

## 首次启动

```bash
npm install
cp .env.example .env
# 填入 MODEL_API_KEY
npm run dev
```

启动时会自动创建 SQLite 文件及其父目录。缺少 `MODEL_API_KEY` 或 `DATABASE_PATH` 会直接停止进程并给出英文提示，不会等到第一个请求才失败。

## 配置

| 变量                        | 默认值                        | 说明                                                               |
| --------------------------- | ----------------------------- | ------------------------------------------------------------------ |
| `MODEL_API_KEY`             | 无，必填                      | 模型服务的 API Key                                                 |
| `MODEL_BASE_URL`            | `https://api.deepseek.com/v1` | 模型网关地址，必须停在版本段，客户端会自行追加 `/chat/completions` |
| `MODEL_NAME`                | `deepseek-chat`               | 模型名称                                                           |
| `DATABASE_PATH`             | 无，必填                      | SQLite 文件路径，父目录会自动创建                                  |
| `IDENTITY_TTL_HOURS`        | `24`                          | 身份有效期，单位小时，滑动过期                                     |
| `AI_TRIGGER_AFTER_MESSAGES` | `3`                           | 累计多少条人类消息后开始尝试触发 AI                                |
| `AI_TRIGGER_PROBABILITY`    | `0.6`                         | 每次触发尝试的概率                                                 |
| `AI_COOLDOWN_SECONDS`       | `10`                          | 两次触发尝试之间的冷却时间                                         |
| `HOST`                      | `0.0.0.0`                     | 监听地址                                                           |
| `PORT`                      | `3000`                        | 监听端口                                                           |

## 身份

前端生成设备密钥并保存在 localStorage，通过 `POST /api/identity` 换取 httpOnly Cookie `unison_session`。身份默认 24 小时滑动过期：任何通过鉴权的请求都会顺延过期时间。服务端每分钟清理一次过期身份，其拥有的房间、消息和成员关系会一并删除，房间内其他成员通过 SSE 收到 `room-destroyed`。

- `POST /api/identity`：用设备密钥换取会话；
- `POST /api/identity/renew`：续期当前会话；
- `DELETE /api/identity`：销毁当前身份及其数据。

## 房间与消息

- `GET /api/rooms`：当前用户已加入的房间；
- `POST /api/rooms`：创建房间；
- `GET /api/rooms/:roomId`：房间详情；
- `POST /api/rooms/:roomId/join`、`POST /api/rooms/:roomId/leave`：加入或离开房间；
- `DELETE /api/rooms/:roomId`：销毁房间；
- `GET /api/rooms/:roomId/export?format=markdown|json`：导出聊天记录；
- `GET /api/rooms/:roomId/messages?afterSequence=&limit=`：按序号增量拉取消息；
- `POST /api/rooms/:roomId/messages`：发送消息，需携带 `content` 与 `clientMessageIdentifier`，同一用户在同一房间内重复提交相同标识不会产生重复消息。

消息在房间内使用单调递增的 `sequence` 排序，客户端始终以服务端序号为准，不使用本地时钟排序。

## AI 回复

AI 回复不做流式输出。生成完成后一次性写入消息；生成失败时写入一条 `status = failed` 的英文错误消息。生成期间只广播临时事件 `ai-typing`，不落库；人类消息可以随时继续发送。每个房间同时最多一个在途生成，销毁房间或身份时会中止对应生成。

## 实时推送

`GET /api/rooms/:roomId/stream` 提供 SSE：

- 事件 `message-created`：新增消息，`id` 为消息序号；
- 事件 `ai-typing`：AI 正在生成；
- 事件 `room-destroyed`：房间被销毁。

连接支持 `afterSequence` 查询参数和 `Last-Event-ID` 请求头，建立连接后会先补齐缺失消息，再推送实时事件。服务端每 15 秒发送一次注释 keep-alive。

## 接口约定

- 除导出接口和 SSE 外，所有 JSON 接口都返回 HTTP 200，响应体为 `{ code, message, payload }`；只根据顶层 `code` 判断业务结果；
- 导出接口直接返回文件内容，并设置 `Content-Disposition`；
- SSE 接口不使用响应信封；
- 错误提示、日志和代码注释使用英文，面向用户的文档使用中文。

## 目录

```text
src/types/    数据行、请求响应与配置类型
src/repos/    SQLite 访问、模型客户端、SSE 连接池
src/core/     身份、房间、消息与 AI 调度
src/scope/    HTTP 路由、参数校验、响应包装
src/index.ts  唯一入口
```

跨层导入只使用 `@/` 别名，路由只在 `src/index.ts` 装配。

## 校验与格式化

```bash
npm run typecheck    # tsc 类型检查
npm run lint         # eslint 检查
npm run lint:fix     # 自动修复 lint 问题
npm run format       # prettier 格式化
npm run format:check # 只检查格式，不写入
```
