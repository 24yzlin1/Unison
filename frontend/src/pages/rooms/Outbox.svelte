<script lang="ts">
  import { Button } from "$lib/components/ui/button";

  import type { OutboxEntryKind } from "@/common/stores/outbox.svelte";
  import { drainOutboxEntries, outbox } from "@/common/stores/outbox.svelte";
  import RoomSectionDescription from "@/pages/rooms/components/room-section-description.svelte";

  const outboxKindLabels: Record<OutboxEntryKind, string> = {
    ask: "提问",
    edit: "编辑",
    interrupt: "打断",
  };

  let confirmClearOutbox: boolean = $state(false);

  // The send-failure state belongs to F1/M14. The local store has no send path
  // yet, so this page never fabricates that error.
  function clearOutboxQueue(): void {
    if (!confirmClearOutbox) {
      confirmClearOutbox = true;
      return;
    }
    drainOutboxEntries(outbox.entries.length);
    confirmClearOutbox = false;
  }
</script>

<div class={["flex", "flex-col"]}>
  <RoomSectionDescription category="outbox" />

  <div class={["flex", "flex-col", "gap-4", "px-6", "pb-8"]}>
    {#if outbox.entries.length === 0}
      <p class={["py-4", "text-sm", "text-muted-foreground"]}>暂无待补发操作</p>
    {:else}
      <p class={["text-sm", "text-muted-foreground"]}>操作已在本地排队。</p>

      <p class={["text-xs", "text-muted-foreground"]}>重试待 M14 补发接线。</p>

      <div class={["flex", "flex-col", "gap-3"]}>
        {#each outbox.entries as outboxEntry, entryIndex (entryIndex)}
          <div
            class={["flex", "flex-col", "gap-2", "rounded-lg", "border", "p-3"]}
          >
            <div
              class={[
                "flex",
                "flex-wrap",
                "gap-x-3",
                "gap-y-1",
                "text-xs",
                "text-muted-foreground",
              ]}
            >
              <span>#{entryIndex + 1}</span>
              <span>类型：{outboxKindLabels[outboxEntry.kind]}</span>
              <span>基础版本：{outboxEntry.baseVersion}</span>
              <span>状态：待补发</span>
            </div>
            <p class={["text-sm", "break-words", "whitespace-pre-wrap"]}>
              {outboxEntry.content === "" ? "—" : outboxEntry.content}
            </p>
            <div>
              <Button
                variant="outline"
                size="sm"
                disabled
                title="待 M14 补发接线">重试</Button
              >
            </div>
          </div>
        {/each}
      </div>
    {/if}

    <Button
      variant="destructive"
      disabled={outbox.entries.length === 0}
      onclick={clearOutboxQueue}
    >
      {confirmClearOutbox ? "再次点击确认清空" : "清空队列"}
    </Button>
  </div>
</div>
