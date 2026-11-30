<script lang="ts">
  // Snapshot loading and failure states for a room page. Copies stay Chinese;
  // a server message is shown verbatim in English.
  const {
    phase,
    errorMessage = "",
  }: { phase: "loading" | "error"; errorMessage?: string } = $props();
</script>

{#if phase === "loading"}
  <p class={["px-6", "text-sm", "text-muted-foreground"]}>正在加载房间快照。</p>
{:else}
  <p class={["px-6", "text-sm", "text-destructive"]}>
    {errorMessage === "" ? "房间加载失败。" : errorMessage}
  </p>
{/if}
