<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { push } from "svelte-spa-router";
  import { toast } from "svelte-sonner";
  import { RiMore2Line } from "remixicon-svelte";

  import { Button } from "$lib/components/ui/button";
  import * as Drawer from "$lib/components/ui/drawer";
  import * as Item from "$lib/components/ui/item";

  import {
    ApiError,
    getAgentDetail,
    listAgentMessages,
    openAgentStream,
    sendAgentMessage,
  } from "@/common/api";
  import type { AgentMessageView, AgentView } from "@/common/api";
  import ChatPage from "@/common/components/chat/ChatPage.svelte";
  import { createChatSession } from "@/common/components/chat/chat-session.svelte";

  const { params }: { params: Record<string, string> } = $props();

  const agentId: string = $derived(params["agentId"] ?? "");
  const AGENT_TYPING_LABEL: string = "智能体正在输入…";

  let agent = $state<AgentView | null>(null);
  let typingLabel = $state<string | null>(null);
  let isShowDetail = $state(false);
  let chatPage = $state<{ scrollToLatest: () => Promise<void> } | null>(null);

  const title = $derived(agent?.name ?? "智能体");

  function describeError(error: unknown, fallback: string): string {
    return error instanceof ApiError ? error.message : fallback;
  }

  function scrollToLatest(): void {
    void chatPage?.scrollToLatest();
  }

  const session = createChatSession<AgentMessageView>({
    openStream: (afterSequence, handlers) =>
      openAgentStream(agentId, afterSequence, {
        onMessage: handlers.onMessage,
        onConnectionError: handlers.onConnectionError,
        onTyping: (event): void => {
          typingLabel = event.active ? AGENT_TYPING_LABEL : null;
          if (event.active) {
            scrollToLatest();
          }
        },
      }),
    sendMessage: (content, clientMessageId) =>
      sendAgentMessage(agentId, content, clientMessageId).then(
        (payload) => payload.message,
      ),
  });

  async function send(content: string, clientMessageId: string): Promise<void> {
    try {
      await session.send(content, clientMessageId);
    } catch (error: unknown) {
      toast.error(describeError(error, "消息发送失败。"));
      throw error;
    }
  }

  onMount((): void => {
    void (async (): Promise<void> => {
      // TODO: loading state.
      if (agentId.length === 0) {
        toast.error("智能体编号不正确。");
        void push("/agents");
        return;
      }
      try {
        const detail = await getAgentDetail(agentId);
        agent = detail.agent;
        const history = await listAgentMessages(agentId);
        const lastSequence: number = history.messages.at(-1)?.sequence ?? 0;
        session.start(history.messages, lastSequence);
        await chatPage?.scrollToLatest();
      } catch (error: unknown) {
        toast.error(describeError(error, "进入智能体失败。"));
        void push("/agents");
      }
    })();
  });

  onDestroy((): void => {
    session.dispose();
  });
</script>

{#snippet headerAction()}
  <Button
    variant="ghost"
    size="icon"
    aria-label="智能体详情"
    title="智能体详情"
    onclick={() => (isShowDetail = true)}
  >
    <RiMore2Line />
  </Button>
{/snippet}

<ChatPage
  bind:this={chatPage}
  {title}
  messages={session.messages}
  pendingMessages={session.pendingMessages}
  {typingLabel}
  onSend={send}
  {headerAction}
/>

<Drawer.Root bind:open={isShowDetail}>
  <Drawer.Content class={["px-8"]}>
    <Drawer.Header>
      <Drawer.Title>智能体详情</Drawer.Title>
      <Drawer.Description>{agent?.name ?? "未命名智能体"}</Drawer.Description>
    </Drawer.Header>
    <div class={["flex", "flex-col", "gap-2", "px-4", "py-4"]}>
      <Item.Root>
        <Item.Content>
          <Item.Title>人设</Item.Title>
          <Item.Description class={["break-words", "whitespace-pre-wrap"]}>
            {agent?.persona ?? ""}
          </Item.Description>
        </Item.Content>
      </Item.Root>
      <Item.Root>
        <Item.Content>
          <Item.Title>回复频率</Item.Title>
          <Item.Description>{agent?.replyFrequency ?? 0}</Item.Description>
        </Item.Content>
      </Item.Root>
    </div>
  </Drawer.Content>
</Drawer.Root>
