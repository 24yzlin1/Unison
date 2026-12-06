<script lang="ts">
  // Version gap notice. It only reports what the version inbox already knows:
  // a missing range that was requested, or the error that stopped the backfill.
  // The page never computes a gap on its own.
  const {
    active,
    fromVersion,
    toVersion,
    errorMessage = "",
  }: {
    active: boolean;
    fromVersion: number;
    toVersion: number;
    errorMessage?: string;
  } = $props();
</script>

{#if active}
  <div
    class={[
      "px-6",
      "py-2",
      "text-center",
      "text-sm",
      "bg-warning",
      "text-warning-foreground",
    ]}
  >
    检测到版本缺口，已请求缺失帧。（{fromVersion}–{toVersion}）
  </div>
{:else if errorMessage !== ""}
  <div
    class={[
      "px-6",
      "py-2",
      "text-center",
      "text-sm",
      "bg-destructive/10",
      "text-destructive",
    ]}
  >
    {errorMessage}
  </div>
{/if}
