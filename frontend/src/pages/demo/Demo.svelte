<script lang="ts">
  import { tick } from "svelte";

  import { Button } from "$lib/components/ui/button";

  import {
    requestFault,
    requestStreamMode,
    type FaultResult,
    type StreamModeResult,
  } from "@/common/api/diagnostics-api";
  import { RESPONSE_CODE_SUCCESS } from "@/common/api/error-codes";
  import { roomConnection } from "@/common/connection/room-connection.svelte";
  import { identity } from "@/common/stores/identity.svelte";
  import { applyStreamMode } from "@/common/stores/metadata.svelte";

  type DemoState = "idle" | "running" | "interrupted";
  type BeatControl = "none" | "stop-instance" | "stream-mode";

  interface DemoBeat {
    index: number;
    title: string;
    actionText: string;
    observedText: string;
    control: BeatControl;
  }

  // The eight beats come from the 3-minute script. Only the last two carry a
  // control command; the rest are operator prompts, because the action itself
  // happens on another device.
  const demoBeats: DemoBeat[] = [
    {
      index: 1,
      title: "进房看角标",
      actionText: "设备 A 创建房间，设备 B、C、D 扫码或输入房间号加入。",
      observedText: "在线端数变为 4，同步滞后为 0。",
      control: "none",
    },
    {
      index: 2,
      title: "提问四屏逐字",
      actionText: "设备 A 在提问页发送「请用一句话解释服务端版本裁决。」。",
      observedText: "四端同时出现逐字内容，角标版本暂时不变。",
      control: "none",
    },
    {
      index: 3,
      title: "中途插话",
      actionText: "逐字未结束时，设备 B 点击打断。",
      observedText: "四端停在同一字，草稿被清空，不产生正式记录。",
      control: "none",
    },
    {
      index: 4,
      title: "两端并发共改",
      actionText: "设备 A 与设备 B 同时编辑同一条记录并保存。",
      observedText: "两端收敛到同一句，版本连续递增，无跳号。",
      control: "none",
    },
    {
      index: 5,
      title: "跨端接力",
      actionText: "设备 C 对刚才修改后的记录继续追问。",
      observedText: "提问基于最新版本，上下文连续。",
      control: "none",
    },
    {
      index: 6,
      title: "飞行模式 5—10 秒",
      actionText: "设备 D 开启飞行模式，继续操作，5—10 秒后恢复。",
      observedText: "角标变红再变绿，离线动作补齐，版本追平。",
      control: "none",
    },
    {
      index: 7,
      title: "停一个实例",
      actionText: "调用 stop-instance，停掉设备 A 所连的实例。",
      observedText: "只有设备 A 换实例号，其余三端无感，历史不丢。",
      control: "stop-instance",
    },
    {
      index: 8,
      title: "断 API 切模拟流",
      actionText: "切到 mock 流模式，设备 A 再次提问。",
      observedText: "出现降级提示，问答仍完整落库。",
      control: "stream-mode",
    },
  ];

  let currentBeatIndex: number = $state(-1);
  let demoState = $state<DemoState>("idle");
  let isExecuting: boolean = $state(false);
  let message: string = $state("");
  let targetInstanceIdentifier: string = $state("");
  const beatElements: (HTMLLIElement | undefined)[] = [];

  const activeBeat: DemoBeat | null = $derived(
    currentBeatIndex >= 0 ? (demoBeats[currentBeatIndex] ?? null) : null,
  );

  const statusText: string = $derived.by((): string => {
    if (demoState === "interrupted") {
      return "演示被打断。";
    }
    if (demoState === "running") {
      return "演示进行中。";
    }
    return "演示已就绪。";
  });

  const canAdvance: boolean = $derived(
    demoState === "running" &&
      !isExecuting &&
      currentBeatIndex >= 0 &&
      currentBeatIndex < demoBeats.length - 1,
  );

  const canReplay: boolean = $derived(
    demoState !== "idle" &&
      !isExecuting &&
      currentBeatIndex >= 0 &&
      activeBeat !== null,
  );

  // Keep the active beat inside the scrolling list; the operator should never
  // have to scroll manually while the script advances.
  $effect(() => {
    const beatIndex: number = currentBeatIndex;
    if (beatIndex < 0) {
      return;
    }
    void tick().then((): void => {
      beatElements[beatIndex]?.scrollIntoView({ block: "nearest" });
    });
  });

  // The page has no room connection, so the offline signal is the browser's own
  // network state; a failed control command is the second interruption signal.
  $effect(() => {
    function handleOffline(): void {
      if (demoState === "running") {
        demoState = "interrupted";
        message = "";
      }
    }

    function handleOnline(): void {
      if (demoState === "interrupted") {
        demoState = "running";
      }
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return (): void => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  });

  function startDemonstration(): void {
    currentBeatIndex = 0;
    demoState = "running";
    message = "";
  }

  async function executeBeatControl(beat: DemoBeat): Promise<void> {
    if (beat.control === "none") {
      message = "本拍无自动指令。";
      return;
    }

    isExecuting = true;
    message = "";
    try {
      if (beat.control === "stop-instance") {
        const faultEnvelope = await requestFault({
          instanceBaseUrl: roomConnection.instanceBaseUrl,
          endpointIdentifier: identity.endpointIdentifier,
          action: "stop-instance",
          targetInstanceIdentifier:
            targetInstanceIdentifier.trim() === ""
              ? null
              : targetInstanceIdentifier.trim(),
          targetEndpointIdentifier: null,
          concurrentRoomCount: null,
          latencyMilliseconds: null,
        });
        if (
          faultEnvelope.code !== RESPONSE_CODE_SUCCESS ||
          faultEnvelope.payload === null
        ) {
          message = faultEnvelope.message;
          return;
        }
        const faultResult: FaultResult = faultEnvelope.payload;
        message = faultResult.applied ? "" : "目标实例未停止。";
        demoState = "running";
        return;
      }

      const switchEnvelope = await requestStreamMode({
        instanceBaseUrl: roomConnection.instanceBaseUrl,
        endpointIdentifier: identity.endpointIdentifier,
        streamMode: "mock",
      });
      if (
        switchEnvelope.code !== RESPONSE_CODE_SUCCESS ||
        switchEnvelope.payload === null
      ) {
        message = switchEnvelope.message;
        return;
      }
      const switchResult: StreamModeResult = switchEnvelope.payload;
      // The global fallback banner reads the shared store, so the demo console
      // has to write the switch result there too; otherwise the eighth beat's
      // "degraded" marker never appears on this page.
      applyStreamMode(switchResult.streamMode);
      message = "已切换为模拟流。";
      demoState = "running";
    } catch {
      demoState = "interrupted";
      message = "";
    } finally {
      isExecuting = false;
    }
  }

  async function advanceBeat(): Promise<void> {
    if (!canAdvance) {
      return;
    }
    currentBeatIndex += 1;
    message = "";
    const nextBeat: DemoBeat | undefined = demoBeats[currentBeatIndex];
    if (nextBeat !== undefined && nextBeat.control !== "none") {
      await executeBeatControl(nextBeat);
    }
  }

  async function replayBeat(): Promise<void> {
    if (!canReplay || activeBeat === null) {
      return;
    }
    await executeBeatControl(activeBeat);
  }

  function handleTargetInstanceInput(event: Event): void {
    const input: EventTarget | null = event.currentTarget;
    if (input instanceof HTMLInputElement) {
      targetInstanceIdentifier = input.value;
    }
  }
</script>

<div class={["flex", "flex-col", "gap-4", "px-6", "py-8"]}>
  <p class={["text-2xl", "font-semibold", "text-primary"]}>演示编排</p>

  <p
    class={[
      "text-sm",
      demoState === "interrupted"
        ? "text-destructive"
        : "text-muted-foreground",
    ]}
  >
    {statusText}
  </p>

  <ol
    class={[
      "flex",
      "max-h-[24rem]",
      "flex-col",
      "gap-3",
      "overflow-y-auto",
      "pr-1",
    ]}
  >
    {#each demoBeats as beat, beatIndex (beat.index)}
      {@const isActive: boolean = beatIndex === currentBeatIndex}
      <li
        bind:this={beatElements[beatIndex]}
        aria-current={isActive ? "step" : undefined}
        class={[
          "flex",
          "flex-col",
          "gap-1",
          "rounded-lg",
          "border",
          "p-3",
          isActive ? "border-primary" : "border-border",
        ]}
      >
        <p
          class={[
            "text-sm",
            "font-medium",
            isActive ? "text-primary" : "text-muted-foreground",
          ]}
        >
          {beat.index}. {beat.title}
        </p>
        <p class={["text-xs", "text-muted-foreground"]}>
          动作：{beat.actionText}
        </p>
        <p class={["text-xs", "text-muted-foreground"]}>
          应观察：{beat.observedText}
        </p>
      </li>
    {/each}
  </ol>

  {#if activeBeat !== null && activeBeat.control === "stop-instance"}
    <div class={["flex", "flex-col", "gap-1"]}>
      <label class={["text-sm", "font-medium"]} for="targetInstanceInput">
        目标实例标识（留空为当前实例）
      </label>
      <input
        id="targetInstanceInput"
        type="text"
        value={targetInstanceIdentifier}
        oninput={handleTargetInstanceInput}
        class={[
          "h-10",
          "w-full",
          "rounded-lg",
          "border",
          "border-input",
          "bg-background",
          "px-3",
          "text-sm",
          "outline-none",
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
        ]}
      />
    </div>
  {/if}

  <div class={["flex", "flex-wrap", "gap-2"]}>
    <Button onclick={startDemonstration} disabled={isExecuting}>
      开始演示
    </Button>
    <Button variant="secondary" onclick={advanceBeat} disabled={!canAdvance}>
      下一拍
    </Button>
    <Button variant="outline" onclick={replayBeat} disabled={!canReplay}>
      重演本拍
    </Button>
  </div>

  {#if message !== ""}
    <p class={["text-sm", "text-muted-foreground"]}>{message}</p>
  {/if}
</div>
