<script lang="ts">
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";

  import type { ChatMessageView } from "@/common/api";
  import ChatPage from "@/common/components/chat/ChatPage.svelte";

  const { params }: { params: Record<string, string> } = $props();

  const conversationId = $derived(params["conversationId"] ?? "");

  const title = "私聊";
  const messages: ChatMessageView[] = [];
  const typingLabel: string | null = null;

  let chatPage = $state<{ scrollToLatest: () => Promise<void> } | null>(null);

  onMount((): void => {
    // TODO(member D): validate conversationId, load the detail and history,
    // then connect the conversation stream and map message-created events.
    void conversationId;
  });

  async function send(_content: string): Promise<void> {
    // TODO(member D): send through sendConversationMessage and append the
    // returned message before scrolling to the latest entry.
    toast.error("私聊功能尚未接通。");
  }
</script>

<ChatPage bind:this={chatPage} {title} {messages} {typingLabel} onSend={send} />
