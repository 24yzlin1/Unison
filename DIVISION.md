# Unison・P2 阶段交互优先 TODO 清单 (A–F)

> `[x]` 已完成，`[ ]` 待做；演示路径上的空按钮优先于任何测试 / 文档
> 核对时间：2026-12-12，基于 `main` 分支工作树；口径：只有端到端可用才打勾，只有表结构 / 类型 / 页面骨架一律不算
> 当前事实：后端仍是 N1 单实例房间基线；私聊、智能体、成员管理、摘要只有表和类型；前端三线页面与抽屉版式已就位，写操作多为 TODO 桩

## 0. 已完成基线

- [x] 设备密钥身份、httpOnly Cookie、滑动过期与过期身份清理
- [x] 房间 CRUD、加入 / 退出 / 销毁 / 导出
- [x] 房间消息发送与增量拉取，服务端分配房间内单调 `sequence`
- [x] `clientMessageIdentifier` 发送幂等：同一用户同一房间重复提交不重复入库
- [x] SSE 单实例推送：`message-created` / `ai-typing` / `member-joined` / `member-left` / `room-destroyed`
- [x] SSE 支持 `afterSequence` 与 `Last-Event-ID` 回放，建连时先补洞再推实时事件
- [x] 非流式 AI 回复：阈值 + 概率 + 冷却；失败落 `failed` 消息，生成期间只广播 `ai-typing`
- [x] 数据库 schema v2：`agents` / `room_agents` / `conversations` / `conversation_messages` / `agent_messages` / `room_summaries` 与 `messages.sender_agent_id`
- [x] 前端公共聊天页抽离：`ChatPage` / `ChatMessageList` / `ChatComposer` / `message-grouping`
- [x] 房间 / 私聊 / 智能体三域页面、菜单与路由注册
- [x] 前端 P2 API 与类型层：房间成员、房间摘要、会话、智能体、三线消息与 SSE 封装
- [x] 列表页、创建抽屉、房间详情抽屉、房间管理页的版式与交互壳
- [x] 合并门槛：`backend npm run typecheck` 与 `frontend npm run check` 均零错误 (2026-12-12 实测)

## 1. 硬规则

- [ ] 演示路径上不允许假按钮、空函数、TODO 占位
- [x] 所有接口沿用 `{ code, message, payload }` 信封与 httpOnly Cookie 会话
- [x] 消息由服务端分配序号定序，禁止客户端时间戳比较
- [ ] 所有推送带 `sequenceNumber` 与 `traceId`
- [ ] 发送确认语义是「已入可回放日志」，读模型物化状态用 `pendingPersist`，不阻塞发送
- [ ] 三线 (房间 / 私聊 / 智能体) 共用一套聊天布局、连接层与错误提示，不 fork 第二套
- [x] 页面保持 `max-w-*` + `mx-auto`，滚动只用原生 `overflow`，不引入 ScrollArea
- [x] 界面文案中文；代码注释、日志、后端异常英文；文档中文
- [x] 字段完整语义命名，禁止 `idx` / `cnt` 等缩写；`Id` 后缀沿用项目既有命名
- [ ] 跨实例锁必须带 `expiresAt`，禁止无限期持有；不引入 Redis、消息队列等外部中间件
- [ ] 一个文件只有一个 owner，其他人只调用、不 fork
- [x] 合并前 `npm run typecheck` / `npm run check` 零错误

## 2. 演示路径断点 (先修这一节)

