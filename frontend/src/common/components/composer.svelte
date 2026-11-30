<script lang="ts">
  import { Button } from "$lib/components/ui/button";

  // Question input and interrupt action. The generation identifier and the
  // request itself are wired by M16; this component only owns the input state
  // and the lock.
  const {
    locked,
    onSubmit,
    onInterrupt,
  }: {
    locked: boolean;
    onSubmit: (questionContent: string) => void;
    onInterrupt: () => void;
  } = $props();

  let questionContent: string = $state("");

  function submitQuestion(): void {
    if (questionContent.trim() === "" || locked) {
      return;
    }
    onSubmit(questionContent);
  }
</script>

<div class={["flex", "flex-col", "gap-4"]}>
  <div class={["flex", "flex-col", "gap-2"]}>
    <label class={["text-sm", "font-medium"]} for="questionInput"> 问题 </label>
    <textarea
      id="questionInput"
      rows={4}
      bind:value={questionContent}
      placeholder="输入问题"
      disabled={locked}
      class={[
        "min-h-24",
        "w-full",
        "rounded-lg",
        "border",
        "border-input",
        "bg-background",
        "px-3",
        "py-2",
        "text-sm",
        "outline-none",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
      ]}></textarea>
    {#if locked}
      <p class={["text-xs", "text-muted-foreground"]}>
        回答流式输出期间输入已锁定，打断后可继续提问。
      </p>
    {/if}
  </div>

  <Button size="lg" onclick={submitQuestion} disabled={locked}>发送提问</Button>

  <Button variant="destructive" onclick={onInterrupt}>打断</Button>
</div>
