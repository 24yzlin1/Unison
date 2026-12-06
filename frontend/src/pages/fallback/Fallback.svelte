<script lang="ts">
  import { Button } from "$lib/components/ui/button";

  import {
    requestStreamMode,
    type StreamModeResult,
  } from "@/common/api/diagnostics-api";
  import { RESPONSE_CODE_SUCCESS } from "@/common/api/error-codes";
  import { requestHealth } from "@/common/api/room-api";
  import { unwrapSuccessPayload } from "@/common/api/rest-client";
  import { roomConnection } from "@/common/connection/room-connection.svelte";
  import { identity } from "@/common/stores/identity.svelte";
  import {
    applyStreamMode,
    metadata,
  } from "@/common/stores/metadata.svelte";

  type PageState = "loading" | "ready" | "error";

  let pageState: PageState = $state("loading");
  let pageErrorMessage: string = $state("");
  let actionMessage: string = $state("");
  let isSwitching: boolean = $state(false);

  const instanceBaseUrl: string = $derived(roomConnection.instanceBaseUrl);
  const endpointIdentifier: string = $derived(identity.endpointIdentifier);

  // The mode itself lives in the shared store, which this page and the status
  // badge both write, so the page and the fallback banner can never disagree.
  const streamModeLabel: string = $derived(
    metadata.streamMode === "mock" ? "模拟" : "实时",
  );

  // Health is the only source of the current mode, and the shared store is the
  // only place it is kept. This probe runs once per instance; the switch action
  // refreshes it again instead of trusting the mutation response alone, because
  // a stale server reading must stay visible.
  $effect(() => {
    const currentInstanceBaseUrl: string = roomConnection.instanceBaseUrl;
    const controller: AbortController = new AbortController();
    let cancelled: boolean = false;

    pageState = "loading";
    pageErrorMessage = "";
    actionMessage = "";

    async function loadStreamMode(): Promise<void> {
      try {
        const healthEnvelope = await requestHealth(
          currentInstanceBaseUrl,
          controller.signal,
        );
        if (cancelled) {
          return;
        }
        const health = unwrapSuccessPayload(healthEnvelope);
        if (health === null) {
          pageState = "error";
          pageErrorMessage = healthEnvelope.message;
          return;
        }
        applyStreamMode(health.streamMode);
        pageState = "ready";
      } catch {
        if (cancelled) {
          return;
        }
        pageState = "error";
        pageErrorMessage = "";
      }
    }

    void loadStreamMode();

    return (): void => {
      cancelled = true;
      controller.abort();
    };
  });

  async function switchToMock(): Promise<void> {
    if (isSwitching || metadata.streamMode !== "live") {
      return;
    }
    isSwitching = true;
    actionMessage = "";
    try {
      const switchEnvelope = await requestStreamMode({
        instanceBaseUrl,
        endpointIdentifier,
        streamMode: "mock",
      });
      if (
        switchEnvelope.code !== RESPONSE_CODE_SUCCESS ||
        switchEnvelope.payload === null
      ) {
        actionMessage = switchEnvelope.message;
        return;
      }
      const switchResult: StreamModeResult = switchEnvelope.payload;
      applyStreamMode(switchResult.streamMode);
    } catch {
      actionMessage = "录像无法播放。";
      return;
    } finally {
      isSwitching = false;
    }

    // Re-read health so a server that still reports "live" is shown as live
    // rather than masked by the mutation response.
    try {
      const healthEnvelope = await requestHealth(instanceBaseUrl);
      const health = unwrapSuccessPayload(healthEnvelope);
      if (health !== null) {
        applyStreamMode(health.streamMode);
      }
    } catch {
      // Keep the mode reported by the switch response when the refresh fails.
      actionMessage = "流模式已切换，但刷新状态失败。";
    }
  }
</script>

<div class={["flex", "flex-col", "gap-4", "px-6", "py-8"]}>
  <p class={["text-2xl", "font-semibold", "text-primary"]}>录屏兜底</p>

  {#if pageState === "loading"}
    <p class={["text-sm", "text-muted-foreground"]}>正在加载流模式。</p>
  {:else if pageState === "error"}
    <p class={["text-sm", "text-destructive"]}>录像无法播放。</p>
    {#if pageErrorMessage !== ""}
      <p class={["text-sm", "text-muted-foreground"]}>{pageErrorMessage}</p>
    {/if}
  {:else}
    <p class={["text-sm", "text-muted-foreground"]}>
      当前流模式：{streamModeLabel}
    </p>

    {#if metadata.streamMode === "mock"}
      <p class={["text-sm", "text-muted-foreground"]}>
        已切换为模拟流，所有演示动作照常可跑
      </p>
    {:else}
      <div class={["flex"]}>
        <Button onclick={switchToMock} disabled={isSwitching}>切换模拟流</Button
        >
      </div>
    {/if}

    {#if actionMessage !== ""}
      <p class={["text-sm", "text-muted-foreground"]}>{actionMessage}</p>
    {/if}

    <div class={["flex", "flex-col", "items-start", "gap-1"]}>
      <Button variant="outline" disabled title="录像尚未提供。">
        播放录像
      </Button>
      <p class={["text-xs", "text-muted-foreground"]}>录像尚未提供。</p>
    </div>
  {/if}
</div>