- [ ] 房间聊天页右上角详情面板图标按钮 (D)
- [ ] 私聊 / 智能体聊天页显示真实对方名称与右上角详情入口 (D)
- [ ] 私聊列表挂载时 `listConversations` 并渲染真实数据 (E)
- [ ] 「发起私聊」抽屉调用 `createConversation` 并跳转 (E)
- [ ] 私聊聊天页加载详情 / 历史 / SSE，发送消息 (D)
- [ ] 智能体列表挂载时 `listAgents` 并渲染真实数据 (E)
- [ ] 「创建智能体」抽屉调用 `createAgent` 并刷新列表 (E)
- [ ] 智能体单聊加载详情 / 历史 / SSE，发送消息 (D)
- [ ] 房间管理页「添加成员」调用 `POST /rooms/:roomId/members`(E + C)
- [ ] 房间管理页「移出成员」调用 `DELETE /rooms/:roomId/members/:memberKind/:memberId`(E + C)
- [ ] 房间管理页摘要 Tab 读取 `GET /rooms/:roomId/summary` 与重新生成 (E + C)
- [ ] 用户抽屉「修改名称」按钮接入 `updateIdentityName` (当前无 onclick)
- [ ] 房间详情抽屉「管理」仅主人可见；普通成员只保留退出房间
- [ ] 私聊 / 智能体列表的「已失效」过滤接真实数据 (E)

## 3. 共享文件 owner

| 文件                                                                                                                                                    | Owner            | 规则                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | --------------------------- |
| `backend/src/types/message.ts`、`repos/database.ts`、`repos/stream-hub.ts`、`core/message-service.ts`、`scope/message-router.ts`、`scope/stream-router.ts` | B                | 消息通道契约与实现唯一 owner           |
| `backend/src/types/conversation.ts`、会话 repository /service/router                                                                                     | B                | 私聊域                         |
| `backend/src/types/agent.ts`、智能体 repository /service/router                                                                                           | A                | 智能体域                        |
| `backend/src/types/room.ts`、`repos/room-repository.ts`、`core/room-service.ts`、`scope/room-router.ts`                                                  | C                | 房间权限、成员管理、摘要                |
| `backend/src/index.ts`、`scope/common.ts`                                                                                                              | B                | 路由装配与响应信封；其他人不改             |
| `backend/src/types/config.ts`、`repos/model-client.ts`                                                                                                 | A                | 模型调用与配置；prompt 拼装在此层落地      |
| `frontend/src/common/components/chat/**`                                                                                                              | D                | 三线只复用，不另写第二套                |
| `frontend/src/pages/rooms/Room.svelte`、`pages/conversations/Conversation.svelte`、`pages/agents/AgentChat.svelte`                                      | D                | 聊天页接线                       |
| `frontend/src/pages/rooms/Rooms.svelte`、`RoomManage.svelte`、`pages/conversations/Conversations.svelte`、`pages/agents/Agents.svelte`                   | E                | 列表页与管理页                     |
| `frontend/src/common/api/endpoints.ts`、`types.ts`、`index.ts`                                                                                          | B (字段契约)/ D (接入) | 字段先冻结再改，避免三线各写一套            |
| `frontend/src/common/stores/**`                                                                                                                       | E                | 房间 / 列表相关 store；identity 不动 |
| `frontend/src/App.svelte`                                                                                                                             | E                | 路由与菜单；其他人不改                 |
| `docs/p2/**`、`backend/README.md`、`frontend/README.md`、`.env.example`                                                                                  | F                | 文档唯一 owner                  |

## 4. A — 后端・智能体域

数据模型：

- [x] `agents` 表：归属用户、名字、人设、回复频率、软删除
- [x] `room_agents` 房间 - 智能体成员关系表
- [x] `AgentRow` / `AgentView` / 智能体消息视图与类型

接口：

- [ ] `POST /api/agents` 创建智能体 (name、persona、replyFrequency)
- [ ] `GET /api/agents` 当前用户的智能体列表
- [ ] `GET /api/agents/:agentId` 智能体详情
- [ ] `DELETE /api/agents/:agentId` 软删除
- [ ] `GET/POST /api/agents/:agentId/messages` 智能体单聊历史与发送
- [ ] `GET /api/agents/:agentId/stream` 智能体单聊 SSE (`message-created` / `ai-typing`)
- [ ] 拉群校验：仅允许房间主人拉入自己的智能体，非主人返回 403

发言调度与 prompt：

