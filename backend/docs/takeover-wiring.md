# M4 在途接管：装配说明与收尾契约

> 归属：B3（24lywu）｜对象：`backend/src/main.ts` 的所有者（B1）、`core/generation.ts` 的所有者（B2）
> 基线：`main = 240289c`（2026-12-08 核对；PR #8、#9 已合入）｜本文只说明「谁把什么接到哪里」，不含任何对他人文件的改动
> 2026-12-06：第三节两条口径（期望状态作为参数、版本取值）按 B2 的实测结果更正。
> 2026-12-08：PR #8 合入 `main`，装配落地；PR #9 把 `modelBaseUrl` / `modelName` 接进 scheduler。四条验收已在 `main` 上复测，见第五节末尾。

## 一、现状

装配已经在 `main` 上。PR #8（`af57b6b`）合并后，`main.ts` 第 47—63 行先构造 `InstanceHeartbeat` 并 `start()`，紧接着构造 `TakeoverScanner` 并 `start()`，`onTakenOver` 直接调 `finalizeTakenOverGeneration`；PR #9（`240289c`）另外把 `modelBaseUrl` / `modelName` 接进了 scheduler。

| 模块 | 位置 | 现在 |
|---|---|---|
| 心跳 | `src/core/heartbeat.ts` | `main.ts` 47—52 行：构造后先 `start()` |
| 接管扫描 | `src/core/takeover.ts` | `main.ts` 54—63 行：后启动，`onTakenOver` → `finalizeTakenOverGeneration` |
| 持久层 | `src/repos/heartbeat-repository.ts` | 已就绪（表与列在 `database.ts` 中已存在） |

装配之前的行为：停掉一个正在生成的实例后，那条 `generation_tasks` 行会永远停在 `in_progress`，四端刷新看到的是「一直生成中」。这不是代码缺陷，是装配缺失。

装配生效后这一条就消失；`main` 上三实例实测见第五节末尾。

## 二、`main.ts` 里的两段（已由 B1 在 PR #8 落地）

第一段，导入：

```ts
import { InstanceHeartbeat, resolveHeartbeatIntervalMilliseconds } from "@/core/heartbeat.js";
import {
  TakeoverScanner,
  resolveTakeoverLeaseMilliseconds,
  resolveTakeoverScanIntervalMilliseconds,
  type TakeoverCandidate,
} from "@/core/takeover.js";
import { finalizeTakenOverGeneration } from "@/core/generation.js"; // B2 提供，见第三节
```

第二段，在 `openDatabase()` / `initializeSchema()` 之后、`application.listen()` 之前：

```ts
  const heartbeat: InstanceHeartbeat = new InstanceHeartbeat({
    connection,
    instanceIdentifier: configuration.instanceIdentifier,
    intervalMilliseconds: resolveHeartbeatIntervalMilliseconds(),
  });
  heartbeat.start();

  const takeoverScanner: TakeoverScanner = new TakeoverScanner({
    connection,
    instanceIdentifier: configuration.instanceIdentifier,
    leaseMilliseconds: resolveTakeoverLeaseMilliseconds(),
    scanIntervalMilliseconds: resolveTakeoverScanIntervalMilliseconds(),
    onTakenOver: (candidate: TakeoverCandidate): void => {
      finalizeTakenOverGeneration(connection, candidate);
    },
  });
  takeoverScanner.start();
```

约束只有两条：

1. **心跳必须先于扫描启动**。扫描第一次执行时若本实例还没登记心跳，它可能把自己刚接手的任务再判一次过期。`start()` 会立刻打一拍，所以这一条照上面顺序写就成立。
2. **`leaseMilliseconds` 必须严格大于 `intervalMilliseconds`**。默认 2000 / 1000 留了一整拍容错；把两个数写成相等会让正常生成随机被接管。`scripts/start_all.py` 对这两个参数做了互检，`--lease-ms` 不大于 `--heartbeat-ms` 时直接拒绝启动并说明原因。

`start()` 里的定时器都调了 `unref()`，不会拖住进程退出；不需要 `stop()`，进程结束即停。

## 三、收尾钩子的契约（B2）

扫描器只做三件事：判定过期、条件更新抢所有权（`in_progress` → `taken_over` 且换 `holder_instance_identifier`）、调用 `onTakenOver`。**它不写 `records`、不写 `version_log`、不动 `boundary`**，这一条是刻意的：版本序列只能由已经承担裁决的那一层写。

所以 B2 需要导出一个同步函数，签名由 `src/core/takeover.ts` 的 `TakenOverFinalizer` 固定：

```ts
export type TakenOverFinalizer = (candidate: TakeoverCandidate) => void;

export interface TakeoverCandidate {
  generationIdentifier: string;
  roomIdentifier: string;
  previousHolderIdentifier: string;
  baseVersion: number;
  lastHeartbeatAt: string;
}
```

