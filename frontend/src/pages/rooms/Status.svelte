<script lang="ts">
  import { requestGeneration } from "@/common/api/diagnostics-api";
  import { RESPONSE_CODE_SUCCESS } from "@/common/api/error-codes";
  import type {
    FrameKind,
    GenerationStatus,
    GenerationView,
  } from "@/common/api/room-contract";
  import {
    roomConnection,
    type ConnectionPhase,
  } from "@/common/connection/room-connection.svelte";
  import { versionInbox } from "@/common/connection/version-inbox.svelte";
  import { identity } from "@/common/stores/identity.svelte";
  import { metadata } from "@/common/stores/metadata.svelte";
  import RoomSectionDescription from "@/pages/rooms/components/room-section-description.svelte";

  type PageState = "loading" | "ready" | "empty" | "error";
  type GenerationState = "loading" | "ready" | "unavailable";

  const generationStatusLabels: Record<GenerationStatus, string> = {
    in_progress: "生成中",
    completed: "已完成",
    interrupted: "已打断",
    taken_over: "已被另一实例接管，正在补齐收尾",
  };

  const frameKindLabels: Record<FrameKind, string> = {
    snapshot: "快照",
    delta: "逐字增量",
    confirm: "确认",
    interrupt: "打断",
    "edit-receipt": "编辑回执",
    status: "状态",
    echo: "回声",
  };

  const { params: routeParameters }: { params: Record<string, string> } =
    $props();

  const roomIdentifier: string = $derived(
    routeParameters["roomIdentifier"] ?? "",
  );

  // The badge owns the one-second polling. This page only reads the shared
  // metadata store and the connection phase, so it never starts a second timer.
  const connectionPhase: ConnectionPhase = $derived(roomConnection.phase);
  const endpointIdentifier: string = $derived(identity.endpointIdentifier);
  const hasReadings: boolean = $derived(metadata.instanceIdentifier !== "");

  const instanceLabel: string = $derived(
    hasReadings ? metadata.instanceIdentifier : "—",
  );
  const roundTripLabel: string = $derived(
    metadata.roundTripTimeMilliseconds === 0
      ? "—"
      : `${metadata.roundTripTimeMilliseconds.toFixed(2)} ms`,
  );
  const endpointIdentifierLabel: string = $derived(
    endpointIdentifier === "" ? "—" : endpointIdentifier,
  );
  const gapLabel: string = $derived(
    `检测 ${versionInbox.gapsDetected} 次 · 请求 ${versionInbox.backfillRequestCount} 次 · 缓冲 ${versionInbox.bufferedFrameCount} 帧`,
  );
  const lastFrameKindLabel: string = $derived(
    versionInbox.lastFrameKind === null
      ? "—"
      : frameKindLabels[versionInbox.lastFrameKind],
  );

  // A lost connection is shown as an error even though the badge keeps its last
  // readings frozen: the page must not present stale values as live status.
  const pageState: PageState = $derived.by((): PageState => {
    if (roomIdentifier === "") {
      return "error";
    }
    switch (connectionPhase) {
      case "idle":
      case "loading":
        return "loading";
      case "connected":
        return hasReadings ? "ready" : "empty";
      default:
        return "error";
    }
  });

  const errorMessage: string = $derived.by((): string => {
    if (connectionPhase === "reconnecting" || connectionPhase === "offline") {
      return "正在重连服务。";
    }
    if (roomConnection.lastError !== "") {
      return roomConnection.lastError;
    }
    if (connectionPhase === "unauthorized") {
      return "端标识缺失或已失效。";
    }
    return "";
  });

  let generationState: GenerationState = $state("loading");
  let activeGeneration: GenerationView | null = $state(null);
  let generationErrorMessage: string = $state("");

  const generationLabel: string = $derived.by((): string => {
    if (generationState === "loading") {
      return "正在加载生成任务。";
    }
    if (generationState === "unavailable") {
      return "当前生成任务不可用。";
    }
    if (activeGeneration === null) {
      return "当前无生成任务。";
    }
    return `当前生成任务：${generationStatusLabels[activeGeneration.status]}（${activeGeneration.generationIdentifier}）`;
  });

  // The generation query is a one-shot read. It waits until the endpoint is
  // attached and re-runs only when the instance or the identity changes. Until
  // GET generation ships, the 404 lands in the unavailable state and leaves the
  // five readings untouched.
  $effect(() => {
    const instanceBaseUrl: string = roomConnection.instanceBaseUrl;
    const currentEndpointIdentifier: string = identity.endpointIdentifier;
    const phase: ConnectionPhase = roomConnection.phase;
    if (
      phase !== "connected" ||
      currentEndpointIdentifier === "" ||
      roomIdentifier === ""
    ) {
      return;
    }

    const controller: AbortController = new AbortController();
    let cancelled: boolean = false;
    generationState = "loading";
    activeGeneration = null;
    generationErrorMessage = "";

    async function loadGeneration(): Promise<void> {
      try {
        const generationEnvelope = await requestGeneration({
          instanceBaseUrl,
          roomIdentifier,
          endpointIdentifier: currentEndpointIdentifier,
          signal: controller.signal,
        });
        if (cancelled) {
          return;
        }
        if (generationEnvelope.code !== RESPONSE_CODE_SUCCESS) {
          generationState = "unavailable";
          generationErrorMessage = generationEnvelope.message;
          return;
        }
        activeGeneration = generationEnvelope.payload;
        generationState = "ready";
      } catch {
        if (cancelled) {
          return;
        }
        generationState = "unavailable";
        generationErrorMessage = "";
      }
    }

    void loadGeneration();

    return (): void => {
      cancelled = true;
      controller.abort();
    };
  });
