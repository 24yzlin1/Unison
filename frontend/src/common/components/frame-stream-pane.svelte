<script lang="ts">
  import { onDestroy, untrack } from "svelte";

  // The temporary layer of the board. Text is display only; it never reaches
  // the confirmed history. Incoming deltas are batched here so a burst of
  // frames updates one text node at most once per interval instead of
  // re-rendering for every character.
  const { text, label }: { text: string; label: string } = $props();

  const FRAME_BATCH_INTERVAL_MILLISECONDS = 40;

  let displayedText: string = $state("");
  let pendingText: string = "";
  let flushTimerIdentifier: number | null = null;
  let lastFlushTimestamp: number = 0;

  function clearFlushTimer(): void {
    if (flushTimerIdentifier !== null) {
      window.clearTimeout(flushTimerIdentifier);
      flushTimerIdentifier = null;
    }
  }

  // A reset (new generation or interrupt boundary) replaces the text at once;
  // an append waits for the batch window.
  $effect(() => {
    const nextText: string = text;
    untrack(() => {
      pendingText = nextText;
      if (!nextText.startsWith(displayedText)) {
        displayedText = nextText;
        lastFlushTimestamp = performance.now();
        return;
      }
      if (nextText === displayedText || flushTimerIdentifier !== null) {
        return;
      }
      const elapsedMilliseconds: number =
        performance.now() - lastFlushTimestamp;
      const delayMilliseconds: number = Math.max(
        FRAME_BATCH_INTERVAL_MILLISECONDS - elapsedMilliseconds,
        0,
      );
      flushTimerIdentifier = window.setTimeout(() => {
        flushTimerIdentifier = null;
        if (pendingText !== displayedText) {
          displayedText = pendingText;
          lastFlushTimestamp = performance.now();
        }
      }, delayMilliseconds);
    });
  });

  onDestroy((): void => {
    clearFlushTimer();
  });
</script>

<section class={["flex", "flex-col", "gap-2", "px-6"]}>
  <div class={["flex", "items-baseline", "justify-between"]}>
    <h2 class={["text-sm", "font-medium"]}>草稿</h2>
    <span class={["text-xs", "text-muted-foreground"]}>临时</span>
  </div>
  <p class={["text-xs", "text-muted-foreground"]}>{label}</p>
  <p class={["min-h-16", "whitespace-pre-wrap", "text-sm"]}>{displayedText}</p>
</section>
