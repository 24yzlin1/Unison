<script lang="ts">
  import FaultButton from "@/common/components/fault-button.svelte";
  import type { FaultResult } from "@/common/api/diagnostics-api";
  import { requestHealth } from "@/common/api/room-api";
  import { unwrapSuccessPayload } from "@/common/api/rest-client";
  import { roomConnection } from "@/common/connection/room-connection.svelte";
  import { identity } from "@/common/stores/identity.svelte";
  import RoomSectionDescription from "@/pages/rooms/components/room-section-description.svelte";

  type PageState = "loading" | "ready" | "error";

  const concurrentRoomCountMinimum: number = 1;
  const concurrentRoomCountMaximum: number = 100;
  const latencyMillisecondsMinimum: number = 0;
  const latencyMillisecondsMaximum: number = 30000;

  let pageState: PageState = $state("loading");
  let faultInjectionEnabled: boolean = $state(false);
  let pageErrorMessage: string = $state("");
  let lastResult: FaultResult | null = $state(null);
  let resultMessage: string = $state("");
  let concurrentRoomCountInput: string = $state("10");
  let latencyMillisecondsInput: string = $state("500");

  // Only an integer inside the server's accepted range may be sent; an empty
  // value disables the action instead of guessing a default on the wire.
  function parseBoundedInteger(
    text: string,
    minimum: number,
    maximum: number,
  ): number | null {
    const trimmed: string = text.trim();
    if (!/^\d+$/.test(trimmed)) {
      return null;
    }
    const parsed: number = Number.parseInt(trimmed, 10);
    if (parsed < minimum || parsed > maximum) {
      return null;
    }
    return parsed;
  }

  function describeAction(actionName: string): string {
    switch (actionName) {
      case "stop-instance":
        return "停止实例";
      case "endpoint-offline":
        return "端离线";
      case "raise-concurrency":
        return "提高并发";
      case "inject-latency":
        return "注入延迟";
      default:
        return actionName;
    }
  }

  function describeIdentifier(identifier: string | null): string {
    if (identifier === null || identifier === "") {
      return "—";
    }
    return identifier;
  }

  const instanceBaseUrl: string = $derived(roomConnection.instanceBaseUrl);
  const endpointIdentifier: string = $derived(identity.endpointIdentifier);
  const targetInstanceIdentifier: string = $derived(
    roomConnection.instanceIdentifier,
  );
  const targetEndpointIdentifier: string = $derived(
    identity.endpointIdentifier,
  );

  const concurrentRoomCount: number | null = $derived(
    parseBoundedInteger(
      concurrentRoomCountInput,
      concurrentRoomCountMinimum,
      concurrentRoomCountMaximum,
    ),
  );
  const latencyMilliseconds: number | null = $derived(
    parseBoundedInteger(
      latencyMillisecondsInput,
      latencyMillisecondsMinimum,
      latencyMillisecondsMaximum,
    ),
  );

  // The health flag is the server-side gate: when fault injection is disabled
  // the four actions stay visible but cannot be sent.
  $effect(() => {
    const currentInstanceBaseUrl: string = roomConnection.instanceBaseUrl;
    const controller: AbortController = new AbortController();
    let cancelled: boolean = false;

    pageState = "loading";
    faultInjectionEnabled = false;
    pageErrorMessage = "";

    async function loadFaultGate(): Promise<void> {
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
        faultInjectionEnabled = health.faultInjectionEnabled;
        pageState = "ready";
      } catch {
        if (cancelled) {
          return;
        }
        pageState = "error";
        pageErrorMessage = "";
      }
    }

    void loadFaultGate();

    return (): void => {
      cancelled = true;
      controller.abort();
    };
  });

  function handleResult(result: FaultResult, message: string): void {
    lastResult = result;
    resultMessage = message;
  }

  function handleBusinessError(message: string): void {
    // A duplicated action (409) or a disabled instance (400) keeps the last
    // applied state untouched; only the English message changes.
    resultMessage = message;
  }

  function handleTransportError(): void {
    resultMessage = "故障注入失败。";
  }

  function handleConcurrentRoomCountInput(event: Event): void {
    const input: EventTarget | null = event.currentTarget;
    if (input instanceof HTMLInputElement) {
      concurrentRoomCountInput = input.value;
    }
  }

  function handleLatencyMillisecondsInput(event: Event): void {
    const input: EventTarget | null = event.currentTarget;
    if (input instanceof HTMLInputElement) {
      latencyMillisecondsInput = input.value;
    }
  }

  const injectionStatusLabel: string = $derived.by((): string => {
    if (lastResult === null) {
      return "当前注入状态：无";
    }
    return `上次动作：${describeAction(lastResult.action)}；影响实例：${describeIdentifier(lastResult.affectedInstanceIdentifier)}；影响端：${describeIdentifier(lastResult.affectedEndpointIdentifier)}；已应用：${lastResult.applied ? "是" : "否"}`;
  });