- [ ] 群聊发言调度：按 `replyFrequency` 加权随机 + 轮转补偿
- [ ] 频率相同时的选择算法与计数衰减，避免单个智能体垄断
- [ ] 人设拼进系统提示词，与房间上下文、消息历史合并
- [ ] 智能体回复与 AI 回复共用按房间在途生成锁
- [ ] 智能体回复挂同一 `sequenceNumber` 轴并带 `inReplyTo`

验收：

- [ ] 同频智能体发言分布无明显垄断
- [ ] 非主人的智能体无法被拉入房间
- [ ] 重放后 AI / 智能体回复与触发消息的因果关系不倒挂

## 5. B — 后端・私聊域 + 消息通道

数据模型：

- [x] `conversations` 表 (双方用户、失效时间) 与「同一对用户仅一个有效会话」唯一索引
- [x] `conversation_messages` 表 (含 `sequence`、发送幂等键)
- [x] `conversationChannelKey` 与 StreamHub 通用频道广播接口

接口：

- [ ] `POST /api/conversations` 创建私聊 (传对方用户 ID，幂等)
- [ ] `GET /api/conversations` 会话列表 (含可用 / 失效、最后一条、未读)
- [ ] `GET /api/conversations/:conversationId` 会话详情
- [ ] `POST /api/conversations/:conversationId/leave` 退出 / 作废会话
- [ ] `GET/POST /api/conversations/:conversationId/messages` 会话历史与发送
- [ ] `GET /api/conversations/:conversationId/stream` 会话 SSE (`message-created` / `conversation-invalidated`)
- [ ] 身份过期时先作废会话再清理用户，历史保留

消息通道：

- [x] 房间消息日志可回放：`messages.sequence` + `UNIQUE(room_id, sequence)`
- [x] `clientMessageIdentifier` 发送去重
- [x] SSE 重连支持 `Last-Event-ID`，并按 `afterSequence` 补洞
- [ ] 字段冻结：`sequence` → `sequenceNumber`，新增 `clientMessageId` / `inReplyTo` / `traceId` / `pendingPersist`
- [ ] 三线共用一份可回放日志 (当前三张消息表各自独立)
- [ ] 每成员 `lastSeenSequenceNumber` 游标，多端取最大值合并
- [ ] `PUT /rooms/:roomId/cursor` 与 `PUT /conversations/:conversationId/cursor`
- [ ] `after` 与 `Last-Event-ID` 统一为同一回放游标 (当前查询参数叫 `afterSequence`)
- [ ] 广播先于读模型物化：日志取号 → 立即扇出 → 异步物化 → 对账
- [ ] 物化待办表与「已广播未物化」积压监控
- [ ] 数据库不可用时本地暂存，禁止无序号广播
- [ ] 慢消费者缓冲上限，超限降级为离线回放
- [ ] 同一发送者的消息先进先出
- [ ] 数据库共享在线连接注册表与 presence 租约 (`expiresAt` 心跳续约)
- [ ] presence 租约过期只切投递路径 (转离线回放)，不改变成员关系
- [ ] 只有主动退出 / 被移出才广播 `member-left`，租约过期不广播
- [ ] 按房间 / 会话租约锁替换进程内 `activeGenerations`(`lockType` / `holderGatewayId` / `expiresAt`)
- [ ] 单写者路由：按 `conversationId` 哈希到固定网关实例
- [ ] 网关无状态化与网关间内部转发 (只传唤醒与位点，不传正文)
- [ ] 投递去重：`connectionId + after` 达到展示层 effectively-once
- [ ] 每个事件带 `sequenceNumber` 与 `traceId`

验收：

- [ ] 断网重连后序号连续、不重不丢
- [ ] 多端登录游标取最大值，不互相覆盖
- [ ] 并发抢锁无重复生成、无死锁；锁超时可接管
- [ ] 故障注入后无「已广播未物化」残留、无无序号推送

## 6. C — 后端・房间权限与成员管理