几个必须知道的事实：

- **必须同步**。它跑在定时器回调里，返回 Promise 会让异常逃出扫描器的 `try/catch`，错误就丢了。落库是单事务，本来就是同步的。
- **所有权已经改完，这是硬保证**。钩子被调用时，库里那行的 `status` 已是 `taken_over`、`holder_instance_identifier` 已是本实例。这条由 `claimExpiredGenerationTask` 的条件 UPDATE（`WHERE status = 'in_progress' AND holder_instance_identifier = <旧持有者>`）和紧随其后的同步调用共同保证：中间没有 `await`，全库也没有任何把 `taken_over` 改回 `in_progress` 的语句。
- **期望状态要作为参数传，不能写「是 A 或 B 就落库」**。这一点由 B2 在 2026-12-06 更正，已采纳：写成「`in_progress` 或 `taken_over` 都接受」会开出双写窗口。复活的旧持有者在 `isTaskStillRunning` 与 `confirmGeneration` 之间没有 `await`，另一进程可以在这两条同步语句之间完成接管；两方都接受 `taken_over`，就会写出两条 `answer`。正确做法是两条路径各只认一个值——正常完成与降级只接受 `in_progress`，接管收尾只接受 `taken_over`，事务用 `.immediate()` 先拿写锁再读状态。
- **`baseVersion` 是被接管前的版本**，即收尾记录应基于的版本；不是新版本。
- **只调用一次**。抢所有权是条件 UPDATE，只有 `changes === 1` 的实例会走到钩子；其余实例记为 `lostRaceIdentifiers`。同一个任务不会再次成为候选，因为 `listExpiredGenerationTasks` 只筛 `in_progress`。
- **钩子抛错不会中断扫描**：错误会写到 stderr，其余候选照常处理。所以钩子里失败要自己保证不再抛二次错。
- **收尾失败会留在 `taken_over`，扫描器不重试**。`listExpiredGenerationTasks` 只筛 `in_progress`，一行变成 `taken_over` 之后不会再成为候选。这是刻意的：两个实例反复对同一行收尾，比停在一个可见的异常状态更糟。失败原因由钩子写 stderr，`GET /generation` 能读到 `taken_over`，房间不会被锁（唯一索引只盖 `in_progress`）。
- **收尾完成后的状态是 `completed`，不是保留 `taken_over`**。一轮已经结束，`completed` 才是终态；「被接管」这件事写在回答正文的降级句里。`completed` 同样不会再被扫描器选中。

B2 未就绪时的写法（只为让 `main.ts` 先编译通过，**不建议用于演示**）：

```ts
    onTakenOver: (candidate: TakeoverCandidate): void => {
      process.stderr.write(`Taken over ${candidate.generationIdentifier}, finalizer not wired yet.\n`);
    },
```

这样四端能看到任务变 `taken_over`，但拿不到收尾记录——就是 B2 说的「生成内容凭空消失」。

## 四、两个参数

| 环境变量 | 默认 | 含义 | 谁设 |
|---|---|---|---|
| `TAKEOVER_LEASE_MILLISECONDS` | `2000` | 多久没有心跳就认定持有者已死 | `scripts/start_all.py --lease-ms`，或手动导出 |
| `TAKEOVER_SCAN_INTERVAL_MILLISECONDS` | `1000` | 每个实例多久扫一次过期任务 | 一般不用改 |
| `HEARTBEAT_INTERVAL_MILLISECONDS` | `1000` | 心跳周期，必须是 lease 的一半 | `scripts/start_all.py --heartbeat-ms` |

三个键都由 `src/core/runtime-tuning.ts` 读取，值非法时打印一行提示并退回默认值，不抛异常——口令打错不该让服务起不来。

它们刻意没有放进 `types/config.ts`：那两个文件不属于本模块，而参数只影响「多久发现」，不影响任何版本或内容。

## 五、已实测的数字

用一次性入口（跑完即删，未进仓库）起两个进程，共用一个库：

```
[+ 1018ms instance-a] tick 1: status=in_progress holder=instance-a lastBeat=...056.483Z
[+ 5025ms instance-a] tick 5: status=in_progress holder=instance-a lastBeat=...100.490Z
    （A 在 11:51:02 前后被强杀，最后一拍是 11:51:00.490）
[+ 9073ms instance-b] HOOK candidate=gen-check previousHolder=instance-a baseVersion=1
[+ 9074ms instance-b] tick 9: status=taken_over holder=instance-b
[+15060ms instance-b] exit: hookCalls=1
```

- 存活期间 `last_heartbeat_at` 每 1 秒前进一次，间隔 1.004s；
- 最后一拍之后 **2.55 秒**（一个 lease + 一拍扫描）被接管，落在「停实例 2—3 秒内」的要求内；
- 钩子**只被调用一次**，此后 7 秒内无第二次；
- 对照组：两个进程都健康、连续 20 拍（20 秒）**零次接管**（`hookCalls=0`）。

