<script lang="ts">
  import { push } from "svelte-spa-router";

  import { Button } from "$lib/components/ui/button";

  import type { HealthResult, StreamMode } from "@/common/api/room-contract";
  import { requestHealth } from "@/common/api/room-api";
  import { unwrapSuccessPayload } from "@/common/api/rest-client";
  import { describeInstanceBaseUrl } from "@/common/config/instances";
  import { roomConnection } from "@/common/connection/room-connection.svelte";
  import { clearIdentity, identity } from "@/common/stores/identity.svelte";

  type SettingsState = "loading" | "ready" | "error";

  let confirmClearIdentity: boolean = $state(false);
  let settingsState: SettingsState = $state("loading");
  let health: HealthResult | null = $state(null);
  let errorMessage: string = $state("");

  const endpointLabel: string = $derived(
    identity.endpointIdentifier === "" ? "无" : identity.endpointIdentifier,
  );

  const instanceAddressLabel: string = $derived(
    describeInstanceBaseUrl(roomConnection.instanceBaseUrl),
  );

  // An empty base URL means the page origin is the instance, which is a
  // runtime choice; a non-empty URL comes from the VITE_INSTANCE_URLS list.
  const instanceAddressSource: string = $derived(
    roomConnection.instanceBaseUrl === ""
      ? "运行时覆盖（同源 / Vite 代理）"
      : "来自 .env（VITE_INSTANCE_URLS）",
  );

  const instanceIdentifierLabel: string = $derived.by((): string => {
    if (health === null || health.instanceIdentifier === "") {
      return "—";
    }
    return health.instanceIdentifier;
  });

  function describeStreamMode(streamMode: StreamMode): string {
    return streamMode === "mock" ? "模拟（mock）" : "实时（live）";
  }

  const streamModeLabel: string = $derived.by((): string => {
    if (health === null) {
      return "—";
    }
    return describeStreamMode(health.streamMode);
  });

  // One health probe per instance. The settings page never starts a timer; the
  // instance address can change while the page is open, so the effect restarts.
  $effect(() => {
    const instanceBaseUrl: string = roomConnection.instanceBaseUrl;
    const controller: AbortController = new AbortController();
    let cancelled: boolean = false;

    settingsState = "loading";
    health = null;
    errorMessage = "";

    async function loadHealth(): Promise<void> {
      try {
        const healthEnvelope = await requestHealth(
          instanceBaseUrl,
          controller.signal,
        );
        if (cancelled) {
          return;
        }
        const payload: HealthResult | null =
          unwrapSuccessPayload(healthEnvelope);
        if (payload === null) {
          settingsState = "error";
          errorMessage = healthEnvelope.message;
          return;
        }
        health = payload;
        settingsState = "ready";
      } catch (error: unknown) {
        if (cancelled) {
          return;
        }
        settingsState = "error";
        errorMessage = error instanceof Error ? error.message : "";
      }
    }

    void loadHealth();

    return (): void => {
      cancelled = true;
      controller.abort();
    };
  });

  // Two-step confirmation before clearing local data.
  function clearEndpointIdentity(): void {
    if (!confirmClearIdentity) {
      confirmClearIdentity = true;
      return;
    }
    clearIdentity();
    confirmClearIdentity = false;
    push("/rooms/join");
  }
</script>

<div class={["flex", "flex-col", "gap-4", "px-6", "py-8"]}>
  <p class={["text-2xl", "font-semibold", "text-primary"]}>演示设置</p>

  {#if settingsState === "loading"}
    <p class={["text-sm", "text-muted-foreground"]}>正在加载设置。</p>
  {:else if settingsState === "error"}
    <div class={["flex", "flex-col", "gap-2"]}>
      <p class={["text-sm", "text-destructive"]}>设置加载失败。</p>
      {#if errorMessage !== ""}
        <p class={["text-sm", "text-muted-foreground"]}>{errorMessage}</p>
      {/if}
    </div>
  {:else}
    <div class={["flex", "flex-col", "gap-3", "text-sm"]}>
      <div class={["flex", "flex-col", "gap-1"]}>
        <p>端标识：{endpointLabel}</p>
        <p class={["text-xs", "text-muted-foreground"]}>
          来源：运行时覆盖（localStorage）
        </p>
      </div>
      <div class={["flex", "flex-col", "gap-1"]}>
        <p>实例地址：{instanceAddressLabel}</p>
        <p class={["text-xs", "text-muted-foreground"]}>
          来源：{instanceAddressSource}
        </p>
      </div>
      <div class={["flex", "flex-col", "gap-1"]}>
        <p>实例标识：{instanceIdentifierLabel}</p>
        <p class={["text-xs", "text-muted-foreground"]}>
          来源：运行时覆盖（服务端 health）
        </p>
      </div>
      <div class={["flex", "flex-col", "gap-1"]}>
        <p>流模式：{streamModeLabel}</p>
        <p class={["text-xs", "text-muted-foreground"]}>
          来源：运行时覆盖（服务端 health）
        </p>
      </div>
    </div>
  {/if}

  <Button variant="destructive" onclick={clearEndpointIdentity}>
    {confirmClearIdentity ? "再次点击确认清空" : "清空本地标识"}
  </Button>
</div>
