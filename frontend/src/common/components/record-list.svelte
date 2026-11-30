<script lang="ts">
  import type { HistoryRecord } from "@/common/stores/history.svelte";

  // Confirmed records only. Draft text never enters this list.
  const { records }: { records: HistoryRecord[] } = $props();
</script>

<div class={["flex", "flex-col", "gap-1"]}>
  {#each records as confirmedRecord (confirmedRecord.version)}
    <p class={["text-sm"]}>
      版本 {confirmedRecord.version} · {confirmedRecord.authorDisplayName}：
      {confirmedRecord.content}
    </p>
  {/each}
</div>