复跑方法（临时入口不进仓库，可以在本地任意位置建）：

```
ROLE=a INSTANCE_IDENTIFIER=instance-a DATABASE_PATH=./.data/check.sqlite LIFETIME_MS=60000 tsx <临时入口>
ROLE=b INSTANCE_IDENTIFIER=instance-b DATABASE_PATH=./.data/check.sqlite LIFETIME_MS=15000 tsx <临时入口>
   → 6 秒后强杀 a，观察 b 的扫描日志
```

再用第二个临时入口验证「候选信息够不够写出一条完整收尾」：B 的钩子里用最小实现做收尾（取已产出的 chunk + 追加降级句、按 `rooms.current_version + 1` 分配版本、同一事务写 `version_log` 与 `records`、推进 `rooms.current_version`），A 中途被强杀：

> 这里不能写成 `baseVersion + 1`。`baseVersion` 只是「被接管前的版本」，接管到收尾之间可能已有别的实例占掉了新版本；B2 实测竞争方占了 v2 时，收尾应取 v3。以库里当前版本为准，不是以候选里的快照为准。

```
[+10061ms instance-b] FINALIZED version=2 boundary=69 len=69 prefixKept=true boundaryMatches=true
[+13045ms instance-b] SUMMARY records=1 versionLogRows=1 roomCurrentVersion=2
```

也就是：那一次的版本取值没有撞号，`boundary == len(content)`（B2 要求的不变量）成立，已产出文本被保留在开头，四秒后再看仍是**一条**记录——钩子只跑一次、没有双写。这段失败路径说明候选里的 `roomIdentifier` / `baseVersion` / `generationIdentifier` 三个字段足够，收尾不需要扫描器再多给任何东西。

### 在 PR #8（`10f3011`）上的复验（2026-12-07）

两实例共用一库、mock 流、端口 3030 / 3031：

```
提问                        → accepted，baseVersion=1，holder=instance-3030
停 instance-3030（持有者）  → applied=true，进程退出
+ 约 2s，instance-3031 日志 → Taken-over generation closed. ... version=2 boundary=159
GET /generation            → status=completed，holder=instance-3031，startedAt 未变
snapshot                   → 1 条 question + 1 条 answer（159 字符）
```

`boundary = len(content) = 159`，`current_version = 2`，四秒后再查仍是同一条记录。同一轮四个故障动作也全部通过：延迟 305ms（注入 300）、`raise-concurrency` 首次 applied、重复 409、`endpoint-offline` 命中指定端点、`stop-instance` 只影响目标实例。

### 在 `main`（`240289c`）上的复验（2026-12-08）

三实例共用一库、mock 流、端口 3060 / 3061 / 3062，用 `scripts/start_all.py` 一键起，全程没有重启服务：

```
三个实例健康            → instance-3060 / 3061 / 3062，streamMode=mock
同一房间三端读数        → version=0 online=3 lag=0（三端完全一致）
inject-latency 300ms   → /status 实测 0.308s；清零后 0.004s
raise-concurrency ×2   → 首次 applied=true；重复 code=409
提问（3060）            → accepted，in_progress，holder=instance-3060
stop-instance 3060     → applied=true，进程退出
+ 约 2s，3062 日志      → Taken-over generation closed. version=2 boundary=165
GET /generation（3061） → status=completed，holder 换成 instance-3062
snapshot               → 1 条 question(39) + 1 条 answer(165)
再等 4 秒               → 仍为 2 条记录，没有第二条 answer
endpoint-offline       → applied=true
```

`boundary = len(content) = 165`，`current_version = 2`。接管由 3062 完成而不是 3061，是抢所有权的正常结果：两个实例同时判过期，条件 UPDATE 只有一个成功，落败方进 `lostRaceIdentifiers`，不重复收尾。

一处要注意：用 `main` 自带的 `start_all.py` 直接起三实例时，会有两个进程以 `SQLITE_READONLY` 崩溃——多个进程同时打开刚建好的库。上面这组数字是用 PR #7 修复后的脚本跑的（改成「起一个、等它健康、再起下一个」）。在 PR #7 合并前，`main` 上的这条验收不稳定。

## 六、我不做的事

- 不改 `src/main.ts`（B1 装配）。
- 不改 `src/core/generation.ts`（B2 写收尾）。
- 不改 `types/config.ts`（B1 的配置定义）。
- 不改 `repos/database.ts`：`instance_heartbeats` 表与 `generation_tasks.last_heartbeat_at` / `holder_instance_identifier` 三列在现网 schema 里都已存在，无需迁移。

以上文件如认为需要改，请各自所有者处理；需要我提供补丁片段时我另给，不直接落盘。
