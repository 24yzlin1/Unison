# M4 在途接管：装配说明与收尾契约

> 归属：B3（24lywu）｜对象：`backend/src/main.ts` 的所有者（B1）、`core/generation.ts` 的所有者（B2）
> 基线：`main = 1956d82`｜本文只说明「谁把什么接到哪里」，不含任何对他人文件的改动

## 一、现状

代码已经在 `main` 上，**没有一处装配**：

| 模块 | 位置 | 现在 |
|---|---|---|
| 心跳 | `src/core/heartbeat.ts` | 无人构造，`instance_heartbeats` 无写入点 |
| 接管扫描 | `src/core/takeover.ts` | 无人构造，`in_progress` 任务永远不会被判过期 |
| 持久层 | `src/repos/heartbeat-repository.ts` | 已就绪（表与列在 `database.ts` 中已存在） |

结果：停掉一个正在生成的实例后，那条 `generation_tasks` 行会永远停在 `in_progress`，四端刷新看到的是「一直生成中」。这不是代码缺陷，是装配缺失。

## 二、`main.ts` 需要贴的两段（B1）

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
- **所有权已经改完**。钩子被调用时，库里那行的 `status` 已是 `taken_over`、`holder_instance_identifier` 已是本实例。B2 的 confirm 事务只要按「`status` 仍是 `in_progress` 或 `taken_over` 才落库」判断即可避免双写，不需要再加锁。
- **`baseVersion` 是被接管前的版本**，即收尾记录应基于的版本；不是新版本。
- **只调用一次**。抢所有权是条件 UPDATE，只有 `changes === 1` 的实例会走到钩子；其余实例记为 `lostRaceIdentifiers`。同一个任务不会再次成为候选，因为 `listExpiredGenerationTasks` 只筛 `in_progress`。
- **钩子抛错不会中断扫描**：错误会写到 stderr，其余候选照常处理。所以钩子里失败要自己保证不再抛二次错。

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

再用第二个临时入口验证「候选信息够不够写出一条完整收尾」：B 的钩子里用最小实现做收尾（取已产出的 chunk + 追加降级句、按 `baseVersion + 1` 分配版本、同一事务写 `version_log` 与 `records`、推进 `rooms.current_version`），A 中途被强杀：

```
[+10061ms instance-b] FINALIZED version=2 boundary=69 len=69 prefixKept=true boundaryMatches=true
[+13045ms instance-b] SUMMARY records=1 versionLogRows=1 roomCurrentVersion=2
```

也就是：`version = baseVersion + 1` 没有撞号，`boundary == len(content)`（B2 要求的不变量）成立，已产出文本被保留在开头，四秒后再看仍是**一条**记录——钩子只跑一次、没有双写。这段失败路径说明候选里的 `roomIdentifier` / `baseVersion` / `generationIdentifier` 三个字段足够，收尾不需要扫描器再多给任何东西。

## 六、我不做的事

- 不改 `src/main.ts`（B1 装配）。
- 不改 `src/core/generation.ts`（B2 写收尾）。
- 不改 `types/config.ts`（B1 的配置定义）。
- 不改 `repos/database.ts`：`instance_heartbeats` 表与 `generation_tasks.last_heartbeat_at` / `holder_instance_identifier` 三列在现网 schema 里都已存在，无需迁移。

以上文件如认为需要改，请各自所有者处理；需要我提供补丁片段时我另给，不直接落盘。
