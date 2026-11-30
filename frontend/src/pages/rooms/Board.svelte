<script lang="ts">
  import { push } from "svelte-spa-router";

  import { Button } from "$lib/components/ui/button";

  import {
    canSwitchInstance,
    reconnectNow,
    roomConnection,
    switchToNextInstance,
  } from "@/common/connection/roomConnection.svelte";
  import { versionInbox } from "@/common/connection/versionInbox.svelte";
  import { draft } from "@/common/stores/draft.svelte";
  import { history } from "@/common/stores/history.svelte";
  import RoomSectionDescription from "@/pages/rooms/components/RoomSectionDescription.svelte";

  const { params: routeParameters }: { params: Record<string, string> } =
    $props();

  const roomIdentifier: string = $derived(
    routeParameters["roomIdentifier"] ?? "",
  );

  // The temporary layer renders either the live text or the frozen boundary
  // preview. Confirmed records are never mixed into this value.
  const displayedDraftText: string = $derived(
    draft.interrupted ? draft.interruptedText : draft.pendingText,
  );

  const draftLabel: string = $derived.by((): string => {
    if (draft.interrupted) {
      return `生成已打断，预览停在边界 ${draft.boundary}，不会进入正式记录。`;
    }
    if (draft.generationActive) {
      return `正在从版本 ${draft.baseVersion} 开始流式输出，这段文字是临时的。`;
    }
    return "暂无实时草稿。";
  });

  // Backend failures keep the message returned by the service in English.
  const connectionLabel: string = $derived.by((): string => {
    switch (roomConnection.phase) {
      case "connected":
        return roomConnection.instanceIdentifier === ""
          ? "已连接服务。"
          : `已连接实例 ${roomConnection.instanceIdentifier}。`;
      case "loading":
        return "正在加载房间快照。";
      case "reconnecting":
        return "正在重连服务。";
      case "offline":
        return "连接已断开，操作已在本地排队。";
      case "unauthorized":
        return "端标识缺失或已失效。";
      case "failed":
        return roomConnection.lastError === ""
          ? "房间加载失败。"
          : roomConnection.lastError;
      default:
        return "正在连接服务。";
    }
  });

  function openAskPage(): void {
    push(`/rooms/${roomIdentifier}/ask`);
  }

  function openHistoryPage(): void {
    push(`/rooms/${roomIdentifier}/history`);
  }

  function openMembersPage(): void {
    push(`/rooms/${roomIdentifier}/members`);
  }
</script>

<div class={["flex", "flex-col", "gap-6", "pb-8"]}>
  <RoomSectionDescription category="board" />

  <div class={["flex", "flex-col", "gap-2", "px-6"]}>
    <p class={["text-sm", "text-muted-foreground"]}>房间 {roomIdentifier}</p>
    <p
      class={[
        "text-sm",
        roomConnection.phase === "connected"
          ? "text-muted-foreground"
          : "text-destructive",
      ]}
    >
      {connectionLabel}
    </p>

    {#if roomConnection.phase !== "connected"}
      <div class={["flex", "gap-2"]}>
        <Button variant="secondary" size="sm" onclick={reconnectNow}>
          重连
        </Button>
        {#if canSwitchInstance()}
          <Button variant="secondary" size="sm" onclick={switchToNextInstance}>
            切换实例
          </Button>
        {/if}
      </div>
    {/if}

    {#if versionInbox.backfillActive}
      <p class={["text-xs", "text-muted-foreground"]}>
        检测到版本缺口，已请求缺失帧。（{versionInbox.lastBackfillFromVersion}–{versionInbox.lastBackfillToVersion}）
      </p>
    {:else if versionInbox.lastError !== ""}
      <p class={["text-xs", "text-destructive"]}>
        {versionInbox.lastError}
      </p>
    {/if}
  </div>

  <section class={["flex", "flex-col", "gap-2", "px-6"]}>
    <div class={["flex", "items-baseline", "justify-between"]}>
      <h2 class={["text-sm", "font-medium"]}>草稿</h2>
      <span class={["text-xs", "text-muted-foreground"]}>临时</span>
    </div>
    <p class={["text-xs", "text-muted-foreground"]}>{draftLabel}</p>
    <p class={["min-h-16", "whitespace-pre-wrap", "text-sm"]}>
      {displayedDraftText}
    </p>
  </section>

  <section class={["flex", "flex-col", "gap-2", "px-6"]}>
    <div class={["flex", "items-baseline", "justify-between"]}>
      <h2 class={["text-sm", "font-medium"]}>正式记录</h2>
      <span class={["text-xs", "text-muted-foreground"]}>
        {history.records.length} 条记录
      </span>
    </div>
    {#if history.records.length === 0}
      <p class={["text-sm", "text-muted-foreground"]}>暂无记录。</p>
    {:else}
      <div class={["flex", "flex-col", "gap-1"]}>
        {#each history.records.slice(-3) as confirmedRecord (confirmedRecord.version)}
          <p class={["text-sm"]}>
            版本 {confirmedRecord.version} · {confirmedRecord.authorDisplayName}：
            {confirmedRecord.content}
          </p>
        {/each}
      </div>
    {/if}
    <Button
      variant="secondary"
      class={["self-start"]}
      onclick={openHistoryPage}
    >
      查看正式记录
    </Button>
  </section>

  <div class={["flex", "flex-col", "gap-2", "px-6"]}>
    <Button size="lg" onclick={openAskPage}>提问</Button>
    <Button variant="secondary" onclick={openMembersPage}>成员</Button>
  </div>
</div>
