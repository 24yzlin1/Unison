<script lang="ts">
  import { RiLoader4Line, RiSendPlane2Line } from "remixicon-svelte";

  import { Button } from "$lib/components/ui/button";
  import { Textarea } from "$lib/components/ui/textarea";

  const MESSAGE_MAXIMUM_LENGTH: number = 8000;

  interface Props {
    onSend: (content: string) => Promise<void>;
  }

  const { onSend }: Props = $props();

  let draft = $state("");
  let sending = $state(false);

  // TODO(member D, P2 3.1/3.6): emit a pending bubble keyed by clientMessageId
  // immediately, keep the composer usable while the send is in flight, and let
  // the page replace the pending entry once the authoritative sequenceNumber
  // arrives.
  async function send(): Promise<void> {
    const content = draft.trim();
    if (content.length === 0 || content.length > MESSAGE_MAXIMUM_LENGTH) {
      return;
    }
    if (sending) {
      return;
    }
    sending = true;
    try {
      await onSend(content);
      draft = "";
    } catch {
      // The page reports failures through a toast; keep the draft for retry.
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
    disabled={sending}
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