- [x] 只有主人能销毁房间，其他人返回 403
- [x] 普通成员可以退出房间；主人不能退出，只能销毁
- [x] 退出后广播 `member-left`，消息保留
- [ ] `POST /api/rooms/:roomId/members` 主人添加成员 (userId 或 agentId)
- [ ] `DELETE /api/rooms/:roomId/members/:memberKind/:memberId` 主人移出成员
- [ ] 添加 / 移出仅主人可操作，非主人返回 403
- [ ] 成员列表与成员数合并人与智能体 (当前只统计人类)
- [ ] 被移出成员实时收到 `member-left`
- [ ] `GET /api/rooms/:roomId/summary` 读取 AI 生成的房间摘要
- [ ] `POST /api/rooms/:roomId/summary` 触发 AI 重新生成摘要 (仅主人)
- [ ] 摘要系统提示词与 prompt；生成频率可配置
- [ ] 摘要生成复用按房间在途生成锁
- [ ] 摘要是日志派生的读模型，可重放重建，生成新版本不改原消息
- [ ] 越权操作全部返回 403 的自动化验收

## 7. D — 前端・公共聊天页面抽取

- [x] `common/components/chat/`：`ChatPage` / `ChatMessageList` / `ChatComposer` / `message-grouping`
- [x] 消息分组、气泡、AI 输入中提示、输入区、高度与页脚逻辑收进公共组件
- [x] 房间聊天页改为薄壳：取数 + SSE 映射 + 标题
- [x] 私聊 / 智能体聊天页已复用同一布局 (目前是空壳)
- [x] 报错统一走 shadcn toast；加载只留 TODO 注释，不做空状态
- [ ] 三线聊天页头部统一：左侧名称、右侧详情图标按钮 (当前无详情按钮)
- [ ] 私聊聊天页：校验 id、加载详情 / 历史、连接 SSE、发送消息
- [ ] 智能体聊天页：校验 id、加载详情 / 历史、连接 SSE、发送消息
- [ ] 乐观发送：先以 `clientMessageId` 出待确认气泡，确认后替换为 `sequenceNumber`
- [ ] 重连补洞：从最后确认序号恢复，丢掉重连边界的重复消息
- [ ] 慢消费者 / 连接中断降级提示统一走公共组件
- [ ] 三线聊天页布局逐像素一致验收

## 8. E — 前端・列表页与管理页

- [x] 房间列表四 Tab：全部 / 我创建的 / 我加入的 / 已失效，本地过滤逻辑正确
- [x] 房间列表创建 / 加入抽屉：输入房间号加入、输入名称创建
- [x] 房间详情抽屉：房间号复制、创建时间、成员数、状态
- [x] 房间详情抽屉底部「进入房间」改为「管理」
- [x] 私聊列表三 Tab：全部 / 可用 / 已失效 (版式)
- [x] 私聊「添加」抽屉：输入对方用户 ID
- [x] 智能体列表单 Tab，默认头像为 robot 图标
- [x] 智能体「创建」抽屉：名字、人设、回复频率
- [x] 房间管理页：成员管理 / 摘要两个 Tab
- [x] 成员管理 Tab：成员行 + 移出图标按钮；主人可见添加图标按钮与抽屉
- [x] 添加成员抽屉支持用户 / 智能体两个 Tab
- [x] 摘要 Tab：内容、生成时间、重新生成按钮 (版式)
- [ ] 房间列表预览与未读数改取 `lastSequenceNumber` / `unreadCount`
- [ ] 私聊列表挂载 `listConversations`，填充真实数据与失效态
- [ ] 私聊创建调用 `createConversation` 并跳转
- [ ] 智能体列表挂载 `listAgents`，填充真实数据
- [ ] 智能体创建调用 `createAgent`，关闭抽屉并刷新列表
- [ ] 添加成员调用 `addRoomMember`，刷新成员列表
- [ ] 移出成员调用 `removeRoomMember`，成功后移除该行
- [ ] 摘要读取与 `regenerateRoomSummary` 接通
- [ ] 「管理」入口仅主人可见；普通成员只保留退出房间
- [ ] 多端已读游标不互相覆盖 (依赖 B 的游标接口)
- [ ] 三个列表页 Tab 过滤针对真实数据验收

