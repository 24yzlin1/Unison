<script lang="ts">
  import { onMount } from "svelte";

  import { requestRoomMembers, type MemberView } from "@/common/api/room-api";
  import MemberChip from "@/common/components/member-chip.svelte";
  import { readPreferredInstanceBaseUrl } from "@/common/config/instances";
  import { identity } from "@/common/stores/identity.svelte";
  import { metadata } from "@/common/stores/metadata.svelte";
  import RoomSectionDescription from "@/pages/rooms/components/room-section-description.svelte";

  const { params: routeParameters }: { params: Record<string, string> } =
    $props();

  const roomIdentifier: string = $derived(
    routeParameters["roomIdentifier"] ?? "",
  );

  const onlineCount = $derived(metadata.onlineEndpointCount);
  const connectedInstance = $derived(metadata.instanceIdentifier);

  let members: MemberView[] = $state([]);
  let phase: "loading" | "ready" | "error" = $state("loading");
  let errorMessage: string = $state("");

  // GET members once per visit. Members stay visible while offline, so the
  // page keeps the full list instead of filtering stale entries out.
  onMount(async (): Promise<void> => {
    if (roomIdentifier === "" || identity.endpointIdentifier === "") {
      phase = "error";
      errorMessage = "端标识缺失或已失效。";
      return;
    }
    try {
      const envelope = await requestRoomMembers({
        instanceBaseUrl: readPreferredInstanceBaseUrl(),
        roomIdentifier,
        endpointIdentifier: identity.endpointIdentifier,
      });
      if (envelope.payload === null) {
        phase = "error";
        errorMessage = envelope.message;
        return;
      }
      members = envelope.payload.items;
      phase = "ready";
    } catch (error: unknown) {
      phase = "error";
      errorMessage = error instanceof Error ? error.message : "";
    }
  });
</script>

<div class={["flex", "flex-col"]}>
  <RoomSectionDescription category="members" />

  <div class={["px-6", "pb-8"]}>
    <p class={["text-sm", "text-muted-foreground"]}>
      在线 {onlineCount} 端 · 实例 {connectedInstance === ""
        ? "未知"
        : connectedInstance}
    </p>

    {#if phase === "loading"}
      <p class={["py-4", "text-sm", "text-muted-foreground"]}>正在加载成员。</p>
    {:else if phase === "error"}
      <p class={["py-4", "text-sm", "text-destructive"]}>
        {errorMessage === "" ? "成员加载失败。" : errorMessage}
      </p>
    {:else if members.length === 0}
      <p class={["py-4", "text-sm", "text-muted-foreground"]}>
        暂无其他在线端。
      </p>
    {:else}
      <div class={["flex", "flex-col", "divide-y", "divide-border"]}>
        {#each members as member (member.endpointIdentifier)}
          <MemberChip {member} />
        {/each}
      </div>
    {/if}
  </div>
</div>
