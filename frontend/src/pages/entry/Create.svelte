<script lang="ts">
  import { push } from "svelte-spa-router";

  import { Button } from "$lib/components/ui/button";

  import { requestCreateRoom } from "@/common/api/room-api";
  import { NetworkRequestError } from "@/common/api/rest-client";
  import {
    persistPreferredInstanceBaseUrl,
    resolveEntryInstanceBaseUrl,
  } from "@/common/config/instances";
  import { seedRoomSnapshot } from "@/common/connection/room-connection.svelte";
  import {
    ensureEndpointIdentifier,
    identity,
    persistIdentity,
  } from "@/common/stores/identity.svelte";

  let displayName: string = $state("");
  let isSubmitting: boolean = $state(false);
  let formMessage: string = $state("");
  let canUseLocalIdentity: boolean = $state(false);

  // POST /api/rooms. The service issues both the room identifier and the
  // endpoint identifier, and returns the empty initial snapshot.
  async function createRoom(): Promise<void> {
    const normalizedDisplayName: string = displayName.trim();
    if (normalizedDisplayName === "" || isSubmitting) {
      return;
    }

    isSubmitting = true;
    formMessage = "";
    canUseLocalIdentity = false;
    const instanceBaseUrl: string = resolveEntryInstanceBaseUrl();

    try {
      const envelope = await requestCreateRoom({
        instanceBaseUrl,
        displayName: normalizedDisplayName,
      });
      if (envelope.payload === null) {
        formMessage = envelope.message;
        return;
      }
      identity.endpointIdentifier = envelope.payload.endpointIdentifier;
      identity.roomIdentifier = envelope.payload.roomIdentifier;
      identity.displayName = envelope.payload.displayName;
      identity.instanceIdentifier = envelope.payload.instanceIdentifier;
      persistIdentity();
      persistPreferredInstanceBaseUrl(instanceBaseUrl);
      seedRoomSnapshot(envelope.payload.snapshot);
      push(`/rooms/${envelope.payload.roomIdentifier}`);
    } catch (error: unknown) {
      if (error instanceof NetworkRequestError) {
        formMessage = error.message;
        canUseLocalIdentity = import.meta.env.DEV;
        return;
      }
      formMessage = "房间创建失败。";
    } finally {
      isSubmitting = false;
    }
  }

  // Development only: create a local placeholder room without a service. The
  // button is never rendered in a production build.
  function createRoomWithLocalIdentity(): void {
    if (!import.meta.env.DEV) {
      return;
    }
    const normalizedDisplayName: string = displayName.trim();
    if (normalizedDisplayName === "") {
      return;
    }
    identity.endpointIdentifier = ensureEndpointIdentifier();
    identity.roomIdentifier = `local-${crypto.randomUUID().slice(0, 8)}`;
    identity.displayName = normalizedDisplayName;
    persistIdentity();
    push(`/rooms/${identity.roomIdentifier}`);
  }
</script>

<div class={["flex", "flex-col", "gap-4", "px-6", "py-8"]}>
  <div class={["flex", "flex-col", "gap-2"]}>
    <label class={["text-sm", "font-medium"]} for="displayNameInput">
      显示名称
    </label>
    <input
      id="displayNameInput"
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

  <Button size="lg" onclick={createRoom} disabled={isSubmitting}>
    {isSubmitting ? "正在创建房间…" : "创建房间"}
  </Button>

  {#if canUseLocalIdentity}
    <div class={["flex", "flex-col", "gap-2"]}>
      <Button variant="secondary" onclick={createRoomWithLocalIdentity}>
        以演示模式继续
      </Button>
      <p class={["text-xs", "text-muted-foreground"]}>
        服务不可用。房间号在本浏览器内生成，服务恢复前房间保持离线。
      </p>
    </div>
  {/if}
</div>