</script>

<div class={["flex", "flex-col"]}>
  <RoomSectionDescription category="status" />

  <div class={["px-6", "pb-8"]}>
    {#if pageState === "loading"}
      <p class={["py-4", "text-sm", "text-muted-foreground"]}>正在加载状态。</p>
    {:else if pageState === "error"}
      <div class={["flex", "flex-col", "gap-2", "py-4", "text-sm"]}>
        <p class={["text-destructive"]}>状态加载失败。</p>
        {#if errorMessage !== ""}
          <p class={["text-muted-foreground"]}>{errorMessage}</p>
        {/if}
      </div>
    {:else if pageState === "empty"}
      <p class={["py-4", "text-sm", "text-muted-foreground"]}>状态暂不可用。</p>
    {:else}
      <div class={["flex", "flex-col", "gap-2", "text-sm"]}>
        <p>实例标识：{instanceLabel}</p>
        <p>在线端数：{metadata.onlineEndpointCount}</p>
        <p>往返延迟：{roundTripLabel}</p>
        <p>当前版本：{metadata.currentVersion}</p>
        <p>同步落后：{metadata.syncLagVersions}</p>
      </div>

      <div class={["mt-6", "flex", "flex-col", "gap-2", "text-sm"]}>
        <p>端标识：{endpointIdentifierLabel}</p>
        <div class={["flex", "flex-col", "gap-1"]}>
          <p>{generationLabel}</p>
          {#if generationState === "unavailable" && generationErrorMessage !== ""}
            <p class={["text-destructive"]}>{generationErrorMessage}</p>
          {/if}
        </div>
        <p>跳号补拉：{gapLabel}</p>
        {#if versionInbox.lastError !== ""}
          <p class={["text-destructive"]}>
            补拉提示：{versionInbox.lastError}
          </p>
        {/if}
        <!-- The last frame kind comes from the version inbox, which owns the
             frame-level reading. It stays out of the shared metadata store,
             because the per-second polling reads the status endpoint and never
             sees a frame. -->
        <p>最近一次帧类别：{lastFrameKindLabel}</p>
      </div>
    {/if}
  </div>
</div>
