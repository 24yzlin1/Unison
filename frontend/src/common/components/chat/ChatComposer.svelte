<script lang="ts">
  import { RiLoader4Line, RiSendPlane2Line } from "remixicon-svelte";

  import { Button } from "$lib/components/ui/button";
  import { Textarea } from "$lib/components/ui/textarea";

  const MESSAGE_MAXIMUM_LENGTH: number = 8000;

  interface Props {
    onSend: (content: string, clientMessageId: string) => Promise<void>;
  }

  const { onSend }: Props = $props();

  let draft = $state("");
  let sending = $state(false);

  async function send(): Promise<void> {
    const content = draft.trim();
    if (content.length === 0 || content.length > MESSAGE_MAXIMUM_LENGTH) {
      return;
    }
    if (sending) {
      return;
    }
    sending = true;
    draft = "";
    try {
      await onSend(content, crypto.randomUUID());
    } catch {
      // The page reports failures through a toast. Restore only while the
      // composer is empty, so newer typing is never overwritten.
      if (draft.trim().length === 0) {
        draft = content;
      }
    } finally {
      sending = false;
    }
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) {
      return;
    }
    event.preventDefault();
    void send();
  }
</script>

<div class={["px-6", "flex", "items-center", "gap-2"]}>
  <Textarea
    bind:value={draft}
    rows={1}
    maxlength={MESSAGE_MAXIMUM_LENGTH}
    class={["min-h-9"]}
    aria-label="输入消息"
    onkeydown={handleKeydown}
  />
  <Button
    size="icon"
    aria-label="发送"
    title="发送"
    disabled={sending || draft.trim().length === 0}
    onclick={() => void send()}
  >
    {#if sending}
      <RiLoader4Line class={["animate-spin"]} />
    {:else}
      <RiSendPlane2Line />
    {/if}
  </Button>
</div>
