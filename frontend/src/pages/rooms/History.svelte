<script lang="ts">
  import RecordList from "@/common/components/record-list.svelte";
  import { history } from "@/common/stores/history.svelte";
  import RoomSectionDescription from "@/pages/rooms/components/room-section-description.svelte";

  const confirmedRecords = $derived(history.records);
</script>

<div class={["flex", "flex-col"]}>
  <RoomSectionDescription category="history" />

  <p class={["px-6", "pb-2", "text-xs", "text-muted-foreground"]}>
    仅显示已确认记录，草稿不会出现在这里。
  </p>

  {#if confirmedRecords.length === 0}
    <p class={["px-6", "py-8", "text-sm", "text-muted-foreground"]}>
      暂无记录。
    </p>
  {:else}
    <div class={["px-6", "pb-8"]}>
      <RecordList records={confirmedRecords} />
    </div>
  {/if}
</div>
