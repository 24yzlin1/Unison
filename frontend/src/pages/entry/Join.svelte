<script lang="ts">
  import { push } from "svelte-spa-router";

  import { Button } from "$lib/components/ui/button";

  import { requestJoinRoom } from "@/common/api/room-api";
  import { NetworkRequestError } from "@/common/api/rest-client";
  import {
    hasMultipleInstanceCandidates,
    persistPreferredInstanceBaseUrl,
    resolveEntryInstanceBaseUrl,
  } from "@/common/config/instances";
  import { seedRoomSnapshot } from "@/common/connection/room-connection.svelte";
  import {
    ensureEndpointIdentifier,
    identity,
    persistIdentity,
  } from "@/common/stores/identity.svelte";

  let roomIdentifier: string = $state("");
  let displayName: string = $state("");
  let isSubmitting: boolean = $state(false);
  let formMessage: string = $state("");
  let canUseLocalIdentity: boolean = $state(false);

  function applyJoinedIdentity(
    endpointIdentifier: string,
    joinedRoomIdentifier: string,
    joinedDisplayName: string,
  ): void {
    identity.endpointIdentifier = endpointIdentifier;
    identity.roomIdentifier = joinedRoomIdentifier;
    identity.displayName = joinedDisplayName;
    persistIdentity();
  }

  // POST /api/rooms/join. The service issues the endpoint identifier and the
  // snapshot, so the new endpoint shows the full history before the stream
  // subscribes.
  async function joinRoom(): Promise<void> {
    const normalizedRoomIdentifier: string = roomIdentifier.trim();
    const normalizedDisplayName: string = displayName.trim();
    if (
      normalizedRoomIdentifier === "" ||
      normalizedDisplayName === "" ||
      isSubmitting
    ) {
      return;
    }

    isSubmitting = true;
    formMessage = "";
    canUseLocalIdentity = false;
    const instanceBaseUrl: string = resolveEntryInstanceBaseUrl();

    try {
      const envelope = await requestJoinRoom({
        instanceBaseUrl,
        roomIdentifier: normalizedRoomIdentifier,
        displayName: normalizedDisplayName,
      });
      if (envelope.payload === null) {
        formMessage = envelope.message;
        return;
      }
      applyJoinedIdentity(
        envelope.payload.endpointIdentifier,
        envelope.payload.roomIdentifier,
        envelope.payload.displayName,
      );
      identity.instanceIdentifier = envelope.payload.instanceIdentifier;
      persistPreferredInstanceBaseUrl(instanceBaseUrl);
      seedRoomSnapshot(envelope.payload.snapshot);
      push(`/rooms/${envelope.payload.roomIdentifier}`);
    } catch (error: unknown) {
      if (error instanceof NetworkRequestError) {
        formMessage = error.message;
        // The contract stub may not be running yet. Offer an explicit local
        // identity in development instead of failing silently.
        canUseLocalIdentity = import.meta.env.DEV;
        return;
      }
      formMessage = "房间加入失败。";
    } finally {
      isSubmitting = false;
    }
  }

  // Development only: enter with a browser local identity. The button is never
  // rendered in a production build.
  function joinWithLocalIdentity(): void {
    if (!import.meta.env.DEV) {
      return;
    }
    const normalizedRoomIdentifier: string = roomIdentifier.trim();
    const normalizedDisplayName: string = displayName.trim();
    if (normalizedRoomIdentifier === "" || normalizedDisplayName === "") {
      return;
    }
    identity.endpointIdentifier = ensureEndpointIdentifier();
    identity.roomIdentifier = normalizedRoomIdentifier;
    identity.displayName = normalizedDisplayName;
    persistIdentity();
    push(`/rooms/${normalizedRoomIdentifier}`);
  }
</script>

<div class={["flex", "flex-col", "gap-4", "px-6", "py-8"]}>
  <div class={["flex", "flex-col", "gap-2"]}>
    <label class={["text-sm", "font-medium"]} for="roomIdentifierInput">
      房间号
    </label>
    <input
      id="roomIdentifierInput"
      type="text"
      bind:value={roomIdentifier}
      placeholder="房间号"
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

  <div class={["flex", "flex-col", "gap-2"]}>
    <label class={["text-sm", "font-medium"]} for="joinDisplayNameInput">
      显示名称
    </label>
    <input
      id="joinDisplayNameInput"
      type="text"
      bind:value={displayName}
      placeholder="手机 A"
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

  {#if formMessage !== ""}
    <p class={["text-sm", "text-destructive"]}>{formMessage}</p>
  {/if}

  <Button size="lg" onclick={joinRoom} disabled={isSubmitting}>
    {isSubmitting ? "正在加入房间…" : "加入房间"}
  </Button>

  {#if canUseLocalIdentity}
    <div class={["flex", "flex-col", "gap-2"]}>
      <Button variant="secondary" onclick={joinWithLocalIdentity}>
        以演示模式继续
      </Button>
      <p class={["text-xs", "text-muted-foreground"]}>
        服务不可用。该身份保存在本浏览器内，服务恢复前房间保持离线。
      </p>
    </div>
  {/if}

  {#if hasMultipleInstanceCandidates()}
    <p class={["text-xs", "text-muted-foreground"]}>
      实例列表由 VITE_INSTANCE_URLS 配置，实例停止后重连路径会切到下一台。
    </p>
  {/if}
</div>