</script>

<div class={["flex", "flex-col"]}>
  <RoomSectionDescription category="faults" />

  <div class={["flex", "flex-col", "gap-4", "px-6", "pb-8"]}>
    {#if pageState === "loading"}
      <p class={["text-sm", "text-muted-foreground"]}>当前无故障注入</p>
    {:else if pageState === "error"}
      <p class={["text-sm", "text-destructive"]}>故障注入失败。</p>
      {#if pageErrorMessage !== ""}
        <p class={["text-sm", "text-muted-foreground"]}>{pageErrorMessage}</p>
      {/if}
    {:else}
      <p class={["text-sm", "text-muted-foreground"]}>{injectionStatusLabel}</p>

      {#if !faultInjectionEnabled}
        <p class={["text-sm", "text-muted-foreground"]}>
          本实例未开启故障注入。
        </p>
      {/if}

      <div class={["flex", "flex-wrap", "gap-2"]}>
        <FaultButton
          action="stop-instance"
          label="停止实例"
          disabled={!faultInjectionEnabled}
          {instanceBaseUrl}
          {endpointIdentifier}
          targetInstanceIdentifier={targetInstanceIdentifier === ""
            ? null
            : targetInstanceIdentifier}
          targetEndpointIdentifier={null}
          concurrentRoomCount={null}
          latencyMilliseconds={null}
          onResult={handleResult}
          onBusinessError={handleBusinessError}
          onTransportError={handleTransportError}
        />
        <FaultButton
          action="endpoint-offline"
          label="端离线"
          disabled={!faultInjectionEnabled}
          {instanceBaseUrl}
          {endpointIdentifier}
          targetInstanceIdentifier={null}
          targetEndpointIdentifier={targetEndpointIdentifier === ""
            ? null
            : targetEndpointIdentifier}
          concurrentRoomCount={null}
          latencyMilliseconds={null}
          onResult={handleResult}
          onBusinessError={handleBusinessError}
          onTransportError={handleTransportError}
        />
      </div>

      <div class={["flex", "flex-col", "gap-2"]}>
        <label
          class={["text-sm", "font-medium"]}
          for="concurrentRoomCountInput"
        >
          房间数（1—100）
        </label>
        <div class={["flex", "flex-wrap", "items-center", "gap-2"]}>
          <input
            id="concurrentRoomCountInput"
            type="number"
            min="1"
            max="100"
            step="1"
            value={concurrentRoomCountInput}
            oninput={handleConcurrentRoomCountInput}
            disabled={!faultInjectionEnabled}
            class={[
              "h-10",
              "w-32",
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
          <FaultButton
            action="raise-concurrency"
            label="提高并发"
            disabled={!faultInjectionEnabled || concurrentRoomCount === null}
            {instanceBaseUrl}
            {endpointIdentifier}
            targetInstanceIdentifier={null}
            targetEndpointIdentifier={null}
            {concurrentRoomCount}
            latencyMilliseconds={null}
            onResult={handleResult}
            onBusinessError={handleBusinessError}
            onTransportError={handleTransportError}
          />
        </div>
      </div>

      <div class={["flex", "flex-col", "gap-2"]}>
        <label
          class={["text-sm", "font-medium"]}
          for="latencyMillisecondsInput"
        >
          延迟（0—30000 毫秒）
        </label>
        <div class={["flex", "flex-wrap", "items-center", "gap-2"]}>
          <input
            id="latencyMillisecondsInput"
            type="number"
            min="0"
            max="30000"
            step="1"
            value={latencyMillisecondsInput}
            oninput={handleLatencyMillisecondsInput}
            disabled={!faultInjectionEnabled}
            class={[
              "h-10",
              "w-32",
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
          <FaultButton
            action="inject-latency"
            label="注入延迟"
            disabled={!faultInjectionEnabled || latencyMilliseconds === null}
            {instanceBaseUrl}
            {endpointIdentifier}
            targetInstanceIdentifier={null}
            targetEndpointIdentifier={null}
            concurrentRoomCount={null}
            {latencyMilliseconds}
            onResult={handleResult}
            onBusinessError={handleBusinessError}
            onTransportError={handleTransportError}
          />
        </div>
      </div>

      {#if resultMessage !== ""}
        <p class={["text-sm", "text-muted-foreground"]}>{resultMessage}</p>
      {/if}
    {/if}
  </div>
</div>