## 9. F — 前端校对与测试 / 文档杂项

页面校对：

- [ ] 逐页对照 P2 参考版式校对：Tab、抽屉、头像、按钮位置、滚动与固定高度
- [ ] 确认无内联红色报错、无空状态、加载只有 TODO 注释
- [ ] 确认演示路径无空按钮

冒烟测试：

- [ ] 创建房间 → 拉人 / 拉智能体 → 聊天 → AI 发言 → 移出 / 退出 → 销毁
- [ ] 私聊全流程：创建 → 收发 → 作废 → 已失效
- [ ] 智能体全流程：创建 → 单聊 → 拉群 → 按频率发言

故障注入：

- [ ] 并发双发、断网重连、强制终止网关、数据库写延迟 / 短暂不可用
- [ ] 多端同时在线、网关间转发丢包、并发抢锁冲突、租约锁超时接管、AI 生成期间重连
- [ ] 统一断言：`sequenceNumber` 连续、不重不丢、跨端顺序一致、无无序号推送

prompt 测试：

- [ ] AI 摘要生成频率、系统提示词与 prompt 效果对比记录
- [ ] token 消耗与生成耗时记录，并回派调整

文档与交付：

- [ ] 后端 / 前端 README 更新到 P2 (三线接口、3.5 字段约定、3.6 通道语义)
- [x] `.env.example` 存在且与当前配置一致
- [ ] 恢复 / 更新 `docs/p2/01_P2接口契约.md` (当前被删除，代码 TODO 仍在引用)
- [ ] 联调环境数据种子脚本 (如需要)
- [ ] 会议纪要与进度看板
- [ ] 打包检查：无真实 Key、无演示数据残留、`.env.example` 齐全

## 10. 优先级

- [x] P0：N1 房间基线 + 三线页面骨架 + 前端 API 类型层
- [ ] P0：B 私聊接口与消息主体 (否则私聊全链路为空)
- [ ] P0：A 智能体 CRUD + 拉群校验 (否则智能体全链路为空)
- [ ] P0：C 成员管理接口 + 权限收敛 (否则管理页空按钮)
- [ ] P0：D 私聊 / 智能体聊天页接线 + 三线详情入口
- [ ] P0：E 三个列表页真实数据 + 创建 / 添加 / 移出 / 摘要接通
- [ ] P1：B 字段冻结、游标与未读数、乐观发送
- [ ] P1：C 房间摘要生成
- [ ] P1：A 发言调度算法 + prompt 拼装
- [ ] P1：D 重连补洞与慢消费者降级
- [ ] P2：B presence 租约、租约锁、跨实例扇出与故障降级
- [ ] P2：F 冒烟、故障注入、文档、打包

## 11. 唯一演示路径

```text
创建房间 → 加入房间 → 房间聊天 + AI 回复
→ 房间管理 → 添加成员 / 智能体 → 生成摘要
→ 私聊创建 → 私聊收发 → 作废后进入已失效
→ 创建智能体 → 智能体单聊 → 拉入群聊并按频率发言
→ 断网重连 / 多端登录后序号连续、不重不丢
```

这条路径上任何一步是空的，优先修那一步；测试、覆盖率、跑分全部靠后

## 12. 核对口径

- 只有端到端可用的行为才打 `[x]`；只有表结构、类型、页面骨架、TODO 注释的打 `[ ]`
- 本次核对基于 `main` 分支工作树 (2026-12-12)；`backend npm run typecheck` 与 `frontend npm run check` 均为零错误
- 未合并分支 (B1 / B3 /  `refactor/group-chat`) 均落后于 `main`，未计入进度
