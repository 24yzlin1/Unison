<script lang="ts">
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";

  import type { ChatMessageView } from "@/common/api";
  import ChatPage from "@/common/components/chat/ChatPage.svelte";

  const { params }: { params: Record<string, string> } = $props();

  const agentId = $derived(params["agentId"] ?? "");

  const title = "智能体";
  const messages: ChatMessageView[] = [];
  const typingLabel: string | null = null;

  let chatPage = $state<{ scrollToLatest: () => Promise<void> } | null>(null);

  onMount((): void => {
    // TODO(member D): validate agentId, load the agent detail and message
    // history, then connect the agent stream and map message-created and
    // ai-typing events.
    void agentId;
  });

  async function send(_content: string): Promise<void> {
    // TODO(member D): send through sendAgentMessage and append the returned
    // message before scrolling to the latest entry.
    toast.error("智能体单聊功能尚未接通。");
  }
</script>

<ChatPage bind:this={chatPage} {title} {messages} {typingLabel} onSend={send} />
